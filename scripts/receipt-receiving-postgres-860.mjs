// Disposable localhost PostgreSQL + real application HTTP. No Railway database,
// provider activation, email, payment or real private file is used. The private
// original metadata below is explicitly synthetic; Preview separately exercises
// actual private upload/scanning and the authenticated company_test workflow.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createServer} from 'node:net';
import {once} from 'node:events';
import {randomBytes,randomUUID,createHash} from 'node:crypto';
import {setTimeout as sleep} from 'node:timers/promises';
import pg from 'pg';
import {createV2Session} from '../auth-session-core.js';
import {buildReceiptIntelligenceDraft,validateReceiptReceivingReview} from '../receipt-intelligence-core.js';
import {receiptReceivingTransaction} from '../receipt-receiving-core-860.js';

const database='abl_receipt_receiving_860_ci';
const {PGHOST,PGPORT,PGUSER,PGPASSWORD,PGDATABASE,NODE_ENV,ABL_RECEIPT_RECEIVING_CI,DATABASE_URL}=process.env;
if(NODE_ENV!=='test'||ABL_RECEIPT_RECEIVING_CI!=='1'||DATABASE_URL||PGHOST!=='127.0.0.1'||PGDATABASE!==database)
  throw Error('Receipt receiving acceptance requires its disposable loopback PostgreSQL database.');
const pool=new pg.Pool({host:PGHOST,port:PGPORT,user:PGUSER,password:PGPASSWORD,database,ssl:false,max:10,connectionTimeoutMillis:5000});
const reservation=createServer();reservation.listen(0,'127.0.0.1');await once(reservation,'listening');
const port=String(reservation.address().port),base='http://127.0.0.1:'+port;
await new Promise((resolve,reject)=>reservation.close(error=>error?reject(error):resolve()));
const secret=randomBytes(32).toString('hex'),prefix='Receipt 860 isolated '+randomUUID();
let app,appOutput='',checks=0,accountId,customerId,businessId,otherBusiness,token,customerToken,stockIds,locationId;
const equal=(a,b,message)=>{assert.deepEqual(a,b,message);checks++};
const truth=(value,message)=>{assert.ok(value,message);checks++};
async function http(path,body,{origin=businessId,session=token}={}){
  const response=await fetch(base+path,{method:body===undefined?'GET':'POST',
    headers:{Accept:'application/json',...(body===undefined?{}:{'Content-Type':'application/json'}),
      ...(session?{Authorization:'Bearer '+session}:{}),...(origin==null?{}:{'x-abl-inventory-origin-business':String(origin)})},
    ...(body===undefined?{}:{body:JSON.stringify(body)}),signal:AbortSignal.timeout(20000)});
  return{status:response.status,json:await response.json(),headers:response.headers};
}
const route='/api/inventory/receipt-receivings';
async function freshReceipt({quantityA=1000,quantityB=500,lineCosts=[50,30],sourceHash}={}){
  const marker=randomUUID(),total=lineCosts.reduce((a,b)=>a+b,0);
  const original=await pool.query(`INSERT INTO private_evidence_objects(object_key,owner_account_id,created_by_account_id,
    source_type,source_id,purpose,detected_mime,byte_size,sha256,scan_status,retention_state)
    VALUES($1,$2,$2,'merchant_purchase_document','unbound','isolated_metadata_only','image/png',1,$3,'clean','active') RETURNING id`,
    [prefix+marker,accountId,sourceHash||createHash('sha256').update(marker).digest('hex')]);
  const doc=await pool.query(`INSERT INTO merchant_purchase_documents(business_id,created_by_account_id,client_request_key,
    request_fingerprint,document_kind,issuer_name,document_number,issue_date,currency_code,gross_amount,private_evidence_object_id)
    VALUES($1,$2,$3,$4,'purchase_receipt','Synthetic CI market',$3,'2026-11-30','PHP',$5,$6) RETURNING id`,
    [businessId,accountId,marker,createHash('sha256').update(marker).digest('hex'),total,original.rows[0].id]);
  const documentId=Number(doc.rows[0].id);
  await pool.query('UPDATE private_evidence_objects SET source_id=$1 WHERE id=$2',[String(documentId),original.rows[0].id]);
  const stocks=(await pool.query('SELECT * FROM inventory WHERE id=ANY($1::bigint[]) ORDER BY id',[stockIds])).rows;
  const extraction=buildReceiptIntelligenceDraft({businessId,inventoryRows:stocks,extraction:{currency_code:'PHP',
    vendor_name:'Synthetic CI market',document_number:marker,issue_date:'2026-11-30',document_total:total,
    lines:[{description:stocks[0].item,quantity:quantityA,unit:'g',line_total:lineCosts[0]},
      {description:stocks[1].item,quantity:quantityB,unit:'g',line_total:lineCosts[1]}]}});
  const review=validateReceiptReceivingReview({draft:extraction,businessId,inventoryRows:stocks,submission:{decisions:[
    {line_index:0,action:'receive',inventory_id:stockIds[0],received_quantity:quantityA,received_unit:'g',confirmed_total_cost:lineCosts[0]},
    {line_index:1,action:'receive',inventory_id:stockIds[1],received_quantity:quantityB,received_unit:'g',confirmed_total_cost:lineCosts[1]}
  ]}});
  const draft=await pool.query(`INSERT INTO receipt_intelligence_drafts(business_id,purchase_document_id,source_sha256,
    status,extraction_json,review_json,version,created_by_account_id,reviewed_by_account_id)
    VALUES($1,$2,$3,'reviewed',$4::jsonb,$5::jsonb,2,$6,$6) RETURNING id`,
    [businessId,documentId,createHash('sha256').update(marker).digest('hex'),JSON.stringify(extraction),JSON.stringify(review),accountId]);
  return{business_id:businessId,document_id:documentId,draft_id:Number(draft.rows[0].id),expected_version:2};
}
function confirmation(prepare,key='receipt860-'+randomUUID()){
  const location=prepare.locations.find(row=>row.id===locationId);
  return{business_id:businessId,document_id:prepare.document_id,draft_id:prepare.draft_id,expected_version:prepare.expected_version,
    review_sha256:prepare.review_sha256,document_sha256:prepare.document_sha256,client_request_key:key,confirm_received:true,
    items:prepare.items.map(item=>({inventory_id:item.inventory_id,location_id:locationId,
      location_sha256:location.location_sha256,expires_at:'2026-12-31',lot_code:'Observed CI lot'}))};
}
async function ready(fixture){
  const prep=await http(route+'/prepare',fixture);
  equal(prep.status,200,'prepare HTTP');equal(prep.json.can_receive,true,'fully reviewed simple receipt ready');
  equal(prep.headers.get('cache-control'),'private, no-store','private evidence response');
  return confirmation(prep.json);
}
async function economicSnapshot(){
  const result=await pool.query(`SELECT
    (SELECT jsonb_agg(jsonb_build_object('id',id,'q',quantity,'c',unit_cost) ORDER BY id) FROM inventory WHERE business_id=$1) stock,
    (SELECT count(*)::int FROM inventory_purchases WHERE business_id=$1) purchases,
    (SELECT count(*)::int FROM supply_lots WHERE business_id=$1) lots,
    (SELECT count(*)::int FROM transactions WHERE business_id=$1) money,
    (SELECT count(*)::int FROM inventory_purchase_intents WHERE business_id=$1) intents,
    (SELECT count(*)::int FROM receipt_intelligence_receivings WHERE business_id=$1) receivings,
    (SELECT COALESCE(sum(quantity),0)::text FROM inventory_location_balances WHERE business_id=$1) locations,
    (SELECT COALESCE(sum(quantity),0)::text FROM inventory_lot_location_balances WHERE business_id=$1) lot_locations`,[businessId]);
  return result.rows[0];
}
async function waitBusinessLock(){
  for(let attempt=0;attempt<160;attempt++){
    const result=await pool.query(`SELECT 1 FROM pg_stat_activity WHERE datname=current_database()
      AND wait_event_type='Lock' AND query LIKE '%abl:inventory:purchase:business:v1%' AND pid<>pg_backend_pid()`);
    if(result.rowCount)return;
    await sleep(20);
  }
  assert.fail('Receiving did not reach the serialized business lock.');
}
const directAuthority=async(client,origin)=>{
  const grant=await client.query(`SELECT 1 FROM accounts a JOIN profiles p ON p.account_id=a.id AND p.role='merchant' AND p.enabled=TRUE
    JOIN profile_business_bindings pb ON pb.account_id=a.id AND pb.role=p.role AND pb.business_id=$2 AND pb.status='active'
    JOIN business_memberships bm ON bm.account_id=a.id AND bm.business_id=$2 AND bm.active=TRUE
    WHERE a.id=$1 AND a.active_role='merchant' AND a.auth_status='active' FOR SHARE OF a,p,pb,bm`,[origin.accountId,origin.businessId]);
  return grant.rowCount===1;
};

try{
  equal((await pool.query('SELECT current_database() name,to_regclass(\'accounts\') accounts')).rows[0],
    {name:database,accounts:null},'fresh disposable native-schema database');
  app=spawn(process.execPath,['server-paymongo.js'],{env:{PATH:process.env.PATH,PGHOST,PGPORT:PGPORT||'5432',
    PGUSER:PGUSER||'postgres',PGPASSWORD:PGPASSWORD||'',PGDATABASE,NODE_ENV:'test',APP_ENV:'test',
    RAILWAY_SERVICE_NAME:'accounting-receipt-receiving-runtime-ci',PORT:port,TOKEN_SECRET:secret,APP_PIN:'0000',
    PAYMONGO_MODE:'test',PAYMONGO_LIVE_ENABLED:'false',NOTIFICATION_EMAIL_PROVIDER:'disabled',
    MERCHANT_TEAM_ENABLED:'0',MERCHANT_TEAM_TERMINAL_ENABLED:'0'},stdio:['ignore','pipe','pipe']});
  for(const stream of [app.stdout,app.stderr])stream.on('data',chunk=>{appOutput=(appOutput+chunk).slice(-15000)});
  let health;
  for(let attempt=0;attempt<150&&app.exitCode===null;attempt++){
    health=await http('/health',undefined,{origin:null,session:null}).catch(()=>null);
    if(health?.status===200)break;
    await sleep(400);
  }
  equal(health?.status,200,'canonical full application started on localhost');
  for(const role of ['merchant','customer']){
    const account=await pool.query(`INSERT INTO accounts(display_name,email,active_role,auth_status,email_verified_at,account_mode,test_role)
      VALUES($1,$2,$3,'active',NOW(),'company_test',$3) RETURNING id`,[prefix+role,role+'-860@example.test',role]);
    const aid=Number(account.rows[0].id);
    await pool.query("INSERT INTO profiles(account_id,role,enabled,status,visibility) VALUES($1,$2,TRUE,'active','private')",[aid,role]);
    const session=await createV2Session(pool,secret,aid);
    if(role==='merchant'){accountId=aid;token=session.token}else{customerId=aid;customerToken=session.token}
  }
  for(const name of ['A','B']){
    const row=await pool.query("INSERT INTO businesses(name,country_code,currency_code) VALUES($1,'PH','PHP') RETURNING id",[prefix+name]);
    const bid=Number(row.rows[0].id);if(name==='A')businessId=bid;else otherBusiness=bid;
    await pool.query("INSERT INTO business_memberships(business_id,account_id,membership_role,active) VALUES($1,$2,'owner',TRUE)",[bid,accountId]);
    await pool.query("INSERT INTO profile_business_bindings(account_id,role,business_id,status,is_primary) VALUES($1,'merchant',$2,'active',FALSE)",[accountId,bid]);
  }
  await pool.query("INSERT INTO account_business_preferences(account_id,role,business_id) VALUES($1,'merchant',$2)",[accountId,otherBusiness]);
  stockIds=[];
  for(const name of ['Rice','Beans']){
    const stock=await pool.query(`INSERT INTO inventory(business_id,item,unit,base_unit,measurement_family,quantity,unit_cost,
      inventory_type,inventory_domain,stock_role,classification_version,storage_condition,storage_area_type,storage_location_label)
      VALUES($1,$2,'g','g','mass',0,0,'ingredient','food','ingredient',1,'dry','pantry','CI primary') RETURNING id`,[businessId,prefix+name]);
    stockIds.push(Number(stock.rows[0].id));
  }
  locationId=Number((await pool.query(`INSERT INTO inventory_storage_locations(business_id,name,storage_condition,storage_area_type,location_label,active)
    VALUES($1,'CI chosen','dry','pantry','CI chosen',TRUE) RETURNING id`,[businessId])).rows[0].id);

  const initial=await economicSnapshot(),fixture=await freshReceipt(),body=await ready(fixture);
  equal(await economicSnapshot(),initial,'prepare creates no stock, money, intent or location balances');
  equal((await http(route,body,{origin:null})).status,409,'missing native Inventory origin denied');
  equal((await http(route,body,{origin:otherBusiness})).status,409,'origin and body mismatch denied');
  equal((await http(route+'/prepare',{...fixture,business_id:otherBusiness},{origin:otherBusiness})).status,404,'foreign document denied');
  equal((await http(route,body,{session:customerToken})).status,403,'Customer cannot receive stock');

  // Force a genuine second canonical purchase INSERT failure only in this
  // disposable database; no such fault injection is used in shared Preview.
  await pool.query(`CREATE FUNCTION ci_receipt_860_reject_second() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN IF NEW.business_id=TG_ARGV[0]::bigint AND NEW.inventory_id=TG_ARGV[1]::bigint THEN
      RAISE EXCEPTION 'Synthetic second purchase rejection'; END IF; RETURN NEW; END; $$`);
  await pool.query(`CREATE TRIGGER ci_receipt_860_reject_second BEFORE INSERT ON inventory_purchases
    FOR EACH ROW EXECUTE FUNCTION ci_receipt_860_reject_second('${businessId}','${stockIds[1]}')`);
  equal((await http(route,body)).status,500,'second actual write fault returned failure');
  equal(await economicSnapshot(),initial,'first stock/purchase/lot/location and all intents rolled back after second-line failure');
  await pool.query('DROP FUNCTION ci_receipt_860_reject_second() CASCADE');
  const absent=await http(route+'/reconcile',body);
  equal(absent.json.status,'not_found','rolled-back key absent on read-only reconciliation');
  equal(absent.json.can_retry,false,'absence alone never authorizes a new attempt');

  const accepted=await Promise.all([http(route,body),http(route,body)]);
  equal(accepted.map(r=>r.status).sort(),[200,201],'same-key concurrent requests commit once and replay once');
  const first=accepted.find(r=>r.status===201).json;
  equal(first.purchases.length,2,'two canonical purchase results returned');
  equal(first.expense_recorded,false,'stock-only cannot report expense');equal(first.payment_recorded,false,'no payment inferred');
  const committed=await economicSnapshot();
  equal(committed.purchases,2,'one canonical purchase per grouped item');equal(committed.lots,2,'one canonical lot per grouped item');
  equal(committed.intents,2,'each canonical purchase has a native intent');equal(committed.receivings,1,'one receipt-wide immutable confirmation');
  equal(committed.money,0,'no cash, expense or payment rows');
  equal(Number(committed.locations),1500,'physical location quantities reconcile');equal(Number(committed.lot_locations),1500,'lot location quantities reconcile');
  equal(Number((await pool.query('SELECT business_id FROM account_business_preferences WHERE account_id=$1 AND role=\'merchant\'',[accountId])).rows[0].business_id),otherBusiness,
    'authorized A receiving preserves newer selected workspace B');
  const destination=await pool.query('SELECT location_id,sum(quantity)::text quantity FROM inventory_location_balances WHERE business_id=$1 GROUP BY location_id ORDER BY location_id',[businessId]);
  equal(destination.rows.filter(row=>Number(row.quantity)>0).map(row=>Number(row.location_id)),[locationId],'all received quantity enters explicitly selected existing location');
  const unchangedDefaults=(await pool.query('SELECT DISTINCT storage_location_label FROM inventory WHERE business_id=$1',[businessId])).rows;
  equal(unchangedDefaults,[{storage_location_label:'CI primary'}],'receiving preserves existing Inventory default settings');
  const replay=await http(route+'/reconcile',body);
  equal(replay.json.receiving_id,first.receiving_id,'reconciliation returns same receipt');
  equal(replay.json.purchases,first.purchases,'reconciliation returns original immutable purchase evidence');
  equal(await economicSnapshot(),committed,'reconciliation writes nothing');
  equal((await http(route,{...body,client_request_key:'different-'+randomUUID()})).status,409,'another key cannot receive same document');
  equal((await http(route,{...body,items:body.items.map((item,index)=>index?item:{...item,lot_code:'Changed'})})).status,409,'same key with changed physical data denied');
  equal(await economicSnapshot(),committed,'rejected retries preserve committed stock');
  const reopening=await http(route+'/prepare',fixture);
  equal(reopening.json.can_receive,false,'reopening does not offer another confirmation');
  equal(reopening.json.received.receiving_id,first.receiving_id,'reopening shows existing successful receipt');
  await assert.rejects(pool.query("UPDATE receipt_intelligence_receivings SET request_sha256=repeat('0',64) WHERE id=$1",[first.receiving_id]),
    error=>error.constraint==='receipt_intelligence_receivings_immutable');checks++;

  const fresh=await freshReceipt(),stale=await ready(fresh);
  await pool.query('UPDATE receipt_intelligence_drafts SET version=version+1 WHERE id=$1',[fresh.draft_id]);
  equal((await http(route,stale)).status,409,'stale review version denied');
  equal(await economicSnapshot(),committed,'stale review cannot leave intent/stock effects');
  const metadata=await freshReceipt(),staleMetadata=await ready(metadata);
  await pool.query("UPDATE merchant_purchase_documents SET note='Changed after preparation',updated_at=clock_timestamp() WHERE id=$1",[metadata.document_id]);
  equal((await http(route,staleMetadata)).status,409,'source metadata hash changes invalidate confirmation');
  equal(await economicSnapshot(),committed,'metadata rejection leaves no effects');
  const changedOriginal=await freshReceipt(),staleOriginal=await ready(changedOriginal);
  await pool.query(`UPDATE private_evidence_objects SET sha256=$1 WHERE id=(
    SELECT private_evidence_object_id FROM merchant_purchase_documents WHERE id=$2)`,
    [createHash('sha256').update(randomUUID()).digest('hex'),changedOriginal.document_id]);
  equal((await http(route,staleOriginal)).status,409,'changed private original digest invalidates prepared confirmation');
  equal(await economicSnapshot(),committed,'original digest rejection leaves no effects');
  const reboundOriginal=await freshReceipt(),staleBinding=await ready(reboundOriginal);
  await pool.query(`UPDATE private_evidence_objects SET source_id='foreign_document' WHERE id=(
    SELECT private_evidence_object_id FROM merchant_purchase_documents WHERE id=$1)`,[reboundOriginal.document_id]);
  equal((await http(route,staleBinding)).status,409,'private original rebound to another document cannot receive stock');
  equal(await economicSnapshot(),committed,'source binding rejection leaves no effects');
  const changedOwner=await freshReceipt(),staleOwner=await ready(changedOwner);
  await pool.query(`UPDATE private_evidence_objects SET owner_account_id=$1 WHERE id=(
    SELECT private_evidence_object_id FROM merchant_purchase_documents WHERE id=$2)`,[customerId,changedOwner.document_id]);
  equal((await http(route,staleOwner)).status,409,'private original belonging to another account cannot receive stock');
  equal(await economicSnapshot(),committed,'owner binding rejection leaves no effects');
  const precise=await freshReceipt({quantityA:'0.0001'});
  const precision=await http(route+'/prepare',precise);
  equal(precision.json.can_receive,false,'Inventory NUMERIC(12,3) forbids rounding a 0.0001g receipt');
  truth(precision.json.issues.includes('CANONICAL_QUANTITY_OR_COST_PRECISION_REQUIRES_REVIEW'),'precision rejection is actionable');

  const duplicate=await freshReceipt(),object=await pool.query('SELECT e.sha256 FROM private_evidence_objects e JOIN merchant_purchase_documents d ON d.private_evidence_object_id=e.id WHERE d.id=$1',[duplicate.document_id]);
  await freshReceipt({sourceHash:object.rows[0].sha256});
  const duplicatePlan=await http(route+'/prepare',duplicate);
  equal(duplicatePlan.json.can_receive,false,'duplicate original blocks receiving');
  truth(duplicatePlan.json.issues.includes('POSSIBLE_DUPLICATE_RECEIPT'),'duplicate evidence preserved for review');

  const revokeFixture=await freshReceipt(),revokedBody=await ready(revokeFixture),blocker=await pool.connect();
  try{
    await blocker.query('BEGIN');
    await blocker.query("SELECT pg_advisory_xact_lock(hashtext('abl:inventory:purchase:business:v1'),hashtext($1::text))",[businessId]);
    const pending=http(route,revokedBody);await waitBusinessLock();
    await pool.query("UPDATE profile_business_bindings SET status='revoked' WHERE account_id=$1 AND business_id=$2 AND role='merchant'",[accountId,businessId]);
    await blocker.query('COMMIT');
    equal((await pending).status,403,'membership revocation while awaiting lock denies the economic write');
    equal(await economicSnapshot(),committed,'revoked waiter rolls back all child intents');
  }finally{await blocker.query('ROLLBACK').catch(()=>{});blocker.release();
    await pool.query("UPDATE profile_business_bindings SET status='active' WHERE account_id=$1 AND business_id=$2 AND role='merchant'",[accountId,businessId]);}

  // Commit reaches real PostgreSQL; only its acknowledgement is lost. The
  // direct coordinator receives exactly the same native writer/options as HTTP.
  const unknownFixture=await freshReceipt(),unknownBody=await ready(unknownFixture),unknownClient=await pool.connect();
  try{
    const wrapper={async query(sql,args){const result=await unknownClient.query(sql,args);if(sql==='COMMIT')throw Error('Synthetic lost COMMIT acknowledgement');return result}};
    await assert.rejects(receiptReceivingTransaction(wrapper,{businessId,accountId,input:unknownBody,verifyCurrentMerchantAuthority:directAuthority}),
      error=>error.status===503&&error.code==='RECEIPT_RECEIVING_COMMIT_UNKNOWN'&&error.discardClient);checks++;
  }finally{unknownClient.release(true)}
  const afterUnknown=await economicSnapshot();
  equal(afterUnknown.purchases,4,'unknown acknowledged commit still contains exactly two new purchases');
  const reconciled=await http(route+'/reconcile',unknownBody);
  equal(reconciled.json.status,'received','read-only HTTP reconciles the actually committed original key');
  equal(await economicSnapshot(),afterUnknown,'unknown-outcome reconciliation cannot post again');
  console.log(JSON.stringify({status:'PASS',checks,real_postgresql:true,authenticated_application_http:true,
    native_schema:true,atomic_second_line_rollback:true,concurrent_receipt_replay:true,
    post_lock_revocation:true,commit_unknown_reconciled_read_only:true,stock_only_no_expense:true,
    private_original_metadata:'synthetic_ci_only',provider_calls:false,physical_android:false}));
}catch(error){
  if(appOutput)console.error(appOutput);
  throw error;
}finally{
  if(app&&app.exitCode===null&&app.signalCode===null){
    const exited=once(app,'exit');app.kill('SIGTERM');const forced=setTimeout(()=>app.kill('SIGKILL'),5000);
    try{await exited}finally{clearTimeout(forced)}
  }
  await pool.end();
}
