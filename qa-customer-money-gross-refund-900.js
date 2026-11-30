import crypto from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';
import {validateRuntimeSafety} from './runtime-safety.js';

export const CUSTOMER_MONEY_GROSS_REFUND_900_WAVE='customer_money_gross_refund_900';
const API='/api/profile-money/customer';
const positiveId=value=>Number.isSafeInteger(Number(value))&&Number(value)>0;
const fail=message=>{throw new Error('Customer Money 900 QA: '+message)};
const equal=(actual,expected,message)=>{if(!isDeepStrictEqual(actual,expected))fail(message)};
const markerPattern=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

// The distinct disposable CI service is never represented as Railway Preview.
// Both paths are checked before credentials, fixtures or HTTP writes.
export function assertCustomerMoneyGrossRefund900Safety({base,env=process.env}){
  const runtime=validateRuntimeSafety(env);
  let url;try{url=new URL(base)}catch{fail('requires the loopback HTTP origin.')}
  if(url.protocol!=='http:'||url.hostname!=='127.0.0.1'||url.username||url.password||
     url.pathname!=='/'||url.search||url.hash)fail('requires the loopback HTTP origin.');
  const ci=env.RAILWAY_SERVICE_NAME==='accounting-customer-money-ci'&&
    env.NODE_ENV==='test'&&env.APP_ENV==='test'&&env.ABL_CUSTOMER_MONEY_CI==='1'&&
    env.PGHOST==='127.0.0.1'&&env.PGDATABASE==='abl_customer_money_ci'&&!env.DATABASE_URL&&
    /^[0-9a-f]{40}$/.test(String(env.CUSTOMER_MONEY_900_REVISION||''))&&
    env.CUSTOMER_MONEY_900_REVISION===env.RAILWAY_GIT_COMMIT_SHA;
  if(!ci&&(!runtime.previewService||runtime.appEnvironment!=='qa'||
      !/(?:^|_)(?:qa|test)$/.test(runtime.databaseName)))
    fail('requires isolated accounting-preview QA or the exact guarded disposable CI service.');
  if(env.PAYMONGO_MODE!=='test'||env.PAYMONGO_LIVE_ENABLED!=='false')
    fail('requires test mode with live payments explicitly disabled.');
  if(env.AUTH_EMAIL_PROVIDER!=='disabled')fail('requires AUTH_EMAIL_PROVIDER=disabled.');
  return{...runtime,disposableCi:ci,databaseName:ci?env.PGDATABASE:runtime.databaseName};
}

export async function assertCustomerMoney900Database({pool,runtime}){
  const sql=`SELECT current_database() AS name,host(inet_server_addr()) AS address,
    current_setting('server_version_num')::int AS version,clock_timestamp()::text AS started_at`;
  if(!runtime.disposableCi){
    const database=await pool.query(sql);
    equal(database.rows[0]?.name,runtime.databaseName,'database target mismatch.');
    return database;
  }
  const client=await pool.connect();
  try{
    // A Docker PostgreSQL service sees its bridge address inside the container.
    // The client socket proves the actual destination; DB/version are then read
    // on that same acquired connection, before any credentials or fixture writes.
    if(client.connection?.stream?.remoteAddress!=='127.0.0.1')
      fail('disposable CI requires the actual loopback PostgreSQL client connection.');
    const database=await client.query(sql);
    equal(database.rows[0]?.name,runtime.databaseName,'database target mismatch.');
    const version=Number(database.rows[0]?.version);
    if(!Number.isSafeInteger(version)||version<160000)
      fail('disposable CI requires PostgreSQL 16+.');
    return database;
  }finally{client.release()}
}

const MONEY_FIELDS=['purchase_value','confirmed_payments','outstanding_purchases','refunded','pending_payments','pending_refunds'];
const COUNT_FIELDS=['order_count','failed_payment_count'];
const cents=value=>{
  if(typeof value!=='number'||!Number.isFinite(value))fail('summary contains an invalid monetary value.');
  const n=Math.round(value*100);
  if(!Number.isSafeInteger(n))fail('summary amount exceeds exact-cent comparison.');
  return n;
};
export function assertCustomerMoney900Delta(actual,baseline,delta={}){
  if(!actual||!baseline)fail('summary is missing.');
  for(const field of MONEY_FIELDS)
    equal(cents(actual[field])-cents(baseline[field]),cents(delta[field]??0),'incorrect '+field+' delta.');
  for(const field of COUNT_FIELDS){
    if(!Number.isSafeInteger(actual[field])||!Number.isSafeInteger(baseline[field]))fail('invalid '+field+'.');
    equal(actual[field]-baseline[field],delta[field]??0,'incorrect '+field+' delta.');
  }
}

// Fingerprints remain in memory. They cover the existing controlled accounts as
// well as our synthetic rows, so a GET cannot quietly change a payment/ledger.
const ECONOMIC_TABLES=[
  ['payment_intents','t.payer_account_id=ANY($1::bigint[])'],
  ['refunds','t.payment_intent_id IN (SELECT id FROM payment_intents WHERE payer_account_id=ANY($1::bigint[]))'],
  ['orders','t.customer_account_id=ANY($1::bigint[])'],
  ['order_payments','t.order_id IN (SELECT id FROM orders WHERE customer_account_id=ANY($1::bigint[]))'],
  ['payment_attempts','t.payment_intent_id IN (SELECT id FROM payment_intents WHERE payer_account_id=ANY($1::bigint[]))'],
  ['payment_allocations','t.payment_intent_id IN (SELECT id FROM payment_intents WHERE payer_account_id=ANY($1::bigint[]))'],
  ['payment_audit_events','t.payment_intent_id IN (SELECT id FROM payment_intents WHERE payer_account_id=ANY($1::bigint[]))'],
  ...['profile_money_entries','profile_money_movements','profile_financial_accounts','profile_budget_envelopes',
    'profile_finance_audit_events','account_financial_destinations','account_saved_payment_methods',
    'account_money_audit_events'].map(table=>[table,'t.account_id=ANY($1::bigint[])'])
];
async function economicFingerprint(pool,accountIds){
  const sql='SELECT '+ECONOMIC_TABLES.map(([table,where])=>
    `(SELECT md5(COALESCE(jsonb_agg(to_jsonb(t) ORDER BY t.id),'[]'::jsonb)::text) FROM ${table} t WHERE ${where}) AS ${table}`).join(',');
  const result=await pool.query(sql,[accountIds]);
  if(result.rowCount!==1)fail('economic fingerprint is unavailable.');
  return result.rows[0];
}

function validateFixtures(marker,payments,refunds){
  const prefix='qa900-'+marker+'-';
  if(!markerPattern.test(marker)||!Array.isArray(payments)||!Array.isArray(refunds)||payments.length>24||refunds.length>24||
      payments.some(p=>!(p.id==null||positiveId(p.id))||!positiveId(p.payerId)||!positiveId(p.sourceId)||
        !['customer','merchant'].includes(p.role)||!String(p.publicId).startsWith(prefix)||
        p.key!==p.publicId||p.reference!=='qa900:'+marker)||
      new Set(payments.map(p=>p.publicId)).size!==payments.length||
      refunds.some(r=>!(r.id==null||positiveId(r.id))||!positiveId(r.paymentIntentId)||!positiveId(r.payerId)||
        !String(r.publicId).startsWith(prefix)||r.reason!=='QA synthetic refund 900 '+marker||
        !payments.some(p=>p.id===r.paymentIntentId&&p.payerId===r.payerId))||
      new Set(refunds.map(r=>r.publicId)).size!==refunds.length)fail('cleanup scope is invalid.');
}

// Planned public IDs are retained before each INSERT. If its acknowledgement was
// lost, this lookup recovers only the exact marker + owner + source tuple.
export async function cleanupCustomerMoneyGrossRefund900Fixtures({pool,marker,payments,refunds}){
  validateFixtures(marker,payments,refunds);
  if(!payments.length&&!refunds.length)return;
  const client=await pool.connect();
  try{
    await client.query('BEGIN');
    const found=await client.query(`SELECT p.*,a.account_mode,a.test_role FROM payment_intents p
      JOIN accounts a ON a.id=p.payer_account_id
      WHERE p.client_reference=$1 OR p.id=ANY($2::bigint[]) OR p.public_id=ANY($3::text[])
      FOR UPDATE OF p`,['qa900:'+marker,payments.filter(p=>p.id).map(p=>p.id),payments.map(p=>p.publicId)]);
    for(const row of found.rows){
      const own=payments.find(p=>p.publicId===row.public_id);
      if(!own||(own.id!=null&&Number(row.id)!==own.id)||Number(row.payer_account_id)!==own.payerId||
          row.account_mode!=='company_test'||row.test_role!==own.role||row.idempotency_key!==own.key||
          row.client_reference!==own.reference||row.source_type!=='external'||Number(row.source_id)!==own.sourceId||
          row.provider_code!==''||row.provider_intent_id!==''||row.provider_status!==''||row.logical_method!=='cash'||
          row.currency_code!=='PHP')fail('cleanup payment ownership mismatch.');
    }
    if(payments.some(p=>p.id!=null&&!found.rows.some(r=>Number(r.id)===p.id)))fail('cleanup payment is missing.');
    const ids=found.rows.map(r=>Number(r.id));
    const children=await client.query(`SELECT r.* FROM refunds r
      WHERE r.payment_intent_id=ANY($1::bigint[]) OR r.id=ANY($2::bigint[])
      FOR UPDATE`,[ids,refunds.filter(r=>r.id).map(r=>r.id)]);
    for(const row of children.rows){
      const own=refunds.find(r=>r.publicId===row.public_id);
      if(!own||(own.id!=null&&Number(row.id)!==own.id)||Number(row.payment_intent_id)!==own.paymentIntentId||
          Number(row.requested_by_account_id)!==own.payerId||row.reason!==own.reason||
          row.provider_refund_id!==''||row.provider_status!==''||row.currency_code!=='PHP')
        fail('cleanup refund ownership mismatch.');
    }
    if(refunds.some(r=>r.id!=null&&!children.rows.some(x=>Number(x.id)===r.id)))fail('cleanup refund is missing.');
    const dependencies=await client.query(`SELECT
      (SELECT COUNT(*)::int FROM payment_attempts WHERE payment_intent_id=ANY($1::bigint[])) attempts,
      (SELECT COUNT(*)::int FROM payment_allocations WHERE payment_intent_id=ANY($1::bigint[])) allocations,
      (SELECT COUNT(*)::int FROM payment_audit_events WHERE payment_intent_id=ANY($1::bigint[])) audit,
      (SELECT COUNT(*)::int FROM order_payments WHERE payment_intent_id=ANY($1::bigint[])) order_payments`,[ids]);
    if(Object.values(dependencies.rows[0]||{}).some(Number))fail('cleanup found unexpected economic/provider evidence.');
    const refundIds=children.rows.map(r=>Number(r.id));
    const removedRefunds=await client.query(`DELETE FROM refunds WHERE id=ANY($1::bigint[])
      AND payment_intent_id=ANY($2::bigint[]) AND reason=$3 AND requested_by_account_id=ANY($4::bigint[]) RETURNING id`,
      [refundIds,ids,'QA synthetic refund 900 '+marker,payments.map(p=>p.payerId)]);
    equal(removedRefunds.rowCount,refundIds.length,'cleanup did not remove exactly its refunds.');
    const removedPayments=await client.query(`DELETE FROM payment_intents WHERE id=ANY($1::bigint[])
      AND client_reference=$2 AND payer_account_id=ANY($3::bigint[]) AND provider_code='' RETURNING id`,
      [ids,'qa900:'+marker,payments.map(p=>p.payerId)]);
    equal(removedPayments.rowCount,ids.length,'cleanup did not remove exactly its payments.');
    const remaining=await client.query(`SELECT
      (SELECT COUNT(*)::int FROM payment_intents WHERE client_reference=$1 OR id=ANY($2::bigint[])) payments,
      (SELECT COUNT(*)::int FROM refunds WHERE id=ANY($3::bigint[]) OR reason=$4) refunds`,
      ['qa900:'+marker,ids,refundIds,'QA synthetic refund 900 '+marker]);
    if(Object.values(remaining.rows[0]||{}).some(Number))fail('cleanup left owned fixtures.');
    await client.query('COMMIT');
  }catch(error){await client.query('ROLLBACK').catch(()=>{});throw error}
  finally{client.release()}
}

// My Money's existing GET may create a default unverified identity or fill its
// empty name. Restore only that native change, with a whole-row compare-and-swap.
export async function restoreCustomerMoney900Identity({pool,accountId,before,legalName,startedAt,touched}){
  if(!touched)return;
  const result=await pool.query('SELECT to_jsonb(i) AS state FROM account_money_identities i WHERE account_id=$1',[accountId]);
  const current=result.rows[0]?.state||null;
  if(isDeepStrictEqual(current,before))return;
  if(before){
    const expected={...before,legal_name:before.legal_name||legalName};
    equal(current,expected,'native money identity changed beyond this wave; restoration refused.');
    const restored=await pool.query(`UPDATE account_money_identities SET legal_name=$2,updated_at=$3
      WHERE account_id=$1 AND to_jsonb(account_money_identities)=$4::jsonb RETURNING account_id`,
      [accountId,before.legal_name,before.updated_at,JSON.stringify(current)]);
    equal(restored.rowCount,1,'native money identity restoration lost its compare-and-swap.');
  }else{
    if(!current||Number(current.account_id)!==accountId||current.country_code!=='PH'||current.currency_code!=='PHP'||
        current.identity_kind!=='unknown'||current.legal_name!==legalName||current.verification_status!=='unverified'||
        current.provider_code!==''||current.provider_customer_ref!==''||current.provider_wallet_ref!==''||
        !isDeepStrictEqual(current.capabilities_json,{})||!Number.isFinite(Date.parse(current.created_at))||
        Date.parse(current.created_at)<Date.parse(startedAt)||current.created_at!==current.updated_at)
      fail('native default money identity ownership is unproven; restoration refused.');
    const restored=await pool.query(`DELETE FROM account_money_identities WHERE account_id=$1
      AND to_jsonb(account_money_identities)=$2::jsonb RETURNING account_id`,[accountId,JSON.stringify(current)]);
    equal(restored.rowCount,1,'native default identity removal lost its compare-and-swap.');
  }
  const final=await pool.query('SELECT to_jsonb(i) AS state FROM account_money_identities i WHERE account_id=$1',[accountId]);
  equal(final.rows[0]?.state||null,before,'native money identity was not restored.');
}

export async function restoreCustomerMoney900Account({pool,saved}){
  if(!saved.roleChanged){
    const current=await pool.query(`SELECT active_role FROM accounts
      WHERE id=$1 AND account_mode='company_test' AND test_role=$2`,[saved.id,saved.role]);
    equal(current.rowCount,1,'controlled account classification changed.');
    equal(current.rows[0].active_role,saved.active_role,'controlled active role changed outside this wave.');
    return;
  }
  if(!saved.expectedUpdatedAt)fail('controlled active role switch acknowledgement was not verified.');
  const restored=await pool.query(`UPDATE accounts SET active_role=$2,updated_at=$3
    WHERE id=$1 AND account_mode='company_test' AND test_role=$4
      AND active_role IS NOT DISTINCT FROM $5 AND updated_at=$6::timestamptz RETURNING id`,
    [saved.id,saved.active_role,saved.updated_at,saved.role,saved.expectedRole,saved.expectedUpdatedAt]);
  equal(restored.rowCount,1,'controlled account settings restoration lost its compare-and-swap.');
}

export async function runCustomerMoneyGrossRefund900Acceptance({pool,base,secret,env=process.env,aliases,helpers}){
  const runtime=assertCustomerMoneyGrossRefund900Safety({base,env});
  if(process.env.AUTH_EMAIL_PROVIDER!=='disabled')fail('runtime email transport is not disabled.');
  if(String(secret||'').length<32)fail('requires the dedicated automation secret.');
  const database=await assertCustomerMoney900Database({pool,runtime});
  const {requestJson,expectStatus,qaAccountSession,ensureActiveRole}=helpers;
  const marker=crypto.randomUUID(),payments=[],refunds=[],savedAccounts=[],sessions=[];
  let customer=null,merchant=null,baseline=null,baselineEconomic=null,identityBefore=null,identityTouched=false;
  let legalName='',checks=0,fixturesRemoved=false,settingsRestored=false,failure=null;
  const exact=(a,b,label)=>{equal(a,b,label);checks++};
  const request=(path,token=customer?.token)=>requestJson(base,path,{token,headers:{'Cache-Control':'no-store'}});
  const fingerprint=()=>economicFingerprint(pool,savedAccounts.map(a=>Number(a.id)));
  const readPair=async(label,delta,query='')=>{
    const before=await fingerprint();
    const home=await request(API+'?view=home'+query);
    expectStatus(home,200,label+' Home');checks++;
    identityTouched=true;
    const detail=await request(API+(query?'?'+query.replace(/^&/,''):''));
    expectStatus(detail,200,label+' My Money');checks++;
    exact(home.json?.role,'customer',label+' Home role');
    exact(detail.json?.role,'customer',label+' detail role');
    exact(home.json?.currency_code,'PHP',label+' currency');
    exact(home.json?.summary,detail.json?.summary,label+' Home and My Money summaries differ.');
    exact(home.json?.authority,detail.json?.authority,label+' Home and My Money authority differs.');
    exact(home.json?.authority?.confirmed_payments,
      'payment_intents.status in succeeded, partially_refunded, refunded (gross; refunds shown separately)',label+' gross authority');
    exact(home.json?.authority?.refunds,'refunds.status=succeeded',label+' refund authority');
    if(baseline){assertCustomerMoney900Delta(home.json.summary,baseline,delta);checks+=8}
    const recent=detail.json?.recent_payments;
    if(!Array.isArray(recent))fail(label+' detail payment history is absent.');
    for(const row of recent){
      const fixture=payments.find(p=>p.publicId===row.public_id);
      if(fixture)exact(fixture.payerId,customer.accountId,label+' leaked foreign payer.');
    }
    exact(await fingerprint(),before,label+' GET mutated payment or ledger state.');
    return home.json.summary;
  };
  const createPayment=async(actor,suffix,amount,status)=>{
    const own={id:null,payerId:actor.accountId,role:actor===customer?'customer':'merchant',
      sourceId:crypto.randomInt(1,2147483647),publicId:'qa900-'+marker+'-'+suffix,reference:'qa900:'+marker};
    own.key=own.publicId;payments.push(own);
    const result=await pool.query(`INSERT INTO payment_intents(public_id,idempotency_key,source_type,source_id,
      payer_account_id,provider_code,provider_intent_id,logical_method,currency_code,amount,status,provider_status,client_reference)
      VALUES($1,$2,'external',$3,$4,'','','cash','PHP',$5,$6,'',$7) RETURNING id`,
      [own.publicId,own.key,own.sourceId,own.payerId,amount,status,own.reference]);
    own.id=Number(result.rows[0]?.id);if(!positiveId(own.id))fail('synthetic payment ID unavailable.');
    return own;
  };
  const createRefund=async(payment,suffix,amount,status)=>{
    const own={id:null,paymentIntentId:payment.id,payerId:payment.payerId,
      publicId:'qa900-'+marker+'-'+suffix,reason:'QA synthetic refund 900 '+marker};
    refunds.push(own);
    const result=await pool.query(`INSERT INTO refunds(payment_intent_id,public_id,amount,currency_code,reason,status,
      requested_by_account_id,provider_refund_id,provider_status) VALUES($1,$2,$3,'PHP',$4,$5,$6,'','') RETURNING id`,
      [own.paymentIntentId,own.publicId,amount,own.reason,status,own.payerId]);
    own.id=Number(result.rows[0]?.id);if(!positiveId(own.id))fail('synthetic refund ID unavailable.');
    return own;
  };
  const changePayment=async(own,status)=>{
    const result=await pool.query(`UPDATE payment_intents SET status=$4,updated_at=NOW()
      WHERE id=$1 AND payer_account_id=$2 AND client_reference=$3 AND provider_code='' RETURNING id`,
      [own.id,own.payerId,own.reference,status]);
    exact(result.rowCount,1,'synthetic payment transition ownership');
  };
  try{
    for(const role of ['customer','merchant']){
      const found=await pool.query(`SELECT a.id,a.active_role,a.updated_at::text,a.email_verified_at
        FROM accounts a JOIN profiles p ON p.account_id=a.id AND p.role=$2 AND p.enabled=TRUE AND p.status='active'
        WHERE LOWER(a.email)=$1 AND a.account_mode='company_test' AND a.test_role=$2`,[aliases[role],role]);
      if(found.rowCount!==1||!found.rows[0].email_verified_at)fail('requires an existing verified '+role+' company_test account.');
      savedAccounts.push({...found.rows[0],role,expectedRole:found.rows[0].active_role,roleChanged:false});
    }
    if(Number(savedAccounts[0].id)===Number(savedAccounts[1].id))fail('requires distinct classified QA identities.');
    identityBefore=(await pool.query('SELECT to_jsonb(i) AS state FROM account_money_identities i WHERE account_id=$1',
      [savedAccounts[0].id])).rows[0]?.state||null;
    for(const saved of savedAccounts){
      const session=await qaAccountSession({pool,base,secret,email:aliases[saved.role],role:saved.role,label:'Customer Money 900 '+saved.role+' QA'});
      sessions.push(session);if(saved.role==='customer')customer=session;else merchant=session;
      exact(session.accountId,Number(saved.id),'authenticated identity ID');
      const me=await request('/api/me',session.token);expectStatus(me,200,'Customer Money 900 identity');checks++;
      exact(me.json?.account?.account_mode,'company_test','controlled identity mode');
      exact(me.json?.account?.test_role,saved.role,'controlled identity role');
      exact(Number(me.json?.account?.id),session.accountId,'native session ownership');
      if(saved.role==='merchant'&&(me.json?.profiles||[]).some(p=>p.role==='customer'&&p.enabled&&p.status==='active'))
        fail('Merchant negative requires its native Merchant-only profile; do not enable Customer.');
      if(saved.role==='customer')legalName=String(me.json?.account?.display_name||'').trim().slice(0,180);
      if(me.json?.account?.active_role!==saved.role){
        saved.expectedRole=saved.role;
        saved.roleChanged=true;
        await ensureActiveRole({base,token:session.token,role:saved.role,label:'Customer Money 900 '+saved.role});
        const observed=await pool.query('SELECT active_role,updated_at::text FROM accounts WHERE id=$1',[saved.id]);
        exact(observed.rows[0]?.active_role,saved.role,'controlled active role switch');
        saved.expectedUpdatedAt=observed.rows[0].updated_at;
      }
    }
    baselineEconomic=await fingerprint();
    baseline=await readPair('Baseline',{});
    for(const path of [API+'?view=home',API]){
      expectStatus(await request(path,''),401,'Customer Money 900 anonymous denial');checks++;
      expectStatus(await request(path,merchant.token),403,'Customer Money 900 Merchant profile denial');checks++;
    }
    // These are synthetic provider-free read-model states. No payment/refund
    // action, webhook, order mutation, real money transfer or notification occurs.
    const foreign=await createPayment(merchant,'foreign',999,'refunded');
    await createRefund(foreign,'foreign-refund',999,'succeeded');
    await readPair('Foreign payer excluded',{});
    const payment=await createPayment(customer,'primary','100.25','succeeded');
    await readPair('Succeeded payment',{confirmed_payments:100.25});
    await changePayment(payment,'partially_refunded');
    await createRefund(payment,'partial','20.15','succeeded');
    const pending=await createRefund(payment,'requested','5.00','requested');
    await createRefund(payment,'failed','3.00','failed');
    await readPair('Partial refund',{confirmed_payments:100.25,refunded:20.15,pending_refunds:5});
    await changePayment(payment,'refunded');
    const cancelled=await pool.query(`UPDATE refunds SET status='cancelled'
      WHERE id=$1 AND payment_intent_id=$2 AND reason=$3 AND requested_by_account_id=$4 RETURNING id`,
      [pending.id,payment.id,pending.reason,pending.payerId]);
    exact(cancelled.rowCount,1,'owned synthetic requested refund cancellation');
    await createRefund(payment,'full','80.10','succeeded');
    await readPair('Full refund',{confirmed_payments:100.25,refunded:100.25});
    await createPayment(customer,'second-success','50.20','succeeded');
    const secondPartial=await createPayment(customer,'second-partial','30.30','partially_refunded');
    await createRefund(secondPartial,'second-refund','10.10','succeeded');
    await createRefund(secondPartial,'pending-processing','2.20','processing');
    await createRefund(secondPartial,'pending-review','3.30','manual_review');
    await createRefund(secondPartial,'pending-requested','4.40','requested');
    for(const [suffix,amount,status] of [['failed-payment','99','failed'],['cancelled-payment','98','cancelled'],
      ['processing','9.50','processing'],['requires-action','10.10','requires_action'],['requires-provider','11.20','requires_provider']])
      await createPayment(customer,suffix,amount,status);
    const mixed={confirmed_payments:180.75,refunded:110.35,pending_refunds:9.9,pending_payments:30.8,failed_payment_count:1};
    await readPair('Mixed statuses',mixed);
    await readPair('Query cannot retarget identity',mixed,'&account_id='+merchant.accountId+'&payer_account_id='+merchant.accountId);
  }catch(error){failure=error}
  finally{
    const cleanupErrors=[];
    const attempt=async action=>{try{await action()}catch(error){cleanupErrors.push(error)}};
    await attempt(async()=>{await cleanupCustomerMoneyGrossRefund900Fixtures({pool,marker,payments,refunds});fixturesRemoved=true});
    if(fixturesRemoved&&baseline&&customer)await attempt(async()=>{
      await readPair('Restored baseline',{});
      exact(await fingerprint(),baselineEconomic,'existing economic records were not restored.');
    });
    if(savedAccounts.length)await attempt(()=>restoreCustomerMoney900Identity({pool,accountId:Number(savedAccounts[0].id),
      before:identityBefore,legalName,startedAt:database.rows[0].started_at,touched:identityTouched}));
    for(const saved of savedAccounts)await attempt(()=>restoreCustomerMoney900Account({pool,saved}));
    for(const session of sessions)await attempt(async()=>{
      const logout=await requestJson(base,'/api/auth/logout',{method:'POST',token:session.token,body:{}});
      expectStatus(logout,[200,401],'Customer Money 900 session logout');checks++;
    });
    settingsRestored=cleanupErrors.length===0;
    if(cleanupErrors.length)failure=new AggregateError([failure,...cleanupErrors].filter(Boolean),'Customer Money 900 QA cleanup/settings restoration failed.');
  }
  if(failure)throw failure;
  return{status:'PASS',wave:CUSTOMER_MONEY_GROSS_REFUND_900_WAVE,checks,
    acceptance_surface:runtime.disposableCi?'disposable_full_gateway_ci':'isolated_railway_preview',
    authenticated_company_test:true,real_http_postgresql:true,synthetic_payment_refund_states:true,
    gross_preserved_after_partial_and_full_refund:true,home_detail_agree:true,foreign_payer_excluded:true,
    pending_failed_cancelled_excluded_from_gross:true,financial_gets_preserve_economic_records:true,
    real_payment_refund_executed:false,provider_calls:false,external_messages_sent:false,
    fixtures_removed:fixturesRemoved,settings_restored:settingsRestored,native_money_identity_restored:true,
    sessions_logged_out:sessions.length,physical_android:false};
}
