// Receipt review remains non-writing. Only an explicit confirmation below can
// invoke the canonical atomic receiving endpoint. Pending intent data stays in
// memory for this account session; navigation never cancels a server commit.
const ENDPOINT='/api/inventory/receipt-receivings';
const attempts=new Map();
let attemptSession='';
const positive=value=>Number.isSafeInteger(Number(value))&&Number(value)>0;
const digest=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value);
const copy=value=>JSON.parse(JSON.stringify(value));
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const peso=value=>'₱'+new Intl.NumberFormat('en-PH',{minimumFractionDigits:2,maximumFractionDigits:2}).format(Number(value)||0);

export async function receiptReceivingRequest(path,payload){
  const response=await fetch(ENDPOINT+path,{method:'POST',credentials:'same-origin',
    headers:{'Content-Type':'application/json','x-abl-inventory-origin-business':String(payload.business_id)},
    body:JSON.stringify(payload)});
  let data;
  try{data=await response.json()}catch{throw new Error('The server response could not be confirmed.')}
  if(!response.ok){
    const error=new Error(data.error||'Receipt receiving could not be completed.');
    error.status=response.status;error.code=data.code;
    error.definitive=response.status>=400&&response.status<500&&!String(data.code||'').includes('UNKNOWN');
    throw error;
  }
  return data;
}

function confirmed(result){
  return result?.status==='received'&&positive(result.receiving_id)&&result.stock_posted===true&&
    result.payment_recorded===false&&result.expense_recorded===false&&Array.isArray(result.purchases)&&result.purchases.length>0;
}

export function receivingSubmission(plan,context,fields,requestKey){
  if(plan?.can_receive!==true||Number(plan.document_id)!==context.documentId||
     Number(plan.draft_id)!==context.draftId||Number(plan.expected_version)!==context.version||
     !digest(plan.review_sha256)||!digest(plan.document_sha256)||
     !Array.isArray(plan.items)||!plan.items.length||plan.items.length>80||
     !Array.isArray(plan.locations)||!Array.isArray(fields)||fields.length!==plan.items.length)
    throw new Error('The saved review changed. Refresh it before confirming receipt.');
  const seen=new Set(),items=plan.items.map(item=>{
    if(!positive(item.inventory_id)||seen.has(Number(item.inventory_id)))throw new Error('The saved stock plan is invalid.');
    seen.add(Number(item.inventory_id));
    const matches=fields.filter(field=>Number(field.inventory_id)===Number(item.inventory_id));
    if(matches.length!==1)throw new Error('Confirm one storage location for every product.');
    const field=matches[0],location=plan.locations.find(row=>Number(row.id)===Number(field.location_id));
    if(!location||!positive(location.id)||!digest(location.location_sha256))
      throw new Error('Choose a current storage location for every product.');
    const expires=field.expires_at||null,lot=String(field.lot_code||'').trim();
    if(expires!==null&&!/^\d{4}-\d{2}-\d{2}$/.test(expires))throw new Error('Use the observed expiry date or leave it blank.');
    if(lot.length>90)throw new Error('The observed lot code is too long.');
    return{inventory_id:Number(item.inventory_id),location_id:Number(location.id),
      location_sha256:location.location_sha256,expires_at:expires,lot_code:lot};
  });
  return{business_id:context.businessId,document_id:context.documentId,draft_id:context.draftId,
    expected_version:context.version,review_sha256:plan.review_sha256,document_sha256:plan.document_sha256,
    client_request_key:requestKey,confirm_received:true,items};
}

export function createReceiptReceivingController({context,isCurrent,currentSession,
  request=receiptReceivingRequest,newKey=()=>crypto.randomUUID(),onPlan=()=>{},onState=()=>{}}){
  const origin=Object.freeze({...context});
  if(![origin.businessId,origin.documentId,origin.draftId,origin.version].every(positive)||!origin.session)
    throw new Error('Reopen the reviewed receipt in your signed-in Merchant workspace.');
  if(attemptSession!==origin.session){attempts.clear();attemptSession=origin.session}
  const cacheKey=origin.businessId+':'+origin.documentId;
  let active=true,generation=0,plan=null;
  const sameSession=()=>currentSession()===origin.session;
  const current=()=>active&&sameSession()&&isCurrent();
  const cached=()=>attemptSession===origin.session?attempts.get(cacheKey):null;
  const state=(kind,data)=>{if(current())onState(kind,data)};
  const applyResult=(entry,result)=>{
    if(!confirmed(result))throw new Error('The saved receiving result could not be confirmed.');
    if(sameSession()){entry.status='received';entry.result=copy(result)}
    state('received',result);
  };
  async function reconcile(){
    const entry=cached();if(!current()||!entry)return;
    if(entry.status==='received'&&confirmed(entry.result)){state('received',entry.result);return}
    const own=++generation;state('checking');
    try{
      const result=await request('/reconcile',entry.payload);
      if(!sameSession()||own!==generation)return;
      if(entry.status==='received'&&confirmed(entry.result))state('received',entry.result);
      else if(confirmed(result))applyResult(entry,result);
      else if(result?.status==='not_found'&&result.can_retry===false){entry.status='unknown';state('unknown')}
      else throw new Error('The saved receiving result could not be confirmed.');
    }catch(error){if(sameSession()&&own===generation){
      if(entry.status==='received'&&confirmed(entry.result))state('received',entry.result);
      else{entry.status='unknown';state('unknown',error.message)}
    }}
  }
  async function prepare(){
    if(!current())return;
    if(cached())return reconcile();
    const own=++generation;plan=null;state('preparing');
    try{
      const result=await request('/prepare',{business_id:origin.businessId,document_id:origin.documentId,
        draft_id:origin.draftId,expected_version:origin.version});
      if(!current()||own!==generation)return;
      if(result.received){
        if(!confirmed(result.received))throw new Error('The saved receiving result could not be confirmed.');
        state('received',result.received);return;
      }
      plan=copy(result);onPlan(plan);
    }catch(error){if(own===generation)state('rejected',error.message)}
  }
  async function submit(fields,explicitlyConfirmed){
    if(!current()||explicitlyConfirmed!==true)return;
    const existing=cached();
    if(existing){if(existing.status!=='pending')await reconcile();return}
    let payload;
    try{payload=receivingSubmission(plan,origin,fields,newKey())}
    catch(error){state('validation',error.message);return}
    const entry={payload:copy(payload),status:'pending'};
    attempts.set(cacheKey,entry);++generation;state('pending');
    try{
      const result=await request('',copy(entry.payload));
      if(!sameSession())return;
      applyResult(entry,result);
    }catch(error){
      if(!sameSession())return;
      if(entry.status==='received'&&confirmed(entry.result))state('received',entry.result);
      else if(error.definitive===true){
        if(cached()===entry)attempts.delete(cacheKey);
        plan=null;state('rejected',error.message);
      }else{entry.status='unknown';state('unknown',error.message)}
    }
  }
  return{prepare,submit,reconcile,destroy(){active=false;generation+=1}};
}

export async function mountReceiptReceiving({container,context,isCurrent,currentSession,onBlocked=()=>{}}){
  const root=document.createElement('section');root.className='riCard riReceiving';container.append(root);
  const current=()=>root.isConnected&&isCurrent();
  let controller;
  function checkButton(){
    const button=root.querySelector('[data-ri-check]');
    if(button)button.onclick=()=>controller.reconcile();
  }
  function showState(kind,data){
    onBlocked(['pending','checking','unknown','received'].includes(kind));
    if(kind==='validation'){
      const status=root.querySelector('[data-ri-receive-status]');if(status)status.textContent=data;
      return;
    }
    if(kind==='preparing'){root.innerHTML='<h3>Confirm physical receipt</h3><p>Checking the saved review and current stock locations…</p>';return}
    if(kind==='pending'||kind==='checking'){
      root.innerHTML='<h3>'+ (kind==='pending'?'Recording received stock…':'Checking the saved receiving result…')+'</h3>'+
        '<p>Closing this view does not cancel a request already sent. No payment or expense is being recorded.</p>';return;
    }
    if(kind==='received'){
      root.innerHTML='<h3>Stock receipt recorded</h3><p class="riNote">The saved receipt has already been received. No payment or expense was recorded.</p>'+
        '<ul>'+data.purchases.map(row=>'<li>Purchase #'+esc(row.purchase_id)+' · Inventory #'+esc(row.inventory_id)+'</li>').join('')+'</ul>'+
        '<p><a target="_blank" rel="noopener noreferrer" href="/api/procurement/purchase-documents/'+context.documentId+'/file?business_id='+context.businessId+'">Open the linked private original</a></p>';
      return;
    }
    if(kind==='unknown'){
      root.innerHTML='<h3>Receiving result needs checking</h3><p class="riNote">Stock may already have been received. Check the saved result before another attempt. This view keeps the original confirmation; it will not create another request.</p>'+
        (data?'<p>'+esc(data)+'</p>':'<p>No committed result is visible yet. An earlier request may still be in progress.</p>')+
        '<button class="riBtn secondary" data-ri-check type="button">Check saved result</button>';checkButton();return;
    }
    root.innerHTML='<h3>Receiving is not ready</h3><p>'+esc(data||'Refresh the saved review before confirming stock.')+'</p>'+
      '<button class="riBtn secondary" data-ri-prepare type="button">Check saved review again</button>';
    root.querySelector('[data-ri-prepare]').onclick=()=>controller.prepare();
  }
  function showPlan(plan){
    onBlocked(false);
    if(plan?.can_receive!==true){
      root.innerHTML='<h3>Resolve the receipt before receiving</h3><ul>'+ (plan.issues||['Receiving is unavailable']).map(issue=>
        '<li>'+esc(String(issue).replaceAll('_',' ').toLowerCase())+'</li>').join('')+'</ul>'+
        '<p>Stock remains unchanged. Correct the review or use the appropriate existing receiving workflow.</p>';return;
    }
    const locations=Array.isArray(plan.locations)?plan.locations:[];
    root.innerHTML='<h3>Confirm physical receipt</h3><p class="riNote">These quantities and costs come from your saved review. Confirm where the goods were received. This records stock only; it does not record payment or an expense.</p>'+
      '<form data-ri-receive-form class="riForm">'+(plan.items||[]).map(item=>'<div class="riRow" data-ri-stock="'+Number(item.inventory_id)+'">'+
        '<strong>'+esc(item.item)+'</strong><p>'+esc(item.purchase_quantity)+' '+esc(item.purchase_unit)+' · '+esc(peso(item.total_cost))+'</p>'+
        '<label>Received at<select data-ri-location required><option value="">Choose a storage location</option>'+locations.map(location=>
          '<option value="'+Number(location.id)+'"'+(Number(location.id)===Number(item.default_location_id)?' selected':'')+'>'+esc(location.name)+
          ' · '+esc(String(location.storage_condition||'').replaceAll('_',' '))+'</option>').join('')+'</select></label>'+
        '<div class="riGrid"><label>Observed expiry / best-before<input data-ri-expiry type="date"></label><label>Observed lot code<input data-ri-lot maxlength="90"></label></div>'+
        '<small>Leave expiry and lot blank if they were not observed on the goods.</small></div>').join('')+
        '<label><span><input data-ri-confirm type="checkbox" required> I confirm these quantities were physically received at the selected locations.</span></label>'+
        '<p data-ri-receive-status role="status"></p><button class="riBtn" type="submit">Confirm received stock</button></form>';
    root.querySelector('[data-ri-receive-form]').onsubmit=event=>{
      event.preventDefault();
      const fields=[...root.querySelectorAll('[data-ri-stock]')].map(row=>({inventory_id:Number(row.dataset.riStock),
        location_id:Number(row.querySelector('[data-ri-location]').value),
        expires_at:row.querySelector('[data-ri-expiry]').value||null,lot_code:row.querySelector('[data-ri-lot]').value}));
      void controller.submit(fields,root.querySelector('[data-ri-confirm]').checked);
    };
  }
  controller=createReceiptReceivingController({context,isCurrent:current,currentSession,onPlan:showPlan,onState:showState});
  await controller.prepare();
  return{destroy(){controller.destroy();root.remove()}};
}
