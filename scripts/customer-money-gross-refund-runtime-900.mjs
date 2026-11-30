// Full application + disposable PostgreSQL acceptance for the Customer Money read model.
// Financial lifecycle rows are synthetic fixture data; no provider or refund API is called.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {randomBytes,scryptSync} from 'node:crypto';
import {once} from 'node:events';
import {mkdirSync,writeFileSync} from 'node:fs';
import {createServer} from 'node:net';
import {join} from 'node:path';
import {setTimeout as sleep} from 'node:timers/promises';
import pg from 'pg';
import {recordCompanyTestEligibilityExemption} from '../account-safety-eligibility-core.js';
import {CSRF_COOKIE_NAME,SESSION_COOKIE_NAME} from '../session-cookie-core.js';
import {CUSTOMER_MONEY_GROSS_REFUND_900_WAVE,runCustomerMoneyGrossRefund900Acceptance} from '../qa-customer-money-gross-refund-900.js';

const database='abl_customer_money_ci';
const service='accounting-customer-money-ci';
const revision=process.env.CUSTOMER_MONEY_900_REVISION||'';
const {PGHOST,PGPORT,PGUSER,PGPASSWORD}=process.env;
if(process.env.NODE_ENV!=='test'||process.env.APP_ENV!=='test'||process.env.ABL_CUSTOMER_MONEY_CI!=='1'
    ||PGHOST!=='127.0.0.1'||process.env.PGDATABASE!==database||process.env.DATABASE_URL
    ||process.env.RAILWAY_SERVICE_NAME!==service||process.env.PAYMONGO_MODE!=='test'
    ||process.env.PAYMONGO_LIVE_ENABLED!=='false'||process.env.AUTH_EMAIL_PROVIDER!=='disabled'
    ||Object.entries(process.env).some(([key,value])=>/^(?:RESEND_API_KEY|PAYMONGO_SECRET_KEY|OPENAI_API_KEY|(?:WEB_PUSH_)?VAPID_(?:PUBLIC|PRIVATE)_KEY)/.test(key)&&value)
    ||!/^[a-f0-9]{40}$/i.test(revision)||process.env.RAILWAY_GIT_COMMIT_SHA!==revision){
  throw new Error('Customer Money acceptance requires its exact revision, disposable loopback database and disabled providers.');
}

const pool=new pg.Pool({host:PGHOST,port:PGPORT||'5432',user:PGUSER||'postgres',password:PGPASSWORD||'',
  database,ssl:false,max:4,connectionTimeoutMillis:5000});
const marker=randomBytes(8).toString('hex');
const aliases={customer:'money900-'+marker+'-customer@example.test',merchant:'money900-'+marker+'-merchant@example.test'};
const actors=new Map(),cookies=new Map(),requests=[];
const secret=randomBytes(36).toString('base64url');
const evidence=process.env.CUSTOMER_MONEY_900_EVIDENCE_DIR;
if(evidence)mkdirSync(evidence,{recursive:true});
let app,appOutput='',base='',result=null,failure=null;
const privateValues=[secret,PGPASSWORD].filter(Boolean);
const safe=value=>privateValues.reduce((text,credential)=>text.split(credential).join('[redacted]'),String(value));

async function requestJson(origin,path,{method='GET',token='',body,headers={}}={}){
  assert.equal(origin,base,'Requests remain on the disposable loopback gateway');
  const url=new URL(path,base);
  assert.equal(url.origin,base,'No external API request is permitted');
  const operation=String(method).toUpperCase();
  const allowed=(operation==='GET'&&['/health','/api/me','/api/profile-money/customer'].includes(url.pathname))
    ||(operation==='POST'&&['/api/auth/login','/api/auth/logout'].includes(url.pathname))
    ||(operation==='PATCH'&&url.pathname==='/api/me/active-role');
  assert.ok(allowed,'Only session management and the Customer Money GET read model are permitted');
  assert.ok(!Object.keys(headers).some(key=>/^(?:authorization|cookie|x-bl-auth-mode|x-bl-qa-automation)$/i.test(key)),
    'The adapter supplies only canonical cookie authentication');
  const session=cookies.get(token);
  const response=await fetch(url,{
    method:operation,headers:{Accept:'application/json',...(body===undefined?{}:{'Content-Type':'application/json'}),
      ...(session?{Cookie:session.cookie,'X-CSRF-Token':session.csrf}:{}),...headers},
    ...(body===undefined?{}:{body:JSON.stringify(body)}),redirect:'error',signal:AbortSignal.timeout(15000)
  });
  requests.push({method:operation,path:url.pathname,view:url.searchParams.get('view')||'',status:response.status,authenticated:Boolean(session)});
  return {status:response.status,ok:response.ok,json:await response.json().catch(()=>({})),headers:response.headers};
}

function expectStatus(response,expected,label){
  assert.ok((Array.isArray(expected)?expected:[expected]).includes(response.status),label+' HTTP '+response.status);
}

async function seedIdentity(role){
  const email=aliases[role],password=randomBytes(24).toString('base64url'),salt=randomBytes(16).toString('hex');
  const hash=scryptSync(password,salt,64).toString('hex');
  privateValues.push(password,salt,hash);
  const inserted=await pool.query(`INSERT INTO accounts(display_name,email,active_role,password_salt,password_hash,
      auth_status,email_verified_at,account_mode,test_role)
    VALUES($1,$2,$3,$4,$5,'active',NOW(),'company_test',$3) RETURNING id`,
  ['Synthetic Money 900 '+role,email,role,salt,hash]);
  const accountId=Number(inserted.rows[0].id);
  const actor={accountId,email,role,password,salt,hash};
  actors.set(role,actor);
  await recordCompanyTestEligibilityExemption(pool,{accountId,source:'disposable_customer_money_900'});
  await pool.query("INSERT INTO profiles(account_id,role,enabled,status,visibility) VALUES($1,$2,TRUE,'active','private')",[accountId,role]);
  if(role==='merchant')await pool.query(`INSERT INTO profile_authorizations(account_id,role,status,approved_at,reason)
    VALUES($1,'merchant','active',NOW(),'Disposable Customer Money CI fixture')`,[accountId]);
}

async function qaAccountSession({email,role}){
  const actor=actors.get(role);
  assert.ok(actor&&actor.email===email,'The wave uses only its pre-existing controlled CI identities');
  const login=await requestJson(base,'/api/auth/login',{method:'POST',body:{email,password:actor.password}});
  expectStatus(login,200,'Canonical password login for '+role);
  assert.equal(login.json.auth_transport,'cookie','Canonical cookie session transport');
  assert.equal(login.json.token,undefined,'No bearer credential is returned');
  const issued=login.headers.getSetCookie();
  const session=issued.find(value=>value.startsWith(SESSION_COOKIE_NAME+'='));
  const csrf=issued.find(value=>value.startsWith(CSRF_COOKIE_NAME+'='));
  assert.ok(session&&csrf,'Canonical session and CSRF cookies are issued');
  for(const value of[session,csrf]){
    assert.match(value,/; Secure(?:;|$)/);
    assert.match(value,/; Path=\/(?:;|$)/);
    assert.match(value,/; SameSite=Lax(?:;|$)/);
  }
  assert.match(session,/; HttpOnly(?:;|$)/);
  const token=randomBytes(18).toString('hex');
  cookies.set(token,{cookie:[session,csrf].map(value=>value.split(';',1)[0]).join('; '),
    csrf:decodeURIComponent(csrf.split(';',1)[0].slice(CSRF_COOKIE_NAME.length+1))});
  privateValues.push(session.split(';',1)[0],csrf.split(';',1)[0]);
  actor.token=token;
  return {accountId:actor.accountId,token};
}

async function ensureActiveRole({token,role}){
  expectStatus(await requestJson(base,'/api/me/active-role',{method:'PATCH',token,body:{role}}),200,'Canonical profile selection');
}

async function economicCounts(){
  return (await pool.query(`SELECT
    (SELECT COUNT(*)::int FROM payment_intents) payment_intents,
    (SELECT COUNT(*)::int FROM refunds) refunds,
    (SELECT COUNT(*)::int FROM order_payments) order_payments,
    (SELECT COUNT(*)::int FROM transactions) transactions,
    (SELECT COUNT(*)::int FROM payment_attempts) payment_attempts,
    (SELECT COUNT(*)::int FROM provider_events) provider_events,
    (SELECT COUNT(*)::int FROM payment_audit_events) payment_audit_events,
    (SELECT COUNT(*)::int FROM settlements) settlements`)).rows[0];
}

try{
  const connection=await pool.connect();
  try{
    assert.equal(connection.connection.stream.remoteAddress,'127.0.0.1','Database peer is loopback');
    const {rows:[state]}=await connection.query("SELECT current_database() name,current_setting('server_version_num')::int version,to_regclass('accounts') accounts");
    assert.equal(state.name,database);
    assert.ok(state.version>=160000,'PostgreSQL 16 or newer');
    assert.equal(state.accounts,null,'A fresh disposable database is required before fixture allocation');
  }finally{connection.release()}
  const reservation=createServer();
  reservation.listen(0,'127.0.0.1');
  await once(reservation,'listening');
  const port=String(reservation.address().port);
  await new Promise((resolve,reject)=>reservation.close(error=>error?reject(error):resolve()));
  base='http://127.0.0.1:'+port;
  const runtimeEnv={PATH:process.env.PATH,TZ:'UTC',PGHOST,PGPORT:PGPORT||'5432',PGUSER:PGUSER||'postgres',PGPASSWORD:PGPASSWORD||'',PGDATABASE:database,
    NODE_ENV:'test',APP_ENV:'test',ABL_CUSTOMER_MONEY_CI:'1',RAILWAY_SERVICE_NAME:service,RAILWAY_GIT_COMMIT_SHA:revision,CUSTOMER_MONEY_900_REVISION:revision,
    PORT:port,TOKEN_SECRET:randomBytes(32).toString('hex'),SUPER_ADMIN_MFA_ENCRYPTION_KEY:randomBytes(32).toString('hex'),APP_PIN:'0000',
    PAYMONGO_MODE:'test',PAYMONGO_LIVE_ENABLED:'false',AUTH_EMAIL_PROVIDER:'disabled',RECEIPT_AI_ENABLED:'0',QA_ACCEPTANCE_WAVE:''};
  privateValues.push(runtimeEnv.TOKEN_SECRET,runtimeEnv.SUPER_ADMIN_MFA_ENCRYPTION_KEY);
  app=spawn(process.execPath,['--import','./bootstrap-env.js','server-paymongo.js'],{env:runtimeEnv,stdio:['ignore','pipe','pipe']});
  for(const stream of[app.stdout,app.stderr])stream.on('data',chunk=>{appOutput=(appOutput+chunk).slice(-12000)});
  let health;
  for(let attempt=0;attempt<120&&app.exitCode===null;attempt++){
    health=await requestJson(base,'/health').catch(()=>null);
    if(health?.status===200)break;
    await sleep(500);
  }
  expectStatus(health||{status:0},200,'Full application gateway readiness');
  assert.equal(health.json.deployment.revision,revision.slice(0,12),'Gateway revision matches the literal tested commit');
  assert.equal(health.json.ok,true);
  assert.equal(health.json.db,true);
  assert.equal(health.json.payment_core,true);
  const before=await economicCounts();
  for(const count of Object.values(before))assert.equal(count,0,'Disposable fixture baseline contains no financial records');
  await seedIdentity('customer');
  await seedIdentity('merchant');
  const outcome=await runCustomerMoneyGrossRefund900Acceptance({pool,base,secret,env:runtimeEnv,aliases,
    helpers:{requestJson,expectStatus,qaAccountSession,ensureActiveRole}});
  assert.equal(outcome.status,'PASS');
  assert.equal(outcome.wave,CUSTOMER_MONEY_GROSS_REFUND_900_WAVE);
  assert.deepEqual(await economicCounts(),before,'All synthetic financial fixtures are removed and no operational records appear');
  const moneyIdentities=await pool.query('SELECT 1 FROM account_money_identities WHERE account_id=ANY($1::bigint[])',[[...actors.values()].map(actor=>actor.accountId)]);
  assert.equal(moneyIdentities.rowCount,0,'The native detail GET identity initialization is restored to its absent baseline');
  for(const actor of actors.values()){
    const row=(await pool.query('SELECT active_role,password_salt,password_hash FROM accounts WHERE id=$1',[actor.accountId])).rows[0];
    assert.equal(row?.active_role,actor.role,'Original active profile is restored');
    assert.ok(row?.password_salt===actor.salt&&row?.password_hash===actor.hash,'Existing CI credentials are unchanged');
    const live=await pool.query('SELECT 1 FROM account_sessions WHERE account_id=$1 AND revoked_at IS NULL AND expires_at>NOW()',[actor.accountId]);
    assert.equal(live.rowCount,0,'The wave logs out its own authenticated session');
  }
  const moneyRequests=requests.filter(row=>row.path==='/api/profile-money/customer');
  assert.ok(moneyRequests.some(row=>row.authenticated&&row.view==='home'&&row.status===200),'Real Customer Home GET completed');
  assert.ok(moneyRequests.some(row=>row.authenticated&&row.view===''&&row.status===200),'Real Customer Money detail GET completed');
  assert.ok(moneyRequests.every(row=>row.method==='GET'),'Financial API acceptance is read-only');
  result={...outcome,status:'PASS',revision,synthetic_data:true,real_application_gateway:true,real_http_cookie_authentication:true,
    csrf_transport:true,financial_http_methods:['GET'],economic_records_restored:true,initial_credentials_unchanged:true,
    canonical_outer_credential_restoration_executed:false,
    native_role_classification_preserved:true,external_providers:'disabled',preview:false,production:false,physical_android:false,
    requests:moneyRequests};
}catch(error){
  failure=error;
  result={status:'FAIL',revision,wave:CUSTOMER_MONEY_GROSS_REFUND_900_WAVE,error:safe(error?.message||error).slice(0,600),
    synthetic_data:true,preview:false,production:false,physical_android:false};
  if(appOutput)console.error(safe(appOutput));
}finally{
  if(app&&app.exitCode===null&&app.signalCode===null){
    const exited=once(app,'exit');
    app.kill('SIGTERM');
    const forced=setTimeout(()=>app.kill('SIGKILL'),5000);
    try{await exited}finally{clearTimeout(forced)}
  }
  try{
    for(const actor of actors.values()){
      const removed=await pool.query("DELETE FROM accounts WHERE id=$1 AND email=$2 AND account_mode='company_test' AND test_role=$3",[actor.accountId,actor.email,actor.role]);
      assert.equal(removed.rowCount,1,'Remove only this run\'s owned disposable identity');
    }
    if(actors.size){
      const remaining=await pool.query('SELECT 1 FROM accounts WHERE id=ANY($1::bigint[])',[[...actors.values()].map(actor=>actor.accountId)]);
      assert.equal(remaining.rowCount,0,'Disposable identities are removed');
    }
    if(result)result.ci_identities_removed=true;
  }catch(error){
    failure=failure||error;
    result={...result,status:'FAIL',cleanup_error:safe(error?.message||error).slice(0,600)};
  }finally{await pool.end()}
  if(result&&evidence)writeFileSync(join(evidence,'result.json'),JSON.stringify(result,null,2)+'\n');
}
console.log('CUSTOMER_MONEY_GROSS_REFUND_HTTP_POSTGRES_900_'+result.status+' '+JSON.stringify(result));
if(failure)process.exitCode=1;
