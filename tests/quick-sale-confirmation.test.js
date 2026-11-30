import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {createInventoryWriteController} from '../public/inventory-write-context.js';

const ui=readFileSync(new URL('../public/v03.js',import.meta.url),'utf8');
const binding="$('sellForm').addEventListener('submit'";
const start=ui.indexOf('async function submitQuickSale(');
assert.ok(start>=0);
const end=ui.indexOf('\n',ui.indexOf(binding,start));
const handler=ui.slice(start,end);
const tick=()=>new Promise(resolve=>setImmediate(resolve));
function deferred(){
  let resolve,reject;
  const promise=new Promise((yes,no)=>{resolve=yes;reject=no});
  return {promise,resolve,reject};
}
function harness({post,stock=async()=>{}}={}){
  const message={textContent:'',set innerHTML(value){this.textContent=value}};
  const fields={sellMessage:message,sellProduct:{value:'7'},sellQty:{value:'2'},sellAccount:{value:'cash'},sellNote:{value:''}};
  const events=new EventTarget();
  let listener,scope=42,todayVisible=false,refreshes=0,invalidations=0,posts=0,resets=0;
  const form={id:'sellForm',addEventListener(name,fn){if(name==='submit')listener=fn;else events.addEventListener(name,fn)},
    removeEventListener:(...args)=>events.removeEventListener(...args),reset(){resets++;events.dispatchEvent(new Event('reset'))}};
  fields.sellForm=form;
  fields.viewDashboard={classList:{contains:()=>!todayVisible}};
  const capture=()=>({businessId:scope}),current=ctx=>ctx.businessId===scope;
  const writes=createInventoryWriteController({captureContext:capture,isContextCurrent:current,byId:id=>fields[id]});
  vm.runInNewContext(handler,{
    $:id=>fields[id],beginInventoryWrite:writes.begin,merchantReadContext:capture,merchantReadIsCurrent:current,
    api:async(path,opts)=>{assert.equal(path,'/api/product-sales');assert.equal(opts.method,'POST');posts++;return post()},
    num:String,money:v=>'₱'+v,esc:String,invalidateMerchantToday(){invalidations++},isMerchantBaseActive:()=>true,
    loadMerchantToday:async()=>{refreshes++},loadProductSales:async()=>[],loadStock:stock,loadProducts:async()=>{},
    loadTransactions:async()=>{},loadProfitability:async()=>{},updateSellPreview(){}
  });
  return {message,submit:()=>listener({currentTarget:form,target:form,preventDefault(){}}),edit:()=>events.dispatchEvent(new Event('input')),
    switchBusiness(){scope++;writes.invalidate();message.textContent=''},openToday(){todayVisible=true;writes.invalidate()},
    stats:()=>({posts,resets,invalidations,refreshes})};
}
const sale={id:11,quantity:2,revenue:40,gross_profit:15};
test('two taps send one sale and a failed secondary read preserves the confirmed amount',async()=>{
  const response=deferred(),read=deferred();
  const h=harness({post:()=>response.promise,stock:()=>read.promise});
  const saving=h.submit(),again=h.submit();
  assert.equal(h.stats().posts,1);
  response.resolve(sale);await tick();
  assert.match(h.message.textContent,/Saved 2 portion.*₱40/);
  assert.equal(h.stats().invalidations,1);
  read.reject(new Error('Stock read failed'));await Promise.all([saving,again]);
  assert.match(h.message.textContent,/Saved 2 portion.*₱40.*refresh/);
  assert.equal(h.stats().resets,1);
});
test('a rejected sale preserves the draft and a lost response prompts history verification',async()=>{
  for(const [error,expected] of [
    [Object.assign(new Error(),{status:409,data:{shortages:[{item:'Rice',required:3,unit:'kg',available:1}]}}),/Rice needs 3 kg, available 1/],
    [Object.assign(new Error(),{merchantTransportFailure:true}),/unconfirmed.*Recent menu sales/]
  ]){
    const h=harness({post:async()=>{throw error}});await h.submit();
    assert.match(h.message.textContent,expected);
    assert.deepEqual(h.stats(),{posts:1,resets:0,invalidations:0,refreshes:0});
  }
});
test('a late response never renders in a new business and a mid-request edit survives',async()=>{
  for(const switchBusiness of [true,false]){
    const response=deferred(),h=harness({post:()=>response.promise});
    const saving=h.submit();if(switchBusiness)h.switchBusiness();else h.edit();
    response.resolve(sale);await saving;
    assert.equal(h.stats().resets,0);
    assert.equal(h.stats().invalidations,switchBusiness?0:1);
    if(switchBusiness)assert.equal(h.message.textContent,'');else assert.match(h.message.textContent,/Saved 2 portion/);
  }
});
test('returning to Today while a sale is saving refreshes that same business after confirmation',async()=>{
  const response=deferred(),h=harness({post:()=>response.promise});
  const saving=h.submit();h.openToday();response.resolve(sale);await saving;
  assert.deepEqual(h.stats(),{posts:1,resets:0,invalidations:1,refreshes:1});
});

test('an incomplete success response cannot be presented as a confirmed sale',async()=>{
  const h=harness({post:async()=>({})});await h.submit();
  assert.match(h.message.textContent,/unconfirmed.*Recent menu sales/);
  assert.equal(h.stats().resets,0);
});
