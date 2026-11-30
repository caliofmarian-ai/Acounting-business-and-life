import test from 'node:test';
import assert from 'node:assert/strict';
import {
  RECEIPT_RECEIVING_860_WAVE,assertReceiptReceiving860Safety,
  cleanupReceiptReceiving860Fixtures,snapshotReceiptReceiving860Economics,restoreReceiptReceiving860Workspace,
  runReceiptReceiving860Acceptance
} from '../qa-receipt-receiving-860.js';

const safe={RAILWAY_SERVICE_NAME:'accounting-preview',APP_ENV:'qa',
  DATABASE_URL:'postgresql://synthetic:synthetic@localhost/business_qa',
  PAYMONGO_MODE:'test',PAYMONGO_LIVE_ENABLED:'false'};
const base='http://127.0.0.1:8080';
const marker='12345678-1234-1234-1234-123456789abc';
const name='QA Receipt Receiving 860 '+marker;
const file='qa856-receive860-'+marker+'.png';
const key='qa860receive_'+marker.replaceAll('-','');
const fixtures={marker,merchantAccountId:31,businesses:[{id:11,name:name+' A',suffix:'A'},{id:12,name:name+' B',suffix:'B'}]};
const document={id:41,business_id:11,created_by_account_id:31,client_request_key:key,private_evidence_object_id:71};
const original={id:71,owner_account_id:31,created_by_account_id:31,source_type:'merchant_purchase_document',source_id:'41',original_file_name:file};

test('receipt receiving QA permits only isolated Preview and an exact loopback origin',()=>{
  assert.equal(RECEIPT_RECEIVING_860_WAVE,'receipt_receiving_860');
  assert.equal(assertReceiptReceiving860Safety({base,env:safe}).databaseName,'business_qa');
  for(const env of [
    {...safe,RAILWAY_SERVICE_NAME:'accounting-business-life',APP_ENV:'production',DATABASE_URL:'postgresql://x:y@host/production'},
    {...safe,APP_ENV:'production'},{...safe,DATABASE_URL:'postgresql://x:y@host/business'},
    {...safe,PAYMONGO_MODE:'live'},{...safe,PAYMONGO_LIVE_ENABLED:'true'}
  ])assert.throws(()=>assertReceiptReceiving860Safety({base,env}));
  for(const url of ['https://caliof.com','https://127.0.0.1:8080','http://localhost:8080',
    'http://127.0.0.1.example.test','http://user:pass@127.0.0.1:8080',
    base+'/api',base+'?override=1',base+'#override','invalid'])
    assert.throws(()=>assertReceiptReceiving860Safety({base:url,env:safe}));
});

test('unsafe inputs, incomplete helpers and database mismatch fail before credential installation or HTTP',async()=>{
  let queries=0,credentialCalls=0,httpCalls=0;
  const helpers={qaAccountSession:async()=>{credentialCalls++;},ensureActiveRole:async()=>{},requestJson:async()=>{httpCalls++;}};
  const pool={async query(){queries++;return{rows:[{name:'different_database'}]};}};
  const args={pool,base,env:safe,secret:'a'.repeat(40),aliases:{merchant:'qa@example.test'},helpers};
  await assert.rejects(runReceiptReceiving860Acceptance({...args,base:'https://caliof.com'}));
  await assert.rejects(runReceiptReceiving860Acceptance({...args,secret:'short'}));
  await assert.rejects(runReceiptReceiving860Acceptance({...args,helpers:{}}));
  assert.equal(queries,0);
  await assert.rejects(runReceiptReceiving860Acceptance(args),/database target mismatch/);
  assert.equal(queries,1);assert.equal(credentialCalls,0);assert.equal(httpCalls,0);
});

test('unverified or absent controlled accounts never trigger onboarding or verification email',async()=>{
  let credentials=0,http=0;
  const pool={async query(sql){
    if(sql==='SELECT current_database() AS name')return{rows:[{name:'business_qa'}]};
    if(sql.includes('FROM accounts a'))return{rowCount:1,rows:[{id:31,active_role:'merchant',email_verified_at:null}]};
    throw Error('Unexpected mutation or cleanup');
  }};
  await assert.rejects(runReceiptReceiving860Acceptance({pool,base,env:safe,secret:'a'.repeat(40),aliases:{merchant:'qa@example.test'},
    helpers:{qaAccountSession:async()=>{credentials++;},ensureActiveRole:async()=>{},requestJson:async()=>{http++;}}}),/existing verified merchant company_test/);
  assert.equal(credentials,0);assert.equal(http,0);
});

function cleanupHarness({businessName,docs=[document],evidence=[original],inventory,
  remaining={},removedCount=2,objectRemovedCount=1,remainingObjects=0,deleteError}={}){
  const calls=[],deletions=[];let released=false;
  const client={async query(sql,params){
    calls.push({sql,params});
    if(sql==='SELECT name FROM businesses WHERE id=$1 FOR UPDATE'){
      const own=fixtures.businesses.find(b=>b.id===params[0]);
      return{rowCount:1,rows:[{name:businessName??own.name}]};
    }
    if(sql.startsWith('SELECT id,business_id,created_by_account_id'))return{rowCount:docs.length,rows:docs};
    if(sql.startsWith('SELECT id,owner_account_id'))return{rowCount:evidence.length,rows:evidence};
    if(sql.startsWith('SELECT id,item FROM inventory'))return{rowCount:1,rows:inventory??[{id:51,item:name+' Rice'}]};
    if(sql.startsWith('DELETE FROM businesses'))return{rowCount:removedCount,rows:[]};
    if(sql.startsWith('SELECT\n      (SELECT COUNT'))return{rowCount:1,rows:[{businesses:0,documents:0,receivings:0,intents:0,inventory:0,transactions:0,...remaining}]};
    if(sql.startsWith('DELETE FROM private_evidence_objects'))return{rowCount:objectRemovedCount,rows:[]};
    if(sql.startsWith('SELECT COUNT(*)::int count FROM private_evidence_objects'))return{rowCount:1,rows:[{count:remainingObjects}]};
    return{rowCount:1,rows:[]};
  },release(){released=true;}};
  return{pool:{query:client.query,connect:async()=>client},calls,deletions,get released(){return released;},
    async deleteEvidence(_pool,args){deletions.push(args);if(deleteError)throw deleteError;return true;}};
}

test('fixture cleanup rejects unbounded or ambiguous ownership before any database operation',async()=>{
  let touched=false;
  const pool={connect(){touched=true;throw Error('unexpected connection');}};
  for(const change of [{marker:'%'},{merchantAccountId:[]},{merchantAccountId:true},
    {businesses:[{id:11,name:'real business',suffix:'A'}]},
    {businesses:[fixtures.businesses[0],fixtures.businesses[0]]}])
    await assert.rejects(cleanupReceiptReceiving860Fixtures({pool,...fixtures,...change}),/cleanup scope/);
  assert.equal(touched,false);
});

test('ownership mismatch never deletes source, stock, or private evidence',async()=>{
  for(const config of [
    {businessName:'A real business'},
    {docs:[{...document,created_by_account_id:32}]},
    {docs:[{...document,client_request_key:'another-request'}]},
    {docs:[document,{...document,id:42}]},
    {evidence:[{...original,owner_account_id:32}]},
    {evidence:[{...original,created_by_account_id:32}]},
    {evidence:[{...original,source_id:'42'}]},
    {evidence:[]},
    {inventory:[{id:51,item:'existing production item'}]}
  ]){
    const fake=cleanupHarness(config);
    await assert.rejects(cleanupReceiptReceiving860Fixtures({...fixtures,...fake}),/ownership|outside its fixture/);
    assert.equal(fake.calls.some(call=>call.sql.startsWith('DELETE')),false);
    assert.equal(fake.calls.at(-1).sql,'ROLLBACK');
    assert.equal(fake.deletions.length,0);assert.equal(fake.released,true);
  }
});

test('cleanup removes exact receipt children before their parents and restores no unrelated evidence',async()=>{
  const fake=cleanupHarness();
  await cleanupReceiptReceiving860Fixtures({...fixtures,...fake});
  const index=prefix=>fake.calls.findIndex(call=>call.sql.startsWith(prefix));
  assert(index('DELETE FROM receipt_intelligence_receivings')<index('DELETE FROM receipt_intelligence_drafts'));
  assert(index('DELETE FROM inventory_purchase_intents')<index('DELETE FROM inventory_purchases'));
  assert(index('DELETE FROM merchant_purchase_document_links')<index('DELETE FROM inventory_purchases'));
  assert(index('DELETE FROM accounting_tenancy_events')<index('DELETE FROM businesses'));
  assert(index('DELETE FROM inventory_lot_location_balances')<index('DELETE FROM supply_lots'));
  assert(index('COMMIT')<index('DELETE FROM private_evidence_access_audit'));
  for(const call of fake.calls.filter(call=>call.sql.startsWith('DELETE')&&call.sql.includes('business_id=ANY')))
    assert.deepEqual(call.params,[[11,12]],call.sql);
  assert.deepEqual(fake.deletions,[{objectId:71,actorAccountId:31,purpose:'qa_856_fixture_cleanup'}]);
  const originalDelete=fake.calls.find(call=>call.sql.startsWith('DELETE FROM private_evidence_objects'));
  assert.deepEqual(originalDelete.params,[71,31,'41',file]);
  assert.match(originalDelete.sql,/retention_state='deleted'/);
  assert.equal(fake.released,true);
});

test('a lost upload response can clean only its exact owned pending original',async()=>{
  const fake=cleanupHarness({docs:[],evidence:[{...original,source_id:'pending'}]});
  await cleanupReceiptReceiving860Fixtures({...fixtures,...fake});
  assert.equal(fake.deletions.length,1);
  const originalDelete=fake.calls.find(call=>call.sql.startsWith('DELETE FROM private_evidence_objects'));
  assert.deepEqual(originalDelete.params,[71,31,'pending',file]);
});

test('economic cleanup cannot commit while any owned fixture remains',async()=>{
  for(const config of [{remaining:{receivings:1}},{remaining:{transactions:1}},{removedCount:1}]){
    const fake=cleanupHarness(config);
    await assert.rejects(cleanupReceiptReceiving860Fixtures({...fixtures,...fake}),/cleanup left|every owned business/);
    assert.equal(fake.calls.some(call=>call.sql==='COMMIT'),false);
    assert.equal(fake.calls.at(-1).sql,'ROLLBACK');
    assert.equal(fake.deletions.length,0);assert.equal(fake.released,true);
  }
});

test('object-store failure preserves private evidence metadata for native deletion reconciliation',async()=>{
  const fake=cleanupHarness({deleteError:new Error('object store unavailable')});
  await assert.rejects(cleanupReceiptReceiving860Fixtures({...fixtures,...fake}),/object store unavailable/);
  assert.equal(fake.calls.some(call=>call.sql==='COMMIT'),true);
  assert.equal(fake.calls.some(call=>call.sql.startsWith('DELETE FROM private_evidence_access_audit')),false);
  assert.equal(fake.calls.some(call=>call.sql.startsWith('DELETE FROM private_evidence_objects')),false);
});

test('private original cleanup must observe deletion and a zero remaining count before reporting success',async()=>{
  for(const config of [{objectRemovedCount:0},{remainingObjects:1}]){
    const fake=cleanupHarness(config);
    await assert.rejects(cleanupReceiptReceiving860Fixtures({...fixtures,...fake}),/private original.*(?:removed|incomplete)/);
  }
});

test('economic snapshots are scoped, read-only and include exact location and receipt counts',async()=>{
  const calls=[];
  const rows={inventory:[{id:'51',quantity:'0.000000',unit:'g'}],balances:[{inventory_id:'51',location_id:'61',quantity:'0.000000'}],lots:[],counts:{purchases:0,lots:0,intents:0,receivings:0,transactions:0,links:0}};
  const pool={async query(sql,params){calls.push({sql,params});return{rows:sql.startsWith('SELECT id,business_id')?rows.inventory:
    sql.includes('FROM inventory_location_balances WHERE')?rows.balances:
      sql.includes('FROM inventory_lot_location_balances WHERE')?rows.lots:[rows.counts]};}};
  for(const scope of [[],[0],[true],[[]],['11 OR 1=1']])await assert.rejects(snapshotReceiptReceiving860Economics(pool,scope),/scope/);
  assert.equal(calls.length,0);
  assert.deepEqual(await snapshotReceiptReceiving860Economics(pool,[11,12]),{
    inventory:rows.inventory,balances:rows.balances,lot_balances:rows.lots,counts:rows.counts});
  assert.equal(calls.length,4);
  for(const call of calls){assert.match(call.sql,/^SELECT\s/);assert.deepEqual(call.params,[[11,12]]);}
});

test('workspace restoration preserves original selection/timestamp and compares the current owned business',async()=>{
  for(const preference of [null,{business_id:99,updated_at:'2026-11-30T00:00:00Z'}]){
    const calls=[];
    const pool={async query(sql,params){calls.push({sql,params});return{rowCount:1,rows:[{business_id:12}]};}};
    await restoreReceiptReceiving860Workspace({pool,merchantAccountId:31,businessIds:[11,12],preference});
    assert.equal(calls.length,2);
    if(preference){
      assert.match(calls[1].sql,/UPDATE.*AND business_id=\$4 RETURNING/);
      assert.deepEqual(calls[1].params,[31,99,preference.updated_at,12]);
    }else{
      assert.match(calls[1].sql,/DELETE.*AND business_id=\$2 RETURNING/);
      assert.deepEqual(calls[1].params,[31,12]);
    }
  }
});

test('a newer non-fixture workspace is never overwritten by QA restoration',async()=>{
  for(const state of [{rowCount:1,rows:[{business_id:200}]},{rowCount:0,rows:[]}]){
    const calls=[];
    const pool={async query(sql){calls.push(sql);return state;}};
    await assert.rejects(restoreReceiptReceiving860Workspace({pool,merchantAccountId:31,businessIds:[11,12],preference:null}),/outside its own fixture/);
    assert.equal(calls.length,1);assert.match(calls[0],/^SELECT/);
  }
});

test('a workspace change between read and compare-and-set restoration is reported, never overwritten',async()=>{
  let calls=0;
  const pool={async query(){return ++calls===1?{rowCount:1,rows:[{business_id:11}]}:{rowCount:0,rows:[]};}};
  await assert.rejects(restoreReceiptReceiving860Workspace({pool,merchantAccountId:31,businessIds:[11,12],preference:null}),/changed during restoration/);
  assert.equal(calls,2);
});
