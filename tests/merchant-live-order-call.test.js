import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {bridgeLiveOrder,livePilot,reserveLivePilot} from '../merchant-live-order-call.js';
import {liveOrderRequestKey} from '../merchant-counter-order-intent-910.js';
class Socket extends EventEmitter {
  readyState=1; bufferedAmount=0; sent=[];
  send(data){this.sent.push(typeof data==='string'?JSON.parse(data):data);}
  close(){if(this.readyState===3)return;this.readyState=3;this.emit('close');}
  event(event){this.emit('message',Buffer.from(JSON.stringify(event)),false);}
}
const tick=()=>new Promise(resolve=>setImmediate(resolve));
function pair(overrides={}){
  const client=new Socket(),up=new Socket();
  bridgeLiveOrder(client,up,{catalog:[{name:'Juice'}],validate:async()=>{},...overrides});
  up.emit('open');up.event({type:'session.updated'});
  return {client,up};
}
test('only the configured merchant and funded pilot can open a call, reservation survives disconnect',async()=>{
  const config={OPENAI_API_KEY:'test',ORDER_LIVE_CALL_PILOT:'qa-one',ORDER_LIVE_CALL_BUSINESS_ID:'2'};
  assert.equal(livePilot(config,2),'qa-one');
  for(const id of [1,0,NaN,'2'])assert.equal(livePilot(config,id),null);
  assert.equal(livePilot({...config,OPENAI_API_KEY:''},2),null);
  const calls=new Set(),db={async query(sql,params){if(!params)return{};assert.match(sql,/ON CONFLICT DO NOTHING/);const spent=calls.has(params[0]);calls.add(params[0]);return{rowCount:spent?0:1,rows:spent?[]:[{started:'test'}]};}};
  const attempts=await Promise.allSettled([reserveLivePilot(db,'qa-one'),reserveLivePilot(db,'qa-one')]);
  assert.equal(attempts.filter(x=>x.status==='fulfilled').length,1);
});
test('real PCM frames travel in both directions; a correction interrupts previous speech',async()=>{
  let operations;
  const {client,up}=pair({apply:async(_,turn)=>{operations=turn.operations;return{draft:{lines:[],customer_name:''},signed:null,question:'Which item?',needs_clarification:true};}});
  try{
    assert.equal(up.sent[0].session.audio.input.turn_detection.interrupt_response,true);
    const audio=Buffer.from([9,16,2,1]);client.emit('message',audio,true);
    assert.deepEqual(Buffer.from(up.sent.at(-1).audio,'base64'),audio);
    up.event({type:'input_audio_buffer.committed'});up.event({type:'response.created',response:{id:'r1'}});
    up.event({type:'response.output_audio.delta',response_id:'r1',item_id:'i1',delta:audio.toString('base64')});
    assert.deepEqual(client.sent.at(-1),audio);
    up.event({type:'input_audio_buffer.speech_started'});assert.equal(client.sent.at(-1).type,'interrupt');
    up.event({type:'response.output_audio.delta',response_id:'r1',item_id:'i1',delta:audio.toString('base64')});
    assert.equal(client.sent.at(-1).type,'interrupt');
    up.event({type:'response.done',response:{id:'r1',status:'cancelled'}});
    up.event({type:'input_audio_buffer.committed'});up.event({type:'response.created',response:{id:'r2'}});
    up.event({type:'response.done',response:{id:'r2',status:'completed',output:[{type:'function_call',name:'update_order',call_id:'edit',arguments:JSON.stringify({operations:[]})}]}});
    await tick();assert.deepEqual(operations,[]);assert.equal(client.sent.at(-1).clarify,true);
    assert.equal(up.sent.at(-1).type,'response.create');assert.equal(up.sent.some(e=>e.type==='order.create'),false);
  }finally{client.close();}
});
test('oversized microphone frame and stale merchant stop upstream; session controls never come from the client',async()=>{
  const {client,up}=pair();
  client.event({type:'session.update',model:'other'});assert.equal(up.sent.length,1);
  client.emit('message',Buffer.alloc(9602),true);assert.equal(up.readyState,3);
  const second=pair({validate:async()=>{throw new Error('gone');},apply:async()=>assert.fail()});
  second.up.event({type:'input_audio_buffer.committed'});second.up.event({type:'response.created',response:{id:'r'}});
  second.up.event({type:'response.done',response:{id:'r',status:'completed',output:[{type:'function_call',name:'update_order',call_id:'c',arguments:'{}'}]}});
  await tick();assert.equal(second.client.readyState,3);
});
test('a reviewed quote always maps to the same submission reference',()=>{
  const ref=liveOrderRequestKey('example');assert.match(ref,/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-8[0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.equal(ref,liveOrderRequestKey('example'));assert.notEqual(ref,liveOrderRequestKey('changed'));
});

test('an upstream credential rejection before any media releases only the failed reservation',async()=>{
  for(const sessionReady of [false,true]){
    let releases=0;
    const client=new Socket(),up=new Socket();
    bridgeLiveOrder(client,up,{catalog:[],releaseRejectedCredential:async()=>{releases++}});
    up.emit('open'); if(sessionReady)up.event({type:'session.updated'});
    up.event({type:'error',error:{code:'invalid_api_key'}});
    await tick();
    assert.equal(releases,sessionReady?0:1);assert.equal(client.readyState,3);
  }
});
