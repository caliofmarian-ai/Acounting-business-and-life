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
test('only an explicitly funded isolated Preview can open the QA pilot; reservations survive disconnect',async()=>{
  const config={OPENAI_API_KEY:'test',ORDER_LIVE_CALL_PILOT:'qa-one',ORDER_LIVE_CALL_QA_ENABLED:'1',APP_ENV:'qa',RAILWAY_SERVICE_NAME:'accounting-preview'};
  assert.equal(livePilot(config),'qa-one');
  for(const override of [{RAILWAY_SERVICE_NAME:'accounting-business-life'},{APP_ENV:'production'},{ORDER_LIVE_CALL_QA_ENABLED:''},{OPENAI_API_KEY:''}])
    assert.equal(livePilot({...config,...override}),null);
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
    up.event({type:'response.done',response:{id:'r2',status:'completed',output:[{type:'function_call',name:'start_order',call_id:'edit',arguments:JSON.stringify({customer_name:null,items:[]})}]}});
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
  second.up.event({type:'response.done',response:{id:'r',status:'completed',output:[{type:'function_call',name:'start_order',call_id:'c',arguments:'{"customer_name":null,"items":[]}'}]}});
  await tick();assert.equal(second.client.readyState,3);
});

test('a verified order edit is followed by a spoken answer without another tool call',async()=>{
  const {client,up}=pair({apply:async()=>({draft:{lines:[]},signed:null,question:'Which size?',needs_clarification:true})});
  try{
    up.event({type:'input_audio_buffer.committed'});
    up.event({type:'response.created',response:{id:'edit'}});
    up.event({type:'response.done',response:{id:'edit',status:'completed',output:[
      {type:'function_call',name:'start_order',call_id:'edit1',arguments:'{"customer_name":null,"items":[]}'}
    ]}});
    await tick();
    assert.equal(up.sent.at(-2).item.type,'function_call_output');
    assert.equal(up.sent.at(-1).response?.tool_choice,'none');
    up.event({type:'response.created',response:{id:'speak'}});
    up.event({type:'response.done',response:{id:'speak',status:'completed',output:[]}});
    up.event({type:'input_audio_buffer.committed'});
    assert.equal(up.sent.at(-1).response?.tool_choice,'auto');
  }finally{client.close();}
});

test('a correction takes priority over an earlier readback during catalog validation',async()=>{
  let release;
  const validation=new Promise(resolve=>{release=resolve;});
  const {client,up}=pair({validate:()=>validation,apply:async()=>({draft:{lines:[]},signed:null,question:'Which item?',needs_clarification:true})});
  try{
    up.event({type:'input_audio_buffer.committed'});
    up.event({type:'response.created',response:{id:'first'}});
    up.event({type:'response.done',response:{id:'first',status:'completed',output:[
      {type:'function_call',name:'start_order',call_id:'first-edit',arguments:'{"customer_name":null,"items":[]}'}
    ]}});
    up.event({type:'input_audio_buffer.speech_started'});
    release();await tick();
    assert.equal(up.sent.filter(e=>e.type==='response.create').length,1);
    up.event({type:'input_audio_buffer.committed'});
    assert.equal(up.sent.filter(e=>e.type==='response.create').length,2);
    assert.equal(up.sent.at(-1).response?.tool_choice,'auto');
  }finally{release();client.close();}
});

test('a clarification reports the retained order so the next voice turn can finish the request',async()=>{
  const {client,up}=pair({preview:true,apply:async()=>({
    draft:{customer_name:'Ana',lines:[{line_key:'product:42',name:'Soup',quantity:1,variant_name:'',modifier_names:[]}]},
    signed:null,needs_clarification:true,question:'Which drink?',reason:'PRODUCT_AMBIGUOUS'
  })});
  try{
    assert.equal(up.sent[0].session.max_output_tokens,320);
    up.event({type:'input_audio_buffer.committed'});
    up.event({type:'response.created',response:{id:'ask'}});
    up.event({type:'response.done',response:{id:'ask',status:'completed',output:[
      {type:'function_call',name:'start_order',call_id:'ask1',arguments:'{"customer_name":null,"items":[]}'}
    ]}});
    await tick();
    const result=JSON.parse(up.sent.at(-2).item.output);
    assert.equal(result.applied,false);
    assert.equal(result.previous_customer,'Ana');
    assert.deepEqual(result.previous_items,[{name:'Soup',quantity:1,variant:'',options:[]}]);
    assert.equal(client.sent.at(-1).reason,'PRODUCT_AMBIGUOUS');
    assert.equal(client.sent.at(-1).signed,null);
  }finally{client.close();}
});
test('a reviewed quote always maps to the same submission reference',()=>{
  const ref=liveOrderRequestKey('example');assert.match(ref,/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-8[0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.equal(ref,liveOrderRequestKey('example'));assert.notEqual(ref,liveOrderRequestKey('changed'));
});

test('opening a cart can only add named items and a subsequent quantity edit changes only one existing line',async()=>{
  const turns=[];
  const {client,up}=pair({apply:async(_,turn)=>{
    turns.push(turn.operations);
    return {draft:{lines:[{line_key:'soup',name:'Soup',quantity:1,variant_name:null,modifier_names:[]}]},signed:null};
  }});
  const submit=(id,name,args)=>{
    up.event({type:'response.created',response:{id}});
    up.event({type:'response.done',response:{id,status:'completed',output:[{type:'function_call',name,call_id:id,arguments:JSON.stringify(args)}]}});
  };
  try{
    up.event({type:'input_audio_buffer.committed'});
    assert.deepEqual(up.sent.at(-1).response.tools.map(t=>t.name),['start_order']);
    const soup={product_name:'Soup',quantity:1,variant_name:null,modifier_names:[]};
    submit('open','start_order',{customer_name:'Anna',items:[soup]});await tick();
    assert.deepEqual(turns[0].map(op=>op.action),['set_customer','add']);
    up.event({type:'response.created',response:{id:'speak'}});
    up.event({type:'response.done',response:{id:'speak',status:'completed',output:[]}});
    up.event({type:'input_audio_buffer.committed'});
    assert.deepEqual(up.sent.at(-1).response.tools.map(t=>t.name),['set_item_quantity','update_order']);
    submit('edit','set_item_quantity',{...soup,quantity:2});await tick();
    assert.deepEqual(turns[1],[{...soup,quantity:2,action:'set_quantity',line_reference:null}]);
  }finally{client.close();}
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
