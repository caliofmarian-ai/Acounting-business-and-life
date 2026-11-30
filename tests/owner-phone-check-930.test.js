import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {compareSales,expires,registerPhoneCheck,selectDraft} from '../phone-check/routes.js';
import {saleHistory} from '../product-sale-history.js';
import {applyVoiceOrderTurn} from '../merchant-voice-order-core.js';

const business={id:7,name:'Business',currency_code:'PHP'};
const row={product_name_snapshot:'Juice',quantity:1,revenue:'12.50',history_count:317,history_quantity:'350.25',history_revenue:'4500.50'};
const finance={commercial:{completed_merchandise_value:4570.5},cash_evidence:{confirmed_merchandise_received:4530.5},
  sources:{completed_order_value:70,confirmed_order_received:30,quick_sale_value:4500.5,quick_sale_portions:350.25,confirmed_quick_sale_received:4500.5}};

test('reconciliation uses complete history and isolates order value, cash and fractional portions',()=>{
  const result=compareSales([row],finance,business);
  assert.equal(result.result,'match');assert.equal(result.count,317);assert.equal(result.rows.length,1);
  assert.equal(compareSales([{...row,history_quantity:350}],finance,business).result,'mismatch');
  assert.equal(compareSales([row],{...finance,sources:{...finance.sources,confirmed_quick_sale_received:0}},business).result,'mismatch');
  assert.equal(compareSales([],{},business).result,'empty');
  assert.equal(compareSales([],finance,business).result,'mismatch');
});
test('existing history keeps its API contract and diagnostic totals precede the display limit',async()=>{
  for(const diagnostic of [true,false]){
    await saleHistory({query:async(sql,params)=>{
      assert.deepEqual(params,[7,diagnostic?5:250]);assert.equal(sql.includes('OVER()'),diagnostic);
      assert.match(sql,/ORDER BY ps.occurred_at DESC,ps.id DESC LIMIT/);
      assert.match(sql,/JOIN transactions t ON t.id=ps.transaction_id/);return {rows:[]};
    }},7,diagnostic);
  }
});
test('guided correction changes only an unposted draft built from the current real-catalog contract',()=>{
  const catalog=[{id:2,source_kind:'product',name:'Juice',active:true,available:true,selling_price:12.50,variant_mode:false,modifier_groups:[]}];
  const initial=selectDraft(catalog,7,'run');
  assert.equal(initial.lines[0].quantity,1);
  const revised=applyVoiceOrderTurn({businessId:7,sessionId:'run',catalog,previousDraft:initial,turn:{operations:[{action:'set_quantity',line_reference:'only',quantity:2}]}});
  assert.equal(revised.draft.lines[0].quantity,2);assert.equal(initial.lines[0].quantity,1);assert.equal(revised.can_create,false);
  assert.equal(selectDraft([{...catalog[0],available:false}],7,'run'),null);
});
test('owner gate denies other accounts, company aliases and expiry before data access, and accepts only real owner identity',async()=>{
  const routes=new Map(),app={get:(p,...v)=>routes.set('GET '+p,v),use:(p,...v)=>routes.set('USE '+p,v),post:(p,...v)=>routes.set('POST '+p,v)};
  let now=expires-1,id=2,mode='personal',next=0;
  registerPhoneCheck(app,{pool:null,identity:async()=>({account:{id,account_mode:mode}}),json:()=>()=>{},clock:()=>now});
  const gate=routes.get('USE /api/owner-phone-check')[0],res={set(){},status(code){this.code=code;return this},send(){}};
  await gate({},res,()=>next++);assert.equal(res.code,403);id=1;mode='company_test';
  await gate({},res,()=>next++);assert.equal(res.code,403);mode='personal';await gate({},res,()=>next++);assert.equal(next,1);
  now=expires;await gate({},res,()=>next++);assert.equal(res.code,410);assert.equal(next,1);
  assert.deepEqual([...routes.keys()].filter(k=>k.startsWith('POST')),['POST /api/owner-phone-check/guided','POST /api/owner-phone-check/result']);
});
test('phone entry has no route to confirmation, order creation, recording a sale or background microphone capture',()=>{
  const js=readFileSync(new URL('../phone-check/client.js',import.meta.url),'utf8');
  assert.doesNotMatch(js,/\/confirm|\/api\/product-sales|\/api\/orders\/create|MediaRecorder|getUserMedia|localStorage|sessionStorage/);
  assert.match(js,/el\('speak'\)\.onclick=/);assert.match(js,/rec\.start\(\)/);
});
