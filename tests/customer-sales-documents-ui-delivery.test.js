import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const source=readFileSync(new URL('../public/order-sales-documents-ui.js',import.meta.url),'utf8');
const helpers=source.slice(source.indexOf('  const esc='),source.indexOf('  async function api('));
const {emailDeliveryHtml}=new Function(helpers+';return {emailDeliveryHtml};')();

test('email UI distinguishes provider acceptance and sending from confirmed delivery',()=>{
  for(const status of ['pending','queued','delivering','accepted','sent','delivery_delayed']){
    const html=emailDeliveryHtml({status});
    assert.match(html,/not yet confirmed/,status);
    assert.doesNotMatch(html,/Latest email: Email delivery confirmed/,status);
  }
  const delivered=emailDeliveryHtml({status:'delivered'});
  assert.match(delivered,/Latest email: Email delivery confirmed/);
  assert.match(delivered,/does not confirm the message was read/);
});

test('failed and unavailable email attempts leave the private document available',()=>{
  for(const status of ['queue_failed','retry','not_configured','skipped','failed','bounced','complained','suppressed','not_requested']){
    const html=emailDeliveryHtml({status});
    assert.match(html,/document (?:remains |is )available here/,status);
    assert.match(html,new RegExp('data-osd-email-status="'+status+'"'));
    assert.doesNotMatch(html,/Latest email: Email delivery confirmed/,status);
  }
});

test('email status renderer whitelists copy and excludes raw provider metadata',()=>{
  for(const status of [undefined,null,'<script>leak()</script>','__proto__','constructor',{},'Delivered']){
    const html=emailDeliveryHtml({status,email:'private@example.test',provider_reference:'private-provider-ref',error:'raw private failure'});
    assert.match(html,/data-osd-email-status="unknown"/);
    assert.doesNotMatch(html,/script|leak|private@example|private-provider|raw private/);
  }
  assert.match(emailDeliveryHtml(null),/Email status unavailable/);
  assert.match(emailDeliveryHtml({}),/Email status unavailable/);
});

test('email evidence time is rendered in Asia/Manila and malformed values are omitted',()=>{
  const instant='2026-12-31T20:05:00.000Z';
  const expected=new Intl.DateTimeFormat('en-PH',{
    timeZone:'Asia/Manila',day:'2-digit',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'
  }).format(new Date(instant));
  const html=emailDeliveryHtml({status:'accepted',updated_at:instant});
  assert.ok(html.includes('Updated: '+expected));
  assert.match(html,/Asia\/Manila/);
  assert.ok(emailDeliveryHtml({status:'queued',requested_at:instant}).includes('Requested: '+expected));
  for(const updated_at of ['invalid','<img src=x onerror=alert(1)>',null,0,{}]){
    const invalid=emailDeliveryHtml({status:'unknown',updated_at});
    assert.doesNotMatch(invalid,/Updated:|Requested:|onerror|Invalid Date/);
  }
});

function refreshHarness({view='customer',load=async()=>{}}={}){
  const first=source.indexOf('  async function refresh(){'),last=source.indexOf('  function mount(){',first);
  assert.ok(first>=0&&last>first,'execute the shipped manual refresh function');
  const button={disabled:false},box={textContent:'Old private record'};
  const panel={querySelector:q=>q==='[data-osd-refresh]'?button:q==='#osdContent'?box:null};
  const messages=[],calls=[];
  const run=new Function('initialPanel','mode','load','messages','calls',
    'let modal=initialPanel,documentLoadEpoch=0;'+
    'const setMessage=(text,error)=>messages.push({text,error});'+
    'const customer=()=>{documentLoadEpoch++;calls.push("customer");return load()};'+
    'const merchant=()=>{documentLoadEpoch++;calls.push("merchant");return load()};'+
    source.slice(first,last)+';return {refresh,close:()=>{modal=null;documentLoadEpoch++},replace:()=>{modal={};documentLoadEpoch++}};'
  )(panel,view,load,messages,calls);
  return {...run,button,box,messages,calls};
}

test('manual refresh clears old status and reloads only the current authenticated document view',async()=>{
  for(const view of ['customer','merchant']){
    let release;
    const h=refreshHarness({view,load:()=>new Promise(resolve=>{release=resolve})});
    const pending=h.refresh();
    assert.equal(h.box.textContent,'Refreshing documents…');
    assert.equal(h.button.disabled,true);
    await h.refresh();
    assert.deepEqual(h.calls,[view],'one manual refresh, no duplicate or mail send action');
    release();await pending;
    assert.equal(h.button.disabled,false);
  }
});

test('refresh failure permits a manual retry without presenting the previous delivery evidence',async()=>{
  const h=refreshHarness({load:async()=>{throw new Error('Private fetch unavailable')}});
  await h.refresh();
  assert.equal(h.button.disabled,false);
  assert.equal(h.box.textContent,'Unable to refresh purchase documents. Try Refresh again.');
  assert.deepEqual(h.messages.at(-1),{text:'Private fetch unavailable',error:true});
  await h.refresh();
  assert.equal(h.calls.length,2);
});

test('closed or replaced document dialog suppresses an old refresh failure',async()=>{
  for(const action of ['close','replace']){
    let reject;
    const h=refreshHarness({load:()=>new Promise((_resolve,no)=>{reject=no})});
    const pending=h.refresh();h[action]();reject(new Error('Stale private failure'));await pending;
    assert.deepEqual(h.messages,[{text:'',error:undefined}]);
    assert.equal(h.button.disabled,false);
  }
});
