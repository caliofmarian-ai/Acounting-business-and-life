// #812 + #871 + #904: execute the full shipped Settings module with deferred
// synthetic requests. Numeric fidelity must also hold through retained intents.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {harness,snapshot,tick} from './helpers/profile-settings-money-harness.js';

const source=readFileSync(new URL('../public/profile-settings-ui.js',import.meta.url),'utf8');
const config=[
  ['saveProfileFundTransfer','profileFundAmount','profileFundStatus','/api/settings/profile-fund-transfers'],
  ['saveBudgetAllocation','budgetAdjustAmount','budgetAdjustStatus','/api/settings/budgets/11/entries'],
  ['saveBudgetTransfer','budgetTransferAmount','budgetTransferStatus','/api/settings/budget-transfers'],
  ['saveMoneyMovement','movementAmount','movementStatus','/api/settings/money-movements']
];
async function loaded(){
  const h=harness(),opening=h.open();h.requests[0].resolve(snapshot());await opening;await h.view('finance');
  // Keep numeric validation coverage for the existing dormant legacy handlers,
  // without exposing their forms in the actual application navigation.
  h.run("settingsWorkspace.insertAdjacentHTML('beforeend',budgetTransferForm()+moneyMovementForm());bindSettings()");
  const defaults={
    profileFundFrom:'merchant|1',profileFundTo:'supplier|2',
    budgetAdjustEnvelope:'11',budgetAdjustDirection:'credit',
    budgetTransferFrom:'11',budgetTransferTo:'12',
    movementType:'transfer',movementSource:'11',movementDestination:'12'
  };
  for(const[id,value]of Object.entries(defaults))h.node(id).value=value;
  return {...h,runHandler:name=>h.run(name+'({preventDefault(){}})'),
    writes:()=>h.requests.filter(request=>request.options.method==='POST'),
    refreshes:()=>h.requests.slice(1).filter(request=>!request.options.method)};
}
function acknowledgement(name,request){
  const p=JSON.parse(request.options.body);
  if(name==='saveProfileFundTransfer')return {
    id:101,public_id:'pft_'+'a'.repeat(32),...p,amount:Number(p.amount),status:'succeeded',
    transfer_type:'INTERNAL_PROFILE_FUNDS',platform_fee:0,provider_money_moved:false
  };
  if(name==='saveBudgetAllocation')return {
    id:'201',entry_key:request.options.headers['Idempotency-Key'],envelope_id:'11',...p,
    amount:Number(p.amount).toFixed(2),source_type:'manual_plan',source_id:'',actor_account_id:'1',
    balance_type:'planned_allocation',provider_money_moved:false
  };
  return {provider_money_moved:false,execution_status:'HOLD'};
}
async function complete(h,name,pending){
  const request=h.writes()[0];assert.ok(request,'Expected an actual mutation request');
  request.resolve(acknowledgement(name,request),201);await tick();
  const refresh=h.refreshes()[0];assert.ok(refresh,'Matching acknowledgement must refresh once');
  assert.equal(refresh.path,'/api/settings/finance');refresh.resolve(snapshot());await pending;
}

test('all four handlers reject original malformed or rounded amounts before network requests',async()=>{
  const invalid=['1e3','0x10','0.005','1.234','0','-1','1,000','1.0000000000000001','1000000000000','NaN','Infinity'];
  for(const[name,input,status]of config){
    for(const raw of invalid){
      const h=await loaded();h.node(input).value=raw;await h.runHandler(name);
      assert.equal(h.writes().length,0,name+' accepted '+raw);
      assert.equal(h.refreshes().length,0,name+' refreshed after invalid '+raw);
      assert.match(h.node(status).textContent,/PHP amount|positive PHP amount/,name+' error for '+raw);
    }
  }
});
test('all four Settings handlers transmit exact valid decimal strings, not Number coercions',async()=>{
  const valid=['0.01','1.23','123.40','999999999999.99','001.20'];
  for(const[name,input,status,path]of config){
    for(const raw of valid){
      const h=await loaded();h.node(input).value=raw;const pending=h.runHandler(name);
      await complete(h,name,pending);
      const writes=h.writes();assert.equal(writes.length,1,name+' should submit once for '+raw);
      assert.equal(writes[0].path,path);
      const payload=JSON.parse(writes[0].options.body);
      assert.equal(payload.amount,raw,name+' must retain decimal text');assert.equal(typeof payload.amount,'string');
      assert.equal(h.refreshes().length,1);
      const currentStatus=h.node(status);if(currentStatus)assert.doesNotMatch(currentStatus.textContent,/positive PHP amount/);
    }
  }
});
test('input text is trimmed but forbidden syntax is never silently converted',async()=>{
  const h=await loaded();h.node('movementAmount').value=' 12.50 ';
  const pending=h.runHandler('saveMoneyMovement');await complete(h,'saveMoneyMovement',pending);
  const request=h.writes()[0],payload=JSON.parse(request.options.body);
  assert.equal(payload.amount,'12.50');assert.equal(payload.currency_code,'PHP');assert.equal(payload.movement_type,'transfer');
  assert.equal(request.options.method,'POST');assert.match(request.options.headers['Idempotency-Key'],/^money-move-/);
  assert.equal(payload.source_financial_account_id,'11');assert.equal(payload.destination_financial_account_id,'12');
});
test('source preserves distinct Settings authority contexts and no cash/provider execution',()=>{
  assert.match(source,/function settingsAuthority\(/);assert.match(source,/function settingsAuthorityMatches\(/);
  assert.match(source,/function settingsExactPesoAmount\(id\)/);
  assert.doesNotMatch(source,/amount:Number\(document\.getElementById\('(profileFundAmount|budgetAdjustAmount|budgetTransferAmount|movementAmount)'\)/);
  for(const[,input]of config)assert.ok(source.includes("settingsExactPesoAmount('"+input+"')"));
});
