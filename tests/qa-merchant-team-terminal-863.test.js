import test from 'node:test';
import assert from 'node:assert/strict';
import {assertTerminal863Safety,createTerminal863Fixture,cleanupTerminal863Fixture,terminal863Http} from '../qa-merchant-team-terminal-863.js';

const base='http://127.0.0.1:3091';
const env={STAFF_TERMINAL_HTTP_CI:'1',APP_ENV:'test',NODE_ENV:'test',RAILWAY_SERVICE_NAME:'accounting-terminal-ci',
  PGHOST:'127.0.0.1',PGDATABASE:'abl_terminal_http_ci',AUTH_EMAIL_PROVIDER:'disabled',ORDER_VOICE_AI_ENABLED:'0',
  MERCHANT_TEAM_ENABLED:'1',MERCHANT_TEAM_TERMINAL_ENABLED:'1',MERCHANT_TEAM_ORDER_CREATE_ENABLED:'1',
  TOKEN_SECRET:'synthetic-test-token-secret-at-least-24',MERCHANT_TEAM_SECRET:'synthetic-test-terminal-secret-at-least-24',
  MERCHANT_TEAM_PIN_PEPPER:'synthetic-test-terminal-pepper-at-least-24'};

test('staff acceptance is limited to exact disposable CI or isolated Preview with external transports off',()=>{
  assert.equal(assertTerminal863Safety({base,env}).databaseName,'abl_terminal_http_ci');
  const preview={...env,STAFF_TERMINAL_HTTP_CI:'0',APP_ENV:'qa',NODE_ENV:'production',RAILWAY_SERVICE_NAME:'accounting-preview',
    DATABASE_URL:'postgresql://synthetic:synthetic@isolated.invalid/accounting_qa'};
  assert.equal(assertTerminal863Safety({base,env:preview}).previewService,true);
  for(const override of [
    {STAFF_TERMINAL_HTTP_CI:'0'},{PGHOST:'database.example.invalid'},{PGDATABASE:'accounting'},
    {DATABASE_URL:'postgresql://synthetic:synthetic@127.0.0.1/abl_terminal_http_ci'},
    {RAILWAY_SERVICE_NAME:'accounting-business-life'},{APP_ENV:'production'},{NODE_ENV:'production'},
    {AUTH_EMAIL_PROVIDER:'resend'},{ORDER_VOICE_AI_ENABLED:'1'},{PAYMONGO_LIVE_ENABLED:'true'},
    {MERCHANT_TEAM_ENABLED:'0'},{MERCHANT_TEAM_TERMINAL_ENABLED:'0'},{MERCHANT_TEAM_ORDER_CREATE_ENABLED:'0'},
    {TOKEN_SECRET:''},{MERCHANT_TEAM_SECRET:''},{MERCHANT_TEAM_PIN_PEPPER:''}
  ])assert.throws(()=>assertTerminal863Safety({base,env:{...env,...override}}));
  assert.throws(()=>assertTerminal863Safety({base,env:{...preview,DATABASE_URL:'postgresql://x:y@isolated.invalid/accounting'}}));
});

test('QA HTTP rejects external origins, credentials and ambiguous paths before fetching',async()=>{
  for(const wrong of ['https://127.0.0.1:3091','http://localhost:3091','http://127.0.0.1:3091/extra',
    'http://user:pass@127.0.0.1:3091','http://127.0.0.1:3091/?x=1','http://127.0.0.1.example.invalid:3091'])
    assert.throws(()=>terminal863Http(wrong));
  const http=terminal863Http(base);
  for(const path of ['https://example.invalid','//example.invalid/secret',''])await assert.rejects(()=>http(path));
});

test('unsafe fixture setup and a mismatched actual database are rejected before any write',async()=>{
  let queries=0,connections=0;
  const pool={query:async()=>{queries++;return{rows:[{name:'unrelated_database'}]}},connect:async()=>{connections++;throw Error('Unexpected write');}};
  await assert.rejects(()=>createTerminal863Fixture({pool,base,env:{...env,ORDER_VOICE_AI_ENABLED:'1'},ownerAccountId:1}));
  assert.equal(queries,0);assert.equal(connections,0);
  await assert.rejects(()=>createTerminal863Fixture({pool,base,env,ownerAccountId:1}),/pool does not match/);
  assert.equal(queries,1);assert.equal(connections,0);
});

const marker='11111111-2222-4333-8444-555555555555';
const operator='aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee',session='bbbbbbbb-cccc-4ddd-8eee-ffffffffffff';
const fixture={marker,databaseName:'abl_terminal_http_ci',ownerAccountId:1,businessId:9,productId:11,inventoryId:12,
  businessName:'QA staff terminal 863 '+marker,customerName:'QA 863 customer '+marker,
  operatorName:'QA 863 operator '+marker,productName:'QA 863 rice '+marker,inventoryName:'QA 863 stock '+marker,
  ownerSessionAgent:'QA staff terminal 863 '+marker,ownerSessionId:session};

test('cleanup validates fixture identity before even opening a database connection',async()=>{
  let touched=false;const pool={query:async()=>{touched=true},connect:async()=>{touched=true}};
  for(const bad of [{...fixture,marker:'not-a-marker'},{...fixture,businessName:'Actual merchant'},
    {...fixture,customerName:'Actual customer'},{...fixture,ownerAccountId:0}])
    await assert.rejects(()=>cleanupTerminal863Fixture({pool,fixture:bad}),/cleanup scope is invalid/);
  assert.equal(touched,false);
});

test('cleanup rolls back before DELETE if operator ownership, immutable attribution or money evidence disagrees',async()=>{
  for(const fault of ['operator','attribution','money']){
    const statements=[];let released=false;
    const result=rows=>({rows,rowCount:rows.length});
    const client={release:()=>{released=true},query:async(sql)=>{
      statements.push(sql);
      if(sql==='BEGIN'||sql==='ROLLBACK')return result([]);
      if(sql.startsWith('SELECT id FROM accounts'))return result([{id:1}]);
      if(sql.startsWith('SELECT name FROM businesses'))return result([{name:fixture.businessName}]);
      if(sql.includes('FROM merchant_team_operators'))return result([{id:operator,owner_account_id:1,created_by_account_id:1,
        display_name:fault==='operator'?'Different operator':fixture.operatorName}]);
      if(sql.includes('FROM business_memberships'))return result([{account_id:1,membership_role:'owner'}]);
      if(sql.includes('FROM products'))return result([{id:11,name:fixture.productName}]);
      if(sql.includes('FROM inventory'))return result([{id:12,item:fixture.inventoryName,quantity:10}]);
      if(sql.includes('FROM orders WHERE business_id'))return result([{id:21,customer_name_snapshot:fixture.customerName,
        customer_account_id:null,payment_status:'unpaid',paid_amount:0,payment_method:'cash'}]);
      if(sql.includes('FROM merchant_team_order_attribution'))return result(fault==='attribution'?[]:[{
        order_id:21,owner_account_id:1,operator_id:operator,terminal_session_id:session,request_key_hash:'a'.repeat(64),quote_hash:'b'.repeat(64),
        confirmed_order:21,confirmed_operator:operator,confirmed_session:session,confirmed_request:'a'.repeat(64),confirmed_quote:'b'.repeat(64),
        confirmation_method:'staff_pin',order_source:'manual_counter'}]);
      if(sql.includes('FROM order_payments'))return result([{payments:1,transactions:0,consumptions:0,sales:0}]);
      throw Error('Unexpected cleanup step before refusal');
    }};
    const pool={query:async()=>result([{name:'abl_terminal_http_ci'}]),connect:async()=>client};
    const expected={operator:/operator ownership mismatch/,attribution:/attribution does not prove/,money:/refuses to erase payment/};
    await assert.rejects(()=>cleanupTerminal863Fixture({pool,fixture}),expected[fault]);
    assert.equal(statements.some(sql=>/^DELETE|^UPDATE/.test(sql)),false,fault+' must be found before destructive cleanup');
    assert.equal(statements.at(-1),'ROLLBACK');assert.equal(released,true);
  }
});
