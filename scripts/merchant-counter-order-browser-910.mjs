// Native Chrome exercises actual Orders source with synthetic transport only.
// This does not claim native authentication, deployed Preview or physical Android.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createServer} from 'node:http';
import {readFileSync,writeFileSync,mkdirSync,mkdtempSync,rmSync} from 'node:fs';
import {spawn,execFileSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

const out=process.env.COUNTER_BROWSER_OUT||'artifacts/counter-order-910';
mkdirSync(out,{recursive:true});
const files={
  '/orders-ui.js':readFileSync(process.env.ABL_ORDERS_SOURCE||'public/orders-ui.js'),
  '/orders.css':readFileSync(process.env.ABL_ORDERS_CSS||'public/orders.css'),
  '/orders-receivable-view.js':readFileSync('public/orders-receivable-view.js')
};
const revision=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim();
assert.match(revision,/^[a-f0-9]{40}$/);
if(process.env.EXPECTED_SHA)assert.equal(revision,process.env.EXPECTED_SHA,'literal checkout must match expected head');

const driver="async function runCounterBrowser(){\n  const checks=[],errors=[],requests=[];\n  const check=(condition,label)=>{if(!condition)throw new Error(label);checks.push(label)};\n  addEventListener('error',event=>errors.push(event.message));\n  addEventListener('unhandledrejection',event=>errors.push(String(event.reason)));\n  const state={account:6,business:1,session:'synthetic-cookie-generation-A',authenticated:true};\n  const product={id:7,source_kind:'marketplace_product',name:'Synthetic shirt',category:'Retail',selling_price:10,available:true,variant_mode:true,\n    variants:[30,31].map(id=>({id,variant_key:String(id),in_stock:true,option_values:[]})),\n    modifier_groups:[{name:'Extra',min_select:0,max_select:1,options:[40,41].map(id=>({id,name:'Option '+id,price_delta:0}))}]};\n  function profile(){window.BusinessLifeProfileState={surface:'profile',activeRole:'merchant',accountId:state.account,navigationEpoch:1,\n    snapshot:{account:{id:state.account},businesses:[{id:1},{id:2}]}}}\n  profile();\n  window.ABLSession={authenticated:()=>state.authenticated,csrfToken:()=>state.session};\n  window.BusinessLifeAccounting={getState:()=>({role:'merchant',activeBusinessId:state.business})};\n  window.BusinessLifeShell={openFeatureWorkspace(id){document.getElementById(id).classList.remove('hidden');\n    document.dispatchEvent(new CustomEvent('abl:feature-workspace',{detail:{workspaceId:id}}));return true},showActiveWorkspace(){}};\n  window.fetch=(path,options={})=>new Promise((resolve,reject)=>{\n    if(typeof path!=='string'||!path.startsWith('/api/orders/')){reject(new Error('Unexpected synthetic request'));return}\n    requests.push({path,options,reject,\n      resolve:(data,status=200)=>resolve({ok:status>=200&&status<300,status,json:async()=>data}),\n      truncate:()=>resolve({ok:true,status:201,json:async()=>{throw new SyntaxError('Synthetic truncated response')}})});\n  });\n  const until=async(predicate,label)=>{for(let i=0;i<300;i++){if(predicate())return;await new Promise(resolve=>setTimeout(resolve,0))}throw new Error(label||'Synthetic browser condition timed out')};\n  const readsFrom=start=>requests.slice(start).filter(request=>!request.options.method);\n  const settleReads=async(start,status=200)=>{\n    await until(()=>readsFrom(start).length===3,'Three native board reads required');\n    for(const request of readsFrom(start))request.resolve(request.path.includes('/products?')?[product]:\n      request.path.includes('/inventory?')?[]:status===200?[]:{error:'Synthetic read unavailable'},\n      request.path.includes('/merchant/list?')?status:200);\n    await new Promise(resolve=>setTimeout(resolve,0));\n  };\n  const open=async()=>{\n    const start=requests.length,pending=window.BusinessLifeOrders.openMerchantOrders();\n    await settleReads(start);await pending;return document.getElementById('counterOrderForm');\n  };\n  const postCount=()=>requests.filter(request=>request.options.method==='POST').length;\n  const lastPost=()=>requests.filter(request=>request.options.method==='POST').at(-1);\n  const key=request=>request.options.headers['Idempotency-Key'];\n  const ack=(request,{actor=6,replayed=false,status='committed',...fields}={})=>{\n    const business_id=JSON.parse(request.options.body).business_id;\n    const counter_intent={protocol:'owner-counter-intent-v1',key:key(request),business_id,actor_account_id:actor,\n      status,order_id:status==='committed'?10:null,request_hash:'a'.repeat(64),replayed,\n      ...(status==='rejected'?{rejection_code:'COUNTER_ORDER_NOT_CREATED'}:{})};\n    return status==='committed'?{id:10,business_id,order_status:'accepted',payment_status:'unpaid',counter_intent,...fields}\n      :{error:'This order was not created.',code:'COUNTER_INTENT_REJECTED',counter_intent};\n  };\n  const same=(request,original)=>request.path===original.path&&request.options.body===original.options.body&&key(request)===key(original);\n  const fill=(name='Native synthetic customer',note='Original native instruction')=>{\n    document.getElementById('counterCustomer').value=name;document.getElementById('counterNote').value=note;\n    const row=document.querySelector('.counterProduct');row.querySelector('[data-counter-product]').value='1';\n    row.querySelector('[data-counter-variant]').value='30';row.querySelector('[data-counter-modifier]').checked=true;\n  };\n  const geometry=label=>{\n    check(innerWidth===390&&document.documentElement.scrollWidth<=390,label+' has no horizontal overflow at390px');\n    const buttons=[...document.querySelectorAll('#counterOrderForm .orderCreateActions button')].filter(button=>!button.hidden);\n    check(buttons.every(button=>button.getBoundingClientRect().height>=44),label+' retains44px primary controls');\n    check(parseFloat(getComputedStyle(document.getElementById('counterMessage')).fontSize)>=14,label+' has readable feedback');\n  };\n  const checkpoint=async name=>{\n    geometry(name);window.__counterStage=name;\n    await new Promise(resolve=>window.__counterContinue=()=>{window.__counterStage='';resolve()});\n  };\n  await import('/orders-ui.js');\n  let form=await open();fill();\n  form.querySelector('[data-counter-add-line]').click();\n  const rows=form.querySelectorAll('.counterProduct');\n  rows[1].querySelector('[data-counter-product]').value='2';rows[1].querySelector('[data-counter-variant]').value='31';\n  rows[1].querySelectorAll('[data-counter-modifier]')[1].checked=true;\n  form.querySelector('[data-counter-submit]').click();\n  const original=lastPost();\n  form.querySelector('[data-counter-submit]').click();form.dispatchEvent(new Event('submit',{cancelable:true}));\n  check(postCount()===1&&original.path==='/api/orders/merchant/create-intent','held double submit sends one keyed protocol request');\n  check(/^[a-f0-9-]{36}$/.test(key(original))&&form.querySelector('[data-counter-submit]').disabled,'pending instruction has one UUID and a disabled submit');\n  check([...form.querySelectorAll('input,select,textarea')].every(control=>control.disabled),'pending original controls are locked');\n  check(JSON.stringify(JSON.parse(original.options.body).items.map(item=>[item.variant_id,item.quantity,item.modifier_option_ids]))===JSON.stringify([[30,1,[40]],[31,2,[41]]]),'native variant and modifier choices remain independent');\n  const unload=new Event('beforeunload',{cancelable:true});window.dispatchEvent(unload);check(unload.defaultPrevented,'unresolved instruction warns before unload');\n  await checkpoint('pending-original');\n  original.truncate();await until(()=>!form.querySelector('[data-counter-submit]').disabled);\n  check(document.getElementById('counterMessage').textContent.includes('unconfirmed'),'truncated success remains visibly unconfirmed');\n  document.getElementById('counterCustomer').value='Unsent edit';document.getElementById('counterNote').value='Unsent edited note';\n  form.querySelector('[data-counter-product]').value='9';form.querySelector('[data-counter-submit]').click();\n  const retry=lastPost();check(postCount()===2&&same(retry,original),'truncated reply retry preserves exact original key and body despite edits');\n  retry.reject(new Error('Synthetic lost acknowledgement'));await until(()=>!form.querySelector('[data-counter-submit]').disabled);\n  document.querySelector('[data-orders-back]').click();form=await open();\n  check(document.getElementById('counterCustomer').value==='Native synthetic customer'&&document.getElementById('counterNote').value==='Original native instruction','Back and reopen restore the original private instruction');\n  check([...form.querySelectorAll('[data-counter-product]')].map(input=>input.value).join(',')==='1,2','reopen retains both original quantities');\n  check([...form.querySelectorAll('[data-counter-variant]')].map(input=>input.value).join(',')==='30,31','reopen retains both original variants');\n  check(form.querySelectorAll('[data-counter-remove-line]').length===1,'reopen preserves the additional variant removal control');\n  await checkpoint('reopened-original');\n  form.querySelector('[data-counter-submit]').click();const recovered=lastPost();\n  check(same(recovered,original),'reopened retry retains the same original request');\n  let start=requests.length;recovered.resolve(ack(recovered,{replayed:true,order_status:'cancelled',payment_status:'paid'}),200);\n  await until(()=>readsFrom(start).length===3);\n  const count=postCount();form.dispatchEvent(new Event('submit',{cancelable:true}));\n  check(postCount()===count&&form.querySelector('[data-counter-submit]').disabled,'known replay leaves the acknowledged form inert during refresh');\n  await settleReads(start,503);\n  form.dispatchEvent(new Event('submit',{cancelable:true}));\n  check(postCount()===count&&document.querySelector('[data-orders-retry]'),'failed follow-up read provides only a GET retry');\n  start=requests.length;document.querySelector('[data-orders-retry]').click();await settleReads(start);form=document.getElementById('counterOrderForm');\n  fill('Synthetic rejection','Known no-order result');form.querySelector('[data-counter-submit]').click();const rejected=lastPost();\n  rejected.resolve(ack(rejected,{status:'rejected'}),409);await until(()=>!document.getElementById('counterCustomer').disabled);\n  check(document.getElementById('counterMessage').textContent.includes('not created'),'bound durable rejection permits a reviewed new instruction');\n  form.querySelector('[data-counter-submit]').click();const businessOriginal=lastPost();\n  check(key(businessOriginal)!==key(rejected),'a deliberate instruction after known rejection obtains a new key');\n  start=requests.length;state.business=2;document.dispatchEvent(new CustomEvent('abl:business-workspace-changed',{detail:{role:'merchant',activeBusinessId:2}}));await settleReads(start);form=document.getElementById('counterOrderForm');\n  const before=requests.length,notice=document.getElementById('counterMessage').textContent;\n  form.dispatchEvent(new Event('submit',{cancelable:true}));\n  check(requests.length===before&&notice.includes('another business')&&document.getElementById('counterCustomer').value==='','other business cannot replace or display the original private instruction');\n  businessOriginal.reject(new Error('Synthetic original reply lost'));await new Promise(resolve=>setTimeout(resolve,0));\n  check(requests.length===before&&document.getElementById('counterMessage').textContent===notice,'late original outcome cannot mutate the other business form');\n  start=requests.length;state.business=1;document.dispatchEvent(new CustomEvent('abl:business-workspace-changed',{detail:{role:'merchant',activeBusinessId:1}}));await settleReads(start);form=document.getElementById('counterOrderForm');\n  form.querySelector('[data-counter-submit]').click();const businessRetry=lastPost();check(same(businessRetry,businessOriginal),'returning to original business recovers the original request');\n  start=requests.length;businessRetry.resolve(ack(businessRetry,{replayed:true}),200);await settleReads(start);form=document.getElementById('counterOrderForm');\n  fill('PRIVATE OWNER A','PRIVATE INSTRUCTION A');form.querySelector('[data-counter-submit]').click();const oldSession=lastPost();\n  state.account=7;state.session='synthetic-cookie-generation-B';profile();document.dispatchEvent(new CustomEvent('abl:profile-state',{detail:window.BusinessLifeProfileState}));\n  form=await open();\n  check(document.getElementById('counterCustomer').value===''&&document.getElementById('counterNote').value===''&&!document.getElementById('ordersWorkspace').textContent.includes('PRIVATE'),'session handoff clears private instruction data');\n  const handoffCount=requests.length;\n  fill('NEW OWNER B','New private instruction');form.dispatchEvent(new Event('submit',{cancelable:true}));oldSession.resolve(ack(oldSession),201);await new Promise(resolve=>setTimeout(resolve,0));\n  check(requests.length===handoffCount&&form.querySelector('[data-counter-submit]').disabled&&document.getElementById('counterCustomer').value==='NEW OWNER B','session handoff blocks replacement and ignores late old success');\n  await checkpoint('session-history-review');\n  form.querySelector('[data-counter-reviewed]').click();\n  check(requests.length===handoffCount&&!form.querySelector('[data-counter-submit]').disabled,'explicit history review acknowledgement sends no order request');\n  form.querySelector('[data-counter-submit]').click();const newSession=lastPost();\n  check(key(newSession)!==key(oldSession),'reviewed new session creates a deliberately new instruction');\n  newSession.resolve(ack(newSession,{actor:7,status:'rejected'}),409);await until(()=>!document.getElementById('counterCustomer').disabled);\n  geometry('final known rejection');\n  check(errors.length===0,'no browser JavaScript errors');\n  return{status:'PASS',checks,errors,width:innerWidth,transport:'synthetic only; no application or database requests',\n    authenticated:false,deployed_preview:false,production:false,physical_android:false};\n}";

const html='<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1">'+
  '<link rel="stylesheet" href="/orders.css"><style>*{box-sizing:border-box}body{margin:0;background:#f7faf9;font:16px system-ui}.hidden{display:none!important}</style></head>'+
  '<body><main id="shell"><div class="topbar"></div><section id="ordersWorkspace" class="ordersWorkspace hidden"></section></main>'+
  '<div id="orderModalBackdrop" class="orderModalBackdrop hidden"><div id="orderModal" class="orderModal"></div></div><div id="roleToast"></div>'+
  '<script type="module">('+driver+')().then(result=>{window.__counterReport=result},error=>{window.__counterReport={status:"FAIL",error:String(error.stack||error)}})</script></body></html>';
const server=createServer((req,res)=>{
  if(Object.hasOwn(files,req.url)){res.setHeader('Content-Type',req.url.endsWith('.css')?'text/css':'text/javascript');res.end(files[req.url]);return}
  if(req.url==='/fixture'){res.setHeader('Content-Type','text/html; charset=utf-8');res.end(html);return}
  res.statusCode=404;res.end('Not found');
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin='http://127.0.0.1:'+server.address().port;
const chrome=process.env.CHROME_BIN||execFileSync('sh',['-c','command -v google-chrome || command -v chromium'],{encoding:'utf8'}).trim();
assert.ok(chrome,'real Chrome is required');
const profile=mkdtempSync(join(tmpdir(),'counter-910-'));
let child,ws,report=null;
const errors=[],screenshots=[];
const screenshotNames=new Set(['pending-original.png','reopened-original.png','session-history-review.png']);
function emitFixtureScreenshot(name,data){
  assert.ok(screenshotNames.has(name),'only this synthetic fixture may emit screenshot bytes');
  if(process.env.CI!=='true')return;
  const size=16*1024,total=Math.ceil(data.length/size);
  for(let index=0;index<total;index++)console.log('COUNTER_910_SYNTHETIC_PNG '+name+' '+(index+1)+'/'+total+' '+data.slice(index*size,(index+1)*size));
}
try{
  child=spawn(chrome,['--headless=new','--no-sandbox','--disable-dev-shm-usage','--no-first-run',
    '--disable-background-networking','--disable-component-update','--disable-sync',
    '--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],{stdio:['ignore','ignore','pipe']});
  const endpoint=await new Promise((resolve,reject)=>{
    let log='';const timer=setTimeout(()=>reject(new Error('Chrome launch timeout')),45000);
    child.stderr.on('data',data=>{log+=data;const match=log.match(/DevTools listening on (ws:\/\/[^\s]+)/);
      if(match){clearTimeout(timer);resolve(match[1])}});
    child.once('exit',code=>{clearTimeout(timer);reject(new Error('Chrome exited '+code))});
  });
  ws=new WebSocket(endpoint);await new Promise((resolve,reject)=>{ws.onopen=resolve;ws.onerror=reject});
  let id=0;const pending=new Map();
  ws.onmessage=event=>{
    const message=JSON.parse(event.data);
    if(message.id){const item=pending.get(message.id);if(!item)return;clearTimeout(item.timer);pending.delete(message.id);
      message.error?item.reject(new Error(JSON.stringify(message.error))):item.resolve(message.result)}
    else if(message.method==='Runtime.exceptionThrown')errors.push(message.params.exceptionDetails);
  };
  const send=(method,params={},sessionId)=>new Promise((resolve,reject)=>{
    const request=++id,timer=setTimeout(()=>{pending.delete(request);reject(new Error(method+' timeout'))},12000);
    pending.set(request,{resolve,reject,timer});ws.send(JSON.stringify({id:request,method,params,...(sessionId?{sessionId}:{})}));
  });
  const browser=(await send('Browser.getVersion')).product;
  const {targetId}=await send('Target.createTarget',{url:'about:blank'});
  const {sessionId}=await send('Target.attachToTarget',{targetId,flatten:true});
  await send('Page.enable',{},sessionId);await send('Runtime.enable',{},sessionId);
  await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true},sessionId);
  await send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:5},sessionId);
  await send('Page.navigate',{url:origin+'/fixture'},sessionId);
  for(let attempt=0;attempt<1200;attempt++){
    const value=await send('Runtime.evaluate',{expression:'({report:window.__counterReport||null,stage:window.__counterStage||""})',returnByValue:true},sessionId);
    if(value.exceptionDetails)throw new Error(value.exceptionDetails.text);
    const state=value.result.value;
    if(state?.stage){
      const metrics=await send('Page.getLayoutMetrics',{},sessionId);
      const screenshot=await send('Page.captureScreenshot',{format:'png',captureBeyondViewport:true,
        clip:{x:0,y:0,width:390,height:Math.min(2400,Math.ceil(metrics.cssContentSize?.height||metrics.contentSize.height)),scale:1}},sessionId);
      const name=state.stage+'.png';assert.ok(screenshotNames.has(name),'unexpected synthetic screenshot stage');
      writeFileSync(join(out,name),Buffer.from(screenshot.data,'base64'));screenshots.push(name);
      emitFixtureScreenshot(name,screenshot.data);
      await send('Runtime.evaluate',{expression:'window.__counterContinue()',returnByValue:true},sessionId);
    }
    if(state?.report){report=state.report;break}
    await new Promise(resolve=>setTimeout(resolve,50));
  }
  assert.ok(report,'native browser driver did not complete');
  assert.equal(report.status,'PASS',JSON.stringify(report));
  assert.equal(report.width,390);assert.equal(report.checks.length>=30,true,'expected fault and geometry journeys');
  assert.deepEqual(report.errors,[]);assert.deepEqual(errors,[]);assert.equal(screenshots.length,3);
  const result={...report,browser,revision,assets:Object.fromEntries(Object.entries(files).map(([path,bytes])=>
    [path,{bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')}])),screenshots};
  writeFileSync(join(out,'result.json'),JSON.stringify(result,null,2)+'\n');
  console.log(JSON.stringify(result,null,2));
}catch(error){
  writeFileSync(join(out,'failure.json'),JSON.stringify({error:String(error.stack||error),report,errors,screenshots},null,2)+'\n');
  throw error;
}finally{
  ws?.close();child?.kill('SIGTERM');server.closeAllConnections?.();server.close();
  await new Promise(resolve=>setTimeout(resolve,150));
  rmSync(profile,{recursive:true,force:true});
}
