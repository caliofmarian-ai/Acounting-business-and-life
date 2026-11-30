import test from 'node:test';
import assert from 'node:assert/strict';
import {harness,tick} from './helpers/merchant-catalog-context-912-harness.js';

async function held(h,phase,surface='catalog'){
  const opened=await h.open(surface);
  if(phase===2&&surface==='catalog'){await h.settle(opened.batch,101,'PRIVATE_A');opened.batch=h.pending()}
  return opened;
}
function current(h,label='CURRENT_B'){
  assert.match(h.board.textContent,new RegExp(label+' PRODUCT'),'latest Catalog remains visible');
  assert.doesNotMatch(h.board.textContent,/PRIVATE_A|OLD_A_FAILURE/,'old private content or error must not replace current data');
  assert.equal(h.snapshot().merchantStore?.business_id,202);
  assert.equal(h.snapshot().merchantCatalogSchema?.marker,label);
  assert.equal(typeof h.document.getElementById('retailCatalogFilterForm')?.onsubmit,'function','current filter remains bound');
}
for(const phase of [1,2])for(const error of [false,true]){
  test(`latest Catalog survives old phase ${phase} ${error?'failure':'success'}`,async()=>{
    const h=await harness(),old=await held(h,phase);
    h.state.business=202;h.profile();await h.ready('catalog',202,'CURRENT_B');current(h);
    const before=h.calls.length,form=h.document.getElementById('retailCatalogFilterForm');
    await h.settle(old.batch,101,error?'OLD_A_FAILURE':'PRIVATE_A',{error});
    assert.equal(h.calls.length,before,'obsolete first phase cannot launch detail GETs');
    await old.task;current(h);assert.equal(h.document.getElementById('retailCatalogFilterForm'),form,'old completion cannot replace current handlers');
  });
}
for(const [from,to] of [['catalog','storefront'],['storefront','catalog'],['storefront','storefront']])for(const error of [false,true]){
  test(`latest ${to} survives older ${from} ${error?'failure':'success'}`,async()=>{
    const h=await harness(),old=await held(h,from==='catalog'?2:1,from);
    h.state.business=202;h.profile();await h.ready(to,202,'CURRENT_B');
    const html=h.board.textContent,form=h.document.getElementById(to==='catalog'?'retailCatalogFilterForm':'merchantStoreForm');
    assert.equal(typeof form?.onsubmit,'function','current real form is bound');
    await h.settle(old.batch,101,error?'OLD_A_FAILURE':'PRIVATE_A',{error});await old.task;
    assert.equal(h.board.textContent,html,'old private surface cannot overwrite current destination');
    assert.equal(h.document.getElementById(form.id),form);
    assert.equal(h.snapshot().merchantStore?.business_id,202);
    if(to==='storefront')assert.equal(h.document.getElementById('storeName')?.value,'CURRENT_B STORE');
  });
}
const handoffs={
  account:async h=>{h.state.account=8;h.profile();h.emit('abl:profile-state',h.window.BusinessLifeProfileState)},
  session:async h=>{h.state.session='synthetic-csrf-generation-B';h.profile();h.emit('abl:profile-state',h.window.BusinessLifeProfileState)},
  role:async h=>{h.state.role='customer';h.profile();h.emit('abl:profile-state',h.window.BusinessLifeProfileState)},
  surface:async h=>{h.state.surface='account';h.profile();h.emit('abl:profile-state',h.window.BusinessLifeProfileState)},
  navigation:async h=>{h.state.navigationEpoch++;h.profile();h.emit('abl:profile-state',h.window.BusinessLifeProfileState)},
  silent_business:async h=>{h.state.business=202},
  other_feature:async h=>{h.window.BusinessLifeShell.openFeatureWorkspace('ordersWorkspace')},
  merchant_local:async h=>{h.board.classList.add('hidden');h.emit('abl:merchant-local-view',{view:'inventory'})},
  back:async h=>{h.board.querySelector('[data-market-back]').click()},
  hidden:async h=>{h.document.hidden=true;h.document.visibilityState='hidden';h.emit('visibilitychange')},
  expired:async h=>{h.state.authenticated=false;h.emit('abl:auth-expired')},
  public:async h=>{const start=h.calls.length;const opened=h.window.BusinessLifeMarketplace.openMarketplace('food');await tick();await h.settle(h.calls.slice(start),202,'PUBLIC');await opened},
  platform:async h=>{h.window.BusinessLifeMarketplace.showPlatformStore()}
};
for(const [name,handoff] of Object.entries(handoffs))for(const surface of ['catalog','storefront'])for(const phase of surface==='catalog'?[1,2]:[1])for(const error of [false,true]){
  test(`${name} handoff blocks obsolete ${surface} phase ${phase} ${error?'failure':'success'}`,async()=>{
    const h=await harness(),old=await held(h,phase,surface);await handoff(h);await tick();
    const before=h.calls.length,html=h.board.textContent,hidden=h.board.classList.contains('hidden');
    await h.settle(old.batch,101,error?'OLD_A_FAILURE':'PRIVATE_A',{error});
    assert.equal(h.calls.length,before,'obsolete load cannot launch follow-up reads');
    await old.task;
    assert.doesNotMatch(h.board.textContent,/PRIVATE_A|OLD_A_FAILURE/,'obsolete private result cannot render');
    if(name==='silent_business'){assert.equal(h.board.textContent,'','silently changed context must clear the obsolete loading surface');assert.equal(h.snapshot().merchantStore,null)}
    else {assert.equal(h.board.textContent,html,'obsolete completion cannot rewrite current destination');assert.equal(h.board.classList.contains('hidden'),hidden,'old response cannot revive a hidden workspace')}
    assert.notEqual(h.snapshot().merchantCatalogSchema?.marker,'PRIVATE_A','obsolete schema cannot commit');
  });
}
test('current Catalog success and failure are both visible and usable',async()=>{
  const h=await harness();await h.ready('catalog',101,'CURRENT');
  assert.match(h.board.textContent,/CURRENT PRODUCT/);assert.equal(typeof h.document.getElementById('merchantCatalogCreateForm')?.onsubmit,'function');
  const opened=await h.open();await h.settle(opened.batch,101,'CURRENT_READ_ERROR',{error:true});await opened.task;
  assert.match(h.board.textContent,/CURRENT_READ_ERROR/);assert.equal(typeof h.board.querySelector('[data-market-back]')?.onclick,'function');
  await h.ready('catalog',101,'RECOVERED');assert.match(h.board.textContent,/RECOVERED PRODUCT/);
});
test('current Storefront success and failure preserve real fields and controls',async()=>{
  const h=await harness();await h.ready('storefront',101,'CURRENT');assert.equal(h.document.getElementById('storeName').value,'CURRENT STORE');
  assert.equal(typeof h.document.getElementById('merchantStoreForm').onsubmit,'function');
  const opened=await h.open('storefront');await h.settle(opened.batch,101,'CURRENT_STORE_ERROR',{error:true});await opened.task;
  assert.match(h.board.textContent,/CURRENT_STORE_ERROR/);await h.ready('storefront',101,'RECOVERED');assert.equal(h.document.getElementById('storeName').value,'RECOVERED STORE');
});
test('same-context filter submits and pagination remain usable with captured request instructions',async()=>{
  const h=await harness();await h.ready();h.document.getElementById('retailCatalogSearch').value='captured filter';
  h.document.getElementById('retailCatalogCategoryFilter').value='Retail';
  h.document.getElementById('retailCatalogFilterForm').dispatchEvent(new h.Event('submit'));
  const first=h.pending();h.run("retailCatalogState.q='unsent later edit';retailCatalogState.offset=99");
  await h.settle(first,101,'FILTER');const details=h.pending();const query=new URL(details.find(c=>c.path.includes('/items?')).path,'https://fixture.invalid');
  assert.equal(query.searchParams.get('q'),'captured filter','query must use the captured filter instruction');assert.equal(query.searchParams.get('offset'),'0');
  await h.settle(details,101,'FILTER');assert.match(h.board.textContent,/FILTER PRODUCT/);
  h.document.getElementById('retailNextPage').click();await h.settle(h.pending(),101,'PAGE');
  const page=h.pending(),next=new URL(page.find(c=>c.path.includes('/items?')).path,'https://fixture.invalid');assert.ok(Number(next.searchParams.get('offset'))>=50);
  await h.settle(page,101,'PAGE');assert.match(h.board.textContent,/PAGE PRODUCT/);
  h.document.getElementById('retailCatalogClearFilters').click();await h.settle(h.pending(),101,'CLEAR');const cleared=h.pending();
  assert.equal(new URL(cleared.find(c=>c.path.includes('/items?')).path,'https://fixture.invalid').searchParams.has('q'),false);await h.settle(cleared,101,'CLEAR');
});
test('business event reloads visible Catalog using only the new business',async()=>{
  const h=await harness();await h.ready('catalog',101,'PRIVATE_A');h.state.business=202;h.profile();h.emit('abl:business-workspace-changed',{role:'merchant',activeBusinessId:202});await tick();
  const first=h.pending();assert.equal(first.length,2,'business switch starts one current Catalog load');await h.settle(first,202,'CURRENT_B');
  const details=h.pending();assert.equal(details.length,4);for(const c of details)assert.equal(new URL(c.path,'https://fixture.invalid').searchParams.get('business_id'),'202');
  await h.settle(details,202,'CURRENT_B');current(h);
});
test('hidden then visible automatically resumes one current Catalog read',async()=>{
  const h=await harness(),old=await held(h,2);h.document.hidden=true;h.document.visibilityState='hidden';h.emit('visibilitychange');
  await h.settle(old.batch,101,'PRIVATE_A');await old.task;h.document.hidden=false;h.document.visibilityState='visible';h.emit('visibilitychange');
  await tick();const resumed=h.pending();assert.equal(resumed.length,2,'visible resumes exactly one current Catalog load');await h.settle(resumed,101,'RECOVERED');const details=h.pending();assert.equal(details.length,4);await h.settle(details,101,'RECOVERED');assert.match(h.board.textContent,/RECOVERED PRODUCT/);assert.equal(h.board.classList.contains('hidden'),false);
});
test('authenticated migration state without a native CSRF marker cannot start private reads',async()=>{
  const h=await harness();h.state.session='';const before=h.calls.length;const task=h.window.BusinessLifeMarketplace.openMerchantCatalog();await tick();
  assert.equal(h.calls.length,before,'an opaque native session marker is required');await task;
});

for(const kind of ['business','account','session'])test('closed '+kind+' handoff clears private Catalog filters before reopening',async()=>{
  const h=await harness();await h.ready();h.document.getElementById('retailCatalogSearch').value='PRIVATE_FILTER_A';h.document.getElementById('retailCatalogCollectionFilter').value='104';
  h.document.getElementById('retailCatalogFilterForm').dispatchEvent(new h.Event('submit'));await h.settle(h.pending());await h.settle(h.pending());
  h.board.querySelector('[data-market-back]').click();
  if(kind==='business')h.state.business=202;if(kind==='account')h.state.account=8;if(kind==='session')h.state.session='synthetic-session-B';
  h.profile();h.emit(kind==='business'?'abl:business-workspace-changed':'abl:profile-state',kind==='business'?{role:'merchant',activeBusinessId:202}:h.window.BusinessLifeProfileState);
  const opened=await h.open();await h.settle(opened.batch,h.state.business,'CURRENT');const detail=h.pending();
  const query=new URL(detail.find(c=>c.path.includes('/items?')).path,'https://fixture.invalid');assert.equal(query.searchParams.has('q'),false,'old private search must not leave the new context');assert.equal(query.searchParams.has('collection_id'),false);
  await h.settle(detail,h.state.business,'CURRENT');await opened.task;assert.equal(h.document.getElementById('retailCatalogSearch').value,'');
});
test('same account session and business retains filters across actual Back navigation epoch',async()=>{
  const h=await harness();await h.ready();h.document.getElementById('retailCatalogSearch').value='KEEP_SAME_CONTEXT';
  h.document.getElementById('retailCatalogFilterForm').dispatchEvent(new h.Event('submit'));await h.settle(h.pending());await h.settle(h.pending());
  const epoch=h.state.navigationEpoch;h.board.querySelector('[data-market-back]').click();assert.ok(h.state.navigationEpoch>epoch);
  const opened=await h.open();await h.settle(opened.batch);const detail=h.pending();
  assert.equal(new URL(detail.find(c=>c.path.includes('/items?')).path,'https://fixture.invalid').searchParams.get('q'),'KEEP_SAME_CONTEXT');await h.settle(detail);await opened.task;
});
test('native Merchant local navigation clears already-rendered private data immediately',async()=>{
  const h=await harness();await h.ready('catalog',101,'PRIVATE_A');h.board.classList.add('hidden');h.emit('abl:merchant-local-view',{view:'inventory'});await tick();
  assert.equal(h.board.textContent,'');assert.equal(h.snapshot().merchantStore,null);assert.equal(h.snapshot().merchantCatalogSchema,null);
});

test('completed Storefront preserves unsaved draft over same-context hidden and visible with no GET',async()=>{
  const h=await harness();await h.ready('storefront');const form=h.document.getElementById('merchantStoreForm'),input=h.document.getElementById('storeName');input.value='PRIVATE_UNSAVED_DRAFT';const count=h.calls.length;
  h.document.hidden=true;h.document.visibilityState='hidden';h.emit('visibilitychange');await tick();h.document.hidden=false;h.document.visibilityState='visible';h.emit('visibilitychange');await tick();
  assert.equal(h.document.getElementById('merchantStoreForm'),form);assert.equal(h.document.getElementById('storeName'),input);assert.equal(input.value,'PRIVATE_UNSAVED_DRAFT');assert.equal(h.calls.length,count);
});
for(const kind of ['account','session','business'])test('completed Storefront clears private draft when '+kind+' changes in background',async()=>{
  const h=await harness();await h.ready('storefront');const input=h.document.getElementById('storeName');input.value='PRIVATE_UNSAVED_DRAFT';h.document.hidden=true;h.document.visibilityState='hidden';h.emit('visibilitychange');
  if(kind==='account')h.state.account=8;if(kind==='session')h.state.session='synthetic-background-session-B';if(kind==='business')h.state.business=202;h.profile();
  h.document.hidden=false;h.document.visibilityState='visible';h.emit('visibilitychange');await tick();
  assert.notEqual(h.document.getElementById('storeName'),input);assert.doesNotMatch(h.board.textContent,/PRIVATE_UNSAVED_DRAFT/);assert.equal(h.snapshot().merchantStore,null);assert.equal(h.snapshot().merchantCatalogSchema,null);
});
