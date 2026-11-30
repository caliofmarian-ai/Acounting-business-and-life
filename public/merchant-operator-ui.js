/** Restricted staff surface. A PIN approves a reviewed quote; speech never authorizes it. */
(()=>{'use strict';
 const byId=id=>document.getElementById(id);
 const state={csrf:'',pair:'',session:null,products:[],orders:[],draft:null,clarification:null,source:'manual_counter',quote:null,approval:null,pending:null,unresolved:false,busy:false,epoch:0,recognition:null,locale:'en-PH'};
 const english=Object.fromEntries([...document.querySelectorAll('[data-i18n]')].map(el=>[el.dataset.i18n,el.textContent]));
 const copy={
  'en-PH':{...english,retry:'Retry same confirmation',noDraft:'No draft yet.',noOrders:'No recent orders.',noProducts:'No available products. Ask the Merchant owner to check Catalog.',chooseProduct:'Choose a product',chooseVariant:'Choose a variant',walkIn:'Walk-in customer',remove:'Remove',total:'Total',quotedUntil:'Quoted until',approvalUntil:'Confirm before',choosePin:'Choose your name and enter only your individual PIN.',active:'Shift active. You can use this Merchant’s Catalog and Orders.',ended:'Shift ended.',expired:'Your shift ended or changed. Start a new shift.',unavailable:'The staff action could not be completed. Please try again.',sessionCheck:'Unable to verify this shift. Reconnect before continuing.',added:'Item added to the draft. Check the current total before confirming.',quantityInvalid:'Use a whole quantity from 1 to 999.',optionsInvalid:'Choose the required product variant and options.',draftFull:'An order can contain up to 50 different product selections.',draftDiscarded:'Draft discarded. No confirmation was sent.',consentRequired:'Accept text processing before using AI or speech recognition.',instructionRequired:'Enter an order instruction.',speechUnavailable:'Speech recognition is unavailable. Type your instruction or use Catalog.',listening:'Listening. Speak close to your microphone.',speechReview:'Check the recognized words before preparing the draft.',speechStopped:'Microphone stopped.',readUnavailable:'Spoken readback is unavailable. Review the order on screen.',reviewDraft:'Review the draft and check the current total.',reviewQuote:'Review every item and the total, then enter your individual PIN to confirm.',quoteOnly:'Current price checked. Staff order creation is not enabled for this shift.',quoteChanged:'The quote expired or Catalog changed. No order was created. Check the current total again.',pinInvalid:'Enter your individual 6–10 digit PIN.',pinRejected:'Incorrect individual PIN. Retry the same confirmation.',pinLocked:'Too many PIN attempts. Wait before retrying the same confirmation.',saved:'Order saved',recovered:'Existing order found',refreshed:'Orders refreshed.',noTeam:'No active order operators are available.',pendingLeave:'The order result is not confirmed. Retry this same confirmation before leaving.',unknownStatus:'Status unavailable'},
  'fil-PH':{
   clarificationTitle:'Kailangang linawin ang pagbabago sa order',
   clarificationHelp:'Sabihin muli kung aling item at ilang piraso ang babaguhin. Maaari mo ring baguhin mismo ang draft o panatilihin ang mga nakalistang item para masuri ang kabuuan.',
   keepItems:'Panatilihin ang mga nakalistang item',
   staffTerminal:'Terminal ng kawani',language:'Wika',ownerWarning:'Mag-sign out muna sa account ng may-ari bago gamitin ang terminal. Hindi pinoprotektahan ng PIN ng kawani ang buong account ng may-ari.',startTitle:'Magsimula ng shift',startIntro:'Gamitin ang isang-gamit na link mula sa may-ari. Piliin ang iyong pangalan at ilagay ang sarili mong PIN.',pairCode:'Pribadong pairing code',findTeam:'Hanapin ang aking team',yourName:'Iyong pangalan',yourPin:'Sarili mong PIN',startShift:'Simulan ang shift',scope:'Catalog at Orders ng Merchant · Sariling shift',endShift:'Tapusin ang shift',newOrder:'Bagong order sa counter',customerName:'Pangalan ng customer (opsyonal)',product:'Produkto',variant:'Variant',quantity:'Dami',addItem:'Idagdag sa draft',aiTitle:'Sabihin o i-type ang order',aiIntro:'Ikaw ang kumokontrol sa mikropono. Suriin ang mga salita bago ipadala sa AI. Hindi nagpapatunay ng pagkakakilanlan ang boses.',consent:'Pumapayag akong ipadala ang tekstong ito sa AI para ihanda ang order.',instruction:'Sinabi o na-type na tagubilin',speak:'Magsalita',stopMic:'Ihinto ang mikropono',prepare:'Ihanda ang draft',draftTitle:'Draft ng order',checkTotal:'Suriin ang kasalukuyang kabuuan',discard:'Burahin ang draft',draftSafety:'Ang draft ay hindi lumilikha ng order, nagrereserba ng stock, o nagtatala ng bayad.',reviewTitle:'Suriin bago kumpirmahin',readBack:'Basahin nang malakas ang order',cashTerms:'Pickup · Cash · Hindi pa bayad. Ang pagkumpirma ay lilikha ng order at magrereserba ng stock. Hiwalay na itinatala ng awtorisadong account ang bayad.',confirmPin:'Ilagay muli ang sarili mong PIN',confirm:'Kumpirmahin ang order na hindi pa bayad',retry:'Ulitin ang parehong pagkumpirma',uncertain:'Hindi pa tiyak ang resulta. Panatilihing bukas ang screen at ulitin ang parehong pagkumpirma. Maaaring madoble ang order kung gagawa ng bagong draft.',latestOrders:'Mga pinakabagong order',refreshOrders:'I-refresh ang mga order',noDraft:'Wala pang draft.',noOrders:'Walang kamakailang order.',noProducts:'Walang available na produkto. Ipasuri ang Catalog sa may-ari.',chooseProduct:'Pumili ng produkto',chooseVariant:'Pumili ng variant',walkIn:'Walk-in na customer',remove:'Alisin',total:'Kabuuan',quotedUntil:'Presyo hanggang',approvalUntil:'Kumpirmahin bago',choosePin:'Piliin ang iyong pangalan at ilagay lamang ang sarili mong PIN.',active:'Aktibo ang shift. Maaari mong gamitin ang Catalog at Orders ng Merchant na ito.',ended:'Natapos ang shift.',expired:'Natapos o nagbago ang iyong shift. Magsimula ng bagong shift.',unavailable:'Hindi makumpleto ang aksiyon. Pakisubukang muli.',sessionCheck:'Hindi ma-verify ang shift. Kumonekta muli bago magpatuloy.',added:'Naidagdag sa draft. Suriin ang kasalukuyang kabuuan bago kumpirmahin.',quantityInvalid:'Gumamit ng buong bilang mula 1 hanggang 999.',optionsInvalid:'Piliin ang kinakailangang variant at mga opsyon.',draftFull:'Hanggang 50 magkaibang pagpili ng produkto ang maaari sa isang order.',draftDiscarded:'Nabura ang draft. Walang ipinadalang pagkumpirma.',consentRequired:'Pumayag muna sa pagproseso ng teksto bago gumamit ng AI o pagkilala sa boses.',instructionRequired:'Maglagay ng tagubilin para sa order.',speechUnavailable:'Hindi magagamit ang pagkilala sa boses. I-type ang tagubilin o gamitin ang Catalog.',listening:'Nakikinig. Magsalita malapit sa mikropono.',speechReview:'Suriin ang mga nakilalang salita bago ihanda ang draft.',speechStopped:'Naihinto ang mikropono.',readUnavailable:'Hindi magagamit ang pagbasa nang malakas. Suriin ang order sa screen.',reviewDraft:'Suriin ang draft at ang kasalukuyang kabuuan.',reviewQuote:'Suriin ang bawat item at kabuuan. Ilagay ang sarili mong PIN para kumpirmahin.',quoteOnly:'Nasuri ang presyo. Hindi pa pinagana ang paglikha ng order para sa shift na ito.',quoteChanged:'Nag-expire ang presyo o nagbago ang Catalog. Walang nalikhang order. Suriin muli ang kabuuan.',pinInvalid:'Ilagay ang sarili mong PIN na may 6–10 digit.',pinRejected:'Mali ang sariling PIN. Ulitin ang parehong pagkumpirma.',pinLocked:'Masyadong maraming pagsubok ng PIN. Maghintay bago ulitin ang parehong pagkumpirma.',saved:'Nai-save ang order',recovered:'Nahanap ang naunang order',refreshed:'Na-refresh ang mga order.',noTeam:'Walang aktibong operator para sa order.',pendingLeave:'Hindi pa tiyak ang resulta ng order. Ulitin ang parehong pagkumpirma bago umalis.',unresolved:'Hindi pa tiyak ang resulta ng naunang order bago natapos ang shift. Suriin ang Orders kasama ang may-ari bago muling ilagay ang order.',checkedWithOwner:'Nasuri ko na ang naunang order kasama ang may-ari',reconnect:'Kumonekta muli sa aking shift',unknownStatus:'Hindi makuha ang status'}
 };
 const statuses={awaiting_payment:['Awaiting payment','Naghihintay ng bayad'],awaiting_customer_presence:['Awaiting customer presence','Naghihintay sa customer'],accepted:['Accepted','Tinanggap'],preparing:['Preparing','Inihahanda'],ready:['Ready','Handa na'],handoff_to_delivery:['Handed to delivery','Naipasa sa delivery'],completed:['Completed','Nakumpleto'],cancelled:['Cancelled','Kinansela'],unpaid:['Unpaid','Hindi pa bayad'],paid:['Paid','Bayad na'],partial:['Partly paid','Bahagyang bayad'],refunded:['Refunded','Naibalik ang bayad']};
 const t=key=>copy[state.locale][key]||copy['en-PH'][key]||key;
 const statusLabel=value=>statuses[value]?.[state.locale==='fil-PH'?1:0]||t('unknownStatus');
 const h=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const amount=x=>new Intl.NumberFormat(state.locale,{style:'currency',currency:'PHP'}).format(Number(x||0));
 const show=(id,visible)=>byId(id).classList.toggle('hidden',!visible);
 const renderMessage=()=>{byId('status').textContent=String(state.notice?.()||'').slice(0,360)};
 function message(value){
  const key=typeof value==='function'?null:Object.keys(copy[state.locale]).find(key=>t(key)===String(value||''));
  state.notice=typeof value==='function'?value:key?()=>t(key):()=>String(value||'');renderMessage();
 }
 const positive=x=>Number.isSafeInteger(Number(x))&&Number(x)>0;
 const uuid=x=>typeof x==='string'&&/^[0-9a-f-]{36}$/i.test(x);
 const ticket=()=>({epoch:state.epoch,session:state.session,csrf:state.csrf});
 const current=x=>Boolean(x?.session&&x.epoch===state.epoch&&x.session===state.session);
 const sameSession=(a,b)=>a?.active===true&&b?.active===true&&a.session_id===b.session_id&&a.business_id===b.business_id&&a.operator?.id===b.operator?.id;
 const stale=()=>Object.assign(new Error(t('expired')),{stale:true});
 function stopMic(){const rec=state.recognition;state.recognition=null;if(rec){rec.onresult=null;rec.onerror=null;rec.onend=null;try{rec.abort()}catch{}}show('stopMicrophone',false);show('microphone',true)}
 function clearQuote(){state.quote=null;state.approval=null;byId('confirmationPin').value='';byId('review').replaceChildren();byId('quoteExpiry').textContent='';show('reviewPanel',false);show('uncertainWarning',false)}
 function resetDraft(){stopMic();window.speechSynthesis?.cancel();state.draft=null;state.clarification=null;state.pending=null;state.source='manual_counter';clearQuote();byId('customerName').value='';byId('transcript').value='';renderDraft();controls()}
 function clearPrivate(){
  state.unresolved=state.unresolved||Boolean(state.pending);state.epoch++;state.csrf='';state.session=null;state.products=[];state.orders=[];state.pair='';resetDraft();message('');
  for(const id of ['catalog','orders','operatorName','manualProduct','manualVariant','manualOptions','operatorChoice'])byId(id).replaceChildren();
  for(const id of ['operatorPin','pairCode','confirmationPin'])byId(id).value='';
  byId('aiConsent').checked=false;show('shiftLogin',false);show('ownerWarning',false);show('workPanel',false);show('pairPanel',true);show('aiPanel',false);show('reconnectShift',false);show('handoffWarning',state.unresolved);controls();
 }
 function controls(){
  const locked=state.busy||Boolean(state.pending)||state.unresolved||!state.session;
  for(const id of ['customerName','manualProduct','manualVariant','manualQuantity','addItem','prepare','microphone','aiConsent','transcript','discard'])byId(id).disabled=locked;
  for(const input of byId('manualOptions').querySelectorAll('input'))input.disabled=locked;
  for(const button of byId('draft').querySelectorAll('button'))button.disabled=locked;
  byId('keepItems').disabled=locked||!state.draft?.lines?.length;
  byId('quote').disabled=locked||Boolean(state.clarification)||!state.draft?.lines?.length;byId('endShift').disabled=state.busy||Boolean(state.pending);
  byId('refreshOrders').disabled=state.busy;byId('confirmButton').disabled=state.busy||!state.approval;byId('confirmationPin').disabled=state.busy;byId('confirmButton').textContent=t(state.pending?'retry':'confirm');
 }
 async function api(path,{method='GET',data=null,auth=null}={}){
  const headers={Accept:'application/json','Content-Type':'application/json'};if(auth&&method!=='GET')headers['x-team-csrf-token']=auth.csrf;
  const r=await fetch(path,{method,headers,credentials:'same-origin',cache:'no-store',body:data==null?undefined:JSON.stringify(data),signal:AbortSignal.timeout(25000)});
  let result;try{result=await r.json()}catch{throw new Error(t('unavailable'))}
  if(!r.ok){const error=new Error(result.error||t('unavailable'));Object.assign(error,{code:result.code||'',status:r.status,data:result});throw error}
  if(!result||typeof result!=='object'||Array.isArray(result))throw new Error(t('unavailable'));return result;
 }
 function validSession(s){return s?.active===true&&positive(s.business_id)&&uuid(s.session_id)&&uuid(s.operator?.id)&&typeof s.operator.name==='string'&&/^[a-f0-9]{48}$/.test(s.draft_session_id)&&/^[a-f0-9]{64}$/.test(s.csrf_token)}
 function handleError(err,x=null){
  if(err.stale||x&&!current(x))return;
  if(err.status===401||err.code==='OPERATOR_OWNER_SESSION'){
   // Retain an initial pairing fragment; clear all data from an active shift.
   if(state.session||state.pending)clearPrivate();show('workPanel',false);show('pairPanel',true);show('ownerWarning',err.code==='OPERATOR_OWNER_SESSION');message(t(err.code==='OPERATOR_OWNER_SESSION'?'ownerWarning':'expired'));return;
  }message(t('unavailable'));
 }
 async function verifyCurrent(x){
  if(!current(x))throw stale();let next;
  try{next=await api('/api/orders/operator/session')}catch(err){if(current(x)){show('workPanel',false);handleError(err,x);if(state.session){show('reconnectShift',true);message(t('sessionCheck'))}}throw err}
  if(!current(x))throw stale();if(!validSession(next)||!sameSession(next,x.session)){clearPrivate();message(t('expired'));throw stale()}
  state.csrf=next.csrf_token;state.session.capabilities=next.capabilities;show('aiPanel',next.capabilities?.ai_draft===true);show('workPanel',!document.hidden);show('reconnectShift',false);return next;
 }
 async function loadSession(){
  const epoch=state.epoch;
  try{const session=await api('/api/orders/operator/session');if(epoch!==state.epoch)return;if(!validSession(session))throw new Error(t('unavailable'));
   if(state.session&&!sameSession(session,state.session)){clearPrivate();return loadSession()}
   state.session=session;state.csrf=session.csrf_token;show('ownerWarning',false);show('pairPanel',false);show('workPanel',!document.hidden);show('aiPanel',session.capabilities?.ai_draft===true);byId('operatorName').textContent=session.operator.name;controls();
   const x=ticket();await Promise.all([loadCatalog(x),loadOrders(x)]);if(current(x))message(t('active'));
  }catch(err){if(epoch===state.epoch){handleError(err);if(err.status!==401&&!state.session)show('pairPanel',true)}}
 }
 async function loadCatalog(x=ticket()){
  if(!current(x))return;const data=await api('/api/orders/operator/catalog');await verifyCurrent(x);if(!current(x))return;
  if(data.business_id!==x.session.business_id||data.operator_id!==x.session.operator.id||!Array.isArray(data.products))throw new Error(t('unavailable'));
  state.products=data.products.filter(p=>positive(p.id)&&p.available===true&&p.active!==false).slice(0,500);
  byId('manualProduct').innerHTML=`<option value="">${h(t('chooseProduct'))}</option>`+state.products.map((p,i)=>`<option value="${i}">${h(p.name)} · ${h(amount(p.selling_price))}</option>`).join('');
  byId('catalog').textContent=state.products.length?'':t('noProducts');renderOptions();controls();
 }
 function renderOrders(){byId('orders').innerHTML=state.orders.length?state.orders.slice(0,30).map(o=>`<div class="item"><div><strong>${h(o.order_number)}</strong><small>${h(statusLabel(o.order_status))} · ${h(statusLabel(o.payment_status))}</small></div><span>${h(amount(o.total))}</span></div>`).join(''):`<p>${h(t('noOrders'))}</p>`}
 async function loadOrders(x=ticket()){
  if(!current(x))return;const data=await api('/api/orders/operator/orders');await verifyCurrent(x);if(!current(x))return;
  if(data.business_id!==x.session.business_id||!Array.isArray(data.orders))throw new Error(t('unavailable'));state.orders=data.orders;renderOrders();
 }
 const selectedProduct=()=>byId('manualProduct').value===''?null:state.products[Number(byId('manualProduct').value)];
 const variantName=v=>(v.option_values||[]).map(o=>o.value_label).filter(Boolean).join(' / ')||v.variant_key||String(v.id);
 function renderOptions(){
  const p=selectedProduct();show('variantLabel',Boolean(p?.variant_mode));byId('manualVariant').innerHTML=`<option value="">${h(t('chooseVariant'))}</option>`+(p?.variants||[]).filter(v=>v.in_stock).map(v=>`<option value="${Number(v.id)}">${h(variantName(v))} · ${h(amount(v.price_override??p.selling_price))}</option>`).join('');
  byId('manualOptions').innerHTML=(p?.modifier_groups||[]).map(g=>`<fieldset><legend>${h(g.name)} (${Number(g.min_select)}–${Number(g.max_select)})</legend>${(g.options||[]).map(o=>`<label class="inline"><input type="checkbox" value="${Number(o.id)}" data-group="${Number(g.id)}"><span>${h(o.name)} · +${h(amount(o.price_delta))}</span></label>`).join('')}</fieldset>`).join('');controls();
 }
 function lineOptions(line){const p=state.products.find(p=>p.source_kind===line.source_kind&&Number(p.id)===line.product_id),v=(p?.variants||[]).find(v=>Number(v.id)===line.variant_id);const names=(p?.modifier_groups||[]).flatMap(g=>g.options||[]).filter(o=>(line.modifier_option_ids||[]).includes(Number(o.id))).map(o=>o.name);return[v?variantName(v):line.variant_name,...(names.length?names:line.modifier_names||[])].filter(Boolean).join(' · ')}
 function renderDraft(){
  show('clarificationPanel',Boolean(state.clarification));
  byId('clarificationQuestion').textContent=state.clarification?.question||'';
  const lines=state.draft?.lines||[];byId('draft').innerHTML=lines.length?lines.map((p,i)=>`<div class="item"><div><strong>${Number(p.quantity)} × ${h(p.name)}</strong><small>${h(lineOptions(p))}</small></div><button type="button" class="muted remove" data-remove="${i}" aria-label="${h(t('remove')+' '+p.name)}">${h(t('remove'))}</button></div>`).join(''):`<p>${h(t('noDraft'))}</p>`;controls()}
 function renderReview(){
  if(!state.quote)return;const q=state.quote.quote;
  byId('review').innerHTML=`<p><strong>${h(q.customer_name||t('walkIn'))}</strong></p>`+q.line_items.map(p=>`<div class="item"><div><strong>${p.quantity} × ${h(p.name)}</strong><small>${h(lineOptions(p))}</small></div><span>${h(amount(p.line_total_centavos/100))}</span></div>`).join('')+`<div class="total"><span>${h(t('total'))}</span><span>${h(amount(q.total_centavos/100))}</span></div>`;
  const expiry=state.approval?.expires_at||q.expires_at;byId('quoteExpiry').textContent=`${t(state.approval?'approvalUntil':'quotedUntil')}: ${new Date(expiry).toLocaleTimeString(state.locale,{hour:'2-digit',minute:'2-digit',second:'2-digit'})}`;
  show('reviewPanel',true);show('confirmOrder',Boolean(state.approval));show('uncertainWarning',Boolean(state.pending));controls();
 }
 // Compare the cashier's selections, ignoring refreshed Catalog prices and server-only draft metadata.
 function selections(draft){
  return (draft?.lines||[]).map(line=>lineKey(line)+'='+line.quantity).sort().join('|');
 }
 const lineKey=l=>`${l.source_kind}:${l.product_id}:${l.variant_id||0}:${[...l.modifier_option_ids].sort((a,b)=>a-b).join(',')}`;
 byId('manualProduct').onchange=renderOptions;
 byId('customerName').oninput=()=>{if(state.pending||state.busy)return;if(state.draft)state.draft.customer_name=byId('customerName').value.trim().slice(0,120);clearQuote()};
 byId('customerName').onchange=()=>{
  if(state.busy||state.pending||state.clarification?.reason!=='CUSTOMER_UNCLEAR')return;
  const name=byId('customerName').value.trim().slice(0,120);
  if(name.length<2||name===state.clarification.customerName)return;
  state.clarification=null;clearQuote();renderDraft();message(t('reviewDraft'));
 };
 byId('manualItem').onsubmit=e=>{
  e.preventDefault();if(state.busy||state.pending||state.unresolved||!state.session)return;const p=selectedProduct(),quantity=Number(byId('manualQuantity').value);
  if(!Number.isInteger(quantity)||quantity<1||quantity>999){message(t('quantityInvalid'));return}
  const variant=p?.variant_mode?(p.variants||[]).find(v=>v.in_stock&&Number(v.id)===Number(byId('manualVariant').value)):null,selected=[...byId('manualOptions').querySelectorAll('input:checked')].map(o=>Number(o.value));
  if(!p||p.variant_mode&&!variant||(p.modifier_groups||[]).some(g=>{const n=(g.options||[]).filter(o=>selected.includes(Number(o.id))).length;return n<g.min_select||n>g.max_select})){message(t('optionsInvalid'));return}
  const line={source_kind:p.source_kind,product_id:Number(p.id),name:p.name,quantity,variant_id:variant?Number(variant.id):null,modifier_option_ids:selected.sort((a,b)=>a-b)};
  const draft=state.draft||{status:'unposted_draft',business_id:state.session.business_id,session_id:state.session.draft_session_id,customer_name:byId('customerName').value.trim().slice(0,120),lines:[]},existing=draft.lines.find(l=>lineKey(l)===lineKey(line));
  if(existing&&existing.quantity+quantity>999){message(t('quantityInvalid'));return}if(!existing&&draft.lines.length>=50){message(t('draftFull'));return}
  if(existing)existing.quantity+=quantity;else draft.lines.push(line);state.draft=draft;state.clarification=null;state.source='manual_counter';clearQuote();renderDraft();message(t('added'));
 };
 byId('draft').onclick=e=>{const button=e.target.closest?.('[data-remove]');if(!button||state.busy||state.pending||!state.draft)return;state.draft.lines.splice(Number(button.dataset.remove),1);state.clarification=null;state.source='manual_counter';clearQuote();renderDraft();message(t('reviewDraft'))};
 byId('pairLookup').onsubmit=async e=>{
  e.preventDefault();if(state.busy)return;state.busy=true;controls();const epoch=state.epoch;
  try{const code=byId('pairCode').value.trim(),found=await api('/api/orders/operator/pair/operators',{method:'POST',data:{pair_code:code}});if(epoch!==state.epoch)return;const names=found.operators||[];if(!names.length)throw new Error(t('noTeam'));
   state.pair=code;byId('operatorChoice').innerHTML=names.map(o=>`<option value="${h(o.id)}">${h(o.name)}</option>`).join('');show('shiftLogin',true);message(t('choosePin'));
  }catch(err){if(epoch===state.epoch){show('shiftLogin',false);handleError(err)}}finally{state.busy=false;controls()}
 };
 byId('shiftLogin').onsubmit=async e=>{
  e.preventDefault();if(state.busy)return;state.busy=true;controls();
  try{await api('/api/orders/operator/pair/start',{method:'POST',data:{pair_code:state.pair,operator_id:byId('operatorChoice').value,pin:byId('operatorPin').value}});clearPrivate();await loadSession()}
  catch(err){handleError(err)}finally{byId('operatorPin').value='';state.busy=false;controls()}
 };
 byId('endShift').onclick=async()=>{
  if(state.busy||state.pending||!state.session)return;const x=ticket();state.busy=true;controls();stopMic();window.speechSynthesis?.cancel();
  try{await api('/api/orders/operator/logout',{method:'POST',data:{},auth:x});if(current(x)){clearPrivate();message(t('ended'))}}catch(err){handleError(err,x)}finally{state.busy=false;controls()}
 };
 byId('refreshOrders').onclick=async()=>{if(state.busy)return;const x=ticket();try{await loadOrders(x);if(current(x))message(t('refreshed'))}catch(err){handleError(err,x)}};
 byId('microphone').onclick=()=>{
  if(state.busy||state.pending||state.unresolved||!state.session)return;if(!byId('aiConsent').checked){message(t('consentRequired'));return}
  const Recognition=window.SpeechRecognition||window.webkitSpeechRecognition;if(!Recognition){message(t('speechUnavailable'));return}
  stopMic();const x=ticket(),rec=new Recognition();rec.lang=state.locale;rec.interimResults=false;rec.maxAlternatives=1;
  rec.onresult=event=>{if(!current(x)||document.hidden||!byId('aiConsent').checked)return;byId('transcript').value=String(event.results?.[0]?.[0]?.transcript||'').slice(0,1200);message(t('speechReview'))};
  rec.onerror=()=>{if(current(x))message(t('speechUnavailable'))};rec.onend=()=>{if(state.recognition===rec){state.recognition=null;show('stopMicrophone',false);show('microphone',true)}};
  state.recognition=rec;try{rec.start();show('stopMicrophone',true);show('microphone',false);message(t('listening'))}catch{stopMic();message(t('speechUnavailable'))}
 };
 byId('stopMicrophone').onclick=()=>{stopMic();message(t('speechStopped'))};byId('aiConsent').onchange=()=>{if(!byId('aiConsent').checked)stopMic()};
 byId('keepItems').onclick=()=>{
  if(state.busy||state.pending||state.unresolved||!state.session||!state.clarification||!state.draft?.lines?.length)return;
  state.clarification=null;clearQuote();renderDraft();message(t('reviewDraft'));
 };
 byId('discard').onclick=()=>{if(state.busy||state.pending)return;resetDraft();message(t('draftDiscarded'))};
 byId('prepare').onclick=async()=>{
  if(state.busy||state.pending||state.unresolved||!state.session)return;if(!byId('aiConsent').checked){message(t('consentRequired'));return}const transcript=byId('transcript').value.trim();if(!transcript){message(t('instructionRequired'));return}
  const x=ticket();state.busy=true;stopMic();controls();
  try{await verifyCurrent(x);const data=await api('/api/orders/operator/voice/turn',{method:'POST',auth:x,data:{transcript,consent:true,previous_draft:state.draft}});await verifyCurrent(x);if(!current(x))return;
   if(data.operator_id!==x.session.operator.id||data.draft?.business_id!==x.session.business_id||data.draft?.session_id!==x.session.draft_session_id||!Array.isArray(data.draft.lines))throw new Error(t('unavailable'));
   if(typeof data.needs_clarification!=='boolean')throw new Error(t('unavailable'));
   if(data.needs_clarification){
    state.clarification={question:String(data.question||''),reason:data.reason,customerName:data.draft.customer_name||''};
   }else if(state.clarification){
    const changed=state.clarification.reason==='CUSTOMER_UNCLEAR'
     ? data.draft.customer_name!==state.clarification.customerName
     : selections(data.draft)!==selections(state.draft);
    const cleared=state.draft?.lines?.length>0&&!data.draft.lines.length;
    if(changed||cleared)state.clarification=null;
   }
   if(!state.clarification)state.source='voice';
   state.draft=data.draft;byId('customerName').value=data.draft.customer_name||'';
   clearQuote();renderDraft();message(t(state.clarification?'clarificationTitle':'reviewDraft'));
  }catch(err){handleError(err,x)}finally{state.busy=false;controls()}
 };
 function checkedQuote(result,x){
  const q=result.quote;
  if(result.operator_id!==x.session.operator.id||result.creates_orders!==false||result.stock_reserved!==false||typeof result.signature!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(result.signature)||q?.business_id!==x.session.business_id||q.session_id!==x.session.draft_session_id||q.currency_code!=='PHP'||q.payment_status!=='unpaid'||q.payment_method!=='cash'||q.fulfilment_method!=='pickup'||!Array.isArray(q.line_items)||!q.line_items.length||q.line_items.length>50||!Number.isFinite(Date.parse(q.expires_at))||Date.parse(q.expires_at)<=Date.now()||!Number.isSafeInteger(q.total_centavos)||q.total_centavos<0||q.total_centavos!==q.subtotal_centavos||q.delivery_fee_centavos!==0||q.line_items.some(l=>!Number.isSafeInteger(l.quantity)||l.quantity<1||!Number.isSafeInteger(l.line_total_centavos)||l.line_total_centavos<0||l.line_total_centavos!==l.quantity*l.unit_price_centavos)||q.line_items.reduce((sum,l)=>sum+l.line_total_centavos,0)!==q.total_centavos)throw new Error(t('unavailable'));
  return{quote:q,signature:result.signature};
 }
 const bound=(r,p)=>r&&r.business_id===p.business_id&&r.operator_id===p.operator_id&&r.terminal_session_id===p.terminal_session_id&&r.request_key===p.request_key&&r.quote_hash===p.quote_hash;
 byId('quote').onclick=async()=>{
  if(state.busy||state.pending||state.unresolved||state.clarification||!state.draft?.lines?.length)return;const x=ticket();state.busy=true;stopMic();clearQuote();controls();
  try{await verifyCurrent(x);const result=await api(state.source==='voice'?'/api/orders/operator/voice/quote':'/api/orders/operator/quote',{method:'POST',auth:x,data:{draft:state.draft,...(state.source==='voice'?{consent:byId('aiConsent').checked}:{})}});await verifyCurrent(x);const signed=checkedQuote(result,x);
   const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(signed.quote)+'.'+signed.signature))),b=>b.toString(16).padStart(2,'0')).join('');if(!current(x))return;state.quote=signed;
   if(x.session.capabilities?.order_create===true){const key='staff_'+crypto.randomUUID().replaceAll('-',''),expected={business_id:x.session.business_id,operator_id:x.session.operator.id,terminal_session_id:x.session.session_id,request_key:key,quote_hash:hash};
    const approval=await api('/api/orders/operator/approval',{method:'POST',auth:x,data:{signed_quote:signed,request_key:key}});await verifyCurrent(x);
    if(!bound(approval,expected)||!uuid(approval.challenge_id)||!Number.isFinite(Date.parse(approval.expires_at))||Date.parse(approval.expires_at)>Date.parse(signed.quote.expires_at))throw new Error(t('unavailable'));state.approval={...approval,...expected};
   }renderReview();message(t(state.approval?'reviewQuote':'quoteOnly'));
  }catch(err){if(current(x)){clearQuote();handleError(err,x)}}finally{state.busy=false;controls()}
 };
 byId('confirmOrder').onsubmit=async e=>{
  e.preventDefault();if(state.busy||!state.approval||!state.quote)return;const pin=byId('confirmationPin').value;byId('confirmationPin').value='';if(!state.pending&&!/^\d{6,10}$/.test(pin)){message(t('pinInvalid'));return}const x=ticket();state.busy=true;controls();
  try{await verifyCurrent(x);
   // Retain the original payload before sending; unknown results never mint a new key.
   if(!state.pending)state.pending={...state.approval,signed_quote:state.quote};const pending=state.pending;renderReview();
   const result=await api('/api/orders/operator/confirm',{method:'POST',auth:x,data:{signed_quote:pending.signed_quote,request_key:pending.request_key,challenge_id:pending.challenge_id,operator_confirmed:true,pin}});
   if(!bound(result,pending)||!positive(result.order_id)||typeof result.order_number!=='string'||!result.order_number||typeof result.replayed!=='boolean'||typeof result.order_status!=='string'||typeof result.payment_status!=='string'||result.currency_code!=='PHP'||!Number.isFinite(Number(result.total))||Number(result.total)<0||!result.replayed&&Math.round(Number(result.total)*100)!==pending.signed_quote.quote.total_centavos)throw new Error(t('uncertain'));
   await verifyCurrent(x);if(!current(x)||state.pending!==pending)return;
   const confirmed=()=>`${t(result.replayed?'recovered':'saved')}: ${result.order_number} · ${statusLabel(result.order_status)} · ${statusLabel(result.payment_status)} · ${amount(result.total)}`;
   resetDraft();message(confirmed);
   // A list refresh cannot turn an acknowledged durable order into an uncertain result.
   try{await loadOrders(x)}catch(refreshError){if(refreshError.status===401||refreshError.code==='OPERATOR_OWNER_SESSION')handleError(refreshError,x)}if(current(x))message(confirmed);
  }catch(err){
   if(!current(x)||err.stale)return;if(err.status===401||err.code==='OPERATOR_OWNER_SESSION'){handleError(err,x);return}
   if(state.pending&&err.data?.order_created===false&&bound(err.data,state.pending)){state.pending=null;clearQuote();message(t('quoteChanged'))}
   else if(state.pending){show('uncertainWarning',true);message(t(err.code==='STAFF_PIN_REJECTED'?'pinRejected':err.code==='STAFF_PIN_LOCKED'?'pinLocked':'uncertain'))}else handleError(err,x);
  }finally{byId('confirmationPin').value='';state.busy=false;controls()}
 };
 byId('readBack').onclick=()=>{
  if(!state.quote||!window.speechSynthesis||!window.SpeechSynthesisUtterance){message(t('readUnavailable'));return}window.speechSynthesis.cancel();const q=state.quote.quote,words=[q.customer_name||t('walkIn'),...q.line_items.map(l=>`${l.quantity} ${l.name}. ${lineOptions(l)}`),`${t('total')}: ${amount(q.total_centavos/100)}`,t('cashTerms')].join('. ');const speech=new window.SpeechSynthesisUtterance(words);speech.lang=state.locale;window.speechSynthesis.speak(speech);
 };
 byId('language').onchange=()=>{stopMic();window.speechSynthesis?.cancel();state.locale=byId('language').value==='fil-PH'?'fil-PH':'en-PH';document.documentElement.lang=state.locale;for(const el of document.querySelectorAll('[data-i18n]'))el.textContent=t(el.dataset.i18n);renderDraft();renderReview();if(state.session)renderOrders();renderMessage();controls()};
 async function recheck(){if(state.busy||document.hidden)return;if(!state.session){await loadSession();return}const x=ticket();try{await verifyCurrent(x);controls()}catch(err){handleError(err,x)}}
 byId('reconnectShift').onclick=()=>void recheck();byId('resumeAfterReview').onclick=()=>{if(state.busy||state.pending)return;state.unresolved=false;show('handoffWarning',false);controls()};
 document.addEventListener('visibilitychange',()=>{if(document.hidden){stopMic();window.speechSynthesis?.cancel();byId('confirmationPin').value='';byId('operatorPin').value='';show('workPanel',false)}else void recheck()});
 window.addEventListener('focus',()=>void recheck());window.addEventListener('beforeunload',e=>{if(state.pending||state.unresolved){e.preventDefault();e.returnValue=t('pendingLeave')}});
 window.addEventListener('pagehide',()=>clearPrivate());window.addEventListener('pageshow',e=>{if(e.persisted)void loadSession()});setInterval(()=>void recheck(),30000);
 // Pairing codes exist only in the URL fragment, then are removed from history.
 try{const code=new URLSearchParams(location.hash.slice(1)).get('pair');if(code)byId('pairCode').value=code;history.replaceState(null,'',location.pathname)}catch{}
 renderDraft();void loadSession();
})();
