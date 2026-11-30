import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {setTimeout as sleep} from 'node:timers/promises';
import {validateRuntimeSafety} from './runtime-safety.js';

export const CUSTOMER_SALES_DOCUMENTS_857_WAVE='customer_sales_documents_857';
const API='/api/notifications/order-sales-documents';
const positiveId=value=>Number.isSafeInteger(Number(value))&&Number(value)>0;

// This gate is checked before credentials, fixtures or HTTP writes. The normal
// notification worker remains real, but its external email transport is OFF.
export function assertSalesDocuments857Safety({base,env=process.env}){
  const runtime=validateRuntimeSafety(env);
  if(!runtime.previewService||runtime.appEnvironment!=='qa'||
     !/(?:^|_)(?:qa|test)$/.test(runtime.databaseName))
    throw new Error('Sales documents QA requires the isolated accounting-preview QA database.');
  let url;
  try{url=new URL(base)}catch{throw new Error('Sales documents QA requires the loopback HTTP origin.')}
  if(url.protocol!=='http:'||url.hostname!=='127.0.0.1'||url.username||url.password||
     url.pathname!=='/'||url.search||url.hash)
    throw new Error('Sales documents QA requires the loopback HTTP origin.');
  if(String(env.AUTH_EMAIL_PROVIDER||'').trim().toLowerCase()!=='disabled')
    throw new Error('Sales documents QA requires AUTH_EMAIL_PROVIDER=disabled before startup.');
  return runtime;
}

// One transaction removes only this invocation's uniquely named fixtures.
// Ownership mismatches abort before any deletion, including after partial setup.
export async function cleanupSalesDocuments857Fixtures({pool,marker,businesses,orders,accountIds}){
  if(!/^[0-9a-f-]{36}$/.test(marker)||!businesses.every(b=>positiveId(b.id)&&b.name==='QA 857 '+marker+' '+b.suffix)||
     !orders.every(o=>positiveId(o.id)&&businesses.some(b=>b.id===o.businessId))||
     !accountIds.every(positiveId))throw new Error('Sales documents QA cleanup scope is invalid.');
  const client=await pool.connect();
  try{
    await client.query('BEGIN');
    for(const b of businesses){
      const found=await client.query('SELECT name FROM businesses WHERE id=$1 FOR UPDATE',[b.id]);
      if(found.rowCount!==1||found.rows[0].name!==b.name)
        throw new Error('Sales documents QA cleanup business ownership mismatch.');
    }
    const ids=orders.map(o=>o.id),businessIds=businesses.map(b=>b.id);
    const found=await client.query('SELECT id,business_id,public_token FROM orders WHERE business_id=ANY($1::bigint[]) FOR UPDATE',[businessIds]);
    if(found.rowCount!==orders.length||found.rows.some(row=>!orders.some(o=>o.id===Number(row.id)&&o.businessId===Number(row.business_id)&&o.publicToken===row.public_token)))
      throw new Error('Sales documents QA cleanup order ownership mismatch.');
    const documents=await client.query('SELECT id,customer_account_id,created_by_account_id FROM customer_sales_documents WHERE order_id=ANY($1::bigint[]) FOR UPDATE',[ids]);
    if(documents.rows.some(d=>!accountIds.includes(Number(d.customer_account_id))||!accountIds.includes(Number(d.created_by_account_id))))
      throw new Error('Sales documents QA cleanup document ownership mismatch.');
    // Remove even an event committed before an uncertain queue acknowledgement.
    // Event-key matching is independent of notification_event_id being updated.
    await client.query(`DELETE FROM notification_events e USING customer_sales_document_sends s,customer_sales_documents d
      WHERE s.document_id=d.id AND d.order_id=ANY($1::bigint[])
        AND e.event_key=s.event_key AND e.event_code='order.billing_document'
        AND e.source_service='sales_documents' AND e.entity_type='order' AND e.entity_id=d.order_id::text`,[ids]);
    await client.query('DELETE FROM customer_sales_document_sends WHERE document_id=ANY($1::bigint[])',[documents.rows.map(d=>d.id)]);
    await client.query('DELETE FROM customer_sales_documents WHERE order_id=ANY($1::bigint[])',[ids]);
    await client.query('DELETE FROM orders WHERE id=ANY($1::bigint[])',[ids]);
    await client.query('DELETE FROM account_business_preferences WHERE business_id=ANY($1::bigint[])',[businessIds]);
    await client.query('DELETE FROM profile_business_bindings WHERE business_id=ANY($1::bigint[])',[businessIds]);
    await client.query('DELETE FROM business_memberships WHERE business_id=ANY($1::bigint[])',[businessIds]);
    await client.query('DELETE FROM businesses WHERE id=ANY($1::bigint[])',[businessIds]);
    const left=await client.query(`SELECT
      (SELECT COUNT(*)::int FROM businesses WHERE id=ANY($1::bigint[])) businesses,
      (SELECT COUNT(*)::int FROM orders WHERE id=ANY($2::bigint[])) orders,
      (SELECT COUNT(*)::int FROM customer_sales_documents WHERE order_id=ANY($2::bigint[])) documents,
      (SELECT COUNT(*)::int FROM notification_events WHERE event_code='order.billing_document'
        AND source_service='sales_documents' AND entity_type='order' AND entity_id=ANY($3::text[])) events`,
      [businessIds,ids,ids.map(String)]);
    if(Object.values(left.rows[0]||{}).some(Number))throw new Error('Sales documents QA fixture cleanup left records.');
    await client.query('COMMIT');
  }catch(e){await client.query('ROLLBACK').catch(()=>{});throw e}
  finally{client.release()}
}

export async function runCustomerSalesDocuments857Acceptance({pool,base,secret,env=process.env,aliases,helpers}){
  const runtime=assertSalesDocuments857Safety({base,env});
  // The canonical delivery worker reads process.env directly, not the test
  // runner's argument. Do not accept a safe-looking substitute environment.
  if(String(process.env.AUTH_EMAIL_PROVIDER||'').trim().toLowerCase()!=='disabled')
    throw new Error('Sales documents QA runtime email transport is not disabled.');
  if(String(secret||'').length<32)throw new Error('Sales documents QA requires its dedicated automation secret.');
  const database=await pool.query('SELECT current_database() AS name');
  if(database.rows[0]?.name!==runtime.databaseName)throw new Error('Sales documents QA database target mismatch.');
  const {qaAccountSession,ensureActiveRole}=helpers;
  const marker=crypto.randomUUID(),businesses=[],orders=[],sessions=[],savedAccounts=[],savedPreferences=[];
  let originalWorkspace=null,workspaceSaved=false,checks=0,fixturesRemoved=false,failure=null;
  const exact=(a,b,label)=>{assert.equal(a,b,'Sales documents QA: '+label);checks++};
  const truth=(condition,label)=>{assert.ok(condition,'Sales documents QA: '+label);checks++};
  const newKey=()=> 'qa857_'+crypto.randomUUID().replaceAll('-','');
  const http=async(path,{method='GET',token='',body,headers={}}={})=>{
    const response=await fetch(base+path,{method,cache:'no-store',signal:AbortSignal.timeout(20000),
      headers:{Accept:'application/json',...(token?{Authorization:'Bearer '+token}:{}),
        ...(body===undefined?{}:{'Content-Type':'application/json'}),...headers},
      ...(body===undefined?{}:{body:JSON.stringify(body)})});
    const text=await response.text();let json={};try{json=JSON.parse(text)}catch{}
    return{status:response.status,json,text,headers:response.headers};
  };
  let merchant=null,customer=null;
  const call=(path,options={})=>http(path,{token:merchant?.token,...options});
  const send=(order,businessId,key=newKey(),options={})=>call(API+'/orders/'+order.id+'/send',{
    method:'POST',body:{business_id:businessId,client_request_key:key,...options.body},...options
  });
  const select=async businessId=>pool.query("INSERT INTO account_business_preferences(account_id,role,business_id) VALUES($1,'merchant',$2) ON CONFLICT(account_id,role) DO UPDATE SET business_id=EXCLUDED.business_id",[merchant.accountId,businessId]);
  const scopedCounts=async orderId=>{
    const result=await pool.query(`SELECT
      (SELECT COUNT(*)::int FROM customer_sales_documents WHERE order_id=$1) documents,
      (SELECT COUNT(*)::int FROM customer_sales_document_sends s JOIN customer_sales_documents d ON d.id=s.document_id WHERE d.order_id=$1) sends,
      (SELECT COUNT(*)::int FROM notification_events WHERE event_code='order.billing_document' AND source_service='sales_documents' AND entity_type='order' AND entity_id=$1::text) events`,[orderId]);
    return result.rows[0];
  };
  const createOrder=async(businessId,label,{paid='12.34',due='0.00',status='completed',recipient=customer.accountId}={})=>{
    const publicToken='qa857-'+marker+'-'+label;
    const created=await pool.query(`INSERT INTO orders(order_number,public_token,business_id,customer_account_id,
      customer_name_snapshot,fulfilment_method,order_status,payment_status,payment_method,currency_code,
      subtotal,delivery_fee,total,paid_amount,outstanding_amount,note,created_at)
      VALUES($1,$2,$3,$4,'Synthetic QA Customer','pickup',$5,$6,'cash','PHP',12.34,0,12.34,$7,$8,$9,'2026-11-28T18:00:00Z') RETURNING id`,
      ['QA857-'+marker+'-'+label,publicToken,businessId,recipient,status,Number(paid)<=0?'unpaid':Number(due)>0?'partial':'paid',paid,due,'QA 857 '+marker]);
    const order={id:Number(created.rows[0].id),businessId,publicToken};orders.push(order);
    await pool.query(`INSERT INTO order_items(order_id,source_kind,name_snapshot,quantity,unit_price_snapshot,line_total)
      VALUES($1,'product',$2,1,12.34,12.34)`,[order.id,'QA <img src=x onerror="alert(1)"> & rice']);
    return order;
  };
  try{
    // Existing identities must already be verified. No verification email is
    // requested and no account, approval or real business is created here.
    for(const role of ['merchant','customer']){
      const found=await pool.query(`SELECT a.id,a.active_role,a.email_verified_at,a.updated_at
        FROM accounts a JOIN profiles p ON p.account_id=a.id AND p.role=$2 AND p.enabled=TRUE
        WHERE LOWER(a.email)=$1 AND a.account_mode='company_test' AND a.test_role=$2`,[aliases[role],role]);
      if(found.rowCount!==1||!found.rows[0].email_verified_at)throw new Error('Sales documents QA requires the existing verified '+role+' company_test identity.');
      savedAccounts.push({...found.rows[0],role});
    }
    if(Number(savedAccounts[0].id)===Number(savedAccounts[1].id))throw new Error('Sales documents QA requires distinct controlled accounts.');
    const original=await pool.query("SELECT business_id,updated_at FROM account_business_preferences WHERE account_id=$1 AND role='merchant'",[savedAccounts.find(x=>x.role==='merchant').id]);
    originalWorkspace=original.rows[0]||null;workspaceSaved=true;
    for(const saved of savedAccounts){
      const session=await qaAccountSession({pool,base,secret,email:aliases[saved.role],role:saved.role,label:'Sales documents 857 '+saved.role+' QA'});
      sessions.push(session);
      if(saved.role==='merchant')merchant=session;else customer=session;
      exact(Number(session.accountId),Number(saved.id),'known controlled identity');
      await ensureActiveRole({base,token:session.token,role:saved.role,label:'Sales documents 857 '+saved.role});
      const me=await http('/api/me',{token:session.token});
      exact(me.status,200,'real authenticated session');
      exact(me.json?.account?.account_mode,'company_test','controlled account classification');
      exact(me.json?.account?.test_role,saved.role,'controlled account role');
      // order.billing_document uses role_hint=customer, including the foreign
      // fixture addressed to the Merchant's separate account identity.
      const pref=await pool.query("SELECT * FROM notification_preferences WHERE account_id=$1 AND profile_role='customer' AND category='operational'",[session.accountId]);
      savedPreferences.push({accountId:session.accountId,row:pref.rows[0]||null});
      await pool.query(`INSERT INTO notification_preferences(account_id,profile_role,category,in_app_enabled,email_enabled,push_enabled)
        VALUES($1,'customer','operational',TRUE,FALSE,FALSE)
        ON CONFLICT(account_id,profile_role,category) DO UPDATE SET push_enabled=FALSE`,[session.accountId]);
    }
    for(const suffix of ['A','B']){
      const name='QA 857 '+marker+' '+suffix;
      const created=await pool.query("INSERT INTO businesses(name,country_code,currency_code) VALUES($1,'PH','PHP') RETURNING id",[name]);
      const fixture={id:Number(created.rows[0].id),name,suffix};businesses.push(fixture);
      await pool.query("INSERT INTO business_memberships(business_id,account_id,membership_role,active) VALUES($1,$2,'owner',TRUE)",[fixture.id,merchant.accountId]);
      await pool.query("INSERT INTO profile_business_bindings(account_id,role,business_id,status,is_primary) VALUES($1,'merchant',$2,'active',FALSE)",[merchant.accountId,fixture.id]);
    }
    const [a,b]=businesses.map(x=>x.id);await select(a);
    const paid=await createOrder(a,'paid'),unpaid=await createOrder(a,'unpaid',{paid:'0',due:'12.34'});
    const partial=await createOrder(a,'partial',{paid:'4',due:'8.34'}),cancelled=await createOrder(a,'cancelled',{paid:'0',due:'12.34',status:'cancelled'});
    const incomplete=await createOrder(a,'incomplete',{paid:'0',due:'12.34',status:'awaiting_payment'});
    const external=await createOrder(a,'external',{recipient:null});
    const foreign=await createOrder(b,'foreign',{recipient:merchant.accountId});
    exact((await http(API+'/my')).status,401,'unauthenticated private archive denied');
    exact((await send(paid,a,newKey(),{token:customer.token})).status,403,'Customer cannot send Merchant document');
    exact((await send(foreign,a)).status,404,'order cannot be rebound to a different business');
    exact((await send(cancelled,a)).status,409,'cancelled order cannot issue new evidence');
    exact((await send(incomplete,a)).status,409,'unpaid incomplete order cannot issue evidence');
    exact((await send(external,a)).status,422,'unregistered recipient is refused');
    await pool.query('UPDATE accounts SET email_verified_at=NULL WHERE id=$1 AND account_mode=$2',[customer.accountId,'company_test']);
    exact((await send(paid,a)).status,409,'unverified email is refused');
    await pool.query('UPDATE accounts SET email_verified_at=$2 WHERE id=$1 AND account_mode=$3',[customer.accountId,savedAccounts.find(x=>x.role==='customer').email_verified_at,'company_test']);
    const key=newKey();
    const first=await send(paid,a,key);
    exact(first.status,202,'first document is queued');
    exact(first.json.delivery_status,'queued','queue state is explicit');
    exact(first.json.already_queued,false,'initial request is not replay');
    const documentId=Number(first.json.document?.id);truth(positiveId(documentId),'document has durable ID');
    const duplicate=await Promise.all([send(paid,a,key),send(paid,a,key)]);
    for(const result of duplicate){exact(result.status,200,'same-key replay');exact(result.json.document?.id,documentId,'same immutable document');exact(result.json.already_queued,true,'replay is explicit');}
    assert.deepEqual(await scopedCounts(paid.id),{documents:1,sends:1,events:1});checks++;
    exact((await send(paid,a)).status,429,'immediate deliberate resend is throttled');
    const customerDoc=await http(API+'/'+documentId,{token:customer.token});
    exact(customerDoc.status,200,'intended Customer reads saved document');
    exact(customerDoc.json.snapshot.merchant_recorded_payment,12.34,'payment amount remains authoritative');
    exact(customerDoc.json.snapshot.official_tax_invoice,false,'no statutory invoice claim');
    exact(customerDoc.json.snapshot.fiscal_status,'internal_evidence','internal evidence classification');
    const printed=await http(API+'/'+documentId+'/print',{token:customer.token,headers:{'If-None-Match':'*'}});
    exact(printed.status,200,'private print ignores stale validators');
    truth(printed.headers.get('cache-control')?.includes('no-store'),'print is no-store');
    truth(printed.headers.get('content-security-policy')?.includes("default-src 'none'"),'print CSP is restrictive');
    truth(printed.text.includes('&lt;img src=x onerror=&quot;alert(1)&quot;&gt;'),'print escapes source text');
    truth(!printed.text.includes('<img src=x'),'print does not create source HTML');
    truth(printed.text.includes('29 Nov 2026'),'print uses the Philippines civil date');
    for(const [order,kind,paidAmount,due] of [[unpaid,'order_summary',0,12.34],[partial,'payment_record',4,8.34]]){
      const result=await send(order,a);exact(result.status,202,'truthful '+kind+' queued');
      const record=await http(API+'/'+result.json.document.id,{token:customer.token});
      exact(record.json.snapshot.document_class,kind,'document class');
      exact(record.json.snapshot.merchant_recorded_payment,paidAmount,'recorded amount');
      exact(record.json.snapshot.amount_due,due,'amount due');
    }
    await select(b);
    exact((await call(API+'/business?business_id='+a)).status,409,'stale selected-business archive denied');
    exact((await call(API+'/'+documentId)).status,409,'stale selected-business detail denied');
    exact((await send(paid,a,key)).status,409,'stale selected-business replay denied');
    const foreignResult=await send(foreign,b);exact(foreignResult.status,202,'distinct recipient fixture queued');
    exact((await http(API+'/'+foreignResult.json.document.id,{token:customer.token})).status,404,'foreign Customer detail denied');
    exact((await http(API+'/'+foreignResult.json.document.id+'/print',{token:customer.token})).status,404,'foreign Customer print denied');
    const mine=await http(API+'/my',{token:customer.token});
    truth(mine.json.documents.some(d=>d.id===documentId),'intended Customer archive contains record');
    truth(!mine.json.documents.some(d=>d.id===foreignResult.json.document.id),'foreign record absent from Customer archive');
    await select(a);
    await pool.query('UPDATE business_memberships SET active=FALSE WHERE account_id=$1 AND business_id=$2',[merchant.accountId,a]);
    exact((await send(paid,a,key)).status,403,'revoked Merchant cannot replay');
    await pool.query('UPDATE business_memberships SET active=TRUE WHERE account_id=$1 AND business_id=$2',[merchant.accountId,a]);
    // Real economic revision after a lost acknowledgement: the original intent
    // must replay the saved document, even when a newer order snapshot exists.
    await pool.query("UPDATE orders SET paid_amount=4,outstanding_amount=8.34,payment_status='partial' WHERE id=$1",[paid.id]);
    const changed=await send(paid,a,key);
    exact(changed.status,200,'changed-order replay is accepted');
    exact(changed.json.document.id,documentId,'changed order replays original document');
    exact(changed.json.document.paid,12.34,'changed order does not rewrite original payment evidence');
    assert.deepEqual(await scopedCounts(paid.id),{documents:1,sends:1,events:1});checks++;
    const revised=await send(paid,a);
    exact(revised.status,202,'new intent may issue updated economic snapshot');
    truth(revised.json.document.id!==documentId,'updated economic evidence is a different immutable version');
    await pool.query("UPDATE orders SET order_status='cancelled' WHERE id=$1",[paid.id]);
    const old=await send(paid,a,key);exact(old.status,200,'cancelled order may recover prior acknowledgement');
    exact(old.json.document.id,documentId,'cancellation preserves original evidence');
    exact((await send(paid,a)).status,409,'cancelled order refuses new document');
    assert.deepEqual(await scopedCounts(paid.id),{documents:2,sends:2,events:2});checks++;
    const invariant=await pool.query(`SELECT
      (SELECT COUNT(*)::int FROM transactions WHERE business_id=ANY($1::bigint[])) transactions,
      (SELECT COUNT(*)::int FROM inventory WHERE business_id=ANY($1::bigint[])) inventory,
      (SELECT COUNT(*)::int FROM order_payments WHERE order_id=ANY($2::bigint[])) payments,
      (SELECT COUNT(*)::int FROM order_stock_reservations WHERE order_id=ANY($2::bigint[])) reservations`,[businesses.map(x=>x.id),orders.map(x=>x.id)]);
    assert.deepEqual(invariant.rows[0],{transactions:0,inventory:0,payments:0,reservations:0});checks++;
    // Observe the existing worker's real provider-disabled result. Never invoke
    // a global worker manually or substitute a successful delivery response.
    let deliveries=[];
    for(let attempt=0;attempt<90;attempt++){
      const result=await pool.query(`SELECT d.channel,d.status,d.error_code,d.provider_reference
        FROM notification_deliveries d JOIN notification_recipients r ON r.id=d.recipient_id
        JOIN notification_events e ON e.id=r.event_id
        WHERE e.event_code='order.billing_document' AND e.source_service='sales_documents'
          AND e.entity_type='order' AND e.entity_id=ANY($1::text[])`,[orders.map(x=>String(x.id))]);
      deliveries=result.rows;
      if(deliveries.filter(d=>d.channel==='email').length===5&&deliveries.filter(d=>d.channel==='email').every(d=>d.status==='not_configured'))break;
      await sleep(500);
    }
    exact(deliveries.filter(d=>d.channel==='email').length,5,'one email channel for each explicit accepted intent');
    truth(deliveries.filter(d=>d.channel==='email').every(d=>d.status==='not_configured'&&d.error_code==='email_provider_not_configured'&&!d.provider_reference),'no provider delivery is fabricated');
    exact(deliveries.filter(d=>d.channel==='push').length,0,'controlled QA does not queue push notifications');
  }catch(e){failure=e}
  finally{
    let cleanupError=null;
    try{
      await cleanupSalesDocuments857Fixtures({pool,marker,businesses,orders,accountIds:savedAccounts.map(x=>Number(x.id))});
      fixturesRemoved=true;
    }catch(e){cleanupError=e}
    // Restore controlled identities even when fixture cleanup fails. Provider
    // configuration remains disabled until the deployer sees cleanup PASS.
    const restore=async action=>{try{await action()}catch(e){cleanupError??=e}};
    if(workspaceSaved)await restore(async()=>{
      const merchantId=Number(savedAccounts.find(x=>x.role==='merchant').id);
      if(originalWorkspace)await pool.query("INSERT INTO account_business_preferences(account_id,role,business_id,updated_at) VALUES($1,'merchant',$2,$3) ON CONFLICT(account_id,role) DO UPDATE SET business_id=EXCLUDED.business_id,updated_at=EXCLUDED.updated_at",[merchantId,originalWorkspace.business_id,originalWorkspace.updated_at]);
      else await pool.query("DELETE FROM account_business_preferences WHERE account_id=$1 AND role='merchant'",[merchantId]);
    });
    for(const saved of savedPreferences)await restore(async()=>{
        if(saved.row)await pool.query(`INSERT INTO notification_preferences(account_id,profile_role,category,in_app_enabled,email_enabled,push_enabled,updated_at)
          VALUES($1,'customer','operational',$2,$3,$4,$5) ON CONFLICT(account_id,profile_role,category)
          DO UPDATE SET in_app_enabled=EXCLUDED.in_app_enabled,email_enabled=EXCLUDED.email_enabled,push_enabled=EXCLUDED.push_enabled,updated_at=EXCLUDED.updated_at`,
          [saved.accountId,saved.row.in_app_enabled,saved.row.email_enabled,saved.row.push_enabled,saved.row.updated_at]);
        else await pool.query("DELETE FROM notification_preferences WHERE account_id=$1 AND profile_role='customer' AND category='operational'",[saved.accountId]);
    });
    for(const saved of savedAccounts)await restore(()=>pool.query('UPDATE accounts SET active_role=$2,email_verified_at=$3 WHERE id=$1 AND account_mode=$4 AND test_role=$5',[saved.id,saved.active_role,saved.email_verified_at,'company_test',saved.role]));
    for(const session of sessions)await restore(async()=>{
        const logout=await http('/api/auth/logout',{method:'POST',token:session.token,body:{}});
        if(![200,401].includes(logout.status))throw new Error('Sales documents QA session logout failed.');
    });
    if(cleanupError)failure=new AggregateError([failure,cleanupError].filter(Boolean),'Sales documents QA cleanup/restore failed. Keep email transport disabled.');
  }
  if(failure)throw failure;
  return{status:'PASS',wave:CUSTOMER_SALES_DOCUMENTS_857_WAVE,checks,authenticated_company_test:true,
    real_http_postgresql:true,real_email_sent:false,push_notifications_sent:false,
    provider_disabled_observed:true,immutable_retry_after_source_change:true,
    economic_transactions_created:0,fixtures_removed:fixturesRemoved,physical_android:false};
}
