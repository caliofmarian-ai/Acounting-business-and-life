/**
 * #863 real gateway acceptance. Only an existing classified company_test
 * Merchant is used; every business, product, stock row and session is synthetic.
 * Owner credential setup uses a new QA session, never an account password or an
 * existing session. Operator creation/pairing and every order use real HTTP APIs.
 */
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {createV2Session,markV2SessionStepUp} from './auth-session-core.js';
import {validateRuntimeSafety} from './runtime-safety.js';
import {TERMINAL_COOKIE} from './merchant-team-terminal-core.js';

export const MERCHANT_TEAM_TERMINAL_863_WAVE='merchant_team_terminal_863';
const positive=value=>Number.isSafeInteger(Number(value))&&Number(value)>0;
const uuid=value=>typeof value==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
const check=(condition,message)=>{if(!condition)throw new Error('Staff terminal QA: '+message)};
const loopback=base=>{
  let url;try{url=new URL(base)}catch{}
  check(url?.protocol==='http:'&&url.hostname==='127.0.0.1'&&!url.username&&!url.password&&
    url.pathname==='/'&&!url.search&&!url.hash,'an exact internal loopback origin is required');
  return url.origin;
};

export function assertTerminal863Safety({base,env=process.env}={}){
  loopback(base);
  const runtime=validateRuntimeSafety(env);
  const preview=runtime.previewService&&runtime.appEnvironment==='qa'&&/(?:^|_)(?:qa|test)$/.test(runtime.databaseName);
  const ci=env.STAFF_TERMINAL_HTTP_CI==='1'&&env.APP_ENV==='test'&&env.NODE_ENV==='test'&&
    env.RAILWAY_SERVICE_NAME==='accounting-terminal-ci'&&!env.DATABASE_URL&&
    env.PGHOST==='127.0.0.1'&&env.PGDATABASE==='abl_terminal_http_ci';
  check(preview||ci,'only isolated Preview or the exact disposable CI database is allowed');
  check(env.AUTH_EMAIL_PROVIDER==='disabled'&&env.ORDER_VOICE_AI_ENABLED==='0',
    'email transport and the paid AI provider must be explicitly disabled');
  check(!['1','true','yes','on'].includes(String(env.PAYMONGO_LIVE_ENABLED||'').toLowerCase()),'live payments must be disabled');
  for(const flag of ['MERCHANT_TEAM_ENABLED','MERCHANT_TEAM_TERMINAL_ENABLED','MERCHANT_TEAM_ORDER_CREATE_ENABLED'])
    check(env[flag]==='1','the isolated staff acceptance flags must be explicitly enabled');
  for(const key of ['TOKEN_SECRET','MERCHANT_TEAM_SECRET','MERCHANT_TEAM_PIN_PEPPER'])
    check(typeof env[key]==='string'&&env[key].length>=24,'dedicated server secrets are required');
  return{...runtime,databaseName:ci?'abl_terminal_http_ci':runtime.databaseName,ci};
}

/** Stateless requests keep owner and worker credentials explicitly separate. */
export function terminal863Http(base){
  const origin=loopback(base);
  return async(path,{method='GET',token='',body,cookie='',csrf='',headers={}}={})=>{
    check(typeof path==='string'&&path.startsWith('/')&&!path.startsWith('//'),'invalid local request path');
    const response=await fetch(origin+path,{method,redirect:'error',cache:'no-store',signal:AbortSignal.timeout(25000),
      headers:{Accept:'application/json',...(token?{Authorization:'Bearer '+token}:{}),
        ...(body===undefined?{}:{'Content-Type':'application/json'}),...(cookie?{Cookie:cookie}:{}),
        ...(csrf?{'x-team-csrf-token':csrf}:{}),...headers},
      ...(body===undefined?{}:{body:JSON.stringify(body)})});
    const text=await response.text();let json=null;try{json=JSON.parse(text)}catch{}
    const setCookies=response.headers.getSetCookie?.()||[response.headers.get('set-cookie')||''];
    const worker=setCookies.find(value=>value.startsWith(TERMINAL_COOKIE+'='))||'';
    return{status:response.status,json,text,headers:response.headers,
      cookie:worker?worker.split(';',1)[0]:'',setCookies};
  };
}

async function databaseTarget(pool,name){
  const actual=await pool.query('SELECT current_database() AS name');
  check(actual.rows[0]?.name===name,'database pool does not match the explicitly approved isolated target');
}

export async function createTerminal863Fixture({pool,base,env=process.env,ownerAccountId}={}){
  const safety=assertTerminal863Safety({base,env});await databaseTarget(pool,safety.databaseName);
  check(positive(ownerAccountId),'an existing company_test Merchant account ID is required');
  const marker=crypto.randomUUID();
  const fixture={marker,databaseName:safety.databaseName,ownerAccountId:Number(ownerAccountId),
    businessName:'QA staff terminal 863 '+marker,productName:'QA 863 rice '+marker,
    inventoryName:'QA 863 stock '+marker,operatorName:'QA 863 operator '+marker,
    customerName:'QA 863 customer '+marker,ownerSessionAgent:'QA staff terminal 863 '+marker,
    businessId:null,productId:null,inventoryId:null,operatorId:null,ownerSessionId:null,
    pin:String(crypto.randomInt(10000000,100000000))};
  const client=await pool.connect();
  try{
    await client.query('BEGIN');
    const account=await client.query(`SELECT a.id FROM accounts a JOIN profiles p ON p.account_id=a.id
      AND p.role='merchant' AND p.enabled=TRUE WHERE a.id=$1 AND a.account_mode='company_test'
      AND a.test_role='merchant' AND a.auth_status='active' AND a.email_verified_at IS NOT NULL
      FOR SHARE OF a,p`,[fixture.ownerAccountId]);
    check(account.rowCount===1,'the existing verified company_test Merchant identity is required');
    fixture.businessId=Number((await client.query("INSERT INTO businesses(name,country_code,currency_code) VALUES($1,'PH','PHP') RETURNING id",[fixture.businessName])).rows[0].id);
    await client.query("INSERT INTO business_memberships(business_id,account_id,membership_role,active) VALUES($1,$2,'owner',TRUE)",[fixture.businessId,fixture.ownerAccountId]);
    await client.query("INSERT INTO profile_business_bindings(account_id,role,business_id,status,is_primary) VALUES($1,'merchant',$2,'active',FALSE)",[fixture.ownerAccountId,fixture.businessId]);
    fixture.inventoryId=Number((await client.query(`INSERT INTO inventory
      (business_id,item,unit,base_unit,quantity,unit_cost,inventory_type,inventory_domain,stock_role,storage_condition,storage_area_type)
      VALUES($1,$2,'pcs','pcs',10,5,'ingredient','food','ingredient','dry','pantry') RETURNING id`,
    [fixture.businessId,fixture.inventoryName])).rows[0].id);
    fixture.productId=Number((await client.query(`INSERT INTO products(business_id,name,category,selling_price,active)
      VALUES($1,$2,'Controlled QA',35,TRUE) RETURNING id`,[fixture.businessId,fixture.productName])).rows[0].id);
    await client.query('INSERT INTO recipes(product_id,inventory_id,quantity) VALUES($1,$2,1)',[fixture.productId,fixture.inventoryId]);
    const session=await createV2Session(client,env.TOKEN_SECRET,fixture.ownerAccountId,{userAgent:fixture.ownerSessionAgent});
    fixture.ownerToken=session.token;fixture.ownerSessionId=session.sessionId;
    await client.query('COMMIT');
  }catch(error){
    await client.query('ROLLBACK').catch(()=>{});
    // A COMMIT acknowledgement may be lost; cleanup discovers committed rows
    // by this marker and never assumes an exception means nothing was saved.
    if(positive(fixture.businessId)){
      client.release();
      try{await cleanupTerminal863Fixture({pool,fixture})}catch{throw new Error('Staff terminal QA setup failed and exact fixture cleanup requires review');}
      throw error;
    }
    client.release();throw error;
  }
  client.release();
  try{
    const http=terminal863Http(base),owner=(path,options={})=>http(path,{token:fixture.ownerToken,...options});
    const me=await owner('/api/me');
    check(me.status===200&&Number(me.json?.account?.id)===fixture.ownerAccountId&&
      me.json?.account?.account_mode==='company_test'&&me.json?.account?.test_role==='merchant',
      'the real HTTP owner session did not retain its controlled identity');
    const input={business_id:fixture.businessId,name:fixture.operatorName,role:'order_operator',pin:fixture.pin};
    const unverified=await owner('/api/orders/team/operators',{method:'POST',body:input});
    check(unverified.status===428&&unverified.json?.code==='TEAM_OWNER_STEP_UP_REQUIRED',
      'operator management must reject the fresh session before owner step-up');
    // Synthetic QA credential evidence belongs only to the newly created,
    // marker-labelled session. Existing passwords and sessions stay untouched.
    const verified=await markV2SessionStepUp(pool,{accountId:fixture.ownerAccountId,sessionId:fixture.ownerSessionId});
    check(Boolean(verified),'new QA owner session step-up was not recorded');
    const added=await owner('/api/orders/team/operators',{method:'POST',body:input});
    check(added.status===200&&uuid(added.json?.operator?.id)&&Number(added.json.operator.business_id)===fixture.businessId,
      'the real owner API did not create its isolated operator');
    fixture.operatorId=added.json.operator.id;
    const paired=await owner('/api/orders/team/terminal/pair',{method:'POST',body:{business_id:fixture.businessId}});
    check(paired.status===200&&/^[A-Za-z0-9_-]{30,100}$/.test(paired.json?.pair_code||''),
      'the real owner API did not issue its private pairing code');
    fixture.pairCode=paired.json.pair_code;fixture.pairExpiresAt=paired.json.expires_at;
    return fixture;
  }catch(error){
    try{await cleanupTerminal863Fixture({pool,fixture})}catch{throw new Error('Staff terminal QA setup failed and exact fixture cleanup requires review');}
    throw error;
  }
}

/**
 * Discover this business's orders even when their HTTP response was lost.
 * Validate names, identity, per-order attribution and the absence of money
 * before deleting anything. Any ownership mismatch rolls the entire cleanup back.
 */
export async function cleanupTerminal863Fixture({pool,fixture:f}={}){
  check(f&&uuid(f.marker)&&positive(f.ownerAccountId)&&positive(f.businessId)&&
    f.businessName==='QA staff terminal 863 '+f.marker&&f.customerName==='QA 863 customer '+f.marker&&
    f.operatorName==='QA 863 operator '+f.marker&&f.productName==='QA 863 rice '+f.marker&&
    f.inventoryName==='QA 863 stock '+f.marker&&f.ownerSessionAgent==='QA staff terminal 863 '+f.marker,
    'cleanup scope is invalid');
  check(f.databaseName==='abl_terminal_http_ci'||/(?:^|_)(?:qa|test)$/.test(f.databaseName||''),'cleanup database classification is invalid');
  await databaseTarget(pool,f.databaseName);
  const client=await pool.connect();
  try{
    await client.query('BEGIN');
    const owner=await client.query("SELECT id FROM accounts WHERE id=$1 AND account_mode='company_test' AND test_role='merchant' FOR SHARE",[f.ownerAccountId]);
    check(owner.rowCount===1,'cleanup owner is no longer a classified company_test Merchant');
    const business=await client.query('SELECT name FROM businesses WHERE id=$1',[f.businessId]);
    if(business.rowCount===0){
      const session=await client.query('SELECT account_id,user_agent FROM account_sessions WHERE session_id=$1 FOR UPDATE',[f.ownerSessionId]);
      check(!session.rowCount||Number(session.rows[0].account_id)===f.ownerAccountId&&session.rows[0].user_agent===f.ownerSessionAgent,
        'cleanup owner session mismatch');
      await client.query('DELETE FROM account_sessions WHERE session_id=$1 AND account_id=$2 AND user_agent=$3',[f.ownerSessionId,f.ownerAccountId,f.ownerSessionAgent]);
      await client.query('COMMIT');return{removed:true,orders:0};
    }
    check(business.rowCount===1&&business.rows[0].name===f.businessName,'cleanup business ownership mismatch');
    // Match confirmation's operator-before-business lock order. An unfinished
    // HTTP request may still be committing when its browser has timed out.
    const operators=await client.query('SELECT id,owner_account_id,created_by_account_id,display_name FROM merchant_team_operators WHERE business_id=$1 ORDER BY id FOR NO KEY UPDATE',[f.businessId]);
    check(operators.rows.every(o=>Number(o.owner_account_id)===f.ownerAccountId&&Number(o.created_by_account_id)===f.ownerAccountId&&o.display_name===f.operatorName),
      'cleanup operator ownership mismatch');
    const operatorIds=operators.rows.map(o=>o.id);
    const lockedBusiness=await client.query('SELECT name FROM businesses WHERE id=$1 FOR UPDATE',[f.businessId]);
    check(lockedBusiness.rowCount===1&&lockedBusiness.rows[0].name===f.businessName,'cleanup business changed during authorization');
    const memberships=await client.query('SELECT account_id,membership_role FROM business_memberships WHERE business_id=$1 FOR UPDATE',[f.businessId]);
    check(memberships.rowCount===1&&Number(memberships.rows[0].account_id)===f.ownerAccountId&&memberships.rows[0].membership_role==='owner',
      'cleanup business membership mismatch');
    const products=await client.query('SELECT id,name FROM products WHERE business_id=$1 FOR UPDATE',[f.businessId]);
    const inventory=await client.query('SELECT id,item,quantity FROM inventory WHERE business_id=$1 FOR UPDATE',[f.businessId]);
    check(products.rowCount===1&&Number(products.rows[0].id)===f.productId&&products.rows[0].name===f.productName,
      'cleanup product ownership mismatch');
    check(inventory.rowCount===1&&Number(inventory.rows[0].id)===f.inventoryId&&inventory.rows[0].item===f.inventoryName&&Number(inventory.rows[0].quantity)===10,
      'cleanup inventory ownership or physical stock mismatch');
    const orders=await client.query('SELECT id,customer_name_snapshot,customer_account_id,payment_status,paid_amount,payment_method FROM orders WHERE business_id=$1 FOR UPDATE',[f.businessId]);
    check(orders.rows.every(o=>o.customer_name_snapshot===f.customerName&&o.customer_account_id==null&&o.payment_status==='unpaid'&&Number(o.paid_amount)===0&&o.payment_method==='cash'),
      'cleanup found an unowned or financially changed order');
    const orderIds=orders.rows.map(o=>Number(o.id));
    const audit=await client.query(`SELECT a.order_id,a.owner_account_id,a.operator_id,a.terminal_session_id,a.request_key_hash,a.quote_hash,
      a.confirmation_method,a.order_source,c.order_id confirmed_order,c.operator_id confirmed_operator,
      c.terminal_session_id confirmed_session,c.request_key_hash confirmed_request,c.quote_hash confirmed_quote
      FROM merchant_team_order_attribution a LEFT JOIN merchant_team_order_confirmations c
      ON c.order_id=a.order_id AND c.business_id=a.business_id WHERE a.business_id=$1`,[f.businessId]);
    check(audit.rowCount===orderIds.length&&audit.rows.every(a=>orderIds.includes(Number(a.order_id))&&
      Number(a.owner_account_id)===f.ownerAccountId&&operatorIds.includes(a.operator_id)&&
      Number(a.confirmed_order)===Number(a.order_id)&&a.confirmed_operator===a.operator_id&&
      a.confirmed_session===a.terminal_session_id&&a.confirmed_request===a.request_key_hash&&a.confirmed_quote===a.quote_hash&&
      a.confirmation_method==='staff_pin'&&['manual_counter','voice'].includes(a.order_source)),
      'cleanup order attribution does not prove this fixture created every order');
    const economic=await client.query(`SELECT
      (SELECT COUNT(*)::int FROM order_payments WHERE order_id=ANY($2::bigint[])) payments,
      (SELECT COUNT(*)::int FROM transactions WHERE business_id=$1) transactions,
      (SELECT COUNT(*)::int FROM order_stock_consumptions WHERE order_id=ANY($2::bigint[])) consumptions,
      (SELECT COUNT(*)::int FROM product_sales WHERE business_id=$1) sales`,[f.businessId,orderIds]);
    check(Object.values(economic.rows[0]).every(n=>Number(n)===0),'cleanup refuses to erase payment, ledger or stock-consumption evidence');
    const reservations=await client.query('SELECT stock_kind,stock_ref_id,order_id FROM order_stock_reservations WHERE business_id=$1',[f.businessId]);
    check(reservations.rows.every(r=>r.stock_kind==='inventory'&&Number(r.stock_ref_id)===f.inventoryId&&orderIds.includes(Number(r.order_id))),
      'cleanup reservation ownership mismatch');
    const sessions=await client.query('SELECT owner_account_id,operator_id FROM merchant_team_terminal_sessions WHERE business_id=$1 FOR UPDATE',[f.businessId]);
    check(sessions.rows.every(s=>Number(s.owner_account_id)===f.ownerAccountId&&operatorIds.includes(s.operator_id)),
      'cleanup terminal session ownership mismatch');
    const ownerSession=await client.query('SELECT account_id,user_agent FROM account_sessions WHERE session_id=$1 FOR UPDATE',[f.ownerSessionId]);
    check(ownerSession.rowCount===1&&Number(ownerSession.rows[0].account_id)===f.ownerAccountId&&ownerSession.rows[0].user_agent===f.ownerSessionAgent,
      'cleanup owner credential ownership mismatch');
    await client.query('DELETE FROM merchant_team_order_confirmations WHERE business_id=$1',[f.businessId]);
    await client.query('DELETE FROM merchant_team_order_attribution WHERE business_id=$1',[f.businessId]);
    await client.query('DELETE FROM orders WHERE business_id=$1',[f.businessId]);
    await client.query('DELETE FROM merchant_team_events WHERE business_id=$1',[f.businessId]);
    await client.query('DELETE FROM merchant_team_terminal_sessions WHERE business_id=$1',[f.businessId]);
    await client.query('DELETE FROM merchant_team_terminal_pairs WHERE business_id=$1',[f.businessId]);
    await client.query('DELETE FROM merchant_team_operators WHERE business_id=$1',[f.businessId]);
    await client.query('DELETE FROM recipes WHERE product_id=$1 AND inventory_id=$2',[f.productId,f.inventoryId]);
    await client.query('DELETE FROM products WHERE id=$1 AND business_id=$2',[f.productId,f.businessId]);
    await client.query('DELETE FROM inventory WHERE id=$1 AND business_id=$2',[f.inventoryId,f.businessId]);
    await client.query('DELETE FROM account_business_preferences WHERE business_id=$1 AND account_id=$2',[f.businessId,f.ownerAccountId]);
    await client.query('DELETE FROM profile_business_bindings WHERE business_id=$1 AND account_id=$2',[f.businessId,f.ownerAccountId]);
    await client.query('DELETE FROM business_memberships WHERE business_id=$1 AND account_id=$2',[f.businessId,f.ownerAccountId]);
    await client.query('DELETE FROM businesses WHERE id=$1 AND name=$2',[f.businessId,f.businessName]);
    await client.query('DELETE FROM account_sessions WHERE session_id=$1 AND account_id=$2 AND user_agent=$3',[f.ownerSessionId,f.ownerAccountId,f.ownerSessionAgent]);
    const remaining=await client.query(`SELECT
      (SELECT COUNT(*)::int FROM businesses WHERE id=$1) businesses,
      (SELECT COUNT(*)::int FROM orders WHERE business_id=$1) orders,
      (SELECT COUNT(*)::int FROM merchant_team_operators WHERE business_id=$1) operators,
      (SELECT COUNT(*)::int FROM account_sessions WHERE session_id=$2) sessions`,[f.businessId,f.ownerSessionId]);
    check(Object.values(remaining.rows[0]).every(n=>Number(n)===0),'cleanup left fixture records');
    await client.query('COMMIT');return{removed:true,orders:orderIds.length};
  }catch(error){await client.query('ROLLBACK').catch(()=>{});throw error}
  finally{client.release()}
}

export async function runMerchantTeamTerminal863Acceptance({pool,base,env=process.env,aliases,ownerAccountId}={}){
  const safety=assertTerminal863Safety({base,env});await databaseTarget(pool,safety.databaseName);
  if(!positive(ownerAccountId)){
    check(typeof aliases?.merchant==='string','the existing Merchant QA alias is required');
    const owner=await pool.query("SELECT id FROM accounts WHERE LOWER(email)=$1 AND account_mode='company_test' AND test_role='merchant'",[aliases.merchant.toLowerCase()]);
    check(owner.rowCount===1,'the controlled Merchant alias is not unique');ownerAccountId=Number(owner.rows[0].id);
  }
  const f=await createTerminal863Fixture({pool,base,env,ownerAccountId});let checks=0,removed=false;
  const exact=(actual,wanted,label)=>{assert.equal(actual,wanted,'Staff terminal 863: '+label);checks++};
  const truth=(value,label)=>{assert.ok(value,'Staff terminal 863: '+label);checks++};
  const http=terminal863Http(base),owner=(path,options={})=>http(path,{token:f.ownerToken,...options});
  let cookie='',session=null;
  const worker=(path,options={})=>http('/api/orders/operator'+path,{cookie,csrf:session?.csrf_token,...options});
  const counts=async()=> (await pool.query(`SELECT
    (SELECT COUNT(*)::int FROM orders WHERE business_id=$1) orders,
    (SELECT COUNT(*)::int FROM merchant_team_order_attribution WHERE business_id=$1) attributions,
    (SELECT COUNT(*)::int FROM order_stock_reservations WHERE business_id=$1) reservations,
    (SELECT COALESCE(SUM(quantity_reserved),0)::numeric FROM order_stock_reservations WHERE business_id=$1 AND state='reserved') reserved,
    (SELECT COUNT(*)::int FROM order_payments p JOIN orders o ON o.id=p.order_id WHERE o.business_id=$1) payments,
    (SELECT COUNT(*)::int FROM transactions WHERE business_id=$1) transactions,
    (SELECT quantity FROM inventory WHERE id=$2 AND business_id=$1) physical`,[f.businessId,f.inventoryId])).rows[0];
  const assertCount=async n=>{
    const c=await counts();for(const name of ['orders','attributions','reservations'])exact(c[name],n,'one '+name+' row per explicit order');
    exact(Number(c.reserved),n*2,'one stock reservation per explicit order');exact(Number(c.physical),10,'reservation does not consume physical stock');
    exact(c.payments,0,'no payment recorded');exact(c.transactions,0,'no ledger transaction recorded');
  };
  const start=async pairCode=>{
    const login=await http('/api/orders/operator/pair/start',{method:'POST',cookie,body:{pair_code:pairCode,operator_id:f.operatorId,pin:f.pin}});
    exact(login.status,200,'individual PIN starts real staff session');truth(login.cookie.startsWith(TERMINAL_COOKIE+'='),'opaque worker cookie issued');
    const raw=login.setCookies.find(s=>s.startsWith(TERMINAL_COOKIE+'='))||'';
    truth(/; Secure/i.test(raw)&&/; HttpOnly/i.test(raw)&&/; SameSite=Strict/i.test(raw)&&!(/; Domain=/i.test(raw)),'staff cookie security attributes');
    cookie=login.cookie;const current=await worker('/session');exact(current.status,200,'real worker session');session=current.json;
    exact(session.business_id,f.businessId,'worker exact business');exact(session.operator.id,f.operatorId,'worker exact operator');
    truth(uuid(session.session_id)&&/^[a-f0-9]{64}$/.test(session.csrf_token),'session and CSRF binding');
    exact(session.capabilities.order_create,true,'explicit order-create capability');exact(session.capabilities.ai_draft,false,'manual-only acceptance keeps AI disabled');
    for(const permission of ['money','refund','admin'])exact(session.capabilities[permission],false,'staff '+permission+' unavailable');
  };
  const approval=async()=>{
    const draft={status:'unposted_draft',business_id:f.businessId,session_id:session.draft_session_id,customer_name:f.customerName,
      lines:[{source_kind:'product',product_id:f.productId,name:f.productName,quantity:2,variant_id:null,modifier_option_ids:[]}]};
    const quoted=await worker('/quote',{method:'POST',body:{draft}});exact(quoted.status,200,'real authoritative manual quote');
    exact(quoted.json.creates_orders,false,'quote creates no order');exact(quoted.json.stock_reserved,false,'quote reserves no stock');
    exact(quoted.json.quote.order_source,'manual_counter','source is signed');exact(quoted.json.quote.total_centavos,7000,'canonical Catalog total');
    const signed_quote={quote:quoted.json.quote,signature:quoted.json.signature},request_key='qa863_'+crypto.randomUUID().replaceAll('-','');
    const prepared=await worker('/approval',{method:'POST',body:{signed_quote,request_key}});
    exact(prepared.status,200,'bound approval challenge');
    const qh=crypto.createHash('sha256').update(JSON.stringify(signed_quote.quote)+'.'+signed_quote.signature).digest('hex');
    exact(prepared.json.business_id,f.businessId,'approval business');exact(prepared.json.operator_id,f.operatorId,'approval operator');
    exact(prepared.json.terminal_session_id,session.session_id,'approval session');exact(prepared.json.request_key,request_key,'approval request');
    exact(prepared.json.quote_hash,qh,'approval signed quote');truth(uuid(prepared.json.challenge_id),'opaque challenge');
    return{signed_quote,request_key,challenge_id:prepared.json.challenge_id,operator_confirmed:true,pin:f.pin,binding:prepared.json};
  };
  const binding=(result,p)=>{
    for(const key of ['business_id','operator_id','terminal_session_id','request_key','quote_hash'])exact(result[key],p.binding[key],'acknowledgement '+key);
  };
  try{
    exact((await http('/api/orders/operator/session')).status,401,'anonymous session denied');
    exact((await owner('/api/orders/operator/session')).status,409,'account bearer cannot become a worker');
    const roster=await http('/api/orders/operator/pair/operators',{method:'POST',body:{pair_code:f.pairCode}});
    exact(roster.status,200,'one-time code exposes only operator choices');
    truth(roster.json.operators.some(o=>o.id===f.operatorId&&o.name===f.operatorName),'the named worker is selectable');
    truth(!/pin_hash|pin_salt|ownerToken|password/.test(JSON.stringify(roster.json)),'roster has no credential material');
    await start(f.pairCode);await assertCount(0);
    const catalog=await worker('/catalog');exact(catalog.status,200,'real shared Catalog');
    truth(catalog.json.products.some(p=>p.id===f.productId&&p.source_kind==='product'),'canonical existing product visible');
    truth(!/unit_cost|estimated_cogs|gross_profit/.test(JSON.stringify(catalog.json)),'worker Catalog excludes owner cost data');
    const first=await approval();await assertCount(0);
    exact((await worker('/confirm',{method:'POST',body:first,csrf:''})).status,403,'fresh PIN cannot bypass CSRF');
    const bad=await worker('/confirm',{method:'POST',body:{...first,pin:'wrong'}});
    exact(bad.status,403,'wrong PIN refused');exact(bad.json.code,'STAFF_PIN_REJECTED','wrong PIN has retry-safe code');
    exact(Object.hasOwn(bad.json,'order_created'),false,'PIN denial never discards pending request');
    const attempts=await pool.query('SELECT SUM(attempt_count)::int n FROM merchant_team_pin_attempts WHERE operator_id=$1',[f.operatorId]);
    exact(attempts.rows[0].n,1,'wrong PIN attempt survived the HTTP rejection');await assertCount(0);
    const simultaneous=await Promise.all([worker('/confirm',{method:'POST',body:first}),worker('/confirm',{method:'POST',body:first})]);
    assert.deepEqual(simultaneous.map(r=>r.status).sort(),[200,201]);checks++;
    exact(simultaneous[0].json.order_id,simultaneous[1].json.order_id,'concurrent confirmations return one order');
    for(const response of simultaneous){binding(response.json,first);exact(response.json.payment_status,'unpaid','created order is unpaid');exact(Number(response.json.total),70,'created order exact total');}
    await assertCount(1);
    const recovered=await worker('/confirm',{method:'POST',body:{...first,pin:''}});exact(recovered.status,200,'retry needs no second PIN');
    exact(recovered.json.replayed,true,'retry is explicitly read only');exact(recovered.json.order_id,simultaneous[0].json.order_id,'retry returns original order');binding(recovered.json,first);
    const changed=await approval();
    await pool.query('UPDATE products SET selling_price=36 WHERE id=$1 AND business_id=$2 AND name=$3',[f.productId,f.businessId,f.productName]);
    const rejected=await worker('/confirm',{method:'POST',body:changed});exact(rejected.status,409,'changed price refused');
    exact(rejected.json.order_created,false,'changed order receives definite no-order acknowledgement');binding(rejected.json,changed);
    await pool.query('UPDATE products SET selling_price=35 WHERE id=$1 AND business_id=$2 AND name=$3',[f.productId,f.businessId,f.productName]);
    const stillClosed=await worker('/confirm',{method:'POST',body:changed});exact(stillClosed.json.order_created,false,'old rejected request never resurrects');await assertCount(1);
    const oldCookie=cookie,oldSession=session;
    exact((await worker('/logout',{method:'POST',body:{}})).status,200,'worker logout');
    exact((await worker('/session')).status,401,'logout revokes staff session');
    const freshPair=await owner('/api/orders/team/terminal/pair',{method:'POST',body:{business_id:f.businessId}});
    exact(freshPair.status,200,'owner issues new shift pairing');await start(freshPair.json.pair_code);
    truth(session.session_id!==oldSession.session_id,'new shift never reuses old session');
    exact((await http('/api/orders/operator/confirm',{method:'POST',cookie:oldCookie,csrf:oldSession.csrf_token,body:first})).status,401,
      'old shift cannot replay its order after logout');
    const newOrder=await approval(),created=await worker('/confirm',{method:'POST',body:newOrder});
    exact(created.status,201,'fresh shift can explicitly create another order');binding(created.json,newOrder);await assertCount(2);
    const disabled=await owner('/api/orders/team/operators/'+f.operatorId+'/disable',{method:'PATCH',body:{business_id:f.businessId}});
    exact(disabled.status,200,'owner revokes just this operator');
    const replayDenied=await worker('/confirm',{method:'POST',body:newOrder});exact(replayDenied.status,401,'revoked operator cannot replay an existing order');
    truth(!Object.hasOwn(replayDenied.json,'order_id')&&!Object.hasOwn(replayDenied.json,'order_created'),'revocation reveals no order acknowledgement');
    exact((await worker('/logout',{method:'POST',body:{}})).status,200,'disabled worker can still end its browser shift');
    await assertCount(2);
  }finally{
    const cleanup=await cleanupTerminal863Fixture({pool,fixture:f});removed=cleanup.removed;
  }
  return{status:'PASS',wave:MERCHANT_TEAM_TERMINAL_863_WAVE,checks,fixtures_removed:removed,
    authenticated_company_test:true,individual_pin:true,canonical_order:true,atomic_stock_attribution:true,
    concurrent_retry_exactly_once:true,live_revocation_on_replay:true,price_change_closed:true,
    payments_created:0,ledger_transactions_created:0,ai_provider_calls:0};
}
