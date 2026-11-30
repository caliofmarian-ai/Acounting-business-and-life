import assert from 'node:assert/strict';
import test from 'node:test';
import {assertSalesDocuments857Safety,cleanupSalesDocuments857Fixtures,
  runCustomerSalesDocuments857Acceptance,withSalesDocuments857DeliveryFixture,
  CUSTOMER_SALES_DOCUMENTS_857_WAVE} from '../qa-customer-sales-documents-857.js';
import {qaAcceptanceConfig} from '../qa-acceptance.js';

const safe={RAILWAY_SERVICE_NAME:'accounting-preview',APP_ENV:'qa',
  DATABASE_URL:'postgresql://fixture:fixture@127.0.0.1/business_qa',
  PAYMONGO_MODE:'test',PAYMONGO_LIVE_ENABLED:'false',AUTH_EMAIL_PROVIDER:'disabled',
  QA_AUTOMATION_SECRET:'synthetic-qa-automation-secret-for-test-only',
  QA_ACCEPTANCE_WAVE:CUSTOMER_SALES_DOCUMENTS_857_WAVE};
const origin='http://127.0.0.1:8080';
const marker='a1111111-2222-4333-8444-555555555555';
const fixture={marker,businesses:[{id:11,name:'QA 857 '+marker+' A',suffix:'A'}],
  orders:[{id:21,businessId:11,publicToken:'qa857-'+marker+'-paid'}],accountIds:[31,32]};

test('sales document wave is registered and accepts only an explicit disabled-email QA origin',()=>{
  const runtime=assertSalesDocuments857Safety({base:origin,env:safe});
  assert.equal(runtime.previewService,true);
  assert.equal(runtime.databaseName,'business_qa');
  assert.equal(qaAcceptanceConfig(safe).wave,'customer_sales_documents_857');
});

test('sales document QA rejects Production, non-QA databases, live payments and live/missing email configuration',()=>{
  for(const change of [
    {RAILWAY_SERVICE_NAME:'accounting-business-life'},
    {RAILWAY_SERVICE_NAME:'another-preview'},
    {APP_ENV:'production'},
    {DATABASE_URL:'postgresql://fixture:fixture@127.0.0.1/business'},
    {PAYMONGO_MODE:'live'},
    {PAYMONGO_LIVE_ENABLED:'true'},
    {AUTH_EMAIL_PROVIDER:'resend'},
    {AUTH_EMAIL_PROVIDER:''},
    {AUTH_EMAIL_PROVIDER:undefined}
  ])assert.throws(()=>assertSalesDocuments857Safety({base:origin,env:{...safe,...change}}));
});

test('sales document QA cannot address a public host, credentials, URL path or disguised loopback origin',()=>{
  for(const base of ['https://caliof.com','https://preview.caliof.com','http://localhost:8080',
    'http://127.0.0.1.example.com','http://127.0.0.1:8080@external.invalid',
    'https://127.0.0.1:8080','http://127.0.0.1:8080/api','http://127.0.0.1:8080?target=x',
    'http://user:pass@127.0.0.1:8080','not a URL'])
    assert.throws(()=>assertSalesDocuments857Safety({base,env:safe}));
});

test('unsafe QA input fails before database reads, credential helpers or fixture creation',async()=>{
  let touched=false;
  await assert.rejects(runCustomerSalesDocuments857Acceptance({
    pool:{query(){touched=true;throw new Error('must not reach DB')}},base:origin,
    secret:'synthetic-secret',env:{...safe,AUTH_EMAIL_PROVIDER:'resend'},
    aliases:{},helpers:{qaAccountSession(){touched=true}}
  }),/AUTH_EMAIL_PROVIDER=disabled/);
  assert.equal(touched,false);
});

function cleanupPool({businessName=fixture.businesses[0].name,orderRows,documentRows,remaining,providerRemaining=0}={}){
  const calls=[];
  let released=false;
  const client={
    async query(sql,params){
      calls.push({sql,params});
      if(sql.startsWith('SELECT name FROM businesses'))return{rowCount:1,rows:[{name:businessName}]};
      if(sql.startsWith('SELECT id,business_id,public_token FROM orders')){
        const rows=orderRows??[{id:21,business_id:11,public_token:fixture.orders[0].publicToken}];
        return{rowCount:rows.length,rows};
      }
      if(sql.startsWith('SELECT id,customer_account_id,created_by_account_id')){
        const rows=documentRows??[{id:41,customer_account_id:32,created_by_account_id:31}];
        return{rowCount:rows.length,rows};
      }
      if(sql.startsWith('SELECT COUNT(*)::int AS count FROM notification_provider_events'))
        return{rowCount:1,rows:[{count:providerRemaining}]};
      if(sql.startsWith('SELECT\n      (SELECT COUNT'))return{rowCount:1,rows:[remaining??{businesses:0,orders:0,documents:0,events:0}]};
      return{rowCount:1,rows:[]};
    },
    release(){released=true}
  };
  return{pool:{connect:async()=>client},calls,get released(){return released}};
}

test('cleanup rejects unbounded identifiers and names before starting any transaction',async()=>{
  let connected=false;
  const pool={connect(){connected=true;throw new Error('must not connect')}};
  for(const change of [
    {marker:'%'},
    {businesses:[{id:11,name:'real business',suffix:'A'}]},
    {businesses:[{...fixture.businesses[0],id:0}]},
    {orders:[{...fixture.orders[0],businessId:999}]},
    {accountIds:[NaN]}
  ])await assert.rejects(cleanupSalesDocuments857Fixtures({pool,...fixture,...change}),/cleanup scope/);
  assert.equal(connected,false);
});

test('cleanup refuses a renamed/non-owned business without issuing any deletion',async()=>{
  const fake=cleanupPool({businessName:'Existing Merchant business'});
  await assert.rejects(cleanupSalesDocuments857Fixtures({pool:fake.pool,...fixture}),/business ownership mismatch/);
  assert.equal(fake.calls.some(c=>c.sql.startsWith('DELETE')),false);
  assert.equal(fake.calls.at(-1).sql,'ROLLBACK');
  assert.equal(fake.released,true);
});

test('cleanup refuses unexpected order records or a changed fixture token without deletion',async()=>{
  for(const orderRows of [
    [{id:21,business_id:11,public_token:'a different fixture'}],
    [{id:21,business_id:11,public_token:fixture.orders[0].publicToken},{id:22,business_id:11,public_token:'external'}]
  ]){
    const fake=cleanupPool({orderRows});
    await assert.rejects(cleanupSalesDocuments857Fixtures({pool:fake.pool,...fixture}),/order ownership mismatch/);
    assert.equal(fake.calls.some(c=>c.sql.startsWith('DELETE')),false);
    assert.equal(fake.calls.at(-1).sql,'ROLLBACK');
  }
});

test('cleanup refuses a document issued by or addressed to an uncontrolled account',async()=>{
  for(const documentRows of [
    [{id:41,customer_account_id:999,created_by_account_id:31}],
    [{id:41,customer_account_id:32,created_by_account_id:999}]
  ]){
    const fake=cleanupPool({documentRows});
    await assert.rejects(cleanupSalesDocuments857Fixtures({pool:fake.pool,...fixture}),/document ownership mismatch/);
    assert.equal(fake.calls.some(c=>c.sql.startsWith('DELETE')),false);
    assert.equal(fake.calls.at(-1).sql,'ROLLBACK');
  }
});

test('cleanup removes committed uncertain queue events by durable key before deleting send records',async()=>{
  const fake=cleanupPool();
  await cleanupSalesDocuments857Fixtures({pool:fake.pool,...fixture});
  const eventIndex=fake.calls.findIndex(c=>c.sql.startsWith('DELETE FROM notification_events'));
  const sendIndex=fake.calls.findIndex(c=>c.sql.startsWith('DELETE FROM customer_sales_document_sends'));
  assert.ok(eventIndex>=0&&eventIndex<sendIndex);
  assert.match(fake.calls[eventIndex].sql,/e\.event_key=s\.event_key/);
  assert.match(fake.calls[eventIndex].sql,/e\.entity_id=d\.order_id::text/);
  assert.deepEqual(fake.calls[eventIndex].params,[[21]]);
  assert.deepEqual(fake.calls[sendIndex].params,[[41]]);
  assert.equal(fake.calls.at(-1).sql,'COMMIT');
  assert.equal(fake.released,true);
});

test('cleanup deletes only this run provider evidence before notification cascade and refuses orphan evidence',async()=>{
  const fake=cleanupPool();
  await cleanupSalesDocuments857Fixtures({pool:fake.pool,...fixture});
  const providerIndex=fake.calls.findIndex(c=>c.sql.startsWith('DELETE FROM notification_provider_events'));
  const eventIndex=fake.calls.findIndex(c=>c.sql.startsWith('DELETE FROM notification_events'));
  assert.ok(providerIndex>=0&&providerIndex<eventIndex);
  assert.match(fake.calls[providerIndex].sql,/p\.delivery_id=d\.id/);
  assert.match(fake.calls[providerIndex].sql,/e\.entity_id=ANY\(\$1::text\[\]\)/);
  assert.deepEqual(fake.calls[providerIndex].params,[['21'],'qa857-'+marker+'-email','qa857-'+marker+'-%']);
  const unsafe=cleanupPool({providerRemaining:1});
  await assert.rejects(cleanupSalesDocuments857Fixtures({pool:unsafe.pool,...fixture}),/provider fixture cleanup left/);
  assert.equal(unsafe.calls.some(c=>c.sql.startsWith('DELETE FROM notification_events')),false);
  assert.equal(unsafe.calls.at(-1).sql,'ROLLBACK');
});

test('cleanup cannot report success if any scoped record remains',async()=>{
  const fake=cleanupPool({remaining:{businesses:0,orders:0,documents:0,events:1}});
  await assert.rejects(cleanupSalesDocuments857Fixtures({pool:fake.pool,...fixture}),/cleanup left records/);
  assert.equal(fake.calls.at(-1).sql,'ROLLBACK');
  assert.equal(fake.calls.some(c=>c.sql==='COMMIT'),false);
});

const deliveryFixture={marker,business:fixture.businesses[0],order:fixture.orders[0],
  documentId:41,customerAccountId:32,merchantAccountId:31};
const savedDelivery={id:71,recipient_id:61,channel:'email',provider:'resend',status:'not_configured',
  attempt_count:1,next_attempt_at:'2026-11-30T01:00:00Z',provider_reference:'',
  error_code:'email_provider_not_configured',delivered_at:null,updated_at:'2026-11-30T01:00:01Z',
  provider_status:'',provider_last_event_at:null,send_id:51,queue_status:'queued',notification_event_id:81,
  send_customer_account_id:32,event_id:81,event_key:'order-document:qa857',event_code:'order.billing_document',
  source_service:'sales_documents',entity_type:'order',entity_id:'21',recipient_account_id:32};
async function withDisabledRuntime(work){
  const saved=process.env.AUTH_EMAIL_PROVIDER;process.env.AUTH_EMAIL_PROVIDER='disabled';
  try{return await work()}finally{
    if(saved===undefined)delete process.env.AUTH_EMAIL_PROVIDER;else process.env.AUTH_EMAIL_PROVIDER=saved;
  }
}
function deliveryPool({row=savedDelivery,emailEnabled=false,pushEnabled=false,priorEvidence=0,
  cleanupEvidence=0,claimCount=1}={}){
  const calls=[];let countCalls=0,released=false;
  const client={async query(sql,params){
    calls.push({sql,params});
    if(sql.startsWith('SELECT delivery.*'))return{rowCount:row?1:0,rows:row?[row]:[]};
    if(sql.startsWith('SELECT account_id,email_enabled,push_enabled'))return{rowCount:2,rows:[31,32].map(account_id=>({account_id,email_enabled:emailEnabled,push_enabled:pushEnabled}))};
    if(sql.startsWith('SELECT COUNT(*)::int AS count FROM notification_provider_events'))
      return{rowCount:1,rows:[{count:countCalls++===0?priorEvidence:cleanupEvidence}]};
    if(sql.startsWith('UPDATE notification_deliveries SET next_attempt_at'))return{rowCount:claimCount,rows:claimCount?[{id:71}]:[]};
    return{rowCount:1,rows:[]};
  },release(){released=true}};
  return{pool:{query:client.query,connect:async()=>client},calls,get released(){return released}};
}

test('synthetic delivery rejects live transport and non-owned scope before database access',async()=>{
  let touched=false;
  const pool={query(){touched=true;throw new Error('unexpected database call')}};
  const original=process.env.AUTH_EMAIL_PROVIDER;process.env.AUTH_EMAIL_PROVIDER='resend';
  try{await assert.rejects(withSalesDocuments857DeliveryFixture({pool,...deliveryFixture,work(){}}),/disabled runtime email/)}
  finally{if(original===undefined)delete process.env.AUTH_EMAIL_PROVIDER;else process.env.AUTH_EMAIL_PROVIDER=original}
  await withDisabledRuntime(async()=>{
    for(const change of [{marker:'%'},{business:{...deliveryFixture.business,name:'Existing business'}},
      {order:{...deliveryFixture.order,publicToken:'not-owned'}},{documentId:0}])
      await assert.rejects(withSalesDocuments857DeliveryFixture({pool,...deliveryFixture,...change,work(){}}),/fixture scope/);
  });
  assert.equal(touched,false);
});

test('synthetic delivery requires an owned terminal email plus disabled email/push preferences and no prior provider evidence',async()=>{
  await withDisabledRuntime(async()=>{
    for(const options of [{row:null},{row:{...savedDelivery,status:'queued'}},
      {row:{...savedDelivery,provider_reference:'real-provider-reference'}},
      {emailEnabled:true},{pushEnabled:true},{priorEvidence:1}]){
      const fake=deliveryPool(options);
      await assert.rejects(withSalesDocuments857DeliveryFixture({pool:fake.pool,...deliveryFixture,work(){throw new Error('must not run')}}));
      assert.equal(fake.calls.some(c=>c.sql.startsWith('UPDATE')||c.sql.startsWith('DELETE')),false);
    }
  });
});

test('synthetic projection work pauses only its delivery and restores all evidence after an assertion failure',async()=>{
  const fake=deliveryPool();let called=false;
  await withDisabledRuntime(async()=>{
    await assert.rejects(withSalesDocuments857DeliveryFixture({pool:fake.pool,...deliveryFixture,work:async context=>{
      called=true;
      assert.equal(context.deliveryId,71);assert.equal(context.recipientId,61);
      assert.equal(context.sendId,51);assert.equal(context.eventId,81);
      assert.equal(context.providerReference,'qa857-'+marker+'-email');
      throw new Error('projection mismatch');
    }}),/projection mismatch/);
  });
  assert.equal(called,true);
  const scope=fake.calls.find(c=>c.sql.startsWith('SELECT delivery.*'));
  assert.deepEqual(scope.params,[41,21,11,32,31,fixture.businesses[0].name,fixture.orders[0].publicToken]);
  assert.match(scope.sql,/e\.event_key=s\.event_key/);
  assert.match(scope.sql,/r\.account_id=doc\.customer_account_id/);
  assert.match(scope.sql,/delivery\.channel='email'/);
  const pause=fake.calls.find(c=>c.sql.startsWith('UPDATE notification_deliveries SET next_attempt_at'));
  assert.match(pause.sql,/WHERE id=\$1 AND recipient_id=\$3/);
  assert.deepEqual(pause.params,[71,'qa857-'+marker+'-email',61]);
  const clean=fake.calls.find(c=>c.sql.startsWith('DELETE FROM notification_provider_events'));
  assert.deepEqual(clean.params,[71,'qa857-'+marker+'-email','qa857-'+marker+'-%']);
  const restore=fake.calls.find(c=>c.sql.startsWith('UPDATE notification_deliveries SET channel='));
  assert.deepEqual(restore.params,[71,'email','resend','not_configured',1,savedDelivery.next_attempt_at,'',
    'email_provider_not_configured',null,savedDelivery.updated_at,'',null,61]);
  assert.equal(fake.calls.at(-1).sql,'COMMIT');assert.equal(fake.released,true);
});

test('synthetic delivery rejects a raced target and cannot commit incomplete provider cleanup',async()=>{
  await withDisabledRuntime(async()=>{
    const raced=deliveryPool({claimCount:0});let work=false;
    await assert.rejects(withSalesDocuments857DeliveryFixture({pool:raced.pool,...deliveryFixture,work(){work=true}}),/changed before isolated simulation/);
    assert.equal(work,false);assert.equal(raced.calls.some(c=>c.sql==='BEGIN'),false);
    const leftover=deliveryPool({cleanupEvidence:1});
    await assert.rejects(withSalesDocuments857DeliveryFixture({pool:leftover.pool,...deliveryFixture,work(){}}),/evidence was not removed/);
    assert.equal(leftover.calls.some(c=>c.sql==='COMMIT'),false);
    assert.equal(leftover.calls.at(-1).sql,'ROLLBACK');assert.equal(leftover.released,true);
  });
});
