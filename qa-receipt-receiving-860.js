import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {deletePrivateEvidence} from './private-evidence-core.js';
import {validateRuntimeSafety} from './runtime-safety.js';

export const RECEIPT_RECEIVING_860_WAVE='receipt_receiving_860';
const API='/api/inventory/receipt-receivings';
const VAULT='/api/procurement/purchase-documents';
const PNG='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl2s5YAAAAASUVORK5CYII=';
const uuid=value=>typeof value==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(value);
const positiveId=value=>(typeof value==='number'||typeof value==='string')&&/^[1-9][0-9]*$/.test(String(value))&&Number.isSafeInteger(Number(value));
const scopeName=marker=>'QA Receipt Receiving 860 '+marker;
const documentKey=marker=>'qa860receive_'+marker.replaceAll('-','');
const fileName=marker=>'qa856-receive860-'+marker+'.png';

export function assertReceiptReceiving860Safety({base,env=process.env}){
  const runtime=validateRuntimeSafety(env);
  if(!runtime.previewService||runtime.appEnvironment!=='qa'||!/(?:^|_)(?:qa|test)$/.test(runtime.databaseName))
    throw new Error('Receipt receiving QA requires the isolated accounting-preview QA database.');
  let url;
  try{url=new URL(base)}catch{throw new Error('Receipt receiving QA requires its loopback origin.');}
  if(url.protocol!=='http:'||url.hostname!=='127.0.0.1'||url.username||url.password||
     url.pathname!=='/'||url.search||url.hash)
    throw new Error('Receipt receiving QA requires its loopback origin.');
  return runtime;
}

function ownedScope({marker,businesses,merchantAccountId}){
  if(!uuid(marker)||!Array.isArray(businesses)||!positiveId(merchantAccountId)||
     businesses.some(b=>!positiveId(b.id)||!['A','B'].includes(b.suffix)||b.name!==scopeName(marker)+' '+b.suffix)||
     new Set(businesses.map(b=>String(b.id))).size!==businesses.length)
    throw new Error('Receipt receiving QA cleanup scope is invalid.');
}

// All deletes are limited to the invocation's freshly created businesses and
// exact original filename/key. A failed object-store delete leaves its native
// delete_requested record for bounded reconciliation; it is never hidden.
export async function cleanupReceiptReceiving860Fixtures({pool,marker,businesses,merchantAccountId,
  deleteEvidence=deletePrivateEvidence}){
  ownedScope({marker,businesses,merchantAccountId});
  const ids=businesses.map(b=>Number(b.id)),objects=[];
  const client=await pool.connect();
  try{
    await client.query('BEGIN');
    for(const business of businesses){
      const found=await client.query('SELECT name FROM businesses WHERE id=$1 FOR UPDATE',[business.id]);
      if(found.rowCount!==1||found.rows[0].name!==business.name)
        throw new Error('Receipt receiving QA business ownership mismatch.');
    }
    const docs=await client.query('SELECT id,business_id,created_by_account_id,client_request_key,private_evidence_object_id FROM merchant_purchase_documents WHERE business_id=ANY($1::bigint[]) FOR UPDATE',[ids]);
    if(docs.rowCount>1||docs.rows.some(row=>Number(row.created_by_account_id)!==Number(merchantAccountId)||row.client_request_key!==documentKey(marker)))
      throw new Error('Receipt receiving QA document ownership mismatch.');
    const evidence=await client.query(`SELECT id,owner_account_id,created_by_account_id,source_type,source_id,original_file_name
      FROM private_evidence_objects WHERE original_file_name=$1 FOR UPDATE`,[fileName(marker)]);
    if(evidence.rowCount>1||evidence.rows.some(row=>Number(row.owner_account_id)!==Number(merchantAccountId)||
      Number(row.created_by_account_id)!==Number(merchantAccountId)||row.source_type!=='merchant_purchase_document'||
      (row.source_id!=='pending'&&!docs.rows.some(doc=>String(doc.id)===row.source_id&&String(doc.private_evidence_object_id)===String(row.id)))))
      throw new Error('Receipt receiving QA private original ownership mismatch.');
    if(docs.rows.some(doc=>doc.private_evidence_object_id&&!evidence.rows.some(row=>String(row.id)===String(doc.private_evidence_object_id))))
      throw new Error('Receipt receiving QA private original is outside its fixture.');
    objects.push(...evidence.rows);
    const inventory=await client.query('SELECT id,item FROM inventory WHERE business_id=ANY($1::bigint[]) FOR UPDATE',[ids]);
    if(inventory.rows.some(row=>!String(row.item).startsWith(scopeName(marker)+' ')))
      throw new Error('Receipt receiving QA Inventory ownership mismatch.');
    // The new receipt record and child purchase intents both retain immutable
    // source evidence. Delete these only as part of this owned fixture cleanup.
    for(const table of ['receipt_intelligence_receivings','inventory_purchase_intents','audit_events','accounting_tenancy_events'])
      await client.query('DELETE FROM '+table+' WHERE business_id=ANY($1::bigint[])',[ids]);
    await client.query('DELETE FROM receipt_intelligence_reviews WHERE draft_id IN (SELECT id FROM receipt_intelligence_drafts WHERE business_id=ANY($1::bigint[]))',[ids]);
    await client.query('DELETE FROM receipt_intelligence_drafts WHERE business_id=ANY($1::bigint[])',[ids]);
    await client.query('DELETE FROM receipt_intelligence_aliases WHERE business_id=ANY($1::bigint[])',[ids]);
    await client.query('DELETE FROM merchant_purchase_document_links WHERE document_id=ANY($1::bigint[])',[docs.rows.map(row=>Number(row.id))]);
    for(const table of ['merchant_purchase_document_evidence','merchant_purchase_document_metadata_audit','merchant_purchase_documents',
      'inventory_lot_location_balances','inventory_location_balances','inventory_purchases','supply_lots',
      'transactions','inventory','inventory_storage_locations','budgets'])
      await client.query('DELETE FROM '+table+' WHERE business_id=ANY($1::bigint[])',[ids]);
    for(const table of ['account_business_preferences','profile_business_bindings','business_memberships'])
      await client.query('DELETE FROM '+table+' WHERE business_id=ANY($1::bigint[])',[ids]);
    const removed=await client.query('DELETE FROM businesses WHERE id=ANY($1::bigint[])',[ids]);
    if(removed.rowCount!==ids.length)throw new Error('Receipt receiving QA did not remove every owned business.');
    const remaining=await client.query(`SELECT
      (SELECT COUNT(*)::int FROM businesses WHERE id=ANY($1::bigint[])) businesses,
      (SELECT COUNT(*)::int FROM merchant_purchase_documents WHERE business_id=ANY($1::bigint[])) documents,
      (SELECT COUNT(*)::int FROM receipt_intelligence_receivings WHERE business_id=ANY($1::bigint[])) receivings,
      (SELECT COUNT(*)::int FROM inventory_purchase_intents WHERE business_id=ANY($1::bigint[])) intents,
      (SELECT COUNT(*)::int FROM inventory WHERE business_id=ANY($1::bigint[])) inventory,
      (SELECT COUNT(*)::int FROM transactions WHERE business_id=ANY($1::bigint[])) transactions`,[ids]);
    if(!remaining.rows[0]||Object.values(remaining.rows[0]).some(Number))
      throw new Error('Receipt receiving QA cleanup left economic or receipt records.');
    await client.query('COMMIT');
  }catch(error){await client.query('ROLLBACK').catch(()=>{});throw error;}
  finally{client.release();}
  for(const object of objects){
    await deleteEvidence(pool,{objectId:Number(object.id),actorAccountId:Number(merchantAccountId),purpose:'qa_856_fixture_cleanup'});
    await pool.query('DELETE FROM private_evidence_access_audit WHERE object_id=$1',[object.id]);
    const removed=await pool.query(`DELETE FROM private_evidence_objects WHERE id=$1 AND owner_account_id=$2
      AND created_by_account_id=$2 AND source_type='merchant_purchase_document' AND source_id=$3
      AND original_file_name=$4 AND retention_state='deleted'`,[object.id,merchantAccountId,object.source_id,fileName(marker)]);
    if(removed.rowCount!==1)throw new Error('Receipt receiving QA private original was not removed.');
  }
  const remainingObjects=await pool.query('SELECT COUNT(*)::int count FROM private_evidence_objects WHERE original_file_name=$1',[fileName(marker)]);
  if(Number(remainingObjects.rows[0]?.count)!==0)throw new Error('Receipt receiving QA private original cleanup is incomplete.');
}

export async function snapshotReceiptReceiving860Economics(pool,businessIds){
  if(!Array.isArray(businessIds)||!businessIds.length||!businessIds.every(positiveId))
    throw new Error('Receipt receiving QA snapshot scope is invalid.');
  const inventory=await pool.query('SELECT id,business_id,quantity::text quantity,unit,base_unit FROM inventory WHERE business_id=ANY($1::bigint[]) ORDER BY id',[businessIds]);
  const balances=await pool.query('SELECT business_id,inventory_id,location_id,quantity::text quantity FROM inventory_location_balances WHERE business_id=ANY($1::bigint[]) ORDER BY inventory_id,location_id',[businessIds]);
  const lots=await pool.query('SELECT business_id,inventory_id,lot_id,location_id,quantity::text quantity FROM inventory_lot_location_balances WHERE business_id=ANY($1::bigint[]) ORDER BY lot_id,location_id',[businessIds]);
  const counts=await pool.query(`SELECT
    (SELECT COUNT(*)::int FROM inventory_purchases WHERE business_id=ANY($1::bigint[])) purchases,
    (SELECT COUNT(*)::int FROM supply_lots WHERE business_id=ANY($1::bigint[])) lots,
    (SELECT COUNT(*)::int FROM inventory_purchase_intents WHERE business_id=ANY($1::bigint[])) intents,
    (SELECT COUNT(*)::int FROM receipt_intelligence_receivings WHERE business_id=ANY($1::bigint[])) receivings,
    (SELECT COUNT(*)::int FROM transactions WHERE business_id=ANY($1::bigint[])) transactions,
    (SELECT COUNT(*)::int FROM merchant_purchase_document_links l JOIN merchant_purchase_documents d ON d.id=l.document_id WHERE d.business_id=ANY($1::bigint[])) links`,[businessIds]);
  return{inventory:inventory.rows,balances:balances.rows,lot_balances:lots.rows,counts:counts.rows[0]};
}

export async function restoreReceiptReceiving860Workspace({pool,merchantAccountId,businessIds,preference}){
  if(!positiveId(merchantAccountId)||!Array.isArray(businessIds)||!businessIds.length||!businessIds.every(positiveId)||
     (preference&&(!positiveId(preference.business_id)||!preference.updated_at)))
    throw new Error('Receipt receiving QA workspace restoration scope is invalid.');
  const current=await pool.query("SELECT business_id FROM account_business_preferences WHERE account_id=$1 AND role='merchant'",[merchantAccountId]);
  if(current.rowCount!==1||!businessIds.some(id=>Number(id)===Number(current.rows[0].business_id)))
    throw new Error('Receipt receiving QA workspace changed outside its own fixture; refusing to overwrite it.');
  const currentBusinessId=Number(current.rows[0].business_id);
  // A concurrent workspace change after the read must also win over cleanup.
  const restored=preference
    ?await pool.query("UPDATE account_business_preferences SET business_id=$2,updated_at=$3 WHERE account_id=$1 AND role='merchant' AND business_id=$4 RETURNING business_id",
      [merchantAccountId,preference.business_id,preference.updated_at,currentBusinessId])
    :await pool.query("DELETE FROM account_business_preferences WHERE account_id=$1 AND role='merchant' AND business_id=$2 RETURNING business_id",
      [merchantAccountId,currentBusinessId]);
  if(restored.rowCount!==1)throw new Error('Receipt receiving QA workspace changed during restoration; refusing to overwrite it.');
}

export async function runReceiptReceiving860Acceptance({pool,base,secret,env=process.env,aliases,helpers}){
  const runtime=assertReceiptReceiving860Safety({base,env});
  if(String(secret||'').length<32)throw new Error('Receipt receiving QA requires its dedicated automation secret.');
  const {qaAccountSession,ensureActiveRole,requestJson}=helpers||{};
  if(![qaAccountSession,ensureActiveRole,requestJson].every(fn=>typeof fn==='function'))
    throw new Error('Receipt receiving QA helpers are incomplete.');
  const database=await pool.query('SELECT current_database() AS name');
  if(database.rows[0]?.name!==runtime.databaseName)throw new Error('Receipt receiving QA database target mismatch.');
  const marker=crypto.randomUUID(),businesses=[],sessions=[],accounts=[];
  let merchant,customer,preference,preferenceChanged=false,checks=0,failure,fixturesRemoved=false;
  const exact=(actual,expected,label)=>{assert.deepEqual(actual,expected,'Receipt receiving 860: '+label);checks++;};
  const truth=(actual,label)=>{assert.ok(actual,'Receipt receiving 860: '+label);checks++;};
  const request=(path,body,{token=merchant?.token,origin,headers={}}={})=>requestJson(base,path,{
    method:'POST',token,body,headers:{...(origin===undefined?{}:{'x-abl-inventory-origin-business':String(origin)}),...headers}
  });
  const select=async businessId=>{
    preferenceChanged=true;
    const result=await requestJson(base,'/api/accounting/active-workspace',{
      method:'PATCH',token:merchant.token,body:{business_id:businessId}
    });
    exact(result.status,200,'authenticated Merchant workspace switch');
  };
  const makeBusiness=async suffix=>{
    const name=scopeName(marker)+' '+suffix;
    const result=await pool.query("INSERT INTO businesses(name,country_code,currency_code) VALUES($1,'PH','PHP') RETURNING id",[name]);
    const fixture={id:Number(result.rows[0]?.id),name,suffix};
    if(!positiveId(fixture.id))throw new Error('Receipt receiving QA business was not created.');
    businesses.push(fixture);
    await pool.query("INSERT INTO business_memberships(business_id,account_id,membership_role,active) VALUES($1,$2,'owner',TRUE)",[fixture.id,merchant.accountId]);
    await pool.query("INSERT INTO profile_business_bindings(account_id,role,business_id,status,is_primary) VALUES($1,'merchant',$2,'active',FALSE)",[merchant.accountId,fixture.id]);
    return fixture.id;
  };
  const makeInventory=async(businessId,label)=>{
    const name=scopeName(marker)+' '+label;
    const location=await pool.query(`INSERT INTO inventory_storage_locations(business_id,name,storage_condition,storage_area_type,location_label,created_by_account_id)
      VALUES($1,$2,'dry','pantry',$2,$3) RETURNING id,name,location_label,updated_at`,[businessId,name,merchant.accountId]);
    const loc=location.rows[0];
    const item=await pool.query(`INSERT INTO inventory(business_id,item,unit,base_unit,measurement_family,quantity,unit_cost,inventory_type,
      inventory_domain,stock_role,storage_condition,storage_area_type,storage_location_label)
      VALUES($1,$2,'g','g','mass',0,0.05,'ingredient','food','ingredient','dry','pantry',$2) RETURNING id`,[businessId,name]);
    const id=Number(item.rows[0]?.id);
    truth(positiveId(id)&&positiveId(loc?.id),'owned Inventory and location identifiers');
    await pool.query('INSERT INTO inventory_location_balances(business_id,inventory_id,location_id,quantity) VALUES($1,$2,$3,0)',[businessId,id,loc.id]);
    return{id,name,location:{...loc,id:Number(loc.id)}};
  };
  try{
    // Confirm the pre-existing designated identities before credential/session
    // helpers, so this wave can never request verification email or onboarding.
    for(const role of ['merchant','customer']){
      const found=await pool.query(`SELECT a.id,a.active_role,a.email_verified_at FROM accounts a
        JOIN profiles p ON p.account_id=a.id AND p.role=$2 AND p.enabled=TRUE
        WHERE LOWER(a.email)=LOWER($1) AND a.account_mode='company_test' AND a.test_role=$2`,[aliases?.[role],role]);
      if(found.rowCount!==1||!found.rows[0].email_verified_at)
        throw new Error('Receipt receiving QA requires its existing verified '+role+' company_test identity.');
      accounts.push({...found.rows[0],role});
    }
    if(Number(accounts[0].id)===Number(accounts[1].id))throw new Error('Receipt receiving QA needs distinct controlled identities.');
    for(const saved of accounts){
      const session=await qaAccountSession({pool,base,secret,email:aliases[saved.role],role:saved.role,label:'Receipt receiving 860 '+saved.role+' QA'});
      sessions.push({...session,role:saved.role});
      exact(Number(session.accountId),Number(saved.id),'existing controlled identity preserved');
      saved.roleRequested=true;
      await ensureActiveRole({base,token:session.token,role:saved.role,label:'Receipt receiving 860 '+saved.role+' QA'});
      const me=await requestJson(base,'/api/me',{token:session.token});
      exact(me.status,200,'real authenticated session');
      exact(me.json?.account?.account_mode,'company_test','controlled account classification');
      exact(me.json?.account?.test_role,saved.role,'designated profile classification');
      if(saved.role==='merchant')merchant=session;else customer=session;
    }
    const prior=await pool.query("SELECT 1 FROM businesses WHERE name LIKE 'QA Receipt Receiving 860 %' LIMIT 1");
    if(prior.rowCount)throw new Error('A prior receipt receiving QA fixture remains; refusing to overwrite it.');
    preference=(await pool.query("SELECT business_id,updated_at FROM account_business_preferences WHERE account_id=$1 AND role='merchant'",[merchant.accountId])).rows[0]||null;
    const a=await makeBusiness('A'),b=await makeBusiness('B');
    const rice=await makeInventory(a,'Rice'),sugar=await makeInventory(a,'Sugar'),foreign=await makeInventory(b,'Foreign');
    await select(a);
    const before=await snapshotReceiptReceiving860Economics(pool,[a,b]);
    exact(before.counts,{purchases:0,lots:0,intents:0,receivings:0,transactions:0,links:0},'clean stock-only fixture');
    const extraction={vendor_name:'Synthetic QA receiving market',document_number:'QA860-'+marker,
      issue_date:'2026-11-29',currency_code:'PHP',document_total:'80.00',subtotal:'80.00',
      lines:[
        {raw_text:'Rice 1 kg 50.00',description:'Rice',quantity:'1',unit:'kg',unit_price:'50.00',line_total:'50.00',confidence:1,evidence:'Rice 1 kg 50.00'},
        {raw_text:'Sugar 0.5 kg 30.00',description:'Sugar',quantity:'0.5',unit:'kg',unit_price:'60.00',line_total:'30.00',confidence:1,evidence:'Sugar 0.5 kg 30.00'}]};
    const uploaded=await request(VAULT,{business_id:a,client_request_key:documentKey(marker),document_kind:'purchase_receipt',
      issuer_name:extraction.vendor_name,document_number:extraction.document_number,issue_date:extraction.issue_date,
      currency_code:'PHP',gross_amount:'80.00',note:'Synthetic QA physical receiving only; no real purchase or payment.',
      links:[],file_name:fileName(marker),data_url:PNG});
    exact(uploaded.status,201,'synthetic original uploaded through private vault');
    const documentId=Number(uploaded.json?.document?.id);
    truth(positiveId(documentId)&&uploaded.json?.document?.has_attachment===true,'durable receipt with private original');
    const original=await pool.query(`SELECT p.id,p.scan_status,p.retention_state,p.source_id,p.owner_account_id,p.created_by_account_id
      FROM merchant_purchase_documents d JOIN private_evidence_objects p ON p.id=d.private_evidence_object_id
      WHERE d.id=$1 AND d.business_id=$2 AND p.source_type='merchant_purchase_document' AND p.original_file_name=$3`,[documentId,a,fileName(marker)]);
    exact(original.rowCount,1,'original remains exactly bound to receipt');
    exact(original.rows[0].scan_status,'clean','native original scan passed');
    exact(original.rows[0].retention_state,'active','native original retention remains active');
    exact(original.rows[0].source_id,String(documentId),'original source points to exact receipt');
    exact(Number(original.rows[0].owner_account_id),merchant.accountId,'original owner is controlled Merchant');
    const manual=await request(VAULT+'/'+documentId+'/intelligence/manual',{business_id:a,extraction});
    exact(manual.status,201,'manual draft saved without external provider');
    exact(manual.json?.draft?.provider,'manual','manual provenance');
    const draftId=Number(manual.json?.draft?.id);
    const decisions=[{line_index:0,action:'receive',inventory_id:rice.id,received_quantity:1,received_unit:'kg',confirmed_total_cost:'50.00'},
      {line_index:1,action:'receive',inventory_id:sugar.id,received_quantity:0.5,received_unit:'kg',confirmed_total_cost:'30.00'}];
    const review=expectedVersion=>request(VAULT+'/'+documentId+'/intelligence/review',{
      business_id:a,draft_id:draftId,expected_version:expectedVersion,client_request_key:'qa860review_'+crypto.randomUUID().replaceAll('-',''),decisions});
    exact((await review(1)).status,200,'explicit two-line human review saved');
    let version=2;
    const prepare=()=>request(API+'/prepare',{business_id:a,document_id:documentId,draft_id:draftId,expected_version:version},{origin:a});
    const makeCommit=prepared=>({business_id:a,document_id:documentId,draft_id:draftId,expected_version:version,
      review_sha256:prepared.review_sha256,document_sha256:prepared.document_sha256,
      client_request_key:'qa860receive_'+crypto.randomUUID().replaceAll('-',''),confirm_received:true,
      items:[rice,sugar].map(item=>({inventory_id:item.id,location_id:item.location.id,
        location_sha256:prepared.locations.find(location=>Number(location.id)===item.location.id)?.location_sha256,
        expires_at:null,lot_code:''}))});
    const prepared=await prepare();
    exact(prepared.status,200,'authenticated read-only receiving preparation');
    exact(prepared.json?.can_receive,true,'balanced two-item physical receiving candidate');
    exact(prepared.json?.stock_posted,false,'prepare does not post stock');
    exact(prepared.json?.payment_recorded,false,'prepare does not record payment');
    exact(prepared.json?.expense_recorded,false,'prepare does not record expense');
    exact(prepared.json?.items?.map(item=>Number(item.inventory_id)).sort((x,y)=>x-y),[rice.id,sugar.id].sort((x,y)=>x-y),'only reviewed Inventory is offered');
    let payload=makeCommit(prepared.json);
    truth(payload.items.every(item=>/^[a-f0-9]{64}$/.test(item.location_sha256||'')),'explicit owned location evidence');
    exact(await snapshotReceiptReceiving860Economics(pool,[a,b]),before,'upload/review/prepare leaves stock, lots, purchases and Money unchanged');
    const receive=(body=payload,options={})=>request(API,body,{origin:a,...options});
    const reconcile=(body=payload,options={})=>request(API+'/reconcile',body,{origin:a,...options});
    const absent=await reconcile();
    exact(absent.status,200,'read-only absent intent reconciliation');
    exact(absent.json?.status,'not_found','absence is explicit');
    exact(absent.json?.can_retry,false,'absence is never automatic retry/rollback proof');
    exact((await receive(payload,{token:''})).status,401,'guest cannot receive stock');
    exact((await receive(payload,{token:customer.token})).status,403,'Customer cannot receive Merchant stock');
    exact((await receive(payload,{origin:undefined})).status,409,'origin business is required');
    exact((await receive(payload,{origin:b})).status,409,'body and origin mismatch cannot retarget receipt');
    const foreignDocument=await request(API+'/prepare',{business_id:b,document_id:documentId,draft_id:draftId,expected_version:version},{origin:b});
    exact(foreignDocument.status,404,'foreign origin cannot address this receipt');
    const invalidSecond=await receive({...payload,items:[payload.items[0],{...payload.items[1],inventory_id:foreign.id}]});
    truth([400,403,404,409,422].includes(invalidSecond.status),'invalid second product is denied before any commit');
    const foreignLocation=await receive({...payload,items:[payload.items[0],{...payload.items[1],location_id:foreign.location.id}]});
    truth([400,403,404,409,422].includes(foreignLocation.status),'foreign second location is denied');
    const unconfirmed=await receive({...payload,confirm_received:false});
    truth([400,409,422].includes(unconfirmed.status),'physical receiving needs explicit confirmation');
    exact(await snapshotReceiptReceiving860Economics(pool,[a,b]),before,'all denied multi-line requests leave zero effects');
    await pool.query("UPDATE inventory SET unit='ml',base_unit='ml',measurement_family='volume' WHERE id=$1 AND business_id=$2",[sugar.id,a]);
    try{exact((await receive()).status,409,'changed second Inventory unit invalidates prepared receiving');}
    finally{await pool.query("UPDATE inventory SET unit='g',base_unit='g',measurement_family='mass' WHERE id=$1 AND business_id=$2",[sugar.id,a]);}
    await pool.query("UPDATE inventory_storage_locations SET location_label=location_label||' changed' WHERE id=$1 AND business_id=$2",[sugar.location.id,a]);
    try{exact((await receive()).status,409,'changed storage evidence invalidates prepared receiving');}
    finally{await pool.query('UPDATE inventory_storage_locations SET location_label=$3,updated_at=$4 WHERE id=$1 AND business_id=$2',[sugar.location.id,a,sugar.location.location_label,sugar.location.updated_at]);}
    await pool.query("UPDATE profile_business_bindings SET status='revoked' WHERE account_id=$1 AND role='merchant' AND business_id=$2",[merchant.accountId,a]);
    try{
      exact((await receive()).status,403,'revoked Merchant cannot receive');
      exact((await reconcile()).status,403,'revoked Merchant cannot reconcile');
    }finally{await pool.query("UPDATE profile_business_bindings SET status='active' WHERE account_id=$1 AND role='merchant' AND business_id=$2",[merchant.accountId,a]);}
    exact((await review(2)).status,200,'a later explicit review increments source version');
    exact((await receive()).status,409,'stale prepared review cannot receive stock');
    version=3;
    const fresh=await prepare();exact(fresh.status,200,'fresh review can prepare again');
    exact(fresh.json?.can_receive,true,'new reviewed candidate remains actionable');
    payload=makeCommit(fresh.json);
    exact(await snapshotReceiptReceiving860Economics(pool,[a,b]),before,'stale unit/location/review/revocation trials leave zero effects');
    // Native Inventory origin authority allows an already-bound A intent after
    // the visible preference becomes B, without retargeting or overwriting B.
    await select(b);
    const received=await Promise.all([receive(),receive()]);
    exact(received.map(result=>result.status).sort(),[200,201],'one receipt-wide commit and one concurrent replay');
    const first=received.find(result=>result.status===201).json,duplicate=received.find(result=>result.status===200).json;
    exact(first.already_received,false,'first commit acknowledged');
    exact(duplicate.already_received,true,'concurrent replay acknowledged');
    const comparable=value=>{const {already_received,...rest}=value;return rest;};
    exact(comparable(duplicate),comparable(first),'concurrent replay is original receipt evidence');
    exact(first.stock_posted,true,'explicit confirmation posts stock');
    exact(first.payment_recorded,false,'receiving never records payment');
    exact(first.expense_recorded,false,'receiving never creates Money expense');
    exact(first.purchases?.length,2,'one canonical purchase per mapped product');
    const context=await requestJson(base,'/api/accounting/workspaces',{token:merchant.token});
    exact(Number(context.json?.active_business_id),b,'origin A receiving preserves newer selected business B');
    await select(a);
    const recovered=await reconcile();
    exact(recovered.status,200,'read-only reconciliation retrieves committed original intent');
    exact(recovered.json?.status,'received','committed outcome is explicit');
    exact(recovered.json?.can_retry,false,'committed outcome never asks to retry');
    exact(comparable(recovered.json),comparable(first),'reconciliation preserves original canonical response');
    const replay=await receive();exact(replay.status,200,'acknowledged intent remains replayable');
    exact(comparable(replay.json),comparable(first),'replay never uses current stock as original receipt');
    const changed=await receive({...payload,items:[{...payload.items[0],lot_code:'changed'},payload.items[1]]});
    exact(changed.status,409,'same key cannot accept changed physical evidence');
    exact((await receive({...payload,client_request_key:'qa860other_'+crypto.randomUUID().replaceAll('-','')})).status,409,'different key cannot receive same original twice');
    const persisted=await snapshotReceiptReceiving860Economics(pool,[a,b]);
    exact(persisted.counts,{purchases:2,lots:2,intents:2,receivings:1,transactions:0,links:2},'exact stock-only canonical row counts');
    for(const [item,quantity,cost] of [[rice,1000,50],[sugar,500,30]]){
      exact(Number(persisted.inventory.find(row=>Number(row.id)===item.id)?.quantity),quantity,'canonical stock increased exactly once');
      const proof=await pool.query(`SELECT p.id,p.inventory_id,p.transaction_id,p.base_quantity,p.base_unit,p.total_cost,
        l.id AS lot_id,l.quantity_received_base,l.quantity_remaining_base,ll.location_id,ll.quantity AS located_quantity,
        i.purchase_id AS intent_purchase_id,link.linked_id AS source_purchase_id
        FROM inventory_purchases p
        JOIN supply_lots l ON l.business_id=p.business_id AND l.inventory_id=p.inventory_id
          AND l.internal_lot_code='INV-'||p.business_id||'-'||p.id
        JOIN inventory_lot_location_balances ll ON ll.business_id=p.business_id AND ll.inventory_id=p.inventory_id AND ll.lot_id=l.id
        JOIN inventory_purchase_intents i ON i.business_id=p.business_id AND i.purchase_id=p.id AND i.account_id=$3 AND i.committed_at IS NOT NULL
        JOIN merchant_purchase_document_links link ON link.document_id=$4 AND link.link_kind='inventory_purchase' AND link.linked_id=p.id
        WHERE p.business_id=$1 AND p.inventory_id=$2`,[a,item.id,merchant.accountId,documentId]);
      exact(proof.rowCount,1,'one matching purchase/lot/location/intent/source link');
      const row=proof.rows[0];
      exact(row.transaction_id,null,'canonical purchase has no Money transaction');
      for(const field of ['base_quantity','quantity_received_base','quantity_remaining_base','located_quantity'])exact(Number(row[field]),quantity,'exact '+field);
      exact(row.base_unit,'g','canonical normalized base unit');
      exact(Number(row.total_cost),cost,'confirmed line cost preserved');
      exact(Number(row.location_id),item.location.id,'physical destination preserved');
      const response=first.purchases.find(purchase=>Number(purchase.inventory_id)===item.id);
      exact(Number(response?.purchase_id),Number(row.id),'response links canonical purchase');
      exact(Number(response?.lot_id),Number(row.lot_id),'response links canonical lot');
      exact(Number(persisted.balances.find(balance=>Number(balance.inventory_id)===item.id&&Number(balance.location_id)===item.location.id)?.quantity),quantity,'location balance equals received stock');
    }
    exact(Number(persisted.inventory.find(row=>Number(row.id)===foreign.id)?.quantity),0,'foreign business stock unchanged');
    const afterPrepare=await prepare();
    exact(afterPrepare.status,200,'already received preparation stays read-only');
    exact(afterPrepare.json?.can_receive,false,'received original cannot be offered for new stock');
    truth(afterPrepare.json?.issues?.includes('RECEIPT_ALREADY_RECEIVED'),'received source has an explicit reason');
    exact(await snapshotReceiptReceiving860Economics(pool,[a,b]),persisted,'replay/reconciliation/preparation never repeat stock or Money');
    const provider=await pool.query("SELECT COUNT(*)::int count FROM receipt_intelligence_drafts WHERE business_id=ANY($1::bigint[]) AND provider<>'manual'",[[a,b]]);
    exact(provider.rows[0]?.count,0,'no AI/provider analysis was created');
    const originalFile=await requestJson(base,VAULT+'/'+documentId+'?business_id='+a,{token:merchant.token});
    exact(originalFile.status,200,'private source receipt stays accessible after receiving');
  }catch(error){failure=error;}
  finally{
    const errors=[];
    const restore=async action=>{try{await action();}catch(error){errors.push(error);}};
    if(preferenceChanged&&merchant)await restore(()=>restoreReceiptReceiving860Workspace({pool,
      merchantAccountId:merchant.accountId,businessIds:businesses.map(b=>b.id),preference}));
    if(merchant)await restore(async()=>{
      await cleanupReceiptReceiving860Fixtures({pool,marker,businesses,merchantAccountId:merchant.accountId});
      fixturesRemoved=true;
    });
    for(const saved of accounts.filter(account=>account.roleRequested))await restore(async()=>{
      const restored=await pool.query(`UPDATE accounts SET active_role=$2 WHERE id=$1 AND account_mode='company_test'
        AND test_role=$3 AND active_role=$3 RETURNING id`,[saved.id,saved.active_role,saved.role]);
      if(restored.rowCount!==1)throw new Error('Receipt receiving QA controlled profile restoration failed.');
    });
    for(const session of sessions)await restore(async()=>{
      const logout=await requestJson(base,'/api/auth/logout',{method:'POST',token:session.token,body:{}});
      if(![200,401].includes(logout.status))throw new Error('Receipt receiving QA session logout failed.');
    });
    if(errors.length)failure=new AggregateError([failure,...errors].filter(Boolean),'Receipt receiving QA fixture or settings restoration failed.');
  }
  if(failure)throw failure;
  return{status:'PASS',wave:RECEIPT_RECEIVING_860_WAVE,checks,authenticated_company_test:true,
    real_http_postgresql:true,private_original_and_manual_review:true,two_item_canonical_receiving:true,
    stock_lot_location_source_links:true,concurrent_original_intent_replay:true,read_only_reconciliation:true,
    invalid_second_item_zero_effects:true,stale_unit_location_review_denied:true,origin_context_and_revocation:true,
    money_transactions_created:0,external_provider_calls:0,real_payment:false,
    forced_second_line_db_fault:'not_executed_in_shared_preview; separate_disposable_postgresql_ci_gate',
    fixtures_removed:fixturesRemoved,merchant_workspace_and_roles_restored:true,physical_android:false};
}
