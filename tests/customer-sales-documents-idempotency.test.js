import test from 'node:test';
import assert from 'node:assert/strict';
import {registerCustomerSalesDocumentRoutes} from '../customer-sales-documents.js';

const orderFixture=()=>({
  id:123,business_id:44,customer_account_id:99,business_name:'Review shop',
  order_number:'REVIEW-123',order_status:'completed',payment_status:'partial',
  payment_method:'cash',currency_code:'PHP',created_at:'2026-11-29T10:00:00Z',
  subtotal:'130.00',delivery_fee:'15.00',total:'145.00',
  paid_amount:'70.00',outstanding_amount:'75.00',
  items:[{id:1,name_snapshot:'Goods',quantity:'2',unit_price_snapshot:'65.00',line_total:'130.00'}]
});
function deferred(){
  let resolve;const promise=new Promise(r=>{resolve=r});return{promise,resolve};
}

// Exercise the real HTTP handler and notification emitter. The fixture models
// persisted documents/attempts/events and PostgreSQL's per-session advisory
// lock; it deliberately does not replace the send orchestration with a stub.
function fixture({failAuditOnce=false,holdFirstDocument=false,failUnlock=false,lockTimeout=false}={}){
  const state={order:orderFixture(),documents:[],attempts:[],events:[],deliveries:[],
    authorized:true,selectedBusiness:44,verified:true,connections:0,releases:0,
    discarded:0,locks:0,unlocks:0,snapshotReads:0,activeConnections:0};
  const documentStarted=deferred(),documentRelease=deferred();
  let heldDocument=false,lockTail=Promise.resolve();
  const result=rows=>({rowCount:rows.length,rows:structuredClone(rows)});
  async function query(sql,p=[]){
    if(sql.startsWith('BEGIN')||sql.startsWith('SET LOCAL')||sql==='COMMIT'||sql==='ROLLBACK')return result([]);
    if(sql.includes('FROM accounts a'))return result(state.authorized?[{ok:1}]:[]);
    if(sql.includes('FROM account_business_preferences'))return result([{business_id:state.selectedBusiness}]);
    if(sql.includes('SELECT id FROM orders WHERE'))
      return result(state.order.id===p[0]&&state.order.business_id===p[1]?[{id:state.order.id}]:[]);
    if(sql.includes('SELECT o.*,b.name business_name')){state.snapshotReads++;return result([state.order]);}
    if(sql.includes('FROM order_items'))return result(state.order.items);
    if(sql.includes('FROM order_payments')||sql.includes('FROM order_status_events'))return result([]);
    if(sql.includes('SELECT email,email_verified_at FROM accounts'))
      return result([{email:'qa@example.test',email_verified_at:state.verified?'2026-11-01':null}]);
    if(sql.includes('FROM customer_sales_document_sends s')){
      const attempt=state.attempts.find(s=>{
        const d=state.documents.find(x=>x.id===s.document_id);
        return d.order_id===p[0]&&d.business_id===p[1]&&s.client_request_key===p[2];
      });
      return result(attempt?[{...state.documents.find(d=>d.id===attempt.document_id),request_actor:attempt.sent_by_account_id}]:[]);
    }
    if(sql.includes('INSERT INTO customer_sales_documents')){
      if(holdFirstDocument&&!heldDocument){heldDocument=true;documentStarted.resolve();await documentRelease.promise;}
      if(state.documents.some(d=>d.order_id===p[0]&&d.source_sha256===p[4]))return result([]);
      const d={id:state.documents.length+1,order_id:p[0],business_id:p[1],customer_account_id:p[2],
        document_class:p[3],source_sha256:p[4],snapshot_json:JSON.parse(p[5]),created_by_account_id:p[6]};
      state.documents.push(d);return result([d]);
    }
    if(sql.includes('SELECT * FROM customer_sales_documents WHERE order_id'))
      return result(state.documents.filter(d=>d.order_id===p[0]&&d.source_sha256===p[1]));
    if(sql.includes('SELECT id FROM customer_sales_documents'))return result(state.documents.filter(d=>d.id===p[0]));
    if(sql.includes('SELECT * FROM customer_sales_document_sends'))
      return result(state.attempts.filter(s=>s.document_id===p[0]&&s.client_request_key===p[1]));
    if(sql.includes('SELECT id FROM customer_sales_document_sends'))
      return result(state.attempts.filter(s=>s.document_id===p[0]&&['pending','queued'].includes(s.queue_status)));
    if(sql.includes('INSERT INTO customer_sales_document_sends')){
      const s={id:state.attempts.length+1,document_id:p[0],sent_by_account_id:p[1],customer_account_id:p[2],
        client_request_key:p[3],event_key:p[4],queue_status:'pending'};
      state.attempts.push(s);return result([s]);
    }
    if(sql.includes('INSERT INTO notification_events')){
      if(state.events.some(e=>e.key===p[0]))return result([]);
      const e={id:state.events.length+1,key:p[0],data:JSON.parse(p[11])};state.events.push(e);return result([{id:e.id}]);
    }
    if(sql.includes('SELECT id FROM notification_events'))return result(state.events.filter(e=>e.key===p[0]));
    if(sql.includes('SELECT preferred_locale'))return result([{preferred_locale:'en-PH'}]);
    if(sql.includes('INSERT INTO notification_recipients'))return result([{id:p[0]}]);
    if(sql.includes('FROM notification_preferences'))return result([]);
    if(sql.includes('INSERT INTO notification_deliveries')){
      const channel=sql.includes("'email'")?'email':'in_app';
      if(!state.deliveries.some(d=>d.eventId===p[0]&&d.channel===channel))state.deliveries.push({eventId:p[0],channel});
      return result([]);
    }
    if(sql.includes('UPDATE customer_sales_document_sends SET queue_status=$1')){
      if(failAuditOnce){failAuditOnce=false;throw Error('Audit result lost after notification COMMIT');}
      Object.assign(state.attempts.find(s=>s.id===p[2]),{queue_status:p[0],notification_event_id:p[1]});return result([]);
    }
    if(sql.includes("UPDATE customer_sales_document_sends SET queue_status='queue_failed'")){
      state.attempts.find(s=>s.id===p[0]).queue_status='queue_failed';return result([]);
    }
    throw Error('Unexpected idempotency SQL: '+sql);
  }
  const pool={query,async connect(){
    state.connections++;state.activeConnections++;
    let unlock=null;
    return{
      async query(sql,p=[]){
        if(sql.includes('pg_advisory_lock(')){
          if(lockTimeout)throw Object.assign(new Error('lock timeout'),{code:'55P03'});
          const prior=lockTail,next=deferred();lockTail=next.promise;
          await prior;unlock=next.resolve;state.locks++;return result([]);
        }
        if(sql.includes('pg_advisory_unlock(')){
          if(failUnlock)throw Error('Lost connection while releasing advisory lock');
          state.unlocks++;unlock?.();unlock=null;return result([{unlocked:true}]);
        }
        return query(sql,p);
      },
      release(error){state.releases++;state.activeConnections--;if(error)state.discarded++;unlock?.();unlock=null;}
    };
  }};
  const routes={};
  registerCustomerSalesDocumentRoutes({
    app:{use(){},get(){},post:(path,...handlers)=>{routes[path]=handlers.at(-1)}},
    pool,body:()=>{},identity:async req=>({account:{id:req.actor}})
  });
  async function send(key='same_transport_retry_12345',actor=81){
    let status=200,body,error;
    const response={status(value){status=value;return this},json(value){body=value;return this}};
    await routes['/api/notifications/order-sales-documents/orders/:id/send']({
      actor,params:{id:'123'},body:{business_id:44,client_request_key:key}
    },response,e=>{error=e;status=e.status||500;});
    return{status,body,error};
  }
  return{state,send,documentStarted:documentStarted.promise,releaseDocument:()=>documentRelease.resolve()};
}
const settleOrder=state=>Object.assign(state.order,{payment_status:'paid',paid_amount:'145.00',outstanding_amount:'0.00'});
const assertOneEmail=state=>{
  assert.equal(state.documents.length,1,'a retry cannot issue another economic snapshot');
  assert.equal(state.attempts.length,1,'the request remains pinned to its original durable attempt');
  assert.equal(state.events.length,1,'the emitter reuses the original event key');
  assert.equal(state.deliveries.filter(d=>d.channel==='email').length,1);
};

test('same-key retry after uncertain commit reuses original document despite a new payment',async()=>{
  const {state,send}=fixture({failAuditOnce:true});
  assert.equal((await send()).status,503);
  settleOrder(state);
  const retry=await send();
  assert.equal(retry.status,202);
  assert.equal(retry.body.document.paid,70);
  assert.equal(retry.body.document.amount_due,75);
  assert.equal(retry.body.delivery_status,'queued');
  assertOneEmail(state);
  assert.equal(state.snapshotReads,1,'read immutable pinned evidence without re-reading changed economics');
});

test('queued retry survives order cancellation but a new issuance stays forbidden',async()=>{
  const {state,send}=fixture();
  const first=await send();assert.equal(first.status,202);
  state.order.order_status='cancelled';
  const retry=await send();
  assert.equal(retry.status,200);assert.equal(retry.body.already_queued,true);
  assert.equal(retry.body.document.id,first.body.document.id);
  assertOneEmail(state);
  assert.equal((await send('new_deliberate_send_12345')).status,409);
  assertOneEmail(state);
});

test('concurrent same-key requests serialize before reading a changed order snapshot',async()=>{
  const h=fixture({holdFirstDocument:true});
  const first=h.send();await h.documentStarted;
  settleOrder(h.state);
  const second=h.send();
  // Let the second request reach the per-order lock while the first is held.
  await new Promise(resolve=>setImmediate(resolve));
  h.releaseDocument();
  const replies=await Promise.all([first,second]);
  assert.deepEqual(replies.map(r=>r.status),[202,200]);
  assert.ok(replies.every(r=>r.body.document.paid===70));
  assertOneEmail(h.state);
  assert.equal(h.state.snapshotReads,1);
  assert.equal(h.state.connections,2,'one leased connection per operation, including lock wait');
  assert.equal(h.state.activeConnections,0);
});

test('replaying a pinned document still requires current Merchant and recipient authority',async()=>{
  for(const change of ['membership','business','verified']){
    const {state,send}=fixture();assert.equal((await send()).status,202);
    if(change==='membership')state.authorized=false;
    if(change==='business')state.selectedBusiness=45;
    if(change==='verified')state.verified=false;
    const retry=await send();
    assert.equal(retry.status,change==='membership'?403:409,change);
    assertOneEmail(state);
    assert.equal(state.activeConnections,0);
  }
});

test('a new deliberate key may issue a new eligible payment snapshot',async()=>{
  const {state,send}=fixture();assert.equal((await send()).status,202);
  settleOrder(state);
  const latest=await send('new_deliberate_send_12345');
  assert.equal(latest.status,202);assert.equal(latest.body.document.paid,145);
  assert.equal(state.documents.length,2);assert.equal(state.events.length,2);
});

test('another Merchant operator cannot reuse a pinned key even after the order changes',async()=>{
  const {state,send}=fixture();assert.equal((await send()).status,202);
  settleOrder(state);
  const retry=await send('same_transport_retry_12345',82);
  assert.equal(retry.status,409);assert.match(retry.error.message,/another Merchant operator/);
  assertOneEmail(state);assert.equal(state.snapshotReads,1);
});

test('send releases its order lock and uses one physical connection even after uncertain queue result',async()=>{
  const {state,send}=fixture({failAuditOnce:true});
  assert.equal((await send()).status,503);
  assert.equal(state.connections,1);assert.equal(state.releases,1);
  assert.equal(state.locks,1);assert.equal(state.unlocks,1);
  assert.equal(state.activeConnections,0);
  assert.equal((await send()).status,202);assertOneEmail(state);
});

test('failed advisory unlock discards its connection so no session lock can leak into the pool',async()=>{
  const {state,send}=fixture({failUnlock:true});
  assert.equal((await send()).status,202);
  assert.equal(state.discarded,1);assert.equal(state.activeConnections,0);
  assertOneEmail(state);
});

test('order lock timeout is retryable and cannot issue or enqueue a document',async()=>{
  const {state,send}=fixture({lockTimeout:true});
  const reply=await send();
  assert.equal(reply.status,503);assert.match(reply.error.message,/same request key/);
  assert.equal(state.documents.length,0);assert.equal(state.events.length,0);
  assert.equal(state.snapshotReads,0);assert.equal(state.releases,1);
  assert.equal(state.discarded,1);assert.equal(state.activeConnections,0);
});
