import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {signV2SessionToken} from '../auth-session-core.js';
import {qaAcceptanceConfig,ACCOUNT_ACCESS_TRIAGE_905_WAVE} from '../qa-acceptance.js';
import {assertAccountAccess905Safety,accountAccess905Http,createAccountAccess905Fixture,
  cleanupAccountAccess905Fixture,runAccountAccessTriage905Acceptance} from '../qa-account-access-triage-905.js';

const base='http://127.0.0.1:3095';
const env={RAILWAY_SERVICE_NAME:'accounting-preview',APP_ENV:'qa',
  DATABASE_URL:'postgresql://synthetic:synthetic@isolated.invalid/accounting_qa',AUTH_EMAIL_PROVIDER:'disabled',
  ACCOUNT_ACCESS_PUBLIC_ENABLED:'0',PAYMONGO_MODE:'test',PAYMONGO_LIVE_ENABLED:'false',
  TOKEN_SECRET:'synthetic-token-secret-for-905-tests-only',QA_AUTOMATION_SECRET:'synthetic-automation-secret-for-905-tests-only',
  RAILWAY_GIT_COMMIT_SHA:'a'.repeat(40)};
const accountId=81,email='controlled-customer@example.invalid';
const marker='11111111-2222-4333-8444-555555555555';
const created='2026-11-30T04:50:00.000Z',until='2026-11-30T05:05:00.000Z';
const scoped={marker,databaseName:'accounting_qa',accountId,email,
  caseEmail:'qa905-'+marker+'@example.invalid',displayName:'QA account access 905 '+marker,
  message:'Synthetic account-access acceptance only. Reference '+marker,reason:'sign_in',
  dedupeKey:crypto.createHash('sha256').update('account-access-905:'+marker).digest('hex'),
  assignmentReason:'QA account access 905 '+marker,staffNote:'Synthetic triage 905 '+marker,
  assignmentId:91,caseId:101,createdAt:created,effectiveFrom:created,effectiveUntil:until};
const result=rows=>({rows,rowCount:rows.length});
const clone=value=>structuredClone(value);

function database({fixture=scoped,withFixture=true,fault='',priorAssignment=false}={}){
  const f=clone(fixture),calls=[],initial={
    account:{id:accountId,email,account_mode:'company_test',test_role:'customer',auth_status:'active',email_verified_at:created},
    assignments:withFixture?[{id:f.assignmentId,account_id:accountId,admin_role:'territory_admin',authority_rank:'specialist',
      country_code:'PH',territory_id:null,status:'active',assigned_by_account_id:accountId,reason:f.assignmentReason,
      effective_from:created,effective_until:until}]:[],
    cases:withFixture?[{id:f.caseId,contact_email:f.caseEmail,display_name:f.displayName,reason:f.reason,message:f.message,
      dedupe_key:f.dedupeKey,status:'new',revision:1,staff_note:'',created_at:created,updated_at:created}]:[],
    grants:withFixture?[{assignment_id:f.assignmentId,permission_code:'support.manage',status:'active',
      granted_by_account_id:accountId,reason:f.assignmentReason,effective_from:created,effective_until:until}]:[],
    audits:[],functions:[],sessions:[]
  };
  if(priorAssignment)initial.assignments.push({id:999,account_id:accountId,reason:'Existing unrelated staff assignment'});
  let state=clone(initial),saved=null,released=0,commits=0;
  const query=async(sql,params=[])=>{
    calls.push({sql,params});
    if(sql==='BEGIN'){saved=clone(state);return result([]);}
    if(sql==='ROLLBACK'){if(saved)state=saved;saved=null;return result([]);}
    if(sql==='COMMIT'){saved=null;commits++;if(fault==='commit'||fault==='first-commit'&&commits===1)throw Error('Connection lost at COMMIT');return result([]);}
    if(sql.startsWith('SET LOCAL'))return result([]);
    if(sql==='SELECT current_database() AS name')return result([{name:'accounting_qa'}]);
    if(sql.includes("to_regclass('public.guest_account_access_requests')"))return result([{requests:false,limits:false}]);
    if(sql.includes('CREATE TABLE IF NOT EXISTS guest_account_access_requests'))return result([]);
    if(sql.includes('FROM accounts a JOIN profiles'))return result(state.account?[state.account]:[]);
    if(sql.startsWith('SELECT id FROM platform_admin_assignments'))return result(state.assignments.filter(a=>a.account_id===params[0]));
    if(sql.startsWith('INSERT INTO platform_admin_assignments')){
      const row={id:91,account_id:params[0],admin_role:'territory_admin',authority_rank:'specialist',country_code:'PH',
        territory_id:null,status:'active',assigned_by_account_id:params[0],reason:params[1],effective_from:created,effective_until:until};
      state.assignments.push(row);return result([row]);
    }
    if(sql.startsWith('INSERT INTO admin_permission_grants')){
      const row={assignment_id:params[0],permission_code:'support.manage',status:'active',granted_by_account_id:params[1],
        effective_from:params[2],effective_until:params[3],reason:params[4]};state.grants.push(row);return result([row]);
    }
    if(sql.startsWith('INSERT INTO guest_account_access_requests')){
      const row={id:101,contact_email:params[0],display_name:params[1],reason:params[2],message:params[3],dedupe_key:params[4],
        status:'new',revision:1,staff_note:'',created_at:created,updated_at:created};state.cases.push(row);return result([row]);
    }
    if(sql.startsWith('SELECT * FROM platform_admin_assignments'))return result(state.assignments.filter(a=>
      a.account_id===params[0]&&a.reason===params[1]||a.id===params[2]));
    if(sql.startsWith('SELECT * FROM guest_account_access_requests'))return result(state.cases.filter(c=>c.dedupe_key===params[0]||c.id===params[1]));
    if(sql.startsWith('SELECT * FROM admin_permission_grants'))return result(state.grants.filter(g=>g.assignment_id===params[0]));
    if(sql.startsWith('SELECT function_code FROM admin_function_assignments'))return result(state.functions.filter(g=>g.assignment_id===params[0]));
    if(sql.startsWith('SELECT * FROM admin_audit_events'))return result(state.audits.filter(a=>
      a.assignment_id===params[0]||a.target_type==='guest_account_access'&&a.target_id===params[1]));
    if(sql.startsWith('SELECT status,revision,staff_note,updated_at FROM'))return result(state.cases.filter(c=>c.id===params[0])
      .map(({status,revision,staff_note,updated_at})=>({status,revision,staff_note,updated_at})));
    if(sql.startsWith('SELECT id,event_code,before_json,after_json FROM'))return result(state.audits.filter(a=>a.assignment_id===params[0])
      .map(({id,event_code,before_json,after_json})=>({id,event_code,before_json,after_json})));
    if(sql.startsWith("UPDATE admin_permission_grants SET status='revoked'")){
      const rows=state.grants.filter(g=>g.assignment_id===params[0]&&g.reason===params[1]&&g.granted_by_account_id===params[2]&&
        g.effective_until===params[3]&&g.status==='active');for(const row of rows)row.status='revoked';return result(rows);
    }
    if(sql.startsWith('DELETE FROM admin_audit_events')){
      const rows=state.audits.filter(a=>params[0].includes(a.id));state.audits=state.audits.filter(a=>!params[0].includes(a.id));return result(rows);
    }
    if(sql.startsWith('DELETE FROM admin_permission_grants')){
      if(fault==='grant-delete')throw Error('Synthetic private database detail');
      const rows=state.grants.filter(g=>g.assignment_id===params[0]&&g.permission_code==='support.manage');
      state.grants=state.grants.filter(g=>!rows.includes(g));return result(rows);
    }
    if(sql.startsWith('DELETE FROM guest_account_access_requests')){
      const rows=state.cases.filter(c=>c.id===params[0]&&c.dedupe_key===params[1]);
      state.cases=state.cases.filter(c=>!rows.includes(c));return result(fault==='case-delete-count'?[]:rows);
    }
    if(sql.startsWith('DELETE FROM platform_admin_assignments')){
      const rows=state.assignments.filter(a=>a.id===params[0]&&a.account_id===params[1]&&a.reason===params[2]);
      state.assignments=state.assignments.filter(a=>!rows.includes(a));return result(rows);
    }
    if(sql.includes('AS cases,')&&sql.includes('AS assignments,'))return result([{cases:state.cases.filter(c=>c.id===params[0]||c.dedupe_key===params[1]).length,
      assignments:state.assignments.filter(a=>a.id===params[2]||a.account_id===params[3]&&a.reason===params[4]).length,
      grants:state.grants.filter(g=>g.assignment_id===params[2]).length,
      audits:state.audits.filter(a=>a.assignment_id===params[2]||a.target_type==='guest_account_access'&&a.target_id===params[5]).length}]);
    if(sql.startsWith('SELECT session_id'))return result(state.sessions.filter(s=>s.account_id===params[0]));
    if(sql.startsWith('SELECT account_id,revoked_at FROM account_sessions'))return result(state.sessions.filter(s=>s.session_id===params[0]));
    throw Error('Unexpected SQL in the controlled fake: '+sql);
  };
  return{pool:{query,connect:async()=>({query,release:()=>released++})},calls,get state(){return state;},get released(){return released;},initial};
}

test('the Preview wave refuses production, external origins, live transport and public intake before database access',async()=>{
  assert.equal(assertAccountAccess905Safety({base,env}).databaseName,'accounting_qa');
  assert.equal(qaAcceptanceConfig({...env,QA_ACCEPTANCE_WAVE:ACCOUNT_ACCESS_TRIAGE_905_WAVE}).wave,'account_access_triage_905');
  for(const override of [{RAILWAY_SERVICE_NAME:'accounting-business-life'},{APP_ENV:'production'},
    {DATABASE_URL:'postgresql://x:y@isolated.invalid/accounting'},{AUTH_EMAIL_PROVIDER:'resend'},
    {ACCOUNT_ACCESS_PUBLIC_ENABLED:'1'},{PAYMONGO_LIVE_ENABLED:'true'},{PAYMONGO_MODE:'live'}]){
    let queries=0;const pool={query:async()=>{queries++;throw Error('Forbidden DB access');}};
    await assert.rejects(()=>createAccountAccess905Fixture({pool,base,env:{...env,...override},email,accountId}));
    assert.equal(queries,0);
  }
  for(const origin of ['https://127.0.0.1:3095','http://localhost:3095','http://127.0.0.1:3095/extra',
    'http://user:pass@127.0.0.1:3095','http://127.0.0.1:3095/?x=1','https://caliof.com'])
    assert.throws(()=>assertAccountAccess905Safety({base:origin,env}));
});

test('the HTTP adapter refuses external and network-path references before invoking fetch',async()=>{
  const http=accountAccess905Http(base);
  for(const path of ['','//external.invalid/','https://external.invalid/','/\\external.invalid/'])
    await assert.rejects(()=>http(path),/invalid local request path/);
});

test('a mismatched actual database prevents schema, credentials and fixture writes',async()=>{
  const calls=[],pool={query:async(sql)=>{calls.push(sql);return result([{name:'actual_production'}]);}};
  await assert.rejects(()=>createAccountAccess905Fixture({pool,base,env,email,accountId}),/database pool does not match/);
  assert.deepEqual(calls,['SELECT current_database() AS name']);
});

test('setup rechecks classification and zero assignments under locks before creating any staff authority',async()=>{
  for(const problem of ['existing-assignment','human-account','unverified']){
    const db=database({withFixture:false,priorAssignment:problem==='existing-assignment'});
    if(problem==='human-account')db.state.account.account_mode='human';
    if(problem==='unverified')db.state.account.email_verified_at=null;
    await assert.rejects(()=>createAccountAccess905Fixture({pool:db.pool,base,env,email,accountId}));
    assert.equal(db.calls.some(({sql})=>sql.startsWith('INSERT')),false);
    assert.ok(db.calls.some(({sql})=>sql.includes('FOR UPDATE OF a FOR SHARE OF p')));
    assert.ok(db.calls.some(({sql})=>sql==='ROLLBACK'));
  }
});

test('a fresh case and sole short-lived grant are created atomically, then exact cleanup preserves unrelated rows',async()=>{
  const db=database({withFixture:false});
  const f=await createAccountAccess905Fixture({pool:db.pool,base,env,email,accountId});
  assert.equal(f.schemaInitialized,true);assert.equal(db.state.grants.length,1);
  assert.equal(db.state.grants[0].permission_code,'support.manage');
  assert.equal(new Date(f.effectiveUntil)-new Date(f.effectiveFrom),15*60*1000);
  db.state.cases.push({...db.state.cases[0],id:777,dedupe_key:'b'.repeat(64),contact_email:'unrelated@example.invalid'});
  db.state.assignments.push({id:778,account_id:82,reason:'Unrelated assignment'});
  db.state.grants.push({assignment_id:778,permission_code:'audit.view'});
  db.state.audits.push({id:779,assignment_id:778,target_type:'other',target_id:'777'});
  const unrelated={case:clone(db.state.cases[1]),assignment:clone(db.state.assignments[1]),
    grant:clone(db.state.grants[1]),audit:clone(db.state.audits[0])};
  await cleanupAccountAccess905Fixture({pool:db.pool,base,env,fixture:f});
  assert.deepEqual(db.state.cases,[unrelated.case]);assert.deepEqual(db.state.assignments,[unrelated.assignment]);
  assert.deepEqual(db.state.grants,[unrelated.grant]);assert.deepEqual(db.state.audits,[unrelated.audit]);
  assert.equal(db.calls.some(({sql})=>/\b(?:TRUNCATE|DROP)\b/.test(sql)),false);
});

test('cleanup rejects stale IDs, changed markers, foreign audit, extra grants/functions and changed classification before DELETE',async()=>{
  for(const fault of ['stale-case','foreign-case','foreign-assignment','extra-grant','function','foreign-audit','human']){
    const db=database(),f=clone(scoped);
    if(fault==='stale-case')f.caseId=102;
    if(fault==='foreign-case')db.state.cases[0].contact_email='actual-person@example.invalid';
    if(fault==='foreign-assignment')db.state.assignments[0].reason='Human support assignment';
    if(fault==='extra-grant')db.state.grants.push({...db.state.grants[0],permission_code:'members.close_account'});
    if(fault==='function')db.state.functions.push({assignment_id:91,function_code:'staff'});
    if(fault==='foreign-audit')db.state.audits.push({id:7,assignment_id:92,target_type:'guest_account_access',target_id:'101',actor_account_id:82});
    if(fault==='human')db.state.account.account_mode='human';
    const before=clone(db.state);
    await assert.rejects(()=>cleanupAccountAccess905Fixture({pool:db.pool,base,env,fixture:f}),undefined,fault);
    assert.equal(db.calls.some(({sql})=>sql.startsWith('DELETE')),false,fault);
    assert.deepEqual(db.state,before,fault);assert.equal(db.released,1);
  }
  let connections=0;
  await assert.rejects(()=>cleanupAccountAccess905Fixture({pool:{connect:async()=>connections++},base,env,
    fixture:{...scoped,marker:'unowned'}}),/cleanup scope/);
  assert.equal(connections,0);
});

test('partial cleanup failures and missing exact DELETE counts roll back all previous owned deletions',async()=>{
  for(const fault of ['grant-delete','case-delete-count']){
    const db=database({fault}),before=clone(db.state);
    await assert.rejects(()=>cleanupAccountAccess905Fixture({pool:db.pool,base,env,fixture:scoped}));
    assert.deepEqual(db.state,before);assert.equal(db.calls.at(-1).sql,'ROLLBACK');assert.equal(db.released,1);
  }
});

test('cleanup accepts content-free native JSONB audit objects regardless of key order and checks triage consistency',async()=>{
  const db=database();Object.assign(db.state.cases[0],{status:'reviewing',revision:2,staff_note:scoped.staffNote});
  db.state.audits.push({id:7,actor_account_id:81,assignment_id:91,permission_code:'support.manage',country_code:'PH',territory_id:null,
    target_type:'guest_account_access',target_id:'101',event_code:'account_access_request_triaged',reason:'',correlation_id:'',
    before_json:{revision:1,status:'new'},after_json:{revision:2,status:'reviewing'}});
  await cleanupAccountAccess905Fixture({pool:db.pool,base,env,fixture:scoped});
  assert.equal(db.state.audits.length,0);assert.equal(db.state.cases.length,0);
  const inconsistent=database();Object.assign(inconsistent.state.cases[0],{status:'reviewing',revision:2,staff_note:scoped.staffNote});
  await assert.rejects(()=>cleanupAccountAccess905Fixture({pool:inconsistent.pool,base,env,fixture:scoped}),/revision and audit do not agree/);
  assert.equal(inconsistent.calls.some(({sql})=>sql.startsWith('DELETE')),false);
});

test('a lost cleanup COMMIT acknowledgement is an error, never an acceptance PASS',async()=>{
  const db=database({fault:'commit'});
  await assert.rejects(()=>cleanupAccountAccess905Fixture({pool:db.pool,base,env,fixture:scoped}),/COMMIT/);
  assert.equal(db.released,1);
});

test('a lost setup COMMIT acknowledgement discovers and removes the exact committed fixture before failing',async()=>{
  const db=database({withFixture:false,fault:'first-commit'});
  await assert.rejects(()=>createAccountAccess905Fixture({pool:db.pool,base,env,email,accountId}),/controlled fixture setup failed/);
  assert.equal(db.state.assignments.length,0);assert.equal(db.state.grants.length,0);assert.equal(db.state.cases.length,0);
  assert.ok(db.calls.some(({sql})=>sql.startsWith('DELETE FROM platform_admin_assignments')));
});

test('uncertain cookie login preserves every unknown session, revokes the acknowledged bearer and never creates a staff grant',async()=>{
  const saved=Object.fromEntries(Object.keys(env).map(key=>[key,process.env[key]])),originalFetch=globalThis.fetch;
  Object.assign(process.env,env);
  const db=database({withFixture:false}),oldId='old-session',ownedId='owned-bearer',unknownId='unknown-after-lost-login';
  db.state.sessions.push({session_id:oldId,account_id:81,revoked_at:null});
  const token=signV2SessionToken(env.TOKEN_SECRET,81,ownedId);
  const requests=[];
  const response=(json,status=200)=>new Response(JSON.stringify(json),{status,headers:{'Cache-Control':'private, no-store'}});
  globalThis.fetch=async(url,options={})=>{
    const path=new URL(url).pathname;requests.push({path,options});
    if(path==='/health')return response({ok:true,db:true,deployment:{environment:'qa',revision:'a'.repeat(12)}});
    if(path==='/help/account-access/status.json')return response({available:false});
    if(path==='/account-access-assets/staff.js')return new Response(await readFile(new URL('../public/account-access/staff.js',import.meta.url)),
      {headers:{'Cache-Control':'private, no-store'}});
    if(path==='/api/admin/account-access')return response({code:'ACCOUNT_ACCESS_AUTH_REQUIRED'},401);
    if(path==='/api/auth/login'){
      db.state.sessions.push({session_id:unknownId,account_id:81,revoked_at:null});
      throw Error('Synthetic lost acknowledgement containing credentials must not be retained');
    }
    if(path==='/api/auth/logout'){
      assert.equal(options.headers.Authorization,'Bearer '+token);
      db.state.sessions.find(s=>s.session_id===ownedId).revoked_at=created;return response({ok:true});
    }
    throw Error('Unexpected local request');
  };
  try{
    await assert.rejects(()=>runAccountAccessTriage905Acceptance({pool:db.pool,base,env,secret:env.QA_AUTOMATION_SECRET,
      aliases:{customer:email},helpers:{qaAccountSession:async()=>{
        db.state.sessions.push({session_id:ownedId,account_id:81,revoked_at:null});
        return{accountId:81,token,password:'synthetic-private-password',alreadyVerified:true,emailDelivery:'already_verified'};
      }}}),error=>{
        assert.ok(error instanceof AggregateError);assert.equal(error.errors.length,2);
        assert.doesNotMatch(JSON.stringify(error.errors.map(e=>e.message)),/credentials|synthetic-private|v2\./);
        return true;
      });
    assert.equal(db.state.sessions.find(s=>s.session_id===oldId).revoked_at,null);
    assert.equal(db.state.sessions.find(s=>s.session_id===unknownId).revoked_at,null);
    assert.equal(db.state.sessions.find(s=>s.session_id===ownedId).revoked_at,created);
    assert.equal(db.calls.some(({sql})=>sql.startsWith('INSERT')),false);
    assert.equal(requests.filter(r=>r.path==='/api/auth/logout').length,1);
  }finally{
    globalThis.fetch=originalFetch;
    for(const [key,value] of Object.entries(saved))if(value===undefined)delete process.env[key];else process.env[key]=value;
  }
});

test('fixture cleanup and first logout failures still attempt the other owned logout and cannot publish PASS',async()=>{
  const saved=Object.fromEntries(Object.keys(env).map(key=>[key,process.env[key]])),originalFetch=globalThis.fetch;
  Object.assign(process.env,env);
  const db=database({withFixture:false,fault:'grant-delete'}),bearerId='owned-bearer',cookieId='owned-cookie';
  const bearer=signV2SessionToken(env.TOKEN_SECRET,81,bearerId),cookieToken=signV2SessionToken(env.TOKEN_SECRET,81,cookieId);
  const csrf='s'.repeat(43),logouts=[];
  const response=(json,status=200,headers={})=>new Response(JSON.stringify(json),{status,
    headers:{'Cache-Control':'private, no-store',...headers}});
  const audit=(event,target,before=null,after=null)=>db.state.audits.push({id:db.state.audits.length+1,actor_account_id:81,
    assignment_id:91,permission_code:'support.manage',country_code:'PH',territory_id:null,target_type:'guest_account_access',
    target_id:String(target),event_code:event,before_json:before,after_json:after,reason:'',correlation_id:''});
  globalThis.fetch=async(url,options={})=>{
    const path=new URL(url).pathname;
    if(path==='/health')return response({ok:true,db:true,deployment:{environment:'qa',revision:'a'.repeat(12)}});
    if(path==='/help/account-access/status.json')return response({available:false});
    if(path==='/account-access-assets/staff.js')return new Response(await readFile(new URL('../public/account-access/staff.js',import.meta.url)),
      {headers:{'Cache-Control':'private, no-store'}});
    if(path==='/api/auth/login'){
      db.state.sessions.push({session_id:cookieId,account_id:81,revoked_at:null});
      const headers=new Headers({'Cache-Control':'private, no-store'});
      headers.append('Set-Cookie','__Host-abl_session='+encodeURIComponent(cookieToken)+'; Path=/; Secure; SameSite=Lax; HttpOnly');
      headers.append('Set-Cookie','__Host-abl_csrf='+csrf+'; Path=/; Secure; SameSite=Lax');
      return new Response(JSON.stringify({auth_transport:'cookie'}),{headers});
    }
    if(path==='/api/me')return response({account:{id:81,account_mode:'company_test',test_role:'customer'}});
    if(path==='/api/auth/logout'){
      const id=options.headers.Authorization?bearerId:cookieId;logouts.push(id);
      if(id===bearerId)return response({error:'Synthetic unavailable'},503);
      db.state.sessions.find(s=>s.session_id===id).revoked_at=created;return response({ok:true});
    }
    if(path.startsWith('/api/admin/account-access')||path==='/admin/account-access'){
      if(!options.headers.Cookie)return response({code:'ACCOUNT_ACCESS_AUTH_REQUIRED'},401);
      if(!db.state.grants.some(g=>g.status==='active'))return response({code:'ACCOUNT_ACCESS_FORBIDDEN'},403);
      if(path==='/admin/account-access')return response({});
      const row=db.state.cases[0];
      if(path==='/api/admin/account-access'){
        audit('account_access_queue_read','queue');return response({items:[{id:row.id,status:row.status,revision:row.revision}]});
      }
      if(path.endsWith('/triage')){
        if(!options.headers['X-CSRF-Token'])return response({code:'CSRF_VALIDATION_FAILED'},403);
        const input=JSON.parse(options.body);
        if(input.revision!==row.revision)return response({code:'ACCOUNT_ACCESS_CHANGED'},409);
        audit('account_access_request_triaged',row.id,{status:row.status,revision:row.revision},{status:input.status,revision:row.revision+1});
        Object.assign(row,{status:input.status,revision:row.revision+1,staff_note:input.note,updated_at:'2026-11-30T04:51:00.000Z'});
        return response({id:row.id,status:row.status,revision:row.revision});
      }
      audit('account_access_request_read',row.id);return response(row);
    }
    throw Error('Unexpected local path');
  };
  try{
    await assert.rejects(()=>runAccountAccessTriage905Acceptance({pool:db.pool,base,env,secret:env.QA_AUTOMATION_SECRET,
      aliases:{customer:email},helpers:{qaAccountSession:async()=>{
        db.state.sessions.push({session_id:bearerId,account_id:81,revoked_at:null});
        return{accountId:81,token:bearer,password:'synthetic-private-password',alreadyVerified:true,emailDelivery:'already_verified'};
      }}}),error=>{
        assert.ok(error instanceof AggregateError);
        assert.ok(error.errors.some(e=>e.message.includes('exact fixture cleanup')));
        assert.ok(error.errors.some(e=>e.message.includes('owned session logout')));
        assert.doesNotMatch(error.message,/Synthetic private|synthetic-private|v2\./);
        return true;
      });
    assert.deepEqual(logouts,[bearerId,cookieId]);
    assert.equal(db.state.sessions.find(s=>s.session_id===cookieId).revoked_at,created);
    assert.equal(db.state.grants[0].status,'revoked','the earlier native revocation survives failed fixture cleanup');
    assert.equal(db.state.cases[0].revision,2);assert.equal(db.state.audits.length,3);
  }finally{
    globalThis.fetch=originalFetch;
    for(const [key,value] of Object.entries(saved))if(value===undefined)delete process.env[key];else process.env[key]=value;
  }
});
