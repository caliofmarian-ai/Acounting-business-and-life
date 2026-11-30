import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {
  CUSTOMER_MONEY_GROSS_REFUND_900_WAVE,assertCustomerMoneyGrossRefund900Safety,assertCustomerMoney900Database,
  assertCustomerMoney900Delta,cleanupCustomerMoneyGrossRefund900Fixtures,
  restoreCustomerMoney900Identity,restoreCustomerMoney900Account,runCustomerMoneyGrossRefund900Acceptance
} from '../qa-customer-money-gross-refund-900.js';
import {qaAcceptanceConfig} from '../qa-acceptance.js';

const revision='a'.repeat(40);
const preview={RAILWAY_SERVICE_NAME:'accounting-preview',APP_ENV:'qa',
  DATABASE_URL:'postgresql://fixture:fixture@127.0.0.1/business_qa',
  AUTH_EMAIL_PROVIDER:'disabled',PAYMONGO_MODE:'test',PAYMONGO_LIVE_ENABLED:'false',
  QA_ACCEPTANCE_WAVE:CUSTOMER_MONEY_GROSS_REFUND_900_WAVE,
  QA_AUTOMATION_SECRET:'synthetic-customer-money-900-test-only-secret'};
const ci={RAILWAY_SERVICE_NAME:'accounting-customer-money-ci',NODE_ENV:'test',APP_ENV:'test',
  ABL_CUSTOMER_MONEY_CI:'1',PGHOST:'127.0.0.1',PGDATABASE:'abl_customer_money_ci',
  CUSTOMER_MONEY_900_REVISION:revision,RAILWAY_GIT_COMMIT_SHA:revision,
  AUTH_EMAIL_PROVIDER:'disabled',PAYMONGO_MODE:'test',PAYMONGO_LIVE_ENABLED:'false'};
const base='http://127.0.0.1:3000';
const marker='a1111111-2222-4333-8444-555555555555';
const payment={id:11,payerId:31,role:'customer',sourceId:41,publicId:'qa900-'+marker+'-primary',
  key:'qa900-'+marker+'-primary',reference:'qa900:'+marker};
const refund={id:21,paymentIntentId:11,payerId:31,publicId:'qa900-'+marker+'-refund',
  reason:'QA synthetic refund 900 '+marker};
const fixture={marker,payments:[payment],refunds:[refund]};

test('900 wave is registered only in the native Preview runner allowlist',()=>{
  assert.equal(CUSTOMER_MONEY_GROSS_REFUND_900_WAVE,'customer_money_gross_refund_900');
  assert.equal(qaAcceptanceConfig(preview).wave,CUSTOMER_MONEY_GROSS_REFUND_900_WAVE);
  const runner=readFileSync(new URL('../qa-acceptance.js',import.meta.url),'utf8');
  assert.match(runner,/runCustomerMoneyGrossRefund900Acceptance\(\{pool,base,secret:config\.secret,env/);
  assert.match(runner,/await restoreAutomationCredentials\(pool\)/);
});

test('900 safety distinguishes isolated Preview from the exact disposable CI service',()=>{
  const qa=assertCustomerMoneyGrossRefund900Safety({base,env:preview});
  assert.equal(qa.previewService,true);
  assert.equal(qa.disposableCi,false);
  assert.equal(qa.databaseName,'business_qa');
  const isolated=assertCustomerMoneyGrossRefund900Safety({base,env:ci});
  assert.equal(isolated.previewService,false);
  assert.equal(isolated.disposableCi,true);
  assert.equal(isolated.databaseName,'abl_customer_money_ci');
});

test('900 rejects Production, a shared DB, a disguised CI service, live payments and email',()=>{
  for(const change of [
    {RAILWAY_SERVICE_NAME:'accounting-business-life'}, {APP_ENV:'production'},
    {DATABASE_URL:'postgres://fixture@host/business'}, {RAILWAY_SERVICE_NAME:'other-preview'},
    {PAYMONGO_MODE:'live'}, {PAYMONGO_LIVE_ENABLED:'true'}, {PAYMONGO_LIVE_ENABLED:undefined},
    {AUTH_EMAIL_PROVIDER:'resend'}, {AUTH_EMAIL_PROVIDER:undefined}
  ])assert.throws(()=>assertCustomerMoneyGrossRefund900Safety({base,env:{...preview,...change}}));
  for(const change of [
    {NODE_ENV:'production'}, {APP_ENV:'qa'}, {ABL_CUSTOMER_MONEY_CI:undefined},
    {PGHOST:'remote.invalid'}, {PGDATABASE:'business_qa'},
    {DATABASE_URL:'postgres://fixture@host/abl_customer_money_ci'},
    {CUSTOMER_MONEY_900_REVISION:'main'}, {RAILWAY_GIT_COMMIT_SHA:'b'.repeat(40)}
  ])assert.throws(()=>assertCustomerMoneyGrossRefund900Safety({base,env:{...ci,...change}}));
});

test('900 accepts only an unadorned literal loopback HTTP origin',()=>{
  for(const origin of ['https://caliof.com','https://preview.caliof.com','http://localhost:3000',
    'http://127.0.0.1.example.invalid','http://user:password@127.0.0.1:3000',
    'http://127.0.0.1:3000@external.invalid','https://127.0.0.1:3000',
    'http://127.0.0.1:3000/api','http://127.0.0.1:3000?next=x','http://127.0.0.1:3000#fragment','bad'])
    assert.throws(()=>assertCustomerMoneyGrossRefund900Safety({base:origin,env:preview}),/loopback/);
});

test('900 unsafe configuration fails before DB, credentials or fixture writes',async()=>{
  let touched=false;
  await assert.rejects(runCustomerMoneyGrossRefund900Acceptance({pool:{query(){touched=true}},base,
    env:{...preview,AUTH_EMAIL_PROVIDER:'resend'},aliases:{},helpers:{qaAccountSession(){touched=true}}}),/disabled/);
  assert.equal(touched,false);
});

function databasePool({peer='127.0.0.1',name='abl_customer_money_ci',version=160016,queryError=false}={}){
  const calls=[];
  const client={connection:{stream:{remoteAddress:peer}},
    async query(sql){
      calls.push('client-query');
      assert.match(sql,/current_database\(\)/);
      assert.match(sql,/current_setting\('server_version_num'\)/);
      if(queryError)throw new Error('Synthetic DB inspection failure');
      return{rowCount:1,rows:[{name,version,address:'172.17.0.2',started_at:'2026-11-30T02:30:00Z'}]};
    },release(){calls.push('release')}
  };
  return{calls,pool:{
    async connect(){calls.push('connect');return client},
    async query(){throw new Error('CI inspection must use the same acquired client')}
  }};
}

test('900 disposable CI accepts Docker internal server address only when the actual client peer is exact loopback',async()=>{
  const fake=databasePool(),runtime=assertCustomerMoneyGrossRefund900Safety({base,env:ci});
  const database=await assertCustomerMoney900Database({pool:fake.pool,runtime});
  assert.equal(database.rows[0].address,'172.17.0.2');
  assert.equal(database.rows[0].name,'abl_customer_money_ci');
  assert.deepEqual(fake.calls,['connect','client-query','release']);
});

test('900 disposable CI rejects remote, bridge, alternate and absent client peers before SQL and always releases',async()=>{
  const runtime=assertCustomerMoneyGrossRefund900Safety({base,env:ci});
  for(const peer of ['172.17.0.2','10.0.0.1','203.0.113.1','::ffff:127.0.0.1','::1','',null]){
    const fake=databasePool({peer});
    await assert.rejects(assertCustomerMoney900Database({pool:fake.pool,runtime}),/actual loopback PostgreSQL client/);
    assert.deepEqual(fake.calls,['connect','release']);
  }
});

test('900 disposable CI checks actual DB/version on the acquired client and releases on every failure',async()=>{
  const runtime=assertCustomerMoneyGrossRefund900Safety({base,env:ci});
  for(const change of [{name:'business_qa'},{version:150012},{version:null},{version:'invalid'},{queryError:true}]){
    const fake=databasePool(change);
    await assert.rejects(assertCustomerMoney900Database({pool:fake.pool,runtime}));
    assert.deepEqual(fake.calls,['connect','client-query','release']);
  }
});

test('900 Preview preserves its native pool-query DB validation without requiring a local TCP peer',async()=>{
  const runtime=assertCustomerMoneyGrossRefund900Safety({base,env:preview});
  const result={rowCount:1,rows:[{name:'business_qa',address:'10.0.0.8',version:160016,started_at:'2026-11-30T02:30:00Z'}]};
  let reads=0;
  const pool={async query(){reads++;return result},connect(){throw new Error('Preview path must not acquire CI peer')}};
  assert.equal(await assertCustomerMoney900Database({pool,runtime}),result);
  assert.equal(reads,1);
  await assert.rejects(assertCustomerMoney900Database({pool:{query:async()=>({rows:[{name:'production'}]})},runtime}),/database target mismatch/);
});

const baseline={order_count:3,purchase_value:72.56,confirmed_payments:50.2,
  outstanding_purchases:8.13,refunded:10.1,pending_payments:3.4,pending_refunds:1.2,failed_payment_count:2};
const add=(delta={})=>Object.fromEntries(Object.entries(baseline).map(([key,value])=>
  [key,Math.round((value+(delta[key]||0))*100)/100]));

test('900 compares exact-cent deltas over an existing baseline without requiring empty accounts',()=>{
  const delta={confirmed_payments:180.75,refunded:110.35,pending_payments:30.8,pending_refunds:9.9,failed_payment_count:1};
  assert.doesNotThrow(()=>assertCustomerMoney900Delta(add(delta),baseline,delta));
  assert.doesNotThrow(()=>assertCustomerMoney900Delta({...baseline},baseline,{}));
});

test('900 rejects disappearing gross payments after partial or full refunds',()=>{
  for(const refunded of [20.15,100.25]){
    const expected={confirmed_payments:100.25,refunded};
    assert.doesNotThrow(()=>assertCustomerMoney900Delta(add(expected),baseline,expected));
    assert.throws(()=>assertCustomerMoney900Delta(add({refunded}),baseline,expected),/confirmed_payments/);
    assert.throws(()=>assertCustomerMoney900Delta(add({confirmed_payments:100.25-refunded,refunded}),baseline,expected),/confirmed_payments/);
  }
});

test('900 delta check rejects foreign gross, pending refunds counted as paid, and unrelated order changes',()=>{
  for(const change of [{confirmed_payments:999},{refunded:5},{purchase_value:1},{order_count:1},{failed_payment_count:1}])
    assert.throws(()=>assertCustomerMoney900Delta(add(change),baseline,{}),/delta/);
  assert.throws(()=>assertCustomerMoney900Delta({...baseline,confirmed_payments:null},baseline,{}),/invalid monetary/);
  assert.throws(()=>assertCustomerMoney900Delta({...baseline,failed_payment_count:0.5},baseline,{}),/invalid failed/);
});

const paymentRow={id:11,payer_account_id:31,public_id:payment.publicId,idempotency_key:payment.key,
  client_reference:payment.reference,source_type:'external',source_id:41,account_mode:'company_test',test_role:'customer',
  provider_code:'',provider_intent_id:'',provider_status:'',logical_method:'cash',currency_code:'PHP'};
const refundRow={id:21,payment_intent_id:11,requested_by_account_id:31,public_id:refund.publicId,
  reason:refund.reason,provider_refund_id:'',provider_status:'',currency_code:'PHP'};
function cleanupPool({payments=[paymentRow],refunds=[refundRow],dependencies={},remaining={},deleteError=false}={}){
  const calls=[];let released=false;
  const client={
    async query(sql,params){
      calls.push({sql,params});
      if(sql.startsWith('SELECT p.*,a.account_mode'))return{rowCount:payments.length,rows:payments};
      if(sql.startsWith('SELECT r.* FROM refunds'))return{rowCount:refunds.length,rows:refunds};
      if(sql.includes('AS ignored'))throw new Error('Unexpected SQL');
      if(sql.includes(') attempts,'))return{rowCount:1,rows:[{attempts:0,allocations:0,audit:0,order_payments:0,...dependencies}]};
      if(sql.startsWith('DELETE FROM refunds')){
        if(deleteError)throw new Error('Synthetic deletion failure');
        return{rowCount:refunds.length,rows:refunds.map(r=>({id:r.id}))};
      }
      if(sql.startsWith('DELETE FROM payment_intents'))return{rowCount:payments.length,rows:payments.map(p=>({id:p.id}))};
      if(sql.includes(') payments,'))return{rowCount:1,rows:[{payments:0,refunds:0,...remaining}]};
      return{rowCount:0,rows:[]};
    },release(){released=true}
  };
  return{pool:{connect:async()=>client},calls,get released(){return released}};
}

test('900 cleanup validates marker, owner and payment/refund linkage before any transaction',async()=>{
  let touched=false;const pool={connect(){touched=true}};
  for(const change of [
    {marker:'%'},{payments:[{...payment,payerId:0}]},{payments:[{...payment,reference:'other wave'}]},
    {payments:[{...payment,role:'personal'}]},{payments:[payment,payment]},
    {refunds:[{...refund,paymentIntentId:999}]},{refunds:[{...refund,payerId:999}]}
  ])await assert.rejects(cleanupCustomerMoneyGrossRefund900Fixtures({pool,...fixture,...change}),/cleanup scope/);
  assert.equal(touched,false);
});

test('900 cleanup rejects changed payment ownership or provider state before deletion',async()=>{
  for(const change of [{payer_account_id:999},{account_mode:'personal'},{test_role:'merchant'},
    {public_id:'foreign'}, {idempotency_key:'foreign'}, {client_reference:'foreign'},
    {source_type:'order'},{source_id:999},{provider_code:'paymongo'},{provider_intent_id:'external'},
    {provider_status:'paid'},{logical_method:'card'},{currency_code:'USD'}]){
    const fake=cleanupPool({payments:[{...paymentRow,...change}]});
    await assert.rejects(cleanupCustomerMoneyGrossRefund900Fixtures({pool:fake.pool,...fixture}),/ownership mismatch/);
    assert.equal(fake.calls.some(c=>c.sql.startsWith('DELETE')),false);
    assert.equal(fake.calls.at(-1).sql,'ROLLBACK');
    assert.equal(fake.released,true);
  }
});

test('900 cleanup rejects unexpected or changed refund evidence before deletion',async()=>{
  for(const change of [{payment_intent_id:999},{requested_by_account_id:999},{public_id:'foreign'},
    {reason:'foreign wave'},{provider_refund_id:'provider-refund'},{provider_status:'succeeded'},{currency_code:'USD'}]){
    const fake=cleanupPool({refunds:[{...refundRow,...change}]});
    await assert.rejects(cleanupCustomerMoneyGrossRefund900Fixtures({pool:fake.pool,...fixture}),/ownership mismatch/);
    assert.equal(fake.calls.some(c=>c.sql.startsWith('DELETE')),false);
  }
  const extra=cleanupPool({refunds:[refundRow,{...refundRow,id:22,public_id:'unexpected'}]});
  await assert.rejects(cleanupCustomerMoneyGrossRefund900Fixtures({pool:extra.pool,...fixture}),/ownership mismatch/);
});

test('900 cleanup does not cascade away provider/financial evidence that the wave did not create',async()=>{
  for(const field of ['attempts','allocations','audit','order_payments']){
    const fake=cleanupPool({dependencies:{[field]:1}});
    await assert.rejects(cleanupCustomerMoneyGrossRefund900Fixtures({pool:fake.pool,...fixture}),/unexpected economic\/provider/);
    assert.equal(fake.calls.some(c=>c.sql.startsWith('DELETE')),false);
    assert.equal(fake.calls.at(-1).sql,'ROLLBACK');
  }
});

test('900 cleanup deletes exact owned refunds before payments in one committed transaction',async()=>{
  const fake=cleanupPool();
  await cleanupCustomerMoneyGrossRefund900Fixtures({pool:fake.pool,...fixture});
  const deletes=fake.calls.filter(c=>c.sql.startsWith('DELETE'));
  assert.match(deletes[0].sql,/DELETE FROM refunds/);
  assert.match(deletes[0].sql,/requested_by_account_id=ANY/);
  assert.deepEqual(deletes[0].params,[[21],[11],refund.reason,[31]]);
  assert.match(deletes[1].sql,/DELETE FROM payment_intents/);
  assert.match(deletes[1].sql,/client_reference=\$2 AND payer_account_id=ANY/);
  assert.deepEqual(deletes[1].params,[[11],payment.reference,[31]]);
  assert.equal(fake.calls[0].sql,'BEGIN');
  assert.equal(fake.calls.at(-1).sql,'COMMIT');
  assert.equal(fake.released,true);
});

test('900 cleanup recovers an uncertain INSERT only through its planned exact marker and owner tuple',async()=>{
  const fake=cleanupPool({refunds:[]});
  await cleanupCustomerMoneyGrossRefund900Fixtures({pool:fake.pool,marker,payments:[{...payment,id:null}],refunds:[]});
  const lookup=fake.calls.find(c=>c.sql.startsWith('SELECT p.*'));
  assert.deepEqual(lookup.params,[payment.reference,[],[payment.publicId]]);
  const removed=fake.calls.find(c=>c.sql.startsWith('DELETE FROM payment_intents'));
  assert.deepEqual(removed.params,[[11],payment.reference,[31]]);
});

test('900 a setup failure before INSERT leaves no invented fixture to delete',async()=>{
  const fake=cleanupPool({payments:[],refunds:[]});
  await cleanupCustomerMoneyGrossRefund900Fixtures({pool:fake.pool,marker,payments:[{...payment,id:null}],refunds:[]});
  assert.equal(fake.calls.at(-1).sql,'COMMIT');
  assert.deepEqual(fake.calls.find(c=>c.sql.startsWith('DELETE FROM payment_intents')).params[0],[]);
});

test('900 cleanup rolls back on missing known rows, deletion failure or residual records',async()=>{
  for(const options of [{payments:[]},{refunds:[]},{deleteError:true},{remaining:{refunds:1}}]){
    const fake=cleanupPool(options);
    await assert.rejects(cleanupCustomerMoneyGrossRefund900Fixtures({pool:fake.pool,...fixture}));
    assert.equal(fake.calls.at(-1).sql,'ROLLBACK');
    assert.equal(fake.calls.some(c=>c.sql==='COMMIT'),false);
    assert.equal(fake.released,true);
  }
});

const startedAt='2026-11-30T01:00:00.000Z';
const nativeIdentity={account_id:31,country_code:'PH',currency_code:'PHP',identity_kind:'unknown',
  legal_name:'Synthetic QA Customer',provider_code:'',provider_customer_ref:'',provider_wallet_ref:'',
  verification_status:'unverified',capabilities_json:{},
  created_at:'2026-11-30T01:00:01.000Z',updated_at:'2026-11-30T01:00:01.000Z'};
function identityPool(initial,{casRows=1}={}){
  let state=initial;const calls=[];
  const pool={async query(sql,params){
    calls.push({sql,params});
    if(sql.startsWith('SELECT to_jsonb'))return{rowCount:state?1:0,rows:state?[{state}]:[]};
    if(sql.startsWith('UPDATE account_money_identities')){
      if(casRows)state={...state,legal_name:params[1],updated_at:params[2]};
      return{rowCount:casRows,rows:[]};
    }
    if(sql.startsWith('DELETE FROM account_money_identities')){
      if(casRows)state=null;
      return{rowCount:casRows,rows:[]};
    }
    throw new Error('Unexpected identity SQL');
  }};
  return{pool,calls,get state(){return state}};
}
const restoreArgs={accountId:31,legalName:'Synthetic QA Customer',startedAt,touched:true};

test('900 restores only the native empty-name fill using a whole-row compare-and-swap',async()=>{
  const before={...nativeIdentity,legal_name:''};
  const fake=identityPool({...nativeIdentity});
  await restoreCustomerMoney900Identity({pool:fake.pool,...restoreArgs,before});
  assert.deepEqual(fake.state,before);
  const change=fake.calls.find(c=>c.sql.startsWith('UPDATE'));
  assert.match(change.sql,/to_jsonb\(account_money_identities\)=\$4::jsonb/);
  assert.equal(JSON.parse(change.params[3]).legal_name,nativeIdentity.legal_name);
});

test('900 removes only the default unverified money identity created by its native GET',async()=>{
  const fake=identityPool({...nativeIdentity});
  await restoreCustomerMoney900Identity({pool:fake.pool,...restoreArgs,before:null});
  assert.equal(fake.state,null);
  assert.match(fake.calls.find(c=>c.sql.startsWith('DELETE')).sql,/to_jsonb\(account_money_identities\)=\$2::jsonb/);
});

test('900 native money identity restoration refuses provider evidence, approval or another writer',async()=>{
  for(const change of [{provider_code:'paymongo'},{provider_customer_ref:'real-ref'},
    {provider_wallet_ref:'real-wallet'},{verification_status:'verified'}, {identity_kind:'individual'},
    {legal_name:'Changed by another executor'}, {capabilities_json:{payments:true}},
    {created_at:'2026-11-29T00:00:00Z'}, {updated_at:'2026-11-30T01:00:02.000Z'}]){
    const fake=identityPool({...nativeIdentity,...change});
    await assert.rejects(restoreCustomerMoney900Identity({pool:fake.pool,...restoreArgs,before:null}),/ownership is unproven/);
    assert.equal(fake.calls.some(c=>/^(UPDATE|DELETE)/.test(c.sql)),false);
  }
  const fake=identityPool({...nativeIdentity,verification_status:'verified'});
  await assert.rejects(restoreCustomerMoney900Identity({pool:fake.pool,...restoreArgs,before:{...nativeIdentity,legal_name:''}}),/changed beyond/);
});

test('900 identity cleanup fails if its compare-and-swap loses a concurrent change',async()=>{
  const fake=identityPool({...nativeIdentity},{casRows:0});
  await assert.rejects(restoreCustomerMoney900Identity({pool:fake.pool,...restoreArgs,before:null}),/compare-and-swap/);
  assert.deepEqual(fake.state,nativeIdentity);
});

test('900 untouched or already-restored native identity requires no write',async()=>{
  const fake=identityPool({...nativeIdentity});
  await restoreCustomerMoney900Identity({pool:fake.pool,...restoreArgs,before:nativeIdentity});
  assert.equal(fake.calls.length,1);
  await restoreCustomerMoney900Identity({pool:fake.pool,...restoreArgs,before:null,touched:false});
  assert.equal(fake.calls.length,1);
});

const savedAccount={id:31,role:'customer',active_role:null,updated_at:startedAt,
  expectedRole:'customer',expectedUpdatedAt:'2026-11-30T01:00:02.000Z',roleChanged:true};
function accountPool({role='customer',stamp=savedAccount.expectedUpdatedAt}={}){
  let current={role,stamp};const calls=[];
  const pool={async query(sql,params){
    calls.push({sql,params});
    if(sql.startsWith('SELECT active_role'))return{rowCount:1,rows:[{active_role:current.role}]};
    assert.match(sql,/active_role IS NOT DISTINCT FROM \$5 AND updated_at=\$6::timestamptz/);
    const match=current.role===params[4]&&current.stamp===params[5];
    if(match)current={role:params[1],stamp:params[2]};
    return{rowCount:match?1:0,rows:match?[{id:31}]:[]};
  }};
  return{pool,calls,get current(){return current}};
}

test('900 restores a changed active role only against its observed role and exact updated_at',async()=>{
  const fake=accountPool();
  await restoreCustomerMoney900Account({pool:fake.pool,saved:savedAccount});
  assert.deepEqual(fake.current,{role:null,stamp:startedAt});
  assert.deepEqual(fake.calls[0].params,[31,null,startedAt,'customer','customer',savedAccount.expectedUpdatedAt]);
});

test('900 stale account timestamp or role causes restoration refusal without overwriting the concurrent value',async()=>{
  for(const change of [{stamp:'2026-11-30T01:00:03.000Z'},{role:'merchant'}]){
    const fake=accountPool(change),before={...fake.current};
    await assert.rejects(restoreCustomerMoney900Account({pool:fake.pool,saved:savedAccount}),/compare-and-swap/);
    assert.deepEqual(fake.current,before);
  }
});

test('900 an unchanged active role is verified without rewriting metadata',async()=>{
  const fake=accountPool();
  await restoreCustomerMoney900Account({pool:fake.pool,saved:{...savedAccount,active_role:'customer',roleChanged:false}});
  assert.equal(fake.calls.length,1);
  assert.match(fake.calls[0].sql,/^SELECT/);
  assert.equal(fake.current.stamp,savedAccount.expectedUpdatedAt);
});

test('900 uncertain active-role switch cannot invent a compare-and-swap timestamp',async()=>{
  const fake=accountPool();
  await assert.rejects(restoreCustomerMoney900Account({pool:fake.pool,saved:{...savedAccount,expectedUpdatedAt:null}}),/acknowledgement/);
  assert.equal(fake.calls.length,0);
});
