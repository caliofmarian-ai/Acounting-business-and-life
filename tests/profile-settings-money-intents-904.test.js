import test from 'node:test';
import assert from 'node:assert/strict';
import {harness,snapshot,tick} from './helpers/profile-settings-money-harness.js';

const cases=[
  {name:'profile funds',form:'profileFundTransferForm',path:'/api/settings/profile-fund-transfers',status:'profileFundStatus',reviewed:'profileFundReviewed',
    fields:{profileFundFrom:'merchant|1',profileFundTo:'supplier|2',profileFundAmount:'10.00',profileFundNote:'Original synthetic instruction'},
    edits:{profileFundFrom:'supplier|2',profileFundTo:'merchant|1',profileFundAmount:'25.50',profileFundNote:'Edited while uncertain'},
    amountField:'profileFundAmount',
    acknowledge(request){const body=JSON.parse(request.options.body);return {
      id:101,public_id:'pft_'+'a'.repeat(32),...body,amount:Number(body.amount),status:'succeeded',
      created_at:'2026-11-30T04:00:00.000Z',reversed_at:null,provider_money_moved:false,
      transfer_type:'INTERNAL_PROFILE_FUNDS',platform_fee:0
    }},
    mismatch(row){return {...row,destination_business_id:999}}
  },
  ...['credit','debit'].map(direction=>({name:'budget '+direction,form:'budgetAdjustForm',path:'/api/settings/budgets/11/entries',status:'budgetAdjustStatus',reviewed:'budgetAdjustReviewed',
    fields:{budgetAdjustEnvelope:'11',budgetAdjustDirection:direction,budgetAdjustAmount:'10.00',budgetAdjustNote:'Original synthetic instruction'},
    edits:{budgetAdjustEnvelope:'12',budgetAdjustDirection:direction==='credit'?'debit':'credit',budgetAdjustAmount:'25.50',budgetAdjustNote:'Edited while uncertain'},
    amountField:'budgetAdjustAmount',
    acknowledge(request){const body=JSON.parse(request.options.body);return {
      id:'301',entry_key:request.options.headers['Idempotency-Key'],envelope_id:request.path.split('/')[4],
      ...body,amount:Number(body.amount).toFixed(2),source_type:'manual_plan',source_id:'',actor_account_id:'1',
      created_at:'2026-11-30T04:00:00.000Z',balance_type:'planned_allocation',provider_money_moved:false
    }},
    mismatch(row){return {...row,entry_key:'different-existing-instruction'}}
  }))
];
const posts=h=>h.requests.filter(request=>request.options.method==='POST');
const pendingReads=h=>h.requests.filter(request=>!request.settled&&(!request.options.method||request.options.method==='GET'));
function fill(h,fields){for(const [id,value] of Object.entries(fields)){assert.ok(h.node(id),'Expected live control '+id);h.node(id).value=value}}
async function loadFinance(h,data=snapshot()){
  const opening=h.open();const reads=pendingReads(h);assert.equal(reads.length,1);reads[0].resolve(data);await opening;
  await h.view('finance');
}
async function fixture(item){const h=harness();await loadFinance(h);fill(h,item.fields);return h}
async function finishAcknowledged(h,item,completion,request=posts(h).at(-1)){
  request.resolve(item.acknowledge(request),201);await tick();
  const reads=pendingReads(h);assert.equal(reads.length,1,'A confirmed write refreshes the finance snapshot');
  assert.equal(reads[0].path,'/api/settings/finance');reads[0].resolve(snapshot());await completion;
}
async function finishResponse(h,completion,request,response,status=201){
  request.resolve(response,status);await tick();
  // Settle a baseline's erroneous success refresh too, so a red assertion
  // identifies the behavioral error instead of hanging on its deferred GET.
  for(const read of pendingReads(h))read.resolve(snapshot());
  await completion;
}

for(const item of cases){
  test(item.name+': repeated pending submit sends one immutable instruction',async()=>{
    const h=await fixture(item),form=h.node(item.form);
    const first=form.fire('submit');await tick();fill(h,item.edits);const second=form.fire('submit');await tick();
    assert.equal(posts(h).length,1,'A second tap must not start another POST while this intent is pending');
    assert.equal(posts(h)[0].path,item.path);
    await finishAcknowledged(h,item,first);await second;
  });

  for(const failure of ['transport','server-after-commit'])test(item.name+': '+failure+' retry keeps the original key and payload despite edits',async()=>{
    const h=await fixture(item),first=h.node(item.form).fire('submit');await tick();const original=posts(h)[0];
    if(failure==='transport')original.reject(new Error('Connection ended before acknowledgement'));
    else original.resolve({error:'Committed result could not be reloaded'},500);
    await first;assert.equal(h.toasts.length,0,'An uncertain mutation must not be announced as complete');
    assert.ok(h.node(item.status).textContent,'An uncertain result must explain recovery');
    fill(h,item.edits);h.node(item.form).fire('submit');await tick();
    const retry=posts(h)[1];assert.ok(retry,'The unchanged pending intent can be retried');
    assert.equal(retry.path,original.path);
    assert.equal(retry.options.headers['Idempotency-Key'],original.options.headers['Idempotency-Key']);
    assert.equal(retry.options.body,original.options.body,'Input edits cannot replace an unacknowledged instruction');
  });

  test(item.name+': Back and reopen in the same session preserve the uncertain instruction',async()=>{
    const h=await fixture(item),first=h.node(item.form).fire('submit');await tick();const original=posts(h)[0];
    original.reject(new Error('Connection ended before acknowledgement'));await first;
    await h.node('settingsBack').click();await h.node('settingsBack').click();
    await loadFinance(h);fill(h,item.edits);h.node(item.form).fire('submit');await tick();
    const retry=posts(h)[1];assert.ok(retry);
    assert.equal(retry.options.headers['Idempotency-Key'],original.options.headers['Idempotency-Key']);
    assert.equal(retry.path,original.path);assert.equal(retry.options.body,original.options.body);
  });

  test(item.name+': first definitive rejection allows a corrected new instruction',async()=>{
    const h=await fixture(item),first=h.node(item.form).fire('submit');await tick();const original=posts(h)[0];
    original.resolve({error:item.form==='profileFundTransferForm'?'Transfer exceeds the source profile recorded balance':'Budget envelope is inactive'},409);
    await first;assert.equal(h.toasts.length,0);
    fill(h,item.edits);h.node(item.form).fire('submit');await tick();const corrected=posts(h)[1];
    assert.ok(corrected);assert.notEqual(corrected.options.headers['Idempotency-Key'],original.options.headers['Idempotency-Key']);
    assert.notEqual(corrected.options.body,original.options.body);
    assert.equal(JSON.parse(corrected.options.body).amount,'25.50');
  });

  test(item.name+': a rejection after uncertainty cannot discard the original instruction',async()=>{
    const h=await fixture(item),first=h.node(item.form).fire('submit');await tick();const original=posts(h)[0];
    original.reject(new Error('Connection ended before acknowledgement'));await first;
    const second=h.node(item.form).fire('submit');await tick();const retry=posts(h)[1];
    assert.ok(retry);retry.resolve({error:'The result cannot be confirmed for this request'},409);await second;
    fill(h,item.edits);h.node(item.form).fire('submit');await tick();const third=posts(h)[2];
    assert.ok(third);assert.equal(third.options.headers['Idempotency-Key'],original.options.headers['Idempotency-Key']);
    assert.equal(third.path,original.path);assert.equal(third.options.body,original.options.body);
  });

  test(item.name+': a new deliberate submit after matching acknowledgement gets a new key',async()=>{
    const h=await fixture(item),first=h.node(item.form).fire('submit');await tick();const original=posts(h)[0];
    await finishAcknowledged(h,item,first,original);
    fill(h,item.fields);h.node(item.form).fire('submit');await tick();
    const next=posts(h)[1];assert.ok(next);assert.equal(next.options.body,original.options.body);
    assert.notEqual(next.options.headers['Idempotency-Key'],original.options.headers['Idempotency-Key'],'A later explicit instruction must not silently replay the previous completed one');
  });

  for(const malformed of ['empty','wrong-amount','different-instruction'])test(item.name+': '+malformed+' success response does not acknowledge the pending intent',async()=>{
    const h=await fixture(item),first=h.node(item.form).fire('submit');await tick();const original=posts(h)[0];
    const valid=item.acknowledge(original),response=malformed==='empty'?{}:malformed==='wrong-amount'?{...valid,amount:'99.00'}:item.mismatch(valid);
    await finishResponse(h,first,original,response);
    assert.equal(h.toasts.length,0,'HTTP success without matching evidence is not a confirmed mutation');
    fill(h,item.edits);h.node(item.form).fire('submit');await tick();
    const retry=posts(h)[1];assert.ok(retry);
    assert.equal(retry.options.headers['Idempotency-Key'],original.options.headers['Idempotency-Key']);
    assert.equal(retry.path,original.path);assert.equal(retry.options.body,original.options.body);
  });

  test(item.name+': invalid JSON success retains the immutable instruction for retry',async()=>{
    const h=await fixture(item),first=h.node(item.form).fire('submit');await tick();const original=posts(h)[0];
    original.resolveInvalidJson(201);await tick();
    for(const read of pendingReads(h))read.resolve(snapshot());
    await first;assert.equal(h.toasts.length,0,'A malformed response body is not a confirmed operation');
    fill(h,item.edits);h.node(item.form).fire('submit');await tick();const retry=posts(h)[1];
    assert.ok(retry);assert.equal(retry.options.headers['Idempotency-Key'],original.options.headers['Idempotency-Key']);
    assert.equal(retry.path,original.path);assert.equal(retry.options.body,original.options.body);
  });

  test(item.name+': invalid amount before first send can be corrected without retaining an invalid intent',async()=>{
    const h=await fixture(item);h.node(item.amountField).value='0.001';await h.node(item.form).fire('submit');
    assert.equal(posts(h).length,0,'Sub-cent validation must run before any instruction is sent');
    h.node(item.amountField).value='10.50';h.node(item.form).fire('submit');await tick();
    assert.equal(posts(h).length,1);assert.equal(JSON.parse(posts(h)[0].options.body).amount,'10.50');
  });

  test(item.name+': confirmed POST followed by refresh failure retries only the read',async()=>{
    const h=await fixture(item),oldForm=h.node(item.form),first=oldForm.fire('submit');await tick();const original=posts(h)[0];
    original.resolve(item.acknowledge(original),201);await tick();
    assert.equal(pendingReads(h).length,1);pendingReads(h)[0].reject(new Error('Finance snapshot temporarily unavailable'));await first;
    await oldForm.fire('submit');assert.equal(posts(h).length,1,'A detached completed form cannot submit again');
    const retry=h.node('settingsRetry');assert.ok(retry,'The failed snapshot offers an explicit read retry');
    const reload=retry.click();assert.equal(posts(h).length,1);assert.equal(pendingReads(h).length,1);
    assert.equal(pendingReads(h)[0].path,'/api/settings/finance');pendingReads(h)[0].resolve(snapshot());await reload;
    assert.equal(posts(h).length,1,'Recovering the display must not repeat an already acknowledged write');
  });

  for(const change of ['business','session','account','logout'])test(item.name+': '+change+' change blocks detached submission and late completion',async()=>{
    const h=await fixture(item),oldForm=h.node(item.form),first=oldForm.fire('submit');await tick();const original=posts(h)[0];
    if(change==='business')h.business(2);
    if(change==='session')h.document.cookie='__Host-abl_csrf=synthetic-session-replaced';
    if(change==='account')h.profile({accountId:2,navigationEpoch:2,snapshot:snapshot(2)});
    if(change==='logout')h.expire();
    await oldForm.fire('submit');assert.equal(posts(h).length,1,'Stale control must not send an instruction in the new authority');
    original.resolve(item.acknowledge(original),201);await first;
    assert.equal(h.toasts.length,0,'Late private success must not appear in a different authority');
    assert.equal(pendingReads(h).length,0,'Late completion must not refresh a different authority');
    await oldForm.fire('submit');assert.equal(posts(h).length,1);
    if(change!=='session')assert.doesNotMatch(h.workspace.innerHTML,/Original synthetic instruction|Edited while uncertain/);
  });

  for(const change of ['account','session'])test(item.name+': replacing '+change+' clears private details and requires review before a new operation',async()=>{
    const h=await fixture(item),oldForm=h.node(item.form),first=oldForm.fire('submit');await tick();const original=posts(h)[0];
    if(change==='account')h.profile({accountId:2,navigationEpoch:2,snapshot:snapshot(2)});
    else h.document.cookie='__Host-abl_csrf=synthetic-replacement-session';
    await loadFinance(h,snapshot(change==='account'?2:1));
    assert.equal(h.node(item.amountField).value,'','The new authority must not inherit the old amount');
    assert.equal(h.node(item.amountField).disabled,true,'A generic unresolved-result notice must be acknowledged before a new instruction');
    assert.doesNotMatch(h.workspace.innerHTML,/Original synthetic instruction/);
    fill(h,item.edits);await h.node(item.form).fire('submit');assert.equal(posts(h).length,1,'An unresolved warning must not silently become a new mutation');
    const reviewed=h.node(item.reviewed);assert.ok(reviewed,'Generic recovery offers an explicit history-review acknowledgement');
    await reviewed.click();assert.equal(posts(h).length,1,'Review acknowledgement itself must not create a financial instruction');
    fill(h,item.edits);h.node(item.form).fire('submit');await tick();const current=posts(h)[1];
    assert.ok(current);assert.notEqual(current.options.headers['Idempotency-Key'],original.options.headers['Idempotency-Key']);
    assert.notEqual(current.options.body,original.options.body);
    original.resolve(item.acknowledge(original),201);await first;
    assert.equal(h.toasts.length,0);assert.equal(pendingReads(h).length,0);
    await oldForm.fire('submit');await h.node(item.form).fire('submit');
    assert.equal(posts(h).length,2,'An old completion cannot erase the new operation guard');
  });

  test(item.name+': leaving warns only while the result is pending or uncertain',async()=>{
    const h=await fixture(item);assert.equal(h.beforeUnload().defaultPrevented,false);
    const first=h.node(item.form).fire('submit');await tick();const original=posts(h)[0];
    assert.equal(h.beforeUnload().defaultPrevented,true,'Pending financial instructions must warn before their in-memory recovery state is lost');
    original.reject(new Error('Connection ended before acknowledgement'));await first;
    const uncertain=h.beforeUnload();assert.equal(uncertain.defaultPrevented,true);
    assert.doesNotMatch(String(uncertain.returnValue??''),/Original synthetic instruction|10\.00/,'Unload text must not expose the private instruction');
    const retrying=h.node(item.form).fire('submit');await tick();const retry=posts(h)[1];
    retry.resolve(item.acknowledge(retry),201);await tick();
    assert.equal(h.beforeUnload().defaultPrevented,false,'A matched acknowledgement resolves the mutation even before its display refresh');
    for(const read of pendingReads(h))read.resolve(snapshot());await retrying;
    assert.equal(h.beforeUnload().defaultPrevented,false);
  });

  test(item.name+': a different business cannot replace the uncertain instruction, and returning restores its retry',async()=>{
    const h=await fixture(item),first=h.node(item.form).fire('submit');await tick();const original=posts(h)[0];
    original.reject(new Error('Connection ended before acknowledgement'));await first;
    h.business(2);await loadFinance(h);
    const nextFields={...item.edits};if(item.form==='budgetAdjustForm')nextFields.budgetAdjustEnvelope='21';
    if(h.node(item.form)){fill(h,nextFields);h.node(item.form).fire('submit');await tick()}
    assert.equal(posts(h).length,1,'Another business cannot replace an unresolved instruction with a new mutation');
    assert.doesNotMatch(h.workspace.innerHTML,/Original synthetic instruction/,'The other business must not display the old private instruction');
    h.business(1);await loadFinance(h);fill(h,item.edits);h.node(item.form).fire('submit');await tick();const retry=posts(h)[1];
    assert.ok(retry);assert.equal(retry.options.headers['Idempotency-Key'],original.options.headers['Idempotency-Key']);
    assert.equal(retry.path,original.path);assert.equal(retry.options.body,original.options.body);
  });
}

for(const side of ['source','destination'])test('profile funds: invalid '+side+' business acknowledgement cannot masquerade as a personal scope',async()=>{
  const item=cases[0],h=harness(),data=snapshot();
  data.profile_fund_scopes.push({profile_role:'customer',business_id:null,currency_code:'PHP',transferable_balance:100});
  await loadFinance(h,data);fill(h,{...item.fields,
    profileFundFrom:side==='source'?'customer|0':'merchant|1',
    profileFundTo:side==='destination'?'customer|0':'merchant|1'
  });
  const first=h.node(item.form).fire('submit');await tick();const original=posts(h)[0];
  const malformed={...item.acknowledge(original),[side+'_business_id']:'invalid-business-id'};
  await finishResponse(h,first,original,malformed);
  assert.equal(h.toasts.length,0,'Invalid business identity must not normalize into a valid personal scope');
  const retrying=h.node(item.form).fire('submit');await tick();const retry=posts(h)[1];
  assert.ok(retry);assert.equal(retry.options.headers['Idempotency-Key'],original.options.headers['Idempotency-Key']);
  assert.equal(retry.options.body,original.options.body);
  await finishAcknowledged(h,item,retrying,retry);
  assert.equal(h.toasts.length,1,'A matching explicit-null personal scope remains a valid acknowledgement');
});
