import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import pg from 'pg';
import {
  customerSalesDocumentInternals,ensureCustomerSalesDocumentsSchema,
  registerCustomerSalesDocumentRoutes
} from '../customer-sales-documents.js';

const {documentEmailDelivery,publicDocumentsWithEmailDelivery}=customerSalesDocumentInternals;
const requested='2026-11-30T01:00:00.000Z',updated='2026-11-30T01:01:00.000Z';
const providerAt='2026-11-30T01:02:00.000Z';
const attempt=(changes={})=>({send_id:'11',send_customer_matches:true,queue_status:'queued',
  requested_at:new Date(requested),delivery_id:'31',delivery_status:'delivered',provider:'resend',
  provider_status:'accepted',delivery_updated_at:new Date(updated),
  provider_event_type:null,provider_event_at:null,...changes});
const document=(id=1)=>({id:String(id),order_id:String(1000+id),business_id:'44',customer_account_id:'99',
  document_class:'order_summary',created_at:requested,snapshot_json:{order_number:'QA-'+id,
    business_name:'Synthetic merchant',currency_code:'PHP',total:10,merchant_recorded_payment:0,amount_due:10}});

test('email status distinguishes queued, provider acceptance and evidenced recipient-server delivery',()=>{
  assert.deepEqual(documentEmailDelivery({send_id:null}),{status:'not_requested',requested_at:null,updated_at:null});
  for(const status of ['pending','queue_failed'])assert.deepEqual(
    documentEmailDelivery(attempt({queue_status:status})),{status,requested_at:requested,updated_at:requested});
  for(const status of ['queued','delivering','retry','not_configured','skipped','failed'])
    assert.equal(documentEmailDelivery(attempt({delivery_status:status,provider_status:''})).status,status);
  assert.deepEqual(documentEmailDelivery(attempt()),
    {status:'accepted',requested_at:requested,updated_at:updated});
  for(const status of ['sent','delivered','delivery_delayed','bounced','complained','failed','suppressed']){
    assert.deepEqual(documentEmailDelivery(attempt({provider_event_type:'email.'+status,provider_event_at:providerAt})),
      {status,requested_at:requested,updated_at:providerAt});
  }
});

test('email status fails closed without exact recipient, email row or canonical provider evidence',()=>{
  for(const changes of [
    {send_customer_matches:false},{queue_status:'future_state'},
    {delivery_id:null},{delivery_id:undefined},
    {provider_status:''},{provider_status:'delivered'},
    {provider:'other'},{delivery_status:'future_state'},
    ...['unknown','toString','constructor','__proto__'].map(provider_event_type=>({provider_event_type}))
  ])assert.equal(documentEmailDelivery(attempt(changes)).status,'unknown',JSON.stringify(changes));
  assert.equal(documentEmailDelivery(attempt({queue_status:'pending',provider_event_type:'email.delivered'})).status,
    'pending','a later pending request cannot borrow an earlier delivery outcome');
  assert.deepEqual(documentEmailDelivery(null),{status:'unknown',requested_at:null,updated_at:null});
});

test('email projection contains only bounded status and normalized timestamps, never private provider payload',()=>{
  const value=documentEmailDelivery(attempt({
    recipient_email:'private@example.test',error_code:'private provider payload',provider_reference:'secret-reference',
    provider_event_id:'private-event',requested_at:'2026-11-30T09:00:00+08:00',
    delivery_updated_at:'2026-11-30T09:01:00+08:00'
  }));
  assert.deepEqual(value,{status:'accepted',requested_at:requested,updated_at:updated});
  assert.deepEqual(Object.keys(value),['status','requested_at','updated_at']);
  for(const invalid of [null,undefined,'','invalid',0,true,'2026-11-30T01:00:00',new Date('invalid')]){
    const projected=documentEmailDelivery(attempt({requested_at:invalid,delivery_updated_at:invalid}));
    assert.equal(projected.requested_at,null);
    assert.equal(projected.updated_at,null);
  }
});

function routeHarness({pool,identity}){
  const routes={};
  registerCustomerSalesDocumentRoutes({app:{use(){},post(){},get(path,...handlers){routes[path]=handlers.at(-1)}},
    pool,identity,body(){}});
  return async(path,req={})=>{
    let body=null,error=null;
    const response={json(value){body=value;return this}};
    await routes['/api/notifications/order-sales-documents'+path]({params:{id:'1'},query:{business_id:'44'},...req},
      response,value=>{error=value});
    return{body,error};
  };
}
function deferred(){let resolve;return{promise:new Promise(r=>{resolve=r}),resolve:()=>resolve()};}

test('all new delivery reads finish before the existing account and Merchant authorization rechecks',async()=>{
  for(const [path,actor,change,expected] of [
    ['/my',99,'account',401],['/:id',99,'account',401],
    ['/business',81,'membership',403],['/:id',81,'membership',403],
    ['/business',81,'business',409],['/:id',81,'business',409]
  ]){
    const started=deferred(),release=deferred();
    let currentActor=actor,member=true,business=44,projectionReads=0;
    const pool={async query(sql){
      if(sql.includes('latest.id AS send_id')){
        projectionReads++;started.resolve();await release.promise;
        return{rows:[{document_id:'1',...attempt({provider_event_type:'email.delivered',provider_event_at:providerAt})}]};
      }
      if(sql.includes('FROM accounts a'))return{rowCount:member?1:0};
      if(sql.includes('FROM account_business_preferences'))return{rows:[{business_id:business}]};
      return{rowCount:1,rows:[document()]};
    }};
    const run=routeHarness({pool,identity:async()=>({account:{id:currentActor}})});
    const pending=run(path);
    await started.promise;
    if(change==='account')currentActor=100;
    if(change==='membership')member=false;
    if(change==='business')business=45;
    release.resolve();
    const result=await pending;
    assert.equal(result.error?.status,expected,path+' '+change);
    assert.equal(result.body,null,'no private document or email state may escape after revocation');
    assert.equal(projectionReads,1);
  }
});

test('guest and unauthorized document readers never execute the new delivery projection',async()=>{
  let projectionReads=0;
  const pool={async query(sql){
    if(sql.includes('latest.id AS send_id')){projectionReads++;throw Error('private delivery lookup reached')}
    if(sql.includes('FROM accounts a'))return{rowCount:0};
    return{rowCount:1,rows:[document()]};
  }};
  const guest=routeHarness({pool,identity:async()=>{throw Object.assign(Error('Sign in required'),{status:401})}});
  for(const path of ['/my','/business','/:id']){
    const result=await guest(path);assert.equal(result.error?.status,401);assert.equal(result.body,null);
  }
  const foreign=routeHarness({pool,identity:async()=>({account:{id:100}})});
  assert.equal((await foreign('/:id')).error?.status,404);
  assert.equal((await foreign('/business')).error?.status,403);
  assert.equal(projectionReads,0);
});

test('an authorized 100-document page adds one batched lookup and never mutates immutable snapshots',async()=>{
  const originals=Array.from({length:100},(_,i)=>document(i+1));
  const before=JSON.stringify(originals);let queries=0;
  const pool={async query(sql,params){
    queries++;assert.deepEqual(params,[originals.map(row=>Number(row.id))]);
    return{rows:originals.map(row=>({document_id:row.id,send_id:null}))};
  }};
  const result=await publicDocumentsWithEmailDelivery(pool,originals);
  assert.equal(queries,1);assert.equal(result.length,100);
  assert(result.every(row=>row.email_delivery.status==='not_requested'));
  assert.equal(JSON.stringify(originals),before);
  assert.deepEqual(await publicDocumentsWithEmailDelivery(pool,[]),[]);
  assert.equal(queries,1,'an empty archive does not query notifications');
});

test('PostgreSQL: exact email evidence, deterministic latest attempt and scoped private routes',{
  skip:process.env.ABL_SALES_SNAPSHOT_CI!=='1'
},async()=>{
  if(process.env.PGHOST!=='127.0.0.1'||process.env.PGDATABASE!=='abl_sales_snapshot_ci')
    throw Error('Refusing non-isolated PostgreSQL target');
  const config={host:process.env.PGHOST,port:Number(process.env.PGPORT||5432),database:process.env.PGDATABASE,
    user:process.env.PGUSER,password:process.env.PGPASSWORD};
  const schema='sales_delivery_857_'+process.pid+'_'+crypto.randomBytes(4).toString('hex');
  const admin=new pg.Client(config),pool=new pg.Pool({...config,options:'-c search_path='+schema,max:2});
  await admin.connect();
  try{
    await admin.query('CREATE SCHEMA '+schema);
    await pool.query(`
      CREATE TABLE accounts(id BIGINT PRIMARY KEY,active_role TEXT);
      CREATE TABLE businesses(id BIGINT PRIMARY KEY);
      CREATE TABLE orders(id BIGINT PRIMARY KEY);
      CREATE TABLE profiles(account_id BIGINT,role TEXT,enabled BOOLEAN);
      CREATE TABLE profile_business_bindings(account_id BIGINT,business_id BIGINT,role TEXT,status TEXT);
      CREATE TABLE business_memberships(account_id BIGINT,business_id BIGINT,active BOOLEAN);
      CREATE TABLE account_business_preferences(account_id BIGINT,role TEXT,business_id BIGINT);
      CREATE TABLE notification_events(id BIGINT PRIMARY KEY,event_key TEXT UNIQUE,event_code TEXT,
        source_service TEXT,entity_type TEXT,entity_id TEXT);
      CREATE TABLE notification_recipients(id BIGINT PRIMARY KEY,event_id BIGINT,account_id BIGINT,
        UNIQUE(event_id,account_id));
      CREATE TABLE notification_deliveries(id BIGINT PRIMARY KEY,recipient_id BIGINT,channel TEXT,
        provider TEXT,status TEXT,provider_status TEXT,provider_reference TEXT,updated_at TIMESTAMPTZ,
        UNIQUE(recipient_id,channel));
      CREATE TABLE notification_provider_events(id BIGINT PRIMARY KEY,delivery_id BIGINT,provider TEXT,
        provider_reference TEXT,event_type TEXT,occurred_at TIMESTAMPTZ);
      INSERT INTO accounts VALUES(81,'merchant'),(99,'customer'),(100,'customer');
      INSERT INTO businesses VALUES(44);
      INSERT INTO orders SELECT generate_series(1001,1100);
      INSERT INTO profiles VALUES(81,'merchant',TRUE);
      INSERT INTO profile_business_bindings VALUES(81,44,'merchant','active');
      INSERT INTO business_memberships VALUES(81,44,TRUE);
      INSERT INTO account_business_preferences VALUES(81,'merchant',44);
    `);
    await ensureCustomerSalesDocumentsSchema(pool);
    await pool.query(`INSERT INTO customer_sales_documents(id,order_id,business_id,customer_account_id,
      document_class,source_sha256,snapshot_json,created_by_account_id,created_at)
      SELECT n,n+1000,44,99,'order_summary',repeat('a',64),
        jsonb_build_object('order_number','QA-'||n,'business_name','Synthetic merchant','currency_code','PHP',
          'total',10,'merchant_recorded_payment',0,'amount_due',10),81,$1::timestamptz
      FROM generate_series(1,100) AS n`,[requested]);
    const docs=(await pool.query('SELECT * FROM customer_sales_documents ORDER BY id')).rows;
    await pool.query(`
      INSERT INTO notification_events VALUES(501,'event-1','order.billing_document','sales_documents','order','1001');
      INSERT INTO notification_recipients VALUES(601,501,99);
      INSERT INTO notification_deliveries VALUES(701,601,'email','resend','delivered','accepted','reference-1','2026-11-30T01:01:00Z');
      INSERT INTO customer_sales_document_sends(id,document_id,sent_by_account_id,customer_account_id,
        client_request_key,event_key,notification_event_id,queue_status,created_at)
      VALUES(101,1,81,99,'request-00001','event-1',501,'queued','2026-11-30T01:00:00Z');
    `);
    let reads=0;
    const counted={query(sql,params){reads++;return pool.query(sql,params)}};
    let page=await publicDocumentsWithEmailDelivery(counted,docs);
    assert.equal(reads,1);assert.equal(page.length,100);
    assert.deepEqual(page[0].email_delivery,{status:'accepted',requested_at:requested,updated_at:updated});
    assert.equal(page[1].email_delivery.status,'not_requested');
    const status=async()=>((await publicDocumentsWithEmailDelivery(pool,[docs[0]]))[0].email_delivery.status);
    await pool.query(`INSERT INTO notification_provider_events VALUES
      (801,701,'resend','reference-1','email.delivered','2026-11-30T01:02:00Z'),
      (802,701,'resend','reference-1','email.bounced','2026-11-30T01:03:00Z'),
      (803,701,'resend','wrong-reference','email.delivered','2026-11-30T01:04:00Z'),
      (804,999,'resend','reference-1','email.delivered','2026-11-30T01:04:00Z'),
      (805,701,'other','reference-1','email.delivered','2026-11-30T01:04:00Z')`);
    assert.equal(await status(),'bounced','newer matching bounce supersedes earlier delivered; foreign proof is ignored');
    await pool.query(`INSERT INTO notification_provider_events VALUES
      (806,701,'resend','reference-1','email.complained','2026-11-30T01:03:00Z')`);
    assert.equal(await status(),'complained','same-time provider evidence is selected by stable ID');
    for(const [table,column,bad,good] of [
      ['notification_events','event_key','wrong-key','event-1'],
      ['notification_events','event_code','other.event','order.billing_document'],
      ['notification_events','source_service','other','sales_documents'],
      ['notification_events','entity_type','other','order'],
      ['notification_events','entity_id','1002','1001'],
      ['notification_recipients','account_id',100,99],
      ['notification_deliveries','channel','in_app','email'],
      ['customer_sales_document_sends','customer_account_id',100,99]
    ]){
      await pool.query(`UPDATE ${table} SET ${column}=$1`,[bad]);
      assert.equal(await status(),'unknown',table+'.'+column+' must stay bound to this document Customer/email');
      await pool.query(`UPDATE ${table} SET ${column}=$1`,[good]);
    }
    await pool.query(`INSERT INTO customer_sales_document_sends(id,document_id,sent_by_account_id,
      customer_account_id,client_request_key,event_key,queue_status,created_at)
      VALUES(102,1,81,99,'request-00002','event-2','pending','2026-11-30T01:00:00Z')`);
    assert.equal(await status(),'pending','latest same-time request is chosen before event availability');
    await pool.query("UPDATE customer_sales_document_sends SET queue_status='queue_failed' WHERE id=102");
    assert.equal(await status(),'queue_failed','latest failed request never borrows older delivered proof');
    await pool.query('DELETE FROM customer_sales_document_sends WHERE id=102');
    await pool.query('DELETE FROM notification_provider_events');
    await pool.query("UPDATE notification_deliveries SET provider_status='delivered'");
    assert.equal(await status(),'unknown','denormalized delivered without canonical event is not proof');
    await pool.query("UPDATE notification_deliveries SET provider_status='accepted'");
    const run=routeHarness({pool,identity:async req=>({account:{id:req.actor}})});
    for(const [path,actor] of [['/my',99],['/business',81],['/:id',99],['/:id',81]]){
      const result=await run(path,{actor});assert.equal(result.error,null,path);
      const visible=result.body.document||result.body.documents.find(row=>row.id===1);
      assert.equal(visible.email_delivery.status,'accepted',path);
      assert.deepEqual(Object.keys(visible.email_delivery),['status','requested_at','updated_at']);
      assert.doesNotMatch(JSON.stringify(result.body),/reference-1|event-1|request-00001|provider_reference|error_code/);
    }
    assert.deepEqual((await run('/my',{actor:100})).body.documents,[]);
    assert.equal((await run('/:id',{actor:100})).error?.status,404);
    assert.equal((await run('/business',{actor:100})).error?.status,403);
    await pool.query('UPDATE account_business_preferences SET business_id=45');
    assert.equal((await run('/business',{actor:81})).error?.status,409);
    assert.equal((await run('/:id',{actor:81})).error?.status,409);
    assert.equal((await run('/:id',{actor:99})).error,null,'Customer ownership remains independent of Merchant preference');
  }finally{
    await pool.end();
    await admin.query('DROP SCHEMA IF EXISTS '+schema+' CASCADE');
    await admin.end();
  }
});
