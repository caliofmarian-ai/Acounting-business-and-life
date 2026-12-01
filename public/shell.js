import {phGeographyCascadeMarkup,bindPhGeographyCascade} from './ph-geography-cascade.js';
import {createAppBackController} from './app-back-navigation.js';
const ROLE_META = {
  merchant: { label: 'Merchant', icon: '🏪', desc: 'Accounting, products and business', manageDesc: 'Sell products or food, manage orders, stock, pricing and business finances.', hero: 'Run your business with every peso visible.' },
  customer: { label: 'Customer', icon: '🛍️', desc: 'Discover, order and track', manageDesc: 'Shop from local businesses, place orders, choose delivery and track purchases.', hero: 'Discover local. Order with confidence.' },
  supplier: { label: 'Supplier', icon: '📦', desc: 'Catalog and procurement orders', manageDesc: 'Sell supplies to businesses, manage a B2B catalog, quotes and procurement orders.', hero: 'Supply local businesses from one place.' },
  courier: { label: 'Delivery', icon: '🛵', desc: 'Approved delivery operations', manageDesc: 'Go available, accept or decline assigned delivery requests, follow routes and track earnings.', hero: 'Deliver safely with a clear active route.' },
  service_provider: { label: 'Local Services', icon: '🛠️', desc: 'Skills, quotes and service jobs', manageDesc: 'Offer local services, receive requests, send quotes, schedule jobs and manage earnings.', hero: 'Turn your skills into trusted local work.' }
};
const ROLE_ORDER = ['merchant', 'customer', 'supplier', 'courier', 'service_provider'];
const ADMIN_RANK_LABELS = { super_admin:'Super Admin', country_admin:'Country Admin', territory_admin:'Territory Admin', specialist:'Specialist' };
const COUNTRY_META = { PH:{flag:'🇵🇭',label:'Philippines'}, RO:{flag:'🇷🇴',label:'Romania'} };
let snapshot = null;
let profileFetchedAt = 0;
let profileRefreshPromise = null;
let adminContext = null;
let adminContextFetchedAt = 0;
let adminContextRefreshPromise = null;
let activeRole = null;
let activeSurface = 'account';
let navigationEpoch = 0;
let profileTransitionSequence = 0;
let profileTransitionController = null;
let profileTransitionTimeout = null;
let profileTransitionTarget = null;
let accountSettingsView = 'home';
let toastTimer;
const PROFILE_CACHE_MS = 30000;
const ADMIN_CONTEXT_CACHE_MS = 60000;
const ADULT_ELIGIBILITY_POLICY_VERSION='ph-adult-eligibility-v1';

const PERF_TRACE_ENABLED = new URLSearchParams(location.search).get('perf') === '1';
const PERF_TRACE_STARTED_AT = performance.now();
const PERF_TRACE = {
  enabled: PERF_TRACE_ENABLED,
  started_at: PERF_TRACE_STARTED_AT,
  marks: {},
  renders: { account_home:0, drawer:0 },
  notes: []
};
function perfMark(name){
  if(!PERF_TRACE_ENABLED)return;
  PERF_TRACE.marks[name]=Number((performance.now()-PERF_TRACE_STARTED_AT).toFixed(2));
}
function perfRender(name){
  if(!PERF_TRACE_ENABLED)return;
  if(!(name in PERF_TRACE.renders))PERF_TRACE.renders[name]=0;
  PERF_TRACE.renders[name]+=1;
}
if(PERF_TRACE_ENABLED){
  perfMark('shell_script_loaded');
  window.BusinessLifePerformanceTrace=Object.freeze({
    snapshot:()=>JSON.parse(JSON.stringify(PERF_TRACE))
  });
}

const token = () => Boolean(window.ABLSession?.authenticated());
const escapeHtml = value => String(value ?? '').replace(/[&<>'"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[c]));

const appBackController=createAppBackController({
  history:window.history,
  subscribePop:listener=>window.addEventListener('popstate',listener),
  getContext:()=>({authenticated:token(),accountId:snapshot?.account?.id||null,activeRole:snapshot?.account?.active_role||null}),
  restore:restoreAppBackRoute,
  onChange:state=>{
    const button=document.getElementById('appNavigationBack');
    if(button)button.hidden=!state.canGoBack;
    if(!state.exitPending)document.getElementById('appExitPrompt')?.remove();
  },
  onExit:openAppExitPrompt
});
function restoreAppBackRoute(route){
  if(!token()||!snapshot?.account)return false;
  if(route.kind==='account-home'){openAccountHome();return true}
  if(route.kind==='account-settings')return openAccountSettings(route.view||'home').then(()=>true);
  if(route.role!==snapshot.account.active_role)return false;
  if(route.kind==='profile-home'){showActiveWorkspace();return true}
  if(route.kind==='merchant-view'&&route.role==='merchant'){
    const button=document.querySelector('.bottomNav [data-view="'+route.view+'"]');
    if(!button||!['Dashboard','Stock','Money','Sell','Menu','History','Add'].includes(route.view))return false;
    showActiveWorkspace();
    button.click();
    return true;
  }
  if(route.kind==='feature-workspace'){
    showActiveWorkspace();
    if(route.workspaceId==='merchantAgentsWorkspace'&&route.role==='merchant'){
      return window.BusinessLifeOrders?.openMerchantAgents().then(()=>true)??false;
    }
    return openFeatureWorkspace(route.workspaceId);
  }
  return false;
}
function ensureAppBackChrome(){
  const actions=document.querySelector('.topActions');
  if(!actions)return;
  if(!document.getElementById('appNavigationBack')){
    const button=document.createElement('button');
    button.id='appNavigationBack';button.className='appNavigationBack';
    button.type='button';button.textContent='← Back';button.setAttribute('aria-label','Go back to previous screen');
    button.hidden=true;button.onclick=()=>appBackController.back();
    actions.prepend(button);
  }
}
function bindMerchantBackNavigation(){
  // Explicit known Merchant view controls; no global click interception or synthetic router.
  const allowed=new Set(['Dashboard','Stock','Money','Sell','Menu','History','Add']);
  const recordView=name=>{
    if(!allowed.has(name)||activeSurface!=='profile'||activeRole!=='merchant')return;
    const view=document.getElementById('view'+name);
    if(!view||view.classList.contains('hidden'))return;
    const route=appBackController.getState().activeRoute;
    // Merchant Today is already represented by the profile-home entry on initial entry.
    if(name==='Dashboard'&&route?.kind==='profile-home'&&route?.role==='merchant')return;
    appBackController.record({kind:'merchant-view',role:'merchant',view:name});
  };
  const attach=(selector,resolve)=>{
    document.querySelectorAll(selector).forEach(button=>{
      if(button.dataset.appBackWired==='1')return;
      button.dataset.appBackWired='1';
      button.addEventListener('click',()=>queueMicrotask(()=>recordView(resolve(button))));
    });
  };
  attach('.bottomNav [data-view]',button=>button.dataset.view);
  attach('[data-view-link]',button=>button.dataset.viewLink);
  const actions={inventory:'Stock',money:'Money','quick-sale':'Sell',recipes:'Menu'};
  attach('[data-today-action]',button=>actions[button.dataset.todayAction]||'');
}
function openAppExitPrompt({stay,leave}){
  let overlay=document.getElementById('appExitPrompt');
  if(!overlay){
    overlay=document.createElement('div');overlay.id='appExitPrompt';overlay.className='appExitPrompt';
    overlay.innerHTML='<section role="alertdialog" aria-modal="true" aria-labelledby="appExitTitle" aria-describedby="appExitDescription"><h2 id="appExitTitle">Leave Business & Life?</h2><p id="appExitDescription">You are on the first screen. Do you want to leave the app?</p><div><button type="button" data-app-exit="stay">Stay here</button><button type="button" data-app-exit="leave">Leave app</button></div></section>';
    document.body.appendChild(overlay);
  }
  const filipino=String(document.documentElement.lang||'').toLowerCase().startsWith('fil');
  overlay.querySelector('#appExitTitle').textContent=filipino?'Umalis sa Business & Life?':'Leave Business & Life?';
  overlay.querySelector('#appExitDescription').textContent=filipino?'Nasa unang screen ka na. Gusto mo bang lumabas?':'You are on the first screen. Do you want to leave the app?';
  const stayButton=overlay.querySelector('[data-app-exit="stay"]');
  const leaveButton=overlay.querySelector('[data-app-exit="leave"]');
  stayButton.textContent=filipino?'Manatili':'Stay here';
  leaveButton.textContent=filipino?'Lumabas':'Leave app';
  stayButton.onclick=()=>{overlay.remove();stay()};
  leaveButton.onclick=()=>{overlay.remove();leave()};
  overlay.onkeydown=event=>{if(event.key==='Escape'){event.preventDefault();stayButton.click()}};
  stayButton.focus();
}


async function profileApi(path, options = {}) {
  const headers = { 'Content-Type': 'application/json', ...(options.headers || {}) };
  const controller = options.signal ? null : new AbortController();
  const timeout = controller ? setTimeout(() => controller.abort(), 10000) : null;
  try {
    const response = await fetch(path, { ...options, headers, signal: options.signal || controller?.signal });
    const data = await response.json().catch(() => ({}));
    if (response.status === 401) {
      window.ABLSession?.clearReadableSession();
      snapshot=null;profileFetchedAt=0;adminContext=null;adminContextFetchedAt=0;activeRole=null;activeSurface='account';
      document.getElementById('shell')?.classList.add('hidden');
      document.getElementById('login')?.classList.remove('hidden');
      document.dispatchEvent(new CustomEvent('abl:auth-expired'));
      const error=new Error(data.error || 'Please sign in again.');
      error.status=401;
      throw error;
    }
    if (!response.ok) {
      const error=new Error(data.error || `Request failed (${response.status})`);
      error.status=response.status;
      throw error;
    }
    return data;
  } catch (error) {
    if (error?.name === 'AbortError') throw new Error('The app is taking too long to respond. Check your connection and try again.');
    throw error;
  } finally {
    if (timeout) clearTimeout(timeout);
  }
}

function initials(name) {
  const bits = String(name || '').trim().split(/\s+/).filter(Boolean);
  return (bits[0]?.[0] || '').toUpperCase();
}
function avatarMarkup(account, extraClass = '') {
  const image = account?.avatar_data_url;
  if (image) return `<span class="accountAvatar ${extraClass}"><img src="${image}" alt="Account avatar"></span>`;
  const initial=initials(account?.display_name);
  if(!initial)return `<span class="accountAvatar accountAvatarLoading ${extraClass}" aria-hidden="true"></span>`;
  return `<span class="accountAvatar ${extraClass}" aria-hidden="true">${escapeHtml(initial)}</span>`;
}
function roleProfile(role) { return snapshot?.profiles?.find(p => p.role === role); }
function isEnabled(role) { const profile=roleProfile(role);return Boolean(profile?.enabled&&profile?.status==='active'); }
function isCompanyTestAccount(account=snapshot?.account){return Boolean(account?.is_test_account&&account?.account_mode==='company_test')}
function accountDetailsReady(account=snapshot?.account){return Boolean(String(account?.display_name||'').trim()&&String(account?.email||'').trim()&&(isCompanyTestAccount(account)||Boolean(snapshot?.geography?.assigned)))}
function accountIdentityLabel(account=snapshot?.account){return isCompanyTestAccount(account)?'Test Account ID':'Personal ID'}
function testAccountRoleLabel(account=snapshot?.account){return account?.test_role_label||ROLE_META[account?.test_role]?.label||String(account?.test_role||'Test').replaceAll('_',' ')}
function adminRank(assignment){ return assignment?.effective_rank || assignment?.authority_rank || assignment?.admin_role || 'admin'; }
function highestAdminAssignment(){
  const levels={super_admin:100,country_admin:80,territory_admin:60,specialist:40};
  return [...(adminContext?.assignments||[])].sort((a,b)=>(levels[adminRank(b)]||0)-(levels[adminRank(a)]||0))[0]||null;
}
function isSuperAdminAccount(){
  return (adminContext?.assignments||[]).some(assignment=>adminRank(assignment)==='super_admin');
}
function countryMeta(code){return COUNTRY_META[code]||{flag:'🌐',label:code||'Country not set'}}
function identityLine(id,label='ID'){
  return `<span class="publicIdentity"><span>${escapeHtml(label)}</span><code>${escapeHtml(id||'Preparing ID…')}</code>${id?`<button type="button" data-copy-id="${escapeHtml(id)}" aria-label="Copy ${escapeHtml(label)}">Copy</button>`:''}</span>`;
}
function bindCopyIds(panel){panel.querySelectorAll('[data-copy-id]').forEach(button=>button.onclick=async()=>{try{await navigator.clipboard.writeText(button.dataset.copyId);showToast('ID copied.')}catch{showToast('Select and copy the ID manually.')}})}
function drawerHeader(account,back=false){const country=countryMeta(account.country_code),test=isCompanyTestAccount(account);return `<div class="drawerHandle"></div><div class="drawerHeader">${back?'<button id="drawerBack" class="drawerBack" type="button" aria-label="Back">‹</button>':avatarMarkup(account)}<div class="drawerIdentity"><h2>${escapeHtml(back?'Account Settings':account.display_name||'Business owner')}</h2><p>${test?'🧪 '+escapeHtml(testAccountRoleLabel(account))+' · managed by '+escapeHtml(account.managed_by||'Business & Life'):country.flag+' '+escapeHtml(country.label)+' · '+escapeHtml(account.country_code||'')}</p>${identityLine(account.personal_id,accountIdentityLabel(account))}</div><button id="drawerClose" class="drawerClose" type="button" aria-label="Close">×</button></div>`}
async function refreshAdminContext(force=false){
  if(!token()){adminContext=null;adminContextFetchedAt=0;return null}
  if(!force&&adminContextFetchedAt&&Date.now()-adminContextFetchedAt<ADMIN_CONTEXT_CACHE_MS)return adminContext;
  if(adminContextRefreshPromise)return adminContextRefreshPromise;
  adminContextRefreshPromise=(async()=>{
    try{
      const data=await profileApi('/api/admin/me');
      adminContext=data?.is_admin?data:null;
      adminContextFetchedAt=Date.now();
      return adminContext;
    }catch(_error){
      adminContext=null;
      return null;
    }
  })();
  try{return await adminContextRefreshPromise}
  finally{adminContextRefreshPromise=null}
}

function showToast(message) {
  const toast = document.getElementById('roleToast');
  if (!toast) return;
  toast.textContent = message;
  toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('show'), 2600);
}

function profileTransitionMeta(target){
  if(target==='admin')return{label:'Admin',icon:'🛡️',detail:'Loading delegated administration and release controls.'};
  const meta=ROLE_META[target]||{};
  return{label:meta.label||'Profile',icon:meta.icon||'•',detail:meta.desc||'Preparing the selected workspace.'};
}
function clearProfileTransition(transition=null){
  if(transition&&transition.id!==profileTransitionSequence)return false;
  if(profileTransitionTimeout)clearTimeout(profileTransitionTimeout);
  profileTransitionTimeout=null;
  profileTransitionController=null;
  profileTransitionTarget=null;
  document.body.classList.remove('profileTransitionActive');
  const hub=document.getElementById('roleHub');
  hub?.classList.remove('profileTransitionHub');
  hub?.removeAttribute('aria-busy');
  if(hub)delete hub.dataset.profileTransition;
  return true;
}
function renderProfileTransition(target){
  const hub=document.getElementById('roleHub'),meta=profileTransitionMeta(target);
  if(!hub)return;
  document.getElementById('accountSettingsWorkspace')?.classList.add('hidden');
  hub.dataset.profileTransition=target;
  hub.classList.add('profileTransitionHub');
  hub.setAttribute('aria-busy','true');
  hub.innerHTML=`<div class="hubHero profileTransitionHero" role="status" aria-live="polite"><div class="hubEyebrow">${escapeHtml(meta.label)} workspace</div><h1>${escapeHtml(meta.icon)} Opening ${escapeHtml(meta.label)}…</h1><p>${escapeHtml(meta.detail)}</p><span class="hubStatus">Switching securely</span></div><div class="hubSectionTitle profileTransitionHeading"><h2>Preparing your destination</h2><span>Previous profile actions are closed</span></div><div class="hubGrid profileTransitionGrid" aria-hidden="true">${Array.from({length:6},(_,index)=>`<div class="hubTile profileTransitionTile"><span class="profileTransitionIcon"></span><strong></strong><small class="${index%2?'short':''}"></small></div>`).join('')}</div>`;
  hub.classList.remove('hidden');
  document.body.classList.add('profileTransitionActive');
}
function beginProfileTransition(role){
  profileTransitionController?.abort();
  if(profileTransitionTimeout)clearTimeout(profileTransitionTimeout);
  const id=++profileTransitionSequence,controller=new AbortController(),startedAt=performance.now();
  navigationEpoch+=1;
  perfMark('profile_transition_intent');
  profileTransitionController=controller;
  profileTransitionTarget=role;
  activeSurface='transition';
  activeRole=null;
  closeDrawer();
  hideFeatureWorkspaces();
  hideMerchantWorkspace();
  renderTopAccount();
  renderProfileTransition(role);
  publishProfileState();
  profileTransitionTimeout=setTimeout(()=>controller.abort(),10000);
  return{id,role,controller,navigationEpoch,startedAt};
}
function profileTransitionIsCurrent(transition){
  return Boolean(transition&&transition.id===profileTransitionSequence&&profileTransitionController===transition.controller&&!transition.controller.signal.aborted);
}
function beginLocalNavigation(){
  profileTransitionController?.abort();
  profileTransitionSequence+=1;
  navigationEpoch+=1;
  clearProfileTransition();
}
function beginAdminNavigation(){
  beginLocalNavigation();
  profileTransitionTarget='admin';
  activeSurface='transition';
  activeRole=null;
  closeDrawer();
  hideFeatureWorkspaces();
  hideMerchantWorkspace();
  renderTopAccount();
  renderProfileTransition('admin');
  publishProfileState();
  window.location.assign('/admin');
}
function mergeActiveRoleResponse(base,response,role){
  if(response?.account)return response;
  if(!base?.account)return base;
  return{...base,account:{...base.account,active_role:response?.active_role||role,updated_at:response?.updated_at||base.account.updated_at}};
}
function isProfileStateCurrent(state){
  return Boolean(state&&Number(state.navigationEpoch)===navigationEpoch&&state.surface===activeSurface&&(state.surface!=='profile'||state.activeRole===activeRole));
}
function isNavigationCurrent(epoch,role){
  return Number(epoch)===navigationEpoch&&activeSurface==='profile'&&activeRole===role;
}

function openProfileSettingsForRole(role){
  const open=window.BusinessLifeProfileSettings?.open;
  if(typeof open==='function')return open(role);
  showToast('Profile Settings is still loading. Try again in a moment.');
  return false;
}
function openAccountMoneySettings(){
  const open=window.BusinessLifeProfileSettings?.openAccountMoney;
  if(typeof open==='function')return open();
  showToast('Money & Banking is still loading. Try again in a moment.');
  return false;
}
function openMerchantLocalDestination(name){
  if(activeSurface!=='profile'||activeRole!=='merchant')return showToast('Open the Merchant profile first.');
  if(name==='Menu'&&document.getElementById('merchantRecipesNav')?.classList.contains('roleFinanceHidden'))
    return showToast('Products & recipes is unavailable for this business.');
  closeDrawer();
  hideFeatureWorkspaces();
  document.getElementById('accountSettingsWorkspace')?.classList.add('hidden');
  document.getElementById('roleHub')?.classList.add('hidden');
  const legacyNav=document.querySelector('.bottomNav');
  legacyNav?.classList.remove('hidden'); // Keep its existing canonical click handlers, not its appearance.
  const destination=legacyNav?.querySelector('[data-view="'+name+'"]');
  if(!destination)return showToast('This Merchant destination is unavailable.');
  destination.click();
  window.scrollTo({top:0,behavior:'auto'});
  return true;
}
function openMerchantDestination(destination){
  if(destination==='merchantHome')return showActiveWorkspace();
  if(destination==='stockQuickButton')return openMerchantLocalDestination('Stock');
  if(destination==='moneyQuickButton')return openMerchantLocalDestination('Money');
  if(destination==='recipesQuickButton')return openMerchantLocalDestination('Menu');
  if(destination==='profileSettings')return openProfileSettingsForRole('merchant');
  const action=destination==='ordersQuickButton'?window.BusinessLifeOrders?.openMerchantOrders
    :destination==='merchantAgentsButton'?window.BusinessLifeOrders?.openMerchantAgents
    :destination==='catalogQuickButton'?window.BusinessLifeMarketplace?.openMerchantCatalog
    :destination==='marketQuickButton'?window.BusinessLifeMarketplace?.openMerchantStore
    :destination==='supQuickButton'?window.BusinessLifeSuppliers?.openMerchantProcurement
    :destination==='deliveryQuickButton'?window.BusinessLifeDelivery?.openMerchantDelivery
    :null;
  if(typeof action==='function')return action();
  showToast('This Merchant tool is still loading. Try again in a moment.');
}

function ensureShellChrome() {
  const shell = document.getElementById('shell');
  const topActions = document.querySelector('.topActions');
  if (!shell || !topActions) return false;
  let controls=document.querySelector('.shellProfileControls');
  if (!controls) {
    controls = document.createElement('div');
    controls.className = 'shellProfileControls';
    controls.innerHTML = `<button id="activeRolePill" class="activeRolePill" type="button" aria-live="polite" aria-label="Open Account Home">Account</button><button id="accountAvatarButton" class="accountAvatarButton" type="button" aria-label="Open Account Home"><span class="accountAvatar accountAvatarLoading" aria-hidden="true"></span></button>`;
    const more=document.getElementById('lazyMoreBtn');
    if(more?.parentElement===topActions)topActions.insertBefore(controls,more);
    else topActions.appendChild(controls);
  }
  const rolePill=controls.querySelector('#activeRolePill');
  const avatarButton=controls.querySelector('#accountAvatarButton');
  if(rolePill&&!rolePill.dataset.shellWired){
    rolePill.dataset.shellWired='true';
    rolePill.addEventListener('click',()=>{if(activeSurface==='profile'&&activeRole)showActiveWorkspace();else openAccountHome()});
  }
  if(avatarButton&&!avatarButton.dataset.shellWired){
    avatarButton.dataset.shellWired='true';
    avatarButton.addEventListener('click',openAccountHome);
  }
  if (!document.getElementById('merchantWorkspaceNav')) {
    const nav=document.createElement('nav');
    nav.id='merchantWorkspaceNav';
    nav.className='merchantWorkspaceNav hidden';
    nav.setAttribute('aria-label','Merchant workspace navigation');
    nav.innerHTML='<div id="merchantWorkspaceActions" class="merchantWorkspaceActions"><button id="merchantHomeButton" class="merchantWorkspaceButton merchantHomeButton active" type="button" data-merchant-nav="home" aria-current="page">Today</button><button id="ordersQuickButton" class="merchantWorkspaceButton" type="button" data-merchant-nav="orders">Orders</button><button id="merchantAgentsButton" class="merchantWorkspaceButton" type="button" data-merchant-nav="agents">AI agents</button><button id="catalogQuickButton" class="merchantWorkspaceButton" type="button" data-merchant-nav="catalog">Catalog</button><button id="merchantRecipesTopButton" class="merchantWorkspaceButton roleFinanceHidden" type="button" data-merchant-nav="recipes">Products &amp; recipes</button><button id="merchantStockTopButton" class="merchantWorkspaceButton" type="button" data-merchant-nav="stock">Stock</button><button id="merchantMoneyTopButton" class="merchantWorkspaceButton" type="button" data-merchant-nav="money">Money</button><details id="merchantBusinessTools" class="merchantBusinessTools"><summary class="merchantWorkspaceButton">Business tools</summary><div class="merchantBusinessToolsMenu"><button id="marketQuickButton" class="merchantWorkspaceButton" type="button" data-merchant-nav="storefront">Storefront</button><button id="supQuickButton" class="merchantWorkspaceButton" type="button" data-merchant-nav="suppliers">Suppliers</button><button id="deliveryQuickButton" class="merchantWorkspaceButton" type="button" data-merchant-nav="delivery">Delivery</button><button id="profileSettingsQuickButton" class="merchantWorkspaceButton" type="button" data-merchant-nav="settings">Settings</button></div></details></div><span class="merchantWorkspaceLoading" role="status">Preparing Merchant menu…</span>';
    shell.querySelector('.topbar')?.insertAdjacentElement('afterend',nav);
    const merchantDesktopRoutes={
      merchantHomeButton:'merchantHome',
      ordersQuickButton:'ordersQuickButton',
      merchantAgentsButton:'merchantAgentsButton',
      catalogQuickButton:'catalogQuickButton',
      merchantRecipesTopButton:'recipesQuickButton',
      merchantStockTopButton:'stockQuickButton',
      merchantMoneyTopButton:'moneyQuickButton',
      marketQuickButton:'marketQuickButton',
      supQuickButton:'supQuickButton',
      deliveryQuickButton:'deliveryQuickButton',
      profileSettingsQuickButton:'profileSettings'
    };
    for(const [buttonId,destination] of Object.entries(merchantDesktopRoutes)){
      const button=nav.querySelector('#'+buttonId);
      if(button&&!button.dataset.shellMerchantWired){
        button.dataset.shellMerchantWired='true';
        button.addEventListener('click',()=>{
          button.closest?.('#merchantBusinessTools')?.removeAttribute('open');
          openMerchantDestination(destination);
        });
      }
    }
  }
  if (!document.getElementById('merchantMobileTools')) {
    const tools=document.createElement('section');
    tools.id='merchantMobileTools';
    tools.className='merchantMobileTools hidden';
    tools.setAttribute('aria-label','Merchant tools');
    tools.innerHTML='<div class="merchantMobileToolsHead"><strong>Merchant tools</strong><span>Business workspace</span></div><div class="merchantMobileToolsGrid"><button type="button" data-merchant-mobile-action="merchantHome"><span aria-hidden="true">🏠</span><strong>Today</strong></button><button type="button" data-merchant-mobile-action="ordersQuickButton"><span aria-hidden="true">🧾</span><strong>Orders</strong></button><button type="button" data-merchant-mobile-action="catalogQuickButton"><span aria-hidden="true">🏷️</span><strong>Catalog</strong></button><button type="button" data-merchant-mobile-action="marketQuickButton"><span aria-hidden="true">🏪</span><strong>Storefront</strong></button><button type="button" data-merchant-mobile-action="supQuickButton"><span aria-hidden="true">📦</span><strong>Suppliers</strong></button><button type="button" data-merchant-mobile-action="deliveryQuickButton"><span aria-hidden="true">🛵</span><strong>Delivery</strong></button><button type="button" data-merchant-mobile-action="profileSettings"><span aria-hidden="true">⚙️</span><strong>Profile Settings</strong></button></div>';
    const nav=document.getElementById('merchantWorkspaceNav');
    if(nav)nav.insertAdjacentElement('afterend',tools);
    else shell.querySelector('.topbar')?.insertAdjacentElement('afterend',tools);
    tools.querySelectorAll('[data-merchant-mobile-action]').forEach(button=>{
      if(button.dataset.shellMerchantWired)return;
      button.dataset.shellMerchantWired='true';
      button.addEventListener('click',()=>openMerchantDestination(button.dataset.merchantMobileAction));
    });
  }
  if (!document.getElementById('roleHub')) {
    const hub = document.createElement('section');
    hub.id = 'roleHub';
    hub.className = 'roleHub hidden';
    const topbar = shell.querySelector('.topbar');
    topbar.insertAdjacentElement('afterend', hub);
  }
  if (!document.getElementById('accountSettingsWorkspace')) {
    const workspace = document.createElement('section');
    workspace.id = 'accountSettingsWorkspace';
    workspace.className = 'accountSettingsWorkspace hidden';
    shell.querySelector('.topbar')?.insertAdjacentElement('afterend', workspace);
  }
  if (!document.getElementById('profileDrawerBackdrop')) {
    const backdrop = document.createElement('div');
    backdrop.id = 'profileDrawerBackdrop';
    backdrop.className = 'profileDrawerBackdrop hidden';
    backdrop.innerHTML = `<aside id="profileDrawerPanel" class="profileDrawerPanel" role="dialog" aria-modal="true" aria-label="Account and profiles"></aside>`;
    document.body.appendChild(backdrop);
    backdrop.addEventListener('click', e => { if (e.target === backdrop) closeDrawer(); });
  }
  if (!document.getElementById('roleToast')) {
    const toast = document.createElement('div');
    toast.id = 'roleToast'; toast.className = 'roleToast'; toast.setAttribute('role', 'status');
    document.body.appendChild(toast);
  }
  return true;
}

function syncMerchantWorkspaceNavVisibility(){
  const visible=activeSurface==='profile'&&activeRole==='merchant';
  document.body.dataset.merchantNav=visible?'unified':'';
  document.getElementById('merchantWorkspaceNav')?.classList.toggle('hidden',!visible);
  document.getElementById('merchantMobileTools')?.classList.toggle('hidden',!visible);
}
function syncBusinessWorkspacePlaceholder(){
  const role=activeSurface==='profile'?activeRole:null;
  let bar=document.getElementById('businessWorkspaceBar');
  if(!['merchant','supplier'].includes(role)){
    bar?.remove();
    return;
  }
  if(!bar){
    bar=document.createElement('div');
    bar.id='businessWorkspaceBar';
    bar.className='businessWorkspaceBar businessWorkspaceBarPending';
    bar.setAttribute('aria-busy','true');
  }
  if(bar.classList.contains('businessWorkspaceBarPending')){
    bar.innerHTML='<div><span class="workspaceEyebrow">'+(role==='supplier'?'Supplier finances':'Current business')+'</span><strong>Preparing workspace…</strong></div><span class="workspaceIsolated">Loading</span>';
  }
  const nav=document.getElementById('merchantWorkspaceNav');
  const topbar=document.querySelector('.topbar');
  if(role==='merchant'&&nav)nav.insertAdjacentElement('afterend',bar);
  else if(topbar)topbar.insertAdjacentElement('afterend',bar);
}
function renderTopAccount() {
  if (!snapshot?.account) return;
  const button = document.getElementById('accountAvatarButton');
  const pill = document.getElementById('activeRolePill');
  const transitioning=activeSurface==='transition'&&profileTransitionTarget;
  const transition=transitioning?profileTransitionMeta(profileTransitionTarget):null;
  if (button) {
    button.innerHTML = avatarMarkup(snapshot.account);
    button.disabled=Boolean(transitioning);
    if(transitioning)button.setAttribute('aria-busy','true');else button.removeAttribute('aria-busy');
  }
  if (pill) {
    pill.textContent = transitioning ? `Opening ${transition.label}…` : activeSurface === 'profile' ? (ROLE_META[activeRole]?.label || activeRole || 'Account') : activeSurface === 'admin' ? 'Admin' : 'Account';
    pill.dataset.surface=activeSurface;
    pill.disabled=Boolean(transitioning);
    if(transitioning)pill.setAttribute('aria-busy','true');else pill.removeAttribute('aria-busy');
    pill.setAttribute('aria-label',transitioning?`Opening ${transition.label}`:activeSurface==='profile'&&activeRole?`Open ${ROLE_META[activeRole]?.label||activeRole} home`:'Open Account Home');
  }
  syncMerchantWorkspaceNavVisibility();
  syncBusinessWorkspacePlaceholder();
}

function renderDrawer() {
  perfRender('drawer');
  if (!snapshot?.account) return;
  const account = snapshot.account;
  const panel = document.getElementById('profileDrawerPanel');
  if (!panel) return;
  const profileRows = ROLE_ORDER.filter(isEnabled).map(role => {
    const meta = ROLE_META[role];
    const profile = roleProfile(role);
    const enabled = Boolean(profile?.enabled);
    const current = activeRole === role;
    const statusText = role === 'courier' && snapshot.courier ? ` • ${snapshot.courier.eligibility_status.replaceAll('_',' ')}` : '';
    return `<div class="profileRole ${current ? 'active' : ''}">
      <span class="roleIcon">${meta.icon}</span>
      <span class="roleCopy"><strong>${meta.label}</strong><small>${meta.desc}${statusText}</small><code>${escapeHtml(profile?.profile_id||'')}</code></span>
      <button class="roleAction ${current ? 'active' : ''}" type="button" data-role-action="${role}" ${current?'disabled':''}>${current ? 'Active' : 'Switch'}</button>
    </div>`;
  }).join('');
  panel.innerHTML = `
    ${drawerHeader(account)}
    <button id="accountHomeButton" class="accountSettingsEntry" type="button"><span>${isCompanyTestAccount(account)?'🧪':'👤'}</span><span><strong>Account Home</strong><small>${isCompanyTestAccount(account)?'Company test identity and assigned role':'Personal identity and profile selection'}</small></span><b>›</b></button>
    <section class="drawerSection"><h3>Active profiles</h3><div class="profileRoleList">${profileRows||'<p class="drawerEmpty">No active profiles yet.</p>'}</div></section>
    ${adminContext?.is_admin?'<button id="adminWorkspaceButton" class="accountSettingsEntry adminWorkspaceEntry" type="button"><span>🛡️</span><span><strong>Admin Workspace</strong><small>Delegated administrative access</small></span><b>›</b></button>':''}
    <button id="accountSettingsButton" class="accountSettingsEntry" type="button"><span>⚙️</span><span><strong>Account Settings</strong><small>${isCompanyTestAccount(account)?'Test identity, security and assigned role':'Personal details, security and profile management'}</small></span><b>›</b></button>
    <button id="drawerSignOutButton" class="accountSignOutEntry" type="button"><span>↪</span><span><strong>Sign out</strong><small>End this account session on this device</small></span></button>`;
  panel.querySelector('#drawerClose').onclick = closeDrawer;
  panel.querySelector('#accountHomeButton').onclick = openAccountHome;
  panel.querySelector('#accountSettingsButton').onclick = () => openAccountSettings();
  panel.querySelector('#drawerSignOutButton').onclick = event => signOutCurrentAccount(event.currentTarget);
  panel.querySelector('#adminWorkspaceButton')?.addEventListener('click',beginAdminNavigation);
  panel.querySelectorAll('[data-role-action]').forEach(btn => btn.onclick = () => enableOrSwitch(btn.dataset.roleAction));
  bindCopyIds(panel);
  document.dispatchEvent(new CustomEvent('abl:drawer-rendered', { detail: { activeRole, accountId: Number(account.id) || null, view:'profiles' } }));
}

function profileManagementMarkup(){
  const account=snapshot.account;
  let emailReady=Boolean(account.email_verified_at);
  let detailsReady=accountDetailsReady(account);
  const superAdmin=isSuperAdminAccount(),test=isCompanyTestAccount(account);
  const adultReady=Boolean(snapshot?.adult_eligibility?.eligible);
  let areaReady=test||Boolean(snapshot?.geography?.operational_onboarding_available);
  if(superAdmin){emailReady=true;detailsReady=true;areaReady=true}
  const roles=test?ROLE_ORDER.filter(role=>role===account.test_role):ROLE_ORDER;
  if(!roles.length)return `<div class="companyTestRoleBoundary"><strong>${escapeHtml(testAccountRoleLabel(account))} test account</strong><p>This company-managed account is reserved for Admin testing and does not require a personal operational profile.</p></div>`;
  return roles.map(role=>{
    const meta=ROLE_META[role],profile=roleProfile(role),enabled=Boolean(profile?.enabled&&profile?.status==='active');
    const state=profile?.status||'not_started',reactivable=state==='disabled';
    const inProgress=['application_started','requirements_pending','submitted','under_review','rejected'].includes(state);
    let action,label;
    if(enabled){action=`data-profile-toggle="${role}" data-enabled="1"`;label='Disable'}
    else if(!adultReady){action=`data-adult-eligibility="${role}"`;label='Confirm 18+ first'}
    else if(!emailReady){action=`data-verify-email="${role}"`;label='Verify email first'}
    else if(!detailsReady){action=`data-complete-personal="${role}"`;label='Complete details'}
    else if(!areaReady){action=`data-complete-personal="${role}"`;label='Area not open'}
    else if(reactivable){action=`data-profile-reactivate="${role}"`;label='Reactivate'}
    else{action=`data-role-action="${role}"`;label=superAdmin?'Activate':inProgress?'Continue onboarding':'Start onboarding'}
    const status=enabled?'Active profile':reactivable?'Disabled · ID and history preserved':!adultReady?'Adult eligibility confirmation required':superAdmin?'Ready for Super Admin testing':inProgress?state.replaceAll('_',' '):!emailReady?'Email verification required':!detailsReady?'Personal details required':!areaReady?(snapshot?.geography?.message||'Area not open for onboarding'):'Not active';
    return `<div class="profileRole manageProfileRole"><span class="roleIcon">${meta.icon}</span><span class="roleCopy"><strong>${meta.label}</strong><small class="rolePurpose">${escapeHtml(meta.manageDesc||meta.desc)}</small><small class="roleStatus">Status · ${escapeHtml(status)}</small><code>${escapeHtml(profile?.profile_id||`${account.personal_id}-${({merchant:'ME',customer:'CU',supplier:'SU',courier:'DE',service_provider:'LS'})[role]}`)}</code></span><button class="roleAction ${enabled?'active':'enable'}" type="button" ${action}>${label}</button></div>`
  }).join('');
}


function accountGeographyStatusLabel(geo=snapshot?.geography){
  if(!geo?.assigned)return'Area required';
  return geo.exact_territory?.status?String(geo.exact_territory.status).replaceAll('_',' '):'Not opened';
}
function accountGeographyTone(geo=snapshot?.geography){
  const status=geo?.exact_territory?.status||'not_opened';
  if(['active','onboarding'].includes(status))return'ok';
  if(['planned','paused','not_opened'].includes(status))return'warn';
  return'blocked';
}
function accountAvailabilityMessage(geo=snapshot?.geography){
  const status=geo?.exact_territory?.status||'not_opened';
  if(['active','onboarding'].includes(status))return{tone:'ok',title:'Business & Life is available in your area',body:'You can continue with profile onboarding and available services.'};
  if(status==='paused')return{tone:'warn',title:'Onboarding is temporarily unavailable in your area',body:'We will notify you when onboarding reopens.'};
  if(['suspended','closed'].includes(status))return{tone:'blocked',title:'Business & Life is not currently available in your area',body:'We will notify you if availability changes.'};
  return{tone:'warn',title:'Business & Life is not available in your area yet',body:'We will notify you when onboarding opens.'};
}
function accountGeographyBanner(test=false){
  const geo=snapshot?.geography||{};
  if(test)return'';
  if(!geo.assigned)return '<section class="accountGeographyNotice warn"><span aria-hidden="true">📍</span><div><strong>Select your official home area</strong><p>Choose Region, Province when applicable, City / Municipality and Barangay from the official Philippine geography list.</p></div></section>';
  const message=accountAvailabilityMessage(geo);
  return '<section class="accountGeographyNotice '+message.tone+'"><span aria-hidden="true">📍</span><div><strong>'+escapeHtml(message.title)+'</strong><p>'+escapeHtml(message.body)+'</p></div></section>';
}
function accountAdultEligibilityBanner(test=false){
  const state=snapshot?.adult_eligibility||{};
  if(state.eligible){
    const label=state.company_test_exempt?'Controlled QA exemption':state.admin_reviewed?'Adult eligibility reviewed':'18+ declaration recorded';
    return '<section class="accountGeographyNotice ok"><span aria-hidden="true">🛡️</span><div><strong>'+escapeHtml(label)+'</strong><p>'+(state.company_test_exempt?'This company-managed identity is exempt only for controlled testing.':'The adult-only Philippines pilot gate is complete. No date of birth was collected for this declaration.')+'</p></div></section>';
  }
  if(test)return'';
  return '<section class="accountGeographyNotice warn"><span aria-hidden="true">🛡️</span><div><strong>Adult eligibility confirmation required</strong><p>Confirm that you are 18 or older before activating, entering or onboarding a profile.</p></div></section>';
}
function accountAdultEligibilityCard(test=false){
  const state=snapshot?.adult_eligibility||{};
  if(test||state.company_test_exempt)return'';
  if(state.eligible)return '<section class="accountSettingsCard"><h2>Philippines pilot eligibility</h2><p><strong>18+ declaration recorded.</strong> No date of birth was collected. Governed work profiles still require their normal Admin review.</p></section>';
  return '<section class="accountSettingsCard"><h2>Philippines pilot eligibility</h2><p>This controlled pilot is adult-only because it includes commerce, payments, Delivery and Local Services. Business &amp; Life does not collect your date of birth for this declaration.</p><form id="adultEligibilityForm" class="profileForm"><label><span><input id="adultEligibilityConfirm" type="checkbox" required> I confirm that I am 18 or older.</span></label><div class="formActions"><button class="primary" type="submit">Record 18+ declaration</button></div><div id="adultEligibilityResult" class="avatarHint">This declaration is versioned and audited. It does not replace additional review for governed profiles.</div></form></section>';
}
function accountGeographyEditor(test=false){
  const geo=snapshot?.geography||{};
  if(test||geo.assigned)return'';
  return '<section class="accountSettingsCard accountGeographyCard"><h2>We could not verify your area</h2><p>Search for your home address above. If it still cannot be verified, choose the correct local area here.</p>'+
    '<form id="accountGeographyForm" class="profileForm"><label>Choose local area<input id="accountBarangaySearch" autocomplete="off" placeholder="Search your barangay or city"></label><input id="accountHomePsgcCode" type="hidden"><div id="accountBarangayResults" class="accountGeoResults"></div><div id="accountBarangayStatus" class="accountGeoHint">Choose the correct local area, then save.</div><div class="formActions"><button class="primary" type="submit">Save area</button></div></form></section>';
}
let accountGeoSearchTimer=null;
function bindAccountGeographyControls(workspace){
  const form=workspace.querySelector('#accountGeographyForm'),input=workspace.querySelector('#accountBarangaySearch'),hidden=workspace.querySelector('#accountHomePsgcCode'),results=workspace.querySelector('#accountBarangayResults'),status=workspace.querySelector('#accountBarangayStatus');
  if(!form||!input||!hidden||!results||!status)return;
  const renderItems=items=>{
    results.innerHTML=items.length?items.map(x=>'<button type="button" class="accountGeoResult" data-account-geo="'+escapeHtml(x.psgc_code)+'"><strong>'+escapeHtml(x.name)+'</strong><small>'+escapeHtml(x.path_text||'')+'</small></button>').join(''):'<div class="accountGeoHint warn">No matching area found.</div>';
    results.querySelectorAll('[data-account-geo]').forEach(button=>button.onclick=async()=>{
      hidden.value=button.dataset.accountGeo;
      input.value=button.querySelector('strong')?.textContent||'';
      results.innerHTML='';
      try{
        const availability=await profileApi('/api/auth/geography/status?psgc_code='+encodeURIComponent(hidden.value));
        const message=availability.operational_onboarding_available?'Business & Life is available in this area.':'Business & Life is not available in this area yet. We will notify you when onboarding opens.';
        status.textContent=message;
        status.className='accountGeoHint '+(availability.operational_onboarding_available?'ok':'warn');
      }catch(error){status.textContent=error.message}
    });
  };
  const load=async(query='')=>{
    results.innerHTML='<div class="accountGeoHint">Searching areas…</div>';
    try{
      const data=await profileApi('/api/auth/geography/search?q='+encodeURIComponent(query)+'&limit=15');
      renderItems(data.items||[]);
    }catch(error){results.innerHTML='<div class="accountGeoHint warn">'+escapeHtml(error.message)+'</div>'}
  };
  input.oninput=()=>{
    hidden.value='';clearTimeout(accountGeoSearchTimer);
    const q=input.value.trim();
    if(q.length===0){results.innerHTML='';return}
    if(q.length<2){results.innerHTML='';return}
    accountGeoSearchTimer=setTimeout(()=>load(q),250);
  };
  form.onsubmit=async e=>{
    e.preventDefault();
    if(!hidden.value)return showToast('Choose your local area from the results.');
    const button=form.querySelector('button[type="submit"]');button.disabled=true;
    try{
      snapshot=await profileApi('/api/me/geography',{method:'PUT',body:JSON.stringify({psgc_code:hidden.value,qa_remote_test:Boolean(snapshot?.qa_remote_test?.enabled)})});
      profileFetchedAt=Date.now();renderTopAccount();renderAccountSettings('personal');showToast('Area saved.');
    }catch(error){showToast(error.message);button.disabled=false}
  };
}

function accountSettingsHeader(title,subtitle){return `<div class="accountSettingsHeader"><button id="accountSettingsBack" type="button" aria-label="Back">‹</button><div><span>ACCOUNT SETTINGS</span><h1>${escapeHtml(title)}</h1><p>${escapeHtml(subtitle)}</p></div></div>`}
function renderAccountSettings(view=accountSettingsView){
  if(!snapshot?.account)return;
  const account=snapshot.account,test=isCompanyTestAccount(account),workspace=document.getElementById('accountSettingsWorkspace');if(!workspace)return;
  workspace.classList.remove('hidden');
  accountSettingsView=view;
  appBackController.record({kind:'account-settings',view});
  if(view==='home'){
    workspace.innerHTML=accountSettingsHeader(test?'Company test account':'Your account',test?'A controlled test identity managed by Business & Life, separate from any real person.':'Settings shared by your personal account, separate from every work profile.')+accountAdultEligibilityBanner(test)+accountGeographyBanner(test)+`${test?`<section class="companyTestNotice"><span aria-hidden="true">🧪</span><div><strong>Company-managed ${escapeHtml(testAccountRoleLabel(account))} test account</strong><p>No personal phone or home address is required. Company contact details are used only when configured; otherwise a test scenario supplies the necessary operational address.</p></div></section>`:''}<div class="accountSettingsGrid">
      <button type="button" data-account-settings-view="personal"><span>${test?'🧪':'👤'}</span><strong>${test?'Test account details':'Personal details'}</strong><small>${test?'Photo, test name and protected company email alias':'Photo, name, email, phone and official home area'}</small><b>›</b></button>
      <button type="button" data-account-settings-view="security"><span>🔐</span><strong>Security & access</strong><small>Password, email verification and signed-in devices</small><b>›</b></button>
      ${test?'':`<button type="button" class="accountDeleteTile" data-account-settings-view="security" data-account-delete-shortcut="1"><span>🗑️</span><strong>Delete account</strong><small>Delete this account and sign out all devices</small><b>›</b></button>`}
      <button type="button" data-account-settings-view="profiles"><span>🧩</span><strong>Manage profiles</strong><small>Start onboarding or deactivate profiles you own</small><b>›</b></button>
      <button type="button" id="accountMoneyBanking"><span>🏦</span><strong>Money & Banking</strong><small>Shared payment methods, payout destination and financial identity</small><b>›</b></button>
    </div>
    <section class="accountSettingsCard accountSharedUtilities"><h2>Communication, privacy & help</h2><p>These settings belong to your account and stay shared when you switch profiles.</p><div class="accountUtilityList">
      <button type="button" id="accountNotifications"><span>🔔</span><span><strong>Notifications & language</strong><small>Notification language, sounds, vibration, push and alert categories</small></span><b>›</b></button>
      <button type="button" id="accountLegalPrivacy"><span>⚖️</span><span><strong>Legal & privacy</strong><small>Terms, privacy notices, consent and acceptance history</small></span><b>›</b></button>
      <button type="button" id="accountHelpSupport"><span>💬</span><span><strong>Help & Support</strong><small>Guides, contact Support, tickets and privacy-rights requests</small></span><b>›</b></button>
    </div><p class="accountLocaleBoundary">Language here controls supported account communications and document routing. It does not yet translate every application screen.</p></section>
    <div class="accountSettingsBoundary"><strong>Profile settings stay inside each profile</strong><p>Open Customer, Merchant, Supplier, Delivery or Local Services and use its dedicated Profile Settings card.</p></div>`;
  }else if(view==='personal'){
    workspace.innerHTML=accountSettingsHeader(test?'Test account details':'Personal details',test?'Company-managed test identity. It must not contain invented personal contact data.':'Identity and contact information shared by your account.')+`${test?`<section class="companyTestNotice"><span aria-hidden="true">🧪</span><div><strong>Not a personal account</strong><p>Managed by ${escapeHtml(account.managed_by||'Business & Life')} for ${escapeHtml(testAccountRoleLabel(account))} testing. Personal phone and home address are not applicable. ${account.contact_requirements?.company_address_configured?'The configured company address is available to supported test flows.':'No company address is configured yet; flows that genuinely need a location must request one for that test scenario.'}</p></div></section>`:''}<section class="accountSettingsCard"><form id="accountIdentityForm" class="profileForm">
      <div class="avatarEdit"><input id="avatarFile" type="file" accept="image/png,image/jpeg,image/webp"><button id="removeAvatar" class="miniBtn" type="button">Remove photo</button></div>
      <div class="avatarHint">Photo is compressed on your phone before it is saved.</div>
      <label>${test?'Test account name':'Name'}<input id="shellDisplayName" value="${escapeHtml(account.display_name || '')}" required></label>
      <label>Email${test?' · protected company alias':''}<input id="shellEmail" type="email" value="${escapeHtml(account.email || '')}" ${test?'readonly aria-readonly="true"':''}></label>
      ${test?'<div class="companyContactPolicy"><div><span>Personal phone</span><strong>Not required</strong></div><div><span>Personal address</span><strong>Not required</strong></div><div><span>Contact source</span><strong>Company / test scenario</strong></div></div>':`<label>Phone<input id="shellPhone" inputmode="tel" value="${escapeHtml(account.phone || '')}"></label>${phGeographyCascadeMarkup('shell',{legend:'Official home area'})}<div class="accountGeoHint">Select your official Philippine area. Territory eligibility is based only on the selected PSGC barangay, never on typed address text.</div>`}
      <div class="formActions"><button class="primary" type="submit">Save account</button></div>
    </form></section>${accountAdultEligibilityCard(test)}`;
  }else if(view==='profiles'){
    const detailsReady=accountDetailsReady(account),superAdmin=isSuperAdminAccount(),adultReady=Boolean(snapshot?.adult_eligibility?.eligible),areaReady=test||Boolean(snapshot?.geography?.operational_onboarding_available);
    const activationGate=!adultReady?`<section class="profileActivationGate" role="status"><span aria-hidden="true">🛡️</span><div><strong>Confirm adult eligibility first</strong><p>The Philippines pilot is adult-only. Confirm that you are 18 or older before activating, entering or onboarding a profile.</p></div><button id="completeAdultEligibility" type="button">Open eligibility declaration</button></section>`:superAdmin?`<section class="profileActivationGate" role="status"><span aria-hidden="true">🛡️</span><div><strong>Super Admin direct profile access</strong><p>Email verification, invitation, onboarding and document checks are skipped only for this Super Admin account so you can test every profile. Newly activated profiles stay private until you intentionally configure live/public operation.</p></div></section>`:!account.email_verified_at?`<section class="profileActivationGate" role="status"><span aria-hidden="true">✉️</span><div><strong>Verify your email before activating a profile</strong><p>This protects your ${test?'Test Account ID':'Personal ID'}. After verification, you can start or continue the assigned profile onboarding here.</p></div><button id="verifyProfilesEmail" type="button">Open Security &amp; access</button></section>`:!detailsReady?`<section class="profileActivationGate" role="status"><span aria-hidden="true">👤</span><div><strong>Complete your personal details first</strong><p>Add your name, email and official home area before activating a profile.</p></div><button id="completeProfilesIdentity" type="button">Open Personal details</button></section>`:!areaReady?`<section class="profileActivationGate" role="status"><span aria-hidden="true">📍</span><div><strong>Business & Life is not available in your area yet</strong><p>We will notify you when onboarding opens.</p></div><button id="completeProfilesIdentity" type="button">View area details</button></section>`:'';
    workspace.innerHTML=accountSettingsHeader(test?'Assigned test role':'Manage profiles',test?`This account is reserved for ${testAccountRoleLabel(account)} testing and does not require personal contact details.`:'Profiles derive from your Personal ID and keep their IDs after deactivation.')+activationGate+`<section class="accountSettingsCard"><div class="profileRoleList">${profileManagementMarkup()}</div></section>`;
  }else{
    workspace.innerHTML=accountSettingsHeader('Security & access','Protect the personal account used by all your profiles.')+`<div id="accountSecurityMount" class="accountSecurityStack">
      <div id="accountProtectionMount"></div>
      <div id="accountPasswordMount"></div>
      <div id="accountSensitiveActionMount"></div>
      <div id="accountSessionsMount"></div>
    </div>`;
  }
  workspace.querySelector('#accountSettingsBack').onclick=()=>view==='home'?closeAccountSettings():renderAccountSettings('home');
  workspace.querySelectorAll('[data-account-settings-view]').forEach(button=>button.onclick=()=>{
    if(button.dataset.accountDeleteShortcut==='1')sessionStorage.setItem('abl_open_account_delete','1');
    return button.dataset.accountSettingsView==='profiles'?openAccountSettings('profiles'):renderAccountSettings(button.dataset.accountSettingsView);
  });
  workspace.querySelector('#accountMoneyBanking')?.addEventListener('click',openAccountMoneySettings);
  workspace.querySelector('#accountNotifications')?.addEventListener('click',()=>{
    const api=window.BusinessLifeNotifications;
    if(api?.openSettings)return api.openSettings();
    showToast('Notification settings are still loading. Try again in a moment.');
  });
  workspace.querySelector('#accountLegalPrivacy')?.addEventListener('click',()=>{
    const api=window.BusinessLifeFeatureLoader;
    if(api?.openLegalCenter)return api.openLegalCenter();
    showToast('Legal & Privacy is still loading. Try again in a moment.');
  });
  workspace.querySelector('#accountHelpSupport')?.addEventListener('click',()=>{
    const api=window.BusinessLifeFeatureLoader;
    if(api?.openSupport)return api.openSupport();
    showToast('Support is still loading. Try again in a moment.');
  });
  workspace.querySelector('#accountIdentityForm')?.addEventListener('submit',saveIdentity);
  if(view==='personal'&&!test){
    bindPhGeographyCascade({
      prefix:'shell',
      fetchJson:profileApi,
      selectedCode:snapshot?.geography?.psgc_code||''
    }).catch(error=>showToast(error.message));
  }
  workspace.querySelector('#adultEligibilityForm')?.addEventListener('submit',async event=>{
    event.preventDefault();
    const form=event.currentTarget,button=form.querySelector('button[type="submit"]'),out=form.querySelector('#adultEligibilityResult');
    if(!form.querySelector('#adultEligibilityConfirm')?.checked)return showToast('Confirm that you are 18 or older first.');
    button.disabled=true;if(out)out.textContent='Recording declaration…';
    try{
      const result=await profileApi('/api/me/adult-eligibility/attest',{method:'POST',body:JSON.stringify({adult_eligibility_attested:true,adult_eligibility_policy_version:ADULT_ELIGIBILITY_POLICY_VERSION})});
      snapshot=result.profile;profileFetchedAt=Date.now();renderTopAccount();renderAccountSettings('personal');publishProfileState();showToast('Adult eligibility declaration recorded.');
    }catch(error){if(out)out.textContent=error.message;button.disabled=false}
  });
  workspace.querySelector('#avatarFile')?.addEventListener('change',uploadAvatar);
  workspace.querySelector('#removeAvatar')?.addEventListener('click',removeAvatar);
  workspace.querySelectorAll('[data-profile-toggle]').forEach(btn=>btn.onclick=()=>toggleProfile(btn.dataset.profileToggle,btn.dataset.enabled!=='1'));
  workspace.querySelectorAll('[data-profile-reactivate]').forEach(btn=>btn.onclick=()=>reactivateProfile(btn.dataset.profileReactivate));
  workspace.querySelectorAll('[data-role-action]').forEach(btn=>btn.onclick=()=>toggleProfile(btn.dataset.roleAction,true));
  workspace.querySelectorAll('[data-verify-email]').forEach(btn=>btn.onclick=()=>openAccountSettings('security'));
  workspace.querySelectorAll('[data-adult-eligibility]').forEach(btn=>btn.onclick=()=>openAccountSettings('personal'));
  workspace.querySelectorAll('[data-complete-personal]').forEach(btn=>btn.onclick=()=>openAccountSettings('personal'));
  workspace.querySelector('#verifyProfilesEmail')?.addEventListener('click',()=>openAccountSettings('security'));
  workspace.querySelector('#completeProfilesIdentity')?.addEventListener('click',()=>openAccountSettings('personal'));
  workspace.querySelector('#completeAdultEligibility')?.addEventListener('click',()=>openAccountSettings('personal'));
  bindCopyIds(workspace);
  document.dispatchEvent(new CustomEvent('abl:account-settings-rendered',{detail:{view,activeRole,accountId:Number(account.id)||null}}));
}

async function openAccountSettings(view='home'){
  beginLocalNavigation();
  closeDrawer();
  activeSurface='account';
  hideMerchantWorkspace();
  hideFeatureWorkspaces();
  document.getElementById('roleHub')?.classList.add('hidden');
  document.getElementById('profileSettingsWorkspace')?.classList.add('hidden');
  const workspace=document.getElementById('accountSettingsWorkspace');
  workspace?.classList.remove('hidden');
  if(view==='profiles'){
    perfMark('governance_intent_start');
    const tasks=[];
    if(!adminContextFetchedAt||Date.now()-adminContextFetchedAt>=ADMIN_CONTEXT_CACHE_MS)tasks.push(refreshAdminContext(true).catch(()=>null));
    const governanceLoader=window.BusinessLifeFeatureLoader?.ensureGovernance;
    if(governanceLoader)tasks.push(governanceLoader().catch(error=>{console.warn('Governance profile-management load:',error.message);return null}));
    if(tasks.length)await Promise.all(tasks);
    perfMark('governance_intent_ready');
  }
  renderAccountSettings(view);
  renderTopAccount();
  publishProfileState();
  window.scrollTo({top:0,behavior:'auto'});
}

function closeAccountSettings(){
  beginLocalNavigation();
  document.getElementById('accountSettingsWorkspace')?.classList.add('hidden');
  renderAccountHome();
  publishProfileState();
  window.scrollTo({top:0,behavior:'auto'});
}

function openAccountHome(){
  beginLocalNavigation();
  closeDrawer();
  renderAccountHome();
  publishProfileState();
  window.scrollTo({top:0,behavior:'auto'});
  if(!profileFetchedAt||Date.now()-profileFetchedAt>=PROFILE_CACHE_MS)refreshProfile().catch(error=>console.warn('Account refresh:',error.message));
}

async function reactivateProfile(role){try{
  if(isSuperAdminAccount())snapshot=await profileApi(`/api/governance/super-admin/self-test/profiles/${role}/activate`,{method:'POST',body:'{}'});
  else if(role==='customer')snapshot=await profileApi('/api/profiles/customer/activate',{method:'POST',body:'{}'});
  else snapshot=await profileApi(`/api/profiles/${role}`,{method:'PUT',body:JSON.stringify({enabled:true,visibility:'private'})});
  snapshot=await profileApi('/api/me/active-role',{method:'PATCH',body:JSON.stringify({role})});
  activeRole=role;profileFetchedAt=Date.now();activeSurface='profile';applyActiveRole();publishProfileState();showToast('Profile reactivated.');
}catch(err){showToast(err.message)}}

async function toggleProfile(role,enabled){try{
  if(enabled&&isSuperAdminAccount())snapshot=await profileApi(`/api/governance/super-admin/self-test/profiles/${role}/activate`,{method:'POST',body:'{}'});
  else if(enabled&&role==='customer')snapshot=await profileApi('/api/profiles/customer/activate',{method:'POST',body:'{}'});
  else if(enabled){document.dispatchEvent(new CustomEvent('abl:start-profile-onboarding',{detail:{role}}));return}
  else snapshot=await profileApi(`/api/profiles/${role}`,{method:'PUT',body:JSON.stringify({enabled:false,visibility:'private'})});
  if(enabled){snapshot=await profileApi('/api/me/active-role',{method:'PATCH',body:JSON.stringify({role})});activeRole=role}
  else activeRole=snapshot.account.active_role||null;
  profileFetchedAt=Date.now();if(enabled){activeSurface='profile';applyActiveRole()}else renderAccountHome();publishProfileState();renderAccountSettings();showToast(enabled?'Profile activated.':'Profile disabled.');
}catch(err){showToast(err.message)}}

async function openDrawer() {
  if (!token()) return showToast('Sign in first to open your account.');
  const profileStale=!snapshot?.account||!profileFetchedAt||Date.now()-profileFetchedAt>=PROFILE_CACHE_MS;
  const adminStale=!adminContextFetchedAt||Date.now()-adminContextFetchedAt>=ADMIN_CONTEXT_CACHE_MS;
  const panel=document.getElementById('profileDrawerPanel');
  const hasCompleteSnapshot=Boolean(snapshot?.account&&adminContextFetchedAt);
  if(hasCompleteSnapshot)renderDrawer();
  else if(panel)panel.innerHTML='<div class="drawerHandle"></div><div class="drawerContextLoading" role="status"><span class="accountAvatar accountAvatarLoading" aria-hidden="true"></span><strong>Loading account and Admin access…</strong><small>Preparing the complete profile list.</small></div>';
  document.getElementById('profileDrawerBackdrop')?.classList.remove('hidden');
  document.body.style.overflow = 'hidden';
  try {
    const tasks=[];
    if(profileStale)tasks.push(refreshProfile());
    if(adminStale)tasks.push(refreshAdminContext());
    if(tasks.length)await Promise.all(tasks);
    renderDrawer();
  } catch (error) {
    showToast(error.message);
  }
}
function closeDrawer() {
  document.getElementById('profileDrawerBackdrop')?.classList.add('hidden');
  document.body.style.overflow = '';
}

function accountAddressMessage(workspace,message,state=''){
  const node=workspace?.querySelector('#accountAddressStatus');if(!node)return;
  node.textContent=message||'';node.className='accountAddressStatus'+(state?' '+state:'');
}
function setAddressArea(workspace,geography){
  const hidden=workspace?.querySelector('#shellAddressPsgcCode'),area=workspace?.querySelector('#accountAddressArea'),results=workspace?.querySelector('#accountAddressResults');
  if(!hidden||!area)return;
  const matched=geography?.matched&&geography?.candidate;
  if(matched){
    const item=geography.candidate,status=String(item.operating_status||'not_opened');
    hidden.value=item.psgc_code||'';
    let title='Business & Life is not available in your area yet',body='We will notify you when onboarding opens.',tone='warn';
    if(['active','onboarding'].includes(status)){title='Business & Life is available in your area';body='You can continue with profile onboarding and available services.';tone='ok'}
    else if(status==='paused'){title='Onboarding is temporarily unavailable in your area';body='We will notify you when onboarding reopens.'}
    else if(['suspended','closed'].includes(status)){title='Business & Life is not currently available in your area';body='We will notify you if availability changes.';tone='warn'}
    area.innerHTML='<strong>'+escapeHtml(title)+'</strong><small>'+escapeHtml(body)+'</small>';
    area.className='accountAddressArea '+tone;
    return;
  }
  hidden.value='';
  const candidates=Array.isArray(geography?.candidates)?geography.candidates:[];
  if(candidates.length){
    area.innerHTML='<strong>Please confirm your area</strong><small>Choose the location that matches your address.</small>';
    area.className='accountAddressArea warn';
    if(results){
      results.innerHTML=candidates.map((item,index)=>'<button type="button" class="accountAddressResult accountAreaResult" data-area-result="'+index+'"><strong>'+escapeHtml(item.name||'Area')+'</strong><small>'+escapeHtml(item.path_text||'')+'</small></button>').join('');
      results.querySelectorAll('[data-area-result]').forEach(button=>button.onclick=()=>{
        const item=candidates[Number(button.dataset.areaResult)];
        if(!item?.psgc_code)return;
        hidden.value=item.psgc_code;
        const status=String(item.operating_status||'not_opened');
        const available=['active','onboarding'].includes(status);
        area.innerHTML='<strong>'+(available?'Business & Life is available in your area':'Business & Life is not available in your area yet')+'</strong><small>'+(available?'You can continue with profile onboarding and available services.':'We will notify you when onboarding opens.')+'</small>';
        area.className='accountAddressArea '+(available?'ok':'warn');
        results.innerHTML='';
      });
    }
    return;
  }
  area.innerHTML='<strong>We could not verify your area</strong><small>Search for your address again or use the area option below.</small>';
  area.className='accountAddressArea warn';
}
function renderAccountAddressResults(workspace,results=[]){
  const box=workspace?.querySelector('#accountAddressResults');if(!box)return;
  if(!results.length){box.innerHTML='';return}
  box.innerHTML=results.map((item,index)=>'<button type="button" class="accountAddressResult" data-address-result="'+index+'"><strong>'+escapeHtml(item.label||'')+'</strong><small>Use this private address</small></button>').join('');
  box.querySelectorAll('[data-address-result]').forEach(button=>button.onclick=()=>{
    const item=results[Number(button.dataset.addressResult)];
    const address=workspace.querySelector('#shellAddress');if(!item?.label||!address)return;
    address.value=item.label;
    box.innerHTML='';
    setAddressArea(workspace,item.geography);
    accountAddressMessage(workspace,item.geography?.matched?'Address selected. Press Save account.':'Address selected. Please confirm your area before saving.','ok');
    address.focus({preventScroll:true});
  });
}
async function searchPrimaryAddress(workspace){
  const address=workspace?.querySelector('#shellAddress'),button=workspace?.querySelector('#accountAddressSearch');
  const query=String(address?.value||'').trim();
  if(query.length<3){accountAddressMessage(workspace,'Type at least 3 characters, then tap Search address.','warn');return}
  button.disabled=true;accountAddressMessage(workspace,'Searching for matching addresses…');
  renderAccountAddressResults(workspace,[]);
  try{
    const data=await profileApi('/api/me/address/search?q='+encodeURIComponent(query));
    const results=Array.isArray(data?.results)?data.results:[];
    if(!results.length){accountAddressMessage(workspace,'No matching address was found. Add more street, city or province detail and try again.','warn');return}
    renderAccountAddressResults(workspace,results);
    accountAddressMessage(workspace,'Choose the address that matches you.','ok');
  }catch(error){accountAddressMessage(workspace,error.message||'Address search is unavailable. You can still type the address manually.','warn')}
  finally{button.disabled=false}
}
function usePrimaryAddressGps(workspace){
  const button=workspace?.querySelector('#accountAddressGps');
  if(!window.isSecureContext||!navigator.geolocation){accountAddressMessage(workspace,'GPS is not available in this browser. Search or type the address instead.','warn');return}
  button.disabled=true;accountAddressMessage(workspace,'Waiting for your location permission…');
  navigator.geolocation.getCurrentPosition(async position=>{
    try{
      accountAddressMessage(workspace,'Finding your address…');
      const data=await profileApi('/api/me/address/reverse',{method:'POST',body:JSON.stringify({latitude:position.coords.latitude,longitude:position.coords.longitude})});
      const address=workspace.querySelector('#shellAddress');
      if(address&&data?.address){
        address.value=data.address;
        renderAccountAddressResults(workspace,[]);
        setAddressArea(workspace,data.geography);
        accountAddressMessage(workspace,data.geography?.matched?'Address found. Press Save account.':'Address found. Please confirm your area before saving.','ok');
        address.focus({preventScroll:true});
      }else accountAddressMessage(workspace,'No street address was found. Search or type it manually.','warn');
    }catch(error){accountAddressMessage(workspace,error.message||'Could not turn your location into an address. Search or type it manually.','warn')}
    finally{button.disabled=false}
  },error=>{
    button.disabled=false;
    const message=error?.code===1?'Location permission was not granted. You can search or type the address instead.':'Current location could not be read. Search or type the address instead.';
    accountAddressMessage(workspace,message,'warn');
  },{enableHighAccuracy:false,timeout:12000,maximumAge:60000});
}
function bindPrimaryAddressPicker(workspace){
  const address=workspace?.querySelector('#shellAddress');if(!address)return;
  const original=String(address.value||'').trim();
  workspace.querySelector('#accountAddressSearch')?.addEventListener('click',()=>searchPrimaryAddress(workspace));
  workspace.querySelector('#accountAddressGps')?.addEventListener('click',()=>usePrimaryAddressGps(workspace));
  address.addEventListener('input',()=>{
    if(String(address.value||'').trim()===original)return;
    const hidden=workspace.querySelector('#shellAddressPsgcCode');if(hidden)hidden.value='';
    const area=workspace.querySelector('#accountAddressArea');
    if(area){area.innerHTML='';area.className='accountAddressArea hidden'}
  });
}
async function saveIdentity(event) {
  event.preventDefault();
  try {
    snapshot = await profileApi('/api/me', { method: 'PATCH', body: JSON.stringify({
      display_name: document.getElementById('shellDisplayName').value,
      email: document.getElementById('shellEmail').value,
      phone: document.getElementById('shellPhone')?.value || '',
      home_psgc_code: document.getElementById('shellHomePsgcCode')?.value || snapshot?.geography?.psgc_code || ''
    }) });
    profileFetchedAt=Date.now(); renderTopAccount(); renderAccountSettings(); showToast('Account saved.');
  } catch (err) { showToast(err.message); }
}

function imageToAvatarDataUrl(file) {
  return new Promise((resolve, reject) => {
    if (!file || !['image/png','image/jpeg','image/webp'].includes(file.type)) return reject(new Error('Choose a PNG, JPEG or WebP image.'));
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read image.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Could not load image.'));
      img.onload = () => {
        const size = 256; const canvas = document.createElement('canvas'); canvas.width = size; canvas.height = size;
        const ctx = canvas.getContext('2d');
        const scale = Math.max(size / img.width, size / img.height);
        const w = img.width * scale, h = img.height * scale;
        ctx.drawImage(img, (size - w) / 2, (size - h) / 2, w, h);
        resolve(canvas.toDataURL('image/webp', .82));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}
async function uploadAvatar(event) {
  try {
    const avatar_data_url = await imageToAvatarDataUrl(event.target.files?.[0]);
    snapshot = await profileApi('/api/me', { method: 'PATCH', body: JSON.stringify({
      display_name: snapshot.account.display_name || 'Business owner', phone: snapshot.account.phone || '', email: snapshot.account.email || '', address: snapshot.account.address || '', avatar_data_url
    }) });
    profileFetchedAt=Date.now(); renderTopAccount(); renderAccountSettings(); showToast('Profile photo updated.');
  } catch (err) { showToast(err.message); }
}
async function removeAvatar() {
  try {
    snapshot = await profileApi('/api/me', { method: 'PATCH', body: JSON.stringify({
      display_name: snapshot.account.display_name || 'Business owner', phone: snapshot.account.phone || '', email: snapshot.account.email || '', address: snapshot.account.address || '', avatar_data_url: ''
    }) });
    profileFetchedAt=Date.now(); renderTopAccount(); renderAccountSettings(); showToast('Profile photo removed.');
  } catch (err) { showToast(err.message); }
}

async function enableOrSwitch(role) {
  const transition=beginProfileTransition(role);
  let nextSnapshot=snapshot;
  try {
    if (!isEnabled(role)) nextSnapshot = await profileApi(`/api/profiles/${role}`, { method: 'PUT', body: JSON.stringify({ enabled: true, visibility: role === 'merchant' ? 'public' : 'private' }), signal:transition.controller.signal });
    const switched = await profileApi('/api/me/active-role', { method: 'PATCH', headers:{'X-BL-Profile-Switch':'compact'}, body: JSON.stringify({ role }), signal:transition.controller.signal });
    if(!profileTransitionIsCurrent(transition))return;
    const confirmedAt=performance.now();
    perfMark('profile_transition_confirmed');
    snapshot = mergeActiveRoleResponse(nextSnapshot,switched,role);
    activeRole = snapshot.account.active_role || role;
    activeSurface = 'profile';
    profileFetchedAt=Date.now();
    clearProfileTransition(transition);
    applyActiveRole();
    publishProfileState();
    perfMark('profile_transition_rendered');
    if(PERF_TRACE_ENABLED)PERF_TRACE.notes.push({event:'profile_transition',role,server_ms:Number((confirmedAt-transition.startedAt).toFixed(2)),ready_ms:Number((performance.now()-transition.startedAt).toFixed(2))});
    closeDrawer();
  } catch (err) {
    if(transition.id!==profileTransitionSequence)return;
    clearProfileTransition(transition);
    activeRole=snapshot?.account?.active_role||null;
    activeSurface='account';
    renderAccountHome();
    publishProfileState();
    showToast(err.message);
  }
}

function hideMerchantWorkspace() {
  document.querySelectorAll('#shell > .view').forEach(v => v.classList.add('hidden'));
  document.querySelector('.bottomNav')?.classList.add('hidden');
}
function showMerchantWorkspace() {
  if(activeRole!=='merchant')return hideMerchantWorkspace();
  document.getElementById('roleHub')?.classList.add('hidden');
  document.querySelector('.bottomNav')?.classList.remove('hidden');
  const dashboard = document.querySelector('.bottomNav [data-view="Dashboard"]');
  if (dashboard) dashboard.click();
  else document.getElementById('viewDashboard')?.classList.remove('hidden');
}

const FEATURE_WORKSPACE_IDS=['ordersWorkspace','merchantAgentsWorkspace','marketWorkspace','servicesWorkspace','supWorkspace','deliveryWorkspace','profileMoneyWorkspace','profileSettingsWorkspace'];
const FEATURE_LAUNCHERS={merchantAgentsWorkspace:'merchantAgentsButton',ordersWorkspace:'ordersQuickButton',marketWorkspace:'marketQuickButton',supWorkspace:'supQuickButton',deliveryWorkspace:'deliveryQuickButton'};
function syncFeatureLauncherState(activeWorkspaceId=null){
  const catalog=document.getElementById('catalogQuickButton');
  if(catalog){catalog.classList.remove('active');catalog.removeAttribute('aria-current')}
  const home=document.getElementById('merchantHomeButton');
  if(home){
    const localView=document.querySelector('#shell > .view:not(.hidden)');
    const active=!activeWorkspaceId&&(!localView||localView.id==='viewDashboard');
    home.classList.toggle('active',active);
    if(active)home.setAttribute('aria-current','page');else home.removeAttribute('aria-current');
  }
  for(const [workspaceId,buttonId] of Object.entries(FEATURE_LAUNCHERS)){
    const button=document.getElementById(buttonId);if(!button)continue;
    const active=workspaceId===activeWorkspaceId;
    button.classList.toggle('active',active);
    if(active)button.setAttribute('aria-current','page');else button.removeAttribute('aria-current');
  }
  const mobileActive=activeWorkspaceId?FEATURE_LAUNCHERS[activeWorkspaceId]:'merchantHome';
  document.querySelectorAll('#merchantMobileTools [data-merchant-mobile-action]').forEach(button=>{
    const active=button.dataset.merchantMobileAction===mobileActive;
    button.classList.toggle('active',active);
    if(active)button.setAttribute('aria-current','page');else button.removeAttribute('aria-current');
  });
}
function syncMerchantMarketplaceSurface(surface='storefront'){
  const catalog=document.getElementById('catalogQuickButton'),storefront=document.getElementById('marketQuickButton');
  const catalogActive=surface==='catalog';
  for(const [button,active] of [[catalog,catalogActive],[storefront,!catalogActive]]){
    if(!button)continue;
    button.classList.toggle('active',active);
    if(active)button.setAttribute('aria-current','page');else button.removeAttribute('aria-current');
  }
  document.querySelectorAll('#merchantMobileTools [data-merchant-mobile-action]').forEach(button=>{
    if(!['catalogQuickButton','marketQuickButton'].includes(button.dataset.merchantMobileAction))return;
    const active=button.dataset.merchantMobileAction===(catalogActive?'catalogQuickButton':'marketQuickButton');
    button.classList.toggle('active',active);
    if(active)button.setAttribute('aria-current','page');else button.removeAttribute('aria-current');
  });
}
document.addEventListener('abl:marketplace-merchant-surface',event=>syncMerchantMarketplaceSurface(event.detail?.surface||'storefront'));
document.addEventListener('abl:merchant-local-view',event=>{
  if(activeSurface!=='profile'||activeRole!=='merchant')return;
  const localName=event.detail?.name;
  const navTarget={Dashboard:'home',Stock:'stock',Money:'money',Menu:'recipes'}[localName]||'';
  for(const button of document.querySelectorAll('#merchantWorkspaceNav [data-merchant-nav],#merchantMobileTools [data-merchant-mobile-action]')){
    const active=button.dataset.merchantNav===navTarget
      ||(navTarget==='home'&&button.dataset.merchantMobileAction==='merchantHome');
    button.classList.toggle('active',active);
    if(active)button.setAttribute('aria-current','page');
    else button.removeAttribute('aria-current');
  }
});

function hideFeatureWorkspaces(keepWorkspaceId=null) {
  for (const id of FEATURE_WORKSPACE_IDS) {
    if(id!==keepWorkspaceId)document.getElementById(id)?.classList.add('hidden');
  }
  for (const id of ['basketBar','orderModalBackdrop','checkoutBackdrop','serviceModalBackdrop','supModalBg','deliveryModalBg','profileMoneyReversalBackdrop']) {
    document.getElementById(id)?.classList.add('hidden');
  }
  syncFeatureLauncherState(keepWorkspaceId);
  document.body.classList.remove('supplierAccountingMode');
  document.getElementById('supplierAccountingBack')?.remove();
  document.body.style.overflow='';
}
function openFeatureWorkspace(workspaceId){
  if(!FEATURE_WORKSPACE_IDS.includes(workspaceId)||activeSurface!=='profile'||!activeRole)return false;
  const workspace=document.getElementById(workspaceId);if(!workspace)return false;
  closeDrawer();
  document.getElementById('accountSettingsWorkspace')?.classList.add('hidden');
  hideMerchantWorkspace();
  document.getElementById('roleHub')?.classList.add('hidden');
  syncMerchantWorkspaceNavVisibility();
  hideFeatureWorkspaces(workspaceId);
  workspace.classList.remove('hidden');
  document.dispatchEvent(new CustomEvent('abl:feature-workspace',{detail:{workspaceId,activeRole}}));
  appBackController.record({kind:'feature-workspace',workspaceId,role:activeRole});
  window.scrollTo({top:0,behavior:'auto'});
  return true;
}
function showActiveWorkspace() {
  beginLocalNavigation();
  hideFeatureWorkspaces();
  closeDrawer();
  activeSurface = 'profile';
  applyActiveRole();
  publishProfileState();
  appBackController.record({kind:'profile-home',role:activeRole});
  window.scrollTo({top:0,behavior:'auto'});
}
window.BusinessLifeShell=Object.freeze({
  showActiveWorkspace,
  openFeatureWorkspace,
  openProfileSettings:openProfileSettingsForRole,
  openAccountMoneySettings,
  openAccountHome,
  openAccountSettings,
  signOutCurrentAccount,
  refreshProfile,
  getProfileState:()=>window.BusinessLifeProfileState||null,
  isProfileStateCurrent
});

const HUBS = {
  supplier: [
    ['💼','Finance & Accounting','PO income, actual receipts, receivables, costs, budgets and payout status','Finance & Accounting'],
    ['☀️','Today','What needs your attention now','Today'],
    ['📦','Catalog','Products, pricing and availability','Catalog'],
    ['📥','Orders','New, preparing and fulfilment orders','Orders'],
    ['💰','Money','Receivables and recorded payments','Money']
  ]
};


const CUSTOMER_HOME_CACHE_MS=30000;
let customerHomeCache={accountId:null,data:null,loadedAt:0,promise:null};

function profileHomeLoadingMarkup(id,stateClass,title,detail){
  return '<div id="'+id+'" class="'+stateClass+' profileHomeLoadingState" role="status" aria-live="polite">'+
    '<div class="profileHomeLoadingCopy"><strong>'+escapeHtml(title)+'</strong><span>'+escapeHtml(detail)+'</span></div>'+
    '<div class="profileHomeSkeleton" aria-hidden="true">'+
      '<div class="profileHomeSkeletonCard"><i class="profileHomeSkeletonTitle"></i><i class="profileHomeSkeletonLine wide"></i><i class="profileHomeSkeletonLine"></i></div>'+
      '<div class="profileHomeSkeletonCard profileHomeSkeletonCardTall"><i class="profileHomeSkeletonTitle short"></i><div class="profileHomeSkeletonMiniGrid"><i></i><i></i><i></i></div></div>'+
      '<div class="profileHomeSkeletonCard"><i class="profileHomeSkeletonTitle"></i><i class="profileHomeSkeletonLine wide"></i><i class="profileHomeSkeletonLine short"></i></div>'+
    '</div></div>';
}
function setProfileHomeRefreshBusy(hub,id,busy){
  const button=hub?.querySelector('#'+id);if(!button)return;
  if(busy){
    if(!button.dataset.idleLabel)button.dataset.idleLabel=button.textContent||'Refresh';
    button.disabled=true;button.setAttribute('aria-busy','true');button.textContent='Refreshing…';
  }else{
    button.disabled=false;button.removeAttribute('aria-busy');
    button.textContent=button.dataset.idleLabel||'Refresh';delete button.dataset.idleLabel;
  }
}
function customerNice(value){return String(value||'').replaceAll('_',' ').replace(/\b\w/g,c=>c.toUpperCase())}
function customerMoney(value){return new Intl.NumberFormat('en-PH',{style:'currency',currency:'PHP'}).format(Number(value)||0)}
function customerDate(value){if(!value)return'';try{return new Date(value).toLocaleDateString('en-PH')}catch{return''}}
function invalidateCustomerHome(){customerHomeCache={accountId:null,data:null,loadedAt:0,promise:null}}
async function loadCustomerHomeData(force=false){
  const accountId=Number(snapshot?.account?.id)||null;
  if(!accountId)throw new Error('Customer account is not ready yet.');
  if(customerHomeCache.accountId!==accountId)invalidateCustomerHome();
  if(!force&&customerHomeCache.data&&Date.now()-customerHomeCache.loadedAt<CUSTOMER_HOME_CACHE_MS)return customerHomeCache.data;
  if(customerHomeCache.promise)return customerHomeCache.promise;
  customerHomeCache.promise=(async()=>{
    const [ordersResult,deliveryResult,servicesResult,moneyResult]=await Promise.allSettled([
      profileApi('/api/orders/mine?view=home'),
      profileApi('/api/delivery/mine?view=home'),
      profileApi('/api/services/jobs/mine?view=home'),
      profileApi('/api/profile-money/customer?view=home')
    ]);
    const failures=[];
    const value=(result,label,fallback)=>{
      if(result.status==='fulfilled')return result.value;
      failures.push(label);
      return fallback;
    };
    const allServices=value(servicesResult,'Local Services',null);
    const services=Array.isArray(allServices)
      ?allServices.filter(job=>Number(job.customer_account_id)===accountId)
      :allServices;
    const data={
      orders:value(ordersResult,'Orders',null),
      deliveries:value(deliveryResult,'Delivery',null),
      services,
      money:value(moneyResult,'Money',null),
      failures
    };
    if(failures.length===4)throw new Error('Customer Home could not be loaded. Check your connection and try again.');
    customerHomeCache={accountId,data,loadedAt:Date.now(),promise:null};
    return data;
  })();
  try{return await customerHomeCache.promise}
  finally{if(customerHomeCache.promise)customerHomeCache.promise=null}
}
function customerHomeActivities(data){
  const active=[];
  for(const order of Array.isArray(data.orders)?data.orders:[]){
    if(['completed','cancelled'].includes(order.order_status))continue;
    active.push({
      type:'orders',
      icon:'🧾',
      title:(order.business_name||'Merchant')+' · '+(order.order_number||'Order'),
      status:customerNice(order.order_status),
      detail:Number(order.outstanding_amount||0)>0
        ?customerMoney(order.outstanding_amount)+' still due'
        :customerNice(order.fulfilment_method||'order'),
      at:order.updated_at||order.created_at
    });
  }
  for(const delivery of Array.isArray(data.deliveries)?data.deliveries:[]){
    if(['delivered','failed','cancelled'].includes(delivery.status))continue;
    active.push({
      type:'delivery',
      icon:'📍',
      title:delivery.business_name||delivery.order_number||'Delivery',
      status:customerNice(delivery.status),
      detail:delivery.eta_minutes!=null?'ETA ~'+Number(delivery.eta_minutes)+' min':'Live Delivery status',
      at:delivery.updated_at||delivery.created_at
    });
  }
  for(const job of Array.isArray(data.services)?data.services:[]){
    if(job.status==='cancelled'||(job.status==='completed'&&job.customer_confirmed_at))continue;
    active.push({
      type:'services',
      icon:'🛠️',
      title:job.service_label||job.category||'Local Service',
      status:customerNice(job.status),
      detail:job.provider_name?'With '+job.provider_name:'Service request',
      at:job.updated_at||job.created_at
    });
  }
  return active.sort((a,b)=>new Date(b.at||0)-new Date(a.at||0)).slice(0,6);
}
function customerRecentActivities(data){
  const recent=[];
  for(const order of Array.isArray(data.orders)?data.orders:[]){
    if(order.order_status!=='completed')continue;
    recent.push({
      type:'orders',icon:'✓',title:order.business_name||order.order_number||'Completed order',
      detail:(order.order_number||'Order')+' · '+customerMoney(order.total),
      at:order.completed_at||order.updated_at||order.created_at
    });
  }
  for(const job of Array.isArray(data.services)?data.services:[]){
    if(job.status!=='completed'||!job.customer_confirmed_at)continue;
    recent.push({
      type:'services',icon:'✓',title:job.service_label||job.category||'Completed service',
      detail:job.provider_name||'Local Services',
      at:job.customer_confirmed_at||job.completed_at||job.updated_at||job.created_at
    });
  }
  return recent.sort((a,b)=>new Date(b.at||0)-new Date(a.at||0)).slice(0,3);
}
function customerActivityCard(item){
  return '<button class="customerContinueCard" type="button" data-customer-home-open="'+escapeHtml(item.type)+'">'+
    '<span class="customerContinueIcon">'+escapeHtml(item.icon)+'</span>'+
    '<span class="customerContinueCopy"><strong>'+escapeHtml(item.title)+'</strong><small>'+escapeHtml(item.status||'')+(item.detail?' · '+escapeHtml(item.detail):'')+'</small></span>'+
    '<b>›</b></button>';
}
function openCustomerHomeDestination(kind,hub){
  if(kind==='orders'){
    if(window.BusinessLifeOrders?.openCustomerOrders)return window.BusinessLifeOrders.openCustomerOrders();
    return openCustomerHubFeature(hub,'Orders');
  }
  if(kind==='delivery'){
    if(window.BusinessLifeDelivery?.openCustomerDelivery)return window.BusinessLifeDelivery.openCustomerDelivery();
    return openCustomerHubFeature(hub,'Delivery');
  }
  if(kind==='services'){
    if(window.BusinessLifeServices?.openCustomerJobs)return window.BusinessLifeServices.openCustomerJobs();
    return showToast('Local Services is still loading. Try again in a moment.');
  }
  if(kind==='money'){
    if(window.BusinessLifeProfileMoney?.openCustomerMoney)return window.BusinessLifeProfileMoney.openCustomerMoney();
    return openCustomerHubFeature(hub,'Money');
  }
}
function renderCustomerHomeData(hub,data){
  const loading=hub.querySelector('#customerHomeLoading');
  const error=hub.querySelector('#customerHomeError');
  const dynamic=hub.querySelector('#customerHomeDynamic');
  loading?.classList.add('hidden');
  error?.classList.add('hidden');
  dynamic?.classList.remove('hidden');

  const active=customerHomeActivities(data);
  const continueList=hub.querySelector('#customerContinueList');
  const continueMeta=hub.querySelector('#customerContinueMeta');
  if(continueMeta)continueMeta.textContent=active.length?active.length+' active':'Nothing waiting';
  if(continueList)continueList.innerHTML=active.length
    ?active.map(customerActivityCard).join('')
    :'<div class="customerHomeEmpty"><strong>You’re all caught up.</strong><span>Shop local or request a service whenever you need something.</span></div>';

  const money=hub.querySelector('#customerMoneySnapshot');
  if(money){
    const summary=data.money?.summary;
    const evidence=value=>value==null||!Number.isFinite(Number(value))?'Unavailable':customerMoney(value);
    money.innerHTML=summary
      ?'<div><span>Paid</span><strong>'+evidence(summary.confirmed_payments)+'</strong><small>Confirmed payments</small></div>'+
       '<div><span>Still due</span><strong>'+evidence(summary.outstanding_purchases)+'</strong><small>Outstanding purchases</small></div>'+
       '<div><span>Refunded</span><strong>'+evidence(summary.refunded)+'</strong><small>Completed refunds</small></div>'
      :'<div class="customerMoneyUnavailable"><strong>Money summary unavailable</strong><small>Open My Money to try again. No balance has been assumed.</small></div>';
  }

  const recent=customerRecentActivities(data);
  const recentSection=hub.querySelector('#customerRecentSection');
  const recentList=hub.querySelector('#customerRecentList');
  if(recentSection)recentSection.classList.toggle('hidden',!recent.length);
  if(recentList)recentList.innerHTML=recent.map(item=>
    '<button class="customerRecentRow" type="button" data-customer-home-open="'+escapeHtml(item.type)+'">'+
      '<span>'+escapeHtml(item.icon)+'</span><span><strong>'+escapeHtml(item.title)+'</strong><small>'+escapeHtml(item.detail)+(item.at?' · '+escapeHtml(customerDate(item.at)):'')+'</small></span><b>›</b></button>'
  ).join('');

  const partial=hub.querySelector('#customerHomePartial');
  if(partial){
    partial.classList.toggle('hidden',!data.failures.length);
    partial.innerHTML=data.failures.length
      ?'<span>Some Home information is unavailable: '+escapeHtml(data.failures.join(', '))+'.</span><button type="button" data-customer-home-retry>Retry</button>'
      :'';
  }
  hub.querySelectorAll('[data-customer-home-open]').forEach(button=>button.onclick=()=>openCustomerHomeDestination(button.dataset.customerHomeOpen,hub));
  hub.querySelectorAll('[data-customer-home-retry]').forEach(button=>button.onclick=()=>loadCustomerHome(hub,{force:true}));
}
async function loadCustomerHome(hub,{force=false}={}){
  const requestNavigationEpoch=navigationEpoch;
  const loading=hub.querySelector('#customerHomeLoading');
  const error=hub.querySelector('#customerHomeError');
  const dynamic=hub.querySelector('#customerHomeDynamic');
  if(force){
    if(dynamic?.classList.contains('hidden'))loading?.classList.remove('hidden');
    error?.classList.add('hidden');
    setProfileHomeRefreshBusy(hub,'customerHomeRefresh',true);
  }
  try{
    const data=await loadCustomerHomeData(force);
    if(!hub.isConnected||activeRole!=='customer'||!isNavigationCurrent(requestNavigationEpoch,'customer'))return;
    renderCustomerHomeData(hub,data);
  }catch(err){
    if(!isNavigationCurrent(requestNavigationEpoch,'customer'))return;
    loading?.classList.add('hidden');
    if(!force)dynamic?.classList.add('hidden');
    const message=hub.querySelector('#customerHomeErrorMessage');
    if(message)message.textContent=err.message||'Customer Home could not be loaded.';
    error?.classList.remove('hidden');
  }finally{
    if(force&&isNavigationCurrent(requestNavigationEpoch,'customer'))setProfileHomeRefreshBusy(hub,'customerHomeRefresh',false);
  }
}
function setCustomerHubPanel(hub,panel){
  const target=panel==='shop'?'shop':'home';
  hub.querySelectorAll('[data-customer-panel]').forEach(node=>node.classList.toggle('hidden',node.dataset.customerPanel!==target));
  hub.querySelectorAll('[data-customer-nav]').forEach(button=>button.classList.toggle('active',button.dataset.customerNav===target));
  window.scrollTo({top:0,behavior:'smooth'});
}
function openCustomerHubFeature(hub,feature){
  const target=hub.querySelector('[data-hub-feature="'+feature+'"]');
  if(!target)return showToast(feature+' is still loading. Try again in a moment.');
  target.click();
}
function renderCustomerHub(){
  const hub=document.getElementById('roleHub');
  if(!hub)return;
  document.getElementById('accountSettingsWorkspace')?.classList.add('hidden');
  hub.innerHTML=
    '<div class="hubHero customerHomeHero"><div class="hubEyebrow">Customer profile</div><h1>What would you like to do?</h1><p>Shop local, book trusted help, or continue something already in progress.</p><span class="hubStatus">Philippines Edition</span></div>'+
    '<section class="customerHomePanel" data-customer-panel="home">'+
      '<div class="customerHomeToolbar"><div><strong>Home</strong><small>Your current activity and personal purchase snapshot</small></div><button id="customerHomeRefresh" type="button">Refresh</button></div>'+
      profileHomeLoadingMarkup('customerHomeLoading','customerHomeState','Checking your activity…','Orders, Delivery, Local Services and confirmed personal money.')+
      '<div id="customerHomeError" class="customerHomeState customerHomeError hidden" role="alert"><strong>Home could not be loaded.</strong><span id="customerHomeErrorMessage">Check your connection and try again.</span><button type="button" data-customer-home-retry>Try again</button></div>'+
      '<div id="customerHomePartial" class="customerHomePartial hidden"></div>'+
      '<div id="customerHomeDynamic" class="customerHomeDynamic hidden">'+
        '<section class="customerHomeSection"><div class="hubSectionTitle"><h2>Continue</h2><span id="customerContinueMeta">Checking…</span></div><div id="customerContinueList" class="customerContinueList"></div></section>'+
        '<section class="customerHomeSection customerMoneyHome"><div class="hubSectionTitle"><h2>My money</h2><button type="button" data-customer-home-open="money">Open Money</button></div><div id="customerMoneySnapshot" class="customerMoneySnapshot"></div></section>'+
        '<section id="customerRecentSection" class="customerHomeSection hidden"><div class="hubSectionTitle"><h2>Recent</h2><span>Completed activity</span></div><div id="customerRecentList" class="customerRecentList"></div></section>'+
      '</div>'+
      '<div class="hubSectionTitle customerDiscoverTitle"><h2>Discover</h2><span>Start something new</span></div>'+
      '<div class="customerStartGrid">'+
        '<button class="customerActionCard primaryCustomerAction" type="button" data-customer-nav-target="shop"><span>🛍️</span><strong>Shop local</strong><small>Food, everyday goods and the separate Platform Store</small></button>'+
        '<button class="customerActionCard" type="button" data-hub-feature="Local Services"><span>🛠️</span><strong>Find a local service</strong><small>Request quotes and manage service jobs</small></button>'+
        '<button class="customerActionCard" type="button" data-hub-feature="Orders"><span>🧾</span><strong>My orders</strong><small>Payment, preparation, pickup and delivery context</small></button>'+
        '<button class="customerActionCard" type="button" data-hub-feature="Money"><span>💳</span><strong>My money</strong><small>Confirmed payments, refunds and personal purchase history</small></button>'+
      '</div>'+
      '<button class="customerFeatureProxy hidden" type="button" data-hub-feature="Delivery" tabindex="-1" aria-hidden="true">Deliveries</button>'+
      '<button class="customerSettingsLink" type="button" data-hub-feature="Profile Settings"><span>⚙️</span><span><strong>Customer settings</strong><small>Shopping, delivery, privacy and payment preferences</small></span><b>›</b></button>'+
    '</section>'+
    '<section class="customerHomePanel hidden" data-customer-panel="shop">'+
      '<div class="hubSectionTitle"><h2>Shop</h2><span>Choose what you need</span></div>'+
      '<div class="customerShopGrid">'+
        '<button class="customerShopCard" type="button" data-hub-feature="Marketplace"><span>🍲</span><strong>Food</strong><small>Local food merchants, menus and ordering</small></button>'+
        '<button class="customerShopCard" type="button" data-hub-feature="Marketplace"><span>🧺</span><strong>Non-food</strong><small>Everyday goods from nearby merchants</small></button>'+
        '<button class="customerShopCard platform" type="button" data-hub-feature="Platform Store"><span>🛒</span><strong>Platform Store</strong><small>Separate Philippines platform store</small></button>'+
      '</div>'+
      '<p class="customerShopBoundary">Merchant Marketplace and Platform Store stay separate. Products, pricing and baskets are never mixed automatically.</p>'+
    '</section>'+
    '<nav class="customerPrimaryNav" aria-label="Customer navigation">'+
      '<button type="button" class="active" data-customer-nav="home"><span>⌂</span><strong>Home</strong></button>'+
      '<button type="button" data-customer-nav="shop"><span>🛍️</span><strong>Shop</strong></button>'+
      '<button type="button" data-customer-nav="services"><span>🛠️</span><strong>Services</strong></button>'+
      '<button type="button" data-customer-nav="orders"><span>🧾</span><strong>Orders</strong></button>'+
      '<button type="button" data-customer-nav="money"><span>💳</span><strong>Money</strong></button>'+
    '</nav>';
  hub.querySelectorAll('[data-hub-feature]').forEach(button=>{
    button.onclick=()=>button.dataset.hubFeature==='Profile Settings'
      ?openProfileSettingsForRole('customer')
      :showToast(button.dataset.hubFeature+' is still loading. Try again in a moment.');
  });
  hub.querySelectorAll('[data-customer-nav-target]').forEach(button=>button.onclick=()=>setCustomerHubPanel(hub,button.dataset.customerNavTarget));
  hub.querySelectorAll('[data-customer-nav]').forEach(button=>button.onclick=()=>{
    const destination=button.dataset.customerNav;
    if(destination==='home'||destination==='shop')return setCustomerHubPanel(hub,destination);
    const feature=destination==='services'?'Local Services':destination==='orders'?'Orders':'Money';
    openCustomerHubFeature(hub,feature);
  });
  hub.querySelector('#customerHomeRefresh')?.addEventListener('click',()=>loadCustomerHome(hub,{force:true}));
  hub.querySelectorAll('[data-customer-home-retry]').forEach(button=>button.onclick=()=>loadCustomerHome(hub,{force:true}));
  hub.classList.remove('hidden');
  loadCustomerHome(hub).catch(()=>{});
}


const COURIER_HOME_CACHE_MS=20000;
const COURIER_HOME_ROUTE_STATES=new Set(['courier_en_route_to_merchant','courier_arrived_at_merchant','picked_up','in_transit','courier_arrived_at_customer']);
const COURIER_HOME_TERMINAL_STATES=new Set(['delivered','failed','cancelled','quoted']);
let courierHomeCache={accountId:null,data:null,loadedAt:0,promise:null};

function invalidateCourierHome(){courierHomeCache={accountId:null,data:null,loadedAt:0,promise:null}}
function courierHomeApproved(profile){
  if(profile?.eligibility)return profile.eligibility.eligible===true;
  if(!profile||profile.eligibility_status!=='approved')return false;
  if(!profile.eligibility_expires_at)return true;
  const expiry=new Date(profile.eligibility_expires_at).getTime();
  return Number.isFinite(expiry)&&expiry>Date.now();
}
function courierHomeCurrentWork(delivery){
  const list=Array.isArray(delivery?.deliveries)?delivery.deliveries:[];
  const route=list.find(item=>COURIER_HOME_ROUTE_STATES.has(item.status));
  if(route)return{item:route,destination:'Tracking',label:'Open route'};
  const assigned=list.find(item=>!COURIER_HOME_TERMINAL_STATES.has(item.status));
  if(assigned)return{item:assigned,destination:'Deliveries',label:'Open delivery'};
  return null;
}
function courierHomeSettlementPending(earnings){
  return ['pending','eligible','held','processing'].reduce((sum,key)=>sum+Number(earnings?.[key]||0),0);
}
async function loadCourierHomeData(force=false){
  const accountId=Number(snapshot?.account?.id)||null;
  if(!accountId)throw new Error('Courier account is not ready yet.');
  if(courierHomeCache.accountId!==accountId)invalidateCourierHome();
  if(!force&&courierHomeCache.data&&Date.now()-courierHomeCache.loadedAt<COURIER_HOME_CACHE_MS)return courierHomeCache.data;
  if(courierHomeCache.promise)return courierHomeCache.promise;
  courierHomeCache.promise=(async()=>{
    const [deliveryResult,moneyResult]=await Promise.allSettled([
      profileApi('/api/courier/home'),
      profileApi('/api/profile-money/courier?view=home')
    ]);
    const failures=[];
    const value=(result,label)=>{
      if(result.status==='fulfilled')return result.value;
      failures.push(label);
      return null;
    };
    const data={
      delivery:value(deliveryResult,'Delivery'),
      money:value(moneyResult,'Money'),
      failures
    };
    if(failures.length===2)throw new Error('Courier Home could not be loaded. Check your connection and try again.');
    courierHomeCache={accountId,data,loadedAt:Date.now(),promise:null};
    return data;
  })();
  try{return await courierHomeCache.promise}
  finally{if(courierHomeCache.promise)courierHomeCache.promise=null}
}
function openCourierHubFeature(hub,feature){
  if(feature==='Money'&&window.BusinessLifeProfileMoney?.openProfileMoney){
    return window.BusinessLifeProfileMoney.openProfileMoney('courier');
  }
  if(['Eligibility','Availability','Deliveries','Tracking'].includes(feature)&&window.BusinessLifeDelivery?.openCourierWorkspace){
    return window.BusinessLifeDelivery.openCourierWorkspace(feature);
  }
  showToast(feature+' is still loading. Try again in a moment.');
}
function bindCourierHomeDynamic(hub){
  hub.querySelectorAll('[data-courier-home-open]').forEach(button=>button.onclick=()=>openCourierHubFeature(hub,button.dataset.courierHomeOpen));
  const availability=hub.querySelector('#courierHomeAvailabilityAction');
  if(availability)availability.onclick=async()=>{
    const desired=availability.dataset.nextAvailable==='true';
    const previous=availability.textContent;
    availability.disabled=true;
    availability.textContent='Saving…';
    try{
      const result=await profileApi('/api/courier/availability',{method:'PUT',body:JSON.stringify({available:desired})});
      if(Boolean(result?.available)!==desired)throw new Error('Availability was not confirmed by the server.');
      invalidateCourierHome();
      const offerCount=Number(result?.new_offer_count||0);
      showToast(desired?(offerCount?`You are available. ${offerCount} waiting delivery offer${offerCount===1?'':'s'} matched you.`:'You are available for new delivery offers.'):'Availability paused.');
      await loadCourierHome(hub,{force:true});
    }catch(err){
      availability.disabled=false;
      availability.textContent=previous;
      showToast(err.message||'Availability could not be changed.');
    }
  };
}
function renderCourierHomeData(hub,data){
  hub.querySelector('#courierHomeLoading')?.classList.add('hidden');
  hub.querySelector('#courierHomeError')?.classList.add('hidden');
  hub.querySelector('#courierHomeDynamic')?.classList.remove('hidden');

  const profile=data.delivery?.profile||null;
  const approved=courierHomeApproved(profile);
  const expired=profile?.eligibility_status==='approved'&&!approved;
  const statusLabel=!profile?'Status unavailable':expired?'Approval expired':customerNice(profile.eligibility_status||'not requested');
  const vehicle=profile?.approved_vehicle_class||profile?.vehicle_type||'No approved vehicle';
  const operatingArea=profile?.operating_area_name||'Start area not set';
  const missing=Array.isArray(profile?.eligibility?.missing_labels)?profile.eligibility.missing_labels:[];
  const status=hub.querySelector('#courierHomeStatus');
  if(status){
    status.innerHTML=
      '<div class="courierStatusMain"><div><span class="courierStatusEyebrow">Eligibility</span><strong>'+escapeHtml(statusLabel)+'</strong><small>'+escapeHtml(vehicle)+' · '+escapeHtml(operatingArea)+'</small></div>'+
      '<button type="button" data-courier-home-open="Eligibility">'+(approved?'Review':'Fix eligibility')+'</button></div>'+
      '<div class="courierAvailabilityRow"><div><strong>'+(profile?.available&&approved?'Available':'Not available')+'</strong><small>'+(approved?'You decide when you are open for new delivery offers.':missing.length?String(missing.length)+' eligibility requirement'+(missing.length===1?' is':'s are')+' still incomplete.':'Admin approval is required before availability can be enabled.')+'</small></div>'+
      '<button id="courierHomeAvailabilityAction" type="button" data-next-available="'+String(!(profile?.available&&approved))+'" '+(!approved?'disabled':'')+'>'+(profile?.available&&approved?'Pause availability':'Go available')+'</button></div>'+
      (profile?.eligibility?.non_commercial?'<div class="courierHomeEmpty"><strong>Controlled non-commercial test</strong><span>This private profile is restricted to controlled test deliveries and cannot receive real customer work.</span></div>':'');
  }

  const work=courierHomeCurrentWork(data.delivery);
  const offers=Array.isArray(data.delivery?.offers)?data.delivery.offers:[];
  const workBox=hub.querySelector('#courierHomeWork');
  if(workBox){
    workBox.innerHTML=work
      ?'<article class="courierCurrentWork"><div><span>'+escapeHtml(customerNice(work.item.status||'assigned'))+'</span><strong>'+escapeHtml(work.item.business_name||work.item.order_number||'Accepted delivery')+'</strong><small>'+escapeHtml(work.item.order_number||'Delivery')+'</small></div><button type="button" data-courier-home-open="'+escapeHtml(work.destination)+'">'+escapeHtml(work.label)+'</button></article>'
      :offers.length
        ?'<article class="courierCurrentWork"><div><span>Delivery offer</span><strong>'+escapeHtml(String(offers.length))+' offer'+(offers.length===1?'':'s')+' waiting</strong><small>Review and Accept or Refuse before any route begins.</small></div><button type="button" data-courier-home-open="Deliveries">Review offers</button></article>'
        :'<div class="courierHomeEmpty"><strong>No delivery job or offer right now.</strong><span>Stay available if you want to receive eligible delivery offers.</span><button type="button" data-courier-home-open="Deliveries">Open deliveries</button></div>';
  }

  const moneyBox=hub.querySelector('#courierHomeMoney');
  if(moneyBox){
    const summary=data.money?.summary||null;
    const earnings=summary?.earnings||null;
    if(!summary){
      moneyBox.innerHTML='<div class="courierMoneyHold"><strong>Money summary unavailable</strong><span>Open Money to retry. No earnings amount has been assumed.</span></div>';
    }else if(earnings?.tracked){
      moneyBox.innerHTML=
        '<div><span>Active</span><strong>'+escapeHtml(String(Number(summary.active_count||0)))+'</strong><small>Deliveries</small></div>'+
        '<div><span>Paid earnings</span><strong>'+escapeHtml(customerMoney(earnings.paid))+'</strong><small>Recorded courier_net</small></div>'+
        '<div><span>In settlement</span><strong>'+escapeHtml(customerMoney(courierHomeSettlementPending(earnings)))+'</strong><small>Pending / eligible / held / processing</small></div>';
    }else{
      moneyBox.innerHTML=
        '<div><span>Active</span><strong>'+escapeHtml(String(Number(summary.active_count||0)))+'</strong><small>Deliveries</small></div>'+
        '<div><span>Delivered</span><strong>'+escapeHtml(String(Number(summary.delivered_count||0)))+'</strong><small>Completed deliveries</small></div>'+
        '<div class="courierMoneyHold"><strong>Earnings not configured yet</strong><span>No courier_net allocation evidence exists. Delivery fees stay customer charge context, not Courier earnings.</span></div>';
    }
  }

  const partial=hub.querySelector('#courierHomePartial');
  if(partial){
    partial.classList.toggle('hidden',!data.failures.length);
    partial.innerHTML=data.failures.length
      ?'<span>Some Home information is unavailable: '+escapeHtml(data.failures.join(', '))+'.</span><button type="button" data-courier-home-retry>Retry</button>'
      :'';
  }
  bindCourierHomeDynamic(hub);
  hub.querySelectorAll('[data-courier-home-retry]').forEach(button=>button.onclick=()=>loadCourierHome(hub,{force:true}));
}
async function loadCourierHome(hub,{force=false}={}){
  const requestNavigationEpoch=navigationEpoch;
  const loading=hub.querySelector('#courierHomeLoading');
  const error=hub.querySelector('#courierHomeError');
  const dynamic=hub.querySelector('#courierHomeDynamic');
  if(force){
    if(dynamic?.classList.contains('hidden'))loading?.classList.remove('hidden');
    error?.classList.add('hidden');
    setProfileHomeRefreshBusy(hub,'courierHomeRefresh',true);
  }
  try{
    const data=await loadCourierHomeData(force);
    if(!hub.isConnected||activeRole!=='courier'||!isNavigationCurrent(requestNavigationEpoch,'courier'))return;
    renderCourierHomeData(hub,data);
  }catch(err){
    if(!isNavigationCurrent(requestNavigationEpoch,'courier'))return;
    loading?.classList.add('hidden');
    if(!force)dynamic?.classList.add('hidden');
    const message=hub.querySelector('#courierHomeErrorMessage');
    if(message)message.textContent=err.message||'Courier Home could not be loaded.';
    error?.classList.remove('hidden');
  }finally{
    if(force&&isNavigationCurrent(requestNavigationEpoch,'courier'))setProfileHomeRefreshBusy(hub,'courierHomeRefresh',false);
  }
}
function renderCourierHub(){
  const hub=document.getElementById('roleHub');
  if(!hub)return;
  document.getElementById('accountSettingsWorkspace')?.classList.add('hidden');
  hub.innerHTML=
    '<div class="hubHero courierHomeHero"><div class="hubEyebrow">Delivery profile</div><h1>Ready for your next delivery?</h1><p>Go Available, review incoming delivery offers, Accept or Refuse, then work only the delivery you accepted.</p><span class="hubStatus">Courier workspace</span></div>'+
    '<section class="courierHomePanel">'+
      '<div class="courierHomeToolbar"><div><strong>Home</strong><small>Your current work status</small></div><button id="courierHomeRefresh" type="button">Refresh</button></div>'+
      profileHomeLoadingMarkup('courierHomeLoading','courierHomeState','Checking your delivery status…','Eligibility, availability, assigned work and Money evidence.')+
      '<div id="courierHomeError" class="courierHomeState courierHomeError hidden" role="alert"><strong>Courier Home could not be loaded.</strong><span id="courierHomeErrorMessage">Check your connection and try again.</span><button type="button" data-courier-home-retry>Try again</button></div>'+
      '<div id="courierHomePartial" class="courierHomePartial hidden"></div>'+
      '<div id="courierHomeDynamic" class="courierHomeDynamic hidden">'+
        '<section id="courierHomeStatus" class="courierHomeSection"></section>'+
        '<section class="courierHomeSection"><div class="hubSectionTitle"><h2>Current work</h2><span>What needs attention now</span></div><div id="courierHomeWork"></div></section>'+
        '<section class="courierHomeSection"><div class="hubSectionTitle"><h2>Money</h2><button type="button" data-courier-home-open="Money">Open Money</button></div><div id="courierHomeMoney" class="courierMoneySnapshot"></div></section>'+
      '</div>'+
      '<button class="courierSettingsLink" type="button" data-hub-feature="Profile Settings"><span>⚙️</span><span><strong>Delivery settings</strong><small>Vehicle, operating area, documents, payout preferences and profile settings</small></span><b>›</b></button>'+
    '</section>'+
    '<nav class="courierPrimaryNav" aria-label="Delivery navigation">'+
      '<button type="button" class="active" data-courier-nav="home"><span>⌂</span><strong>Home</strong></button>'+
      '<button type="button" data-courier-nav="deliveries"><span>📋</span><strong>Deliveries</strong></button>'+
      '<button type="button" data-courier-nav="money"><span>💰</span><strong>Money</strong></button>'+
    '</nav>';
  hub.querySelector('[data-hub-feature="Profile Settings"]').onclick=()=>openProfileSettingsForRole('courier');
  hub.querySelectorAll('[data-courier-nav]').forEach(button=>button.onclick=()=>{
    const destination=button.dataset.courierNav;
    if(destination==='home'){
      hub.querySelectorAll('[data-courier-nav]').forEach(x=>x.classList.toggle('active',x===button));
      window.scrollTo({top:0,behavior:'smooth'});
      return;
    }
    openCourierHubFeature(hub,destination==='deliveries'?'Deliveries':'Money');
  });
  hub.querySelector('#courierHomeRefresh')?.addEventListener('click',()=>loadCourierHome(hub,{force:true}));
  hub.querySelectorAll('[data-courier-home-retry]').forEach(button=>button.onclick=()=>loadCourierHome(hub,{force:true}));
  hub.classList.remove('hidden');
  loadCourierHome(hub).catch(()=>{});
}

const SERVICE_PROVIDER_HOME_CACHE_MS=20000;
let serviceProviderHubPanel='home';
let serviceProviderHomeCache={accountId:null,data:null,loadedAt:0,promise:null};

function invalidateServiceProviderHome(){serviceProviderHomeCache={accountId:null,data:null,loadedAt:0,promise:null}}
function serviceProviderHomeMoney(value){
  return value==null||!Number.isFinite(Number(value))?'Unavailable':customerMoney(value);
}
function serviceProviderHomeTime(value){
  if(!value)return'';
  try{return new Date(value).toLocaleString('en-PH',{dateStyle:'medium',timeStyle:'short'})}
  catch{return''}
}
function serviceProviderHomeSettlementPending(income){
  return ['pending','eligible','held','processing'].reduce((sum,key)=>sum+Number(income?.[key]||0),0);
}
async function loadServiceProviderHomeData(force=false){
  const accountId=Number(snapshot?.account?.id)||null;
  if(!accountId)throw new Error('Service Provider account is not ready yet.');
  if(serviceProviderHomeCache.accountId!==accountId)invalidateServiceProviderHome();
  if(!force&&serviceProviderHomeCache.data&&Date.now()-serviceProviderHomeCache.loadedAt<SERVICE_PROVIDER_HOME_CACHE_MS)return serviceProviderHomeCache.data;
  if(serviceProviderHomeCache.promise)return serviceProviderHomeCache.promise;
  serviceProviderHomeCache.promise=(async()=>{
    const [providerResult,jobsResult,moneyResult]=await Promise.allSettled([
      profileApi('/api/service-provider/me?view=home'),
      profileApi('/api/services/jobs/mine?view=provider_home'),
      profileApi('/api/profile-money/service_provider?view=home')
    ]);
    const failures=[];
    const value=(result,label)=>{
      if(result.status==='fulfilled')return result.value;
      failures.push(label);
      return null;
    };
    const provider=value(providerResult,'Profile');
    const allJobs=value(jobsResult,'Jobs');
    const jobs=Array.isArray(allJobs)
      ?allJobs.filter(job=>Number(job.provider_account_id)===accountId)
      :null;
    const money=value(moneyResult,'Money');
    if(failures.length===3)throw new Error('Local Services Home could not be loaded. Check your connection and try again.');
    const data={provider,jobs,money,failures};
    serviceProviderHomeCache={accountId,data,loadedAt:Date.now(),promise:null};
    return data;
  })();
  try{return await serviceProviderHomeCache.promise}
  finally{if(serviceProviderHomeCache.promise)serviceProviderHomeCache.promise=null}
}
function serviceProviderHomeReadiness(data){
  const shellProfile=roleProfile('service_provider');
  if(!data.provider)return{known:false,title:'Profile status unavailable',detail:'Open Services to check your public setup.',tone:'unknown'};
  const profile=data.provider.profile||null;
  const services=(data.provider.services||[]).filter(item=>item.active!==false);
  const visibility=shellProfile?.visibility||'private';
  if(!profile)return{known:true,title:'Finish your service profile',detail:'Your Local Services profile details are not ready yet.',tone:'block'};
  if(!shellProfile?.enabled||shellProfile?.status!=='active')return{known:true,title:'Profile is not active',detail:'Customers cannot hire this profile until it is active.',tone:'block'};
  if(visibility==='private')return{known:true,title:'Public discovery is off',detail:'Your profile is private. Customers cannot discover it in Local Services.',tone:'block'};
  if(visibility==='relationship_only')return{known:true,title:'Discovery is limited',detail:'Only relationship-based visibility is enabled. Public Local Services discovery is off.',tone:'limited'};
  if(!services.length)return{known:true,title:'Add at least one service',detail:'Your profile is public, but no active service is available for customers to request.',tone:'block'};
  return{known:true,title:'Public and ready for requests',detail:services.length+' active service'+(services.length===1?'':'s')+' visible to customers.',tone:'ready'};
}
function serviceProviderHomeJobPriority(job){
  const priorities={requested:0,provider_reviewing:0,accepted:1,disputed:1,in_progress:2,scheduled:3};
  return priorities[job.status]??99;
}
function serviceProviderHomeAttentionJobs(data){
  if(!Array.isArray(data.jobs))return null;
  const states=new Set(['requested','provider_reviewing','accepted','scheduled','in_progress','disputed']);
  return data.jobs.filter(job=>states.has(job.status)).sort((a,b)=>{
    const pa=serviceProviderHomeJobPriority(a),pb=serviceProviderHomeJobPriority(b);
    if(pa!==pb)return pa-pb;
    if(a.status==='scheduled'&&b.status==='scheduled'){
      const ad=new Date(a.scheduled_at||a.updated_at||0).getTime();
      const bd=new Date(b.scheduled_at||b.updated_at||0).getTime();
      return ad-bd;
    }
    return new Date(b.updated_at||b.created_at||0)-new Date(a.updated_at||a.created_at||0);
  }).slice(0,5);
}
function serviceProviderHomeWaitingJobs(data){
  if(!Array.isArray(data.jobs))return null;
  return data.jobs.filter(job=>job.status==='quoted'||(job.status==='completed'&&!job.customer_confirmed_at))
    .sort((a,b)=>new Date(b.updated_at||b.created_at||0)-new Date(a.updated_at||a.created_at||0))
    .slice(0,4);
}
function serviceProviderHomeJobMeta(job,waiting=false){
  const customer=job.customer_name||'Customer';
  if(job.status==='requested')return{section:'Quotes',badge:'New request',detail:customer+' is waiting for your response.'};
  if(job.status==='provider_reviewing')return{section:'Quotes',badge:'Reviewing',detail:'Finish reviewing the request and send a quote when ready.'};
  if(job.status==='accepted')return{section:'Jobs',badge:'Quote accepted',detail:customer+' accepted your quote. Schedule or start the work when appropriate.'};
  if(job.status==='scheduled')return{section:'Jobs',badge:'Scheduled',detail:(job.scheduled_at?'Scheduled '+serviceProviderHomeTime(job.scheduled_at)+'. ':'')+'Open the job when it is time to work.'};
  if(job.status==='in_progress')return{section:'Jobs',badge:'In progress',detail:'This job is active. Complete it only when the work is actually finished.'};
  if(job.status==='disputed')return{section:'Jobs',badge:'Needs attention',detail:'This job is disputed. Review its current evidence and status.'};
  if(job.status==='quoted')return{section:'Quotes',badge:'Waiting on Customer',detail:'Your quote was sent. No Provider action is required until the Customer responds.'};
  if(waiting&&job.status==='completed'&&!job.customer_confirmed_at)return{section:'Jobs',badge:'Waiting on Customer',detail:'You marked the work complete. The Customer still needs to confirm completion.'};
  return{section:'Jobs',badge:customerNice(job.status),detail:''};
}
function serviceProviderHomeJobRow(job,waiting=false){
  const meta=serviceProviderHomeJobMeta(job,waiting);
  return '<button class="serviceProviderHomeWorkRow" type="button" data-service-provider-home-section="'+escapeHtml(meta.section)+'">'+
    '<span class="serviceProviderHomeWorkIcon">'+(waiting?'⏳':job.status==='requested'||job.status==='provider_reviewing'?'💬':'🗓️')+'</span>'+
    '<span class="serviceProviderHomeWorkCopy"><span class="serviceProviderHomeWorkBadge">'+escapeHtml(meta.badge)+'</span><strong>'+escapeHtml(job.service_label||job.category||'Service job')+'</strong><small>'+escapeHtml(meta.detail)+'</small></span>'+
    '<b>›</b></button>';
}
function bindServiceProviderHomeDynamic(hub){
  hub.querySelectorAll('[data-service-provider-home-panel]').forEach(button=>button.onclick=()=>openServiceProviderHubDestination(hub,button.dataset.serviceProviderHomePanel));
  hub.querySelectorAll('[data-service-provider-home-section]').forEach(button=>button.onclick=()=>openServiceProviderSection(button.dataset.serviceProviderHomeSection));
  hub.querySelectorAll('[data-service-provider-home-money]').forEach(button=>button.onclick=()=>openServiceProviderHubDestination(hub,'money'));
  hub.querySelectorAll('[data-service-provider-home-retry]').forEach(button=>button.onclick=()=>loadServiceProviderHome(hub,{force:true}));
}
function renderServiceProviderHomeData(hub,data){
  hub.querySelector('#serviceProviderHomeLoading')?.classList.add('hidden');
  hub.querySelector('#serviceProviderHomeError')?.classList.add('hidden');
  hub.querySelector('#serviceProviderHomeDynamic')?.classList.remove('hidden');

  const readiness=serviceProviderHomeReadiness(data);
  const readinessBox=hub.querySelector('#serviceProviderHomeReadiness');
  if(readinessBox){
    readinessBox.innerHTML=
      '<div class="serviceProviderReadinessCopy"><span class="serviceProviderReadinessState '+escapeHtml(readiness.tone)+'">'+(readiness.tone==='ready'?'Ready':readiness.tone==='unknown'?'Unknown':'Action needed')+'</span>'+
      '<strong>'+escapeHtml(readiness.title)+'</strong><small>'+escapeHtml(readiness.detail)+'</small></div>'+
      '<button type="button" data-service-provider-home-panel="services">'+(readiness.tone==='ready'?'Review services':'Fix setup')+'</button>';
  }

  const attention=serviceProviderHomeAttentionJobs(data);
  const attentionMeta=hub.querySelector('#serviceProviderAttentionMeta');
  const attentionList=hub.querySelector('#serviceProviderAttentionList');
  if(attentionMeta)attentionMeta.textContent=attention===null?'Unavailable':attention.length?attention.length+' need attention':'Nothing waiting';
  if(attentionList){
    attentionList.innerHTML=attention===null
      ?'<div class="serviceProviderHomeUnavailable"><strong>Jobs unavailable</strong><span>Open Jobs to retry. No job count has been assumed.</span></div>'
      :attention.length
        ?attention.map(job=>serviceProviderHomeJobRow(job)).join('')
        :'<div class="serviceProviderHomeEmpty"><strong>You are caught up.</strong><span>No request or active job currently needs a Provider action.</span><button type="button" data-service-provider-home-panel="services">Review your services</button></div>';
  }

  const waiting=serviceProviderHomeWaitingJobs(data);
  const waitingSection=hub.querySelector('#serviceProviderWaitingSection');
  const waitingList=hub.querySelector('#serviceProviderWaitingList');
  if(waitingSection)waitingSection.classList.toggle('hidden',waiting===null||waiting.length===0);
  if(waitingList&&waiting)waitingList.innerHTML=waiting.map(job=>serviceProviderHomeJobRow(job,true)).join('');

  const moneyBox=hub.querySelector('#serviceProviderHomeMoney');
  if(moneyBox){
    const summary=data.money?.summary||null;
    if(!summary){
      moneyBox.innerHTML='<div class="serviceProviderMoneyUnavailable"><strong>Money summary unavailable</strong><span>Open Money to retry. No amount has been assumed.</span></div>';
    }else{
      const payments=summary.payments||{};
      const income=summary.income||{};
      const settlement=income.tracked?serviceProviderHomeMoney(serviceProviderHomeSettlementPending(income)):'Not configured';
      moneyBox.innerHTML=
        '<div><span>Completed job value</span><strong>'+serviceProviderHomeMoney(summary.confirmed_job_value)+'</strong><small>'+Number(summary.confirmed_completed_count||0)+' Customer-confirmed completed</small></div>'+
        '<div><span>Customer paid</span><strong>'+serviceProviderHomeMoney(payments.confirmed_customer_payments)+'</strong><small>Verified Payment Intent evidence</small></div>'+
        '<div><span>Still to collect</span><strong>'+serviceProviderHomeMoney(payments.outstanding_receivables)+'</strong><small>'+Number(payments.receivable_job_count||0)+' receivable jobs</small></div>'+
        '<div><span>In settlement</span><strong>'+escapeHtml(settlement)+'</strong><small>Separate service_provider_net allocation evidence</small></div>';
    }
  }

  const partial=hub.querySelector('#serviceProviderHomePartial');
  if(partial){
    partial.classList.toggle('hidden',!data.failures.length);
    partial.innerHTML=data.failures.length
      ?'<span>Some Home information is unavailable: '+escapeHtml(data.failures.join(', '))+'.</span><button type="button" data-service-provider-home-retry>Retry</button>'
      :'';
  }
  bindServiceProviderHomeDynamic(hub);
}
async function loadServiceProviderHome(hub,{force=false}={}){
  const requestNavigationEpoch=navigationEpoch;
  const loading=hub.querySelector('#serviceProviderHomeLoading');
  const error=hub.querySelector('#serviceProviderHomeError');
  const dynamic=hub.querySelector('#serviceProviderHomeDynamic');
  if(force){
    if(dynamic?.classList.contains('hidden'))loading?.classList.remove('hidden');
    error?.classList.add('hidden');
    setProfileHomeRefreshBusy(hub,'serviceProviderHomeRefresh',true);
  }
  try{
    const data=await loadServiceProviderHomeData(force);
    if(!hub.isConnected||activeRole!=='service_provider'||!isNavigationCurrent(requestNavigationEpoch,'service_provider'))return;
    renderServiceProviderHomeData(hub,data);
  }catch(err){
    if(!isNavigationCurrent(requestNavigationEpoch,'service_provider'))return;
    loading?.classList.add('hidden');
    if(!force)dynamic?.classList.add('hidden');
    const message=hub.querySelector('#serviceProviderHomeErrorMessage');
    if(message)message.textContent=err.message||'Local Services Home could not be loaded.';
    error?.classList.remove('hidden');
  }finally{
    if(force&&isNavigationCurrent(requestNavigationEpoch,'service_provider'))setProfileHomeRefreshBusy(hub,'serviceProviderHomeRefresh',false);
  }
}
function openServiceProviderSection(section){
  if(window.BusinessLifeServices?.openProviderWorkspace)return window.BusinessLifeServices.openProviderWorkspace(section);
  showToast('Local Services is still loading. Try again in a moment.');
}
function setServiceProviderHubPanel(hub,panel,{scroll=true}={}){
  const target=['home','services','jobs'].includes(panel)?panel:'home';
  serviceProviderHubPanel=target;
  hub.querySelectorAll('[data-service-provider-panel]').forEach(node=>node.classList.toggle('hidden',node.dataset.serviceProviderPanel!==target));
  hub.querySelectorAll('[data-service-provider-nav]').forEach(button=>button.classList.toggle('active',button.dataset.serviceProviderNav===target));
  if(scroll)window.scrollTo({top:0,behavior:'smooth'});
}
function openServiceProviderHubDestination(hub,destination){
  if(destination==='money'){
    if(window.BusinessLifeProfileMoney?.openProfileMoney)return window.BusinessLifeProfileMoney.openProfileMoney('service_provider');
    return showToast('Money is still loading. Try again in a moment.');
  }
  setServiceProviderHubPanel(hub,destination);
  if(destination==='home')loadServiceProviderHome(hub).catch(()=>{});
}
function renderServiceProviderHub(){
  const hub=document.getElementById('roleHub');
  if(!hub)return;
  document.getElementById('accountSettingsWorkspace')?.classList.add('hidden');
  hub.innerHTML=
    '<div class="hubHero serviceProviderHero"><div class="hubEyebrow">Local Services profile</div><h1>What needs your attention today?</h1><p>See whether customers can hire you, what work needs action, what is waiting on the Customer and what Money evidence is recorded.</p><span class="hubStatus">Service Provider workspace</span></div>'+
    '<section class="serviceProviderPanel" data-service-provider-panel="home">'+
      '<div class="serviceProviderHomeToolbar"><div><strong>Home</strong><small>Your live Service Provider summary</small></div><button id="serviceProviderHomeRefresh" type="button">Refresh</button></div>'+
      profileHomeLoadingMarkup('serviceProviderHomeLoading','serviceProviderHomeState','Checking your service work…','Profile visibility, jobs and evidence-based Money.')+
      '<div id="serviceProviderHomeError" class="serviceProviderHomeState serviceProviderHomeError hidden" role="alert"><strong>Home could not be loaded.</strong><span id="serviceProviderHomeErrorMessage">Check your connection and try again.</span><button type="button" data-service-provider-home-retry>Try again</button></div>'+
      '<div id="serviceProviderHomePartial" class="serviceProviderHomePartial hidden"></div>'+
      '<div id="serviceProviderHomeDynamic" class="serviceProviderHomeDynamic hidden">'+
        '<section id="serviceProviderHomeReadiness" class="serviceProviderHomeSection serviceProviderReadiness"></section>'+
        '<section class="serviceProviderHomeSection"><div class="hubSectionTitle"><h2>Needs attention</h2><span id="serviceProviderAttentionMeta">Checking…</span></div><div id="serviceProviderAttentionList" class="serviceProviderHomeWorkList"></div></section>'+
        '<section id="serviceProviderWaitingSection" class="serviceProviderHomeSection hidden"><div class="hubSectionTitle"><h2>Waiting on Customer</h2><span>No Provider action required</span></div><div id="serviceProviderWaitingList" class="serviceProviderHomeWorkList"></div></section>'+
        '<section class="serviceProviderHomeSection serviceProviderMoneyHome"><div class="hubSectionTitle"><h2>Money</h2><button type="button" data-service-provider-home-money>Open Money</button></div><div id="serviceProviderHomeMoney" class="serviceProviderMoneySnapshot"></div><div class="serviceProviderMoneyBoundary"><strong>Commercial value is not cash received.</strong><span>Only recorded service_provider_net allocation evidence can appear as Provider income or settlement.</span></div></section>'+
      '</div>'+
    '</section>'+
    '<section class="serviceProviderPanel hidden" data-service-provider-panel="services">'+
      '<div class="hubSectionTitle"><h2>Services</h2><span>What customers can understand and hire</span></div>'+
      '<div class="serviceProviderContextList">'+
        '<button type="button" data-service-provider-section="Profile"><span>👤</span><span><strong>Public profile</strong><small>Name, headline, experience, service area, pricing and public visibility</small></span><b>›</b></button>'+
        '<button type="button" data-service-provider-section="Services"><span>🧰</span><span><strong>Services offered</strong><small>Choose the approved work customers can request</small></span><b>›</b></button>'+
        '<button type="button" data-service-provider-section="Qualifications"><span>🎓</span><span><strong>Qualifications &amp; work evidence</strong><small>CV summary, credentials and portfolio with privacy boundaries preserved</small></span><b>›</b></button>'+
      '</div>'+
    '</section>'+
    '<section class="serviceProviderPanel hidden" data-service-provider-panel="jobs">'+
      '<div class="hubSectionTitle"><h2>Jobs</h2><span>One lifecycle from request to confirmed completion</span></div>'+
      '<div class="serviceProviderContextList">'+
        '<button type="button" data-service-provider-section="Quotes"><span>💬</span><span><strong>Requests &amp; quotes</strong><small>Review new requests and send quotations</small></span><b>›</b></button>'+
        '<button type="button" data-service-provider-section="Jobs"><span>🗓️</span><span><strong>Current &amp; completed jobs</strong><small>Accepted, scheduled, active and completed customer work</small></span><b>›</b></button>'+
        '<button type="button" data-service-provider-section="Reviews"><span>⭐</span><span><strong>Verified reviews</strong><small>Feedback only where the canonical Customer-confirmed completion rule allows it</small></span><b>›</b></button>'+
      '</div>'+
    '</section>'+
    '<button class="serviceProviderSettingsLink" type="button" data-hub-feature="Profile Settings"><span>⚙️</span><span><strong>Local Services settings</strong><small>Profile preferences, payout destination and account-linked settings</small></span><b>›</b></button>'+
    '<nav class="serviceProviderPrimaryNav" aria-label="Local Services navigation">'+
      '<button type="button" class="active" data-service-provider-nav="home"><span>⌂</span><strong>Home</strong></button>'+
      '<button type="button" data-service-provider-nav="services"><span>🧰</span><strong>Services</strong></button>'+
      '<button type="button" data-service-provider-nav="jobs"><span>🗓️</span><strong>Jobs</strong></button>'+
      '<button type="button" data-service-provider-nav="money"><span>💰</span><strong>Money</strong></button>'+
    '</nav>';
  hub.querySelectorAll('[data-service-provider-nav]').forEach(button=>button.onclick=()=>openServiceProviderHubDestination(hub,button.dataset.serviceProviderNav));
  hub.querySelectorAll('[data-service-provider-section]').forEach(button=>button.onclick=()=>openServiceProviderSection(button.dataset.serviceProviderSection));
  hub.querySelector('[data-hub-feature="Profile Settings"]').onclick=()=>openProfileSettingsForRole('service_provider');
  hub.querySelector('#serviceProviderHomeRefresh')?.addEventListener('click',()=>loadServiceProviderHome(hub,{force:true}));
  hub.querySelectorAll('[data-service-provider-home-retry]').forEach(button=>button.onclick=()=>loadServiceProviderHome(hub,{force:true}));
  setServiceProviderHubPanel(hub,serviceProviderHubPanel,{scroll:false});
  hub.classList.remove('hidden');
  if(serviceProviderHubPanel==='home')loadServiceProviderHome(hub).catch(()=>{});
}

function renderRoleHub(role) {
  if(role==='customer')return renderCustomerHub();
  if(role==='courier')return renderCourierHub();
  if(role==='service_provider')return renderServiceProviderHub();
  const meta = ROLE_META[role];
  const hub = document.getElementById('roleHub');
  if (!hub || !meta) return;
  document.getElementById('accountSettingsWorkspace')?.classList.add('hidden');
  const items=[...(HUBS[role]||[]),['⚙️','Profile Settings','Preferences, banking and tools for this profile','Profile Settings']];
  const tiles = items.map((item, index) => {
    const finance=role==='supplier'&&item[3]==='Finance & Accounting';
    return `<button class="hubTile ${item[3]==='Profile Settings'?'profileSettingsTile':finance?'businessAccountingTile':index === 3 && role === 'customer' ? 'accent' : ''}" type="button" data-hub-feature="${escapeHtml(item[3])}"${finance?' data-business-accounting-tile="true"':''}><span class="hubTileIcon">${item[0]}</span><strong>${escapeHtml(item[1])}</strong><small>${escapeHtml(item[2])}</small>${finance?'<span class="miniBadge">Business-scoped</span>':''}${role === 'courier' && item[1] === 'Eligibility' ? `<span class="miniBadge ${snapshot?.courier?.eligibility_status === 'approved' ? '' : 'pending'}">${escapeHtml(snapshot?.courier?.eligibility_status || 'not requested')}</span>` : ''}</button>`;
  }).join('');
  hub.innerHTML = `<div class="hubHero"><div class="hubEyebrow">${escapeHtml(meta.label)} profile</div><h1>${escapeHtml(meta.hero)}</h1><p>One identity, a dedicated workspace, and only the information this role needs.</p><span class="hubStatus">Profile selected</span></div><div class="hubSectionTitle"><h2>Your ${escapeHtml(meta.label)} workspace</h2><span>Philippines Edition</span></div><div class="hubGrid">${tiles}</div>`;
  hub.querySelectorAll('[data-hub-feature]').forEach(btn => btn.onclick = () => {
    const feature=btn.dataset.hubFeature;
    if(feature==='Profile Settings')return openProfileSettingsForRole(role);
    if(role==='supplier'&&feature==='Finance & Accounting'){
      if(window.BusinessLifeAccounting?.openSupplierAccounting)return window.BusinessLifeAccounting.openSupplierAccounting();
      return showToast('Finance & Accounting is still loading. Try again in a moment.');
    }
    if(role==='supplier'&&window.BusinessLifeSuppliers?.openSupplierWorkspace){
      return window.BusinessLifeSuppliers.openSupplierWorkspace(feature);
    }
    showToast(`${feature} is still loading. Try again in a moment.`);
  });
  hub.classList.remove('hidden');
}

function renderAccountHome(){
  perfRender('account_home');
  if(!snapshot?.account)return;
  activeSurface='account';
  hideFeatureWorkspaces();
  closeDrawer();
  hideMerchantWorkspace();
  appBackController.record({kind:'account-home'});
  const account=snapshot.account,hub=document.getElementById('roleHub');
  if(!hub)return;
  document.getElementById('accountSettingsWorkspace')?.classList.add('hidden');
  const profiles=ROLE_ORDER.filter(isEnabled).map(role=>{const meta=ROLE_META[role];return `<button class="hubTile accountHomeAction" type="button" data-account-role="${role}"><span class="hubTileIcon">${meta.icon}</span><span class="accountHomeActionCopy"><strong>${escapeHtml(meta.label)}</strong><small>${escapeHtml(meta.desc)}</small></span><span class="accountHomeOpen">Open profile ›</span></button>`}).join('');
  const admin=adminContext?.is_admin?`<section class="accountHomeSection accountAdminAccess"><div class="hubSectionTitle"><h2>Admin access</h2><span>Assigned separately</span></div><button class="hubTile accountHomeAction" id="accountAdminProfile" type="button"><span class="hubTileIcon">🛡️</span><span class="accountHomeActionCopy"><strong>${escapeHtml(ADMIN_RANK_LABELS[adminRank(highestAdminAssignment())]||'Admin Workspace')}</strong><small>Delegated administration — separate from your personal and commercial profiles</small></span><span class="accountHomeOpen">Open workspace ›</span></button></section>`:'';
  const country=countryMeta(account.country_code);
  const test=isCompanyTestAccount(account);
  hub.innerHTML=`<div class="hubHero accountHomeHero ${test?'companyTestHero':''}"><div class="hubEyebrow">${test?'COMPANY TEST ACCOUNT':'PERSON ACCOUNT'}</div><h1>${escapeHtml(account.display_name||'Your account')}</h1><div class="accountHomeIdentity"><span>${test?'🧪 '+escapeHtml(testAccountRoleLabel(account))+' · managed by '+escapeHtml(account.managed_by||'Business & Life'):country.flag+' '+escapeHtml(country.label)+' account'}</span>${identityLine(account.personal_id,accountIdentityLabel(account))}</div><span class="hubStatus">${test?'Controlled testing only':'Choose where you want to continue'}</span></div><div class="hubSectionTitle"><h2>${test?'Assigned active profile':'Your active profiles'}</h2><span>${test?escapeHtml(testAccountRoleLabel(account)):'You choose every time'}</span></div><div class="hubGrid accountProfileGrid">${profiles||`<p class="hubEmpty">No active ${test?'test ':''}profile yet. Open Account Settings to start onboarding.</p>`}</div>${admin}<section class="accountHomeSection accountSettingsAccess"><div class="hubSectionTitle"><h2>Account</h2><span>${test?'Company-managed':'Shared settings'}</span></div><button class="hubTile accountHomeAction profileSettingsTile" id="accountHomeSettings" type="button"><span class="hubTileIcon">⚙️</span><span class="accountHomeActionCopy"><strong>Account Settings</strong><small>${test?'Test identity, security and assigned-role onboarding':'Personal details, security, Money &amp; Banking and profile onboarding'}</small></span><span class="accountHomeOpen">Open settings ›</span></button><button class="hubTile accountHomeAction accountSignOutAction" id="accountHomeSignOut" type="button"><span class="hubTileIcon">↪</span><span class="accountHomeActionCopy"><strong>Sign out</strong><small>End the current session and return to the sign-in screen</small></span><span class="accountHomeOpen">Sign out ›</span></button></section>`;
  hub.querySelectorAll('[data-account-role]').forEach(button=>button.onclick=()=>enableOrSwitch(button.dataset.accountRole));
  hub.querySelector('#accountAdminProfile')?.addEventListener('click',beginAdminNavigation);
  hub.querySelector('#accountHomeSettings')?.addEventListener('click',()=>openAccountSettings());
  hub.querySelector('#accountHomeSignOut')?.addEventListener('click',event=>signOutCurrentAccount(event.currentTarget));
  bindCopyIds(hub);
  hub.classList.remove('hidden');
  renderTopAccount();
}

async function signOutCurrentAccount(button){
  if(button){button.disabled=true;button.setAttribute('aria-busy','true')}
  showToast('Signing out…');
  try{await profileApi('/api/auth/logout',{method:'POST',body:'{}'})}catch(_error){}
  window.ABLSession?.clearReadableSession();
  sessionStorage.removeItem('abl_flash');
  snapshot=null;profileFetchedAt=0;adminContext=null;adminContextFetchedAt=0;activeRole=null;activeSurface='account';
  window.location.replace('/');
}

function applyActiveRole() {
  activeRole = snapshot?.account?.active_role || null;
  renderTopAccount();
  hideFeatureWorkspaces();
  if (!activeRole){hideMerchantWorkspace();
    const hub=document.getElementById('roleHub'),account=snapshot?.account;
    if(hub&&account){
      const detailsReady=accountDetailsReady(account);
      const emailReady=Boolean(account.email_verified_at);
      const test=isCompanyTestAccount(account);
      hub.innerHTML=`<div class="hubHero ${test?'companyTestHero':''}"><div class="hubEyebrow">${test?'COMPANY TEST ACCOUNT':'PERSON ACCOUNT'}</div><h1>${test?`${escapeHtml(testAccountRoleLabel(account))} test account`:'Choose your first profile when ready.'}</h1><p>${test?'This identity is managed by Business & Life for controlled testing. It does not represent a person and does not need a personal phone or home address.':'Set up your account first. No Customer, Merchant, Supplier, Delivery or Local Services profile is active. You decide which onboarding to start.'}</p><span class="hubStatus">${test?'🧪':countryMeta(account.country_code).flag} ${escapeHtml(account.personal_id||'Account ID preparing')}</span></div><div class="hubSectionTitle"><h2>Before your first profile</h2><span>${detailsReady&&emailReady?'Ready to choose':'Setup required'}</span></div><div class="hubGrid"><div class="hubTile"><span class="hubTileIcon">${detailsReady?'✓':'1'}</span><strong>${test?'Test identity':'Personal details'}</strong><small>${test?'Company-managed; personal phone and address not required':detailsReady?'Name and home address completed':'Add your name and home address'}</small></div><div class="hubTile"><span class="hubTileIcon">${emailReady?'✓':'2'}</span><strong>Email verification</strong><small>${emailReady?'Email verified':'Open the verification message or request a new one'}</small></div><button class="hubTile profileSettingsTile" id="openFirstAccountSettings" type="button"><span class="hubTileIcon">⚙️</span><strong>Account Settings</strong><small>${test?'Open the assigned test role':'Complete setup and choose a profile to onboard'}</small></button></div>`;
      hub.classList.remove('hidden');hub.querySelector('#openFirstAccountSettings').onclick=()=>openAccountSettings();
    }return
  }
  if (activeRole === 'merchant') showMerchantWorkspace();
  else { hideMerchantWorkspace(); renderRoleHub(activeRole); }
}

function publishProfileState(){
  const detail={surface:activeSurface,activeRole:activeSurface==='profile'?activeRole:null,transitionTargetRole:activeSurface==='transition'?profileTransitionTarget:null,navigationEpoch,accountId:Number(snapshot?.account?.id)||null,snapshot};
  window.BusinessLifeProfileState=Object.freeze(detail);
  document.dispatchEvent(new CustomEvent('abl:profile-state',{detail}));
  // Profile activation may come from an async role-switch path, not showActiveWorkspace().
  if(activeSurface==='profile'&&activeRole&&FEATURE_WORKSPACE_IDS.every(id=>document.getElementById(id)?.classList.contains('hidden')!==false)){
    appBackController.record({kind:'profile-home',role:activeRole});
  }
}
async function refreshProfile(force=false) {
  if (!token()) return null;
  if(!force&&snapshot?.account&&profileFetchedAt&&Date.now()-profileFetchedAt<PROFILE_CACHE_MS)return snapshot;
  if(profileRefreshPromise)return profileRefreshPromise;
  const refreshNavigationEpoch=navigationEpoch;
  profileRefreshPromise=(async()=>{
    perfMark('profile_bootstrap_start');
    const bootstrap = await profileApi('/api/session/bootstrap');
    perfMark('profile_bootstrap_end');
    if(refreshNavigationEpoch!==navigationEpoch)return bootstrap.profile;
    snapshot = bootstrap.profile;
    adminContext = bootstrap.admin?.is_admin ? bootstrap.admin : null;
    adminContextFetchedAt=Date.now();
    profileFetchedAt=Date.now();
    activeRole = snapshot.account?.active_role || null;
    ensureShellChrome();
    const accountSettingsWorkspace=document.getElementById('accountSettingsWorkspace');
    const accountSettingsVisible=Boolean(accountSettingsWorkspace&&!accountSettingsWorkspace.classList.contains('hidden'));
    if(accountSettingsVisible)renderAccountSettings(accountSettingsView);else renderAccountHome();
    perfMark('account_home_rendered');
    const params=new URLSearchParams(location.search),requested=params.get('account_settings');
    if(['home','personal','security','profiles'].includes(requested)){
      params.delete('account_settings');
      history.replaceState({},'',location.pathname+(params.toString()?'?'+params.toString():'')+location.hash);
      openAccountSettings(requested);
    }
    publishProfileState();
    perfMark('profile_state_published');
    perfMark('account_home_settled');
    return snapshot;
  })();
  try{return await profileRefreshPromise}
  finally{profileRefreshPromise=null}
}

function onShellVisibility() {
  const shell = document.getElementById('shell');
  if (!shell) return;
  if (!shell.classList.contains('hidden') && token()) refreshProfile().catch(err => console.warn('Profile shell:', err.message));
  if (shell.classList.contains('hidden')) closeDrawer();
}

async function boot() {
  await (window.ABLSession?.ready||Promise.resolve());
  perfMark('shell_boot_start');
  if (!ensureShellChrome()) return setTimeout(boot, 80);
  ensureAppBackChrome();
  bindMerchantBackNavigation();
  document.addEventListener('abl:profile-state',()=>appBackController.syncContext());
  document.addEventListener('abl:auth-expired',()=>appBackController.syncContext());
  document.addEventListener('abl:business-workspace-changed',()=>appBackController.invalidate());
  perfMark('shell_chrome_ready');
  hideMerchantWorkspace();
  const shell = document.getElementById('shell');
  if (shell) new MutationObserver(onShellVisibility).observe(shell, { attributes: true, attributeFilter: ['class'] });
  if (token()) {
    refreshProfile().catch(() => {});
  }
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closeDrawer(); });
  document.addEventListener('abl:profile-state',e=>{if(e.detail?.activeRole!=='customer')invalidateCustomerHome();if(e.detail?.activeRole!=='service_provider')invalidateServiceProviderHome()},{passive:true});
}
boot();
