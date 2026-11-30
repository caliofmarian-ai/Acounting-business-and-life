import test from 'node:test';
import assert from 'node:assert/strict';
import {receiptReceivingTransaction,receiptReceiving860Internals as internals} from '../receipt-receiving-core-860.js';
import {prepareInventoryPurchase} from '../inventory-purchase-transaction.js';
import {inventoryPurchaseFingerprint} from '../inventory-purchase-intent-core.js';

const base={business_id:10,document_id:20,draft_id:30,expected_version:2};
const input=()=>({...base,review_sha256:'a'.repeat(64),document_sha256:'b'.repeat(64),
  client_request_key:'receipt-test-860-request',confirm_received:true,
  items:[{inventory_id:40,location_id:50,location_sha256:'c'.repeat(64),expires_at:null,lot_code:''}]});
const options=body=>({businessId:10,accountId:5,input:body,verifyCurrentMerchantAuthority:async()=>true});

test('physical confirmation accepts only its explicit reviewed context and observed fields',()=>{
  assert.deepEqual(internals.normalizeInput(input(),{confirmation:true}),input());
  for(const patch of [{confirm_received:false},{business_id:'10e0'},{expected_version:0},
    {review_sha256:'ABC'},{client_request_key:' short '},{items:[]},{record_expense:true}])
    assert.throws(()=>internals.normalizeInput({...input(),...patch},{confirmation:true}));
  for(const patch of [{lot_code:12},{lot_code:' hidden '},{expires_at:'2026-02-30'},
    {expires_at:'2026-11-30T00:00:00Z'},{location_id:0},{location_sha256:'no'},
    {purchase_quantity:9},{total_cost:1}]){
    const body=input();body.items[0]={...body.items[0],...patch};
    assert.throws(()=>internals.normalizeInput(body,{confirmation:true}));
  }
  assert.equal(internals.normalizeInput({...input(),items:[{...input().items[0],expires_at:'2028-02-29'}]},
    {confirmation:true}).items[0].expires_at,'2028-02-29');
});

test('same grouped product cannot be posted twice and item order does not change confirmation identity',()=>{
  const first=input(),second={...first,items:[{...first.items[0],inventory_id:41},first.items[0]]};
  const reversed={...second,items:[...second.items].reverse()};
  const a=internals.normalizeInput(second,{confirmation:true});
  const b=internals.normalizeInput(reversed,{confirmation:true});
  assert.equal(inventoryPurchaseFingerprint(a),inventoryPurchaseFingerprint(b));
  assert.throws(()=>internals.normalizeInput({...first,items:[first.items[0],first.items[0]]},{confirmation:true}));
  assert.notEqual(internals.intentKey(a,5,40),internals.intentKey(a,6,40));
  assert.notEqual(internals.intentKey(a,5,40),internals.intentKey(a,5,41));
  assert.notEqual(internals.intentKey(a,5,40),internals.intentKey({...a,client_request_key:'another-receipt-request'},5,40));
});

test('exact decimal validator never rounds nonrepresentable money or quantities',()=>{
  const check=(value,scale=2)=>internals.decimal(value,{scale,max:999999999999n,label:'Amount'});
  assert.equal(check('12.30'),1230n);
  assert.equal(check('0.001',6),1000n);
  assert.equal(check('12.30000'),1230n);
  for(const value of ['1.001','-0.00','1e2','1,000.00','NaN',' 12.00','Infinity','10000000000'])
    assert.throws(()=>check(value));
  assert.equal(internals.decimalText(1000n,6),'0.001000');
});

test('extracted single-purchase preparation preserves existing paid/create-only input semantics',()=>{
  const paid=prepareInventoryPurchase({item:'Rice',purchase_quantity:2,purchase_unit:'kg',total_cost:'50.00'});
  assert.equal(paid.account,'cash');assert.equal(paid.purchase.base_quantity,2000);
  assert.equal(paid.purchase.base_unit,'g');assert.equal(paid.purchase.total_cost,50);
  assert.equal(paid.instructions.record_expense,undefined);
  assert.throws(()=>prepareInventoryPurchase({inventory_id:1,create_only:true}),e=>e.status===400);
  const stockOnly=prepareInventoryPurchase({inventory_id:1,purchase_quantity:'3.000',purchase_unit:'unit',
    total_cost:'15.00',account:'other',record_expense:false,expires_at:'2026-12-15'});
  assert.equal(stockOnly.account,'other');assert.equal(stockOnly.instructions.record_expense,false);
  assert.equal(stockOnly.expiryAt,'2026-12-15T15:59:59.000Z');
});

function readOnlyClient({beginFailure=false,commitFailure=false,rollbackFailure=false,missingDocument=false,onQuery}={}){
  const calls=[];
  return {calls,async query(sql){
    calls.push(sql.trim());await onQuery?.(sql);
    if(sql==='BEGIN'&&beginFailure)throw Error('lost BEGIN acknowledgement');
    if(sql==='COMMIT'&&commitFailure)throw Error('lost COMMIT acknowledgement');
    if(sql==='ROLLBACK'&&rollbackFailure)throw Error('lost ROLLBACK acknowledgement');
    if(sql.includes('FROM receipt_intelligence_receivings'))return{rowCount:0,rows:[]};
    if(sql.includes('FROM merchant_purchase_documents'))return{rowCount:missingDocument?0:1,rows:missingDocument?[]:[{id:20}]};
    if(['BEGIN','COMMIT','ROLLBACK'].includes(sql))return{rowCount:0,rows:[]};
    throw Error('Unexpected SQL in read-only operation: '+sql);
  }};
}

test('read-only absent reconciliation does not prove rollback and never posts a purchase',async()=>{
  const client=readOnlyClient();let checks=0;
  const result=await receiptReceivingTransaction(client,{...options(input()),verifyCurrentMerchantAuthority:async()=>{checks++;return true}},
    {mode:'reconcile',writer:()=>assert.fail('Read-only must not call the writer')});
  assert.deepEqual(result,{status:'not_found',can_retry:false,stock_posted:false,payment_recorded:false,expense_recorded:false});
  assert.equal(checks,2);assert.equal(client.calls.filter(sql=>sql==='COMMIT').length,1);
  assert.ok(client.calls.every(sql=>!/^INSERT|^UPDATE|^DELETE/.test(sql)));
});

test('wrong origin and invalid confirmation fail before any database operation',async()=>{
  const client={query:()=>assert.fail('Invalid confirmation cannot access PostgreSQL')};
  await assert.rejects(receiptReceivingTransaction(client,options({...input(),business_id:11})),e=>e.status===409);
  await assert.rejects(receiptReceivingTransaction(client,options({...input(),confirm_received:false})),e=>e.status===400);
});

test('reconciliation revalidates live authority before evidence and before COMMIT',async()=>{
  for(const stage of ['after-lock','before-commit']){
    const client=readOnlyClient();
    await assert.rejects(receiptReceivingTransaction(client,{...options(input()),
      verifyCurrentMerchantAuthority:async(_tx,context)=>context.stage!==stage},{mode:'reconcile'}),
      e=>e.status===403&&e.code==='RECEIPT_RECEIVING_FORBIDDEN');
    assert.equal(client.calls.at(-1),'ROLLBACK');assert.ok(!client.calls.includes('COMMIT'));
  }
});

test('reconciliation cannot retarget replaced instructions across asynchronous authorization',async()=>{
  const opt=options(input()),client=readOnlyClient();
  opt.verifyCurrentMerchantAuthority=async()=>{opt.input={...opt.input,business_id:11};return true};
  await assert.rejects(receiptReceivingTransaction(client,opt,{mode:'reconcile'}),e=>e.status===409);
  assert.equal(client.calls.at(-1),'ROLLBACK');
});

test('BEGIN, COMMIT and failed ROLLBACK retire the connection and preserve unknown outcome',async()=>{
  for(const [config,code] of [
    [{beginFailure:true},'RECEIPT_RECEIVING_BEGIN_UNKNOWN'],
    [{commitFailure:true},'RECEIPT_RECEIVING_COMMIT_UNKNOWN'],
    [{rollbackFailure:true,missingDocument:true},'RECEIPT_RECEIVING_ROLLBACK_UNKNOWN']
  ]){
    const client=readOnlyClient(config);
    await assert.rejects(receiptReceivingTransaction(client,options(input()),{mode:'reconcile'}),
      e=>e.status===503&&e.code===code&&e.discardClient===true);
    assert.ok(client.calls.every(sql=>!/^INSERT|^UPDATE|^DELETE/.test(sql)));
  }
});

test('foreign document reconciliation returns a definitive denial only after successful rollback',async()=>{
  const client=readOnlyClient({missingDocument:true});
  await assert.rejects(receiptReceivingTransaction(client,options(input()),{mode:'reconcile'}),e=>e.status===404);
  assert.equal(client.calls.at(-1),'ROLLBACK');
});

test('reconciliation rejects saved evidence that does not explicitly confirm posted stock',async()=>{
  for(const stockPosted of [false,undefined]){
    const body=input(),client=readOnlyClient(),query=client.query.bind(client);
    client.query=async sql=>{
      if(sql.includes('FROM receipt_intelligence_receivings'))return{rowCount:1,rows:[{
        id:60,account_id:5,document_id:20,client_request_key:body.client_request_key,
        request_sha256:inventoryPurchaseFingerprint(body),request_json:body,
        response_json:{status:'received',document_id:20,purchases:[{purchase_id:70}],
          stock_posted:stockPosted,payment_recorded:false,expense_recorded:false}
      }]};
      return query(sql);
    };
    await assert.rejects(receiptReceivingTransaction(client,options(body),{mode:'reconcile'}),
      error=>error.status===409&&/saved receiving result requires reconciliation/.test(error.message));
    assert.equal(client.calls.at(-1),'ROLLBACK');assert.ok(!client.calls.includes('COMMIT'));
  }
});
