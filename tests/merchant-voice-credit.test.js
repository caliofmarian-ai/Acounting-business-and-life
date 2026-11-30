import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {usageCost,fundingQuote,responseHold,isVoiceTopup} from '../merchant-voice-credit.js';
import {bridgeLiveOrder} from '../merchant-live-order-call.js';
const usage={input_tokens:1815,output_tokens:615,input_token_details:{text_tokens:1367,audio_tokens:448,cached_tokens:0},output_token_details:{text_tokens:249,audio_tokens:366}};
test('metering uses distinct text/audio prices and cached modalities, with exact USD arithmetic',()=>{
  assert.equal(usageCost(usage).nanos,13_217_800);
  const input={...usage.input_token_details,cached_tokens:200,cached_tokens_details:{text_tokens:120,audio_tokens:80}};
  assert.equal(usageCost({...usage,input_token_details:input}).nanos,13_217_800-120*540-80*9700);
  assert.equal(usageCost({...usage,input_tokens:1814}),null);
  assert.equal(usageCost({...usage,input_token_details:{...input,cached_tokens:201}}),null);
  assert.equal(usageCost(null),null);
});
test('checkout quotes cannot cross environment, expired FX or payment readiness',()=>{
  const env={RAILWAY_SERVICE_NAME:'accounting-preview',APP_ENV:'qa',VOICE_CREDIT_PHP_PER_USD:'63.71',VOICE_CREDIT_FX_VALID_UNTIL:'2099-01-01',OPENAI_API_KEY:'fixture'};
  assert.equal(fundingQuote(env,{mode:'test',checkoutEnabled:true}).fxMicros,63_710_000);
  for(const update of [{APP_ENV:'production'},{OPENAI_API_KEY:''},{VOICE_CREDIT_FX_VALID_UNTIL:'2000-01-01'},{VOICE_CREDIT_PHP_PER_USD:'0'}])
    assert.equal(fundingQuote({...env,...update},{mode:'test',checkoutEnabled:true}),null);
  assert.equal(fundingQuote(env,{mode:'test',checkoutEnabled:false}),null);
  assert.equal(fundingQuote(env,{mode:'live',checkoutEnabled:true}),null);
  assert.equal(isVoiceTopup({source_id:1,source_type:'external',public_id:'unrelated',idempotency_key:'voice-credit:1'}),false);
});
class Socket extends EventEmitter{
  readyState=1;bufferedAmount=0;sent=[];
  send(data){this.sent.push(typeof data==='string'?JSON.parse(data):data);}
  close(){if(this.readyState===3)return;this.readyState=3;this.emit('close');}
  event(data){this.emit('message',Buffer.from(JSON.stringify(data)),false);}
}
const tick=()=>new Promise(resolve=>setImmediate(resolve));
test('a provider response waits for its hold; the final usage can settle after operator hangup',async()=>{
  const client=new Socket(),up=new Socket();
  let grant,settled;
  const wait=new Promise(resolve=>{grant=resolve;});
  bridgeLiveOrder(client,up,{catalog:[],validate:async()=>{},reserve:()=>wait});
  try{
    up.emit('open');up.event({type:'session.updated'});up.event({type:'input_audio_buffer.committed'});
    assert.equal(up.sent.some(e=>e.type==='response.create'),false);
    grant(async cost=>{settled=cost;});await tick();assert.equal(up.sent.at(-1).type,'response.create');
    up.event({type:'response.created',response:{id:'real'}});
    client.close();assert.equal(up.sent.at(-1).type,'response.cancel');
    up.event({type:'response.done',response:{id:'real',status:'cancelled',usage}});
    await tick();assert.equal(settled.nanos,13_217_800);assert.equal(up.readyState,3);
  }finally{client.close();up.close();}
});
test('failed reservation cannot trigger a billable response',async()=>{
  const client=new Socket(),up=new Socket();
  bridgeLiveOrder(client,up,{catalog:[],validate:async()=>{},reserve:async()=>{throw Error('Insufficient funds');}});
  up.emit('open');up.event({type:'session.updated'});up.event({type:'input_audio_buffer.committed'});await tick();
  assert.equal(up.sent.some(e=>e.type==='response.create'),false);
  assert.equal(up.readyState,3);assert.equal(client.readyState,3);
  assert.equal(responseHold,330_000_000);
});
test('sandbox wallet cannot purchase a real provider response even if QA has an API key',async()=>{
  const {installLiveOrderRoutes}=await import('../merchant-live-order-call.js');
  const handlers=new Map();
  const app={get:(p,h)=>handlers.set('GET'+p,h),post:(p,_body,h)=>handlers.set('POST'+p,h)};
  installLiveOrderRoutes(app,{env:{APP_ENV:'qa',RAILWAY_SERVICE_NAME:'accounting-preview',OPENAI_API_KEY:'synthetic'},
    secret:'fixture',db:{query:()=>assert.fail('Attempt to spend test credit')},owned:{available:false},requireMerchant:async()=>({me:{account:{id:1}},business:{id:2}})});
  const res={set(){},code:200,status(c){this.code=c;return this;},json(data){this.data=data;}};
  await handlers.get('POST/api/orders/merchant/live-call')({headers:{authorization:'Bearer fixture'},body:{business_id:2,provider:'platform',consent:true}},res);
  assert.equal(res.code,503);
});
