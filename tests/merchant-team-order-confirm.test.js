import test from 'node:test';
import assert from 'node:assert/strict';
import {installMerchantTeamOrderConfirmation,staffOrderConfirmationReady} from '../merchant-team-order-confirm.js';
import {terminalCsrf,TERMINAL_COOKIE} from '../merchant-team-terminal-core.js';

const secret='test-terminal-private-key-at-least-24-characters';
const pepper='test-staff-pin-pepper-at-least-24-characters';
const quoteSecret='test-staff-quote-signing-key-at-least-24-characters';
const token='a'.repeat(48);
const env={MERCHANT_TEAM_ENABLED:'1',MERCHANT_TEAM_TERMINAL_ENABLED:'1',MERCHANT_TEAM_ORDER_CREATE_ENABLED:'1'};
function harness(override={}){
  const handlers=new Map(),calls=[];
  const db={async connect(){calls.push('connect');throw Error('Unexpected database access')},
    async query(){calls.push('query');throw Error('Unexpected database access')}};
  const app={post(path,...fn){handlers.set(path,fn.at(-1))}};
  const result=installMerchantTeamOrderConfirmation(app,{db,env,secret,pepper,quoteSecret,
    canonicalSnapshots:async()=>[],createCanonicalOrder:async()=>({id:1}),orderDetail:async()=>null,...override});
  const call=async(suffix,body={},headers={})=>{
    let status=200,payload;const responseHeaders={};
    const res={set(name,value){responseHeaders[name]=value;return this},status(value){status=value;return this},json(value){payload=value;return this}};
    await handlers.get('/api/orders/operator/'+suffix)({body,headers:{cookie:`${TERMINAL_COOKIE}=${token}`,
      'x-team-csrf-token':terminalCsrf(secret,token),...headers}},res);
    return{status,payload,headers:responseHeaders};
  };
  return{...result,call,calls,handlers};
}

test('staff posting is separately disabled unless all terminal gates and server secrets are configured',()=>{
  const input={env,secret,pepper,quoteSecret};
  assert.equal(staffOrderConfirmationReady(input),true);
  assert.equal(staffOrderConfirmationReady({...input,env:{...env,ORDER_VOICE_AI_ENABLED:'0'}}),true);
  for(const field of Object.keys(env)){
    assert.equal(staffOrderConfirmationReady({...input,env:{...env,[field]:'0'}}),false);
    assert.equal(staffOrderConfirmationReady({...input,env:{...env,[field]:'true'}}),false);
  }
  for(const field of ['secret','pepper','quoteSecret'])assert.equal(staffOrderConfirmationReady({...input,[field]:''}),false);
});

test('disabled staff confirmation has no database or canonical writes',async()=>{
  const h=harness({env:{...env,MERCHANT_TEAM_ORDER_CREATE_ENABLED:'0'}});
  for(const suffix of ['approval','confirm']){
    const result=await h.call(suffix);
    assert.equal(result.status,503);assert.equal(result.payload.code,'STAFF_ORDER_CREATE_DISABLED');
    assert.equal(Object.hasOwn(result.payload,'order_created'),false);
    assert.match(result.headers['Cache-Control'],/private, no-store/);
  }
  assert.deepEqual(h.calls,[]);
});

test('every confirmation entry rejects owner cookies and account bearers before private database access',async()=>{
  for(const suffix of ['approval','confirm'])for(const headers of [
    {authorization:'Bearer owner-account-token'},
    {Authorization:'Bearer owner-account-token'},
    {cookie:`${TERMINAL_COOKIE}=${token}; __Host-abl_session=owner-account-token`}
  ]){
    const h=harness(),result=await h.call(suffix,{},headers);
    assert.equal(result.status,409);assert.equal(result.payload.code,'OPERATOR_OWNER_SESSION');
    assert.deepEqual(h.calls,[]);assert.equal(Object.hasOwn(result.payload,'order_created'),false);
  }
});

test('missing staff cookie and foreign CSRF cannot prepare or confirm an order',async()=>{
  for(const suffix of ['approval','confirm'])for(const [headers,status,code] of [
    [{cookie:''},401,'OPERATOR_SESSION_REQUIRED'],
    [{'x-team-csrf-token':''},403,'OPERATOR_CSRF_REQUIRED'],
    [{'x-team-csrf-token':terminalCsrf(secret,'b'.repeat(48))},403,'OPERATOR_CSRF_REQUIRED']
  ]){
    const h=harness(),result=await h.call(suffix,{},headers);
    assert.equal(result.status,status);assert.equal(result.payload.code,code);assert.deepEqual(h.calls,[]);
  }
});

test('request keys remain exact strings and malformed body or absent explicit confirmation cannot touch storage',async()=>{
  for(const key of [null,12345,[],{},'short',' '.repeat(32),'a'.repeat(101)]){
    const h=harness(),result=await h.call('approval',{request_key:key});
    assert.equal(result.status,400);assert.equal(result.payload.code,'STAFF_ORDER_BAD_REQUEST');assert.deepEqual(h.calls,[]);
  }
  for(const confirmed of [false,1,'true',undefined]){
    const h=harness(),result=await h.call('confirm',{request_key:'staff_order_request_1234567890',operator_confirmed:confirmed});
    assert.equal(result.status,400);assert.equal(result.payload.code,'STAFF_ORDER_CONFIRMATION_REQUIRED');assert.deepEqual(h.calls,[]);
  }
  const h=harness(),result=await h.call('confirm',[]);
  assert.equal(result.status,400);assert.deepEqual(h.calls,[]);
});

test('missing or malformed challenge cannot be replaced by PIN, speech or a browser boolean',async()=>{
  for(const challenge_id of ['',true,12345,{},'not-a-uuid']){
    const h=harness(),result=await h.call('confirm',{request_key:'staff_order_request_1234567890',
      operator_confirmed:true,pin:'483921',challenge_id,voice_approved:true});
    assert.equal(result.status,400);assert.equal(result.payload.code,'STAFF_APPROVAL_REQUIRED');assert.deepEqual(h.calls,[]);
  }
});
