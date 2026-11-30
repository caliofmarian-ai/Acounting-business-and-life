// Human-confirmed, receipt-wide stock receiving. Canonical Inventory purchases,
// intents, lots and location balances remain the only stock ledger.
import {createHash} from 'node:crypto';
import {buildReceiptReceivingPreflight} from './receipt-receiving-preflight.js';
import {measurementUnit,weightedAverageUnitCost} from './merchant-catalog-core.js';
import {requireValidInventoryStorage} from './inventory-storage-core.js';
import {
  inventoryPurchaseFingerprint,claimInventoryPurchaseIntent,
  finishInventoryPurchaseIntent,lockInventoryPurchaseBusiness
} from './inventory-purchase-intent-core.js';
import {prepareInventoryPurchase,writeInventoryPurchase} from './inventory-purchase-transaction.js';

const fail=(message,status=409,code='RECEIPT_RECEIVING_REJECTED')=>{
  throw Object.assign(new Error(message),{status,code});
};
const id=(value,label)=>{
  const raw=String(value??'');
  if(!/^[1-9][0-9]*$/.test(raw)||!Number.isSafeInteger(Number(raw)))fail('Invalid '+label,400);
  return Number(raw);
};
const sha=value=>createHash('sha256').update(value).digest('hex');
const digest=value=>sha(JSON.stringify(value));
const jsonCopy=value=>JSON.parse(JSON.stringify(value));
const hashField=(value,label)=>{
  if(typeof value!=='string'||!/^[a-f0-9]{64}$/.test(value))fail('Refresh the '+label+' before receiving.',400);
  return value;
};
function exactKeys(value,allowed,label){
  if(!value||typeof value!=='object'||Array.isArray(value))fail(label+' is required.',400);
  if(Object.keys(value).some(key=>!allowed.includes(key)))fail('Unsupported '+label+' field.',400);
}
function decimal(value,{scale,max,label,positive=false}){
  const raw=String(value??'');
  const match=/^(0|[1-9][0-9]*)(?:\.([0-9]+))?$/.exec(raw);
  if(!match)fail(label+' must be an exact nonnegative decimal.');
  const fraction=(match[2]||'').replace(/0+$/,'');
  if(fraction.length>scale)fail(label+' exceeds the supported precision.');
  const units=BigInt(match[1])*10n**BigInt(scale)+BigInt(fraction.padEnd(scale,'0')||'0');
  if(units>max||(positive&&units===0n))fail(label+' is outside the supported range.');
  return units;
}
function decimalText(units,scale){
  const text=units.toString().padStart(scale+1,'0');
  return scale?text.slice(0,-scale)+'.'+text.slice(-scale):text;
}
function expiry(value){
  if(value===null||value==='')return null;
  if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value))fail('Expiry must be an observed YYYY-MM-DD date or blank.',400);
  const parsed=new Date(value+'T00:00:00Z');
  if(!Number.isFinite(parsed.getTime())||parsed.toISOString().slice(0,10)!==value)
    fail('Expiry must be a real calendar date.',400);
  return value;
}
function normalizeInput(input,{confirmation=false}={}){
  // Reuse the native intent JSON contract before reading arbitrary properties.
  inventoryPurchaseFingerprint(input);
  const common=['business_id','document_id','draft_id','expected_version'];
  const extra=['review_sha256','document_sha256','client_request_key','confirm_received','items'];
  exactKeys(input,confirmation?[...common,...extra]:common,'receiving request');
  const result={
    business_id:id(input.business_id,'business'),document_id:id(input.document_id,'document'),
    draft_id:id(input.draft_id,'draft'),expected_version:id(input.expected_version,'review version')
  };
  if(!confirmation)return result;
  const key=input.client_request_key;
  if(typeof key!=='string'||!/^[A-Za-z0-9_-]{12,100}$/.test(key))fail('A stable receipt receiving key is required.',400);
  if(input.confirm_received!==true)fail('Explicit physical receiving confirmation is required.',400);
  if(!Array.isArray(input.items)||input.items.length<1||input.items.length>80)fail('Confirm between 1 and 80 mapped Inventory items.',400);
  const seen=new Set();
  const items=input.items.map(item=>{
    exactKeys(item,['inventory_id','location_id','location_sha256','expires_at','lot_code'],'physical receiving item');
    const inventoryId=id(item.inventory_id,'Inventory item');
    if(seen.has(inventoryId))fail('Confirm each grouped Inventory item once.',400);
    seen.add(inventoryId);
    if(typeof item.lot_code!=='string'||item.lot_code.length>90||item.lot_code.trim()!==item.lot_code||/[\u0000-\u001f\u007f]/.test(item.lot_code))
      fail('Use the observed lot code, at most 90 characters, or leave it blank.',400);
    return{inventory_id:inventoryId,location_id:id(item.location_id,'storage location'),
      location_sha256:hashField(item.location_sha256,'storage location'),
      expires_at:expiry(item.expires_at),lot_code:item.lot_code};
  }).sort((a,b)=>a.inventory_id-b.inventory_id);
  return {...result,review_sha256:hashField(input.review_sha256,'saved review'),
    document_sha256:hashField(input.document_sha256,'source document'),
    client_request_key:key,confirm_received:true,items};
}

// The envelope is immutable confirmation/replay evidence, never a balance table.
// No incomplete envelope is inserted: all canonical children are already written
// in the same transaction, and its receipt-wide unique constraints prevent a
// different key/actor from receiving that document again.
export async function ensureReceiptReceivingSchema(pool){
  await pool.query(`
    CREATE TABLE IF NOT EXISTS receipt_intelligence_receivings(
      id BIGSERIAL PRIMARY KEY,
      business_id BIGINT NOT NULL REFERENCES businesses(id) ON DELETE RESTRICT,
      account_id BIGINT NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT,
      document_id BIGINT NOT NULL REFERENCES merchant_purchase_documents(id) ON DELETE RESTRICT,
      draft_id BIGINT NOT NULL REFERENCES receipt_intelligence_drafts(id) ON DELETE RESTRICT,
      client_request_key TEXT NOT NULL CHECK(length(client_request_key) BETWEEN 12 AND 100),
      request_sha256 CHAR(64) NOT NULL,
      request_json JSONB NOT NULL,
      review_sha256 CHAR(64) NOT NULL,
      document_sha256 CHAR(64) NOT NULL,
      review_snapshot JSONB NOT NULL,
      document_snapshot JSONB NOT NULL,
      response_json JSONB NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
      UNIQUE(business_id,document_id),
      UNIQUE(business_id,account_id,client_request_key),
      CHECK(jsonb_typeof(response_json)='object' AND response_json->>'status'='received')
    );
    CREATE OR REPLACE FUNCTION receipt_intelligence_receivings_immutable()
    RETURNS trigger LANGUAGE plpgsql AS $receipt_receiving_immutable$
    BEGIN
      IF NEW IS DISTINCT FROM OLD THEN
        RAISE EXCEPTION 'Confirmed receipt receiving evidence is immutable'
          USING ERRCODE='23514',CONSTRAINT='receipt_intelligence_receivings_immutable';
      END IF;
      RETURN NEW;
    END;
    $receipt_receiving_immutable$;
    DO $receipt_receiving_trigger$
    BEGIN
      IF NOT EXISTS(SELECT 1 FROM pg_trigger
        WHERE tgrelid='receipt_intelligence_receivings'::regclass
          AND tgname='receipt_intelligence_receivings_immutable') THEN
        CREATE TRIGGER receipt_intelligence_receivings_immutable BEFORE UPDATE
          ON receipt_intelligence_receivings FOR EACH ROW
          EXECUTE FUNCTION receipt_intelligence_receivings_immutable();
      END IF;
    END;
    $receipt_receiving_trigger$;
  `);
}

function locationSnapshot(row){
  return{id:id(row.id,'location'),business_id:id(row.business_id,'business'),name:row.name,
    storage_condition:row.storage_condition,storage_area_type:row.storage_area_type,
    location_label:row.location_label,storage_segregated:row.storage_segregated,
    active:row.active,updated_at:new Date(row.updated_at).toISOString()};
}
function documentSnapshot(row,evidence){
  return{id:id(row.id,'document'),business_id:id(row.business_id,'business'),
    created_by_account_id:id(row.created_by_account_id,'document owner'),
    document_kind:row.document_kind,issuer_name:row.issuer_name,document_number:row.document_number,
    issue_date:row.issue_date instanceof Date?row.issue_date.toISOString().slice(0,10):String(row.issue_date).slice(0,10),
    currency_code:String(row.currency_code).trim(),gross_amount:String(row.gross_amount??''),
    note:row.note,updated_at:new Date(row.updated_at).toISOString(),
    evidence:{id:id(evidence.id,'private original'),sha256:evidence.sha256,
      owner_account_id:id(evidence.owner_account_id,'private original owner'),
      source_type:evidence.source_type,source_id:evidence.source_id,
      scan_status:evidence.scan_status,retention_state:evidence.retention_state}};
}
async function loadPlan(client,request,{write=false}={}){
  const doc=await client.query(`SELECT * FROM merchant_purchase_documents
    WHERE id=$1 AND business_id=$2 ${write?'FOR UPDATE':'FOR SHARE'}`,[request.document_id,request.business_id]);
  if(doc.rowCount!==1)fail('Purchase document not found in the originating Merchant business.',404);
  const document=doc.rows[0];
  const originals=await client.query(`SELECT * FROM private_evidence_objects
    WHERE id=$1 AND owner_account_id=$2 AND source_type='merchant_purchase_document'
      AND source_id=$3 AND scan_status='clean' AND retention_state='active'
      AND deleted_at IS NULL FOR SHARE`,[document.private_evidence_object_id,document.created_by_account_id,String(document.id)]);
  if(originals.rowCount!==1)fail('A clean, active, private original bound to this receipt is required.');
  const latest=await client.query(`SELECT * FROM receipt_intelligence_drafts
    WHERE business_id=$1 AND purchase_document_id=$2
    ORDER BY updated_at DESC,id DESC LIMIT 1 ${write?'FOR UPDATE':'FOR SHARE'}`,[request.business_id,request.document_id]);
  const draft=latest.rows[0];
  if(!draft||Number(draft.id)!==request.draft_id||Number(draft.version)!==request.expected_version||draft.status!=='reviewed')
    fail('The saved receipt review changed. Refresh and confirm the current review.');
  const actions=draft.review_json?.actions;
  if(!Array.isArray(actions)||!actions.length||actions.length>80)fail('A complete reviewed receipt is required.');
  const inventoryIds=[...new Set(actions.filter(a=>a.action==='receive').map(a=>id(a.inventory_id,'reviewed Inventory item')))].sort((a,b)=>a-b);
  const stocks=await client.query(`SELECT * FROM inventory WHERE business_id=$1 AND id=ANY($2::bigint[])
    ORDER BY id ${write?'FOR UPDATE':'FOR SHARE'}`,[request.business_id,inventoryIds]);
  const linked=await client.query('SELECT link_kind,linked_id FROM merchant_purchase_document_links WHERE document_id=$1 FOR SHARE',[request.document_id]);
  const duplicates=await client.query(`SELECT other.id FROM merchant_purchase_documents other
    LEFT JOIN private_evidence_objects candidate ON candidate.id=other.private_evidence_object_id
    WHERE other.business_id=$1 AND other.id<>$2 AND
      (candidate.sha256=$3 OR ($4<>'' AND LOWER(other.document_number)=LOWER($4)
        AND LOWER(other.issuer_name)=LOWER($5) AND other.issue_date=$6::date
        AND other.gross_amount IS NOT DISTINCT FROM $7::numeric))
    ORDER BY other.id LIMIT 20`,[request.business_id,request.document_id,originals.rows[0].sha256,
    document.document_number||'',document.issuer_name||'',document.issue_date,document.gross_amount]);
  const locations=await client.query(`SELECT * FROM inventory_storage_locations
    WHERE business_id=$1 AND active=TRUE ORDER BY id FOR SHARE`,[request.business_id]);
  const preflight=buildReceiptReceivingPreflight({document,extraction:draft.extraction_json,
    review:draft.review_json,inventoryRows:stocks.rows,
    linkedPurchaseIds:linked.rows.filter(l=>l.link_kind==='inventory_purchase').map(l=>l.linked_id),
    duplicateDocumentIds:duplicates.rows.map(d=>d.id)});
  const issues=[...preflight.issues];
  const issue=code=>{if(!issues.includes(code))issues.push(code)};
  if(String(document.currency_code).trim()!=='PHP')issue('DOCUMENT_MUST_BE_PHP');
  if(linked.rowCount)issue('RECEIPT_ALREADY_LINKED_RECONCILE_EXISTING_PURCHASE_OR_PO');
  if(actions.some(a=>a.action!=='receive'))issue('ONLY_FULLY_RECEIVED_STOCK_LINES_SUPPORTED');
  if(!locations.rowCount)issue('EXISTING_STORAGE_LOCATION_REQUIRED');
  if(preflight.warnings.includes('PHYSICAL_QUANTITY_DIFFERS_FROM_PRINTED_SUGGESTION'))issue('PARTIAL_OR_CHANGED_QUANTITY_REQUIRES_RECONCILIATION');
  if(draft.extraction_json?.warnings?.some(warning=>/_INVALID$|CURRENCY_NOT_VISIBLE/.test(warning)))
    issue('SOURCE_VALUES_REQUIRE_EXPLICIT_REVIEW');
  for(const field of ['tax_amount','discount_amount','shipping_amount','other_charge_amount']){
    const value=draft.extraction_json?.[field];
    if(value!=null&&Number(value)!==0)issue('CHARGES_OR_DISCOUNTS_REQUIRE_ALLOCATION');
  }
  const inventory=new Map(stocks.rows.map(row=>[Number(row.id),row]));
  const quantities=new Map(),costs=new Map();
  try{
    for(const action of actions){
      if(action.action!=='receive')continue;
      const unit=measurementUnit(action.received_unit);
      if(!unit)fail('Reviewed quantity needs a verified supported unit.');
      const q=decimal(action.received_quantity,{scale:6,max:999999999999999n,label:'Reviewed quantity',positive:true})*BigInt(unit.factor);
      const confirmed=decimal(action.base_quantity,{scale:6,max:999999999999999n,label:'Reviewed base quantity',positive:true});
      if(q!==confirmed)fail('Reviewed unit conversion cannot be stored without rounding.');
      const cost=decimal(action.line_total,{scale:2,max:999999999999n,label:'Reviewed PHP line cost'});
      const sourceLine=draft.extraction_json.lines[action.line_index];
      if(sourceLine?.suggested_base_quantity==null||sourceLine.suggested_base_unit!==unit.base_unit||
        decimal(sourceLine.suggested_base_quantity,{scale:6,max:999999999999999n,label:'Source physical quantity',positive:true})!==q)
        issue('PARTIAL_OR_UNCONFIRMED_SOURCE_QUANTITY_REQUIRES_RECONCILIATION');
      if(decimal(sourceLine?.line_total,{scale:2,max:999999999999n,label:'Source PHP line cost'})!==cost)
        issue('CHANGED_LINE_COST_REQUIRES_ALLOCATION');
      quantities.set(Number(action.inventory_id),(quantities.get(Number(action.inventory_id))||0n)+q);
      costs.set(Number(action.inventory_id),(costs.get(Number(action.inventory_id))||0n)+cost);
    }
    for(const [inventoryId,quantity] of quantities){
      // Canonical Inventory quantity is NUMERIC(12,3), purchase quantity
      // NUMERIC(14,4), purchase base quantity NUMERIC(14,6). All must agree.
      if(quantity%1000n!==0n||quantity>99999999999999n)fail('Grouped quantity exceeds canonical purchase precision or range.');
      if(costs.get(inventoryId)>999999999999n)fail('Grouped cost exceeds canonical purchase precision.');
      const stock=inventory.get(inventoryId);
      const old=decimal(stock.quantity,{scale:3,max:999999999999n,label:'Current Inventory quantity'});
      if(old*1000n+quantity>999999999999000n)fail('Received quantity exceeds canonical Inventory range.');
      const nextCost=weightedAverageUnitCost({existing_quantity:stock.quantity,existing_unit_cost:stock.unit_cost,
        purchased_base_quantity:Number(quantity)/1e6,purchase_total_cost:Number(costs.get(inventoryId))/100});
      if(nextCost>99999999.9999)fail('Received cost exceeds canonical Inventory cost range.');
    }
  }catch(error){if(error?.code!=='RECEIPT_RECEIVING_REJECTED')throw error;issue('CANONICAL_QUANTITY_OR_COST_PRECISION_REQUIRES_REVIEW')}
  const locs=locations.rows.map(row=>({...locationSnapshot(row),location_sha256:digest(locationSnapshot(row))}));
  const items=preflight.grouped_inventory_candidates.map(group=>{
    const stock=inventory.get(group.inventory_id),quantity=quantities.get(group.inventory_id)||0n;
    const defaultName=String(stock?.storage_location_label||'').trim();
    const existingLocation=locs.find(l=>defaultName&&l.name.toLowerCase()===defaultName.toLowerCase());
    return{inventory_id:group.inventory_id,item:group.product_name,
      purchase_quantity:decimalText(quantity,6),purchase_unit:group.base_unit,
      total_cost:decimalText(costs.get(group.inventory_id)||0n,2),
      default_location_id:existingLocation?.id||null,expires_at:null,lot_code:''};
  });
  const docSnapshot=documentSnapshot(document,originals.rows[0]);
  const reviewSnapshot={draft_id:Number(draft.id),version:Number(draft.version),
    source_sha256:draft.source_sha256,extraction:draft.extraction_json,review:draft.review_json};
  return {document,draft,inventory,locations:locations.rows,documentSnapshot:docSnapshot,reviewSnapshot,
    public:{can_receive:issues.length===0,issues,document_id:request.document_id,draft_id:request.draft_id,
      expected_version:request.expected_version,review_sha256:digest(reviewSnapshot),document_sha256:digest(docSnapshot),
      receipt_total:preflight.receipt_total,items,locations:locs,
      stock_posted:false,payment_recorded:false,expense_recorded:false}};
}

const intentKey=(request,accountId,inventoryId)=>'receipt860-'+sha([
  request.business_id,accountId,request.document_id,request.client_request_key,inventoryId
].join(':'));
const intentPayload=(request,inventoryId)=>({receipt_receiving:request,inventory_id:inventoryId});

async function existingEnvelope(client,request,accountId,{byDocumentOnly=false}={}){
  const result=await client.query(`SELECT * FROM receipt_intelligence_receivings
    WHERE business_id=$1 AND (document_id=$2 ${byDocumentOnly?'':'OR (account_id=$3 AND client_request_key=$4)'})
    ORDER BY id FOR SHARE`,byDocumentOnly?[request.business_id,request.document_id]:
    [request.business_id,request.document_id,accountId,request.client_request_key]);
  if(result.rowCount>1)fail('This request key and receipt refer to different prior receiving records.');
  return result.rows[0]||null;
}
async function verifiedEnvelope(client,envelope,request,accountId,{summary=false}={}){
  const source=await client.query('SELECT id FROM merchant_purchase_documents WHERE id=$1 AND business_id=$2 FOR SHARE',
    [envelope.document_id,request.business_id]);
  if(source.rowCount!==1)fail('Received document is no longer available in this business.',404);
  if(!summary&&(Number(envelope.account_id)!==accountId||Number(envelope.document_id)!==request.document_id||
    envelope.client_request_key!==request.client_request_key||envelope.request_sha256!==inventoryPurchaseFingerprint(request)))
    fail('This receipt was already received or the original confirmation details changed.');
  const saved=envelope.response_json;
  if(!saved||saved.status!=='received'||saved.stock_posted!==true||!Array.isArray(saved.purchases)||!saved.purchases.length||
    Number(saved.document_id)!==Number(envelope.document_id)||saved.payment_recorded!==false||saved.expense_recorded!==false)
    fail('The saved receiving result requires reconciliation.');
  for(const purchase of saved.purchases){
    const canonical=await client.query(`SELECT p.id,p.inventory_id,p.base_quantity,p.base_unit,p.total_cost,p.transaction_id,
      lot.id AS lot_id,lot.inventory_id AS lot_inventory_id,lot.internal_lot_code,
      intent.payload_sha256,intent.purchase_id
      FROM inventory_purchases p
      JOIN inventory_purchase_intents intent ON intent.business_id=p.business_id AND intent.purchase_id=p.id
        AND intent.account_id=$3 AND intent.intent_key=$4
      JOIN supply_lots lot ON lot.id=$5 AND lot.business_id=p.business_id
      JOIN merchant_purchase_document_links link ON link.document_id=$6 AND link.link_kind='inventory_purchase' AND link.linked_id=p.id
      WHERE p.id=$1 AND p.business_id=$2 FOR SHARE OF p,intent,lot,link`,[
      purchase.purchase_id,request.business_id,envelope.account_id,
      intentKey(envelope.request_json,Number(envelope.account_id),purchase.inventory_id),purchase.lot_id,envelope.document_id]);
    const row=canonical.rows[0];
    if(!row||String(row.inventory_id)!==String(purchase.inventory_id)||String(row.lot_inventory_id)!==String(purchase.inventory_id)||
      row.transaction_id!=null||row.base_unit!==purchase.base_unit||
      Number(row.base_quantity)!==Number(purchase.base_quantity)||Number(row.total_cost)!==Number(purchase.total_cost)||
      row.internal_lot_code!==`INV-${request.business_id}-${purchase.purchase_id}`||
      row.payload_sha256!==inventoryPurchaseFingerprint(intentPayload(envelope.request_json,purchase.inventory_id)))
      fail('Canonical receiving evidence changed; reconcile this receipt before continuing.');
  }
  const result={...jsonCopy(saved),receiving_id:Number(envelope.id),already_received:true,can_retry:false};
  if(summary)delete result.client_request_key;
  return result;
}

// mode prepare/reconcile may lock current authority/evidence but never write.
export async function receiptReceivingTransaction(client,options,{mode='receive',writer=writeInventoryPurchase}={}){
  if(!['prepare','receive','reconcile'].includes(mode))fail('Unsupported receiving operation.',400);
  if(!client||typeof client.query!=='function'||typeof options?.verifyCurrentMerchantAuthority!=='function')
    fail('A live transactional Merchant verifier is required.',403);
  const accountId=id(options.accountId,'account'),businessId=id(options.businessId,'business');
  const request=normalizeInput(options.input,{confirmation:mode!=='prepare'});
  if(request.business_id!==businessId)fail('Receipt business does not match the initiating Inventory workspace.');
  const originalHash=inventoryPurchaseFingerprint(options.input);
  const assertOriginal=()=>{
    if(id(options.accountId,'account')!==accountId||id(options.businessId,'business')!==businessId||
      inventoryPurchaseFingerprint(options.input)!==originalHash)fail('Receiving instructions changed while awaiting authorization.');
  };
  const authorize=async stage=>{
    assertOriginal();
    if(await options.verifyCurrentMerchantAuthority(client,Object.freeze({businessId,accountId,stage}))!==true)
      fail('Current Merchant receiving authority is unavailable or revoked.',403,'RECEIPT_RECEIVING_FORBIDDEN');
    assertOriginal();
  };
  let begun=false,commitAttempted=false;
  try{
    try{await client.query('BEGIN');begun=true}
    catch(cause){throw Object.assign(new Error('Receiving connection state is unknown. Check the original receiving result.'),
      {status:503,code:'RECEIPT_RECEIVING_BEGIN_UNKNOWN',discardClient:true,cause})}
    const claims=[];
    if(mode==='receive'){
      // Native intents lock before the shared business lock, matching the
      // single-purchase route's lock order (including adversarial key reuse).
      for(const item of request.items)claims.push(await claimInventoryPurchaseIntent(client,{
        businessId,accountId,intentKey:intentKey(request,accountId,item.inventory_id),
        payload:intentPayload(request,item.inventory_id)}));
      await lockInventoryPurchaseBusiness(client,businessId);
    }
    await authorize('after-lock');
    const prior=await existingEnvelope(client,request,accountId,{byDocumentOnly:mode==='prepare'});
    let result;
    if(prior){
      const saved=await verifiedEnvelope(client,prior,request,accountId,{summary:mode==='prepare'});
      if(mode==='prepare')result={can_receive:false,issues:['RECEIPT_ALREADY_RECEIVED'],received:saved,
        document_id:request.document_id,stock_posted:true,payment_recorded:false,expense_recorded:false};
      else{
        if(mode==='receive'&&claims.some(claim=>claim.kind!=='replay'))fail('Receiving intent evidence is incomplete.');
        result=saved;
      }
    }else if(mode==='reconcile'){
      // Also authorize the document before saying that a private key is absent.
      const doc=await client.query('SELECT id FROM merchant_purchase_documents WHERE id=$1 AND business_id=$2 FOR SHARE',
        [request.document_id,businessId]);
      if(doc.rowCount!==1)fail('Purchase document not found in this Merchant business.',404);
      result={status:'not_found',can_retry:false,stock_posted:false,payment_recorded:false,expense_recorded:false};
    }else{
      const plan=await loadPlan(client,request,{write:mode==='receive'});
      await authorize('after-evidence-locks');
      if(mode==='prepare')result=plan.public;
      else{
        if(!plan.public.can_receive)fail('Receipt needs reconciliation: '+plan.public.issues.join(', '));
        if(plan.public.review_sha256!==request.review_sha256||plan.public.document_sha256!==request.document_sha256)
          fail('The reviewed receipt or its source metadata changed. Refresh before confirming.');
        if(claims.some(claim=>claim.kind!=='new'))fail('An incomplete prior batch requires reconciliation.');
        if(request.items.length!==plan.public.items.length||request.items.some((item,index)=>item.inventory_id!==plan.public.items[index].inventory_id))
          fail('Confirm the complete current set of grouped receipt products.');
        const locations=new Map(plan.locations.map(location=>[Number(location.id),location]));
        const writes=request.items.map((item,index)=>{
          const group=plan.public.items[index],stock=plan.inventory.get(item.inventory_id),location=locations.get(item.location_id);
          if(!location||digest(locationSnapshot(location))!==item.location_sha256)fail('The selected storage location changed or is unavailable.');
          requireValidInventoryStorage({inventoryType:stock.inventory_type,inventoryDomain:stock.inventory_domain,stockRole:stock.stock_role,
            storageCondition:location.storage_condition,storageAreaType:location.storage_area_type,
            storageLocationLabel:location.location_label||location.name,storageSegregated:location.storage_segregated});
          const instructions={inventory_id:item.inventory_id,purchase_quantity:group.purchase_quantity,
            purchase_unit:group.purchase_unit,total_cost:group.total_cost,account:'other',record_expense:false,
            expires_at:item.expires_at,lot_code:item.lot_code,note:'Reviewed receipt #'+request.document_id+'; stock only, no payment recorded'};
          const prepared=prepareInventoryPurchase(instructions);
          // Preserve the exact reviewed decimal strings in PostgreSQL. The
          // legacy numeric helper still supplies canonical costing/unit metadata.
          prepared.purchase.purchase_quantity=group.purchase_quantity;
          prepared.purchase.base_quantity=group.purchase_quantity;
          prepared.purchase.total_cost=group.total_cost;
          return{prepared,location,item};
        });
        const purchases=[];
        for(const {prepared,location,item} of writes){
          assertOriginal();
          const written=await writer(client,{businessId,accountId,prepared,destinationLocation:location});
          if(written.transaction!==null||written.purchase.transaction_id!=null||!written.lot)
            fail('Stock-only receipt receiving cannot create a payment or expense.');
          await finishInventoryPurchaseIntent(client,{businessId,accountId,
            intentKey:intentKey(request,accountId,item.inventory_id),purchaseId:written.purchase.id,response:written});
          await client.query("INSERT INTO merchant_purchase_document_links(document_id,link_kind,linked_id) VALUES($1,'inventory_purchase',$2)",
            [request.document_id,written.purchase.id]);
          purchases.push({inventory_id:item.inventory_id,purchase_id:Number(written.purchase.id),lot_id:Number(written.lot.id),
            location_id:item.location_id,purchase_quantity:String(written.purchase.purchase_quantity),purchase_unit:written.purchase.purchase_unit,
            base_quantity:String(written.purchase.base_quantity),base_unit:written.purchase.base_unit,total_cost:String(written.purchase.total_cost)});
        }
        result={status:'received',document_id:request.document_id,draft_id:request.draft_id,expected_version:request.expected_version,
          review_sha256:request.review_sha256,document_sha256:request.document_sha256,client_request_key:request.client_request_key,
          already_received:false,stock_posted:true,payment_recorded:false,expense_recorded:false,can_retry:false,
          purchases,received_at:new Date().toISOString()};
        const saved=await client.query(`INSERT INTO receipt_intelligence_receivings(
          business_id,account_id,document_id,draft_id,client_request_key,request_sha256,request_json,
          review_sha256,document_sha256,review_snapshot,document_snapshot,response_json)
          VALUES($1,$2,$3,$4,$5,$6,$7::jsonb,$8,$9,$10::jsonb,$11::jsonb,$12::jsonb) RETURNING id`,[
          businessId,accountId,request.document_id,request.draft_id,request.client_request_key,
          inventoryPurchaseFingerprint(request),JSON.stringify(request),request.review_sha256,request.document_sha256,
          JSON.stringify(plan.reviewSnapshot),JSON.stringify(plan.documentSnapshot),JSON.stringify(result)]);
        result.receiving_id=Number(saved.rows[0].id);
      }
    }
    await authorize('before-commit');
    assertOriginal();
    commitAttempted=true;
    await client.query('COMMIT');
    commitAttempted=false;begun=false;
    return result;
  }catch(error){
    let rollbackFailed=false;
    if(begun){try{await client.query('ROLLBACK')}catch{rollbackFailed=true}}
    if(commitAttempted||rollbackFailed){
      throw Object.assign(new Error('The receiving outcome is unknown. Check the original receipt receiving key before any further action.'),
        {status:503,code:commitAttempted?'RECEIPT_RECEIVING_COMMIT_UNKNOWN':'RECEIPT_RECEIVING_ROLLBACK_UNKNOWN',discardClient:true,cause:error});
    }
    throw error;
  }
}

export const receiptReceiving860Internals={normalizeInput,decimal,decimalText,locationSnapshot,documentSnapshot,intentKey,intentPayload};
