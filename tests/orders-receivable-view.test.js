import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {orderReceivableAmount,ordersReceivableTotal} from '../public/orders-receivable-view.js';

test('cancelled balance is excluded while active and completed credit remain receivable',()=>{
  const orders=[{order_status:'cancelled',outstanding_amount:'1.00'},
    {order_status:'accepted',outstanding_amount:'5.00'},
    {order_status:'completed',outstanding_amount:'7.00'}];
  assert.equal(ordersReceivableTotal(orders),12);
  assert.equal(orderReceivableAmount(orders[0]),0);
});

test('paid, part-paid and refunded cancellation snapshots never become new receipts or fees',()=>{
  const orders=[
    {order_status:'cancelled',payment_status:'unpaid',total:100,paid_amount:0,outstanding_amount:100},
    {order_status:'cancelled',payment_status:'partial',total:100,paid_amount:40,outstanding_amount:60},
    {order_status:'cancelled',payment_status:'paid',total:100,paid_amount:100,outstanding_amount:0},
    {order_status:'cancelled',payment_status:'refunded',total:100,paid_amount:0,outstanding_amount:100}
  ].map(Object.freeze);
  const before=JSON.stringify(orders);
  assert.equal(ordersReceivableTotal(Object.freeze(orders)),0);
  assert.equal(JSON.stringify(orders),before);
});

test('non-cancelled balances use recorded outstanding without reconstructing payment/refund money',()=>{
  const orders=[
    {order_status:'accepted',payment_status:'partial',total:100,paid_amount:80,outstanding_amount:20},
    {order_status:'completed',payment_status:'unpaid',total:50,paid_amount:0,outstanding_amount:12},
    {order_status:'completed',payment_status:'paid',total:100,paid_amount:100,outstanding_amount:0},
    {order_status:'completed',payment_status:'refunded',total:100,paid_amount:0,outstanding_amount:0}
  ];
  assert.equal(ordersReceivableTotal(orders),32);
});

test('invalid/negative balances cannot corrupt totals and currency totals stay at cents',()=>{
  const invalid=[undefined,null,'wrong',-1,Infinity,NaN].map(outstanding_amount=>({order_status:'accepted',outstanding_amount}));
  assert.equal(ordersReceivableTotal(invalid),0);
  assert.equal(ordersReceivableTotal([{outstanding_amount:0.1},{outstanding_amount:0.2}]),0.3);
});

function browser(orders){
  const board={innerHTML:'',classList:{contains:()=>false},querySelector:()=>({}),querySelectorAll:()=>[]};
  const document={readyState:'loading',hidden:false,addEventListener(){},getElementById:()=>null};
  const window={ABLSession:{authenticated:()=>true,csrfToken:()=>'test-session'},BusinessLifeProfileState:{surface:'profile',activeRole:'merchant',accountId:6,navigationEpoch:1}};
  const context=vm.createContext({window,document,Intl,Date,Number,JSON,orderReceivableAmount,ordersReceivableTotal,
    fetch:async path=>({ok:true,json:async()=>path==='/api/orders/mine'||path.startsWith('/api/orders/merchant/list')?orders:[]})});
  const source=readFileSync(new URL('../public/orders-ui.js',import.meta.url),'utf8');
  assert.match(source,/import \{orderReceivableAmount,ordersReceivableTotal\} from '\.\/orders-receivable-view\.js'/);
  vm.runInContext(source.replace(/^import .*\n/,''),context);
  context.board=board;
  // Rendering/balance functions execute their real product implementation. Only
  // unrelated interaction binders are stubbed because this test has no DOM parser.
  vm.runInContext("orderWorkspace=board;ordersMode='merchant';ordersOwner=orderIdentity();merchantBusinessId=4;bindHeader=()=>{};bindDirectSaleProductForm=()=>{};bindCounterForm=()=>{};bindMerchantActions=()=>{};",context);
  return{context,board};
}

test('fresh Merchant board excludes cancelled unpaid orders without excluding completed credit',async()=>{
  const orders=[{id:1,order_status:'cancelled',outstanding_amount:1,payment_status:'unpaid'},
    {id:2,order_status:'completed',outstanding_amount:7,payment_status:'unpaid'},
    {id:3,order_status:'accepted',outstanding_amount:5,payment_status:'partial'}];
  const {context,board}=browser(orders);
  await context.renderMerchantOrders(false);
  assert.match(board.innerHTML,/<small>Receivable<\/small><strong>₱12\.00<\/strong>/);
  assert.match(board.innerHTML,/<small>Active<\/small><strong>1<\/strong>/);
});

test('Customer summary/history shows cancelled unpaid order with no amount due and no Paid claim',async()=>{
  const orders=[{id:1,order_status:'cancelled',outstanding_amount:1,payment_status:'unpaid',total:1,
    business_name:'QA Store',order_number:'QA-1',created_at:'2026-10-26T12:00:00Z',fulfilment_method:'pickup'}];
  const {context,board}=browser(orders);
  vm.runInContext("window.BusinessLifeProfileState.activeRole='customer';ordersMode='customer';ordersOwner=orderIdentity();",context);
  await context.renderCustomerOrders(false);
  assert.match(board.innerHTML,/<small>Amount due<\/small><strong>₱0\.00<\/strong>/);
  assert.match(board.innerHTML,/<small>No amount due<\/small>/);
  assert.doesNotMatch(board.innerHTML,/<small>Paid<\/small>/);
  assert.equal(orders[0].outstanding_amount,1);assert.equal(orders[0].payment_status,'unpaid');
});

test('zero-balance copy preserves Paid and Refunded evidence without labelling an unpaid cancellation Paid',()=>{
  const {context}=browser([]);
  assert.equal(context.orderBalanceCopy({order_status:'cancelled',payment_status:'unpaid',outstanding_amount:1}),'<small>No amount due</small>');
  assert.equal(context.orderBalanceCopy({order_status:'completed',payment_status:'paid',outstanding_amount:0}),'<small>Paid</small>');
  assert.equal(context.orderBalanceCopy({order_status:'completed',payment_status:'refunded',outstanding_amount:0}),'<small>Refunded</small>');
});

test('My Money shows the original value, payment state and current amount due on each purchase',async()=>{
  const workspace={};
  const elements={profileMoneyWorkspace:workspace,shell:{},moneyBack:{}};
  const document={
    readyState:'loading',addEventListener(){},querySelectorAll:()=>[],
    getElementById:id=>elements[id]??null
  };
  const window={ABLSession:{authenticated:()=>true},BusinessLifeShell:{openFeatureWorkspace:()=>true}};
  const cases=[
    ['cancelled','unpaid','140.00','140.00','₱0.00'],
    ['accepted','partial','120.00','45.00','₱45.00'],
    ['completed','unpaid','75.00','17.25','₱17.25'],
    ['completed','paid','80.00','0.00','₱0.00'],
    ['cancelled','refunded','20.00','15.00','₱0.00']
  ];
  let recentOrders;
  const fetch=async path=>{
    assert.equal(path,'/api/profile-money/customer');
    return {ok:true,json:async()=>({recent_orders:recentOrders})};
  };
  const source=readFileSync(new URL('../public/profile-money-ui.js',import.meta.url),'utf8');
  const context=vm.createContext({document,window,fetch,orderReceivableAmount});
  vm.runInContext(source.replace(/^import .*\n/,''),context);
  for(const [order_status,payment_status,total,outstanding_amount,expectedDue] of cases){
    recentOrders=[Object.freeze({order_status,payment_status,total,outstanding_amount})];
    await window.BusinessLifeProfileMoney.openCustomerMoney();
    const card=workspace.innerHTML.split('<h2>Recent purchases</h2>')[1].split('</section>')[0];
    assert.ok(card.includes('<strong>₱'+total+'</strong>'));
    assert.ok(card.includes('<small>'+expectedDue+' due</small>'));
    assert.ok(card.includes('moneyStatus '+payment_status));
    assert.equal(card.includes('>Cancelled</span>'),order_status==='cancelled');
  }
});
