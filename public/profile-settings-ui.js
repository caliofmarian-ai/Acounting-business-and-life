let settingsData=null,settingsWorkspace=null,settingsMode='profile',profileSettingsView='home',accountMoneyReturn='account',selectedSettingsRole='',selectedSettingsBusinessId=null,editingFinancialAccountId=null;
let settingsOpenContext=null,settingsViewRevision=0,settingsReadGeneration=0,settingsSearchGeneration=0;
let settingsMoneyActor=null,settingsMoneySequence=0;
const settingsMoneyIntents=new Map();
const settingsMoneyReviews=new Set();
const stoken=()=>window.ABLSession?.authenticated()?'cookie-session':'';
const sh=v=>String(v??'').replace(/[&<>'"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[c]));
const snice=v=>String(v||'').replaceAll('_',' ').replace(/\b\w/g,c=>c.toUpperCase());
const smoney=v=>new Intl.NumberFormat('en-PH',{style:'currency',currency:'PHP'}).format(Number(v)||0);
const ROLE_LABELS={customer:'Customer',merchant:'Merchant',supplier:'Supplier',courier:'Delivery',service_provider:'Local Services'};
const BUSINESS_ROLES=new Set(['merchant','supplier']);
const SETTINGS_COMPATIBILITY_COPY=Object.freeze({drawer:'Account & profile settings',account_identity:'One external financial identity for this account',shared:'Shared across profiles',direct_payment:'Direct payment remains available even with Balance = 0',raw_card:'Raw card details are never stored here.',legacy_destination:'legacy profile financial destination'});
const ROLE_MONEY_COPY={
  customer:'Personal purchases, payments, refunds and optional personal money tracking. This is not business accounting.',
  merchant:'Business accounting, marketplace receipts, receivables, procurement payments and business payout settings.',
  supplier:'B2B Supplier income, Merchant receivables, production costs, fulfilment costs and payout settings.',
  courier:'Delivery earnings, pending/paid settlement, work expenses and payout destination.',
  service_provider:'Service-job income, receivables, work expenses and payout settings.'
};
const PROFILE_SETTINGS_COPY={
  customer:{title:'Customer settings',intro:'Personal shopping, delivery and privacy preferences for this Customer profile.',identity:'Customer identity and preferences'},
  merchant:{title:'Merchant settings',intro:'Business identity, operations and finance preferences for this Merchant workspace.',identity:'Business identity and workspace'},
  supplier:{title:'Supplier settings',intro:'Catalog, fulfilment and business preferences for this Supplier workspace.',identity:'Supplier identity and workspace'},
  courier:{title:'Delivery settings',intro:'Vehicle, availability, territory and earnings preferences for this Delivery profile.',identity:'Delivery identity and eligibility'},
  service_provider:{title:'Local Services settings',intro:'Public presentation, service area and work preferences for this Local Services profile.',identity:'Public service identity'}
};
function settingsAuthority(){
  const state=window.BusinessLifeShell?.getProfileState?.()||window.BusinessLifeProfileState||{};
  const accounting=window.BusinessLifeAccounting?.getState?.();
  const businessRole=state.surface==='profile'&&BUSINESS_ROLES.has(state.activeRole)?state.activeRole:null;
  return {
    accountId:Number(state.accountId||state.snapshot?.account?.id)||null,
    session:String(document.cookie||'').split(';').map(part=>part.trim()).find(part=>part.startsWith('__Host-abl_csrf='))||'',
    surface:state.surface||'',role:state.activeRole||'',navigationEpoch:state.navigationEpoch??null,
    profileId:state.snapshot?.profiles?.find(profile=>profile.role===state.activeRole)?.profile_id||null,
    profileEnabled:state.snapshot?.profiles?.find(profile=>profile.role===state.activeRole)?.enabled??null,
    businessId:businessRole&&accounting?.role===businessRole?(Number(accounting.activeBusinessId)||null):null
  };
}
function settingsAuthorityMatches(expected){
  const current=settingsAuthority();
  if(!expected||!stoken()||!current.accountId)return false;
  for(const key of ['accountId','session','surface','role','navigationEpoch','profileId','profileEnabled'])if(expected[key]!==current[key])return false;
  if(expected.businessId&&current.businessId&&expected.businessId!==current.businessId)return false;
  // Accounting can hydrate after Settings opens; a first known business is not a switch.
  if(!expected.businessId&&current.businessId)expected.businessId=current.businessId;
  return true;
}
function captureSettingsRequest(){
  return {open:settingsOpenContext,view:settingsViewRevision,mode:settingsMode,role:selectedSettingsRole,businessId:selectedSettingsBusinessId,editId:editingFinancialAccountId};
}
function settingsRequestIsCurrent(context){
  return Boolean(context?.open&&context.open===settingsOpenContext&&context.view===settingsViewRevision
    &&context.mode===settingsMode&&context.role===selectedSettingsRole&&context.businessId===selectedSettingsBusinessId&&context.editId===editingFinancialAccountId
    &&settingsWorkspace&&!settingsWorkspace.classList.contains('hidden')&&settingsAuthorityMatches(context.open.authority));
}
function staleSettingsResponse(){const error=new Error('Settings context changed.');error.name='SettingsContextChanged';return error}
function settingsStaleError(error){return error?.name==='SettingsContextChanged'}
function settingsBound(action){
  const context=captureSettingsRequest();
  return function(...args){if(!settingsRequestIsCurrent(context)){args[0]?.preventDefault?.();return}return action.apply(this,args)};
}
function invalidateSettings(){
  reconcileSettingsMoneyActor();
  settingsOpenContext=null;settingsViewRevision+=1;settingsReadGeneration+=1;settingsSearchGeneration+=1;
  settingsData=null;editingFinancialAccountId=null;
}
function discardSettings(){invalidateSettings();settingsWorkspace?.classList.add('hidden');if(settingsWorkspace)settingsWorkspace.innerHTML=''}
function beginSettingsContext(){
  invalidateSettings();
  settingsOpenContext={authority:settingsAuthority()};
}
async function sapi(path,options={}){
  const context=captureSettingsRequest();
  if(!settingsRequestIsCurrent(context))throw staleSettingsResponse();
  if(!['GET','HEAD'].includes(String(options.method||'GET').toUpperCase()))settingsReadGeneration+=1;
  try{
    const headers={'Content-Type':'application/json',...(options.headers||{})};
    const response=await fetch(path,{cache:'no-store',...options,headers});
    const body=await response.json().catch(()=>({}));
    if(!settingsRequestIsCurrent(context))throw staleSettingsResponse();
    if(!response.ok)throw Object.assign(new Error(body.error||'Request failed ('+response.status+')'),{
      status:response.status,explicitError:typeof body.error==='string'&&Boolean(body.error)
    });
    return body;
  }catch(error){if(!settingsRequestIsCurrent(context))throw staleSettingsResponse();throw error}
}
function stoast(msg){const t=document.getElementById('roleToast');if(t){t.textContent=msg;t.classList.add('show');setTimeout(()=>t.classList.remove('show'),3000)}}
function ensureSettingsWorkspace(){const shell=document.getElementById('shell');if(!shell)return false;if(!document.getElementById('profileSettingsWorkspace')){settingsWorkspace=document.createElement('section');settingsWorkspace.id='profileSettingsWorkspace';settingsWorkspace.className='profileSettingsWorkspace hidden';shell.querySelector('.topbar')?.insertAdjacentElement('afterend',settingsWorkspace)}else settingsWorkspace=document.getElementById('profileSettingsWorkspace');return true}
function injectSettingsEntry(){const panel=document.getElementById('profileDrawerPanel');if(!panel||panel.querySelector('#profileSettingsButton'))return;const accountForm=panel.querySelector('#accountIdentityForm');const before=accountForm?.closest('.drawerSection')||null;const section=document.createElement('section');section.className='drawerSection';section.innerHTML='<h3>Settings</h3><button id="profileSettingsButton" class="settingsAvatarEntry" type="button"><span>⚙️</span><span><strong>Settings</strong><small>Payments, banking and profile preferences</small></span></button>';if(before)panel.insertBefore(section,before);else panel.appendChild(section);section.querySelector('#profileSettingsButton').onclick=openProfileSettings}
function hideSettingsBase(){document.querySelectorAll('#shell > .view').forEach(v=>v.classList.add('hidden'));document.querySelector('.bottomNav')?.classList.add('hidden');for(const id of ['roleHub','accountSettingsWorkspace','ordersWorkspace','marketWorkspace','servicesWorkspace','supWorkspace','deliveryWorkspace','profileMoneyWorkspace'])document.getElementById(id)?.classList.add('hidden');for(const id of ['basketBar','orderModalBackdrop','checkoutBackdrop','serviceModalBackdrop','supModalBg','deliveryModalBg'])document.getElementById(id)?.classList.add('hidden')}
function closeProfileSettings(){discardSettings();profileSettingsView='home';window.BusinessLifeShell?.showActiveWorkspace?.()}
function selectedProfile(){return (settingsData?.profiles||[]).find(p=>p.role===selectedSettingsRole)||null}
function profileSettingsHeader(title,subtitle){return '<div class="settingsHeader"><button class="settingsBack" type="button" id="settingsBack" aria-label="Back">‹</button><div><h1>'+sh(title)+'</h1><p>'+sh(subtitle)+'</p></div></div>'}
function profileSettingsHome(){
  const profile=selectedProfile(),copy=PROFILE_SETTINGS_COPY[selectedSettingsRole]||{title:'Profile settings',intro:'Settings for this profile.',identity:'Profile identity'},business=businessForSettings();
  const identityName=BUSINESS_ROLES.has(selectedSettingsRole)?(business?.name||'Business workspace pending'):(ROLE_LABELS[selectedSettingsRole]+' profile');
  return profileSettingsHeader(copy.title,copy.intro)
    +'<section class="settingsHero settingsHeroSimple"><small>'+sh((ROLE_LABELS[selectedSettingsRole]||selectedSettingsRole).toUpperCase())+'</small><h2>'+sh(identityName)+'</h2><p>Profile ID: <strong>'+sh(profile?.profile_id||'Unavailable')+'</strong></p></section>'
    +'<div class="profileSettingsMenu">'
    +'<button type="button" data-profile-settings-view="identity"><span>🪪</span><span><strong>'+sh(copy.identity)+'</strong><small>View the identity and operating context owned by this profile.</small></span><b>›</b></button>'
    +(selectedSettingsRole==='courier'?'<button type="button" data-profile-settings-view="operatingArea"><span>📍</span><span><strong>Operating area</strong><small>Choose the barangay where you normally begin Delivery work. This is not your home address or live GPS.</small></span><b>›</b></button>':'')
    +'<button type="button" data-profile-settings-view="finance"><span>💳</span><span><strong>Money preferences</strong><small>Profile books, budgets, transfers and payout preferences.</small></span><b>›</b></button>'
    +'<button type="button" id="profileFinancialDocuments"><span>🧾</span><span><strong>Statements &amp; documents</strong><small>Open financial statements and traceable documents for this profile.</small></span><b>›</b></button>'
    +'<button type="button" id="profilePromotionCenter"><span>📣</span><span><strong>Promotion Center</strong><small>Referral and promotion tools attributed to this profile.</small></span><b>›</b></button>'
    +'<button type="button" id="profileGuidedTutorial"><span>🧭</span><span><strong>Profile tutorial</strong><small>Open or restart the guided tutorial for this profile only.</small></span><b>›</b></button>'
    +'<button type="button" data-profile-settings-view="status"><span>🧩</span><span><strong>Profile status</strong><small>Review lifecycle state or manage deactivation without changing your account.</small></span><b>›</b></button>'
    +'</div>';
}
function profileIdentitySettings(){
  const profile=selectedProfile(),business=businessForSettings(),copy=PROFILE_SETTINGS_COPY[selectedSettingsRole]||{};
  return profileSettingsHeader(copy.identity||'Profile identity','This information belongs to the selected profile, not to your personal account.')
    +'<section class="settingsCard"><div class="settingsSimpleRows"><div><span>Profile type</span><strong>'+sh(ROLE_LABELS[selectedSettingsRole]||selectedSettingsRole)+'</strong></div><div><span>Profile ID</span><strong>'+sh(profile?.profile_id||'Unavailable')+'</strong></div><div><span>Status</span><strong>'+sh(snice(profile?.status||(profile?.enabled?'active':'not_started')))+'</strong></div>'
    +(BUSINESS_ROLES.has(selectedSettingsRole)?'<div><span>Business workspace</span><strong>'+sh(business?.name||'Pending authorization')+'</strong></div>':'')+'</div>'
    +(BUSINESS_ROLES.has(selectedSettingsRole)?'<div class="settingsForm settingsBusinessPicker">'+businessSelector()+'</div>':'')+'</section>';
}
function courierDeliveryProfile(){return settingsData?.courier_delivery?.profile||null}
function courierOperatingAreaSettings(){
  const profile=courierDeliveryProfile();
  const areaName=profile?.operating_area_name||'Not set';
  const areaPath=profile?.operating_area_path||'Choose an official barangay where you normally begin Delivery work.';
  const radius=profile?.service_radius_km==null?'Not set':String(profile.service_radius_km)+' km';
  return profileSettingsHeader('Operating area','This is a Delivery work preference. It is separate from your private home address and from temporary live location during an active delivery.')
    +'<section class="settingsCard courierOperatingAreaCard">'
    +'<div class="settingsSimpleRows"><div><span>Preferred start area</span><strong>'+sh(areaName)+'</strong></div><div><span>Official area</span><strong>'+sh(areaPath)+'</strong></div><div><span>Service radius</span><strong>'+sh(radius)+'</strong></div></div>'
    +'<p class="settingsPrivacyNote">Choosing an area does not approve you to work there. Courier authorization and Admin territory scope remain separate.</p>'
    +'<form id="courierOperatingAreaForm" class="settingsForm courierOperatingAreaForm">'
    +'<label>Search barangay<input id="courierOperatingAreaSearch" autocomplete="off" placeholder="Barangay or city"></label>'
    +'<input id="courierOperatingPsgcCode" type="hidden" value="'+sh(profile?.operating_psgc_code||'')+'">'
    +'<div class="courierOperatingAreaActions"><button id="courierOperatingAreaSearchButton" class="settingsSecondary" type="button">Search area</button><button class="settingsPrimary" type="submit">Save operating area</button></div>'
    +'<div id="courierOperatingAreaResults" class="courierOperatingAreaResults"></div>'
    +'<div id="courierOperatingAreaStatus" class="settingsInlineStatus">'+(profile?.operating_area_name?'Current: '+sh(profile.operating_area_name):'No operating area selected yet.')+'</div>'
    +'</form></section>';
}
async function searchCourierOperatingArea(){
  const generation=++settingsSearchGeneration;
  const input=document.getElementById('courierOperatingAreaSearch'),results=document.getElementById('courierOperatingAreaResults'),status=document.getElementById('courierOperatingAreaStatus');
  const query=String(input?.value||'').trim();
  if(query.length<2){if(results)results.innerHTML='';if(status)status.textContent='Type at least 2 characters.';return}
  if(results)results.innerHTML='<div class="settingsEmpty">Searching…</div>';
  try{
    const data=await sapi('/api/auth/geography/search?q='+encodeURIComponent(query));
    if(generation!==settingsSearchGeneration)return;
    const items=Array.isArray(data?.items)?data.items:[];
    if(results)results.innerHTML=items.length?items.map(item=>'<button type="button" data-courier-operating-area="'+sh(item.psgc_code)+'" data-area-name="'+sh(item.name)+'" data-area-path="'+sh(item.path_text||'')+'"><strong>'+sh(item.name)+'</strong><small>'+sh(item.path_text||'')+'</small></button>').join(''):'<div class="settingsEmpty">No matching official barangay found.</div>';
    bindCourierOperatingAreaResults();
  }catch(err){if(settingsStaleError(err)||generation!==settingsSearchGeneration)return;if(results)results.innerHTML='<div class="settingsEmpty">'+sh(err.message)+'</div>'}
}
function bindCourierOperatingAreaResults(){
  settingsWorkspace?.querySelectorAll('[data-courier-operating-area]').forEach(button=>button.onclick=settingsBound(()=>{
    const hidden=document.getElementById('courierOperatingPsgcCode'),status=document.getElementById('courierOperatingAreaStatus');
    if(hidden)hidden.value=button.dataset.courierOperatingArea||'';
    if(status)status.textContent='Selected: '+(button.dataset.areaName||'')+(button.dataset.areaPath?' · '+button.dataset.areaPath:'');
    settingsWorkspace?.querySelectorAll('[data-courier-operating-area]').forEach(x=>x.classList.toggle('selected',x===button));
  }));
}
async function saveCourierOperatingArea(e){
  e.preventDefault();
  const code=document.getElementById('courierOperatingPsgcCode')?.value||'',status=document.getElementById('courierOperatingAreaStatus');
  if(!code){if(status)status.textContent='Choose an official barangay from the search results first.';return}
  if(status)status.textContent='Saving…';
  try{
    const result=await sapi('/api/courier/operating-area',{method:'PUT',body:JSON.stringify({psgc_code:code})});
    stoast('Delivery operating area saved.');
    if(status)status.textContent=result?.operating_area?.operating_area_name?'Saved: '+result.operating_area.operating_area_name:'Operating area saved.';
    await refreshSettings();
  }catch(err){if(settingsStaleError(err))return;if(status)status.textContent=err.message}
}
function profileStatusSettings(){
  const profile=selectedProfile();
  return profileSettingsHeader('Profile status','Lifecycle actions are managed separately from account identity and Admin authority.')
    +'<section class="settingsCard"><div class="settingsSimpleRows"><div><span>Profile</span><strong>'+sh(ROLE_LABELS[selectedSettingsRole]||selectedSettingsRole)+'</strong></div><div><span>Current state</span><strong>'+sh(snice(profile?.status||(profile?.enabled?'active':'not_started')))+'</strong></div><div><span>Profile ID</span><strong>'+sh(profile?.profile_id||'Unavailable')+'</strong></div></div><p>Disabling a profile preserves its ID, history and retained records. It does not delete your personal account or change Admin assignments.</p><button id="manageProfileLifecycle" class="settingsSecondary" type="button">Manage profile lifecycle</button></section>';
}
function businessForSettings(){return (settingsData?.businesses||[]).find(b=>Number(b.id)===Number(selectedSettingsBusinessId))||null}
function scopeAccounts(){return (settingsData?.financial_accounts||[]).filter(a=>a.profile_role===selectedSettingsRole&&(BUSINESS_ROLES.has(selectedSettingsRole)?Number(a.business_id)===Number(selectedSettingsBusinessId):a.business_id==null))}
function currentPreference(){return (settingsData?.preferences||[]).find(p=>p.profile_role===selectedSettingsRole&&(BUSINESS_ROLES.has(selectedSettingsRole)?Number(p.business_id)===Number(selectedSettingsBusinessId):p.business_id==null))||null}
function scopeBudgets(){return (settingsData?.budgets||[]).filter(b=>b.profile_role===selectedSettingsRole&&(BUSINESS_ROLES.has(selectedSettingsRole)?Number(b.business_id)===Number(selectedSettingsBusinessId):b.business_id==null))}
function activeBudgetOptions(selected=''){return '<option value="">Select budget</option>'+(settingsData?.budgets||[]).filter(b=>b.status==='active').map(b=>'<option value="'+b.id+'" '+(Number(b.id)===Number(selected)?'selected':'')+'>'+sh(ROLE_LABELS[b.profile_role]||snice(b.profile_role))+(b.business_id?' · business #'+sh(b.business_id):'')+' · '+sh(b.label)+' · '+smoney(b.allocated_budget)+'</option>').join('')}
function activeFinancialOptions(purpose){const rows=(settingsData?.financial_accounts||[]).filter(a=>a.status==='active'&&(purpose==='source'?(a.can_pay||['provider_clearing','paymongo_wallet'].includes(a.account_kind)):purpose==='payout'?a.can_payout:a.can_receive));return '<option value="">Select account</option>'+rows.map(a=>'<option value="'+a.id+'">'+sh(ROLE_LABELS[a.profile_role]||snice(a.profile_role))+(a.business_id?' · business #'+sh(a.business_id):'')+' · '+sh(a.display_name||snice(a.account_kind))+(a.reference_last4?' •••• '+sh(a.reference_last4):'')+'</option>').join('')}

function accountOptions(accounts,purpose,selected){const key=purpose==='receive'?'can_receive':purpose==='pay'?'can_pay':'can_payout';return '<option value="">Not selected</option>'+accounts.filter(a=>a.status==='active'&&a[key]).map(a=>'<option value="'+a.id+'" '+(Number(a.id)===Number(selected)?'selected':'')+'>'+sh(a.display_name||snice(a.account_kind))+(a.reference_last4?' •••• '+sh(a.reference_last4):'')+'</option>').join('')}
function accountMoneyIdentity(){return settingsData?.account_money?.identity||{}}
function accountMoneyDestinations(){return settingsData?.account_money?.destinations||[]}
function accountSavedMethods(){return settingsData?.account_money?.saved_payment_methods||[]}
function accountMoneyDestinationCard(d){
  const cooling=Boolean(d.payout_cooling_off),eligible=d.payout_eligible_at?new Date(d.payout_eligible_at):null;
  const security=cooling&&eligible&&!Number.isNaN(eligible.getTime())
    ?'<span>Security hold until '+sh(eligible.toLocaleString())+'</span>'
    :d.can_payout?'<span>Payout security ready</span>':'';
  return '<article class="financialAccountCard"><div class="financialAccountTop"><div><strong>'+sh(d.display_name||snice(d.destination_kind))+'</strong><div>'+sh(d.institution_name||snice(d.destination_kind))+(d.reference_last4?' •••• '+sh(d.reference_last4):'')+'</div></div><span class="'+(d.verification_status==='verified'?'verified':d.verification_status==='rejected'?'rejected':'pending')+'">'+sh(snice(d.verification_status))+'</span></div>'
    +'<div class="financialAccountMeta"><span>'+sh(snice(d.destination_kind))+'</span><span>'+(d.is_default_payout?'Default payout':cooling?'24h security hold':'')+'</span><span>'+sh(d.currency_code||'PHP')+'</span>'+security+'</div>'
    +'<div class="financialAccountActions">'+(!d.is_default_payout&&d.status==='active'&&d.can_payout&&!cooling?'<button type="button" data-account-payout-default="'+d.id+'">Set default payout</button>':'')+(d.status==='active'?'<button type="button" data-account-destination-disable="'+d.id+'">Disable</button>':'')+'</div></article>';
}
function savedPaymentMethodCard(m){
  const label=m.display_label||[m.brand,m.last4?'•••• '+m.last4:''].filter(Boolean).join(' ')||snice(m.method_kind);
  return '<article class="financialAccountCard"><div class="financialAccountTop"><div><strong>'+sh(label)+'</strong><div>'+sh(m.provider_code||'Provider token')+(m.expiry_month&&m.expiry_year?' · expires '+String(m.expiry_month).padStart(2,'0')+'/'+m.expiry_year:'')+'</div></div><span class="'+(m.verification_status==='verified'?'verified':'pending')+'">'+sh(snice(m.verification_status))+'</span></div><div class="financialAccountMeta"><span>'+sh(snice(m.method_kind))+'</span><span>'+(m.is_default?'Default payment method':'')+'</span><span>Tokenized · raw card data not stored</span></div></article>';
}
function accountMoneySettingsCard(){return simpleMoneyBankingCard()}
async function saveAccountMoneyIdentity(e){e.preventDefault();const out=document.getElementById('accountMoneyIdentityStatus');out.textContent='Saving…';try{await sapi('/api/settings/account-money/identity',{method:'PUT',body:JSON.stringify({identity_kind:document.getElementById('accountIdentityKind').value,legal_name:document.getElementById('accountLegalName').value})});stoast('Financial identity saved.');await refreshSettings()}catch(err){if(settingsStaleError(err))return;out.textContent=err.message}}
async function saveAccountDestination(e){e.preventDefault();const out=document.getElementById('accountDestinationStatus');out.textContent='Saving…';try{await sapi('/api/settings/account-money/destinations',{method:'POST',body:JSON.stringify({destination_kind:document.getElementById('accountDestinationKind').value,display_name:document.getElementById('accountDestinationLabel').value,institution_name:document.getElementById('accountDestinationInstitution').value,account_name:document.getElementById('accountDestinationAccountName').value,reference_last4:document.getElementById('accountDestinationLast4').value,currency_code:'PHP',can_receive:true,can_payout:true})});stoast('Destination added. A 24-hour security hold applies before it can become the default payout.');await refreshSettings()}catch(err){if(settingsStaleError(err))return;out.textContent=err.message}}
async function disableAccountDestination(id){try{await sapi('/api/settings/account-money/destinations/'+id,{method:'PATCH',body:JSON.stringify({status:'inactive'})});stoast('Destination disabled.');await refreshSettings()}catch(err){if(settingsStaleError(err))return;stoast(err.message)}}
async function setDefaultAccountPayout(id){try{await sapi('/api/settings/account-money/destinations/'+id+'/default-payout',{method:'POST',body:'{}'});stoast('Default payout destination updated.');await refreshSettings()}catch(err){if(settingsStaleError(err))return;stoast(err.message)}}

function businessSelector(){if(!BUSINESS_ROLES.has(selectedSettingsRole))return'';const businesses=settingsData?.businesses||[];if(!businesses.length)return'<div class="settingsNotice">This profile does not yet have an approved economic/business workspace. Financial settings remain on HOLD until one exists.</div>';return '<label>Business workspace<select id="settingsBusinessSelect">'+businesses.map(b=>'<option value="'+b.id+'" '+(Number(b.id)===Number(selectedSettingsBusinessId)?'selected':'')+'>'+sh(b.name)+'</option>').join('')+'</select></label>'}
function accountCard(a){const verifyClass=a.verification_status==='verified'?'verified':a.verification_status==='pending'?'pending':'';return '<article class="financialAccountCard"><div class="financialAccountTop"><div><strong>'+sh(a.display_name||snice(a.account_kind))+'</strong><div>'+sh(a.institution_name||a.provider_code||snice(a.account_kind))+(a.reference_last4?' •••• '+sh(a.reference_last4):'')+'</div></div><span>'+sh(a.currency_code)+'</span></div><div class="financialAccountMeta"><span>'+sh(snice(a.account_kind))+'</span><span class="'+verifyClass+'">'+sh(snice(a.verification_status))+'</span>'+(a.can_pay?'<span>Pay</span>':'')+(a.can_receive?'<span>Receive</span>':'')+(a.can_payout?'<span>Payout</span>':'')+(a.provider_destination_configured?'<span>Provider ref linked</span>':'')+'</div><div class="financialAccountActions"><button class="settingsSecondary" type="button" data-fin-edit="'+a.id+'">Edit</button>'+(a.status==='active'?'<button class="settingsDanger" type="button" data-fin-disable="'+a.id+'">Deactivate</button>':'<button class="settingsSecondary" type="button" data-fin-enable="'+a.id+'">Reactivate</button>')+'</div></article>'}
function accountForm(existing=null){const a=existing||{};return '<form id="financialAccountForm" class="settingsForm"><h3>'+(existing?'Edit financial destination':'Add financial destination')+'</h3><p>This stores a safe reference used by your profile. Never paste a full bank/card number, PIN, password or CVV here.</p><div class="settingsGrid2"><label>Type<select id="finKind">'+(settingsData.catalog?.account_kinds||[]).map(k=>'<option value="'+k+'" '+(a.account_kind===k?'selected':'')+'>'+sh(snice(k))+'</option>').join('')+'</select></label><label>Display name<input id="finDisplay" maxlength="120" value="'+sh(a.display_name||'')+'" placeholder="Business bank / Personal e-wallet"></label></div><div class="settingsGrid2"><label>Institution / provider<input id="finInstitution" maxlength="120" value="'+sh(a.institution_name||'')+'" placeholder="Bank, PayMongo, GCash…"></label><label>Account holder name<input id="finAccountName" maxlength="160" value="'+sh(a.account_name||'')+'"></label></div><div class="settingsGrid2"><label>Last 4 only<input id="finLast4" maxlength="4" value="'+sh(a.reference_last4||'')+'" placeholder="1234"></label><label>Provider code<input id="finProvider" maxlength="80" value="'+sh(a.provider_code||'')+'" placeholder="paymongo"></label></div><label>Provider destination reference<input id="finProviderRef" maxlength="220" placeholder="'+(a.provider_destination_configured?'Leave blank to keep current provider reference':'Opaque provider destination ID — never account number')+'"></label><div class="settingsChecks"><label><input id="finPay" type="checkbox" '+(a.can_pay?'checked':'')+'> Pay from</label><label><input id="finReceive" type="checkbox" '+(a.can_receive?'checked':'')+'> Receive into</label><label><input id="finPayout" type="checkbox" '+(a.can_payout?'checked':'')+'> Payout to</label></div><div class="settingsGrid2"><button class="settingsPrimary" type="submit">'+(existing?'Save changes':'Add destination')+'</button>'+(existing?'<button id="cancelFinEdit" class="settingsSecondary" type="button">Cancel edit</button>':'')+'</div><div id="financialAccountStatus" class="settingsStatus"></div></form>'}
function budgetCard(b){return '<article class="budgetCard"><div class="financialAccountTop"><div><strong>'+sh(b.label)+'</strong><div>'+sh(snice(b.purpose))+' · '+sh(ROLE_LABELS[b.profile_role]||b.profile_role)+'</div></div><span>'+smoney(b.allocated_budget)+'</span></div><div class="budgetTruth"><strong>Allocated budget</strong><small>This is a planning allocation, not a provider-confirmed cash balance.</small></div>'+(b.linked_financial_account_id?'<div class="financialAccountMeta"><span>Linked: '+sh(b.linked_account_display_name||snice(b.linked_account_kind))+'</span><span>'+sh(snice(b.linked_account_verification_status||'unknown'))+'</span></div>':'<div class="financialAccountMeta"><span>No financial account linked</span></div>')+'<div class="financialAccountMeta"><span>Provider cash balance: unavailable without provider evidence</span></div></article>'}
function budgetForms(accounts,budgets){const purposes=settingsData.catalog?.budget_purposes||[],currentAccounts=accounts.filter(a=>a.status==='active');return '<div class="settingsSplit"><form id="budgetCreateForm" class="settingsForm"><h3>Create budget envelope</h3><p>Use separate envelopes for money planned for this activity. This does not create real money.</p><div class="settingsGrid2"><label>Budget label<input id="budgetLabel" maxlength="120" required placeholder="Supplier operating budget"></label><label>Purpose<select id="budgetPurpose">'+purposes.map(p=>'<option value="'+p+'">'+sh(snice(p))+'</option>').join('')+'</select></label></div><label>Optional linked financial account<select id="budgetLinkedAccount"><option value="">No linked account</option>'+currentAccounts.map(a=>'<option value="'+a.id+'">'+sh(a.display_name||snice(a.account_kind))+(a.reference_last4?' •••• '+sh(a.reference_last4):'')+'</option>').join('')+'</select></label><button class="settingsPrimary">Create budget</button><div id="budgetCreateStatus" class="settingsStatus"></div></form><form id="budgetAdjustForm" class="settingsForm"><h3>Allocate / reduce planned budget</h3><p>Changes the planning allocation only. It does not debit a bank or wallet.</p><label>Budget<select id="budgetAdjustEnvelope">'+(budgets.length?budgets.map(b=>'<option value="'+b.id+'">'+sh(b.label)+' · '+smoney(b.allocated_budget)+'</option>').join(''):'<option value="">No budget yet</option>')+'</select></label><div class="settingsGrid2"><label>Action<select id="budgetAdjustDirection"><option value="credit">Allocate more</option><option value="debit">Reduce allocation</option></select></label><label>Amount<input id="budgetAdjustAmount" type="number" min="0.01" step="0.01" required></label></div><label>Note<input id="budgetAdjustNote" maxlength="500" placeholder="Monthly allocation / reduce reserve…"></label><button id="budgetAdjustSubmit" class="settingsPrimary" '+(budgets.length?'':'disabled')+'>Save budget allocation</button><div id="budgetAdjustStatus" class="settingsStatus" role="status"></div><button id="budgetAdjustReviewed" class="settingsSecondary" type="button" hidden>I checked the budget records</button></form></div>'}
function budgetTransferForm(){const active=(settingsData?.budgets||[]).filter(b=>b.status==='active');return '<form id="budgetTransferForm" class="settingsForm"><h3>Move allocated budget between profiles</h3><p>This is an internal budget reallocation. No bank/e-wallet/provider transfer occurs.</p><div class="settingsGrid2"><label>From<select id="budgetTransferFrom">'+activeBudgetOptions()+'</select></label><label>To<select id="budgetTransferTo">'+activeBudgetOptions()+'</select></label></div><div class="settingsGrid2"><label>Amount<input id="budgetTransferAmount" type="number" min="0.01" step="0.01" required></label><label>Note<input id="budgetTransferNote" maxlength="500" placeholder="Move reserve from Customer to Supplier…"></label></div><button class="settingsPrimary" '+(active.length>1?'':'disabled')+'>Reallocate budget</button><div id="budgetTransferStatus" class="settingsStatus"></div></form>'}
function fundScopeKey(s){return s.profile_role+'|'+String(s.business_id||0)}
function fundScopeLabel(s){return (ROLE_LABELS[s.profile_role]||snice(s.profile_role))+(s.business_id?' · '+(s.label||('Business #'+s.business_id)).replace(/ · (merchant|supplier)$/,''):'')+' · '+smoney(s.transferable_balance)}
function fundScopeOptions(){return '<option value="">Select profile</option>'+(settingsData?.profile_fund_scopes||[]).map(s=>'<option value="'+sh(fundScopeKey(s))+'">'+sh(fundScopeLabel(s))+'</option>').join('')}
function fundScopeFromKey(key){return (settingsData?.profile_fund_scopes||[]).find(s=>fundScopeKey(s)===key)||null}
function profileFundTransferForm(){
  const scopes=settingsData?.profile_fund_scopes||[],transfers=settingsData?.profile_fund_transfers||[];
  if(scopes.length<2)return '<div class="settingsNotice"><strong>Profile transfer</strong><br>Activate at least two profiles/workspaces to transfer funds between them.</div>';
  return '<form id="profileFundTransferForm" class="settingsForm"><h3>Transfer funds between my profiles</h3><p>Moves recorded funds only between your own active Business & Life profiles. No platform fee and no external bank/e-wallet transfer.</p><div class="settingsGrid2"><label>From<select id="profileFundFrom">'+fundScopeOptions()+'</select></label><label>To<select id="profileFundTo">'+fundScopeOptions()+'</select></label></div><div class="settingsGrid2"><label>Amount<input id="profileFundAmount" type="number" min="0.01" step="0.01" required></label><label>Note<input id="profileFundNote" maxlength="700" placeholder="Optional reason"></label></div><div id="profileFundSourceBalance" class="financeScopeNote">Choose a source profile to see its recorded balance.</div><button id="profileFundSubmit" class="settingsPrimary" type="submit">Transfer between profiles</button><div id="profileFundStatus" class="settingsStatus" role="status"></div><button id="profileFundReviewed" class="settingsSecondary" type="button" hidden>I checked Money history</button>'
    +(transfers.length?'<div class="movementHistory">'+transfers.slice(0,12).map(t=>'<div class="movementRow"><div><strong>'+sh(ROLE_LABELS[t.source_profile_role]||snice(t.source_profile_role))+' → '+sh(ROLE_LABELS[t.destination_profile_role]||snice(t.destination_profile_role))+'</strong><small>'+new Date(t.created_at).toLocaleDateString()+(t.note?' · '+sh(t.note):'')+'</small></div><span>'+smoney(t.amount)+'</span></div>').join('')+'</div>':'')
    +'</form>';
}
function syncProfileFundTransfer(){
  const from=document.getElementById('profileFundFrom'),to=document.getElementById('profileFundTo'),note=document.getElementById('profileFundSourceBalance');
  if(!from||!to)return;
  const src=fundScopeFromKey(from.value);
  for(const o of to.options)o.disabled=Boolean(from.value&&o.value===from.value);
  if(note)note.textContent=src?'Recorded transferable balance: '+smoney(src.transferable_balance)+' · provider balance is separate.':'Choose a source profile to see its recorded balance.';
}
// Keep operator-entered PHP amounts lossless through JSON serialization.
// Never coerce exponent, hex or sub-cent input into a different monetary instruction.
function settingsExactPesoAmount(id){
  const raw=String(document.getElementById(id)?.value??'').trim();
  if(!/^\d{1,12}(?:\.\d{1,2})?$/.test(raw))
    throw new Error('Enter a positive PHP amount with up to two decimal places; exponents and commas are not accepted.');
  const [whole,fraction='']=raw.split('.');
  const cents=BigInt(whole)*100n+BigInt((fraction+'00').slice(0,2));
  if(cents<1n||cents>99999999999999n)
    throw new Error('PHP amount must be between ₱0.01 and ₱999,999,999,999.99.');
  return raw; // Send the exact validated decimal string to the server, never Number(raw).
}

const SETTINGS_MONEY_FORMS=Object.freeze({
  fund:{form:'profileFundTransferForm',button:'profileFundSubmit',review:'profileFundReviewed',status:'profileFundStatus',prefix:'profile-fund-',
    fields:['profileFundFrom','profileFundTo','profileFundAmount','profileFundNote'],
    action:'Transfer between profiles',busy:'Confirming transfer…',retry:'Retry original transfer',
    uncertain:'The transfer result is not confirmed. Retry the original transfer. If you leave or reload, check Money history before re-entering it.',
    otherScope:'A previous transfer still needs confirmation. Return to its original profile and business to retry it.',
    reviewMessage:'A previous transfer may have been recorded. Its details were cleared when the session changed. Check the relevant Money history before entering another transfer.'},
  budget:{form:'budgetAdjustForm',button:'budgetAdjustSubmit',review:'budgetAdjustReviewed',status:'budgetAdjustStatus',prefix:'budget-',
    fields:['budgetAdjustEnvelope','budgetAdjustDirection','budgetAdjustAmount','budgetAdjustNote'],
    action:'Save budget allocation',busy:'Confirming budget change…',retry:'Retry original budget change',
    uncertain:'The budget change is not confirmed. Retry the original change. If you leave or reload, check your budget records before re-entering it.',
    otherScope:'A previous budget change still needs confirmation. Return to its original profile and business to retry it.',
    reviewMessage:'A previous budget change may have been recorded. Its details were cleared when the session changed. Check the relevant budget records before entering another change.'}
});
// Retain at most one instruction per live form in this authenticated page.
// A view refresh or Back must not manufacture a new key after an uncertain POST.
// Private instructions are discarded when the account/session changes.
function reconcileSettingsMoneyActor(){
  const authority=settingsAuthority(),next=stoken()&&authority.accountId
    ?{accountId:authority.accountId,session:authority.session}:null;
  if(!next||!settingsMoneyActor||next.accountId!==settingsMoneyActor.accountId||next.session!==settingsMoneyActor.session){
    for(const[kind,intent]of settingsMoneyIntents)if(intent.state!=='acknowledged')settingsMoneyReviews.add(kind);
    settingsMoneyIntents.clear();
  }
  settingsMoneyActor=next;
  return next;
}
function settingsMoneyScopeMatches(intent){
  return intent.scope.mode===settingsMode&&intent.scope.role===selectedSettingsRole
    &&intent.scope.businessId===selectedSettingsBusinessId
    &&intent.scope.profileId===settingsAuthority().profileId;
}
function settingsMoneyControls(config,{locked,buttonDisabled,label,fields}={}){
  for(const id of config.fields){
    const input=document.getElementById(id);
    if(input){if(fields&&Object.hasOwn(fields,id))input.value=fields[id];input.disabled=locked}
  }
  const button=document.getElementById(config.button);
  if(button){button.disabled=buttonDisabled;button.textContent=label||config.action}
}
function syncSettingsMoneyIntentControls(kind,freshForm=false){
  const config=SETTINGS_MONEY_FORMS[kind];
  if(!document.getElementById(config.form)||!settingsRequestIsCurrent(captureSettingsRequest()))return;
  reconcileSettingsMoneyActor();
  const review=document.getElementById(config.review),status=document.getElementById(config.status);
  if(review)review.hidden=!settingsMoneyReviews.has(kind);
  if(settingsMoneyReviews.has(kind)){
    settingsMoneyControls(config,{locked:true,buttonDisabled:true});
    if(status)status.textContent=config.reviewMessage;
    return;
  }
  const intent=settingsMoneyIntents.get(kind);
  if(!intent)return;
  // Only a freshly rendered form can begin a new operation after acknowledgement.
  // The old submit handler remains inert while the follow-up read is pending.
  if(freshForm&&intent.state==='acknowledged'){settingsMoneyIntents.delete(kind);return}
  const sameScope=settingsMoneyScopeMatches(intent);
  settingsMoneyControls(config,{locked:true,buttonDisabled:!sameScope||intent.busy||intent.state==='acknowledged',
    label:intent.state==='uncertain'?config.retry:config.action,fields:sameScope?intent.fields:null});
  if(status)status.textContent=sameScope?intent.message:config.otherScope;
}
function settingsMoneyCents(value){
  const text=String(value??'');
  if(!/^\d+(?:\.\d{1,2})?$/.test(text))return null;
  const [whole,fraction='']=text.split('.');
  return BigInt(whole)*100n+BigInt(fraction.padEnd(2,'0'));
}
function settingsMoneyId(value){
  if(typeof value==='number'&&!Number.isSafeInteger(value))return null;
  return /^[1-9]\d*$/.test(String(value??''))?String(value):null;
}
function settingsMoneyBusinessMatches(actual,expected){
  if(expected===null)return actual===null;
  const id=settingsMoneyId(expected);
  return id!==null&&settingsMoneyId(actual)===id;
}
function settingsFundAcknowledged(row,intent){
  const p=intent.payload;
  return Boolean(row&&settingsMoneyId(row.id)&&typeof row.public_id==='string'&&row.public_id.startsWith('pft_')
    &&['succeeded','reversed'].includes(row.status)&&row.transfer_type==='INTERNAL_PROFILE_FUNDS'
    &&row.provider_money_moved===false&&row.platform_fee===0
    &&row.source_profile_role===p.source_profile_role&&row.destination_profile_role===p.destination_profile_role
    &&settingsMoneyBusinessMatches(row.source_business_id,p.source_business_id)
    &&settingsMoneyBusinessMatches(row.destination_business_id,p.destination_business_id)
    &&row.currency_code===p.currency_code&&settingsMoneyCents(row.amount)===settingsMoneyCents(p.amount)
    &&String(row.note??'')===p.note.trim().slice(0,700));
}
function settingsBudgetAcknowledged(row,intent){
  const p=intent.payload;
  return Boolean(row&&settingsMoneyId(row.id)&&row.entry_key===intent.key
    &&settingsMoneyId(row.envelope_id)===settingsMoneyId(intent.envelopeId)
    &&row.direction===p.direction&&row.entry_type===p.entry_type
    &&settingsMoneyCents(row.amount)===settingsMoneyCents(p.amount)
    &&row.source_type==='manual_plan'&&String(row.source_id??'')===''
    &&String(row.note??'')===p.note.trim().slice(0,500)
    &&settingsMoneyId(row.actor_account_id)===settingsMoneyId(intent.accountId)
    &&row.balance_type==='planned_allocation'&&row.provider_money_moved===false);
}
async function submitSettingsMoneyIntent(kind,readInstruction,acknowledged,successMessage){
  const context=captureSettingsRequest(),config=SETTINGS_MONEY_FORMS[kind];
  if(!settingsRequestIsCurrent(context)||!reconcileSettingsMoneyActor())return;
  if(settingsMoneyReviews.has(kind)){syncSettingsMoneyIntentControls(kind);return}
  const status=document.getElementById(config.status);
  let intent=settingsMoneyIntents.get(kind);
  if(intent&&(intent.busy||intent.state==='acknowledged'||!settingsMoneyScopeMatches(intent))){
    syncSettingsMoneyIntentControls(kind);return;
  }
  if(!intent){
    try{
      const instruction=readInstruction(),payload=Object.freeze({...instruction.payload});
      intent={...instruction,payload,body:JSON.stringify(payload),
        key:config.prefix+(globalThis.crypto?.randomUUID?.()||(Date.now()+'-'+(++settingsMoneySequence)+'-'+Math.random().toString(16).slice(2))),
        accountId:settingsMoneyActor.accountId,
        scope:{mode:settingsMode,role:selectedSettingsRole,businessId:selectedSettingsBusinessId,profileId:settingsAuthority().profileId},
        fields:Object.freeze(Object.fromEntries(config.fields.map(id=>[id,document.getElementById(id)?.value||'']))),
        uncertain:false,state:'pending',busy:false,message:config.busy};
      settingsMoneyIntents.set(kind,intent);
    }catch(error){if(status)status.textContent=error.message;return}
  }
  intent.busy=true;intent.state='pending';intent.message=config.busy;
  syncSettingsMoneyIntentControls(kind);
  let result;
  try{
    result=await sapi(intent.path,{method:'POST',headers:{'Idempotency-Key':intent.key},body:intent.body});
    if(!acknowledged(result,intent))throw new Error('The response did not confirm the original instruction.');
    intent.state='acknowledged';intent.message=successMessage(result);
  }catch(error){
    // These routes return an explicit 4xx before committing a fresh operation.
    // Once any attempt was uncertain, a later rejection cannot disprove it.
    const rejected=!intent.uncertain&&!settingsStaleError(error)&&error.explicitError
      &&[400,403,404,409,422].includes(error.status);
    if(rejected){
      if(settingsMoneyIntents.get(kind)===intent)settingsMoneyIntents.delete(kind);
      if(settingsRequestIsCurrent(context)){
        settingsMoneyControls(config,{locked:false,buttonDisabled:false});
        if(status)status.textContent=error.message;
      }
    }else{intent.uncertain=true;intent.state='uncertain';intent.message=config.uncertain}
    return;
  }finally{
    intent.busy=false;
    if(settingsMoneyIntents.get(kind)===intent)syncSettingsMoneyIntentControls(kind);
  }
  if(!settingsRequestIsCurrent(context))return;
  stoast(intent.message);
  await refreshSettings();
}

async function saveProfileFundTransfer(e){
  e.preventDefault();
  return submitSettingsMoneyIntent('fund',()=>{
    const src=fundScopeFromKey(document.getElementById('profileFundFrom').value),dst=fundScopeFromKey(document.getElementById('profileFundTo').value);
    if(!src||!dst||fundScopeKey(src)===fundScopeKey(dst))throw new Error('Choose two different profiles.');
    const amount=settingsExactPesoAmount('profileFundAmount');
    return {path:'/api/settings/profile-fund-transfers',payload:{source_profile_role:src.profile_role,source_business_id:src.business_id??null,
      destination_profile_role:dst.profile_role,destination_business_id:dst.business_id??null,amount,currency_code:src.currency_code||'PHP',note:document.getElementById('profileFundNote').value}};
  },settingsFundAcknowledged,row=>row.status==='reversed'
    ?'The original profile transfer was recorded and later reversed. No new transfer was created.'
    :'Funds transferred between your profiles.');
}

function moneyMovementForm(){const movements=settingsData?.money_movements||[];return '<form id="moneyMovementForm" class="settingsForm"><h3>Real transfer / withdrawal request</h3><p>This creates a provider-neutral request only. It stays on HOLD until a verified adapter confirms real execution.</p><div class="settingsGrid2"><label>Type<select id="movementType"><option value="transfer">Transfer</option><option value="withdrawal">Withdrawal</option><option value="payout">Payout</option></select></label><label>Amount<input id="movementAmount" type="number" min="0.01" step="0.01" required></label></div><div class="settingsGrid2"><label>Source account<select id="movementSource">'+activeFinancialOptions('source')+'</select></label><label>Destination account<select id="movementDestination">'+activeFinancialOptions('receive')+'</select></label></div><label>Note<input id="movementNote" maxlength="500" placeholder="Reason / transfer purpose"></label><button class="settingsPrimary">Create HOLD request</button><div id="movementStatus" class="settingsStatus"></div>'+(movements.length?'<div class="movementHistory">'+movements.slice(0,12).map(m=>'<div class="movementRow"><div><strong>'+sh(snice(m.movement_type))+' · '+smoney(m.amount)+'</strong><small>'+sh(m.source_account_name||'Source')+' → '+sh(m.destination_account_name||'Destination')+'</small></div><span class="'+(m.status==='succeeded'?'verified':m.status==='pending_provider'?'pending':'')+'">'+sh(snice(m.status))+'</span></div>').join('')+'</div>':'<div class="settingsEmpty">No real money-movement requests yet.</div>')+'</form>'}

function preferencesForm(accounts){const p=currentPreference()||{};const methods=settingsData.catalog?.methods||[];const accepted=new Set(p.accepted_methods||[]);return '<form id="moneyPreferencesForm" class="settingsForm"><h3>Money defaults</h3><div class="settingsGrid2"><label>Default receive account<select id="prefReceive">'+accountOptions(accounts,'receive',p.default_receive_account_id)+'</select></label><label>Default pay-from account<select id="prefSpend">'+accountOptions(accounts,'pay',p.default_spend_account_id)+'</select></label></div><label>Default payout destination<select id="prefPayout">'+accountOptions(accounts,'payout',p.default_payout_account_id)+'</select></label><label>Payout schedule preference<select id="prefSchedule">'+(settingsData.catalog?.payout_schedules||[]).map(v=>'<option value="'+v+'" '+((p.payout_schedule_preference||'provider_default')===v?'selected':'')+'>'+sh(snice(v))+'</option>').join('')+'</select></label><div><strong>Accepted / used money methods</strong><div class="settingsMethodGrid">'+methods.map(m=>'<label><input type="checkbox" data-money-method="'+m+'" '+(accepted.has(m)?'checked':'')+'> '+sh(snice(m))+'</label>').join('')+'</div></div><button class="settingsPrimary">Save money preferences</button><div id="moneyPreferenceStatus" class="settingsStatus"></div></form>'}
function settingsRoleTitle(){return selectedSettingsRole==='customer'?'Customer settings':selectedSettingsRole==='merchant'?'Merchant settings':selectedSettingsRole==='supplier'?'Supplier settings':selectedSettingsRole==='courier'?'Delivery settings':'Local Services settings'}
function settingsRoleIntro(){
  if(selectedSettingsRole==='customer')return 'Keep payments simple: how you pay, what was refunded, and optional personal money tools.';
  if(selectedSettingsRole==='merchant')return 'Business banking and payout settings. Daily accounting stays in the Merchant Finance workspace.';
  if(selectedSettingsRole==='supplier')return 'Supplier banking and payout settings. PO income and receivables stay in Supplier Finance.';
  if(selectedSettingsRole==='courier')return 'Where delivery payouts should go. Earnings stay in Earnings & Money.';
  return 'Where service payouts should go. Job income stays in Money.';
}
function simpleMoneyBankingCard(){
  const dest=accountMoneyDestinations().filter(x=>x.status==='active'),methods=accountSavedMethods().filter(x=>x.status==='active');
  const defaultPayout=dest.find(x=>x.is_default_payout)||null;
  if(selectedSettingsRole==='customer'){
    return '<section class="settingsCard settingsSimpleCard"><div class="settingsSimpleHead"><span class="settingsSimpleIcon">💳</span><div><h2>Payments</h2><p>Your purchases and refunds. No business accounting here.</p></div></div>'
      +'<div class="settingsSimpleRows"><div><span>Saved payment methods</span><strong>'+(methods.length?methods.length+' saved':'None saved')+'</strong></div><div><span>Online checkout</span><strong>GCash / Maya / QR Ph / Card when available</strong></div><div><span>Refunds</span><strong>Tracked with the original payment</strong></div></div>'
      +(methods.length?'<div class="settingsAccounts">'+methods.map(savedPaymentMethodCard).join('')+'</div>':'<div class="settingsEmpty">You do not need to add banking details just to shop. Payment methods are handled securely by the payment provider.</div>')
      +'<details class="settingsAdvanced"><summary>Optional banking & identity</summary>'+accountMoneyAdvancedContent()+'</details></section>';
  }
  return '<section class="settingsCard settingsSimpleCard"><div class="settingsSimpleHead"><span class="settingsSimpleIcon">🏦</span><div><h2>Banking & payouts</h2><p>One external banking setup is shared across your profiles. This does not mix their accounting.</p></div></div>'
    +'<div class="settingsSimpleRows"><div><span>Default payout</span><strong>'+sh(defaultPayout?.display_name||'Not set')+'</strong></div><div><span>Verification</span><strong>'+sh(snice(defaultPayout?.verification_status||'not configured'))+'</strong></div><div><span>Security</span><strong>New or changed payout destinations wait 24 hours</strong></div><div><span>Provider balance</span><strong>Shown only when provider evidence exists</strong></div></div>'
    +(dest.length?'<div class="settingsAccounts">'+dest.map(accountMoneyDestinationCard).join('')+'</div>':'<div class="settingsEmpty">No payout destination configured yet.</div>')
    +'<details class="settingsAdvanced"><summary>Manage banking details</summary>'+accountMoneyAdvancedContent()+'</details></section>';
}
function accountMoneyAdvancedContent(){
  const i=accountMoneyIdentity(),dest=accountMoneyDestinations(),methods=accountSavedMethods(),legacy=Number(settingsData?.account_money?.legacy_profile_destination_count||0);
  return '<div class="settingsAdvancedBody"><div class="settingsNotice"><strong>Sensitive payout changes require recent identity confirmation.</strong><br>Confirm your identity only in Security &amp; access. Banking screens never collect your account password.</div><button id="openPayoutSecurity" class="settingsSecondary" type="button">Open Security &amp; access</button><div class="settingsNotice"><strong>One external financial identity for this account</strong><br>Shared across profiles. Direct payment remains available even with Balance = 0. Raw card details are never stored here.</div>'
    +'<form id="accountMoneyIdentityForm" class="settingsForm"><h3>Account owner</h3><div class="settingsGrid2"><label>Identity type<select id="accountIdentityKind"><option value="unknown" '+(i.identity_kind==='unknown'?'selected':'')+'>Not set yet</option><option value="individual" '+(i.identity_kind==='individual'?'selected':'')+'>Individual / unregistered</option><option value="registered_business" '+(i.identity_kind==='registered_business'?'selected':'')+'>Registered business</option></select></label><label>Legal / account name<input id="accountLegalName" maxlength="180" value="'+sh(i.legal_name||settingsData.account?.display_name||'')+'"></label></div><div class="settingsNotice '+(i.verification_status==='verified'?'ok':'')+'"><strong>Verification: '+sh(snice(i.verification_status||'unverified'))+'</strong><br>Saving a name does not complete KYC/KYB. Provider verification is separate.</div><button class="settingsPrimary" type="submit">Save account owner</button><div id="accountMoneyIdentityStatus" class="settingsStatus"></div></form>'
    +'<div class="sectionTitle"><h3>Add bank / e-wallet destination</h3></div><form id="accountDestinationForm" class="settingsForm"><div class="settingsGrid2"><label>Type<select id="accountDestinationKind"><option value="bank">Bank</option><option value="e_wallet">E-wallet</option><option value="paymongo_wallet">PayMongo Wallet</option><option value="other">Other</option></select></label><label>Label<input id="accountDestinationLabel" maxlength="120" required placeholder="Main payout account"></label><label>Institution / provider<input id="accountDestinationInstitution" maxlength="120" placeholder="Bank / GCash / Maya"></label><label>Account holder name<input id="accountDestinationAccountName" maxlength="160"></label><label>Last 4 only<input id="accountDestinationLast4" maxlength="4" placeholder="1234"></label></div><div class="settingsNotice"><strong>Do not enter a full account or card number, PIN, password or CVV.</strong></div><button class="settingsPrimary" type="submit">Add destination</button><div id="accountDestinationStatus" class="settingsStatus"></div></form>'
    +(methods.length?'<div class="sectionTitle"><h3>Saved payment methods</h3></div><div class="settingsAccounts">'+methods.map(savedPaymentMethodCard).join('')+'</div>':'')
    +(legacy>0?'<div class="settingsNotice"><strong>'+legacy+' older profile banking reference'+(legacy===1?'':'s')+' kept for history.</strong></div>':'')
    +'</div>';
}
function advancedProfileMoneyTools(accounts,budgets,provider,profileTransfer){
  if(selectedSettingsRole==='customer'){
    return '<details class="settingsAdvanced settingsCard"><summary>Advanced personal money tools</summary><div class="settingsAdvancedBody"><p>Optional planning and transfers between your own profiles. These tools do not change your bank or e-wallet balance by themselves.</p><section><h3>Move money between my profiles</h3>'+profileTransfer+'</section></div></details>';
  }
  return '<details class="settingsAdvanced settingsCard"><summary>Advanced finance tools</summary><div class="settingsAdvancedBody"><h3>Internal planning budget</h3><p>Budget envelopes keep planned money for this profile/business separate from your other profiles. This is a planning allocation, not a provider-confirmed cash balance.</p><div class="settingsAccounts">'+(budgets.length?budgets.map(budgetCard).join(''):'<div class="settingsEmpty">No internal budget created.</div>')+'</div>'+budgetForms(accounts,budgets)+'<div class="sectionTitle"><h3>Move money between my profiles</h3></div>'+profileTransfer+'<div class="sectionTitle"><h3>Provider withdrawal status</h3></div><div class="settingsNotice '+(provider.payout_execution_ready?'ok':'')+'"><strong>'+(provider.payout_execution_ready?'Provider withdrawal connected':'Withdraw is not active yet')+'</strong><br>'+sh(provider.note||'')+'<br>Withdraw will use the default payout destination configured above in Avatar → Money & Banking. Business & Life will not reduce the external/provider balance or mark a withdrawal succeeded until the provider confirms.</div></div></details>';
}
function renderProfileFinanceSettings(profileTransfer=profileFundTransferForm(),withdrawalPolicy='Withdraw will use the default payout destination configured above in Avatar → Money & Banking. Business & Life will not reduce the external/provider balance or mark a withdrawal succeeded until the provider confirms.'){
  if(!settingsData||!ensureSettingsWorkspace())return;
  const enabled=(settingsData.profiles||[]).filter(p=>p.enabled&&ROLE_LABELS[p.role]);
  if(!selectedSettingsRole||!enabled.some(p=>p.role===selectedSettingsRole))selectedSettingsRole=enabled.some(p=>p.role===settingsData.active_role)?settingsData.active_role:(enabled[0]?.role||'customer');
  if(BUSINESS_ROLES.has(selectedSettingsRole)&&!selectedSettingsBusinessId)selectedSettingsBusinessId=settingsData.businesses?.[0]?.id||null;
  if(!BUSINESS_ROLES.has(selectedSettingsRole))selectedSettingsBusinessId=null;
  const accounts=scopeAccounts(),budgets=scopeBudgets(),business=businessForSettings(),provider=settingsData.provider||{};
  settingsWorkspace.innerHTML=profileSettingsHeader(settingsRoleTitle(),settingsRoleIntro())
    +'<section class="settingsHero settingsHeroSimple"><small>'+sh(ROLE_LABELS[selectedSettingsRole]||selectedSettingsRole).toUpperCase()+'</small><h2>'+sh(selectedSettingsRole==='customer'?'Pay, buy and get refunds without accounting clutter.':'Keep banking simple. Keep accounting inside the correct work profile.')+'</h2><p>'+sh(ROLE_MONEY_COPY[selectedSettingsRole]||'')+'</p></section>'
    +'<div data-bl-pricing="'+(selectedSettingsRole==='service_provider'?'local_services':selectedSettingsRole)+'"></div>'
    +'<section class="settingsCard settingsContextCard"><div class="settingsSimpleHead"><span class="settingsSimpleIcon">🏦</span><div><h2>Account payout destination</h2><p>Banking belongs to your account and is shared safely across profiles. This profile keeps separate books and preferences.</p></div></div><button id="openAccountMoneyFromProfile" class="settingsSecondary" type="button">Open Account Money &amp; Banking</button></section>'
    +'<section class="settingsCard settingsContextCard"><h2>'+sh(ROLE_LABELS[selectedSettingsRole]||selectedSettingsRole)+' profile</h2><div class="settingsScope"><div><strong>'+sh(BUSINESS_ROLES.has(selectedSettingsRole)?(business?.name||'Business workspace required'):'Personal profile')+'</strong><span>'+sh(BUSINESS_ROLES.has(selectedSettingsRole)?'Business books are kept separately':'No business books in this profile')+'</span></div></div>'+(BUSINESS_ROLES.has(selectedSettingsRole)?'<div class="settingsForm" style="margin-top:10px">'+businessSelector()+'</div>':'')+'</section>'
    +'<section class="settingsCard profileSettingsDestinations"><h2>Profile tools</h2><p>Tools in this section belong to the selected profile, not to your personal account.</p><div class="profileSettingsLinks"><button id="profilePromotionCenter" type="button">Promotion Center</button><button id="profileFinancialDocuments" type="button">Statements &amp; Documents</button></div></section>'
    +advancedProfileMoneyTools(accounts,budgets,provider,profileTransfer);
  bindSettings();
  document.getElementById('openAccountMoneyFromProfile')?.addEventListener('click',settingsBound(()=>openAccountMoneySettings('profile')));
  document.getElementById('profilePromotionCenter')?.addEventListener('click',settingsBound(()=>{location.href='/referral/promotion-center.html?profile='+encodeURIComponent(selectedSettingsRole)}));
  document.getElementById('profileFinancialDocuments')?.addEventListener('click',settingsBound(()=>window.BusinessLifeFinancialDocuments?.open?.()));
}
function renderSettings(){
  if(!settingsData||!ensureSettingsWorkspace())return;
  settingsViewRevision+=1;settingsSearchGeneration+=1;
  const enabled=(settingsData.profiles||[]).filter(p=>p.enabled&&ROLE_LABELS[p.role]);
  if(!selectedSettingsRole||!enabled.some(p=>p.role===selectedSettingsRole))selectedSettingsRole=enabled.some(p=>p.role===settingsData.active_role)?settingsData.active_role:(enabled[0]?.role||'');
  if(!selectedSettingsRole){settingsWorkspace.innerHTML=profileSettingsHeader('Profile settings','Activate a profile before opening its settings.')+'<div class="settingsEmpty">No active profile is available.</div>';bindSettings();return}
  if(BUSINESS_ROLES.has(selectedSettingsRole)&&!selectedSettingsBusinessId)selectedSettingsBusinessId=settingsOpenContext?.authority.businessId||settingsData.businesses?.[0]?.id||null;
  if(!BUSINESS_ROLES.has(selectedSettingsRole))selectedSettingsBusinessId=null;
  const profileTransfer=profileSettingsView==='finance'?profileFundTransferForm():null;
  const withdrawalPolicy='Withdraw will use the default payout destination configured above in Avatar → Money & Banking. Business & Life will not reduce the external/provider balance or mark a withdrawal succeeded until the provider confirms.';
  if(profileSettingsView==='finance')return renderProfileFinanceSettings(profileTransfer,withdrawalPolicy);
  settingsWorkspace.innerHTML=profileSettingsView==='identity'?profileIdentitySettings():profileSettingsView==='operatingArea'&&selectedSettingsRole==='courier'?courierOperatingAreaSettings():profileSettingsView==='status'?profileStatusSettings():profileSettingsHome();
  bindSettings();
  if(profileSettingsView==='home')settingsWorkspace.querySelector('[data-profile-settings-view="finance"]')?.insertAdjacentHTML('afterend','<button type="button" id="openAccountMoneyFromProfile"><span>🏦</span><span><strong>Account Money &amp; Banking</strong><small>Shared external payment methods and payout destinations for your account.</small></span><b>›</b></button>');
  settingsWorkspace.querySelectorAll('[data-profile-settings-view]').forEach(button=>button.onclick=settingsBound(()=>{profileSettingsView=button.dataset.profileSettingsView;renderSettings();window.scrollTo({top:0,behavior:'auto'})}));
  document.getElementById('openAccountMoneyFromProfile')?.addEventListener('click',settingsBound(()=>openAccountMoneySettings('profile')));
  document.getElementById('profilePromotionCenter')?.addEventListener('click',settingsBound(()=>{location.href='/referral/promotion-center.html?profile='+encodeURIComponent(selectedSettingsRole)}));
  document.getElementById('profileFinancialDocuments')?.addEventListener('click',settingsBound(()=>window.BusinessLifeFinancialDocuments?.open?.()));
  document.getElementById('profileGuidedTutorial')?.addEventListener('click',settingsBound(()=>document.dispatchEvent(new CustomEvent('abl:guided-onboarding-open-profile',{detail:{role:selectedSettingsRole}}))));
  document.getElementById('manageProfileLifecycle')?.addEventListener('click',settingsBound(()=>{discardSettings();profileSettingsView='home';window.BusinessLifeShell?.openAccountSettings?.('profiles')}));
}
function profileSettingsBack(){if(profileSettingsView!=='home'){profileSettingsView='home';renderSettings();window.scrollTo({top:0,behavior:'auto'});return}closeProfileSettings()}
function bindSettings(){
  const on=(id,event,action)=>document.getElementById(id)?.addEventListener(event,settingsBound(action));
  const submit=(id,action)=>{const form=document.getElementById(id);if(form)form.onsubmit=settingsBound(action)};
  on('courierOperatingAreaSearchButton','click',searchCourierOperatingArea);
  submit('courierOperatingAreaForm',saveCourierOperatingArea);bindCourierOperatingAreaResults();
  on('openPayoutSecurity','click',()=>{discardSettings();settingsMode='profile';window.BusinessLifeShell?.openAccountSettings?.('security')});
  submit('accountMoneyIdentityForm',saveAccountMoneyIdentity);submit('accountDestinationForm',saveAccountDestination);
  settingsWorkspace.querySelectorAll('[data-account-destination-disable]').forEach(button=>button.onclick=settingsBound(()=>disableAccountDestination(Number(button.dataset.accountDestinationDisable))));
  settingsWorkspace.querySelectorAll('[data-account-payout-default]').forEach(button=>button.onclick=settingsBound(()=>setDefaultAccountPayout(Number(button.dataset.accountPayoutDefault))));
  document.getElementById('settingsBack').onclick=settingsBound(settingsMode==='account'?closeAccountMoneySettings:profileSettingsBack);
  const business=document.getElementById('settingsBusinessSelect');
  if(business)business.onchange=settingsBound(()=>{selectedSettingsBusinessId=Number(business.value);editingFinancialAccountId=null;renderSettings()});
  settingsWorkspace.querySelectorAll('[data-fin-edit]').forEach(button=>button.onclick=settingsBound(()=>{editingFinancialAccountId=Number(button.dataset.finEdit);renderSettings();settingsWorkspace.querySelector('#financialAccountForm')?.scrollIntoView({behavior:'smooth',block:'start'})}));
  settingsWorkspace.querySelectorAll('[data-fin-disable]').forEach(button=>button.onclick=settingsBound(()=>setFinancialAccountStatus(Number(button.dataset.finDisable),'inactive')));
  settingsWorkspace.querySelectorAll('[data-fin-enable]').forEach(button=>button.onclick=settingsBound(()=>setFinancialAccountStatus(Number(button.dataset.finEnable),'active')));
  on('cancelFinEdit','click',()=>{editingFinancialAccountId=null;renderSettings()});
  submit('financialAccountForm',saveFinancialAccount);submit('moneyPreferencesForm',saveMoneyPreferences);
  submit('budgetCreateForm',saveBudgetEnvelope);submit('budgetAdjustForm',saveBudgetAllocation);
  const transfer=document.getElementById('profileFundTransferForm');
  if(transfer){transfer.onsubmit=settingsBound(saveProfileFundTransfer);document.getElementById('profileFundFrom').onchange=settingsBound(syncProfileFundTransfer);document.getElementById('profileFundTo').onchange=settingsBound(syncProfileFundTransfer);syncProfileFundTransfer()}
  const legacyMovement=document.getElementById('moneyMovementForm');
  if(legacyMovement){legacyMovement.onsubmit=settingsBound(saveMoneyMovement);document.getElementById('movementType').onchange=settingsBound(syncMovementDestinationOptions);syncMovementDestinationOptions()}
  for(const[kind,config]of Object.entries(SETTINGS_MONEY_FORMS))on(config.review,'click',()=>{
    reconcileSettingsMoneyActor();
    if(!settingsMoneyReviews.has(kind))return;
    settingsMoneyReviews.delete(kind);
    settingsMoneyControls(config,{locked:false,buttonDisabled:false});
    document.getElementById(config.review).hidden=true;
    document.getElementById(config.status).textContent='Enter a new instruction only after checking the earlier result.';
  });
  syncSettingsMoneyIntentControls('fund',true);syncSettingsMoneyIntentControls('budget',true);
}
function renderAccountMoneySettings(){if(!settingsData||!ensureSettingsWorkspace())return;settingsViewRevision+=1;settingsSearchGeneration+=1;settingsWorkspace.innerHTML='<div class="settingsHeader"><button class="settingsBack" type="button" id="settingsBack">‹</button><div><h1>Money &amp; Banking</h1><p>Shared external payment identity and payout destinations for your personal account.</p></div></div>'+accountMoneySettingsCard();bindSettings()}
function renderSettingsLoading(){
  settingsViewRevision+=1;settingsSearchGeneration+=1;
  settingsWorkspace.innerHTML=profileSettingsHeader(settingsMode==='account'?'Money & Banking':settingsRoleTitle(),'Loading settings…')+'<div class="settingsEmpty" role="status">Loading settings…</div>';
  document.getElementById('settingsBack').onclick=settingsBound(settingsMode==='account'?closeAccountMoneySettings:closeProfileSettings);
}
function renderSettingsLoadError(error){
  settingsData=null;settingsViewRevision+=1;settingsSearchGeneration+=1;
  settingsWorkspace.innerHTML=profileSettingsHeader(settingsMode==='account'?'Money & Banking':settingsRoleTitle(),'Settings could not be loaded.')
    +'<div class="settingsEmpty" role="alert">'+sh(error.message)+'</div><button id="settingsRetry" class="settingsSecondary" type="button">Try again</button>';
  document.getElementById('settingsBack').onclick=settingsBound(settingsMode==='account'?closeAccountMoneySettings:closeProfileSettings);
  document.getElementById('settingsRetry').onclick=settingsBound(()=>{renderSettingsLoading();return refreshSettings()});
}
async function refreshSettings(){
  const generation=++settingsReadGeneration,context=captureSettingsRequest();
  const current=()=>generation===settingsReadGeneration&&settingsRequestIsCurrent(context);
  try{
    const data=await sapi('/api/settings/finance');
    if(!current())return;
    if(Number(data.account?.id)!==context.open.authority.accountId)throw new Error('Settings could not be verified. Try again.');
    if(context.mode==='profile'&&!(data.profiles||[]).some(profile=>profile.role===context.role&&profile.enabled))throw new Error('This profile is no longer available. Open Account Settings to review it.');
    if(context.mode==='profile'&&context.role==='courier'){
      const courier=await sapi('/api/courier/delivery-profile');
      if(!current())return;
      data.courier_delivery=courier;
    }
    if(!current())return;
    settingsData=data;
    if(context.mode==='account')renderAccountMoneySettings();else renderSettings();
  }catch(error){if(!current()||settingsStaleError(error))return;renderSettingsLoadError(error)}
}
async function openProfileSettings(role=''){
  if(!stoken())return stoast('Sign in first.');
  const state=window.BusinessLifeShell?.getProfileState?.();
  const requested=role&&ROLE_LABELS[role]?role:state?.activeRole;
  if(state?.surface!=='profile'||!requested||requested!==state.activeRole)return stoast('Open the profile first, then use its Settings card.');
  if(!Number(state.accountId||state.snapshot?.account?.id))return stoast('Your account is still loading. Try again in a moment.');
  if(!ensureSettingsWorkspace())return;
  settingsMode='profile';profileSettingsView='home';selectedSettingsRole=requested;selectedSettingsBusinessId=BUSINESS_ROLES.has(requested)?settingsAuthority().businessId:null;editingFinancialAccountId=null;
  document.getElementById('drawerClose')?.click();
  if(!window.BusinessLifeShell?.openFeatureWorkspace?.('profileSettingsWorkspace')){hideSettingsBase();settingsWorkspace.classList.remove('hidden')}
  beginSettingsContext();renderSettingsLoading();await refreshSettings();
}
async function openAccountMoneySettings(returnTo='account'){
  if(!stoken())return stoast('Sign in first.');
  const state=window.BusinessLifeShell?.getProfileState?.();
  if(!Number(state?.accountId||state?.snapshot?.account?.id))return stoast('Your account is still loading. Try again in a moment.');
  if(!ensureSettingsWorkspace())return;
  settingsMode='account';accountMoneyReturn=returnTo==='profile'?'profile':'account';
  selectedSettingsRole=ROLE_LABELS[state?.activeRole]?state.activeRole:'';selectedSettingsBusinessId=null;
  document.getElementById('drawerClose')?.click();hideSettingsBase();settingsWorkspace.classList.remove('hidden');
  beginSettingsContext();renderSettingsLoading();await refreshSettings();
}
function closeAccountMoneySettings(){const returnTo=accountMoneyReturn,role=selectedSettingsRole;discardSettings();settingsMode='profile';if(returnTo==='profile')return openProfileSettings(role);return window.BusinessLifeShell?.openAccountSettings?.()}
async function setFinancialAccountStatus(id,status){try{await sapi('/api/settings/financial-accounts/'+id,{method:'PATCH',body:JSON.stringify({status})});stoast(status==='active'?'Financial destination reactivated.':'Financial destination deactivated.');editingFinancialAccountId=null;await refreshSettings()}catch(e){if(settingsStaleError(e))return;stoast(e.message)}}
async function saveFinancialAccount(e){e.preventDefault();const status=document.getElementById('financialAccountStatus');status.textContent='Saving…';const payload={profile_role:selectedSettingsRole,business_id:BUSINESS_ROLES.has(selectedSettingsRole)?Number(selectedSettingsBusinessId):null,account_kind:document.getElementById('finKind').value,display_name:document.getElementById('finDisplay').value,institution_name:document.getElementById('finInstitution').value,account_name:document.getElementById('finAccountName').value,reference_last4:document.getElementById('finLast4').value,provider_code:document.getElementById('finProvider').value,can_pay:document.getElementById('finPay').checked,can_receive:document.getElementById('finReceive').checked,can_payout:document.getElementById('finPayout').checked};const providerRef=document.getElementById('finProviderRef').value.trim();if(providerRef)payload.provider_destination_ref=providerRef;try{if(editingFinancialAccountId)await sapi('/api/settings/financial-accounts/'+editingFinancialAccountId,{method:'PATCH',body:JSON.stringify(payload)});else await sapi('/api/settings/financial-accounts',{method:'POST',body:JSON.stringify(payload)});editingFinancialAccountId=null;stoast('Financial settings saved.');await refreshSettings()}catch(err){if(settingsStaleError(err))return;status.textContent=err.message}}
async function saveMoneyPreferences(e){e.preventDefault();const status=document.getElementById('moneyPreferenceStatus');status.textContent='Saving…';const methods=[...settingsWorkspace.querySelectorAll('[data-money-method]:checked')].map(x=>x.dataset.moneyMethod);const payload={business_id:BUSINESS_ROLES.has(selectedSettingsRole)?Number(selectedSettingsBusinessId):null,default_receive_account_id:document.getElementById('prefReceive').value||null,default_spend_account_id:document.getElementById('prefSpend').value||null,default_payout_account_id:document.getElementById('prefPayout').value||null,accepted_methods:methods,payout_schedule_preference:document.getElementById('prefSchedule').value};try{await sapi('/api/settings/money-preferences/'+encodeURIComponent(selectedSettingsRole),{method:'PUT',body:JSON.stringify(payload)});stoast('Money preferences saved.');await refreshSettings()}catch(err){if(settingsStaleError(err))return;status.textContent=err.message}}
async function saveBudgetEnvelope(e){e.preventDefault();const status=document.getElementById('budgetCreateStatus');status.textContent='Saving…';const payload={profile_role:selectedSettingsRole,business_id:BUSINESS_ROLES.has(selectedSettingsRole)?Number(selectedSettingsBusinessId):null,label:document.getElementById('budgetLabel').value,purpose:document.getElementById('budgetPurpose').value,linked_financial_account_id:document.getElementById('budgetLinkedAccount').value||null,currency_code:'PHP'};try{await sapi('/api/settings/budgets',{method:'POST',body:JSON.stringify(payload)});stoast('Budget envelope created.');await refreshSettings()}catch(err){if(settingsStaleError(err))return;status.textContent=err.message}}
async function saveBudgetAllocation(e){
  e.preventDefault();
  return submitSettingsMoneyIntent('budget',()=>{
    const id=document.getElementById('budgetAdjustEnvelope').value,direction=document.getElementById('budgetAdjustDirection').value;
    if(!id)throw new Error('Create a budget first.');
    if(!['credit','debit'].includes(direction))throw new Error('Choose a budget action.');
    return {path:'/api/settings/budgets/'+id+'/entries',envelopeId:id,
      payload:{direction,entry_type:direction==='credit'?'allocation':'release',amount:settingsExactPesoAmount('budgetAdjustAmount'),note:document.getElementById('budgetAdjustNote').value}};
  },settingsBudgetAcknowledged,()=> 'Budget allocation updated.');
}
async function saveBudgetTransfer(e){e.preventDefault();const status=document.getElementById('budgetTransferStatus'),from=document.getElementById('budgetTransferFrom').value,to=document.getElementById('budgetTransferTo').value;status.textContent='Saving…';const key='budget-transfer-'+Date.now()+'-'+Math.random().toString(16).slice(2);try{const r=await sapi('/api/settings/budget-transfers',{method:'POST',headers:{'Idempotency-Key':key},body:JSON.stringify({source_envelope_id:from,destination_envelope_id:to,amount:settingsExactPesoAmount('budgetTransferAmount'),note:document.getElementById('budgetTransferNote').value})});stoast(r.provider_money_moved===false?'Budget reallocated. No provider money moved.':'Budget updated.');await refreshSettings()}catch(err){if(settingsStaleError(err))return;status.textContent=err.message}}
function syncMovementDestinationOptions(){const type=document.getElementById('movementType')?.value||'transfer',dest=document.getElementById('movementDestination');if(dest)dest.innerHTML=activeFinancialOptions(type==='transfer'?'receive':'payout')}
async function saveMoneyMovement(e){e.preventDefault();const status=document.getElementById('movementStatus');status.textContent='Creating HOLD request…';const key='money-move-'+Date.now()+'-'+Math.random().toString(16).slice(2);try{const payload={movement_type:document.getElementById('movementType').value,source_financial_account_id:document.getElementById('movementSource').value,destination_financial_account_id:document.getElementById('movementDestination').value,amount:settingsExactPesoAmount('movementAmount'),currency_code:'PHP',note:document.getElementById('movementNote').value};const r=await sapi('/api/settings/money-movements',{method:'POST',headers:{'Idempotency-Key':key},body:JSON.stringify(payload)});stoast(r.execution_status==='HOLD'?'Request saved on HOLD — no money moved.':'Movement request saved.');await refreshSettings()}catch(err){if(settingsStaleError(err))return;status.textContent=err.message}}
function bootSettings(){
  ensureSettingsWorkspace();
  window.addEventListener?.('beforeunload',event=>{
    reconcileSettingsMoneyActor();
    if(settingsMoneyReviews.size||[...settingsMoneyIntents.values()].some(intent=>intent.state!=='acknowledged')){
      event.preventDefault();event.returnValue='';
    }
  });
  document.addEventListener('abl:profile-state',event=>{
    if(settingsOpenContext&&!settingsAuthorityMatches(settingsOpenContext.authority))discardSettings();
    if(event.detail?.activeRole&&!selectedSettingsRole)selectedSettingsRole=event.detail.activeRole;
  },{passive:true});
  document.addEventListener('abl:auth-expired',discardSettings,{passive:true});
  document.addEventListener('abl:feature-workspace',event=>{if(event.detail?.workspaceId!=='profileSettingsWorkspace')discardSettings()},{passive:true});
  document.addEventListener('abl:account-settings-rendered',discardSettings,{passive:true});
  document.addEventListener('abl:business-workspace-changed',event=>{
    if(!settingsOpenContext||event.detail?.role!==settingsOpenContext.authority.role||!BUSINESS_ROLES.has(event.detail?.role))return;
    const businessId=Number(event.detail?.activeBusinessId)||null,previous=settingsOpenContext.authority.businessId;
    if(!previous&&businessId){settingsOpenContext.authority.businessId=businessId;return}
    if(previous===businessId)return;
    if(!settingsWorkspace||settingsWorkspace.classList.contains('hidden'))return discardSettings();
    beginSettingsContext();selectedSettingsBusinessId=settingsMode==='profile'?businessId:null;
    renderSettingsLoadError(new Error('Business workspace changed. Reload settings for the current business.'));
  },{passive:true});
}
window.BusinessLifeProfileSettings=Object.freeze({open:openProfileSettings,openAccountMoney:openAccountMoneySettings});
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',bootSettings,{once:true});else bootSettings();
