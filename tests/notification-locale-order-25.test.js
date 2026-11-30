import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

// Execute the shipped request/state functions and actual selector bindings.
// Only DOM layout rendering is substituted; native Chrome covers that separately.
const source=readFileSync(new URL('../public/notifications-ui.js',import.meta.url),'utf8');
const start=source.indexOf('function renderSettings(p){');
const end=source.indexOf('\nasync function applyQuickNotificationMode(',start);
assert.ok(start>=0&&end>start,'Actual settings renderer boundary');
assert.ok(source.includes('function bindNotificationLocaleControls(){'),'Actual locale and retry bindings');
const isolated=source.slice(0,start)+`function renderSettings(p){window.__renders.push(p.preferred_locale);bindNotificationLocaleControls();}\n`+source.slice(end);
const exposed=isolated.replace('\n})();',`\nwindow.__localeTest={saveNotificationLocale,renderSettings,renderNotificationSettingsOnly,renderNotificationCenter,
  startNotificationView,closeNotifications,reconcileNotificationNavigation,applyQuickNotificationMode,
  seedPrefs:p=>{notificationPanel.prefs=p},
  state:()=>({desired:notificationSession.desired,error:notificationSession.error,prefs:notificationPanel.prefs})};\n})();`);
const tick=()=>new Promise(resolve=>setImmediate(resolve));

function harness(){
  let session='session_A';
  const requests=[],renders=[],nodes=new Map(),listeners=new Map();
  const node=id=>{
    if(nodes.has(id))return nodes.get(id);
    const classes=new Set(),attributes=new Map();
    const element={id,value:'en-PH',textContent:'',innerHTML:'',hidden:false,children:[{}],style:{},
      classList:{add:v=>classes.add(v),remove:v=>classes.delete(v),contains:v=>classes.has(v),toggle:(v,on)=>on?classes.add(v):classes.delete(v)},
      setAttribute:(k,v)=>attributes.set(k,v),removeAttribute:k=>attributes.delete(k),getAttribute:k=>attributes.get(k),
      replaceChildren(){this.innerHTML='';this.children=[]},querySelector:()=>null,querySelectorAll:()=>[],addEventListener:()=>{}};
    nodes.set(id,element);return element;
  };
  const document={readyState:'loading',body:{style:{},appendChild:element=>nodes.set(element.id,element)},
    getElementById:node,createElement:()=>node('created'+nodes.size),querySelector:()=>null,querySelectorAll:()=>[],
    addEventListener:(name,fn)=>listeners.set(name,fn)};
  const window={ABLSession:{authenticated:()=>Boolean(session),csrfToken:()=>session},__renders:renders,
    BusinessLifeProfileState:{accountId:1,surface:'account',activeRole:null,navigationEpoch:1}};
  const context=vm.createContext({window,document,navigator:{},setTimeout:()=>0,setInterval:()=>0,clearTimeout:()=>{},
    fetch:(url,options={})=>new Promise((resolve,reject)=>requests.push({url,options,session,
      locale:options.body&&JSON.parse(options.body).locale,
      resolve:(json,status=200)=>resolve({ok:status>=200&&status<300,status,json:async()=>json}),reject}))});
  vm.runInContext(exposed,context);
  const api=window.__localeTest;
  api.startNotificationView();api.renderSettings({preferred_locale:'en-PH'});renders.length=0;
  return{...api,requests,renders,node,window,
    change:locale=>node('notificationLocale').onchange({target:{value:locale}}),
    rotate:value=>{session=value},
    reply:async(index,json,status=200)=>{assert.ok(requests[index],'Expected real request '+index);requests[index].resolve(json,status);await tick()},
    saved:async(index,locale)=>{requests[index].resolve({ok:true,preferred_locale:locale});await tick()},
    prefs:async(index,locale)=>{requests[index].resolve({preferred_locale:locale,preferences:[]});await tick()}};
}

test('rapid Filipino then English choices serialize writes, including return to the old saved value',async()=>{
  const h=harness(),first=h.change('fil-PH'),last=h.change('en-PH');
  assert.equal(h.requests.length,1);assert.equal(h.requests[0].locale,'fil-PH');
  assert.equal(h.node('notificationLocale').value,'en-PH');
  await h.saved(0,'fil-PH');
  assert.equal(h.requests.length,2);assert.equal(h.requests[1].locale,'en-PH');
  assert.equal(await first,false);assert.equal(h.renders.length,0);
  await h.saved(1,'en-PH');await h.prefs(2,'en-PH');
  assert.equal(await last,true);assert.equal(h.state().prefs.preferred_locale,'en-PH');
  assert.deepEqual(h.renders,['en-PH']);assert.equal(h.node('notificationLocaleStatus').textContent,'');
});

test('newer write is not blocked by the old GET and old preference snapshot cannot repaint it',async()=>{
  const h=harness(),first=h.change('fil-PH');await h.saved(0,'fil-PH');
  assert.equal(h.requests[1].url,'/api/notifications/preferences');
  const last=h.change('en-PH');assert.equal(h.requests[2].locale,'en-PH');
  await h.saved(2,'en-PH');await h.prefs(3,'en-PH');assert.equal(await last,true);
  await h.prefs(1,'fil-PH');assert.equal(await first,false);
  assert.equal(h.state().prefs.preferred_locale,'en-PH');assert.deepEqual(h.renders,['en-PH']);
});

test('failed earlier PUT keeps and dispatches the newer desired locale without stale failure',async()=>{
  const h=harness(),first=h.change('fil-PH'),last=h.change('en-PH');
  await h.reply(0,{error:'earlier failure'},503);
  assert.equal(await first,false);assert.equal(h.requests[1].locale,'en-PH');
  assert.equal(h.state().desired,'en-PH');assert.equal(h.state().error,'');
  await h.saved(1,'en-PH');await h.prefs(2,'en-PH');assert.equal(await last,true);
});

test('latest failed PUT keeps an explicitly unconfirmed choice and retry sends that same choice',async()=>{
  const h=harness(),failed=h.change('fil-PH');await h.reply(0,{error:'offline'},503);
  assert.equal(await failed,false);assert.equal(h.state().desired,'fil-PH');
  assert.match(h.node('notificationLocaleStatus').textContent,/not confirmed/);
  assert.equal(h.node('notificationLocaleRetry').hidden,false);assert.equal(h.renders.length,0);
  const retry=h.node('notificationLocaleRetry').onclick();assert.equal(h.requests[1].locale,'fil-PH');
  await h.saved(1,'fil-PH');await h.prefs(2,'fil-PH');assert.equal(await retry,true);
  assert.equal(h.node('notificationLocaleRetry').hidden,true);
});

test('malformed success and mismatching readback never confirm the selected locale',async()=>{
  const h=harness(),first=h.change('fil-PH');await h.reply(0,{ok:true,preferred_locale:'en-PH'});
  assert.equal(await first,false);assert.equal(h.requests.length,1);
  const retry=h.change('fil-PH');await h.saved(1,'fil-PH');await h.prefs(2,'en-PH');
  assert.equal(await retry,false);assert.equal(h.state().desired,'fil-PH');assert.equal(h.renders.length,0);
});

test('old-session queued PUT never dispatches with a new session and the new session does not wait',async()=>{
  const h=harness(),old=h.change('fil-PH'),queued=h.change('en-PH');
  h.rotate('session_B');h.startNotificationView();h.renderSettings({preferred_locale:'en-PH'});h.renders.length=0;
  const fresh=h.change('fil-PH');
  assert.equal(h.requests.length,2);assert.equal(h.requests[1].session,'session_B');
  await h.saved(1,'fil-PH');await h.prefs(2,'fil-PH');assert.equal(await fresh,true);
  await h.saved(0,'fil-PH');await Promise.all([old,queued]);
  assert.equal(h.requests.length,3,'No queued account-A write or readback under B');
  assert.equal(h.state().prefs.preferred_locale,'fil-PH');assert.deepEqual(h.renders,['fil-PH']);
});

test('old account preference GET cannot replace a new authenticated account snapshot',async()=>{
  const h=harness(),old=h.change('fil-PH');await h.saved(0,'fil-PH');
  h.rotate('session_B');h.startNotificationView();h.renderSettings({preferred_locale:'en-PH'});h.renders.length=0;
  const fresh=h.change('en-PH');
  await h.saved(2,'en-PH');await h.prefs(3,'en-PH');assert.equal(await fresh,true);
  await h.prefs(1,'fil-PH');assert.equal(await old,false);
  assert.equal(h.state().prefs.preferred_locale,'en-PH');assert.deepEqual(h.renders,['en-PH']);
});

test('logout invalidates a locale readback even before a lifecycle event arrives',async()=>{
  const h=harness(),old=h.change('fil-PH');await h.saved(0,'fil-PH');h.rotate('');
  await h.prefs(1,'fil-PH');assert.equal(await old,false);assert.equal(h.state().prefs,null);
  assert.equal(h.renders.length,0);assert.equal(h.node('notificationBackdrop').classList.contains('hidden'),true);
});

test('settings GET started before a new locale cannot render its older snapshot',async()=>{
  const h=harness(),read=h.renderNotificationSettingsOnly();await tick();
  const write=h.change('fil-PH');await h.saved(1,'fil-PH');await h.prefs(2,'fil-PH');
  assert.equal(await write,true);await h.prefs(0,'en-PH');await read;
  assert.equal(h.state().prefs.preferred_locale,'fil-PH');assert.deepEqual(h.renders,['fil-PH']);
  assert.equal(h.node('notificationBody').getAttribute('aria-busy'),undefined);
});

test('closing and reopening waits for the current choice and old view does not paint or toast',async()=>{
  const h=harness(),write=h.change('fil-PH');h.closeNotifications();h.startNotificationView();
  const read=h.renderNotificationSettingsOnly();await tick();assert.equal(h.requests.length,1);
  await h.saved(0,'fil-PH');await h.prefs(1,'fil-PH');assert.equal(await write,true);
  assert.equal(h.renders.length,0);assert.equal(h.node('notificationToast').textContent,'');
  assert.equal(h.requests[2].url,'/api/notifications/preferences');await h.prefs(2,'fil-PH');await read;
  assert.deepEqual(h.renders,['fil-PH']);
});

test('same-account navigation suppresses old panel completion without dropping the account preference',async()=>{
  const h=harness(),write=h.change('fil-PH');
  h.window.BusinessLifeProfileState={accountId:1,surface:'profile',activeRole:'customer',navigationEpoch:2};
  h.reconcileNotificationNavigation();await h.saved(0,'fil-PH');await h.prefs(1,'fil-PH');
  assert.equal(await write,true);assert.equal(h.state().prefs.preferred_locale,'fil-PH');
  assert.equal(h.renders.length,0);assert.equal(h.node('notificationToast').textContent,'');
});

test('an unrelated settings render preserves the desired language and its failure state',async()=>{
  const h=harness(),write=h.change('fil-PH');h.renderSettings({preferred_locale:'en-PH'});
  assert.equal(h.node('notificationLocale').value,'fil-PH');
  await h.reply(0,{error:'failure'},500);await write;
  h.renderSettings({preferred_locale:'en-PH'});
  assert.equal(h.node('notificationLocale').value,'fil-PH');assert.equal(h.node('notificationLocaleRetry').hidden,false);
});

test('a quick-mode readback cannot replace a later confirmed locale after desired is cleared',async()=>{
  const h=harness();h.seedPrefs({preferred_locale:'en-PH',categories:['security','operational']});
  const mode=h.applyQuickNotificationMode({currentTarget:{dataset:{notificationMode:'recommended'}}});
  assert.equal(h.requests.length,2);
  await h.reply(0,{ok:true});await h.reply(1,{ok:true});
  assert.equal(h.requests[2].options.method,undefined,'Quick mode reads the full preference snapshot');
  const locale=h.change('fil-PH');await h.saved(3,'fil-PH');await h.prefs(4,'fil-PH');
  assert.equal(await locale,true);assert.equal(h.state().desired,null);
  await h.prefs(2,'en-PH');await mode;
  assert.equal(h.state().prefs.preferred_locale,'fil-PH');assert.deepEqual(h.renders,['fil-PH']);
  assert.equal(h.node('notificationLocale').value,'fil-PH');
  assert.equal(h.node('notificationToast').textContent,'Notification language updated.');
});

test('a quick-mode readback from a former account cannot repaint the current account',async()=>{
  const h=harness(),mode=h.applyQuickNotificationMode({currentTarget:{dataset:{notificationMode:'essential'}}});
  await tick();h.rotate('session_B');h.startNotificationView();h.renderSettings({preferred_locale:'en-PH'});h.renders.length=0;
  const locale=h.change('fil-PH');await h.saved(1,'fil-PH');await h.prefs(2,'fil-PH');
  assert.equal(await locale,true);await h.prefs(0,'en-PH');await mode;
  assert.equal(h.state().prefs.preferred_locale,'fil-PH');assert.deepEqual(h.renders,['fil-PH']);
});

test('invalid language and absent authenticated CSRF identity dispatch no write',async()=>{
  const h=harness();assert.equal(await h.change('unsupported'),false);h.rotate('');
  assert.equal(await h.change('fil-PH'),false);assert.equal(h.requests.length,0);
});

test('a control rendered for A cannot dispatch with B cookies before the shell refresh',async()=>{
  const h=harness();h.rotate('session_B');
  assert.equal(await h.change('fil-PH'),false);assert.equal(h.requests.length,0);
  assert.equal(h.node('notificationBackdrop').classList.contains('hidden'),true);
});
