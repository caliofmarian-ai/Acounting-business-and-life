import test from 'node:test';
import assert from 'node:assert/strict';
import {harness,tick} from './helpers/merchant-catalog-context-912-harness.js';

// Whole source and real editor markup/binders; only the browser and GET boundary are fixtures.
function editorData(id,business,label){return{product:{id,business_id:business,name:label,category:'Retail',product_kind:'non_food_resale',product_domain:'non_food',selling_price:12,active:true,published:false,catalog_category_code:'general_retail'},schema:{categories:[{code:'general_retail',label:'General retail',domain_hint:'non_food',attributes:[]}]},catalog_attributes:{},catalog_attribute_reviews:[]}}
async function open(h,id){const start=h.calls.length,task=h.run('openCatalogEditor('+id+')');await tick();const calls=h.calls.slice(start);assert.equal(calls.length,1);assert.equal(calls[0].path,'/api/merchant/catalog-v3/products/'+id+'/editor');return{task,call:calls[0]}}
async function answer(opened,id,business,label,error=false){opened.call.done=true;if(error)opened.call.reject(new Error(label));else opened.call.resolve({ok:true,status:200,json:async()=>editorData(id,business,label)});await opened.task;await tick()}
const panel=h=>h.document.getElementById('catalogEditorPanel');
const backdrop=h=>h.document.getElementById('catalogEditorBackdrop');
const form=h=>h.document.getElementById('catalogEditorForm');
const name=h=>h.document.getElementById('catalogEditName');
function current(h,label){assert.equal(name(h)?.value,label,'current editor remains visible');assert.equal(backdrop(h).classList.contains('hidden'),false);assert.equal(typeof form(h)?.onsubmit,'function');assert.ok(h.calls.every(c=>String(c.options.method||'GET').toUpperCase()==='GET'))}
async function ready(){const h=await harness();await h.ready('catalog',101,'CATALOG_A');return h}

for(const error of [false,true])test('current editor survives old '+(error?'error':'success')+' after closing the loading modal',async()=>{
 const h=await ready(),old=await open(h,103);h.run('closeCatalogEditor()');assert.equal(backdrop(h).classList.contains('hidden'),true);assert.equal(old.call.done,false);
 const newer=await open(h,104);await answer(newer,104,101,'CURRENT_NEW_PRODUCT');current(h,'CURRENT_NEW_PRODUCT');const currentForm=form(h),globals=h.snapshot();
 await answer(old,103,101,error?'OLD_EDITOR_FAILURE':'PRIVATE_OLD_PRODUCT',error);
 if(error)assert.doesNotMatch(panel(h).textContent,/OLD_EDITOR_FAILURE/,'old editor error must not overwrite current editor');
 current(h,'CURRENT_NEW_PRODUCT');assert.equal(form(h),currentForm,'old completion cannot replace current handlers');assert.deepEqual(h.snapshot(),globals,'editor responses cannot alter current Catalog schema or store');
});
for(const kind of ['business','account','session'])for(const error of [false,true])test(kind+' handoff preserves newer editor against old '+(error?'error':'success'),async()=>{
 const h=await ready(),old=await open(h,103);h.state.business=202;if(kind==='account')h.state.account=8;if(kind==='session')h.state.session='synthetic-session-B';h.profile();
 h.emit(kind==='business'?'abl:business-workspace-changed':'abl:profile-state',kind==='business'?{role:'merchant',activeBusinessId:202}:h.window.BusinessLifeProfileState);
 await h.ready('catalog',202,'CATALOG_B');const newer=await open(h,204);await answer(newer,204,202,'CURRENT_B_PRODUCT');current(h,'CURRENT_B_PRODUCT');const currentForm=form(h);
 assert.equal(h.snapshot().merchantStore.business_id,202);assert.equal(h.snapshot().merchantCatalogSchema.marker,'CATALOG_B');
 await answer(old,103,101,error?'OLD_EDITOR_FAILURE':'PRIVATE_OLD_PRODUCT',error);
 current(h,'CURRENT_B_PRODUCT');assert.equal(form(h),currentForm);assert.equal(h.snapshot().merchantStore.business_id,202);assert.equal(h.snapshot().merchantCatalogSchema.marker,'CATALOG_B');
});
const handoffs={
 close:h=>h.run('closeCatalogEditor()'),
 account:h=>{h.state.account=8;h.profile();h.emit('abl:profile-state',h.window.BusinessLifeProfileState)},
 session:h=>{h.state.session='synthetic-new-session';h.profile();h.emit('abl:profile-state',h.window.BusinessLifeProfileState)},
 silent_business:h=>{h.state.business=202},
 role:h=>{h.state.role='customer';h.profile();h.emit('abl:profile-state',h.window.BusinessLifeProfileState)},
 surface:h=>{h.state.surface='account';h.profile();h.emit('abl:profile-state',h.window.BusinessLifeProfileState)},
 navigation:h=>{h.state.navigationEpoch++;h.profile();h.emit('abl:profile-state',h.window.BusinessLifeProfileState)},
 local:h=>{h.board.classList.add('hidden');h.emit('abl:merchant-local-view',{view:'inventory'})},
 back:h=>h.board.querySelector('[data-market-back]').click(),
 other_feature:h=>h.window.BusinessLifeShell.openFeatureWorkspace('ordersWorkspace'),
 hidden:h=>{h.document.hidden=true;h.document.visibilityState='hidden';h.emit('visibilitychange')},
 expired:h=>{h.state.authenticated=false;h.emit('abl:auth-expired')},
 storefront:async h=>{await h.ready('storefront',101,'CURRENT_STORE')},
 public:async h=>{const start=h.calls.length,task=h.window.BusinessLifeMarketplace.openMarketplace('food');await tick();await h.settle(h.calls.slice(start));await task},
 platform:h=>h.window.BusinessLifeMarketplace.showPlatformStore()
};
for(const [kind,handoff]of Object.entries(handoffs))for(const error of [false,true])test(kind+' prevents stale editor '+(error?'error':'success')+' from reviving private markup or handlers',async()=>{
 const h=await ready(),old=await open(h,103);await handoff(h);await tick();const boardText=h.board.textContent;
 await answer(old,103,101,error?'OLD_EDITOR_FAILURE':'PRIVATE_OLD_PRODUCT',error);
 assert.doesNotMatch(panel(h).textContent,/PRIVATE_OLD_PRODUCT|OLD_EDITOR_FAILURE/,'obsolete editor content must be discarded');assert.equal(form(h),null,'obsolete editor cannot bind a form');assert.equal(backdrop(h).classList.contains('hidden'),true,'obsolete editor cannot revive a closed modal');
 assert.equal(h.board.textContent,boardText,'editor completion cannot rewrite the current Catalog destination');
});
test('current editor error is visible and retry renders current real form',async()=>{
 const h=await ready(),failed=await open(h,103);await answer(failed,103,101,'CURRENT_EDITOR_FAILURE',true);assert.match(panel(h).textContent,/CURRENT_EDITOR_FAILURE/);assert.equal(backdrop(h).classList.contains('hidden'),false);assert.equal(typeof h.document.getElementById('catalogEditorClose').onclick,'function');
 h.document.getElementById('catalogEditorClose').click();const retry=await open(h,103);await answer(retry,103,101,'RECOVERED_EDITOR');current(h,'RECOVERED_EDITOR');
});
test('completed editor preserves unsaved draft and form identity over ordinary tab cycle with no GET',async()=>{
 const h=await ready(),opened=await open(h,103);await answer(opened,103,101,'CURRENT_PRODUCT');const currentForm=form(h),input=name(h),count=h.calls.length;input.value='PRIVATE_UNSAVED_DRAFT';
 h.document.hidden=true;h.document.visibilityState='hidden';h.emit('visibilitychange');await tick();h.document.hidden=false;h.document.visibilityState='visible';h.emit('visibilitychange');await tick();
 assert.equal(form(h),currentForm);assert.equal(name(h),input);assert.equal(input.value,'PRIVATE_UNSAVED_DRAFT');assert.equal(h.calls.length,count);assert.equal(backdrop(h).classList.contains('hidden'),false);
});
test('same-context Catalog refresh preserves the completed editor and draft',async()=>{
 const h=await ready(),opened=await open(h,103);await answer(opened,103,101,'CURRENT_PRODUCT');const currentForm=form(h),input=name(h);input.value='PRIVATE_UNSAVED_DRAFT';
 const start=h.calls.length,refresh=h.run('renderMerchantCatalog()');await tick();await h.settle(h.calls.slice(start),101,'REFRESHED');await h.settle(h.pending(),101,'REFRESHED');await refresh;
 assert.equal(form(h),currentForm);assert.equal(name(h),input);assert.equal(input.value,'PRIVATE_UNSAVED_DRAFT');assert.equal(backdrop(h).classList.contains('hidden'),false);assert.equal(h.snapshot().merchantCatalogSchema.marker,'REFRESHED');
});
for(const mismatch of ['product','business'])test('editor rejects a response with mismatched '+mismatch+' identity before binding',async()=>{
 const h=await ready(),opened=await open(h,103);await answer(opened,mismatch==='product'?104:103,mismatch==='business'?202:101,'WRONG_PRIVATE_PRODUCT');
 assert.equal(form(h),null);assert.doesNotMatch(panel(h).textContent,/WRONG_PRIVATE_PRODUCT/);assert.equal(h.snapshot().merchantStore.business_id,101);
});
for(const kind of ['account','session','business'])test('background '+kind+' change clears completed private editor draft',async()=>{
 const h=await ready(),opened=await open(h,103);await answer(opened,103,101,'CURRENT_PRODUCT');name(h).value='PRIVATE_UNSAVED_DRAFT';h.document.hidden=true;h.document.visibilityState='hidden';h.emit('visibilitychange');
 if(kind==='account')h.state.account=8;if(kind==='session')h.state.session='synthetic-background-session';if(kind==='business')h.state.business=202;h.profile();
 h.document.hidden=false;h.document.visibilityState='visible';h.emit('visibilitychange');await tick();assert.equal(form(h),null);assert.equal(backdrop(h).classList.contains('hidden'),true);assert.doesNotMatch(panel(h).textContent,/PRIVATE_UNSAVED_DRAFT/);
});

test('current editor accepts canonical PostgreSQL integer-string identity',async()=>{const h=await ready(),opened=await open(h,103);await answer(opened,'103','101','CURRENT_STRING_IDS');current(h,'CURRENT_STRING_IDS')});

for(const replaced of ['panel','backdrop'])for(const error of [false,true])test('replaced '+replaced+' keeps independent DOM after obsolete editor '+(error?'error':'success'),async()=>{
 const h=await ready(),old=await open(h,103),capturedPanel=panel(h),capturedBackdrop=backdrop(h);
 const replacement=h.document.createElement('div');replacement.id=replaced==='panel'?'catalogEditorPanel':'catalogEditorBackdrop';
 replacement.className=replaced==='panel'?'catalogEditorPanel':'catalogEditorBackdrop';
 const marker='<button id="replacementEditorControl">CURRENT_REPLACEMENT</button>';
 replacement.innerHTML=replaced==='panel'?marker:'<section id="catalogEditorPanel">'+marker+'</section>';
 const original=replaced==='panel'?capturedPanel:capturedBackdrop;original.parentNode.insertBefore(replacement,original);original.remove();
 const newPanel=panel(h),newBackdrop=backdrop(h),control=h.document.getElementById('replacementEditorControl'),handler=()=>{};control.onclick=handler;
 const html=newPanel.innerHTML;assert.equal(newBackdrop.classList.contains('hidden'),false);assert.equal(old.call.done,false);
 await answer(old,103,101,error?'OLD_EDITOR_FAILURE':'PRIVATE_OLD_PRODUCT',error);
 assert.equal(panel(h),newPanel);assert.equal(backdrop(h),newBackdrop);assert.equal(newPanel.innerHTML,html,'obsolete request cannot clear or replace independently owned DOM');assert.equal(newBackdrop.classList.contains('hidden'),false);assert.equal(h.document.getElementById('replacementEditorControl'),control);assert.equal(control.onclick,handler);assert.equal(form(h),null);assert.equal(capturedPanel.querySelector('#catalogEditorForm'),null);assert.equal(h.snapshot().merchantStore.business_id,101);
});
