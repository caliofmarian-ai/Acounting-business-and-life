(()=>{
const token=()=>window.ABLSession?.authenticated()?'cookie-session':'';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
async function api(path,options={}){const headers={'Content-Type':'application/json',...(options.headers||{})};const r=await fetch(path,{...options,headers});const data=await r.json().catch(()=>({}));if(!r.ok)throw new Error(data.error||`Request failed (${r.status})`);return data}
let notificationPanel={rows:[],prefs:null},pollTimer=null,currentNotificationAudio=null;
let foregroundVoiceReady=false,foregroundVoiceToken='',lastForegroundEventId=null,foregroundSoundEnabled=true,audioUserInteracted=false;

// Locale writes belong to one browser session. The readable CSRF value is an
// in-memory identity boundary only; never log it or persist it as application data.
let notificationSession=null,notificationViewEpoch=0,notificationReadEpoch=0,notificationNavigationKey=null;
const notificationSessionKey=()=>token()?String(window.ABLSession?.csrfToken?.()||''):'';
function notificationNavigation(){const state=window.BusinessLifeProfileState||{};return JSON.stringify([state.accountId||null,state.surface||'',state.activeRole||'',state.navigationEpoch??null])}
function reconcileNotificationNavigation(){
  reconcileNotificationSession();
  const current=notificationNavigation();
  if(notificationNavigationKey!==null&&current!==notificationNavigationKey)closeNotifications();
  notificationNavigationKey=current;
}
function reconcileNotificationSession(){
  const key=notificationSessionKey();
  if(!notificationSession||notificationSession.key!==key){
    const previous=notificationSession;
    notificationSession={key,intent:0,tail:null,latestTask:null,desired:null,error:''};
    ++notificationViewEpoch;++notificationReadEpoch;
    notificationPanel={rows:[],prefs:null};
    if(previous){
      document.getElementById('notificationBackdrop')?.classList.add('hidden');
      document.getElementById('notificationBody')?.replaceChildren();
      document.body.style.overflow='';
    }
  }
  return notificationSession;
}
function notificationViewContext(){return{session:reconcileNotificationSession(),view:notificationViewEpoch}}
function sameNotificationSession(session){return reconcileNotificationSession()===session&&Boolean(session.key)}
function sameNotificationView(context){return sameNotificationSession(context.session)&&context.view===notificationViewEpoch}
function startNotificationView(){reconcileNotificationSession();notificationNavigationKey=notificationNavigation();++notificationViewEpoch;++notificationReadEpoch}
async function waitForNotificationLocale(context){
  let waited=null;
  while(sameNotificationView(context)&&context.session.latestTask&&context.session.latestTask!==waited){
    waited=context.session.latestTask;
    await waited;
  }
  return sameNotificationView(context);
}
function currentNotificationRead(context,read,intent){
  return sameNotificationView(context)&&read===notificationReadEpoch&&intent===context.session.intent;
}
function renderNotificationLocaleState(){
  const state=reconcileNotificationSession(),select=document.getElementById('notificationLocale');
  if(!select)return;
  const locale=state.desired||notificationPanel.prefs?.preferred_locale||'en-PH';
  select.value=locale;
  const label=document.getElementById('notificationLocaleLabel');
  if(label)label.textContent=locale==='fil-PH'?'Filipino / Tagalog':'English';
  const message=document.getElementById('notificationLocaleStatus');
  if(message)message.textContent=state.error||(state.desired?'Saving language…':'');
  const retry=document.getElementById('notificationLocaleRetry');
  if(retry)retry.hidden=!(state.error&&state.desired);
  select.setAttribute('aria-busy',state.desired&&!state.error?'true':'false');
}
function bindNotificationLocaleControls(){
  const context=notificationViewContext();
  document.getElementById('notificationLocale').onchange=e=>sameNotificationView(context)?saveNotificationLocale(e.target.value):Promise.resolve(false);
  document.getElementById('notificationLocaleRetry').onclick=()=>sameNotificationView(context)?saveNotificationLocale(context.session.desired):Promise.resolve(false);
  renderNotificationLocaleState();
}
function saveNotificationLocale(locale){
  if(!['en-PH','fil-PH'].includes(locale))return Promise.resolve(false);
  const context=notificationViewContext(),state=context.session;
  if(!state.key)return Promise.resolve(false);
  const intent=++state.intent;
  state.desired=locale;state.error='';++notificationReadEpoch;
  renderNotificationLocaleState();
  const dispatch=()=>{
    if(!sameNotificationSession(state))return null;
    return api('/api/notifications/locale',{method:'PUT',body:JSON.stringify({locale})});
  };
  // A failed earlier write must not discard a later explicit choice. Do not
  // skip a choice equal to the old snapshot: an earlier write may still change it.
  // This orders this client's completed requests, not other devices or a server
  // operation whose completion is unknown after a lost network connection.
  const request=state.tail?state.tail.then(dispatch,dispatch):dispatch();
  state.tail=Promise.resolve(request);
  const write=state.tail;
  write.finally(()=>{if(state.tail===write)state.tail=null}).catch(()=>{});
  const task=(async()=>{
    try{
      const saved=await write;
      if(!sameNotificationSession(state)||intent!==state.intent)return false;
      if(saved?.ok!==true||saved.preferred_locale!==locale)throw new Error('Locale acknowledgement mismatch');
      const refreshed=await api('/api/notifications/preferences');
      if(!sameNotificationSession(state)||intent!==state.intent)return false;
      if(refreshed?.preferred_locale!==locale)throw new Error('Locale readback mismatch');
      notificationPanel.prefs=refreshed;state.desired=null;state.error='';
      if(sameNotificationView(context)){
        renderSettings(refreshed);
        document.getElementById('notificationBody')?.removeAttribute('aria-busy');
        toast('Notification language updated.');
      }
      return true;
    }catch{
      if(sameNotificationSession(state)&&intent===state.intent){
        state.error='Language change was not confirmed. Your selection is kept; try again.';
        if(sameNotificationView(context))renderNotificationLocaleState();
      }
      return false;
    }
  })();
  state.latestTask=task;
  task.finally(()=>{if(state.latestTask===task)state.latestTask=null}).catch(()=>{});
  return task;
}

function toast(msg){let n=document.getElementById('notificationToast');if(!n){n=document.createElement('div');n.id='notificationToast';n.className='notificationToast';document.body.appendChild(n)}n.textContent=msg;n.classList.add('show');setTimeout(()=>n.classList.remove('show'),2600)}
function ensureNotificationUi(){
  if(!document.getElementById('notificationBackdrop')){const wrap=document.createElement('div');wrap.id='notificationBackdrop';wrap.className='notificationBackdrop hidden';wrap.innerHTML=`<section class="notificationSheet" role="dialog" aria-modal="true"><header><div class="notificationBrand"><small>CALIOF</small><h2>Notifications</h2><span>Business & Life</span></div><button class="notificationClose" type="button">×</button></header><div id="notificationBody"></div></section>`;document.body.appendChild(wrap);wrap.querySelector('.notificationClose').onclick=closeNotifications;wrap.addEventListener('click',e=>{if(e.target===wrap)closeNotifications()})}
  addBell();
}
function addBell(){
  const top=document.querySelector('.topActions');if(!top||!token())return;
  let b=document.getElementById('notificationBell');
  if(!b){
    b=document.createElement('button');b.id='notificationBell';b.className='notificationBell';b.type='button';
    b.innerHTML='<span aria-hidden="true">🔔</span><b id="notificationBadge" class="hidden">0</b>';
    b.setAttribute('aria-label','Notifications');
    const online=document.getElementById('onlineState');
    if(online?.parentElement===top)top.insertBefore(b,online);else top.prepend(b);
  }
  if(!b.querySelector('#notificationBadge'))b.insertAdjacentHTML('beforeend','<b id="notificationBadge" class="hidden">0</b>');
  b.onclick=openNotifications;
}
async function refreshUnread(){if(!token())return;try{addBell();const x=await api('/api/notifications/unread-count?threaded=all');const badge=document.getElementById('notificationBadge');if(!badge)return;badge.textContent=String(x.unread||0);badge.classList.toggle('hidden',!x.unread)}catch{}}
function closeNotifications(){++notificationViewEpoch;++notificationReadEpoch;document.getElementById('notificationBackdrop')?.classList.add('hidden');document.body.style.overflow=''}
async function openNotifications(){startNotificationView();ensureNotificationUi();document.getElementById('notificationBackdrop').classList.remove('hidden');document.body.style.overflow='hidden';await renderNotificationCenter()}
async function renderNotificationSettingsOnly(){
  const context=notificationViewContext();
  if(!await waitForNotificationLocale(context))return;
  const read=++notificationReadEpoch,intent=context.session.intent;
  const body=document.getElementById('notificationBody');
  if(!body)return;
  if(!body.children.length)body.innerHTML='<div class="notificationLoading">Loading settings…</div>';
  body.setAttribute('aria-busy','true');
  try{
    const prefs=await api('/api/notifications/preferences');
    if(!currentNotificationRead(context,read,intent))return;
    notificationPanel={rows:Array.isArray(notificationPanel?.rows)?notificationPanel.rows:[],prefs};
    body.innerHTML=`
      <div class="notificationTabs"><button data-ntab="inbox">Inbox</button><button class="active" data-ntab="settings">Settings</button></div>
      <section id="notificationInbox" class="hidden"></section>
      <section id="notificationSettings"></section>`;
    const inboxTab=document.querySelector('[data-ntab="inbox"]');
    const settingsTab=document.querySelector('[data-ntab="settings"]');
    if(inboxTab)inboxTab.onclick=()=>renderNotificationCenter();
    if(settingsTab)settingsTab.onclick=()=>switchNotificationTab('settings',settingsTab);
    renderSettings(prefs);
  }catch(e){if(currentNotificationRead(context,read,intent))body.innerHTML=`<div class="notificationEmpty">${esc(e.message)}</div>`}
  finally{if(sameNotificationView(context)&&read===notificationReadEpoch)body.removeAttribute('aria-busy')}
}
async function openNotificationSettings(){
  startNotificationView();
  ensureNotificationUi();
  document.getElementById('notificationBackdrop').classList.remove('hidden');
  document.body.style.overflow='hidden';
  await renderNotificationSettingsOnly();
}
function iconFor(code){if(code.startsWith('order.'))return'🛍️';if(code.startsWith('delivery.'))return'🛵';if(code.startsWith('procurement.')||code.startsWith('supplier.'))return'📦';if(code.startsWith('inventory.'))return'📋';if(code.startsWith('service.'))return'🧰';if(code.startsWith('support.'))return'💬';if(code.startsWith('incident.'))return'🛡️';if(code.startsWith('profile.'))return'👤';return'🔔'}
function timeAgo(value){const ms=Date.now()-new Date(value).getTime(),m=Math.floor(ms/60000);if(m<1)return'now';if(m<60)return`${m}m`;const h=Math.floor(m/60);if(h<24)return`${h}h`;return`${Math.floor(h/24)}d`}
const NOTIFICATION_ROLE_LABELS={customer:'Customer',merchant:'Merchant',supplier:'Supplier',courier:'Courier',delivery:'Courier',service_provider:'Local Services',admin:'Admin'};
function notificationRoleLabel(role=''){return NOTIFICATION_ROLE_LABELS[String(role||'').toLowerCase()]||'Account'}
function notificationRoleClass(role=''){const key=String(role||'account').toLowerCase().replace(/[^a-z0-9_-]/g,'');return 'role-'+(key||'account')}
function notificationTopic(code=''){const x=String(code||'');if(x.startsWith('order.'))return'Order';if(x.startsWith('delivery.'))return'Delivery';if(x.startsWith('procurement.'))return'Purchase order';if(x.startsWith('supplier.'))return'Supplier';if(x.startsWith('inventory.'))return'Inventory';if(x.startsWith('service.'))return'Local Services';if(x.startsWith('support.'))return'Support';if(x.startsWith('incident.'))return'Incident';if(x.startsWith('profile.'))return'Profile';if(x.startsWith('auth.')||x.startsWith('security.'))return'Security';if(x.startsWith('legal.'))return'Legal';return'Update'}
function needsNotificationAction(n){const family=String(n?.attention?.family||n?.attention?.attention_family||'').toLowerCase();return ['action','urgent','warning'].includes(family)||['high','urgent'].includes(String(n?.priority||'').toLowerCase())}
function effectiveCategoryPreference(p,cat){const x=(p?.preferences||[]).find(v=>v.category===cat&&v.profile_role==='');const marketing=cat==='marketing';return x?{in_app:Boolean(x.in_app_enabled),email:Boolean(x.email_enabled),push:Boolean(x.push_enabled)}:{in_app:!marketing,email:false,push:!marketing}}
const QUICK_NOTIFICATION_MODES={
  recommended:cat=>({in_app:cat!=='marketing',email:false,push:cat!=='marketing'}),
  essential:cat=>({in_app:['security','legal','support','compliance'].includes(cat),email:false,push:['security','legal','support','compliance'].includes(cat)})
};
function sameModePreference(a,b){return a.in_app===b.in_app&&a.email===b.email&&a.push===b.push}
function detectNotificationMode(p){const cats=p?.categories||[];if(cats.length&&cats.every(cat=>sameModePreference(effectiveCategoryPreference(p,cat),QUICK_NOTIFICATION_MODES.recommended(cat))))return'recommended';if(cats.length&&cats.every(cat=>sameModePreference(effectiveCategoryPreference(p,cat),QUICK_NOTIFICATION_MODES.essential(cat))))return'essential';return'custom'}
async function renderNotificationCenter(){
  const context=notificationViewContext();
  if(!await waitForNotificationLocale(context))return;
  const read=++notificationReadEpoch,intent=context.session.intent;
  const body=document.getElementById('notificationBody');if(!body)return;
  if(!body.children.length)body.innerHTML='<div class="notificationLoading">Loading…</div>';
  body.setAttribute('aria-busy','true');
  try{
    const [rows,prefs]=await Promise.all([api('/api/notifications?limit=80&threaded=all'),api('/api/notifications/preferences')]);
    if(!currentNotificationRead(context,read,intent))return;
    notificationPanel={rows,prefs};
    const unreadCount=rows.filter(x=>Number(x.unread_count??(!x.read_at?1:0))>0).length;
    const actionCount=rows.filter(x=>Number(x.unread_count??(!x.read_at?1:0))>0&&needsNotificationAction(x)).length;
    body.innerHTML=`
      <div class="notificationTabs"><button class="active" data-ntab="inbox">Inbox <span>${unreadCount}</span></button><button data-ntab="settings">Settings</button></div>
      <section id="notificationInbox">
        <div class="notificationSummary"><span><strong>${unreadCount} unread</strong><small>${actionCount?`${actionCount} need attention`:'You are caught up on important actions.'}</small></span><button id="markAllRead" type="button">Mark all read</button></div>
        <div class="notificationToolbar"><button id="refreshNotifications" type="button">Refresh</button></div>
        <div id="notificationList" class="notificationList"></div>
      </section>
      <section id="notificationSettings" class="hidden"></section>`;
    document.querySelectorAll('[data-ntab]').forEach(b=>b.onclick=()=>switchNotificationTab(b.dataset.ntab,b));
    document.getElementById('markAllRead').onclick=async()=>{await api('/api/notifications/read-all',{method:'POST',body:'{}'});await renderNotificationCenter();await refreshUnread()};
    document.getElementById('refreshNotifications').onclick=renderNotificationCenter;
    renderNotificationList(rows);renderSettings(prefs);
  }catch(e){if(currentNotificationRead(context,read,intent))body.innerHTML=`<div class="notificationEmpty">${esc(e.message)}</div>`}
  finally{if(sameNotificationView(context)&&read===notificationReadEpoch)body.removeAttribute('aria-busy')}
}
function renderNotificationList(rows){
  const box=document.getElementById('notificationList');if(!box)return;
  if(!rows.length){box.innerHTML='<div class="notificationEmpty">No notifications yet.</div>';return}
  box.innerHTML=rows.map(n=>`<article class="notificationCard ${Number(n.unread_count??(!n.read_at?1:0))>0?'unread':'read'} ${notificationRoleClass(n.role_hint)}" data-notification="${n.recipient_id}">
    <div class="notificationIcon">${iconFor(n.event_code)}</div>
    <div class="notificationCopy">
      <div class="notificationMeta"><span class="notificationRole">${esc(notificationRoleLabel(n.role_hint))}</span><span class="notificationTopic">${esc(notificationTopic(n.event_code))}</span><time>${timeAgo(n.created_at)}</time></div>
      <strong class="notificationTitle">${esc(n.title)}</strong>
      <p>${esc(n.body)}</p>
      <small class="notificationState">${Number(n.thread_count||1)>1?`${Number(n.thread_count)} updates · ${Number(n.unread_count||0)} unread · `:''}${esc(n.priority==='urgent'?'Urgent':n.priority==='high'?'Important':'Update')}</small>
    </div>
    <button class="notificationDismiss" data-dismiss="${n.recipient_id}" type="button" aria-label="Dismiss">×</button>
  </article>`).join('');
  box.querySelectorAll('[data-notification]').forEach(card=>card.onclick=async e=>{if(e.target.closest('[data-dismiss]'))return;const id=Number(card.dataset.notification),n=rows.find(x=>Number(x.recipient_id)===id);if(card.classList.contains('unread')){await api(`/api/notifications/${id}/read`,{method:'PATCH',body:JSON.stringify({threaded:true})}).catch(()=>{});card.classList.remove('unread');card.classList.add('read');await refreshUnread()}if(n?.data_json?.action==='manage_profiles'){closeNotifications();window.BusinessLifeShell?.openAccountSettings?.('profiles');return}if(n?.data_json?.action==='open_inventory'||n?.entity_type==='inventory_item'||n?.entity_type==='inventory_lot'){closeNotifications();try{const inventoryId=Number(n?.data_json?.inventory_id||(n?.entity_type==='inventory_item'?n.entity_id:0))||null,lotId=Number(n?.data_json?.lot_id||(n?.entity_type==='inventory_lot'?n.entity_id:0))||null;if(window.BusinessLifeInventory?.openNotificationContext)await window.BusinessLifeInventory.openNotificationContext({inventoryId,lotId});else{const q=new URLSearchParams();if(inventoryId)q.set('inventory_id',inventoryId);if(lotId)q.set('inventory_lot',lotId);window.location.assign('/?'+q.toString())}}catch(err){toast(err.message||'Could not open Inventory.')}return}if(n?.event_code==='delivery.offer_received'||n?.entity_type==='delivery_offer'){closeNotifications();try{if(!window.BusinessLifeDelivery?.openCourierWorkspace)await import('/delivery-ui.js');await window.BusinessLifeDelivery?.openCourierWorkspace?.('Deliveries')}catch(err){toast(err.message||'Could not open delivery offers.')}return}if(n?.entity_type==='profile_application'&&n.entity_id){const applicationId=Number(n.entity_id),adminNotification=String(n.role_hint||'').toLowerCase()==='admin';closeNotifications();try{if(adminNotification){if(window.BusinessLifeAdminConsole?.openProfileApplication)await window.BusinessLifeAdminConsole.openProfileApplication(applicationId);else window.location.assign('/admin?application='+encodeURIComponent(applicationId))}else{if(window.BusinessLifeProfileGovernance?.openApplicationById)await window.BusinessLifeProfileGovernance.openApplicationById(applicationId);else window.location.assign('/?profile_application='+encodeURIComponent(applicationId))}}catch(err){toast(err.message||'Could not open this profile application.')}return}if(n?.entity_type==='support_ticket'&&n.entity_id){const ticketId=Number(n.entity_id);try{closeNotifications();if(window.BusinessLifeAdminConsole?.openSupportTicket)await window.BusinessLifeAdminConsole.openSupportTicket(ticketId);else if(window.BusinessLifeFeatureLoader?.openSupportTicket)await window.BusinessLifeFeatureLoader.openSupportTicket(ticketId);else if(window.BusinessLifeAdminOps?.openTicket)await window.BusinessLifeAdminOps.openTicket(ticketId);else{window.__ABL_LAZY_FEATURES__=true;await import('/admin-operations-ui.js');await window.BusinessLifeAdminOps.openTicket(ticketId)}}catch(err){toast(err.message||'Could not open this support ticket.')}}});
  box.querySelectorAll('[data-dismiss]').forEach(b=>b.onclick=async e=>{e.stopPropagation();await api(`/api/notifications/${b.dataset.dismiss}?threaded=all`,{method:'DELETE'});b.closest('.notificationCard')?.remove();await refreshUnread()});
}
function switchNotificationTab(tab,btn){++notificationViewEpoch;++notificationReadEpoch;document.querySelectorAll('[data-ntab]').forEach(x=>x.classList.toggle('active',x===btn));document.getElementById('notificationInbox').classList.toggle('hidden',tab!=='inbox');document.getElementById('notificationSettings').classList.toggle('hidden',tab!=='settings');if(tab==='settings'&&notificationPanel.prefs)renderSettings(notificationPanel.prefs)}
function prefFor(category){return notificationPanel?.prefs?.preferences?.find(x=>x.category===category&&x.profile_role==='')||null}
function renderSettings(p){
  const box=document.getElementById('notificationSettings');if(!box)return;
  const labels={operational:'Orders, delivery & business',security:'Security & account',legal:'Legal notices',support:'Support & incidents',compliance:'Compliance',marketing:'Offers & marketing'};
  const attention=p.attention_preferences||{sound_enabled:true,vibration_enabled:true,important_alerts_enabled:true};
  const soundVariants=p.sound_variants||[];
  const soundSlots=p.sound_slots||[];
  const soundPreferences=p.sound_preferences||{};
  const voiceTranscripts=p.voice_transcripts||{};
  const localizedVoiceTranscripts=p.planned_voice_transcripts||{};
  const localizedVariants=new Set((p.localized_voice_variants?.[p.preferred_locale]||[]).map(Number));
  const selectedVoiceVariant=slotId=>Number(soundPreferences[slotId]||p.default_sound_variant||2);
  const voiceTranscript=(slotId,variant)=>{
    const id=Number(variant);
    if(p.preferred_locale==='fil-PH'&&localizedVariants.has(id))return localizedVoiceTranscripts?.[slotId]?.[id]||'';
    return voiceTranscripts?.[slotId]?.[id]||'';
  };
  const voiceLabel=variant=>soundVariants.find(v=>Number(v.id)===Number(variant))?.label||`Set ${variant}`;
  const hasPartialLocalization=p.preferred_locale==='fil-PH'&&localizedVariants.size>0;
  const channelState=(x,marketing)=>{
    const inapp=x?x.in_app_enabled:!marketing,email=x?x.email_enabled:false,push=x?x.push_enabled:!marketing;
    const active=[inapp?'In-app':'',email?'Email':'',push?'Push':''].filter(Boolean);
    return active.length?active.join(' • '):'Off';
  };
  box.innerHTML=`
    <div class="settingsIntro">
      <strong>Notification settings</strong>
      <small>Open only the section you want to change.</small>
    </div>

    <div class="notificationModeCard">
      <span><strong>Quick mode</strong><small>Start simple. Custom changes stay available below.</small></span>
      <div class="notificationModeChoices">
        <button type="button" data-notification-mode="recommended" class="${detectNotificationMode(p)==='recommended'?'active':''}">Recommended</button>
        <button type="button" data-notification-mode="essential" class="${detectNotificationMode(p)==='essential'?'active':''}">Essential only</button>
        <button type="button" data-notification-mode="custom" class="${detectNotificationMode(p)==='custom'?'active':''}">Custom</button>
      </div>
    </div>

    <details class="notificationSettingsGroup">
      <summary><span><strong>Language</strong><small>Language used for notification text and supported voices.</small></span><b id="notificationLocaleLabel">${p.preferred_locale==='fil-PH'?'Filipino / Tagalog':'English'}</b></summary>
      <div class="notificationSettingsGroupBody">
        <label class="compactSettingLabel">Notification language<select id="notificationLocale"><option value="en-PH" ${p.preferred_locale==='en-PH'?'selected':''}>English (Philippines)</option><option value="fil-PH" ${p.preferred_locale==='fil-PH'?'selected':''}>Filipino / Tagalog</option></select></label>
        <small id="notificationLocaleStatus" role="status" aria-live="polite"></small>
        <button id="notificationLocaleRetry" type="button" hidden>Try language change again</button>
      </div>
    </details>

    <details class="notificationSettingsGroup">
      <summary><span><strong>Sound, vibration & important alerts</strong><small>Choose how strongly Business & Life gets your attention.</small></span><b>${attention.sound_enabled?'Sound on':'Sound off'}</b></summary>
      <div class="notificationSettingsGroupBody">
        <div class="preferenceGrid">
          <div class="preferenceRow"><div><strong>Sounds</strong><small>Branded sounds while the app is open.</small></div><label><input id="notificationSounds" type="checkbox" ${attention.sound_enabled?'checked':''}> On</label></div>
          <div class="preferenceRow"><div><strong>Vibration</strong><small>Use supported vibration patterns for push alerts.</small></div><label><input id="notificationVibration" type="checkbox" ${attention.vibration_enabled?'checked':''}> On</label></div>
          <div class="preferenceRow"><div><strong>Important alerts</strong><small>Keep urgent alerts more prominent when the browser supports it.</small></div><label><input id="notificationImportantAlerts" type="checkbox" ${attention.important_alerts_enabled?'checked':''}> On</label></div>
        </div>
        <small class="settingsFootnote">Background push sound is still controlled by your phone/browser.</small>
      </div>
    </details>

    <details class="notificationSettingsGroup notificationVoiceGroup">
      <summary><span><strong>Notification voice</strong><small>Set 2 is the Business & Life default. Open a notification type only if you want to change it.</small></span><b>${soundSlots.length} types</b></summary>
      <div class="notificationSettingsGroupBody">
        ${hasPartialLocalization?'<div class="voiceLocaleNotice">Set 2 speaks Filipino / Tagalog. Set 1 and Set 3 remain in English.</div>':''}
        <div class="voiceAccordionList">
          ${soundSlots.map(slot=>{const selected=selectedVoiceVariant(slot.id);return`
            <details class="voiceSettingAccordion">
              <summary>
                <span><strong>${esc(slot.label)}</strong><small>${esc(slot.description||'')}</small></span>
                <b>${esc(voiceLabel(selected))}</b>
              </summary>
              <div class="voiceSettingBody">
                <small class="voiceTranscript" data-voice-transcript="${esc(slot.id)}">“${esc(voiceTranscript(slot.id,selected))}”</small>
                <div class="soundChoiceControls">
                  <select data-sound-slot="${esc(slot.id)}" aria-label="${esc(slot.label)} voice">${soundVariants.map(v=>`<option value="${v.id}" ${selected===Number(v.id)?'selected':''}>${esc(v.label)}${v.isDefault?' (default)':''}</option>`).join('')}</select>
                  <button type="button" class="soundPreviewButton" data-preview-sound="${esc(slot.id)}" ${p.audio_configured?'':'disabled'}>▶ Listen</button>
                </div>
              </div>
            </details>`}).join('')}
        </div>
      </div>
    </details>

    <details class="notificationSettingsGroup">
      <summary><span><strong>Notification channels</strong><small>Control in-app, email and push by category.</small></span><b>${(p.categories||[]).length} categories</b></summary>
      <div class="notificationSettingsGroupBody">
        <div class="webPushCompact">
          <span><strong>Web Push</strong><small>Receive important updates even when the app is not open.</small></span>
          <button id="enablePush" type="button">${p.push_configured?'Enable push':'Push not configured'}</button>
        </div>
        <div class="preferenceGrid compactChannelList">
          ${(p.categories||[]).map(cat=>{const x=prefFor(cat),marketing=cat==='marketing',security=cat==='security';const inapp=x?x.in_app_enabled:!marketing,email=x?x.email_enabled:false,push=x?x.push_enabled:!marketing;return`
            <details class="preferenceRow preferenceAccordion" data-category="${cat}">
              <summary><span><strong>${labels[cat]||cat}</strong><small>${security?'Required security notices remain available in-app.':'Open to choose channels.'}</small></span><b>${channelState(x,marketing)}</b></summary>
              <div class="preferenceAccordionBody">
                <label><input type="checkbox" data-channel="in_app" ${inapp?'checked':''} ${security?'disabled':''}> In-app</label>
                <label><input type="checkbox" data-channel="email" ${email?'checked':''}> Email</label>
                <label><input type="checkbox" data-channel="push" ${push?'checked':''}> Push</label>
              </div>
            </details>`}).join('')}
        </div>
      </div>
    </details>`;

  box.querySelectorAll('[data-notification-mode]').forEach(button=>button.onclick=applyQuickNotificationMode);
  bindNotificationLocaleControls();
  document.getElementById('enablePush').onclick=enablePush;
  for(const id of ['notificationSounds','notificationVibration','notificationImportantAlerts'])document.getElementById(id).onchange=saveAttentionPreferences;
  box.querySelectorAll('[data-sound-slot]').forEach(select=>select.onchange=saveSoundPreference);
  box.querySelectorAll('[data-preview-sound]').forEach(button=>button.onclick=previewNotificationVoice);
  box.querySelectorAll('.preferenceRow[data-category] input').forEach(input=>input.onchange=savePreferenceRow);
}
async function applyQuickNotificationMode(e){
  const mode=e.currentTarget.dataset.notificationMode;
  if(mode==='custom'){toast('Open a section below to customize notifications.');return}
  const preset=QUICK_NOTIFICATION_MODES[mode];if(!preset)return;
  const context=notificationViewContext();
  const buttons=[...document.querySelectorAll('[data-notification-mode]')];buttons.forEach(b=>b.disabled=true);
  try{
    const prefs=notificationPanel?.prefs||{};
    await Promise.all((prefs.categories||[]).map(cat=>{const v=preset(cat);return api('/api/notifications/preferences',{method:'PUT',body:JSON.stringify({category:cat,profile_role:'',in_app_enabled:cat==='security'?true:v.in_app,email_enabled:v.email,push_enabled:v.push})})}));
    if(!await waitForNotificationLocale(context))return;
    const read=++notificationReadEpoch,intent=context.session.intent;
    const refreshed=await api('/api/notifications/preferences');
    if(!currentNotificationRead(context,read,intent))return;
    notificationPanel.prefs=refreshed;renderSettings(refreshed);
    document.getElementById('notificationBody')?.removeAttribute('aria-busy');
    toast(mode==='recommended'?'Recommended notifications restored.':'Essential-only notifications applied.');
  }catch(err){if(sameNotificationView(context)){toast(err.message||'Could not update notification mode.');await renderNotificationCenter()}}
  finally{buttons.forEach(b=>b.disabled=false)}
}
async function saveAttentionPreferences(){
  try{
    const soundEnabled=Boolean(document.getElementById('notificationSounds')?.checked);
    await api('/api/notifications/attention-preferences',{method:'PUT',body:JSON.stringify({
      sound_enabled:soundEnabled,
      vibration_enabled:Boolean(document.getElementById('notificationVibration')?.checked),
      important_alerts_enabled:Boolean(document.getElementById('notificationImportantAlerts')?.checked)
    })});
    foregroundSoundEnabled=soundEnabled;
    toast('Attention settings saved.');
  }catch(err){toast(err.message);await renderNotificationCenter()}
}
async function notificationAudioUrl(soundSlot,variant){
  const params=new URLSearchParams({sound_slot:String(soundSlot||''),variant:String(Number(variant)||2)});
  return api(`/api/notifications/audio-url?${params.toString()}`);
}
async function playNotificationVoice(soundSlot,variant,{quiet=false}={}){
  if(!soundSlot)return false;
  try{
    const data=await notificationAudioUrl(soundSlot,variant);
    currentNotificationAudio?.pause?.();
    const audio=new Audio(data.url);
    audio.preload='auto';
    currentNotificationAudio=audio;
    await audio.play();
    return true;
  }catch(err){
    if(!quiet)toast(err.message||'Could not play this notification voice.');
    return false;
  }
}
async function previewNotificationVoice(e){
  audioUserInteracted=true;
  const button=e.currentTarget,soundSlot=button.dataset.previewSound;
  const select=document.querySelector(`[data-sound-slot="${soundSlot}"]`);
  if(!select)return;
  const old=button.textContent;button.disabled=true;button.textContent='Playing…';
  try{await playNotificationVoice(soundSlot,Number(select.value));}
  finally{button.disabled=false;button.textContent=old}
}
function updateVoiceTranscript(soundSlot,variant){
  const prefs=notificationPanel?.prefs||{};
  const id=Number(variant);
  const localized=new Set((prefs.localized_voice_variants?.[prefs.preferred_locale]||[]).map(Number));
  const spoken=prefs.preferred_locale==='fil-PH'&&localized.has(id)
    ?prefs.planned_voice_transcripts?.[soundSlot]?.[id]||''
    :prefs.voice_transcripts?.[soundSlot]?.[id]||'';
  const spokenEl=document.querySelector(`[data-voice-transcript="${soundSlot}"]`);
  if(spokenEl)spokenEl.textContent=`“${spoken}”`;
}
async function saveSoundPreference(e){
  const soundSlot=e.target.dataset.soundSlot,variant=Number(e.target.value);
  updateVoiceTranscript(soundSlot,variant);
  try{
    await api('/api/notifications/sound-preference',{method:'PUT',body:JSON.stringify({sound_slot:soundSlot,variant})});
    if(notificationPanel?.prefs?.sound_preferences)notificationPanel.prefs.sound_preferences[soundSlot]=variant;
    const label=notificationPanel?.prefs?.sound_variants?.find(v=>Number(v.id)===variant)?.label||`Set ${variant}`;
    const badge=e.target.closest('.voiceSettingAccordion')?.querySelector('summary>b');
    if(badge)badge.textContent=label;
    toast('Notification voice saved.');
  }catch(err){toast(err.message);await renderNotificationCenter()}
}
async function savePreferenceRow(e){
  const row=e.target.closest('.preferenceRow'),cat=row.dataset.category;
  const value=ch=>Boolean(row.querySelector(`[data-channel="${ch}"]`)?.checked);
  try{
    await api('/api/notifications/preferences',{method:'PUT',body:JSON.stringify({category:cat,profile_role:'',in_app_enabled:value('in_app'),email_enabled:value('email'),push_enabled:value('push')})});
    const active=[value('in_app')?'In-app':'',value('email')?'Email':'',value('push')?'Push':''].filter(Boolean);
    const badge=row.querySelector('summary>b');if(badge)badge.textContent=active.length?active.join(' • '):'Off';
    toast('Preference saved.');
  }catch(err){toast(err.message);await renderNotificationCenter()}
}
function urlBase64ToUint8Array(base64String){const padding='='.repeat((4-base64String.length%4)%4),base64=(base64String+padding).replace(/-/g,'+').replace(/_/g,'/'),raw=atob(base64);return Uint8Array.from([...raw].map(c=>c.charCodeAt(0)))}
async function enablePush(){
  try{
    const cfg=await api('/api/notifications/push/config');if(!cfg.enabled||!cfg.public_key)throw new Error('Web Push is not configured on this environment yet.');
    if(!('serviceWorker'in navigator)||!('PushManager'in window))throw new Error('Web Push is not supported by this browser.');
    const permission=await Notification.requestPermission();if(permission!=='granted')throw new Error('Notification permission was not granted.');
    const worker=cfg.worker_script==='/sw.js'?'/sw.js':'/notifications-sw.js';
    await navigator.serviceWorker.register(worker,{scope:'/',updateViaCache:'none'});
    const reg=await navigator.serviceWorker.ready;
    let sub=await reg.pushManager.getSubscription();if(!sub)sub=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:urlBase64ToUint8Array(cfg.public_key)});
    await api('/api/notifications/push/subscribe',{method:'POST',body:JSON.stringify(sub.toJSON())});
    toast('Web Push enabled on this device.');
  }catch(e){toast(e.message)}
}
async function primeForegroundVoice(){
  const activeToken=token();
  if(!activeToken){foregroundVoiceReady=false;foregroundVoiceToken='';lastForegroundEventId=null;return}
  try{
    const [rows,prefs]=await Promise.all([api('/api/notifications?limit=1'),api('/api/notifications/preferences')]);
    foregroundVoiceToken=activeToken;
    lastForegroundEventId=rows[0]?.event_id??null;
    foregroundSoundEnabled=prefs.attention_preferences?.sound_enabled!==false;
    foregroundVoiceReady=true;
  }catch{}
}
async function pollForegroundVoice({refreshBadge=true}={}){
  const activeToken=token();
  if(!activeToken||document.hidden)return;
  if(!foregroundVoiceReady||foregroundVoiceToken!==activeToken){await primeForegroundVoice();return}
  try{
    const rows=await api('/api/notifications?limit=5');
    const latest=rows[0];
    if(!latest)return;
    const previous=lastForegroundEventId==null?'':String(lastForegroundEventId);
    const latestId=String(latest.event_id??'');
    if(latestId===previous)return;
    const fresh=[];
    for(const row of rows){if(previous&&String(row.event_id??'')===previous)break;fresh.push(row)}
    lastForegroundEventId=latest.event_id;
    if(refreshBadge)await refreshUnread();
    if(!foregroundSoundEnabled||!audioUserInteracted)return;
    const candidate=fresh.find(row=>!row.read_at&&row.attention?.soundSlot&&!row.attention?.silent);
    if(!candidate)return;
    await playNotificationVoice(candidate.attention.soundSlot,Number(candidate.attention.soundVariant)||2,{quiet:true});
  }catch{}
}
async function refreshForegroundNotifications(){
  if(!token()||document.hidden)return;
  await Promise.allSettled([refreshUnread(),pollForegroundVoice({refreshBadge:false})]);
}
function noteAudioInteraction(){audioUserInteracted=true}
window.BusinessLifeNotifications=Object.freeze({open:openNotifications,openSettings:openNotificationSettings,close:closeNotifications});
function boot(){
  ensureNotificationUi();addBell();refreshUnread();primeForegroundVoice();
  pollTimer=setInterval(()=>{if(!document.hidden)refreshForegroundNotifications()},60000);
  document.addEventListener('pointerdown',noteAudioInteraction,{passive:true});
  document.addEventListener('keydown',noteAudioInteraction);
  document.addEventListener('abl:profile-state',()=>{reconcileNotificationNavigation();addBell();if(foregroundVoiceToken!==token()){foregroundVoiceReady=false;primeForegroundVoice()}});
  document.addEventListener('abl:auth-expired',()=>{reconcileNotificationSession();closeNotifications()});
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)refreshForegroundNotifications()});
  if('serviceWorker'in navigator)navigator.serviceWorker.addEventListener('message',event=>{
    if(event.data?.type!=='business-life-notification-push')return;
    refreshForegroundNotifications();
    const backdrop=document.getElementById('notificationBackdrop');
    if(backdrop&&!backdrop.classList.contains('hidden'))renderNotificationCenter();
  });
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot);else boot();

})();
