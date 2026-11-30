/**
 * #910: one durable owner counter intent around the existing canonical Orders
 * transaction. This module creates no payment, second order ledger or staff
 * session. Request mappings have no TTL; removing one can reopen a duplicate.
 */
import crypto from 'node:crypto';
import {verifyV2SessionTokenSignature} from './auth-session-core.js';
import {sessionCredentialFromHeaders,sessionSecurityMiddleware} from './session-cookie-core.js';

export const COUNTER_INTENT_PROTOCOL='owner-counter-intent-v1';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const validId=value=>Number.isSafeInteger(Number(value))&&Number(value)>0;
const clean=(value,max)=>String(value??'').trim().slice(0,max);
const fail=(status,code,message)=>Object.assign(new Error(message),{status,code});
const digest=value=>crypto.createHash('sha256').update(value).digest('hex');
const uncertain=()=>fail(503,'COUNTER_INTENT_UNCERTAIN','The order result is not confirmed. Retry the original instruction.');
const denied=()=>fail(403,'COUNTER_INTENT_ACCESS_DENIED','This Merchant business is no longer available.');
const sessionRequired=()=>fail(401,'COUNTER_INTENT_SESSION_REQUIRED','Sign in again before checking this order instruction.');
const rejectedMessage='This order was not created. Review the order and submit a new instruction.';

export async function ensureMerchantCounterOrderIntentSchema(db){
  await db.query([
    'CREATE TABLE IF NOT EXISTS merchant_counter_order_requests (',
    'account_id BIGINT NOT NULL REFERENCES accounts(id),',
    'business_id BIGINT NOT NULL REFERENCES businesses(id),',
    "request_key_hash CHAR(64) NOT NULL CHECK (request_key_hash ~ '^[a-f0-9]{64}$'),",
    "request_hash CHAR(64) NOT NULL CHECK (request_hash ~ '^[a-f0-9]{64}$'),",
    'fingerprint_version SMALLINT NOT NULL DEFAULT 1 CHECK (fingerprint_version=1),',
    'order_id BIGINT UNIQUE REFERENCES orders(id) ON DELETE RESTRICT,',
    'created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),',
    'completed_at TIMESTAMPTZ,',
    'rejected_at TIMESTAMPTZ,',
    "rejection_code TEXT CHECK (rejection_code='COUNTER_ORDER_NOT_CREATED'),",
    'PRIMARY KEY(account_id,request_key_hash),',
    'CHECK ((order_id IS NULL AND completed_at IS NULL AND rejected_at IS NULL AND rejection_code IS NULL)',
    'OR (order_id IS NOT NULL AND completed_at IS NOT NULL AND rejected_at IS NULL AND rejection_code IS NULL)',
    'OR (order_id IS NULL AND completed_at IS NULL AND rejected_at IS NOT NULL AND rejection_code IS NOT NULL))',
    ')'
  ].join('\n'));
}

// Sort object keys only. Array order and every accepted item option remain part
// of the instruction. Do not hash mutable catalog/customer data read from SQL.
function canonicalJson(value){
  if(Array.isArray(value))return '['+value.map(canonicalJson).join(',')+']';
  if(value&&typeof value==='object')return '{'+Object.keys(value).sort().map(key=>JSON.stringify(key)+':'+canonicalJson(value[key])).join(',')+'}';
  return JSON.stringify(value);
}

// The same signed voice quote always has the same UUID, including across tabs/reloads.
export function liveOrderRequestKey(signature){
  const hex=digest('live-order:'+signature);
  return hex.slice(0,8)+'-'+hex.slice(8,12)+'-4'+hex.slice(13,16)+'-8'+hex.slice(17,20)+'-'+hex.slice(20,32);
}

function instructionFrom(body){
  if(!body||typeof body!=='object'||Array.isArray(body)||!validId(body.business_id))
    throw fail(400,'COUNTER_INTENT_BAD_REQUEST','A valid Merchant business is required.');
  const customerId=body.customer_account_id?Number(body.customer_account_id):null;
  if(customerId!==null&&!validId(customerId))throw fail(400,'COUNTER_INTENT_BAD_REQUEST','A valid customer account is required.');
  // These defaults and bounds are the existing /merchant/create contract.
  const instruction={
    business_id:Number(body.business_id),
    customer_account_id:customerId,
    customer_name:clean(body.customer_name,120)||'Walk-in customer',
    customer_contact:clean(body.customer_contact,160),
    items:body.items??null,
    fulfilment_method:body.fulfilment_method||'pickup',
    payment_method:body.payment_method||'cash',
    delivery_address:clean(body.delivery_address,400),
    note:clean(body.note,400),
    preparation_eta_minutes:Math.max(1,Math.min(240,Number(body.preparation_eta_minutes)||15)),
    counter_presence:body.counter_presence!==false
  };
  if(body.live_order_quote!==undefined){
    if(typeof body.live_order_quote!=='string'||body.live_order_quote.length>30000)
      throw fail(400,'COUNTER_INTENT_BAD_REQUEST','Review the live order again.');
    try{JSON.parse(body.live_order_quote)}catch{throw fail(400,'COUNTER_INTENT_BAD_REQUEST','Invalid live order quote.')}
    instruction.live_order_quote=body.live_order_quote;
  }
  const serialized=canonicalJson({fingerprint_version:1,instruction});
  return{instruction:JSON.parse(serialized).instruction,requestHash:digest(serialized)};
}

function requestKey(req){
  const key=req.headers?.['idempotency-key'];
  if(typeof key!=='string'||!uuid.test(key))throw fail(400,'COUNTER_INTENT_KEY_REQUIRED','Refresh the page and check Orders before submitting a new order instruction.');
  return key;
}

async function clock(db){
  const result=await db.query('SELECT clock_timestamp() AS now');
  const now=new Date(result.rows?.[0]?.now);
  if(!Number.isFinite(now.getTime()))throw uncertain();
  return now;
}

function liveSession(context,now){
  const parsed=verifyV2SessionTokenSignature(context.tokenSecret,context.token,{now:now.getTime()});
  if(!parsed||parsed.accountId!==context.accountId||parsed.sessionId!==context.sessionId||
     !Number.isFinite(new Date(context.expiresAt).getTime())||new Date(context.expiresAt)<=now)
    throw sessionRequired();
}

// Initial requireMerchant uses the native account policy. This SQL then locks
// its current facts on the SAME connection as the order, after key contention.
// Membership role is deliberately unrestricted, matching requireMerchant.
async function currentAuthority(db,context,{lock=false}={}){
  const q=await db.query([
    'SELECT s.session_id,s.expires_at,a.id AS account_id,b.id AS business_id',
    'FROM account_sessions s',
    "JOIN accounts a ON a.id=s.account_id AND a.auth_status NOT IN ('suspended','closed')",
    "JOIN profiles p ON p.account_id=a.id AND p.role='merchant' AND p.enabled=TRUE",
    'JOIN business_memberships bm ON bm.account_id=a.id AND bm.business_id=$3 AND bm.active=TRUE',
    'JOIN businesses b ON b.id=bm.business_id',
    'WHERE s.session_id=$1 AND s.account_id=$2 AND s.revoked_at IS NULL',
    lock?'FOR SHARE OF s,a,p,bm,b':''
  ].join('\n'),[context.sessionId,context.accountId,context.businessId]);
  if(q.rowCount!==1)throw denied();
  context.expiresAt=q.rows[0].expires_at;
  // clock_timestamp(), not transaction-start NOW(), also covers lock waits.
  liveSession(context,await clock(db));
  return context;
}

function sameNativeActor(snapshot,context){
  if(Number(snapshot?.me?.account?.id)!==context.accountId||Number(snapshot?.business?.id)!==context.businessId)
    throw denied();
}

function binding(context,row,replayed){
  return{
    protocol:COUNTER_INTENT_PROTOCOL,key:context.key,
    business_id:context.businessId,actor_account_id:context.accountId,
    status:row.order_id?'committed':'rejected',
    order_id:row.order_id?Number(row.order_id):null,
    request_hash:row.request_hash,replayed:Boolean(replayed),
    ...(row.rejected_at?{rejection_code:'COUNTER_ORDER_NOT_CREATED'}:{})
  };
}

async function resolveIntent(db,context,instruction,createCanonicalOrder){
  const client=await db.connect();
  try{
    await client.query('BEGIN');
    await client.query("SET LOCAL lock_timeout='5s'");
    await client.query("SET LOCAL statement_timeout='15s'");
    const claim=await client.query([
      'INSERT INTO merchant_counter_order_requests(account_id,business_id,request_key_hash,request_hash)',
      'VALUES($1,$2,$3,$4) ON CONFLICT(account_id,request_key_hash) DO NOTHING RETURNING account_id'
    ].join('\n'),[context.accountId,context.businessId,context.keyHash,context.requestHash]);
    const selected=await client.query(
      'SELECT * FROM merchant_counter_order_requests WHERE account_id=$1 AND request_key_hash=$2 FOR UPDATE',
      [context.accountId,context.keyHash]);
    if(selected.rowCount!==1)throw uncertain();
    let row=selected.rows[0];
    await currentAuthority(client,context,{lock:true});
    if(Number(row.business_id)!==context.businessId||row.request_hash!==context.requestHash||Number(row.fingerprint_version)!==1)
      throw fail(409,'COUNTER_INTENT_KEY_REUSED','This instruction key belongs to a different order. Check Orders before starting another instruction.');
    if(row.order_id||row.rejected_at){
      if(row.order_id&&!validId(row.order_id))throw uncertain();
      liveSession(context,await clock(client));
      await client.query('COMMIT');
      return binding(context,row,true);
    }
    // A pending row is never committed by this module. Do not recover a
    // malformed/imported pending record by creating another order.
    if(claim.rowCount!==1)throw uncertain();
    await client.query('SAVEPOINT owner_counter_creation');
    try{
      let name=instruction.customer_name,contact=instruction.customer_contact;
      if(instruction.customer_account_id){
        const customer=await client.query('SELECT display_name,email,phone FROM accounts WHERE id=$1 FOR KEY SHARE',[instruction.customer_account_id]);
        if(customer.rowCount!==1)throw Object.assign(new Error('Customer account not found'),{status:404});
        name=customer.rows[0].display_name||'Walk-in customer';
        contact=customer.rows[0].email||customer.rows[0].phone;
      }
      liveSession(context,await clock(client));
      const created=await createCanonicalOrder({
        businessId:context.businessId,customerAccountId:instruction.customer_account_id,
        customerName:name,customerContact:contact,items:instruction.items,
        fulfilmentMethod:instruction.fulfilment_method,paymentMethod:instruction.payment_method,
        deliveryAddress:instruction.delivery_address,note:instruction.note,
        preparationEtaMinutes:instruction.preparation_eta_minutes,counterPresence:instruction.counter_presence,
        merchantCounter:true,client
      },instruction.live_order_quote?{serialized:instruction.live_order_quote,accountId:context.accountId,token:context.token}:null);
      const orderId=Number(created?.id);
      if(!validId(orderId))throw uncertain();
      const order=await client.query('SELECT id FROM orders WHERE id=$1 AND business_id=$2',[orderId,context.businessId]);
      if(order.rowCount!==1)throw uncertain();
      const saved=await client.query([
        'UPDATE merchant_counter_order_requests SET order_id=$3,completed_at=clock_timestamp()',
        'WHERE account_id=$1 AND request_key_hash=$2 AND order_id IS NULL AND rejected_at IS NULL RETURNING *'
      ].join('\n'),[context.accountId,context.keyHash,orderId]);
      if(saved.rowCount!==1)throw uncertain();
      row=saved.rows[0];
      liveSession(context,await clock(client));
      await client.query('RELEASE SAVEPOINT owner_counter_creation');
    }catch(error){
      // Only known canonical validation/business-rule errors are definitive.
      // SQL errors, authorization/expiry and COMMIT failures remain uncertain.
      const staleLiveQuote=Boolean(instruction.live_order_quote)&&error?.code==='VOICE_QUOTE_STALE'&&Number(error.status)===409;
      if((error?.code&&!staleLiveQuote)||![400,404,409,422].includes(Number(error?.status)))throw error;
      await client.query('ROLLBACK TO SAVEPOINT owner_counter_creation');
      liveSession(context,await clock(client));
      const rejected=await client.query([
        "UPDATE merchant_counter_order_requests SET rejected_at=clock_timestamp(),rejection_code='COUNTER_ORDER_NOT_CREATED'",
        'WHERE account_id=$1 AND request_key_hash=$2 AND order_id IS NULL AND rejected_at IS NULL RETURNING *'
      ].join('\n'),[context.accountId,context.keyHash]);
      if(rejected.rowCount!==1)throw uncertain();
      row=rejected.rows[0];
      await client.query('RELEASE SAVEPOINT owner_counter_creation');
    }
    liveSession(context,await clock(client));
    await client.query('COMMIT');
    return binding(context,row,false);
  }catch(error){
    await client.query('ROLLBACK').catch(()=>{});
    throw error;
  }finally{client.release()}
}

export function rejectLegacyCounterOrderCreate(_req,res){
  res.setHeader('Cache-Control','private, no-store, max-age=0');
  return res.status(426).json({
    code:'COUNTER_INTENT_PROTOCOL_REQUIRED',
    error:'Refresh the page and check Orders before retrying. This counter order form uses an older protocol.'
  });
}

export function createMerchantCounterOrderIntentHandler({
  db,requireMerchant,createCanonicalOrder,orderDetail,checkCreateVelocity=async()=>{},tokenSecret=''
}={}){
  if(!db?.connect||!db?.query||typeof requireMerchant!=='function'||typeof createCanonicalOrder!=='function'||
     typeof orderDetail!=='function'||typeof checkCreateVelocity!=='function')
    throw new TypeError('Owner counter intents require the existing canonical Orders services.');
  return async function ownerCounterOrderIntent(req,res){
    res.setHeader('Cache-Control','private, no-store, max-age=0');
    try{
      // Reuse the native cookie/CSRF middleware, including its already-checked
      // marker when the unified gateway has applied it before this route.
      let allowed=false;
      sessionSecurityMiddleware(req,res,error=>{if(error)throw error;allowed=true});
      if(!allowed)return;
      const key=requestKey(req);
      const{instruction,requestHash}=instructionFrom(req.body);
      if(instruction.live_order_quote&&liveOrderRequestKey(JSON.parse(instruction.live_order_quote)?.signature)!==key)
        throw fail(409,'COUNTER_INTENT_KEY_REUSED','Retry using the reviewed order reference.');
      if(!tokenSecret)throw fail(503,'COUNTER_INTENT_UNAVAILABLE','Counter order confirmation is temporarily unavailable.');
      const token=sessionCredentialFromHeaders(req.headers).token;
      const parsed=verifyV2SessionTokenSignature(tokenSecret,token);
      if(!parsed)throw sessionRequired();
      const context={
        key,keyHash:digest(key),requestHash,accountId:parsed.accountId,
        sessionId:parsed.sessionId,token,tokenSecret,businessId:instruction.business_id
      };
      sameNativeActor(await requireMerchant(req,context.businessId),context);
      const known=await db.query([
        'SELECT order_id,rejected_at FROM merchant_counter_order_requests',
        'WHERE account_id=$1 AND request_key_hash=$2'
      ].join('\n'),[context.accountId,context.keyHash]);
      // Deliberate tradeoff: racing first attempts may both consume quota.
      // Existing final results do not. Never await the velocity helper's own
      // pool.connect() while holding the canonical transaction client.
      if(!known.rows[0]?.order_id&&!known.rows[0]?.rejected_at)
        await checkCreateVelocity({accountId:context.accountId,businessId:context.businessId});
      const result=await resolveIntent(db,context,instruction,createCanonicalOrder);
      let order=null;
      if(result.status==='committed'){
        // A lost/failed read after COMMIT must not erase the durable mapping.
        order=await orderDetail(result.order_id);
        if(!order||Number(order.id)!==result.order_id||Number(order.business_id)!==context.businessId)
          throw uncertain();
      }
      // No transaction is held across a second native snapshot or pool read.
      // Revalidate after a delayed result read, also for a completed replay.
      sameNativeActor(await requireMerchant(req,context.businessId),context);
      await currentAuthority(db,context);
      if(result.status==='rejected')return res.status(409).json({
        error:rejectedMessage,code:'COUNTER_INTENT_REJECTED',counter_intent:result
      });
      return res.status(result.replayed?200:201).json({...order,counter_intent:result});
    }catch(error){
      if(res.headersSent)return;
      if(error?.code==='HIGH_RISK_VELOCITY_LIMIT'){
        res.setHeader('Retry-After',String(Math.max(1,Number(error.retryAfterSeconds)||1)));
        return res.status(429).json({error:'Too many recent attempts. Retry the original instruction later.',code:error.code});
      }
      const knownCode=typeof error?.code==='string'&&error.code.startsWith('COUNTER_INTENT_');
      const authFailure=[401,403].includes(Number(error?.status));
      if(knownCode||authFailure)return res.status(error.status||503).json({
        error:knownCode?error.message:'Sign in again or restore access before checking this order instruction.',
        code:knownCode?error.code:'COUNTER_INTENT_ACCESS_DENIED'
      });
      return res.status(503).json({error:uncertain().message,code:'COUNTER_INTENT_UNCERTAIN'});
    }
  };
}
