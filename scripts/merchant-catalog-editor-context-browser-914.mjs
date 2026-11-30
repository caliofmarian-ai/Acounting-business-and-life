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
const out=process.env.CATALOG_EDITOR_BROWSER_OUT||'artifacts/catalog-editor-context-914';mkdirSync(out,{recursive:true});
const files={'/marketplace-ui.js':readFileSync(process.env.ABL_CATALOG_SOURCE||'public/marketplace-ui.js'),
 '/marketplace.css':readFileSync(process.env.ABL_CATALOG_CSS||'public/marketplace.css')};
const revision=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim();assert.match(revision,/^[a-f0-9]{40}$/);
if(process.env.EXPECTED_SHA)assert.equal(revision,process.env.EXPECTED_SHA,'literal checkout must match expected head');
async function catalogDriver(){
 const checks=[],errors=[],requests=[];let serial=7,hidden=false;
 const check=(condition,label)=>{if(!condition)throw new Error(label);checks.push(label)};
 addEventListener('error',e=>errors.push(e.message));addEventListener('unhandledrejection',e=>errors.push(String(e.reason)));
 const state={account:7,business:101,role:'merchant',surface:'profile',navigationEpoch:1,session:'synthetic-A',authenticated:true};
 Object.defineProperty(document,'hidden',{configurable:true,get:()=>hidden});
 const profile=()=>{window.BusinessLifeProfileState={accountId:state.account,activeRole:state.role,surface:state.surface,navigationEpoch:state.navigationEpoch,snapshot:{account:{id:state.account},businesses:[{id:101},{id:202}],profiles:[{role:state.role,enabled:true}]}}};
 const emit=(name,detail)=>document.dispatchEvent(new CustomEvent(name,{detail}));
 window.ABLSession={authenticated:()=>state.authenticated,csrfToken:()=>state.session};
 window.BusinessLifeAccounting={getState:()=>({role:state.role,activeBusinessId:state.business,businesses:[{id:101},{id:202}]})};
 window.BusinessLifeShell={openFeatureWorkspace(id){document.getElementById('marketWorkspace').classList.toggle('hidden',id!=='marketWorkspace');emit('abl:feature-workspace',{workspaceId:id,activeRole:state.role});return true},showActiveWorkspace(){document.getElementById('marketWorkspace').classList.add('hidden');state.navigationEpoch++;profile();emit('abl:profile-state',window.BusinessLifeProfileState)}};
 profile();window.fetch=(path,options={})=>{check(String(options.method||'GET').toUpperCase()==='GET','GET-only transport: '+path);return new Promise((resolve,reject)=>requests.push({path:String(path),resolve,reject,done:false}))};
 await new Promise((resolve,reject)=>{const script=document.createElement('script');script.src='/marketplace-ui.js';script.onload=resolve;script.onerror=()=>reject(new Error('Application source did not load'));document.head.append(script)});
 const api=window.BusinessLifeMarketplace,board=document.getElementById('marketWorkspace'),backdrop=document.getElementById('catalogEditorBackdrop'),panel=document.getElementById('catalogEditorPanel');
 const tick=async()=>{for(let i=0;i<20;i++)await Promise.resolve()},pending=start=>requests.slice(start).filter(c=>!c.done),globals=()=>JSON.parse(globalThis.eval('JSON.stringify({merchantStore,merchantCatalogSchema})'));
 const reset=()=>{hidden=false;state.account=++serial;state.business=101;state.role='merchant';state.surface='profile';state.authenticated=true;state.session='synthetic-'+serial;state.navigationEpoch++;profile();emit('abl:profile-state',window.BusinessLifeProfileState)};
 const data=(id,business,label)=>({product:{id,business_id:business,name:label,category:'Retail',product_kind:'non_food_resale',product_domain:'non_food',selling_price:12,active:true,published:false,catalog_category_code:'general_retail'},schema:{categories:[{code:'general_retail',label:'General retail',domain_hint:'non_food',attributes:[]}]},catalog_attributes:{},catalog_attribute_reviews:[]});
 async function settle(batch,business=101,label='CURRENT'){for(const c of batch){if(c.done)continue;c.done=true;const value=fixtureData(c.path,business,label);if(c.path.includes('/items?'))value.items.push({...value.items[0],id:business+3,name:label+' SECOND_PRODUCT'});c.resolve({ok:true,status:200,json:async()=>value})}await tick()}
 async function ready(surface='catalog',business=state.business,label='CURRENT'){const start=requests.length,task=surface==='catalog'?api.openMerchantCatalog():api.openMerchantStore();await tick();await settle(pending(start),business,label);if(surface==='catalog')await settle(pending(start),business,label);await task}
 async function open(id){const button=board.querySelector('[data-edit-catalog-product="'+id+'"]');check(Boolean(button),'actual product edit button exists '+id);const start=requests.length;button.click();await tick();const calls=pending(start);check(calls.length===1&&calls[0].path==='/api/merchant/catalog-v3/products/'+id+'/editor','actual click starts one editor GET '+id);return calls[0]}
 async function answer(c,id,business,label,error=false){c.done=true;if(error)c.reject(new Error(label));else c.resolve({ok:true,status:200,json:async()=>data(id,business,label)});await tick()}
 const form=()=>document.getElementById('catalogEditorForm'),input=()=>document.getElementById('catalogEditName');
 const current=label=>check(input()?.value===label&&!backdrop.classList.contains('hidden')&&typeof form()?.onsubmit==='function','current bound editor '+label+' remains visible');
 const checkpoint=async name=>{window.__catalogStage=name;await new Promise(resolve=>{window.__catalogContinue=resolve});window.__catalogStage=''};
 for(const error of [false,true]){
  reset();await ready();const old=await open(103);backdrop.click();check(backdrop.classList.contains('hidden')&&!old.done,'actual backdrop close dismisses pending editor');const newer=await open(104);await answer(newer,104,101,'CURRENT_NEW_PRODUCT');current('CURRENT_NEW_PRODUCT');const kept=form(),before=JSON.stringify(globals());await answer(old,103,101,error?'OLD_EDITOR_FAILURE':'PRIVATE_OLD_PRODUCT',error);current('CURRENT_NEW_PRODUCT');check(form()===kept&&JSON.stringify(globals())===before,'same-business old '+(error?'error':'success')+' preserves newer editor and Catalog schema');
 }
 await checkpoint('editor-current');
 for(const kind of ['business','account','session'])for(const error of [false,true]){
  reset();await ready();const old=await open(103);state.business=202;if(kind==='account')state.account++;if(kind==='session')state.session+='-new';profile();emit(kind==='business'?'abl:business-workspace-changed':'abl:profile-state',kind==='business'?{role:'merchant',activeBusinessId:202}:window.BusinessLifeProfileState);await ready('catalog',202,'CATALOG_B');const newer=await open(204);await answer(newer,204,202,'CURRENT_B_PRODUCT');const kept=form();await answer(old,103,101,error?'OLD_EDITOR_FAILURE':'PRIVATE_OLD_PRODUCT',error);current('CURRENT_B_PRODUCT');check(form()===kept&&globals().merchantStore.business_id===202&&globals().merchantCatalogSchema.marker==='CATALOG_B',kind+' old '+(error?'error':'success')+' cannot replace B editor or globals');
 }
 for(const replaced of ['panel','backdrop'])for(const error of [false,true]){
  reset();await ready();const old=await open(103),capturedPanel=document.getElementById('catalogEditorPanel'),capturedBackdrop=document.getElementById('catalogEditorBackdrop');
  const replacement=document.createElement('div');replacement.id=replaced==='panel'?'catalogEditorPanel':'catalogEditorBackdrop';replacement.className=replaced==='panel'?'catalogEditorPanel':'catalogEditorBackdrop';const content='<button id="replacementEditorControl">CURRENT_REPLACEMENT</button>';replacement.innerHTML=replaced==='panel'?content:'<section id="catalogEditorPanel">'+content+'</section>';
  (replaced==='panel'?capturedPanel:capturedBackdrop).replaceWith(replacement);const newPanel=document.getElementById('catalogEditorPanel'),newBackdrop=document.getElementById('catalogEditorBackdrop'),control=document.getElementById('replacementEditorControl'),handler=()=>{};control.onclick=handler;const html=newPanel.innerHTML;
  await answer(old,103,101,error?'OLD_EDITOR_FAILURE':'PRIVATE_OLD_PRODUCT',error);
  check(document.getElementById('catalogEditorPanel')===newPanel&&document.getElementById('catalogEditorBackdrop')===newBackdrop&&newPanel.innerHTML===html&&!newBackdrop.classList.contains('hidden')&&document.getElementById('replacementEditorControl')===control&&control.onclick===handler&&!form()&&!capturedPanel.querySelector('#catalogEditorForm'),replaced+' replacement retains independent DOM after obsolete '+(error?'error':'success'));
  // Restore the fixture's original DOM nodes before the next independent journey.
  if(replaced==='panel')newPanel.replaceWith(capturedPanel);else newBackdrop.replaceWith(capturedBackdrop);
 }
 const handoffs={close(){backdrop.click()},account(){state.account++;profile();emit('abl:profile-state',window.BusinessLifeProfileState)},session(){state.session+='-new';profile();emit('abl:profile-state',window.BusinessLifeProfileState)},business(){state.business=202},role(){state.role='customer';profile();emit('abl:profile-state',window.BusinessLifeProfileState)},surface(){state.surface='account';profile();emit('abl:profile-state',window.BusinessLifeProfileState)},navigation(){state.navigationEpoch++;profile();emit('abl:profile-state',window.BusinessLifeProfileState)},local(){board.classList.add('hidden');emit('abl:merchant-local-view',{view:'inventory'})},back(){board.querySelector('[data-market-back]').click()},feature(){window.BusinessLifeShell.openFeatureWorkspace('ordersWorkspace')},hidden(){hidden=true;emit('visibilitychange')},expired(){state.authenticated=false;emit('abl:auth-expired')},storefront(){return ready('storefront')},async public(){const start=requests.length,task=api.openMarketplace('food');await tick();await settle(pending(start));await task},platform(){api.showPlatformStore()}};
 for(const[kind,handoff]of Object.entries(handoffs))for(const error of [false,true]){
  reset();await ready();const old=await open(103);await handoff();await tick();const html=board.innerHTML;await answer(old,103,101,error?'OLD_EDITOR_FAILURE':'PRIVATE_OLD_PRODUCT',error);check(!form()&&backdrop.classList.contains('hidden')&&!/PRIVATE_OLD_PRODUCT|OLD_EDITOR_FAILURE/.test(panel.textContent),kind+' discards obsolete editor '+(error?'error':'success'));check(board.innerHTML===html,kind+' obsolete editor leaves destination intact');
 }
 reset();await ready();let opened=await open(103);await answer(opened,103,101,'CURRENT_EDITOR_FAILURE',true);check(panel.textContent.includes('CURRENT_EDITOR_FAILURE')&&!backdrop.classList.contains('hidden'),'current error remains visible');document.getElementById('catalogEditorClose').click();opened=await open(103);await answer(opened,103,101,'RECOVERED_PRODUCT');current('RECOVERED_PRODUCT');await checkpoint('editor-recovered');
 const kept=form(),draft=input(),count=requests.length;draft.value='PRIVATE_UNSAVED_DRAFT';hidden=true;emit('visibilitychange');await tick();hidden=false;emit('visibilitychange');await tick();check(form()===kept&&input()===draft&&draft.value==='PRIVATE_UNSAVED_DRAFT'&&requests.length===count,'completed editor draft and node survive tab cycle without GET');
 const start=requests.length,refresh=globalThis.eval('renderMerchantCatalog()');await tick();await settle(pending(start),101,'REFRESHED');await settle(pending(start),101,'REFRESHED');await refresh;check(form()===kept&&input()===draft&&draft.value==='PRIVATE_UNSAVED_DRAFT','same-context Catalog refresh preserves current editor draft');await checkpoint('editor-draft');
 for(const kind of ['account','session','business']){reset();await ready();const o=await open(103);await answer(o,103,101,'CURRENT_PRODUCT');input().value='PRIVATE_UNSAVED_DRAFT';hidden=true;emit('visibilitychange');if(kind==='account')state.account++;if(kind==='session')state.session+='-new';if(kind==='business')state.business=202;profile();hidden=false;emit('visibilitychange');await tick();check(!form()&&backdrop.classList.contains('hidden'),'background '+kind+' clears private completed editor')}
 check(errors.length===0,'no browser JavaScript errors');return{status:'PASS',checks,errors,width:innerWidth,transport:'synthetic GET-only responses; local static fixture only',authenticated_backend:false,physical_android:false,production:false};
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
const profile=mkdtempSync(join(tmpdir(),'catalog-editor-914-'));
let child,ws,report=null;
const errors=[],screenshots=[];
const screenshotNames=new Set(['editor-current.png','editor-recovered.png','editor-draft.png']);
function emitFixtureScreenshot(name,data){
  assert.ok(screenshotNames.has(name),'only this synthetic fixture may emit screenshot bytes');
  if(process.env.CI!=='true')return;
  const size=16*1024,total=Math.ceil(data.length/size);
  for(let index=0;index<total;index++)console.log('CATALOG_EDITOR_914_SYNTHETIC_PNG '+name+' '+(index+1)+'/'+total+' '+data.slice(index*size,(index+1)*size));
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
