import test from 'node:test';
import assert from 'node:assert/strict';
import {browser,flush,ready,submit,fillCounter,counterAck} from './helpers/orders-harness.js';

const posts=b=>b.calls.filter(call=>call.options.method==='POST');
const originalKey=call=>call.options.headers?.['Idempotency-Key'];
const sameInstruction=(actual,expected)=>{
  assert.equal(actual.options.body,expected.options.body,'the retried body must remain the original instruction');
  assert.match(originalKey(expected)||'',/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,'the original instruction must have one stable key');
  assert.equal(originalKey(actual),originalKey(expected),'the retry must reuse the original key');
};
async function reopen(b,label='REOPEN'){
  const start=b.calls.length,opened=await b.open();
  await b.boardResponse(b.calls.slice(start),label);await opened.task;
  return b.document.getElementById('counterOrderForm');
}
async function rejectPending(b,call,task){call.reject(new Error('Synthetic lost acknowledgement'));await task;await flush()}
async function accepted(b,call,task,options={}){
  const start=b.calls.length;b.respond(call,counterAck(call,options),options.replayed?200:201);
  await flush();await b.boardResponse(b.calls.slice(start),'ACKNOWLEDGED');await task;
}

test('uncertain counter retry retains the original key and body after a lost reply',async()=>{
  const b=browser();await ready(b);const form=fillCounter(b);
  const first=form.onsubmit(submit);await flush();const original=posts(b)[0];
  assert.equal(posts(b).length,1);
  await rejectPending(b,original,first);
  b.document.getElementById('counterCustomer').value='Changed customer';
  b.document.getElementById('counterNote').value='Changed note';
  b.board.querySelector('[data-counter-product]').value='3';
  const second=form.onsubmit(submit);await flush();const retry=posts(b)[1];
  assert.equal(posts(b).length,2,'an explicit retry issues a second transport attempt');
  try{sameInstruction(retry,original)}finally{retry.reject(new Error('Synthetic end'));await second}
});

test('held counter double submit sends one POST and locks original controls',async()=>{
  const b=browser();await ready(b);const form=fillCounter(b),pending=form.onsubmit(submit);await flush();
  await form.onsubmit(submit);await form.onsubmit(submit);
  assert.equal(posts(b).length,1);assert.equal(form.querySelector('[data-counter-submit]').disabled,true);
  assert.ok(form.querySelectorAll('input,select,textarea').every(control=>control.disabled));
  let warned=false;b.emitEvent('beforeunload',{preventDefault(){warned=true},returnValue:null});assert.equal(warned,true);
  await rejectPending(b,posts(b)[0],pending);
});

for(const status of [401,403,404,409,429,500,503])test('unbound HTTP '+status+' retains the original instruction',async()=>{
  const b=browser();await ready(b);const form=fillCounter(b),first=form.onsubmit(submit);await flush();const original=posts(b)[0];
  b.respond(original,{error:'Synthetic unconfirmed'},status);await first;
  assert.match(b.document.getElementById('counterMessage').textContent,/unconfirmed/);
  const second=form.onsubmit(submit);await flush();const retry=posts(b)[1];sameInstruction(retry,original);
  await rejectPending(b,retry,second);
});

test('truncated successful JSON cannot acknowledge or release a counter instruction',async()=>{
  const b=browser();await ready(b);const form=fillCounter(b),first=form.onsubmit(submit);await flush();const original=posts(b)[0];
  original.resolve({ok:true,status:201,json:async()=>{throw new SyntaxError('Synthetic truncated body')}});await first;
  assert.equal(b.calls.length,4);assert.match(b.document.getElementById('counterMessage').textContent,/unconfirmed/);
  const second=form.onsubmit(submit);await flush();sameInstruction(posts(b)[1],original);
  await rejectPending(b,posts(b)[1],second);
});

const badAcknowledgements=[
 ['missing proof',ack=>{delete ack.counter_intent}],
 ['wrong protocol',ack=>{ack.counter_intent.protocol='other'}],
 ['wrong key',ack=>{ack.counter_intent.key='00000000-0000-4000-8000-999999999999'}],
 ['wrong business',ack=>{ack.counter_intent.business_id=2}],
 ['wrong actor',ack=>{ack.counter_intent.actor_account_id=7}],
 ['wrong order id',ack=>{ack.id=11}],
 ['hexadecimal order id',ack=>{ack.id='0xa'}],
 ['hexadecimal business id',ack=>{ack.business_id='0x1'}],
 ['array hash',ack=>{ack.counter_intent.request_hash=['a'.repeat(64)]}],
 ['invalid hash',ack=>{ack.counter_intent.request_hash='unknown'}],
 ['wrong status',ack=>{ack.counter_intent.status='rejected'}],
 ['wrong replay flag',ack=>{ack.counter_intent.replayed=true}],
 ['malformed order id',ack=>{ack.counter_intent.order_id='10'}]
];
for(const [name,change]of badAcknowledgements)test('malformed acknowledgement '+name+' stays unconfirmed',async()=>{
  const b=browser();await ready(b);const form=fillCounter(b),first=form.onsubmit(submit);await flush();const original=posts(b)[0],ack=counterAck(original);
  change(ack);b.respond(original,ack,201);await first;
  assert.equal(b.calls.length,4);assert.equal(form.counterOrderAcknowledged,undefined);
  const second=form.onsubmit(submit);await flush();sameInstruction(posts(b)[1],original);
  await rejectPending(b,posts(b)[1],second);
});

test('unexpected successful HTTP status cannot acknowledge a counter instruction',async()=>{
  const b=browser();await ready(b);const form=fillCounter(b),pending=form.onsubmit(submit);await flush();
  b.respond(posts(b)[0],counterAck(posts(b)[0]),202);await pending;
  assert.equal(b.calls.length,4);assert.match(b.document.getElementById('counterMessage').textContent,/unconfirmed/);
});

test('bound durable rejection releases fields and the next deliberate instruction gets a new key',async()=>{
  const b=browser();await ready(b);const form=fillCounter(b),first=form.onsubmit(submit);await flush();const original=posts(b)[0];
  b.respond(original,counterAck(original,{status:'rejected'}),409);await first;
  assert.equal(b.document.getElementById('counterCustomer').disabled,false);
  assert.match(b.document.getElementById('counterMessage').textContent,/not created/);
  const second=form.onsubmit(submit);await flush();const next=posts(b)[1];
  assert.notEqual(originalKey(next),originalKey(original));await rejectPending(b,next,second);
});

for(const field of ['key','business_id','actor_account_id','request_hash','rejection_code','order_id'])test('unbound rejection '+field+' cannot release the original key',async()=>{
  const b=browser();await ready(b);const form=fillCounter(b),first=form.onsubmit(submit);await flush();const original=posts(b)[0],response=counterAck(original,{status:'rejected'});
  delete response.counter_intent[field];b.respond(original,response,409);await first;
  const second=form.onsubmit(submit);await flush();sameInstruction(posts(b)[1],original);await rejectPending(b,posts(b)[1],second);
});

test('lost result survives Back and same-page reopen with original customer, note and items',async()=>{
  const b=browser();await ready(b);const form=fillCounter(b),first=form.onsubmit(submit);await flush();const original=posts(b)[0];
  await rejectPending(b,original,first);b.context.closeOrders();const restored=await reopen(b);
  assert.equal(b.document.getElementById('counterCustomer').value,'Test customer');
  assert.equal(b.document.getElementById('counterNote').value,'Test note');
  assert.equal(b.board.querySelector('[data-counter-product]').value,'1');
  const second=restored.onsubmit(submit);await flush();sameInstruction(posts(b)[1],original);
  await accepted(b,posts(b)[1],second,{replayed:true,order_status:'cancelled',payment_status:'paid'});
  assert.equal(b.toast.textContent,'Order created.');
});

test('reopened pending form remains locked and receives only its retained instruction result',async()=>{
  const b=browser();await ready(b);const form=fillCounter(b),first=form.onsubmit(submit);await flush();const original=posts(b)[0];
  b.context.closeOrders();const restored=await reopen(b);
  await restored.onsubmit(submit);assert.equal(posts(b).length,1);
  await rejectPending(b,original,first);
  assert.equal(restored.querySelector('[data-counter-submit]').disabled,false);
  const second=restored.onsubmit(submit);await flush();sameInstruction(posts(b)[1],original);await rejectPending(b,posts(b)[1],second);
});

test('acknowledged form stays inert while follow-up read is pending or fails',async()=>{
  const b=browser();await ready(b);const form=fillCounter(b),pending=form.onsubmit(submit);await flush();const original=posts(b)[0];
  b.respond(original,counterAck(original),201);await flush();const reads=b.calls.slice(4);
  await form.onsubmit(submit);assert.equal(posts(b).length,1);assert.equal(form.counterOrderAcknowledged,true);
  await b.boardResponse(reads,'READ FAILED',{status:503});await pending;
  await form.onsubmit(submit);assert.equal(posts(b).length,1);assert.match(b.board.innerHTML,/Try again/);
  let warned=false;b.emitEvent('beforeunload',{preventDefault(){warned=true},returnValue:null});assert.equal(warned,false);
});

test('different business cannot replace an unresolved intent and a late original result cannot change its form',async()=>{
  const b=browser();await ready(b);const form=fillCounter(b),pending=form.onsubmit(submit);await flush();const original=posts(b)[0],start=b.calls.length;
  await b.switchBusiness(2);await b.boardResponse(b.calls.slice(start),'BUSINESS TWO');const current=fillCounter(b),count=b.calls.length;
  assert.match(b.document.getElementById('counterMessage').textContent,/another business/);
  assert.doesNotMatch(b.board.innerHTML,/Test customer|Test note/);
  await current.onsubmit(submit);assert.equal(b.calls.length,count);
  const notice=b.document.getElementById('counterMessage').textContent;
  b.respond(original,counterAck(original),201);await pending;
  assert.equal(b.calls.length,count);assert.equal(b.document.getElementById('counterOrderForm'),current);
  assert.equal(b.document.getElementById('counterMessage').textContent,notice);assert.equal(b.toast.textContent,'');
});

for(const transition of ['account','session','auth-expired'])test(transition+' clears private retained instruction and requires no-write history review',async()=>{
  const b=browser();await ready(b);const form=fillCounter(b),pending=form.onsubmit(submit);await flush();const original=posts(b)[0];
  if(transition==='account')b.state.account=7;
  if(transition==='session')b.state.session='new-native-session';
  if(transition==='auth-expired'){b.state.authenticated=false;b.emit('abl:auth-expired');b.state.authenticated=true;b.state.session='new-native-session'}
  b.profile();b.emit('abl:profile-state',b.window.BusinessLifeProfileState);
  const restored=await reopen(b),count=b.calls.length;
  assert.equal(b.document.getElementById('counterCustomer').value,'');assert.equal(b.document.getElementById('counterNote').value,'');
  assert.doesNotMatch(b.board.innerHTML,/Test customer|Test note/);
  assert.equal(restored.querySelector('[data-counter-reviewed]').hidden,false);
  fillCounter(b);await restored.onsubmit(submit);assert.equal(b.calls.length,count);
  b.respond(original,counterAck(original),201);await pending;assert.equal(b.calls.length,count);
  assert.equal(b.toast.textContent,'');assert.equal(restored.querySelector('[data-counter-submit]').disabled,true);
  restored.querySelector('[data-counter-reviewed]').click();assert.equal(b.calls.length,count);
  assert.equal(restored.querySelector('[data-counter-submit]').disabled,false);
  const next=restored.onsubmit(submit);await flush();assert.notEqual(originalKey(posts(b).at(-1)),originalKey(original));
  await rejectPending(b,posts(b).at(-1),next);
});

test('missing secure random UUID support fails before any POST',async()=>{
  const b=browser();await ready(b);b.window.crypto={};const form=fillCounter(b);await form.onsubmit(submit);
  assert.equal(posts(b).length,0);assert.match(b.document.getElementById('counterMessage').textContent,/cannot safely submit/);
});


test('account handoff after Back clears retained instruction immediately without reopening Orders',async()=>{
  const b=browser();await ready(b);const form=fillCounter(b),pending=form.onsubmit(submit);await flush();
  await rejectPending(b,posts(b)[0],pending);b.context.closeOrders();
  assert.equal(b.globals().counterRetained,true);
  b.state.account=7;b.state.session='new-session-after-back';b.profile();
  b.emit('abl:profile-state',b.window.BusinessLifeProfileState);
  assert.equal(b.globals().counterRetained,false);
});

test('counter locks preserve unavailable Catalog controls after a durable rejection',async()=>{
  const b=browser();await b.boot();const opened=await b.open();
  await b.boardResponse(opened.batch,'CATALOG',{products:[
    {id:3,source_kind:'marketplace_product',name:'Available',category:'Food',selling_price:1,available:true},
    {id:4,source_kind:'marketplace_product',name:'Unavailable',category:'Food',selling_price:1,available:false,variant_mode:true,variants:[]}
  ]});await opened.task;
  const form=fillCounter(b),unavailable=()=>form.querySelector('[data-counter-product="4"]');
  assert.equal(unavailable().disabled,true);assert.equal(form.querySelector('[data-counter-add-line]').disabled,true);
  const pending=form.onsubmit(submit);await flush();const post=posts(b)[0];
  b.respond(post,counterAck(post,{status:'rejected'}),409);await pending;
  assert.equal(form.querySelector('[data-counter-product="3"]').disabled,false);
  assert.equal(unavailable().disabled,true);assert.equal(form.querySelector('[data-counter-add-line]').disabled,true);
});
