import {orderReceivableAmount,ordersReceivableTotal} from './orders-receivable-view.js';
const ORDER_PROGRESS=['accepted','preparing','ready','completed'];
let orderMe=null,orderWorkspace=null,productsCache=[],productsLoadError='',directSaleInventory=[],directSaleInventoryError='',merchantBusinessId=null,ordersMode=null;
let agentWorkspace=false;
const workspaceId=()=>agentWorkspace?'merchantAgentsWorkspace':'ordersWorkspace';
// Request authority is kept in memory. In particular, the opaque session marker
// must never be copied into browser storage, markup, URLs or diagnostic output.
let ordersViewEpoch=0,ordersRenderEpoch=0,ordersRequest=null,ordersOwner=null,orderModalEpoch=0,orderModalPreviousOverflow=null,ordersMutation=null;

// One retained instruction belongs to this authenticated page, not to a view.
// Private fields and the opaque session marker never enter browser storage.
let counterIntent=null,counterIntentView=null,counterHistoryReviewRequired=false;
const COUNTER_INTENT_PROTOCOL='owner-counter-intent-v1';
function sameCounterOwner(a,b){return Boolean(a&&b&&a.accountId===b.accountId&&a.session&&a.session===b.session)}
function forgetCounterIntent(){
  if(counterIntent){counterHistoryReviewRequired=true;counterIntent.instruction=null;counterIntent=null}
  counterIntentView=null;
}
function reconcileCounterOwner(){
  if(counterIntent&&(!orderToken()||!sameCounterOwner(counterIntent.instruction.owner,orderIdentity())))forgetCounterIntent();
}
function counterIntentFor(operation){
  reconcileCounterOwner();
  return counterIntent&&sameCounterOwner(counterIntent.instruction.owner,operation.owner)
    &&counterIntent.instruction.businessId===operation.businessId?counterIntent:null;
}
function counterViewCurrent(intent){
  const view=counterIntentView;
  return Boolean(view&&view.intent===intent&&orderOperationCurrent(view.operation));
}
function counterResultId(value){
  if(typeof value!=='number'&&(typeof value!=='string'||!(/^[1-9][0-9]*$/).test(value)))return null;
  const id=Number(value);return Number.isSafeInteger(id)&&id>0?id:null;
}
function counterAckMatches(data,intent,status){
  const proof=data?.counter_intent,instruction=intent.instruction;
  if(!proof||proof.protocol!==COUNTER_INTENT_PROTOCOL||proof.key!==instruction.key
    ||proof.business_id!==instruction.businessId||proof.actor_account_id!==instruction.owner.accountId
    ||proof.status!==status||typeof proof.replayed!=='boolean'||typeof proof.request_hash!=='string'||!/^[a-f0-9]{64}$/.test(proof.request_hash))return false;
  if(status==='rejected')return data.code==='COUNTER_INTENT_REJECTED'&&proof.order_id===null
    &&proof.rejection_code==='COUNTER_ORDER_NOT_CREATED';
  return Number.isSafeInteger(proof.order_id)&&proof.order_id>0&&counterResultId(data.id)===proof.order_id
    &&counterResultId(data.business_id)===instruction.businessId;
}
async function requestCounterIntent(intent){
  const response=await fetch('/api/orders/merchant/create-intent',{method:'POST',
    headers:{'Content-Type':'application/json','Idempotency-Key':intent.instruction.key},body:intent.instruction.body});
  let data;try{data=await response.json()}catch{throw new Error('The order acknowledgement could not be read.')}
  if(!response.ok){const error=new Error(data?.error||'Order request could not be confirmed ('+response.status+').');
    error.status=response.status;error.data=data;throw error}
  return{status:response.status,data};
}
function restoreCounterInstruction(form,intent){
  const instruction=intent.instruction,fields=instruction.fields;
  form.querySelector('#counterCustomer').value=fields.customer;
  form.querySelector('#counterPayment').value=fields.payment;
  form.querySelector('#counterNote').value=fields.note;
  form.querySelector('.counterProducts').innerHTML=instruction.products.map((product,index)=>counterProductRow(product,{additional:instruction.additional[index]})).join('');
  const quantities=form.querySelectorAll('[data-counter-product]');
  instruction.items.forEach((item,index)=>{
    const quantity=quantities[index];if(!quantity)return;
    quantity.value=String(item.quantity);
    const row=quantity.closest('.counterProduct'),variant=row.querySelector('[data-counter-variant]');
    if(variant)variant.value=item.variant_id==null?'':String(item.variant_id);
    row.querySelectorAll('[data-counter-modifier]').forEach(option=>{
      option.checked=item.modifier_option_ids.includes(Number(option.dataset.counterModifier));
    });
  });
}
function syncCounterIntentControls(form,operation,intent=counterIntentFor(operation),{restore=false,message=''}={}){
  if(!orderOperationCurrent(operation))return;
  const submit=form.querySelector('[data-counter-submit]'),review=form.querySelector('[data-counter-reviewed]'),notice=form.querySelector('#counterMessage');
  const other=Boolean(counterIntent&&!intent),blocked=counterHistoryReviewRequired||other;
  if(restore&&intent)restoreCounterInstruction(form,intent);
  form.querySelectorAll('input,select,textarea,button').forEach(control=>{
    if(control!==submit&&control!==review){
      if(control.counterOriginalDisabled===undefined)control.counterOriginalDisabled=control.disabled;
      control.disabled=Boolean(intent||blocked)||control.counterOriginalDisabled;
    }
  });
  if(submit){submit.disabled=blocked||Boolean(intent?.pending)||Boolean(form.counterOrderAcknowledged);
    submit.textContent=intent?(intent.pending?'Submitting original order…':'Retry original order'):'Create order'}
  if(review){review.hidden=!counterHistoryReviewRequired;review.disabled=Boolean(counterIntent)}
  form.setAttribute('aria-busy',intent?.pending?'true':'false');
  if(notice)notice.textContent=message||(counterHistoryReviewRequired
    ?'A previous counter order may have been created. Check existing Orders before entering it again. The previous private instruction was cleared when the session changed.'
    :other?'An earlier counter order is unresolved in another business. Return to that business to check or retry the original order.'
    :intent?.pending?'Submitting the original order. Keep this page open and do not enter the order again.'
    :intent?'The order result is unconfirmed. Retry the original order to check or complete it. After reloading or opening another tab, check existing Orders before entering it again.':'');
}
function createCounterIntent(form,operation,catalog,items){
  if(typeof window.crypto?.randomUUID!=='function')throw new Error('This browser cannot safely submit an order. Update your browser and try again.');
  const key=form.liveOrderQuote?.key||window.crypto.randomUUID();
  if(!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(key))throw new Error('An order reference could not be created. Try again.');
  const fields={customer:form.querySelector('#counterCustomer').value,payment:form.querySelector('#counterPayment').value,note:form.querySelector('#counterNote').value};
  const displayedItems=counterOrderItems(form,{includeEmpty:true});
  const additional=[...form.querySelectorAll('[data-counter-product]')].map(input=>Boolean(input.closest('.counterProduct').querySelector('[data-counter-remove-line]')));
  const products=displayedItems.map(item=>catalog.find(product=>Number(product.id)===item.product_id&&(product.source_kind||'product')===item.source_kind));
  if(products.some(product=>!product))throw new Error('Choose products from the current counter catalog.');
  const body=JSON.stringify({business_id:operation.businessId,customer_name:fields.customer||'Walk-in customer',items,
    fulfilment_method:'pickup',payment_method:fields.payment,counter_presence:true,note:fields.note,
    ...(form.liveOrderQuote?{live_order_quote:JSON.stringify(form.liveOrderQuote)}:{})});
  return{instruction:Object.freeze({key,body,businessId:operation.businessId,
    owner:Object.freeze({accountId:operation.owner.accountId,session:operation.owner.session}),
    fields:Object.freeze(fields),additional:Object.freeze(additional),items:JSON.parse(JSON.stringify(displayedItems)),products:JSON.parse(JSON.stringify(products))}),pending:false};
}

function orderIdentity(){
  const state=window.BusinessLifeProfileState,accountId=Number(state?.accountId??state?.snapshot?.account?.id);
  return {accountId,session:window.ABLSession?.csrfToken?.(),surface:state?.surface,role:state?.activeRole,navigationEpoch:state?.navigationEpoch};
}
function sameOrderIdentity(a,b){return Boolean(a&&b&&a.accountId===b.accountId&&a.session===b.session&&a.surface===b.surface&&a.role===b.role&&a.navigationEpoch===b.navigationEpoch)}
function validOrderIdentity(identity,mode){return Boolean(orderToken()&&identity.accountId>0&&identity.surface==='profile'&&identity.role===mode)}
function clearOrderPickers(){productsCache=[];productsLoadError='';directSaleInventory=[];directSaleInventoryError=''}
function invalidateOrders({leave=false}={}){
  reconcileCounterOwner();counterIntentView=null;
  ordersViewEpoch++;ordersRequest=null;ordersMutation=null;clearOrderPickers();closeOrderModal();
  if(leave){agentWorkspace=false;ordersMode=null;ordersOwner=null;merchantBusinessId=null;if(orderWorkspace){orderWorkspace.classList.add('hidden');orderWorkspace.innerHTML=''}}
}
function selectedMerchantBusiness(){
  const cached=window.BusinessLifeAccounting?.getState?.(),id=Number(cached?.role==='merchant'?cached.activeBusinessId:null);
  const businesses=window.BusinessLifeProfileState?.snapshot?.businesses;
  return Number.isInteger(id)&&id>0&&Array.isArray(businesses)&&businesses.some(b=>Number(b.id)===id)?id:null;
}
function orderViewCurrent(context,allowHidden=false){
  if(!context||context.viewEpoch!==ordersViewEpoch||context.mode!==ordersMode||(!allowHidden&&document.hidden)||!ordersVisible())return false;
  const identity=orderIdentity();
  if(!validOrderIdentity(identity,context.mode)||!sameOrderIdentity(context.owner,identity))return false;
  const selected=context.mode==='merchant'?(selectedMerchantBusiness()??merchantBusinessId):null;
  return context.businessId==null||selected===context.businessId;
}
function orderReadCurrent(request){return ordersRequest===request&&orderViewCurrent(request)}
function orderOperation(form=null){return {owner:orderIdentity(),mode:ordersMode,viewEpoch:ordersViewEpoch,businessId:merchantBusinessId,renderEpoch:ordersRenderEpoch,form}}
function beginOrderMutation(operation){if(!orderOperationCurrent(operation)||(ordersMutation&&orderViewCurrent(ordersMutation)))return false;ordersRequest=null;ordersMutation=operation;return true}
function endOrderMutation(operation){if(ordersMutation===operation)ordersMutation=null}
function orderOperationCurrent(operation,allowHidden=false){return orderViewCurrent(operation,allowHidden)&&operation.renderEpoch===ordersRenderEpoch&&(!operation.form||document.getElementById(operation.form.id)===operation.form)}
function readOrders(mode,showLoading,force,load){
  const owner=orderIdentity();
  if(mode!==ordersMode||document.hidden||!ordersVisible())return Promise.resolve();
  if(!validOrderIdentity(owner,mode)||!sameOrderIdentity(owner,ordersOwner)){invalidateOrders({leave:true});return Promise.resolve()}
  // A refresh during a pending write must not render a pre-write snapshot and
  // replace the originating form. The write performs the single fresh read.
  if(ordersMutation&&orderViewCurrent(ordersMutation))return Promise.resolve();
  if(!force&&ordersRequest&&orderReadCurrent(ordersRequest))return ordersRequest.promise;
  const request={owner,mode,viewEpoch:ordersViewEpoch,businessId:mode==='merchant'?(selectedMerchantBusiness()??merchantBusinessId):null};
  ordersRequest=request;
  if(showLoading&&!openCounterDraft()){
    ordersRenderEpoch++;
    orderWorkspace.innerHTML=(agentWorkspace?header('AI agents','Merchant workspace'):header(mode==='merchant'?'Orders':'My Orders',mode==='merchant'?'Customer orders for the selected business':'Preparation, payment and pickup status in one place'))+
      '<div class="ordersEmpty" role="status">'+(agentWorkspace?'Loading agent workspace…':'Loading orders…')+'</div>';
    // Loading replaces the header too: keep Back usable and let repeated
    // Refresh clicks reuse this in-flight read rather than launch another.
    bindHeader(()=>mode==='merchant'?renderMerchantOrders(true):renderCustomerOrders(true));
  }
  request.promise=(async()=>{
    try{await load(request)}catch(error){if(orderReadCurrent(request)){
      const draft=openCounterDraft();
      if(draft)draft.closest('.orderCreateCard').querySelector('[data-counter-refresh-status]').textContent="We couldn’t refresh Orders. Your draft is still here. Tap Refresh to try again.";
      else ordersLoadError(error,mode);
    }}
    finally{if(ordersRequest===request)ordersRequest=null}
  })();
  return request.promise;
}
const orderToken=()=>window.ABLSession?.authenticated()?'cookie-session':'';
const h=v=>String(v??'').replace(/[&<>'"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[c]));
const php=v=>new Intl.NumberFormat('en-PH',{style:'currency',currency:'PHP'}).format(Number(v)||0);
const nice=s=>String(s||'').replaceAll('_',' ').replace(/\b\w/g,c=>c.toUpperCase());
async function oapi(path,options={}){const headers={'Content-Type':'application/json',...(options.headers||{})};const r=await fetch(path,{...options,headers});const b=await r.json().catch(()=>({}));if(!r.ok){const e=new Error(b.error||`Request failed (${r.status})`);e.data=b;throw e}return b}
function toast(msg){let t=document.getElementById('roleToast');if(t){t.textContent=msg;t.classList.add('show');setTimeout(()=>t.classList.remove('show'),2600)}else alert(msg)}
function ensureWorkspace(){
  const shell=document.getElementById('shell');if(!shell)return false;
  const id=workspaceId();
  if(!document.getElementById(id)){orderWorkspace=document.createElement('section');orderWorkspace.id=id;orderWorkspace.className='ordersWorkspace hidden';const top=shell.querySelector('.topbar');top?.insertAdjacentElement('afterend',orderWorkspace)}else orderWorkspace=document.getElementById(id);
  if(!document.getElementById('orderModalBackdrop')){const m=document.createElement('div');m.id='orderModalBackdrop';m.className='orderModalBackdrop hidden';m.innerHTML='<div id="orderModal" class="orderModal"></div>';document.body.appendChild(m);m.onclick=e=>{if(e.target===m)closeOrderModal()}}
  return true;
}
function hideBase(){document.querySelectorAll('#shell > .view').forEach(v=>v.classList.add('hidden'));document.querySelector('.bottomNav')?.classList.add('hidden');document.getElementById('roleHub')?.classList.add('hidden')}
function closeOrders(){invalidateOrders({leave:true});window.BusinessLifeShell?.showActiveWorkspace?.()}
function header(title,subtitle){return `<div class="ordersHeader"><button class="ordersBack" type="button" data-orders-back>‹</button><div class="ordersHeaderCopy"><h1>${h(title)}</h1><p>${h(subtitle)}</p></div><button class="ordersRefresh" type="button" data-orders-refresh>Refresh</button></div>`}
function bindHeader(refresh){orderWorkspace.querySelector('[data-orders-back]').onclick=closeOrders;orderWorkspace.querySelector('[data-orders-refresh]').onclick=refresh}
function statusBadge(status){return `<span class="orderStatus ${h(status)}">${h(nice(status))}</span>`}
function progress(status){let idx=ORDER_PROGRESS.indexOf(status);if(status==='awaiting_payment'||status==='awaiting_customer_presence')idx=-1;return `<div class="customerOrderProgress">${ORDER_PROGRESS.map((_,i)=>`<span class="progressDot ${i<=idx?'done':''}"></span>`).join('')}</div>`}

async function openCustomerOrders(){
  if(ordersMode==='customer'&&ordersMutation&&orderViewCurrent(ordersMutation))return;
  if(ordersMode==='customer'&&ordersRequest&&orderReadCurrent(ordersRequest))return ordersRequest.promise;
  invalidateOrders({leave:true});ordersMode='customer';ordersOwner=orderIdentity();if(!validOrderIdentity(ordersOwner,ordersMode)||!ensureWorkspace())return;
  if(!window.BusinessLifeShell?.openFeatureWorkspace?.('ordersWorkspace')){hideBase();orderWorkspace.classList.remove('hidden')}
  await renderCustomerOrders()
}
function openCustomerDeliveries(){
  const api=window.BusinessLifeDelivery;
  if(api?.openCustomerDelivery)return api.openCustomerDelivery();
  const launcher=document.getElementById('roleHub')?.querySelector('[data-hub-feature="Delivery"]');
  if(launcher)return launcher.click();
  toast('Delivery is still loading. Try again in a moment.');
}
function renderCustomerOrders(showLoading=true,force=false){return readOrders('customer',showLoading,force,async request=>{
  const orders=await oapi('/api/orders/mine');if(!orderReadCurrent(request))return;
  ordersRenderEpoch++;
  const outstanding=ordersReceivableTotal(orders),active=orders.filter(o=>!['completed','cancelled'].includes(o.order_status)).length;
  orderWorkspace.innerHTML=header('My Orders','Preparation, payment and pickup status in one place')+`<div class="orderSummaryStrip"><div class="orderSummaryMetric"><small>Active</small><strong>${active}</strong></div><div class="orderSummaryMetric"><small>Total orders</small><strong>${orders.length}</strong></div><div class="orderSummaryMetric"><small>Amount due</small><strong>${php(outstanding)}</strong></div></div><div class="customerOrderTools"><button id="customerDeliveriesBtn" type="button"><span>📍</span><span><strong>My deliveries</strong><small>Live status, ETA and secure handoff for delivery orders</small></span><b>›</b></button></div><div class="customerOrdersList">${orders.length?orders.map(customerCard).join(''):'<div class="ordersEmpty">No orders yet. Your Marketplace orders will appear here.</div>'}</div>`;
  bindHeader(()=>renderCustomerOrders(true,true));
  document.getElementById('customerDeliveriesBtn')?.addEventListener('click',openCustomerDeliveries);
  const operation=orderOperation();
  orderWorkspace.querySelectorAll('[data-checkin]').forEach(b=>b.onclick=()=>customerCheckIn(Number(b.dataset.checkin),operation));
  orderWorkspace.querySelectorAll('[data-track]').forEach(b=>b.onclick=()=>window.open(`/track.html?t=${encodeURIComponent(b.dataset.track)}`,'_blank'));
})}

function orderBalanceCopy(o){const due=orderReceivableAmount(o);if(due>0)return `<small>Due ${php(due)}</small>`;return `<small>${o.order_status==='cancelled'?'No amount due':o.payment_status==='refunded'?'Refunded':o.payment_status==='paid'?'Paid':'No amount due'}</small>`}
function customerCard(o){const waiting=o.order_status==='awaiting_customer_presence';return `<article class="customerOrderCard"><div class="orderCardTop"><div class="orderCardMain"><strong>${h(o.business_name)} • ${h(o.order_number)}</strong><p>${h(nice(o.fulfilment_method))} • ${new Date(o.created_at).toLocaleString()}</p></div>${statusBadge(o.order_status)}</div>${progress(o.order_status)}<div class="orderMoney"><div><small>${h(nice(o.payment_status))} • ${h(nice(o.payment_method))}</small><strong>${php(o.total)}</strong></div>${orderBalanceCopy(o)}</div><div class="customerOrderFooter">${waiting?`<button class="checkInButton" data-checkin="${o.id}" type="button">I'm here</button>`:''}<button class="trackButton" data-track="${h(o.public_token)}" type="button">Track order</button></div></article>`}
async function customerCheckIn(id,operation=orderOperation()){if(!beginOrderMutation(operation))return;try{await oapi(`/api/orders/${id}/check-in`,{method:'POST',body:'{}'});endOrderMutation(operation);if(!orderOperationCurrent(operation))return;toast('Check-in sent to the Merchant.');await renderCustomerOrders(false,true)}catch(e){if(orderOperationCurrent(operation))toast(e.message)}finally{endOrderMutation(operation)}}

async function resolveMerchantBusiness(request){
  if(request.businessId!=null){merchantBusinessId=request.businessId;return request.businessId}
  const state=await oapi('/api/accounting/workspaces');
  if(!orderReadCurrent(request))return null;
  const id=Number(state?.active_business_id),selected=selectedMerchantBusiness();
  if(selected!=null&&selected!==id){
    // Hydration selected a different business while the unknown workspace was
    // loading. Start one current-business read; never dispatch the old pickers.
    merchantBusinessId=selected;renderMerchantOrders(true,true);return null;
  }
  if(!Number.isInteger(id)||id<1)throw new Error('Choose a Merchant business before opening Orders.');
  request.businessId=id;merchantBusinessId=id;
  return id;
}
function ordersLoadError(error,mode='merchant'){
  ordersRenderEpoch++;
  const message=error?.message||'Orders could not be loaded.';
  const title=agentWorkspace?'AI agents':mode==='merchant'?'Orders':'My Orders';
  orderWorkspace.innerHTML=header(title,mode==='merchant'?'Selected Merchant business':'Preparation, payment and pickup status')+`<section class="ordersEmpty ordersLoadError" role="alert"><strong>We couldn’t load ${title}</strong><p>${h(message)}</p><button type="button" class="primaryAction" data-orders-retry>Try again</button></section>`;
  const retry=()=>mode==='merchant'?renderMerchantOrders(true,true):renderCustomerOrders(true,true);
  bindHeader(retry);orderWorkspace.querySelector('[data-orders-retry]')?.addEventListener('click',retry);
}
function openMerchantOrders(){return openMerchantWorkspace(false)}
function openMerchantAgents(){return openMerchantWorkspace(true)}
async function openMerchantWorkspace(agents){
  if(!validOrderIdentity(orderIdentity(),'merchant'))return;
  if(ordersMode==='merchant'&&ordersMutation&&orderViewCurrent(ordersMutation))return;
  if(ordersMode==='merchant'&&agents===agentWorkspace&&ordersRequest&&orderReadCurrent(ordersRequest))return ordersRequest.promise;
  if(agents&&agentWorkspace&&openCounterDraft())return renderMerchantOrders(false,true);
  invalidateOrders({leave:true});agentWorkspace=agents;ordersMode='merchant';ordersOwner=orderIdentity();
  if(!ensureWorkspace())return;
  if(!window.BusinessLifeShell?.openFeatureWorkspace?.(workspaceId())){hideBase();orderWorkspace.classList.remove('hidden')}
  await renderMerchantOrders()
}
async function loadProducts(businessId){
  try{return {items:await oapi(`/api/orders/products?business_id=${encodeURIComponent(businessId)}`),error:''}}
  catch(error){return {items:[],error:error?.message||'Counter catalog could not be loaded.'}}
}
async function loadDirectSaleInventory(businessId){
  try{return {items:await oapi(`/api/orders/inventory?business_id=${encodeURIComponent(businessId)}`),error:''}}
  catch(error){return {items:[],error:error?.message||'Inventory could not be loaded.'}}
}
// Keep the editor itself mounted. A provider credential must never be copied
// into draft state, browser storage or a replacement form.
function openCounterDraft(){
  const view=counterIntentView;
  if(!view||counterIntent||counterHistoryReviewRequired||view.form.counterOrderAcknowledged||
    !orderOperationCurrent(view.operation,true))return null;
  const form=view.form,panel=form.parentElement?.querySelector('[data-live-counter]');
  const voiceInProgress=panel?.querySelector('[data-review]')?.hidden===false||
    panel?.querySelector('[data-stop]')?.hidden===false;
  return (form.counterEdited||form.liveOrderQuote||voiceInProgress)?form:null;
}
function syncDraftCatalog(draft,products){
  const card=draft.closest('.orderCreateCard');
  const catalogChanged=Boolean(products.error)||JSON.stringify(products.items)!==JSON.stringify(productsCache);
  draft.counterCatalogChanged=catalogChanged;
  draft.querySelector('[data-counter-submit]').disabled=catalogChanged;
  card.querySelector('[data-counter-reload]').hidden=!catalogChanged;
  card.querySelector('[data-counter-refresh-status]').textContent=products.error
    ?'Catalog could not be checked. Your draft is still here. Tap Refresh to try again.'
    :catalogChanged?'The catalog changed. Review the current catalog before creating this order.':'';
}
function renderMerchantOrders(showLoading=true,force=false){return readOrders('merchant',showLoading,force,async request=>{
    const businessId=await resolveMerchantBusiness(request);if(businessId==null||!orderReadCurrent(request))return;
    if(agentWorkspace){
      const products=await loadProducts(businessId);
      if(!orderReadCurrent(request))return;
      const draft=openCounterDraft();
      if(draft){syncDraftCatalog(draft,products);return;}
      if(products.error)throw new Error(products.error);
      productsCache=products.items;
      const business=window.BusinessLifeProfileState?.snapshot?.businesses?.find(row=>Number(row.id)===businessId);
      const name=business?.name||('Business #'+businessId);
      ordersRenderEpoch++;
      orderWorkspace.innerHTML=header('AI agents','Merchant · '+name)+counterForm(true);
      bindHeader(()=>renderMerchantOrders(true,true));
      bindCounterForm();
      return;
    }
    const [orders,products,inventory]=await Promise.all([
      oapi(`/api/orders/merchant/list?business_id=${encodeURIComponent(businessId)}`),
      loadProducts(businessId),loadDirectSaleInventory(businessId)
    ]);
    if(!orderReadCurrent(request))return;
    const active=orders.filter(o=>!['completed','cancelled'].includes(o.order_status));const due=ordersReceivableTotal(orders);
    const lanes=[['Waiting',['awaiting_customer_presence','awaiting_payment']],['Accepted',['accepted']],['Preparing',['preparing']],['Ready',['ready','handoff_to_delivery']]];
    const metrics=`<div class="orderSummaryMetric"><small>Active</small><strong>${active.length}</strong></div><div class="orderSummaryMetric"><small>Ready</small><strong>${orders.filter(o=>o.order_status==='ready').length}</strong></div><div class="orderSummaryMetric"><small>Receivable</small><strong>${php(due)}</strong></div>`;
    const board=`${lanes.map(([name,statuses])=>lane(name,orders.filter(o=>statuses.includes(o.order_status)))).join('')}`;
    const draft=openCounterDraft();
    if(draft){
      orderWorkspace.querySelector('.orderSummaryStrip').innerHTML=metrics;
      orderWorkspace.querySelector('.ordersBoard').innerHTML=board;
      bindMerchantActions();
      syncDraftCatalog(draft,products);
      const directCard=orderWorkspace.querySelector('.orderDirectSaleCard');
      if(directCard&&!directCard.open){
        directSaleInventory=inventory.items;directSaleInventoryError=inventory.error;
        directCard.outerHTML=directSaleProductForm();
        bindDirectSaleProductForm();
      }
      return;
    }
    productsCache=products.items;productsLoadError=products.error;directSaleInventory=inventory.items;directSaleInventoryError=inventory.error;
    ordersRenderEpoch++;
    orderWorkspace.innerHTML=header('Orders','Customer orders for the selected business')+`<div class="orderSummaryStrip">${metrics}</div>${directSaleProductForm()}${counterForm()}<div class="ordersBoard">${board}</div>`;
    bindHeader(()=>renderMerchantOrders(true,true));bindDirectSaleProductForm();bindCounterForm();bindMerchantActions();
})}
function directSaleProductForm(){
  const options=directSaleInventory.map(i=>{const available=Number(i.available_quantity??i.usable_quantity??i.quantity),reserved=Number(i.reserved_quantity||0);return `<option value="${i.id}" data-unit="${h(i.unit)}">${h(i.item)} — ${available.toLocaleString('en-PH',{maximumFractionDigits:4})} ${h(i.unit)} available${reserved>0?' · '+reserved.toLocaleString('en-PH',{maximumFractionDigits:4})+' reserved':''}</option>`}).join('');
  const unavailable=!directSaleInventory.length;
  const inventoryMessage=directSaleInventoryError?`<div class="ordersInlineError" role="alert">${h(directSaleInventoryError)}</div>`:unavailable?'<div class="directSaleHint">Add stock in Inventory before creating a direct-sale product.</div>':'<div class="directSaleHint">The product is created as Private. Publish it later from My Storefront when you are ready.</div>';
  return `<details class="orderCreateCard orderDirectSaleCard"><summary class="orderDirectSaleSummary"><span><strong>+ Add a direct-sale product</strong><small>Fresh, packaged or non-food resale from existing stock</small></span><b>Add</b></summary><form id="ordersDirectProductForm" class="orderCreateGrid"><label>Product type<select id="ordersDirectKind"><option value="fresh_direct">Fresh / direct food</option><option value="packaged_resale">Packaged food resale</option><option value="non_food_resale">Non-food resale</option></select></label><label>Product name<input id="ordersDirectName" required placeholder="Carrots"></label><label>Stock source<select id="ordersDirectInventory" required ${unavailable?'disabled':''}>${options||'<option value="">Add stock first</option>'}</select></label><div class="orderCreateGrid two"><label>Stock used per sold unit<input id="ordersDirectStockQty" type="number" min="0.0001" step="0.0001" value="1" required></label><label>Stored unit<input id="ordersDirectStockUnit" value="${h(directSaleInventory[0]?.unit||'unit')}" readonly></label></div><div class="orderCreateGrid two"><label>Category<input id="ordersDirectCategory" value="General"></label><label>Selling price ₱<input id="ordersDirectPrice" type="number" min="0" step="0.01" required></label></div><label>Customer description<textarea id="ordersDirectDescription" rows="2"></textarea></label><div id="ordersDirectProductPreview" class="directSaleHint"></div>${inventoryMessage}<div class="orderCreateActions"><button class="createOrderPrimary" type="submit" ${unavailable?'disabled':''}>Add product</button></div><div id="ordersDirectProductMessage" class="directSaleHint"></div></form></details>`
}
function bindDirectSaleProductForm(){
  const form=document.getElementById('ordersDirectProductForm'),inventory=document.getElementById('ordersDirectInventory');
  if(!form||!inventory)return;
  const operation=orderOperation(form),field=id=>form.querySelector('#'+id);
  const sync=()=>{
    if(!orderOperationCurrent(operation))return;
    const option=inventory.selectedOptions?.[0],unit=option?.dataset?.unit||'unit';
    const stored=field('ordersDirectStockUnit');if(stored)stored.value=unit;
    const qty=Number(field('ordersDirectStockQty')?.value||0);
    const preview=field('ordersDirectProductPreview');
    if(preview)preview.textContent=qty>0?`Each sale consumes ${qty} ${unit} from ${option?.textContent?.split(' — ')[0]||'stock'}.`:'Enter how much stock one sold unit consumes.'
  };
  inventory.onchange=sync;
  field('ordersDirectStockQty')?.addEventListener('input',sync);
  sync();
  form.onsubmit=async e=>{
    e.preventDefault();if(!orderOperationCurrent(operation))return;
    const msg=field('ordersDirectProductMessage');
    if(msg)msg.textContent='';
    const inventoryId=Number(inventory.value),quantityPerUnit=Number(field('ordersDirectStockQty')?.value);
    if(!Number.isInteger(inventoryId)||inventoryId<1){if(msg)msg.textContent='Choose a stock item first.';return}
    if(!Number.isFinite(quantityPerUnit)||quantityPerUnit<=0){if(msg)msg.textContent='Enter a valid stock quantity per sold unit.';return}
    if(!beginOrderMutation(operation))return;
    try{
      const option=inventory.selectedOptions?.[0],unit=option?.dataset?.unit||'unit';
      await oapi('/api/merchant/storefront/products',{method:'POST',body:JSON.stringify({
        business_id:operation.businessId,
        product_kind:field('ordersDirectKind').value,
        name:field('ordersDirectName').value,
        inventory_id:inventoryId,
        quantity_per_unit:quantityPerUnit,
        unit_code:`${quantityPerUnit} ${unit}`,
        category:field('ordersDirectCategory').value,
        selling_price:Number(field('ordersDirectPrice').value),
        description:field('ordersDirectDescription').value,
        published:false
      })});
      endOrderMutation(operation);if(!orderOperationCurrent(operation))return;
      toast('Direct-sale product added as Private. Publish it from My Storefront when ready.');
      await renderMerchantOrders(false,true)
    }catch(err){if(orderOperationCurrent(operation)&&msg)msg.textContent=err.message}finally{endOrderMutation(operation)}
  }
}
function counterProductRow(p,{additional=false}={}){
  const source=p.source_kind||'product',key=`${source}:${p.id}`;
  const variants=p.variant_mode?`<label>Variant<select data-counter-variant><option value="">Choose a variant</option>${(p.variants||[]).map(v=>`<option value="${v.id}" ${v.in_stock?'':'disabled'}>${h((v.option_values||[]).map(x=>x.value_label).join(' / ')||v.variant_key)} · ${php(v.price_override??p.selling_price)}${v.in_stock?'':' · Out of stock'}</option>`).join('')}</select></label>`:'';
  const modifiers=(p.modifier_groups||[]).map(g=>`<fieldset class="counterModifierGroup"><legend>${h(g.name)} · choose ${g.min_select===g.max_select?g.min_select:`${g.min_select}–${g.max_select}`}</legend>${g.options.map(o=>`<label><input type="checkbox" data-counter-modifier="${o.id}"><span>${h(o.name)}${Number(o.price_delta)?' + '+php(o.price_delta):''}</span></label>`).join('')}</fieldset>`).join('');
  const choices=p.variant_mode||(p.modifier_groups||[]).length?`<button type="button" class="counterChoiceButton" data-counter-add-line="${h(key)}" ${p.available===false?'disabled':''}>Add another choice</button>`:'';
  const remove=additional?'<button type="button" class="counterChoiceButton" data-counter-remove-line>Remove this line</button>':'';
  return `<div class="counterProduct" data-counter-key="${h(key)}"><div><strong>${h(p.name)}</strong><small>${h(p.category)} • ${php(p.selling_price)}${p.published===false?' · Private':''}${p.available===false?' · '+h(nice(p.blocked_reason||'unavailable')):''}</small>${variants}${modifiers}${choices}${remove}</div><input type="number" min="0" step="1" value="0" data-counter-product="${p.id}" data-counter-source="${h(source)}" aria-label="Quantity for ${h(p.name)}" ${p.available===false?'disabled':''}></div>`
}
function liveVoicePanel(ownedOnly=false){
  return `<section data-live-counter hidden class="orderCreateGrid"><h3>${ownedOnly?'Talk to your agent':'Live voice order'}</h3>
    <label>Voice agent<select data-provider>${ownedOnly?'':'<option value="platform">Business &amp; Life agent</option>'}<option value="elevenlabs">Use my own agent · ElevenLabs</option></select></label>
    <p data-billing></p>
    <div data-connection hidden class="orderCreateGrid">
      <p data-connection-name></p>
      <details data-setup><summary>Agent setup</summary>
        <p>In ElevenLabs, enable authentication on your agent. Select PCM 16 kHz microphone input and PCM speaker output. Add a client tool using the definition below and enable Wait for response.</p>
        <label>ElevenLabs client tool<textarea data-tool rows="5" readonly></textarea></label>
        <details><summary>Optional product price lookup</summary><p>Add this second client tool to let your agent answer questions about current catalog prices before preparing an order. Enable Wait for response.</p>
        <label>Catalog lookup tool<textarea data-catalog-tool rows="5" readonly></textarea></label></details>
        <p>Use an ElevenLabs API key restricted to this agent with permission to read its configuration and tool, and start conversations. Your agent is connected only to your Merchant account in this business.</p>
      </details>
      <form data-connect class="orderCreateGrid" autocomplete="off">
        <label>ElevenLabs Agent ID<input name="agent" required maxlength="128" autocapitalize="none" spellcheck="false"></label>
        <label>ElevenLabs API key<input name="credential" type="password" required maxlength="256" autocomplete="new-password" spellcheck="false"></label>
        <button type="submit" class="counterChoiceButton">Connect agent</button>
      </form>
      <button type="button" class="counterChoiceButton" data-disconnect hidden>Disconnect agent</button>
    </div>
    <div class="orderCreateActions"><button type="button" class="counterChoiceButton" data-start disabled>Start voice call</button><button type="button" class="counterChoiceButton" data-mute aria-pressed="false" hidden>Mute</button><button type="button" class="counterChoiceButton" data-stop hidden>End call</button></div>
    <p role="status" aria-live="polite"></p><p data-summary></p><button type="button" class="counterChoiceButton" data-review hidden>Review this order</button></section>`
}
function counterForm(ownedOnly=false){
  const intro=ownedOnly
    ? '<h2>Pickup order assistant</h2><p>Your agent can read this business’s catalog, prepare a pickup order and check its total in pesos. Review the draft here before you create the order.</p><p data-agent-status role="status">Checking your agent connection…</p>'
    : '<h2>+ New counter order</h2><p>Create a present/walk-in order without leaving the Merchant workspace. Active private Catalog items are available here.</p>';
  const refreshControls='<div data-counter-refresh-status role="status"></div><button type="button" class="counterChoiceButton" data-counter-reload hidden>Discard draft and reload catalog</button>';
  return `<section class="orderCreateCard">${intro}${liveVoicePanel(ownedOnly)}${ownedOnly?refreshControls:''}<form id="counterOrderForm" class="orderCreateGrid" ${ownedOnly&&!counterIntent&&!counterHistoryReviewRequired?'hidden':''}><div class="orderCreateGrid two"><label>Customer name<input id="counterCustomer" placeholder="Walk-in customer"></label><label>Payment<select id="counterPayment"><option value="cash">Cash</option><option value="online">Online / digital</option></select></label></div><div class="counterProducts">${productsCache.length?productsCache.map(p=>counterProductRow(p)).join(''):productsLoadError?`<div class="ordersEmpty ordersInlineError" role="alert">Counter catalog could not be loaded. Use Refresh to try again.<small>${h(productsLoadError)}</small></div>`:'<div class="ordersEmpty">Create active products in Catalog first.</div>'}</div><label>Order note<textarea id="counterNote" rows="2" placeholder="No onions, extra sauce…"></textarea></label><div class="orderCreateActions"><button class="createOrderPrimary" data-counter-submit type="submit">Create order</button><button type="button" class="counterChoiceButton" data-live-edit hidden>Edit draft manually</button><button class="createOrderPrimary" data-counter-reviewed type="button" hidden>I checked existing Orders</button></div>${ownedOnly?'':refreshControls}<div id="counterMessage" class="avatarHint" role="status" aria-live="polite"></div></form></section>`}
function counterOrderItems(f,{includeEmpty=false}={}){
  return [...f.querySelectorAll('[data-counter-product]')].map(i=>{
    const row=i.closest('.counterProduct'),variant=row.querySelector('[data-counter-variant]');
    return{product_id:Number(i.dataset.counterProduct),source_kind:i.dataset.counterSource||'product',quantity:Number(i.value),
      variant_id:variant?.value?Number(variant.value):null,
      modifier_option_ids:[...row.querySelectorAll('[data-counter-modifier]:checked')].map(option=>Number(option.dataset.counterModifier))}
  }).filter(i=>includeEmpty||i.quantity>0)
}
function bindCounterForm(){
  const f=document.getElementById('counterOrderForm');if(!f)return;
  const operation=orderOperation(f),catalog=productsCache,field=id=>f.querySelector('#'+id);
  const panel=f.parentElement?.querySelector('[data-live-counter]');
  const markEdited=()=>{f.counterEdited=true;};
  for(const element of [f,panel]){
    element?.addEventListener('input',markEdited);
    element?.addEventListener('change',markEdited);
  }
  f.closest('.orderCreateCard').querySelector('[data-counter-reload]').onclick=()=>{
    if(!orderOperationCurrent(operation)||!f.counterCatalogChanged)return;
    if(!confirm('Discard this counter order draft and reload the current catalog?'))return;
    invalidateOrders();void renderMerchantOrders(true,true);
  };
  const editLive=f.querySelector('[data-live-edit]');
  function unlockVoiceReview(){
    if(!f.liveOrderQuote)return;
    delete f.liveOrderQuote;
    if(editLive)editLive.hidden=true;
    f.querySelectorAll('input,select,textarea,[data-counter-add-line],[data-counter-remove-line]').forEach(control=>{
      control.disabled=Boolean(control.counterOriginalDisabled);
    });
  }
  if(editLive)editLive.onclick=()=>{
    if(counterIntent||counterHistoryReviewRequired||!orderOperationCurrent(operation))return;
    unlockVoiceReview();field('counterMessage').textContent='Check your selections before submitting.';
  };

  if(panel)void import('./merchant-live-order-call.js').then(({bindLiveCall})=>{
    if(!orderOperationCurrent(operation,true))return;
    bindLiveCall({panel,businessId:operation.businessId,api:oapi,current:()=>orderOperationCurrent(operation,true),
      canStart:()=>!f.counterCatalogChanged&&!counterIntent&&!counterHistoryReviewRequired&&!f.counterOrderAcknowledged&&!f.liveOrderQuote&&
        !counterOrderItems(f).length&&!field('counterCustomer').value.trim()&&!field('counterNote').value.trim()&&field('counterPayment').value==='cash',
      apply:signed=>{
        if(!orderOperationCurrent(operation))return;
        const lines=signed.quote.line_items;
        const products=lines.map(l=>catalog.find(p=>p.source_kind===l.source_kind&&Number(p.id)===l.product_id));
        if(products.some(p=>!p)){panel.querySelector('[role=status]').textContent='Catalog changed. Refresh and prepare a new draft.';return;}
        f.hidden=false;
        restoreCounterInstruction(f,{instruction:{fields:{customer:signed.quote.customer_name,payment:'cash',note:''},
          products,additional:products.map(()=>false),items:lines}});
        f.liveOrderQuote=signed;
        if(editLive)editLive.hidden=false;
        f.querySelectorAll('input,select,textarea,[data-counter-add-line],[data-counter-remove-line]').forEach(control=>{control.disabled=true;});
        panel.hidden=true;
        field('counterMessage').textContent='Reviewed total: '+php(signed.quote.total_centavos/100)+' · Pickup · Cash · Unpaid';
        f.querySelector('[data-counter-submit]')?.focus();
      }});
  }).catch(()=>{const notice=f.parentElement?.querySelector('[data-agent-status]');if(notice)notice.textContent='Voice controls could not load. Use Refresh to try again.'});
  const retained=counterIntentFor(operation);
  counterIntentView={form:f,operation,intent:retained};
  syncCounterIntentControls(f,operation,retained,{restore:Boolean(retained)});
  f.querySelector('[data-counter-reviewed]')?.addEventListener('click',()=>{
    reconcileCounterOwner();
    if(!orderOperationCurrent(operation)||counterIntent||!counterHistoryReviewRequired)return;
    counterHistoryReviewRequired=false;syncCounterIntentControls(f,operation);
  });
  f.onclick=event=>{
    reconcileCounterOwner();
    if(!orderOperationCurrent(operation)||counterIntent||counterHistoryReviewRequired||f.counterOrderAcknowledged)return;
    const add=event.target.closest('[data-counter-add-line]');
    if(add){
      markEdited();
      const product=catalog.find(p=>(p.source_kind||'product')+':'+p.id===add.dataset.counterAddLine);
      if(product)add.closest('.counterProduct').insertAdjacentHTML('afterend',counterProductRow(product,{additional:true}));
      return;
    }
    event.target.closest('[data-counter-remove-line]')?.closest('.counterProduct')?.remove();
  };
  f.onsubmit=async e=>{
    e.preventDefault();reconcileCounterOwner();
    if(!orderOperationCurrent(operation)||f.counterOrderAcknowledged||f.counterCatalogChanged||counterHistoryReviewRequired)return;
    let intent=counterIntentFor(operation);
    if(counterIntent&&!intent||intent?.pending)return;
    const msg=field('counterMessage');
    if(!intent){
      const items=counterOrderItems(f);msg.textContent='';
      if(!items.length){msg.textContent='Choose at least one product.';return}
      if(items.some(item=>catalog.find(p=>Number(p.id)===item.product_id&&(p.source_kind||'product')===item.source_kind)?.variant_mode&&!item.variant_id)){
        msg.textContent='Choose a variant for each selected product.';return;
      }
      try{intent=createCounterIntent(f,operation,catalog,items)}
      catch(error){msg.textContent=error.message;return}
    }
    if(!beginOrderMutation(operation))return;
    counterIntent=intent;intent.pending=true;counterIntentView={form:f,operation,intent};
    syncCounterIntentControls(f,operation,intent,{restore:true});
    try{
      const response=await requestCounterIntent(intent),result=response.data;
      reconcileCounterOwner();
      if(counterIntent!==intent)return;
      if(![200,201].includes(response.status)||!counterAckMatches(result,intent,'committed')
        ||result.counter_intent.replayed!==(response.status===200))throw new Error('The order acknowledgement could not be confirmed.');
      const view=counterViewCurrent(intent)?counterIntentView:null;
      intent.pending=false;intent.instruction=null;counterIntent=null;counterIntentView=null;f.counterOrderAcknowledged=true;
      endOrderMutation(operation);
      if(!view)return;
      view.form.counterOrderAcknowledged=true;
      syncCounterIntentControls(view.form,view.operation,null,{message:'Order created. Refreshing Orders…'});
      toast('Order created.');await renderMerchantOrders(false,true);
    }catch(error){
      reconcileCounterOwner();
      if(counterIntent!==intent)return;
      intent.pending=false;
      const view=counterViewCurrent(intent)?counterIntentView:null;
      if(error.status===409&&counterAckMatches(error.data,intent,'rejected')){
        intent.instruction=null;counterIntent=null;counterIntentView=null;
        if(view?.form.liveOrderQuote)unlockVoiceReview();
        if(view)syncCounterIntentControls(view.form,view.operation,null,{message:'This order was not created. Review the details before submitting a new order.'});
      }else if(view){
        syncCounterIntentControls(view.form,view.operation,intent,{message:(error.message?error.message+' ':'')
          +'The order result is unconfirmed. Retry the original order; do not enter it again. Keep this page open, or check existing Orders after reloading.'});
      }
    }finally{endOrderMutation(operation)}
  };
}

function lane(name,orders){return `<section class="orderLane"><div class="orderLaneHeader"><h2>${h(name)}</h2><span>${orders.length}</span></div><div class="orderCards">${orders.length?orders.map(merchantCard).join(''):'<div class="ordersEmpty">Nothing here</div>'}</div></section>`}
function merchantCard(o){const due=orderReceivableAmount(o)>0.001;let actions='';if(o.order_status==='awaiting_customer_presence')actions+=`<button class="warmAction" data-action="presence" data-id="${o.id}">Presence verified</button>`;if(o.order_status==='awaiting_payment')actions+=`<button class="primaryAction" data-action="payment" data-id="${o.id}">Record payment</button>`;if(o.order_status==='accepted')actions+=`<button class="primaryAction" data-action="start" data-id="${o.id}">Start preparing</button>`;if(o.order_status==='preparing')actions+=`<button class="primaryAction" data-action="ready" data-id="${o.id}">Mark ready</button>`;if(o.order_status==='ready'){if(due)actions+=`<button class="warmAction" data-action="payment" data-id="${o.id}">Record payment</button>`;if(o.fulfilment_method==='pickup')actions+=`<button class="primaryAction" data-action="complete" data-id="${o.id}" data-due="${due?'1':'0'}">Complete</button>`;else actions+=`<button class="primaryAction" data-action="handoff" data-id="${o.id}">Delivery handoff</button>`}if(!['completed','cancelled'].includes(o.order_status))actions+=`<button class="dangerAction" data-action="cancel" data-id="${o.id}">Cancel</button>`;return `<article class="orderCard"><div class="orderCardTop"><div class="orderCardMain"><strong>${h(o.order_number||`Order ${o.id}`)}</strong><p>${h(o.customer_name_snapshot||o.customer_account_name||'Customer')} • ${h(nice(o.fulfilment_method))}</p></div>${statusBadge(o.order_status)}</div><div class="orderMoney"><div><small>${h(nice(o.payment_status))}</small><strong>${php(o.total)}</strong></div>${orderBalanceCopy(o)}</div>${o.customer_checked_in_at&&!o.presence_confirmed_at?'<div class="miniBadge" style="margin-top:8px">Customer checked in</div>':''}<div class="orderActions">${actions}</div></article>`}
function bindMerchantActions(){const operation=orderOperation();orderWorkspace.querySelectorAll('[data-action]').forEach(b=>b.onclick=()=>merchantAction(b.dataset.action,Number(b.dataset.id),b.dataset.due==='1',operation))}
async function merchantAction(action,id,due,operation=orderOperation()){
  if(!orderOperationCurrent(operation))return;
  if(action==='payment')return openPaymentModal(id,operation);
  if(action==='cancel')return openCancelModal(id,operation);
  if(!beginOrderMutation(operation))return;
  try{
    if(action==='presence')await oapi(`/api/orders/merchant/${id}/confirm-presence`,{method:'POST',body:JSON.stringify({manual_confirmation:true})});
    else if(action==='start')await oapi(`/api/orders/merchant/${id}/start`,{method:'POST',body:'{}'});
    else if(action==='ready')await oapi(`/api/orders/merchant/${id}/ready`,{method:'POST',body:'{}'});
    else if(action==='handoff')await oapi(`/api/orders/merchant/${id}/handoff`,{method:'POST',body:'{}'});
    else if(action==='complete'){const allowCredit=due?confirm('This order still has an amount due. Complete it as customer credit/receivable?'):false;await oapi(`/api/orders/merchant/${id}/complete`,{method:'POST',body:JSON.stringify({allow_credit:allowCredit})})}
    endOrderMutation(operation);if(!orderOperationCurrent(operation))return;
    toast('Order updated.');await renderMerchantOrders(false,true)
  }catch(e){if(orderOperationCurrent(operation))toast(e.data?.shortages?`${e.message}: ${e.data.shortages.map(s=>`${s.item} short ${Number(s.short).toFixed(2)}`).join(', ')}`:e.message)}finally{endOrderMutation(operation)}
}
function openOrderModal(){orderModalEpoch++;const backdrop=document.getElementById('orderModalBackdrop');if(backdrop?.classList.contains('hidden'))orderModalPreviousOverflow=document.body.style.overflow;backdrop?.classList.remove('hidden');document.body.style.overflow='hidden';return orderModalEpoch}
function closeOrderModal(){orderModalEpoch++;const backdrop=document.getElementById('orderModalBackdrop');if(backdrop&&!backdrop.classList.contains('hidden')&&orderModalPreviousOverflow!==null)document.body.style.overflow=orderModalPreviousOverflow;orderModalPreviousOverflow=null;backdrop?.classList.add('hidden')}
function orderModalCurrent(operation,epoch,form){return orderOperationCurrent(operation)&&epoch===orderModalEpoch&&document.getElementById(form.id)===form&&!document.getElementById('orderModalBackdrop')?.classList.contains('hidden')}
function openPaymentModal(id,operation=orderOperation()){
  if(!orderOperationCurrent(operation)||(ordersMutation&&orderViewCurrent(ordersMutation)&&!ordersMutation.modal))return;
  operation={...operation,modal:true};
  const m=document.getElementById('orderModal');
  m.innerHTML=`<h2>Record received payment</h2><form id="orderPaymentForm" class="orderModalForm"><label>Amount ₱<input id="orderPayAmount" type="number" min="0.01" step="0.01" required></label><label>Received into<select id="orderPayAccount"><option value="cash">Cash</option><option value="gcash">GCash</option><option value="bank">Bank</option><option value="other">Other</option></select></label><label>Reference (optional)<input id="orderPayRef" placeholder="GCash reference, receipt…"></label><div class="orderModalMessage" id="orderModalMessage"></div><div class="orderModalButtons"><button class="cancelModal" type="button">Cancel</button><button class="saveModal">Confirm received</button></div></form>`;
  const epoch=openOrderModal(),form=m.querySelector('#orderPaymentForm'),field=id=>form.querySelector('#'+id),current=()=>orderModalCurrent(operation,epoch,form);
  m.querySelector('.cancelModal').onclick=closeOrderModal;
  oapi(`/api/orders/${id}`).then(o=>{if(!current())return;field('orderPayAmount').value=Number(o.outstanding_amount).toFixed(2);field('orderPayAccount').value=o.payment_method==='cash'?'cash':'gcash'}).catch(error=>{if(current())field('orderModalMessage').textContent=error.message});
  form.onsubmit=async e=>{
    e.preventDefault();if(!current()||!beginOrderMutation(operation))return;
    try{
      await oapi(`/api/orders/merchant/${id}/payment`,{method:'POST',body:JSON.stringify({amount:Number(field('orderPayAmount').value),account:field('orderPayAccount').value,provider_reference:field('orderPayRef').value})});
      endOrderMutation(operation);if(!current())return;
      closeOrderModal();toast('Payment recorded.');await renderMerchantOrders(false,true)
    }catch(err){if(current())field('orderModalMessage').textContent=err.message}finally{endOrderMutation(operation)}
  }
}
function openCancelModal(id,operation=orderOperation()){
  if(!orderOperationCurrent(operation)||(ordersMutation&&orderViewCurrent(ordersMutation)&&!ordersMutation.modal))return;
  operation={...operation,modal:true};
  const m=document.getElementById('orderModal');
  m.innerHTML=`<h2>Cancel order</h2><form id="orderCancelForm" class="orderModalForm"><label>Reason<textarea id="orderCancelReason" rows="3" required placeholder="Why is this order being cancelled?"></textarea></label><div class="orderModalMessage" id="orderModalMessage"></div><div class="orderModalButtons"><button class="cancelModal" type="button">Keep order</button><button class="saveModal" style="background:#c7484a">Cancel order</button></div></form>`;
  const epoch=openOrderModal(),form=m.querySelector('#orderCancelForm'),field=id=>form.querySelector('#'+id),current=()=>orderModalCurrent(operation,epoch,form);
  m.querySelector('.cancelModal').onclick=closeOrderModal;
  form.onsubmit=async e=>{
    e.preventDefault();if(!current()||!beginOrderMutation(operation))return;
    try{
      await oapi(`/api/orders/merchant/${id}/cancel`,{method:'POST',body:JSON.stringify({reason:field('orderCancelReason').value})});
      endOrderMutation(operation);if(!current())return;
      closeOrderModal();toast('Order cancelled and stock reversed if needed.');await renderMerchantOrders(false,true)
    }catch(err){if(current())field('orderModalMessage').textContent=err.message}finally{endOrderMutation(operation)}
  }
}

function applyOrderState(detail){const state=detail?.snapshot?detail:window.BusinessLifeProfileState;if(state?.snapshot)orderMe=state.snapshot}
async function decorate(detail){if(!ensureWorkspace()||!orderToken())return;const state=detail?.snapshot?detail:window.BusinessLifeProfileState;applyOrderState(state);if(!orderMe)return;const role=state?.surface==='profile'?state.activeRole:null;const hub=document.getElementById('roleHub');if(hub&&role==='customer'){const orderTile=hub.querySelector('[data-hub-feature="Orders"]');if(orderTile)orderTile.onclick=openCustomerOrders}}
function ordersVisible(){return Boolean(orderWorkspace&&!orderWorkspace.classList.contains('hidden'))}
function refreshVisibleOrders(){
  if(document.hidden||!ordersVisible())return;
  if(ordersMode==='merchant'){
    const selected=selectedMerchantBusiness();
    if(selected&&merchantBusinessId&&selected!==merchantBusinessId)reconcileOrderBusiness(selected);
    else renderMerchantOrders(false).catch(()=>{});
  }
  else if(ordersMode==='customer')renderCustomerOrders(false).catch(()=>{});
}
function reconcileOrderBusiness(id){
  if(ordersMode!=='merchant'||!ordersVisible()||!Number.isInteger(id)||id<1||id===merchantBusinessId||id===ordersRequest?.businessId)return;
  invalidateOrders();merchantBusinessId=id;
  if(document.hidden)orderWorkspace.innerHTML='';
  else renderMerchantOrders().catch(()=>{});
}
function observe(){
  window.addEventListener?.('beforeunload',event=>{reconcileCounterOwner();if(counterIntent||counterHistoryReviewRequired){event.preventDefault();event.returnValue=''}});
  document.addEventListener('abl:profile-state',e=>{
    reconcileCounterOwner();
    if(ordersMode&&!sameOrderIdentity(ordersOwner,orderIdentity()))invalidateOrders({leave:true});
    else if(ordersMode==='merchant')reconcileOrderBusiness(selectedMerchantBusiness());
    decorate(e.detail).catch(()=>{});
  },{passive:true});
  document.addEventListener('abl:business-workspace-changed',e=>{
    if(e.detail?.role==='merchant'&&orderIdentity().role==='merchant')reconcileOrderBusiness(selectedMerchantBusiness());
  },{passive:true});
  document.addEventListener('abl:feature-workspace',e=>{if(ordersMode&&e.detail?.workspaceId!==workspaceId())invalidateOrders({leave:true})},{passive:true});
  document.addEventListener('abl:auth-expired',()=>{forgetCounterIntent();invalidateOrders({leave:true})},{passive:true});
  document.addEventListener('visibilitychange',()=>{if(!ordersMode)return;if(document.hidden){
    if(openCounterDraft()&&!ordersMutation){ordersRequest=null;closeOrderModal();}
    else invalidateOrders();
  }else refreshVisibleOrders()},{passive:true});
}

async function boot(){ensureWorkspace();observe();await decorate(window.BusinessLifeProfileState)}
window.BusinessLifeOrders=Object.freeze({openMerchantOrders,openMerchantAgents,openCustomerOrders,closeOrders});
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot);else boot();
