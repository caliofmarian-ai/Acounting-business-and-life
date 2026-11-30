import test from 'node:test';
import assert from 'node:assert/strict';
import {createReceiptReceivingController,receivingSubmission,receiptReceivingRequest} from '../public/receipt-receiving-ui.js';

const hash='a'.repeat(64),otherHash='b'.repeat(64);
let sequence=0;
const defer=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no});return{promise,resolve,reject}};
const result={status:'received',receiving_id:91,stock_posted:true,payment_recorded:false,expense_recorded:false,
  can_retry:false,purchases:[{purchase_id:71,inventory_id:12}]};
function harness(request,{context:given}={}){
  const context=given||{businessId:4,documentId:9,draftId:5,version:2,session:'receiving-test-'+(++sequence)};
  const plan={can_receive:true,document_id:9,draft_id:5,expected_version:2,review_sha256:hash,document_sha256:otherHash,
    locations:[{id:6,name:'Dry store',location_sha256:hash}],
    items:[{inventory_id:12,item:'Rice',purchase_quantity:2,purchase_unit:'kg',total_cost:85,default_location_id:6}]};
  const fields=[{inventory_id:12,location_id:6,expires_at:null,lot_code:'LOT 1',purchase_quantity:999,total_cost:1}];
  let session=context.session,current=true,keys=0;
  const states=[],plans=[],calls=[];
  const controller=createReceiptReceivingController({context,isCurrent:()=>current,currentSession:()=>session,
    newKey:()=>{keys++;return 'intent-'+context.session+'-'+keys},onPlan:p=>plans.push(p),onState:(kind,data)=>states.push({kind,data}),
    request:async(path,payload)=>{calls.push({path,payload:structuredClone(payload)});return path==='/prepare'?structuredClone(plan):request(path,payload)}});
  return{controller,context,plan,fields,states,plans,calls,keyCount:()=>keys,
    changeSession:value=>{session=value},changeView:value=>{current=value}};
}

test('only an explicit physical confirmation submits server-derived quantities and the selected location snapshot',async()=>{
  const h=harness(async()=>result);await h.controller.prepare();
  await h.controller.submit(h.fields,false);assert.equal(h.calls.length,1);
  await h.controller.submit(h.fields,true);
  const sent=h.calls[1];assert.equal(sent.path,'');
  assert.deepEqual(sent.payload.items,[{inventory_id:12,location_id:6,location_sha256:hash,expires_at:null,lot_code:'LOT 1'}]);
  assert.equal(sent.payload.confirm_received,true);
  assert.equal(sent.payload.review_sha256,hash);assert.equal(sent.payload.document_sha256,otherHash);
  assert.equal(h.states.at(-1).kind,'received');
  assert.equal(h.states.at(-1).data.payment_recorded,false);
});

test('duplicate button events while the actual request is pending send one immutable intent',async()=>{
  const gate=defer(),h=harness(()=>gate.promise);await h.controller.prepare();
  const pending=h.controller.submit(h.fields,true);
  h.fields[0].location_id=888;h.fields[0].lot_code='changed after click';
  await h.controller.submit(h.fields,true);
  assert.equal(h.calls.filter(x=>x.path==='').length,1);assert.equal(h.keyCount(),1);
  assert.equal(h.calls[1].payload.items[0].location_id,6);
  assert.equal(h.calls[1].payload.items[0].lot_code,'LOT 1');
  gate.resolve(result);await pending;
});

test('a lost response is unknown; checking or repeated submit cannot create another stock request',async()=>{
  let committed=false;
  const h=harness(async path=>{
    if(!path)throw new Error('connection lost after send');
    return committed?result:{status:'not_found',can_retry:false};
  });
  await h.controller.prepare();await h.controller.submit(h.fields,true);
  assert.equal(h.states.at(-1).kind,'unknown');
  await h.controller.submit(h.fields,true);await h.controller.reconcile();
  assert.equal(h.states.at(-1).kind,'unknown');
  assert.equal(h.calls.filter(x=>x.path==='').length,1);assert.equal(h.keyCount(),1);
  for(const call of h.calls.filter(x=>x.path==='/reconcile'))assert.deepEqual(call.payload,h.calls[1].payload);
  committed=true;await h.controller.reconcile();assert.equal(h.states.at(-1).kind,'received');
});

test('reopening an uncertain receipt checks the original intent without preparing a fresh purchase',async()=>{
  const h=harness(async()=>{throw new Error('lost acknowledgement')});
  await h.controller.prepare();await h.controller.submit(h.fields,true);h.controller.destroy();
  const reopened=harness(async path=>{assert.equal(path,'/reconcile');return result},{context:h.context});
  await reopened.controller.prepare();
  assert.deepEqual(reopened.calls[0].payload,h.calls[1].payload);
  assert.equal(reopened.keyCount(),0);assert.equal(reopened.states.at(-1).kind,'received');
});

test('a late failed POST cannot replace a committed result already established by reconciliation',async()=>{
  const post=defer(),h=harness(()=>post.promise);await h.controller.prepare();
  const pending=h.controller.submit(h.fields,true);h.controller.destroy();
  const reopened=harness(async()=>result,{context:h.context});await reopened.controller.prepare();
  assert.equal(reopened.states.at(-1).kind,'received');
  post.reject(new Error('late transport failure'));await pending;
  await reopened.controller.reconcile();
  assert.equal(reopened.states.at(-1).kind,'received');
  assert.equal(reopened.calls.length,1,'known committed evidence requires no additional write or lookup');
});

test('an older not-found lookup cannot downgrade a successful in-flight POST',async()=>{
  const post=defer(),lookup=defer(),h=harness(path=>path?lookup.promise:post.promise);
  await h.controller.prepare();const pending=h.controller.submit(h.fields,true);
  const checking=h.controller.reconcile();post.resolve(result);await pending;
  lookup.resolve({status:'not_found',can_retry:false});await checking;
  assert.equal(h.states.at(-1).kind,'received');
});

test('an older lookup error cannot downgrade a successful in-flight POST',async()=>{
  const post=defer(),lookup=defer(),h=harness(path=>path?lookup.promise:post.promise);
  await h.controller.prepare();const pending=h.controller.submit(h.fields,true);
  const checking=h.controller.reconcile();post.resolve(result);await pending;
  lookup.reject(new Error('lookup failed'));await checking;
  assert.equal(h.states.at(-1).kind,'received');
});

test('a confirmed validation rejection allows a fresh plan, with no automatic resubmission',async()=>{
  let rejected=true;
  const h=harness(async()=>{if(rejected)throw Object.assign(new Error('Location changed'),{definitive:true,status:409});return result});
  await h.controller.prepare();await h.controller.submit(h.fields,true);
  assert.equal(h.states.at(-1).kind,'rejected');
  await h.controller.submit(h.fields,true);assert.equal(h.calls.filter(x=>x.path==='').length,1);
  await h.controller.prepare();rejected=false;await h.controller.submit(h.fields,true);
  assert.equal(h.calls.filter(x=>x.path==='').length,2);
  assert.notEqual(h.calls.filter(x=>x.path==='')[0].payload.client_request_key,h.calls.filter(x=>x.path==='')[1].payload.client_request_key);
});

test('closing the view suppresses completion UI while preserving the committed receipt for a same-session reopen',async()=>{
  const post=defer(),h=harness(()=>post.promise);await h.controller.prepare();
  const pending=h.controller.submit(h.fields,true),before=h.states.length;
  h.controller.destroy();post.resolve(result);await pending;assert.equal(h.states.length,before);
  const reopened=harness(async()=>{throw new Error('no lookup needed')},{context:h.context});await reopened.controller.prepare();
  assert.equal(reopened.states.at(-1).kind,'received');assert.equal(reopened.calls.length,0);
});

test('an account-session switch discards pending presentation and cannot carry another account an intent',async()=>{
  const post=defer(),h=harness(()=>post.promise);await h.controller.prepare();
  const pending=h.controller.submit(h.fields,true),before=h.states.length;
  h.changeSession('another-login');
  const next=harness(async()=>result,{context:{...h.context,session:'another-login'}});await next.controller.prepare();
  post.resolve(result);await pending;assert.equal(h.states.length,before);
  assert.equal(next.calls[0].path,'/prepare');assert.equal(next.plans.length,1);
  await h.controller.submit(h.fields,true);assert.equal(h.calls.filter(x=>x.path==='').length,1);
});

test('switching business or receipt before submit prevents dispatch even with a prepared plan',async()=>{
  const h=harness(async()=>result);await h.controller.prepare();h.changeView(false);
  await h.controller.submit(h.fields,true);assert.equal(h.calls.length,1);assert.equal(h.keyCount(),0);
});

test('malformed success cannot claim stock receipt or enable an unsafe new intent',async()=>{
  const h=harness(async()=>({...result,payment_recorded:true}));await h.controller.prepare();await h.controller.submit(h.fields,true);
  assert.equal(h.states.at(-1).kind,'unknown');await h.controller.submit(h.fields,true);
  assert.equal(h.calls.filter(x=>x.path==='').length,1);
});

test('submission rejects stale review identity, absent locations and duplicate product fields',()=>{
  const h=harness(async()=>result);
  for(const plan of [{...h.plan,expected_version:1},{...h.plan,document_id:88},{...h.plan,review_sha256:'invalid'}])
    assert.throws(()=>receivingSubmission(plan,h.context,h.fields,'key'),/saved review changed/);
  assert.throws(()=>receivingSubmission(h.plan,h.context,[{...h.fields[0],location_id:999}],'key'),/storage location/);
  assert.throws(()=>receivingSubmission(h.plan,h.context,[h.fields[0],h.fields[0]],'key'),/saved review changed/);
});

test('transport includes the canonical origin; unknown transaction errors remain uncertain even with a 4xx',async t=>{
  const original=globalThis.fetch;t.after(()=>{globalThis.fetch=original});let sent;
  globalThis.fetch=async(url,options)=>{sent={url,options};return{ok:false,status:409,json:async()=>({code:'RECEIPT_RECEIVING_COMMIT_UNKNOWN',error:'Outcome needs reconciliation'})}};
  await assert.rejects(()=>receiptReceivingRequest('',{business_id:4}),error=>error.definitive===false);
  assert.equal(sent.options.headers['x-abl-inventory-origin-business'],'4');assert.equal(sent.options.credentials,'same-origin');
  globalThis.fetch=async()=>({ok:false,status:422,json:async()=>({code:'RECEIPT_INVALID',error:'Invalid review'})});
  await assert.rejects(()=>receiptReceivingRequest('',{business_id:4}),error=>error.definitive===true);
  globalThis.fetch=async()=>({ok:true,json:async()=>{throw new Error('truncated JSON')}});
  await assert.rejects(()=>receiptReceivingRequest('',{business_id:4}),error=>error.definitive!==true);
});
