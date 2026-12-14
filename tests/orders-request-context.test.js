import test from 'node:test';
import assert from 'node:assert/strict';
import {browser,flush,ready,submit,fillCounter,counterAck} from './helpers/orders-harness.js';

for(const mode of ['merchant','customer']){
  test(`${mode} loading Back closes Orders and ignores the pending response`,async()=>{
    const b=browser({role:mode});await b.boot();
    const task=mode==='merchant'?b.context.openMerchantOrders():b.context.openCustomerOrders();await flush();
    const batch=b.pending(),back=b.board.querySelector('[data-orders-back]');
    assert.match(b.board.innerHTML,/Loading orders/);
    assert.equal(typeof back.onclick,'function','Loading header Back must be usable before reads finish');
    back.onclick();
    assert.equal(b.board.classList.contains('hidden'),true);
    await b.boardResponse(batch,'LATE AFTER BACK');await task;
    assert.equal(b.board.innerHTML,'');assert.equal(b.globals().ordersMode,null);
    assert.equal(b.globals().productsCache.length,0);assert.equal(b.globals().directSaleInventory.length,0);
  });
  test(`${mode} loading Refresh reuses the pending read instead of adding requests`,async()=>{
    const b=browser({role:mode});await b.boot();
    const task=mode==='merchant'?b.context.openMerchantOrders():b.context.openCustomerOrders();await flush();
    const batch=b.pending(),count=b.calls.length,refresh=b.board.querySelector('[data-orders-refresh]');
    assert.equal(typeof refresh.onclick,'function','Loading header Refresh must have a handler');
    refresh.onclick();refresh.onclick();await flush();assert.equal(b.calls.length,count);
    await b.boardResponse(batch,'SINGLE READ');await task;
    assert.match(b.board.innerHTML,/SINGLE READ/);assert.equal(b.globals().pending,false);
  });
}

for(const staleError of [false,true])test(`late business A ${staleError?'error':'success'} cannot overwrite business B board or either picker`,async()=>{
  const b=browser();await b.boot();const old=await b.open();await b.switchBusiness(2);const current=b.pending().filter(c=>!old.batch.includes(c));
  await b.boardResponse(current,'BUSINESS-B');await b.boardResponse(old.batch,'BUSINESS-A',{status:staleError?403:200,productsStatus:403,inventoryStatus:403});await old.task;
  assert.match(b.board.innerHTML,/BUSINESS-B/);assert.doesNotMatch(b.board.innerHTML,/BUSINESS-A|couldn’t load/);
  const g=b.globals();assert.equal(g.merchantBusinessId,2);assert.equal(g.productsCache[0].name,'BUSINESS-B PRODUCT');assert.equal(g.directSaleInventory[0].item,'BUSINESS-B INVENTORY');assert.equal(g.productsLoadError,'');assert.equal(g.directSaleInventoryError,'');
});

test('independent old picker completions cannot write after newer board has committed',async()=>{
  const b=browser();await b.boot();const old=await b.open();const list=old.batch.find(c=>c.path.includes('/list?'));b.respond(list,[]);await flush();
  assert.equal(b.globals().productsCache.length,0);await b.switchBusiness(2);await b.boardResponse(b.pending().filter(c=>!old.batch.includes(c)),'NEW');
  for(const c of old.batch.filter(c=>c!==list))b.respond(c,[{id:111,name:'OLD CACHE',item:'OLD CACHE'}]);await old.task;
  assert.equal(b.globals().productsCache[0].name,'NEW PRODUCT');assert.equal(b.globals().directSaleInventory[0].item,'NEW INVENTORY');
});

test('late Merchant response cannot replace Customer history or restore Merchant controls',async()=>{
  const b=browser();await b.boot();const old=await b.open();b.state.role='customer';b.profile({navigationEpoch:2});b.emit('abl:profile-state',b.window.BusinessLifeProfileState);
  const customer=b.context.openCustomerOrders();await flush();await b.boardResponse(b.pending().filter(c=>!old.batch.includes(c)),'CUSTOMER');await customer;
  await b.boardResponse(old.batch,'OLD MERCHANT');await old.task;
  assert.match(b.board.innerHTML,/My Orders|CUSTOMER/);assert.doesNotMatch(b.board.innerHTML,/New counter order|OLD MERCHANT/);assert.equal(b.globals().productsCache.length,0);
});

for(const transition of ['account','session','logout','account-home','other-feature','close'])test(`${transition} invalidates pending board and caches, including same-business reopen`,async()=>{
  const b=browser();await b.boot();const old=await b.open();
  if(transition==='account'){b.state.account=7;b.profile();b.emit('abl:profile-state',b.window.BusinessLifeProfileState)}
  if(transition==='session'){b.state.session='in-memory-test-session-B'}
  if(transition==='logout'){b.state.authenticated=false;b.state.session='';b.emit('abl:auth-expired');b.state.authenticated=true;b.state.session='in-memory-test-session-B'}
  if(transition==='account-home'){b.profile({surface:'account',activeRole:null,navigationEpoch:2});b.emit('abl:profile-state',b.window.BusinessLifeProfileState);b.profile({navigationEpoch:3})}
  if(transition==='other-feature')b.emit('abl:feature-workspace',{workspaceId:'catalogWorkspace',activeRole:'merchant'});
  if(transition==='close')b.context.closeOrders();
  const next=await b.open();await b.boardResponse(next.batch.filter(c=>!old.batch.includes(c)),'NEW CONTEXT');await next.task;
  await b.boardResponse(old.batch,'OLD CONTEXT');await old.task;
  assert.match(b.board.innerHTML,/NEW CONTEXT/);assert.doesNotMatch(b.board.innerHTML,/OLD CONTEXT/);assert.equal(b.globals().productsCache[0].name,'NEW CONTEXT PRODUCT');
});

test('same profile/business hydration and own feature events preserve one valid in-flight load',async()=>{
  const b=browser();await b.boot();const {task,batch}=await b.open();
  b.profile();b.emit('abl:profile-state',b.window.BusinessLifeProfileState);await b.switchBusiness(1);
  b.emit('abl:business-workspace-changed',{role:'supplier',activeBusinessId:2});b.emit('abl:feature-workspace',{workspaceId:'ordersWorkspace'});
  const deduplicated=b.context.renderMerchantOrders(false);await flush();assert.equal(b.calls.length,3);
  await b.boardResponse(batch,'HYDRATED');await Promise.all([task,deduplicated]);assert.match(b.board.innerHTML,/HYDRATED/);
});

test('unknown workspace resolves matching initial accounting hydration without another API loop',async()=>{
  const b=browser({known:false});await b.boot();const {task}=await b.open();assert.equal(b.calls.length,1);
  b.state.known=true;b.respond(b.calls[0],{active_business_id:1});await flush();assert.equal(b.calls.length,4);
  await b.boardResponse(b.calls.slice(1),'MATCHED');await task;assert.equal(b.globals().merchantBusinessId,1);assert.equal(b.calls.length,4);
});

for(const event of ['none','profile','business'])test(`unknown A workspace cannot bind later known B (${event} hydration event)`,async()=>{
  const b=browser({known:false});await b.boot();const {task}=await b.open();const workspace=b.calls[0];b.state.known=true;b.state.business=2;
  if(event==='profile'){b.profile();b.emit('abl:profile-state',b.window.BusinessLifeProfileState)}
  if(event==='business')b.emit('abl:business-workspace-changed',{role:'merchant',activeBusinessId:2});
  b.respond(workspace,{active_business_id:1});await flush();
  const reads=b.calls.filter(c=>c!==workspace);assert.equal(reads.length,3);assert.ok(reads.every(c=>c.path.endsWith('business_id=2')));
  await b.boardResponse(reads,'RIGHT BUSINESS');await task;assert.equal(b.globals().merchantBusinessId,2);assert.equal(b.calls.length,4);
});

test('old reload finalization cannot release a newer pending request or create extra requests',async()=>{
  const b=browser();await b.boot();const old=await b.open();const newer=b.context.renderMerchantOrders(true,true);await flush();const batch=b.calls.slice(3);
  await b.boardResponse(old.batch,'OLD');await old.task;assert.equal(b.globals().pending,true);
  const duplicate=b.context.renderMerchantOrders(false);await flush();assert.equal(b.calls.length,6);
  await b.boardResponse(batch,'LATEST');await Promise.all([newer,duplicate]);assert.equal(b.globals().pending,false);assert.match(b.board.innerHTML,/LATEST/);
});

test('current API error remains retryable and picker errors do not masquerade as empty catalog',async()=>{
  const b=browser();await b.boot();const old=await b.open();await b.boardResponse(old.batch,'DENIED',{status:403});await old.task;assert.match(b.board.innerHTML,/Try again/);
  const retry=b.board.querySelector('[data-orders-retry]');retry.listeners.click[0]();await flush();const batch=b.calls.slice(3);await b.boardResponse(batch,'RECOVERED',{productsStatus:403,inventoryStatus:403});
  assert.match(b.board.innerHTML,/Counter catalog could not be loaded/);assert.equal(b.globals().productsCache.length,0);assert.ok(b.globals().productsLoadError);assert.ok(b.globals().directSaleInventoryError);assert.equal(b.state.authenticated,true);
});

test('hidden document response stays inert and visibility resumes one current load',async()=>{
  const b=browser();await b.boot();const old=await b.open();b.document.hidden=true;b.emit('visibilitychange');await b.boardResponse(old.batch,'HIDDEN');await old.task;assert.doesNotMatch(b.board.innerHTML,/HIDDEN/);
  b.document.hidden=false;b.emit('visibilitychange');await flush();assert.equal(b.calls.length,6);await b.boardResponse(b.calls.slice(3),'VISIBLE');assert.match(b.board.innerHTML,/VISIBLE/);
});


test('current counter creation preserves canonical item/business and refreshes past a pre-mutation read',async()=>{
  const b=browser();await ready(b);const form=fillCounter(b);const background=b.context.renderMerchantOrders(false);await flush();const stale=b.calls.slice(3);
  const mutation=form.onsubmit(submit);await flush();const post=b.calls.at(-1),body=JSON.parse(post.options.body);
  assert.equal(post.path,'/api/orders/merchant/create-intent');assert.equal(body.business_id,1);assert.deepEqual(body.items,[{product_id:3,source_kind:'marketplace_product',quantity:1,variant_id:null,modifier_option_ids:[]}]);
  await b.boardResponse(stale,'PRE-MUTATION');await background;assert.doesNotMatch(b.board.innerHTML,/PRE-MUTATION/);
  b.respond(post,counterAck(post),201);await flush();const latest=b.calls.slice(7);assert.equal(latest.length,3);await b.boardResponse(latest,'CREATED');await mutation;
  assert.match(b.board.innerHTML,/CREATED/);assert.equal(b.toast.textContent,'Order created.');
});

for(const failure of [false,true])test(`old counter mutation ${failure?'error':'success'} cannot change new-business form, toast or request count`,async()=>{
  const b=browser();await ready(b);const form=fillCounter(b),mutation=form.onsubmit(submit);await flush();const post=b.calls.at(-1);
  await b.switchBusiness(2);await b.boardResponse(b.calls.slice(4),'BUSINESS TWO');const newForm=fillCounter(b),before=b.calls.length;
  b.document.getElementById('counterMessage').textContent='New form retained';b.respond(post,{error:'old mutation failure'},failure?409:200);await mutation;
  assert.equal(b.document.getElementById('counterOrderForm'),newForm);assert.equal(b.document.getElementById('counterMessage').textContent,'New form retained');assert.equal(b.calls.length,before);assert.equal(b.toast.textContent,'');assert.equal(JSON.parse(post.options.body).business_id,1);
});

test('current direct-sale product submit remains private and refreshes the current business',async()=>{
  const b=browser();await ready(b);b.document.getElementById('ordersDirectName').value='Private carrot';b.document.getElementById('ordersDirectPrice').value='3';
  const mutation=b.document.getElementById('ordersDirectProductForm').onsubmit(submit);await flush();const post=b.calls.at(-1),payload=JSON.parse(post.options.body);
  assert.equal(post.path,'/api/merchant/storefront/products');assert.equal(payload.business_id,1);assert.equal(payload.inventory_id,8);assert.equal(payload.published,false);
  b.respond(post,{id:20});await flush();await b.boardResponse(b.calls.slice(4),'PRODUCT ADDED');await mutation;assert.match(b.board.innerHTML,/PRODUCT ADDED/);
});

test('current status and cancel mutations retain API semantics and refresh the board',async()=>{
  const b=browser();await ready(b);let mutation=b.context.merchantAction('start',9,false);await flush();let post=b.calls.at(-1);assert.equal(post.path,'/api/orders/merchant/9/start');b.respond(post,{});await flush();await b.boardResponse(b.calls.slice(4),'PREPARING');await mutation;
  b.context.openCancelModal(9);b.document.getElementById('orderCancelReason').value='controlled test';mutation=b.document.getElementById('orderCancelForm').onsubmit(submit);await flush();post=b.calls.at(-1);
  assert.equal(post.path,'/api/orders/merchant/9/cancel');assert.deepEqual(JSON.parse(post.options.body),{reason:'controlled test'});b.respond(post,{});await flush();await b.boardResponse(b.calls.slice(8),'CANCELLED');await mutation;
  assert.equal(b.backdrop.classList.contains('hidden'),true);assert.match(b.toast.textContent,/cancelled/);assert.match(b.board.innerHTML,/CANCELLED/);
});

test('old status response after Customer switch cannot refresh or toast into Customer context',async()=>{
  const b=browser();await ready(b);const mutation=b.context.merchantAction('start',9,false);await flush();const post=b.calls.at(-1);
  b.state.role='customer';b.profile({navigationEpoch:2});b.emit('abl:profile-state',b.window.BusinessLifeProfileState);const opened=b.context.openCustomerOrders();await flush();await b.boardResponse([b.calls.at(-1)],'CUSTOMER');await opened;
  const before=b.calls.length;b.respond(post,{});await mutation;assert.equal(b.calls.length,before);assert.equal(b.toast.textContent,'');assert.match(b.board.innerHTML,/My Orders/);
});

test('payment detail callbacks target only their own open modal and handle current errors',async()=>{
  const b=browser();await ready(b);b.context.openPaymentModal(9);const old=b.calls.at(-1);b.context.closeOrderModal();b.context.openPaymentModal(10);const current=b.calls.at(-1);
  b.document.getElementById('orderPayAmount').value='42';b.respond(old,{outstanding_amount:99,payment_method:'cash'});await flush();assert.equal(b.document.getElementById('orderPayAmount').value,'42');
  b.respond(current,{error:'Payment details unavailable'},403);await flush();assert.equal(b.document.getElementById('orderModalMessage').textContent,'Payment details unavailable');
});

for(const failure of [false,true])test(`old modal POST ${failure?'error':'success'} cannot close or overwrite replacement modal`,async()=>{
  const b=browser();await ready(b);b.context.openCancelModal(9);b.document.getElementById('orderCancelReason').value='old test';const mutation=b.document.getElementById('orderCancelForm').onsubmit(submit);await flush();const old=b.calls.at(-1);
  b.context.closeOrderModal();b.context.openCancelModal(10);const replacement=b.document.getElementById('orderCancelForm');b.document.getElementById('orderModalMessage').textContent='replacement retained';const before=b.calls.length;
  b.respond(old,{error:'old failure'},failure?409:200);await mutation;
  assert.equal(b.document.getElementById('orderCancelForm'),replacement);assert.equal(b.document.getElementById('orderModalMessage').textContent,'replacement retained');assert.equal(b.backdrop.classList.contains('hidden'),false);assert.equal(b.calls.length,before);assert.equal(b.toast.textContent,'');
});

test('repeated same-context open calls reuse one pending API set',async()=>{
  const b=browser();await b.boot();const first=await b.open(),second=b.context.openMerchantOrders();await flush();assert.equal(b.calls.length,3);
  await b.boardResponse(first.batch,'ONE READ');await Promise.all([first.task,second]);assert.match(b.board.innerHTML,/ONE READ/);
});

test('visible refresh after session replacement clears old board without using prior authority',async()=>{
  const b=browser();await ready(b);b.state.session='in-memory-test-session-B';await b.context.renderMerchantOrders(false);
  assert.equal(b.calls.length,3);assert.equal(b.board.classList.contains('hidden'),true);assert.equal(b.board.innerHTML,'');assert.equal(b.globals().productsCache.length,0);
});

test('Refresh during current counter POST waits for its single fresh read instead of replacing the form',async()=>{
  const b=browser();await ready(b);const form=fillCounter(b),mutation=form.onsubmit(submit);await flush();const post=b.calls.at(-1);
  await b.context.renderMerchantOrders(true,true);assert.equal(b.calls.length,4);assert.equal(b.document.getElementById('counterOrderForm'),form);
  b.respond(post,counterAck(post),201);await flush();assert.equal(b.calls.length,7);await b.boardResponse(b.calls.slice(4),'AFTER COMMIT');await mutation;assert.match(b.board.innerHTML,/AFTER COMMIT/);
});

test('inactive Orders visibility/feature/auth cleanup preserves another modal scroll lock',async()=>{
  const b=browser();await b.boot();b.document.body.style.overflow='hidden';b.document.hidden=true;b.emit('visibilitychange');b.emit('abl:feature-workspace',{workspaceId:'catalogWorkspace'});b.emit('abl:auth-expired');
  assert.equal(b.document.body.style.overflow,'hidden');assert.equal(b.calls.length,0);
});

test('Orders modal restores its prior scroll state and leaves a later feature modal lock alone',async()=>{
  const b=browser();await ready(b);b.document.body.style.overflow='clip';b.context.openCancelModal(9);assert.equal(b.document.body.style.overflow,'hidden');b.context.closeOrderModal();assert.equal(b.document.body.style.overflow,'clip');
  b.context.openCancelModal(9);b.backdrop.classList.add('hidden');b.document.body.style.overflow='hidden';b.emit('abl:feature-workspace',{workspaceId:'catalogWorkspace'});assert.equal(b.document.body.style.overflow,'hidden');
});

for(const failure of [false,true])test(`old direct-product POST ${failure?'error':'success'} does not affect a replacement form`,async()=>{
  const b=browser();await ready(b);const old=b.document.getElementById('ordersDirectProductForm');b.document.getElementById('ordersDirectName').value='A product';b.document.getElementById('ordersDirectPrice').value='3';const mutation=old.onsubmit(submit);await flush();const post=b.calls.at(-1);
  await b.switchBusiness(2);await b.boardResponse(b.calls.slice(4),'BUSINESS TWO');const replacement=b.document.getElementById('ordersDirectProductForm');b.document.getElementById('ordersDirectProductMessage').textContent='B form';const count=b.calls.length;
  b.respond(post,{error:'A product failed'},failure?409:200);await mutation;assert.equal(b.document.getElementById('ordersDirectProductForm'),replacement);assert.equal(b.document.getElementById('ordersDirectProductMessage').textContent,'B form');assert.equal(b.toast.textContent,'');assert.equal(b.calls.length,count);
});

test('accounting cache from a different account cannot select a business outside current snapshot',async()=>{
  const b=browser();b.profile({snapshot:{account:{id:6},businesses:[{id:2}]}});await b.boot();const opened=await b.open();assert.equal(b.calls[0].path,'/api/accounting/workspaces');
  b.respond(b.calls[0],{active_business_id:2});await flush();assert.ok(b.calls.slice(1).every(c=>c.path.endsWith('business_id=2')));await b.boardResponse(b.calls.slice(1),'OWN BUSINESS');await opened.task;assert.equal(b.globals().merchantBusinessId,2);
});

test('current failed counter submit shows error and permits an explicit retry without session changes',async()=>{
  const b=browser();await ready(b);const form=fillCounter(b);let mutation=form.onsubmit(submit);await flush();b.respond(b.calls.at(-1),{error:'Not enough stock'},409);await mutation;
  assert.match(b.document.getElementById('counterMessage').textContent,/Not enough stock.*result is unconfirmed/);assert.equal(b.state.authenticated,true);mutation=form.onsubmit(submit);await flush();b.respond(b.calls.at(-1),counterAck(b.calls.at(-1)),201);await flush();await b.boardResponse(b.calls.slice(5),'RETRIED');await mutation;assert.match(b.board.innerHTML,/RETRIED/);
});

test('duplicate submit and different-form writes cannot release or overtake a pending mutation',async()=>{
  const b=browser();await ready(b);const counter=fillCounter(b),mutation=counter.onsubmit(submit);await flush();const post=b.calls.at(-1);
  await counter.onsubmit(submit);b.document.getElementById('ordersDirectName').value='Private product';b.document.getElementById('ordersDirectPrice').value='2';await b.document.getElementById('ordersDirectProductForm').onsubmit(submit);
  await b.context.renderMerchantOrders(true,true);await b.context.openMerchantOrders();assert.equal(b.calls.length,4);assert.equal(b.document.getElementById('counterOrderForm'),counter);
  b.respond(post,counterAck(post),201);await flush();await b.boardResponse(b.calls.slice(4),'AFTER COUNTER');await mutation;assert.equal(b.calls.length,7);assert.match(b.board.innerHTML,/AFTER COUNTER/);
  const productMutation=b.document.getElementById('ordersDirectProductForm').onsubmit(submit);await flush();assert.equal(b.calls.at(-1).path,'/api/merchant/storefront/products');b.respond(b.calls.at(-1),{id:20});await flush();await b.boardResponse(b.calls.slice(8),'AFTER PRODUCT');await productMutation;
});

test('opening a modal during a status POST cannot release its lock or permit a pre-write refresh',async()=>{
  const b=browser();await ready(b);const mutation=b.context.merchantAction('start',9,false);await flush();const post=b.calls.at(-1);
  await b.context.merchantAction('cancel',10,false);await b.context.merchantAction('payment',10,false);await b.context.renderMerchantOrders(true,true);assert.equal(b.calls.length,4);assert.equal(b.backdrop.classList.contains('hidden'),true);
  b.respond(post,{});await flush();await b.boardResponse(b.calls.slice(4),'AFTER START');await mutation;assert.match(b.board.innerHTML,/AFTER START/);
});

test('Orders refresh updates the board and preserves an unsent counter order on return',async()=>{
  const b=browser();await ready(b);
  const form=fillCounter(b);
  for(const listener of form.listeners.input)listener();
  const catalog=b.globals().productsCache;
  const refresh=b.board.querySelector('[data-orders-refresh]').onclick();
  await flush();
  await b.boardResponse(b.pending(),'UPDATED',{products:catalog});
  await refresh;
  assert.equal(b.document.getElementById('counterOrderForm'),form);
  assert.match(b.board.querySelector('.ordersBoard').innerHTML,/UPDATED/);
  assert.equal(form.querySelector('#counterNote').value,'Test note');
  b.document.hidden=true;b.emit('visibilitychange');
  b.document.hidden=false;b.emit('visibilitychange');await flush();
  await b.boardResponse(b.pending(),'RETURNED',{products:catalog});
  assert.equal(b.document.getElementById('counterOrderForm'),form);
  assert.match(b.board.querySelector('.ordersBoard').innerHTML,/RETURNED/);
  assert.equal(form.querySelector('[data-counter-product]').value,'1');
  assert.equal(form.querySelector('[data-counter-submit]').disabled,false);
  assert.equal(b.calls.some(c=>c.options.method==='POST'),false);
});

for(const completesHidden of [false,true])for(const fails of [false,true])test(
  `Orders keeps a separate unsent draft when a status update ${fails?'fails':'succeeds'} ${completesHidden?'in the background':'after returning'}`,async()=>{
    const b=browser();await ready(b);
    const form=fillCounter(b),quantity=form.querySelector('[data-counter-product]'),catalog=b.globals().productsCache;
    quantity.value='3';
    for(const listener of form.listeners.input)listener();
    const update=b.context.merchantAction('start',9,false);await flush();
    const post=b.calls.at(-1);
    assert.equal(post.path,'/api/orders/merchant/9/start');
    b.document.hidden=true;b.emit('visibilitychange');
    const complete=()=>{post.done=true;b.respond(post,fails?{error:'Could not update order'}:{},fails?409:200)};
    if(completesHidden){complete();await update;assert.equal(b.calls.length,4,'no refresh while hidden')}
    b.document.hidden=false;b.emit('visibilitychange');await flush();
    if(!completesHidden){
      const duplicate=b.context.merchantAction('start',9,false);
      assert.equal(b.calls.length,4,'returning must not unlock writes or read a pre-update board');
      await duplicate;
      complete();await flush();
    }
    const reads=b.pending();
    assert.equal(reads.length,3,'refresh the board once using the current business');
    await b.boardResponse(reads,'RETURNED WITH DRAFT',{products:catalog});await update;
    assert.equal(b.document.getElementById('counterOrderForm'),form);
    assert.equal(form.querySelector('[data-counter-product]').value,'3');
    assert.equal(form.querySelector('#counterNote').value,'Test note');
    assert.equal(form.querySelector('[data-counter-submit]').disabled,false);
    assert.match(b.board.querySelector('.ordersBoard').innerHTML,/RETURNED WITH DRAFT/);
    assert.deepEqual(b.calls.filter(c=>c.options.method==='POST'),[post]);
  });

for(const action of ['payment','cancel'])for(const completesHidden of [false,true])for(const fails of [false,true])test(
  `Orders keeps a separate draft when a ${action} ${fails?'fails':'succeeds'} ${completesHidden?'in the background':'after returning'}`,async()=>{
    const b=browser();await ready(b);
    const draft=fillCounter(b),catalog=b.globals().productsCache;
    draft.querySelector('[data-counter-product]').value='3';
    for(const listener of draft.listeners.input)listener();
    await b.context.merchantAction(action,9,false);
    if(action==='payment'){
      const detail=b.calls.at(-1);detail.done=true;
      b.respond(detail,{outstanding_amount:1,payment_method:'cash'});await flush();
    }else b.document.getElementById('orderCancelReason').value='Synthetic cancellation';
    const modal=b.document.getElementById(action==='payment'?'orderPaymentForm':'orderCancelForm');
    const update=modal.onsubmit(submit);await flush();
    const post=b.calls.at(-1),before=b.calls.length;
    assert.equal(post.path,`/api/orders/merchant/9/${action}`);
    b.document.hidden=true;b.emit('visibilitychange');
    assert.equal(b.backdrop.classList.contains('hidden'),true);
    const complete=()=>{post.done=true;b.respond(post,fails?{error:'Could not update order'}:{},fails?409:200)};
    if(completesHidden){complete();await update;assert.equal(b.calls.length,before)}
    b.document.hidden=false;b.emit('visibilitychange');await flush();
    if(!completesHidden){
      const duplicate=b.context.merchantAction('start',9,false);
      assert.equal(b.calls.length,before,'returning must not unlock writes or read a pre-update board');
      await duplicate;
      complete();await flush();
    }
    const reads=b.pending();
    assert.equal(reads.length,3,'refresh the board after the modal write settles');
    await b.boardResponse(reads,'RETURNED WITH DRAFT',{products:catalog});await update;
    assert.equal(b.document.getElementById('counterOrderForm'),draft);
    assert.equal(draft.querySelector('[data-counter-product]').value,'3');
    assert.equal(draft.querySelector('#counterNote').value,'Test note');
    assert.match(b.board.querySelector('.ordersBoard').innerHTML,/RETURNED WITH DRAFT/);
    assert.deepEqual(b.calls.filter(c=>c.options.method==='POST'),[post]);
  });

for(const transition of ['business','session'])test(
  `Orders discards the draft and ignores the old status update when the ${transition} changes in the background`,async()=>{
    const b=browser();await ready(b);
    const form=fillCounter(b);
    for(const listener of form.listeners.input)listener();
    const update=b.context.merchantAction('start',9,false);await flush();
    const post=b.calls.at(-1);
    b.document.hidden=true;b.emit('visibilitychange');
    if(transition==='business')await b.switchBusiness(2);
    else {b.state.session='in-memory-test-session-B';b.emit('abl:profile-state',b.window.BusinessLifeProfileState)}
    post.done=true;b.respond(post,{});await update;
    assert.equal(b.calls.length,4,'the old result must not start another read');
    assert.equal(b.toast.textContent,'');
    b.document.hidden=false;b.emit('visibilitychange');
    const reopened=await b.open();
    await b.boardResponse(reopened.batch,'NEW CONTEXT');await reopened.task;
    const next=b.document.getElementById('counterOrderForm');
    assert.ok(next);assert.notEqual(next,form);
    assert.notEqual(next.querySelector('#counterNote').value,'Test note');
  });

test('a failed refresh keeps the draft, a changed catalog prevents submitting stale selections',async()=>{
  const b=browser();await ready(b);
  const form=fillCounter(b);
  for(const listener of form.listeners.change)listener();
  const refresh=async(label,opts)=>{
    const task=b.board.querySelector('[data-orders-refresh]').onclick();
    await flush();await b.boardResponse(b.pending(),label,opts);await task;
  };
  await refresh('OFFLINE',{status:503});
  assert.match(form.querySelector('[data-counter-refresh-status]').textContent,/couldn’t refresh/);
  assert.equal(b.document.getElementById('counterOrderForm'),form);
  const catalog=Array.from(b.globals().productsCache);
  await refresh('BOARD UPDATED',{productsStatus:503});
  assert.match(b.board.querySelector('.ordersBoard').innerHTML,/BOARD UPDATED/);
  assert.equal(form.querySelector('[data-counter-reload]').hidden,true);
  assert.equal(form.querySelector('[data-counter-submit]').disabled,true);
  await form.onsubmit(submit);
  assert.equal(b.calls.some(c=>c.options.method==='POST'),false);
  await refresh('RECOVERED',{products:catalog});
  assert.equal(b.document.getElementById('counterOrderForm'),form);
  assert.equal(form.querySelector('#counterNote').value,'Test note');
  assert.equal(form.querySelector('[data-counter-product]').value,'1');
  assert.equal(form.querySelector('[data-counter-submit]').disabled,false);
  assert.equal(form.querySelector('[data-counter-reload]').hidden,true);
  await refresh('CHANGED',{});
  assert.equal(form.querySelector('[data-counter-submit]').disabled,true);
  assert.equal(form.querySelector('[data-counter-reload]').hidden,false);
  await form.onsubmit(submit);
  assert.equal(b.calls.some(c=>c.options.method==='POST'),false);
  b.document.hidden=true;b.emit('visibilitychange');await b.switchBusiness(2);
  assert.equal(b.document.getElementById('counterOrderForm'),null);
  b.document.hidden=false;b.emit('visibilitychange');await flush();
  await b.boardResponse(b.pending(),'BUSINESS TWO');
  assert.equal(b.document.getElementById('counterCustomer').value,'');
  assert.match(b.board.innerHTML,/BUSINESS TWO/);
});

test('private agent setup alone stays in its original form and disappears on a session change',async()=>{
  const b=browser();await ready(b);
  const panel=b.board.querySelector('[data-live-counter]');
  const provider=panel.querySelector('[data-provider]'),agent=panel.querySelector('[name="agent"]');
  provider.value='elevenlabs';agent.value='synthetic-agent-id';
  for(const listener of panel.listeners.change)listener();
  const catalog=b.globals().productsCache;
  b.document.hidden=true;b.emit('visibilitychange');
  b.document.hidden=false;b.emit('visibilitychange');await flush();
  await b.boardResponse(b.pending(),'RETURNED',{products:catalog});
  assert.equal(b.board.querySelector('[data-live-counter]'),panel);
  assert.equal(provider.value,'elevenlabs');assert.equal(agent.value,'synthetic-agent-id');
  b.state.session='replacement-fixture-session';b.emit('abl:profile-state');
  assert.equal(b.board.querySelector('[data-live-counter]'),null);
  assert.equal(b.calls.some(c=>c.options.method==='POST'),false);
});

test('opening visible Merchant Orders again refreshes the board and keeps the original draft until Back',async()=>{
  const b=browser();await ready(b);
  const catalog=Array.from(b.globals().productsCache),form=fillCounter(b);
  for(const listener of form.listeners.input)listener();
  const reopened=await b.open();
  await b.boardResponse(reopened.batch,'SAME WORKSPACE',{products:catalog});await reopened.task;
  assert.ok(b.document.getElementById('counterOrderForm')===form,'same workspace must retain the form');
  assert.equal(form.querySelector('#counterNote').value,'Test note');
  assert.match(b.board.querySelector('.ordersBoard').innerHTML,/SAME WORKSPACE/);
  b.board.querySelector('[data-orders-back]').onclick();
  const fresh=await b.open();await b.boardResponse(fresh.batch,'AFTER BACK',{products:catalog});await fresh.task;
  assert.ok(b.document.getElementById('counterOrderForm')!==form);
  assert.equal(b.document.getElementById('counterNote').value,'');
  assert.equal(b.calls.some(c=>c.options.method==='POST'),false);
});

for(const productsStatus of [200,503])test('failed Orders list still applies catalog result '+productsStatus,async()=>{
  const b=browser();await ready(b);
  const catalog=Array.from(b.globals().productsCache),form=fillCounter(b);
  for(const listener of form.listeners.input)listener();
  const refresh=b.board.querySelector('[data-orders-refresh]').onclick();await flush();
  const batch=b.pending(),list=batch.find(call=>call.path.includes('/merchant/list?'));
  await b.boardResponse([list],'BOARD FAILURE',{status:503});
  await b.boardResponse(batch.filter(call=>call!==list),'UPDATED',{productsStatus});await refresh;
  assert.ok(b.document.getElementById('counterOrderForm')===form);
  assert.equal(form.querySelector('[data-counter-submit]').disabled,true);
  assert.equal(form.querySelector('[data-counter-reload]').hidden,productsStatus===503);
  const message=form.querySelector('[data-counter-refresh-status]').textContent;
  assert.match(message,/couldn’t refresh Orders/);
  assert.match(message,productsStatus===503?/Catalog could not be checked/:/catalog changed/);
  const retry=b.board.querySelector('[data-orders-refresh]').onclick();await flush();
  await b.boardResponse(b.pending(),'RECOVERED',{products:catalog});await retry;
  assert.equal(form.querySelector('[data-counter-submit]').disabled,false);
  assert.equal(form.querySelector('#counterNote').value,'Test note');
  assert.equal(b.calls.some(c=>c.options.method==='POST'),false);
});
