import assert from 'node:assert/strict';
import test from 'node:test';
import {assertSalesDocuments857Safety,cleanupSalesDocuments857Fixtures,
  runCustomerSalesDocuments857Acceptance,CUSTOMER_SALES_DOCUMENTS_857_WAVE} from '../qa-customer-sales-documents-857.js';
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

function cleanupPool({businessName=fixture.businesses[0].name,orderRows,documentRows,remaining}={}){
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

test('cleanup cannot report success if any scoped record remains',async()=>{
  const fake=cleanupPool({remaining:{businesses:0,orders:0,documents:0,events:1}});
  await assert.rejects(cleanupSalesDocuments857Fixtures({pool:fake.pool,...fixture}),/cleanup left records/);
  assert.equal(fake.calls.at(-1).sql,'ROLLBACK');
  assert.equal(fake.calls.some(c=>c.sql==='COMMIT'),false);
});
