// Whole Marketplace source + real Chrome DOM; synthetic GET-only transport.
// This does not exercise native authentication, live services or physical Android.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createServer} from 'node:http';
import {readFileSync,writeFileSync,mkdirSync,mkdtempSync,rmSync} from 'node:fs';
import {spawn,execFileSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fixtureStore,fixtureData} from '../tests/helpers/merchant-catalog-context-912-harness.js';
const out=process.env.CATALOG_BROWSER_OUT||'artifacts/catalog-context-912';mkdirSync(out,{recursive:true});
const files={'/marketplace-ui.js':readFileSync(process.env.ABL_CATALOG_SOURCE||'public/marketplace-ui.js'),
 '/marketplace.css':readFileSync(process.env.ABL_CATALOG_CSS||'public/marketplace.css')};
const revision=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim();assert.match(revision,/^[a-f0-9]{40}$/);
if(process.env.EXPECTED_SHA)assert.equal(revision,process.env.EXPECTED_SHA,'literal checkout must match expected head');
async function catalogDriver(){
  const checks=[],errors=[],requests=[];let serial=7,hidden=false;
  const check=(condition,label)=>{if(!condition)throw new Error(label);checks.push(label)};
  addEventListener('error',event=>errors.push(event.message));addEventListener('unhandledrejection',event=>errors.push(String(event.reason)));
  const state={account:7,business:101,role:'merchant',surface:'profile',navigationEpoch:1,session:'synthetic-A',authenticated:true};
  Object.defineProperty(document,'hidden',{configurable:true,get:()=>hidden});
  const profile=()=>{window.BusinessLifeProfileState={accountId:state.account,activeRole:state.role,surface:state.surface,navigationEpoch:state.navigationEpoch,
    snapshot:{account:{id:state.account},businesses:[{id:101},{id:202}],profiles:[{role:state.role,enabled:true}]}}};
  const emit=(name,detail)=>document.dispatchEvent(new CustomEvent(name,{detail}));
  window.ABLSession={authenticated:()=>state.authenticated,csrfToken:()=>state.session};
  window.BusinessLifeAccounting={getState:()=>({role:state.role,activeBusinessId:state.business,businesses:[{id:101},{id:202}]})};
  window.BusinessLifeShell={openFeatureWorkspace(workspaceId){document.getElementById('marketWorkspace').classList.toggle('hidden',workspaceId!=='marketWorkspace');emit('abl:feature-workspace',{workspaceId,activeRole:state.role});return true},
    showActiveWorkspace(){document.getElementById('marketWorkspace').classList.add('hidden');state.navigationEpoch++;profile();emit('abl:profile-state',window.BusinessLifeProfileState)}};
  profile();window.fetch=(path,options={})=>{check(String(options.method||'GET').toUpperCase()==='GET','synthetic transport accepts GET only: '+path);return new Promise((resolve,reject)=>requests.push({path:String(path),options,resolve,reject,done:false}))};
  await new Promise((resolve,reject)=>{const script=document.createElement('script');script.src='/marketplace-ui.js';script.onload=resolve;script.onerror=()=>reject(new Error('Application source did not load'));document.head.append(script)});
  const api=window.BusinessLifeMarketplace,board=document.getElementById('marketWorkspace');
  const tick=async()=>{for(let i=0;i<20;i++)await Promise.resolve()};
  const pending=start=>requests.slice(start).filter(call=>!call.done);
  async function settle(batch,business=101,label='CURRENT',error=false){for(const call of batch){if(call.done)continue;call.done=true;if(error)call.reject(new Error(label));else call.resolve({ok:true,status:200,json:async()=>fixtureData(call.path,business,label)})}await tick()}
  async function open(surface='catalog'){const start=requests.length,task=surface==='storefront'?api.openMerchantStore():api.openMerchantCatalog();await tick();return{start,task,batch:pending(start)}}
  async function ready(surface='catalog',business=state.business,label='CURRENT'){const o=await open(surface);await settle(o.batch,business,label);if(surface==='catalog')await settle(pending(o.start),business,label);await o.task;return o}
  async function held(phase,surface='catalog'){const o=await open(surface);if(phase===2&&surface==='catalog'){await settle(o.batch,101,'PRIVATE_A');o.batch=pending(o.start)}return o}
  function reset(){hidden=false;state.account=++serial;state.business=101;state.role='merchant';state.surface='profile';state.authenticated=true;state.session='synthetic-'+serial;state.navigationEpoch++;profile();emit('abl:profile-state',window.BusinessLifeProfileState)}
  const globals=()=>JSON.parse(globalThis.eval('JSON.stringify({merchantStore,merchantCatalogSchema})'));
  const checkpoint=async name=>{window.__catalogStage=name;await new Promise(resolve=>{window.__catalogContinue=resolve});window.__catalogStage=''};
  for(const phase of [1,2])for(const error of [false,true]){
    reset();const old=await held(phase);state.business=202;profile();await ready('catalog',202,'CURRENT_B');
    const before=requests.length,form=document.getElementById('retailCatalogFilterForm');await settle(old.batch,101,error?'OLD_A_FAILURE':'PRIVATE_A',error);await old.task;
    check(requests.length===before&&board.textContent.includes('CURRENT_B PRODUCT')&&!board.textContent.includes('PRIVATE_A')&&!board.textContent.includes('OLD_A_FAILURE'),`latest Catalog survives phase${phase} old ${error?'error':'success'}`);
    check(globals().merchantStore.business_id===202&&globals().merchantCatalogSchema.marker==='CURRENT_B'&&document.getElementById('retailCatalogFilterForm')===form,'latest globals and bound form retain ownership');
  }
  await checkpoint('catalog-current');
  for(const [from,to] of [['catalog','storefront'],['storefront','catalog'],['storefront','storefront']])for(const error of [false,true]){
    reset();const old=await held(from==='catalog'?2:1,from);state.business=202;profile();await ready(to,202,'CURRENT_B');
    const html=board.innerHTML;await settle(old.batch,101,error?'OLD_A_FAILURE':'PRIVATE_A',error);await old.task;
    check(board.innerHTML===html&&globals().merchantStore.business_id===202,`${from} old ${error?'error':'success'} cannot replace ${to}`);
    if(to==='storefront')check(document.getElementById('storeName').value==='CURRENT_B STORE'&&typeof document.getElementById('merchantStoreForm').onsubmit==='function','real Storefront fields and binder preserved');
  }
  await checkpoint('storefront-current');
  const handoffs={
    account(){state.account++;profile();emit('abl:profile-state',window.BusinessLifeProfileState)},
    session(){state.session+='-new';profile();emit('abl:profile-state',window.BusinessLifeProfileState)},
    role(){state.role='customer';profile();emit('abl:profile-state',window.BusinessLifeProfileState)},
    navigation(){state.navigationEpoch++;profile();emit('abl:profile-state',window.BusinessLifeProfileState)},
    silent_business(){state.business=202},
    feature(){window.BusinessLifeShell.openFeatureWorkspace('ordersWorkspace')},
    local(){board.classList.add('hidden');emit('abl:merchant-local-view',{view:'inventory'})},
    back(){board.querySelector('[data-market-back]').click()},
    hidden(){hidden=true;emit('visibilitychange')},
    async public(){const start=requests.length,task=api.openMarketplace('food');await tick();await settle(pending(start));await task},
    platform(){api.showPlatformStore()}
  };
  for(const [name,handoff] of Object.entries(handoffs))for(const surface of ['catalog','storefront']){
    reset();const old=await held(surface==='catalog'?2:1,surface);await handoff();await tick();const before=requests.length,html=board.innerHTML;
    await settle(old.batch,101,'PRIVATE_A');await old.task;
    check(requests.length===before&&!board.textContent.includes('PRIVATE_A')&&globals().merchantCatalogSchema?.marker!=='PRIVATE_A',`${surface} ${name} handoff rejects stale private result`);
    if(name!=='silent_business')check(board.innerHTML===html,`${surface} ${name} keeps current destination unchanged`);
  }
  reset();await ready('catalog',101,'FILTER');document.getElementById('retailCatalogSearch').value='KEEP_SAME_CONTEXT';
  let start=requests.length;document.getElementById('retailCatalogFilterForm').dispatchEvent(new Event('submit',{cancelable:true}));await tick();await settle(pending(start));
  check(new URL(pending(start).find(c=>c.path.includes('/items?')).path,location.origin).searchParams.get('q')==='KEEP_SAME_CONTEXT','real filter submission creates captured query');await settle(pending(start));
  const epoch=state.navigationEpoch;board.querySelector('[data-market-back]').click();let reopened=await open();await settle(reopened.batch);
  check(state.navigationEpoch>epoch&&new URL(pending(reopened.start).find(c=>c.path.includes('/items?')).path,location.origin).searchParams.get('q')==='KEEP_SAME_CONTEXT','Back epoch preserves same-context filters');await settle(pending(reopened.start));await reopened.task;
  board.querySelector('[data-market-back]').click();state.business=202;profile();emit('abl:business-workspace-changed',{role:'merchant',activeBusinessId:202});reopened=await open();await settle(reopened.batch,202,'CURRENT_B');
  check(!new URL(pending(reopened.start).find(c=>c.path.includes('/items?')).path,location.origin).searchParams.has('q'),'closed business handoff clears prior private filter before GET');await settle(pending(reopened.start),202,'CURRENT_B');await reopened.task;
  check(document.getElementById('retailCatalogSearch').value==='','new business filter field is clear');
  start=requests.length;document.getElementById('retailNextPage').click();await tick();await settle(pending(start),202,'NEXT');
  check(new URL(pending(start).find(c=>c.path.includes('/items?')).path,location.origin).searchParams.get('offset')==='50','real pager binds the next page');await settle(pending(start),202,'NEXT');
  reset();let o=await open();await settle(o.batch,101,'CURRENT_ERROR',true);await o.task;check(board.textContent.includes('CURRENT_ERROR'),'current read error remains visible');await ready('catalog',101,'RECOVERED');check(board.textContent.includes('RECOVERED PRODUCT'),'current success recovers after error');
  const old=await held(2);hidden=true;emit('visibilitychange');await settle(old.batch,101,'PRIVATE_A');await old.task;hidden=false;emit('visibilitychange');await tick();
  const resumed=requests.filter(c=>!c.done);check(resumed.length===2,'visible starts exactly one current Catalog reload without explicit reopen');const from=requests.indexOf(resumed[0]);await settle(resumed,101,'VISIBLE');check(pending(from).length===4,'resumed Catalog makes one detail phase');await settle(pending(from),101,'VISIBLE');
  check(board.textContent.includes('VISIBLE PRODUCT'),'hidden to visible return recovers current Catalog');
  reset();await ready('storefront');const draftForm=document.getElementById('merchantStoreForm'),draftInput=document.getElementById('storeName');draftInput.value='PRIVATE_UNSAVED_DRAFT';const draftCount=requests.length;
  hidden=true;emit('visibilitychange');await tick();hidden=false;emit('visibilitychange');await tick();
  check(document.getElementById('merchantStoreForm')===draftForm&&document.getElementById('storeName')===draftInput&&draftInput.value==='PRIVATE_UNSAVED_DRAFT'&&requests.length===draftCount,'completed Storefront tab cycle preserves unsaved draft and issues no GET');
  hidden=true;emit('visibilitychange');state.session+='-background';profile();hidden=false;emit('visibilitychange');await tick();
  check(document.getElementById('storeName')!==draftInput&&globals().merchantStore===null,'background session change clears previous private Storefront draft');
  reset();await ready('catalog',101,'RECOVERED');
  await checkpoint('recovered-current');
  check(errors.length===0,'no browser JavaScript errors');
  return{status:'PASS',checks,errors,width:innerWidth,transport:'synthetic GET-only responses; local static fixture only',authenticated_backend:false,physical_android:false,production:false};
}

const driver='async function runCatalogBrowser(){const fixtureStore='+fixtureStore.toString()+';const fixtureData='+fixtureData.toString()+';return ('+catalogDriver.toString()+')();}';
const html='<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1">'+
 '<meta http-equiv="Content-Security-Policy" content="default-src &apos;none&apos;;script-src &apos;self&apos; &apos;unsafe-inline&apos; &apos;unsafe-eval&apos;;style-src &apos;self&apos; &apos;unsafe-inline&apos;;img-src data:;connect-src &apos;none&apos;;base-uri &apos;none&apos;;form-action &apos;none&apos;">'+
 '<link rel="stylesheet" href="/marketplace.css"><style>*{box-sizing:border-box}.hidden{display:none!important}body{margin:0;font:16px system-ui}</style></head><body>'+
 '<main id="shell"><div class="topbar"></div><section id="marketWorkspace" class="marketWorkspace hidden"></section></main><div id="roleToast"></div>'+
 '<script type="module">('+driver+')().then(result=>{window.__catalogReport=result},error=>{window.__catalogReport={status:"FAIL",error:String(error.stack||error)}})</script></body></html>';
const server=createServer((req,res)=>{
  if(Object.hasOwn(files,req.url)){res.setHeader('Content-Type',req.url.endsWith('.css')?'text/css':'text/javascript');res.end(files[req.url]);return}
  if(req.url==='/fixture'){res.setHeader('Content-Type','text/html; charset=utf-8');res.end(html);return}
  res.statusCode=404;res.end('Not found');
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin='http://127.0.0.1:'+server.address().port;
const chrome=process.env.CHROME_BIN||execFileSync('sh',['-c','command -v google-chrome || command -v chromium'],{encoding:'utf8'}).trim();
assert.ok(chrome,'real Chrome is required');
const profile=mkdtempSync(join(tmpdir(),'catalog-912-'));
let child,ws,report=null;
const errors=[],screenshots=[];
const screenshotNames=new Set(['catalog-current.png','storefront-current.png','recovered-current.png']);
function emitFixtureScreenshot(name,data){
  assert.ok(screenshotNames.has(name),'only this synthetic fixture may emit screenshot bytes');
  if(process.env.CI!=='true')return;
  const size=16*1024,total=Math.ceil(data.length/size);
  for(let index=0;index<total;index++)console.log('CATALOG_912_SYNTHETIC_PNG '+name+' '+(index+1)+'/'+total+' '+data.slice(index*size,(index+1)*size));
}
try{
  child=spawn(chrome,['--headless=new','--no-sandbox','--disable-dev-shm-usage','--no-first-run',
    '--disable-background-networking','--disable-component-update','--disable-sync',
    '--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],{stdio:['ignore','ignore','pipe']});
  const endpoint=await new Promise((resolve,reject)=>{
    let log='';const timer=setTimeout(()=>reject(new Error('Chrome launch timeout')),45000);
    child.stderr.on('data',data=>{log+=data;const match=log.match(/DevTools listening on (ws:\/\/[^\s]+)/);
      if(match){clearTimeout(timer);resolve(match[1])}});
    child.once('exit',code=>{clearTimeout(timer);reject(new Error('Chrome exited '+code+': '+log.slice(-2000)))});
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
    const value=await send('Runtime.evaluate',{expression:'({report:window.__catalogReport||null,stage:window.__catalogStage||""})',returnByValue:true},sessionId);
    if(value.exceptionDetails)throw new Error(value.exceptionDetails.text);
    const state=value.result.value;
    if(state?.stage){
      const metrics=await send('Page.getLayoutMetrics',{},sessionId);
      const screenshot=await send('Page.captureScreenshot',{format:'png',captureBeyondViewport:true,
        clip:{x:0,y:0,width:390,height:Math.min(2400,Math.ceil(metrics.cssContentSize?.height||metrics.contentSize.height)),scale:1}},sessionId);
      const name=state.stage+'.png';assert.ok(screenshotNames.has(name),'unexpected synthetic screenshot stage');
      writeFileSync(join(out,name),Buffer.from(screenshot.data,'base64'));screenshots.push(name);
      emitFixtureScreenshot(name,screenshot.data);
      await send('Runtime.evaluate',{expression:'window.__catalogContinue()',returnByValue:true},sessionId);
    }
    if(state?.report){report=state.report;break}
    await new Promise(resolve=>setTimeout(resolve,50));
  }
  assert.ok(report,'native browser driver did not complete');
  assert.equal(report.status,'PASS',JSON.stringify(report));
  assert.equal(report.width,390);assert.equal(report.checks.length>=30,true,'expected actual DOM context fault journeys');
  assert.deepEqual(report.errors,[]);assert.deepEqual(errors,[]);assert.equal(screenshots.length,3);
  const result={...report,browser,revision,deployed_preview_assets_verified:process.env.ABL_CATALOG_PREVIEW_BYTES==='1',assets:Object.fromEntries(Object.entries(files).map(([path,bytes])=>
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
