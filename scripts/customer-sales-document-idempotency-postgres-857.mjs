// Disposable PostgreSQL 16 acceptance only. No notification worker/provider is
// started: real queue rows are evidence, and no customer email can leave CI.
import assert from 'node:assert/strict';
import pg from 'pg';
import {ensureCustomerSalesDocumentsSchema,registerCustomerSalesDocumentRoutes} from '../customer-sales-documents.js';

if(process.env.ABL_SALES_SNAPSHOT_CI!=='1'||process.env.PGHOST!=='127.0.0.1'||
   process.env.PGDATABASE!=='abl_sales_snapshot_ci')
  throw Error('Refusing non-isolated PostgreSQL target');
const config={host:process.env.PGHOST,port:Number(process.env.PGPORT||5432),
  database:process.env.PGDATABASE,user:process.env.PGUSER,password:process.env.PGPASSWORD};
const schema='sales_idempotency_857_'+process.pid;
const admin=new pg.Client(config);
const poolConfig={...config,options:'-c search_path='+schema,connectionTimeoutMillis:1500};
const pool=new pg.Pool({...poolConfig,max:2}),single=new pg.Pool({...poolConfig,max:1});
const lockKey=id=>'customer-sales-document-order:'+id;
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
function deferred(){let resolve;const promise=new Promise(r=>{resolve=r});return{promise,resolve};}
async function observe(promise,label){
  let timeout;
  try{
    return await Promise.race([promise,new Promise((_,reject)=>{
      timeout=setTimeout(()=>reject(Error('Timed out observing '+label)),10000);
    })]);
  }finally{clearTimeout(timeout)}
}
function observedPool(source,{before=async()=>{},after=async()=>{}}={}){
  return{
    query:(...args)=>source.query(...args),
    async connect(){
      const client=await source.connect();
      return{
        async query(sql,params){
          await before(sql,params,client);
          const response=await client.query(sql,params);
          await after(sql,params,response,client);
          return response;
        },
        release:error=>client.release(error)
      };
    }
  };
}
function sender(db){
  const routes={};
  registerCustomerSalesDocumentRoutes({
    app:{use(){},get(){},post:(path,...handlers)=>{routes[path]=handlers.at(-1)}},
    pool:db,body:()=>{},identity:async req=>({account:{id:req.actor}})
  });
  return async (orderId,key,actor=81)=>{
    let status=200,body,error;
    const response={status(value){status=value;return this},json(value){body=value;return this}};
    await routes['/api/notifications/order-sales-documents/orders/:id/send']({
      actor,params:{id:String(orderId)},body:{business_id:44,client_request_key:key}
    },response,e=>{error=e;status=e.status||500;});
    return{status,body,error};
  };
}
let heldAdminKey=null,releaseDocument=null;
await admin.connect();
try{
  await admin.query('CREATE SCHEMA '+schema);
  await admin.query('SET search_path TO '+schema);
  await admin.query(`
    CREATE TABLE accounts(id BIGINT PRIMARY KEY,email TEXT,email_verified_at TIMESTAMPTZ,
      preferred_locale TEXT,active_role TEXT);
    CREATE TABLE businesses(id BIGINT PRIMARY KEY,name TEXT NOT NULL);
    CREATE TABLE profiles(account_id BIGINT,role TEXT,enabled BOOLEAN);
    CREATE TABLE profile_business_bindings(account_id BIGINT,business_id BIGINT,role TEXT,status TEXT);
    CREATE TABLE business_memberships(account_id BIGINT,business_id BIGINT,active BOOLEAN);
    CREATE TABLE account_business_preferences(account_id BIGINT,role TEXT,business_id BIGINT);
    CREATE TABLE orders(id BIGINT PRIMARY KEY,business_id BIGINT NOT NULL,customer_account_id BIGINT NOT NULL,
      order_number TEXT,created_at TIMESTAMPTZ NOT NULL,order_status TEXT,payment_status TEXT,
      payment_method TEXT,currency_code TEXT,subtotal NUMERIC(12,2),delivery_fee NUMERIC(12,2),
      total NUMERIC(12,2),paid_amount NUMERIC(12,2),outstanding_amount NUMERIC(12,2));
    CREATE TABLE order_items(id BIGINT PRIMARY KEY,order_id BIGINT,name_snapshot TEXT,quantity NUMERIC(12,3),
      unit_price_snapshot NUMERIC(12,2),line_total NUMERIC(12,2));
    CREATE TABLE order_payments(id BIGINT,order_id BIGINT,amount NUMERIC(12,2),account TEXT,method_code TEXT,
      provider_code TEXT,provider_reference TEXT,status TEXT,created_at TIMESTAMPTZ);
    CREATE TABLE order_status_events(id BIGSERIAL PRIMARY KEY,order_id BIGINT,from_status TEXT,to_status TEXT,note TEXT,created_at TIMESTAMPTZ);
    CREATE TABLE notification_events(id BIGSERIAL PRIMARY KEY,event_key TEXT UNIQUE,event_code TEXT,
      source_service TEXT,entity_type TEXT,entity_id TEXT,correlation_id TEXT,category TEXT,priority TEXT,
      mandatory BOOLEAN,email_default BOOLEAN,push_default BOOLEAN,data_json JSONB);
    CREATE TABLE notification_recipients(id BIGSERIAL PRIMARY KEY,event_id BIGINT,account_id BIGINT,
      role_hint TEXT,locale TEXT,UNIQUE(event_id,account_id));
    CREATE TABLE notification_preferences(account_id BIGINT,category TEXT,profile_role TEXT,
      in_app_enabled BOOLEAN,email_enabled BOOLEAN,push_enabled BOOLEAN);
    CREATE TABLE notification_deliveries(id BIGSERIAL PRIMARY KEY,recipient_id BIGINT,channel TEXT,
      provider TEXT,status TEXT,attempt_count INTEGER,delivered_at TIMESTAMPTZ,UNIQUE(recipient_id,channel));
    INSERT INTO accounts VALUES
      (81,'operator-a@example.test',NOW(),'en-PH','merchant'),
      (82,'operator-b@example.test',NOW(),'en-PH','merchant'),
      (99,'customer@example.test',NOW(),'en-PH','customer');
    INSERT INTO businesses VALUES(44,'CI Merchant');
    INSERT INTO profiles VALUES(81,'merchant',TRUE),(82,'merchant',TRUE);
    INSERT INTO profile_business_bindings VALUES(81,44,'merchant','active'),(82,44,'merchant','active');
    INSERT INTO business_memberships VALUES(81,44,TRUE),(82,44,TRUE);
    INSERT INTO account_business_preferences VALUES(81,'merchant',44),(82,'merchant',44);
  `);
  await ensureCustomerSalesDocumentsSchema(pool);
  for(const orderId of [101,102,103,104,105]){
    await admin.query(`INSERT INTO orders VALUES($1,44,99,$2,'2026-11-29T10:00:00Z',
      'completed','partial','cash','PHP',130,15,145,70,75)`,[orderId,'CI-'+orderId]);
    await admin.query(`INSERT INTO order_items VALUES($1,$1,'CI goods',2,65,130)`,[orderId]);
  }
  const counts=async orderId=>{
    const q=await admin.query(`SELECT
      (SELECT count(*)::int FROM customer_sales_documents WHERE order_id=$1) documents,
      (SELECT count(*)::int FROM customer_sales_document_sends s JOIN customer_sales_documents d
        ON d.id=s.document_id WHERE d.order_id=$1) attempts,
      (SELECT count(DISTINCT e.id)::int FROM notification_events e JOIN customer_sales_document_sends s
        ON s.event_key=e.event_key JOIN customer_sales_documents d ON d.id=s.document_id WHERE d.order_id=$1) events,
      (SELECT count(*)::int FROM notification_deliveries x JOIN notification_recipients r ON r.id=x.recipient_id
        JOIN notification_events e ON e.id=r.event_id JOIN customer_sales_document_sends s ON s.event_key=e.event_key
        JOIN customer_sales_documents d ON d.id=s.document_id WHERE d.order_id=$1 AND x.channel='email') emails`,[orderId]);
    return q.rows[0];
  };
  const one={documents:1,attempts:1,events:1,emails:1};
  const settle=orderId=>admin.query("UPDATE orders SET paid_amount=145,outstanding_amount=0,payment_status='paid' WHERE id=$1",[orderId]);

  let loseAudit=true;
  const uncertain=sender(observedPool(pool,{before:async sql=>{
    if(loseAudit&&sql.includes('UPDATE customer_sales_document_sends SET queue_status=$1')){
      loseAudit=false;throw Error('Injected audit outage after real notification COMMIT');
    }
  }}));
  const key101='postgres_ambiguous_101';
  const firstAttempt=await uncertain(101,key101);
  assert.equal(firstAttempt.status,503,firstAttempt.error?.message);
  await settle(101);
  const recovered=await uncertain(101,key101);
  assert.equal(recovered.status,202);assert.equal(recovered.body.document.paid,70);
  assert.deepEqual(await counts(101),one);
  await admin.query("UPDATE orders SET order_status='cancelled' WHERE id=101");
  const replay=await uncertain(101,key101);
  assert.equal(replay.status,200);assert.equal(replay.body.already_queued,true);
  assert.equal(replay.body.document.id,recovered.body.document.id);
  assert.equal((await uncertain(101,'postgres_fresh_cancelled_101')).status,409);
  assert.deepEqual(await counts(101),one);

  const documentInserted=deferred(),documentGate=deferred(),secondWaiting=deferred();
  releaseDocument=documentGate.resolve;
  let inserts=0,lockCalls=0,snapshotReads=0;
  const concurrent=sender(observedPool(pool,{
    before:async(sql,p,client)=>{
      if(sql.includes('pg_advisory_lock(')&&p[0]===lockKey(102)&&++lockCalls===2)
        secondWaiting.resolve(client.processID);
      if(sql.includes('SELECT o.*,b.name business_name')&&Number(p[0])===102)snapshotReads++;
    },
    after:async(sql,p)=>{
      // pg returns BIGINT identities as strings; observe the real insert's
      // numeric identity rather than waiting forever for a JS number.
      if(sql.includes('INSERT INTO customer_sales_documents')&&Number(p[0])===102&&++inserts===1){
        documentInserted.resolve();await documentGate.promise;
      }
    }
  }));
  const first=concurrent(102,'postgres_concurrent_102');
  await observe(documentInserted.promise,'first immutable document insert');
  await settle(102);
  const second=concurrent(102,'postgres_concurrent_102');
  const secondPid=await observe(secondWaiting.promise,'second request lock wait');
  let waiterObserved=false;
  for(let i=0;i<100;i++){
    const waiting=await admin.query("SELECT 1 FROM pg_locks WHERE pid=$1 AND locktype='advisory' AND NOT granted",[secondPid]);
    if(waiting.rowCount){waiterObserved=true;break;}
    await delay(20);
  }
  assert.equal(waiterObserved,true,'second request must block before taking a new economic snapshot');
  documentGate.resolve();releaseDocument=null;
  const concurrentResults=await Promise.all([first,second]);
  assert.deepEqual(concurrentResults.map(r=>r.status),[202,200]);
  assert.ok(concurrentResults.every(r=>r.body.document.paid===70));
  assert.equal(snapshotReads,1);assert.deepEqual(await counts(102),one);
  assert.equal((await concurrent(102,'postgres_concurrent_102',82)).status,409,
    'a second authorized operator cannot steal a pinned request after its order changes');
  assert.deepEqual(await counts(102),one);

  await single.query("SET lock_timeout='173ms'");
  const singleSend=sender(single);
  assert.equal((await singleSend(103,'postgres_single_connection_103')).status,202);
  assert.equal((await single.query('SHOW lock_timeout')).rows[0].lock_timeout,'173ms',
    'the bounded wait cannot alter a reused connection setting');
  assert.equal((await single.query("SELECT count(*)::int AS n FROM pg_locks WHERE pid=pg_backend_pid() AND locktype='advisory'")).rows[0].n,0);
  assert.deepEqual(await counts(103),one);

  heldAdminKey=lockKey(104);
  await admin.query('SELECT pg_advisory_lock(hashtextextended($1,0))',[heldAdminKey]);
  const timeoutStart=Date.now();
  const timedOut=await singleSend(104,'postgres_bounded_wait_104');
  assert.equal(timedOut.status,503);assert.match(timedOut.error.message,/same request key/);
  assert.ok(Date.now()-timeoutStart<15000,'a competing sender cannot wait indefinitely');
  assert.deepEqual(await counts(104),{documents:0,attempts:0,events:0,emails:0});
  await admin.query('SELECT pg_advisory_unlock(hashtextextended($1,0))',[heldAdminKey]);heldAdminKey=null;

  const waitStarted=deferred();
  const revokeWhileWaiting=sender(observedPool(pool,{before:async(sql,p)=>{
    if(sql.includes('pg_advisory_lock(')&&p[0]===lockKey(105))waitStarted.resolve();
  }}));
  heldAdminKey=lockKey(105);
  await admin.query('SELECT pg_advisory_lock(hashtextextended($1,0))',[heldAdminKey]);
  const unauthorized=revokeWhileWaiting(105,'postgres_revoke_while_waiting_105');
  await observe(waitStarted.promise,'revoked sender lock wait');
  await admin.query('UPDATE business_memberships SET active=FALSE WHERE account_id=81');
  await admin.query('SELECT pg_advisory_unlock(hashtextextended($1,0))',[heldAdminKey]);heldAdminKey=null;
  assert.equal((await unauthorized).status,403);
  assert.deepEqual(await counts(105),{documents:0,attempts:0,events:0,emails:0});
  console.log('PASS: real PostgreSQL stable receipt retries, changed/cancelled orders, concurrent first sends, operator isolation, one-connection pool, bounded lock wait and post-wait revocation');
}finally{
  releaseDocument?.();
  if(heldAdminKey)await admin.query('SELECT pg_advisory_unlock(hashtextextended($1,0))',[heldAdminKey]).catch(()=>{});
  await Promise.allSettled([pool.end(),single.end()]);
  await admin.query('DROP SCHEMA IF EXISTS '+schema+' CASCADE').catch(()=>{});
  await admin.end();
}
