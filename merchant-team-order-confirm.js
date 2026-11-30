/**
 * #863 Explicit, individual staff approval of an unpaid canonical counter order.
 * The terminal cookie identifies a shift; the freshly entered PIN approves one
 * immutable quote. AI/transcription never calls this action or receives the PIN.
 */
import crypto from 'node:crypto';
import {verifyOperatorPin} from './merchant-team-operators.js';
import {resolveMerchantTeamTerminal,terminalRequestToken} from './merchant-team-terminal-core.js';
import {verifyVoiceOrderSignedQuote,assertVoiceQuoteMatchesSnapshots} from './merchant-voice-order-quote.js';
import {recordStaffOrderAttribution} from './merchant-team-order-attribution.js';

const fail=(status,code,message)=>Object.assign(new Error(message),{status,code});
const keyPattern=/^[A-Za-z0-9_-]{24,100}$/;
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const positiveId=value=>Number.isSafeInteger(Number(value))&&Number(value)>0;
const digest=value=>crypto.createHash('sha256').update(value).digest('hex');
const bytes=value=>Buffer.isBuffer(value)?value.length:Buffer.byteLength(String(value||''));
const messages=Object.freeze({
  STAFF_ORDER_CREATE_DISABLED:'Staff order confirmation is not enabled.',
  STAFF_ORDER_BAD_REQUEST:'Review the order and its original confirmation request.',
  STAFF_ORDER_CONFIRMATION_REQUIRED:'Review the complete order and explicitly confirm it.',
  STAFF_ORDER_KEY_REUSED:'That request belongs to a different order or staff shift.',
  STAFF_APPROVAL_REQUIRED:'Prepare approval for this exact order before confirming.',
  STAFF_APPROVAL_EXPIRED:'This approval expired. No order was created; check the current total again.',
  STAFF_APPROVAL_LIMIT:'Too many pending order approvals. Finish or wait for an existing approval.',
  STAFF_PIN_REJECTED:'Incorrect individual PIN. Try the same order again.',
  STAFF_PIN_LOCKED:'Too many PIN attempts. Wait before trying your individual PIN again.',
  STAFF_ORDER_CHANGED:'The products, price or availability changed. Check the current order again.',
  STAFF_ORDER_RESULT_UNAVAILABLE:'The order result could not be read. Retry the same confirmation to check it.',
  STAFF_ORDER_UNAVAILABLE:'Order confirmation could not be completed. Keep the same request when retrying.'
});
const safeCodes=new Set([...Object.keys(messages),'OPERATOR_OWNER_SESSION','OPERATOR_SESSION_REQUIRED',
  'OPERATOR_PERMISSION_DENIED','OPERATOR_CSRF_REQUIRED','TEAM_CREDENTIAL_INVALID',
  'VOICE_CONFIRM_QUOTE_INVALID','VOICE_CONTEXT_STALE','VOICE_QUOTE_STALE','HIGH_RISK_VELOCITY_LIMIT']);
const requestKey=value=>{
  if(typeof value!=='string'||!keyPattern.test(value))throw fail(400,'STAFF_ORDER_BAD_REQUEST',messages.STAFF_ORDER_BAD_REQUEST);
  return value;
};

export function staffOrderConfirmationReady({env=process.env,secret,pepper,quoteSecret}={}){
  return env.MERCHANT_TEAM_ENABLED==='1'&&env.MERCHANT_TEAM_TERMINAL_ENABLED==='1'&&
    env.MERCHANT_TEAM_ORDER_CREATE_ENABLED==='1'&&bytes(secret)>=24&&
    typeof pepper==='string'&&pepper.length>=24&&bytes(quoteSecret)>=16;
}

export async function ensureMerchantTeamOrderConfirmationSchema(db){
  await db.query(`CREATE TABLE IF NOT EXISTS merchant_team_order_confirmations (
    id UUID PRIMARY KEY,
    business_id BIGINT NOT NULL REFERENCES businesses(id) ON DELETE RESTRICT,
    owner_account_id BIGINT NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT,
    operator_id UUID NOT NULL REFERENCES merchant_team_operators(id) ON DELETE RESTRICT,
    terminal_session_id UUID NOT NULL,
    request_key_hash CHAR(64) NOT NULL CHECK(request_key_hash ~ '^[a-f0-9]{64}$'),
    quote_hash CHAR(64) NOT NULL CHECK(quote_hash ~ '^[a-f0-9]{64}$'),
    expires_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    consumed_at TIMESTAMPTZ,
    order_id BIGINT REFERENCES orders(id) ON DELETE RESTRICT,
    rejected_at TIMESTAMPTZ,
    rejection_code TEXT CHECK(rejection_code IN ('STAFF_APPROVAL_EXPIRED','STAFF_ORDER_CHANGED')),
    UNIQUE(business_id,request_key_hash),
    CHECK((order_id IS NULL AND consumed_at IS NULL) OR
      (order_id IS NOT NULL AND consumed_at IS NOT NULL)),
    CHECK((rejected_at IS NULL AND rejection_code IS NULL) OR
      (rejected_at IS NOT NULL AND rejection_code IS NOT NULL AND order_id IS NULL))
  );
  CREATE INDEX IF NOT EXISTS merchant_team_order_confirmations_operator_idx
    ON merchant_team_order_confirmations(operator_id,created_at DESC)`);
}

async function clock(client){
  const result=await client.query('SELECT clock_timestamp() AS current_time');
  const raw=result.rows?.[0]?.current_time;
  const time=raw instanceof Date?raw:(typeof raw==='string'?new Date(raw):null);
  if(!time||!Number.isFinite(time.getTime()))throw fail(503,'STAFF_ORDER_UNAVAILABLE',messages.STAFF_ORDER_UNAVAILABLE);
  return time;
}
function liveTime(context,time){
  if(new Date(context.state.expires_at).getTime()<=time.getTime()||
      context.operator.expires_at&&new Date(context.operator.expires_at).getTime()<=time.getTime())
    throw fail(401,'OPERATOR_SESSION_REQUIRED','Staff shift expired or was disabled. Sign in again.');
}

/**
 * Lock the operator before resolve() takes shared authorization locks. Taking
 * SHARE first and upgrading two concurrent requests to UPDATE can deadlock.
 * NO KEY UPDATE still serializes PIN/approval attempts while allowing audit
 * foreign-key KEY SHARE locks from a concurrent logout.
 */
async function withLockedStaff(db,{token,secret},action){
  const initial=await resolveMerchantTeamTerminal(db,{token,secret,permission:'orders.create'});
  const client=await db.connect();
  try{
    await client.query('BEGIN');
    await client.query("SET LOCAL lock_timeout='5s'");
    await client.query("SET LOCAL statement_timeout='15s'");
    const locked=await client.query(`SELECT id,business_id,owner_account_id,pin_salt,pin_hash,expires_at
      FROM merchant_team_operators WHERE id=$1 AND business_id=$2 AND owner_account_id=$3
      FOR NO KEY UPDATE`,[initial.operator_id,initial.business_id,initial.owner_account_id]);
    if(locked.rowCount!==1)throw fail(401,'OPERATOR_SESSION_REQUIRED','Staff shift is no longer available.');
    const time=await clock(client);
    const state=await resolveMerchantTeamTerminal(client,{token,secret,permission:'orders.create',now:time});
    if(state.session_id!==initial.session_id||state.operator_id!==initial.operator_id||
       state.business_id!==initial.business_id||state.owner_account_id!==initial.owner_account_id)
      throw fail(401,'OPERATOR_SESSION_REQUIRED','Staff shift changed. Sign in again.');
    const business=await client.query('SELECT id,currency_code FROM businesses WHERE id=$1 FOR SHARE',[state.business_id]);
    if(business.rowCount!==1)throw fail(403,'OPERATOR_PERMISSION_DENIED','The Merchant business is unavailable.');
    const context={state,operator:locked.rows[0],business:business.rows[0]};
    liveTime(context,await clock(client));
    const result=await action(client,context);
    // A completed COMMIT is required before exposing either a success or a
    // definitive no-order acknowledgement. A failed COMMIT is always uncertain.
    await client.query('COMMIT');
    return result;
  }catch(error){
    await client.query('ROLLBACK').catch(()=>{});
    throw error;
  }finally{client.release()}
}

function parseQuote(body,context,quoteSecret,time){
  return verifyVoiceOrderSignedQuote({signedQuote:body.signed_quote,
    businessId:context.state.business_id,accountId:context.state.owner_account_id,
    sessionId:context.state.voice_session_id,secret:quoteSecret,now:time,allowExpired:true});
}
const binding=(state,key,quoteHash)=>({business_id:state.business_id,operator_id:state.operator_id,
  terminal_session_id:state.session_id,request_key:key,quote_hash:quoteHash});
async function existingRequest(client,state,key){
  const result=await client.query(`SELECT * FROM merchant_team_order_confirmations
    WHERE business_id=$1 AND request_key_hash=$2 FOR UPDATE`,[state.business_id,digest(key)]);
  return result.rows?.[0]||null;
}
function sameRequest(row,state,quoteHash){
  if(Number(row.business_id)!==state.business_id||Number(row.owner_account_id)!==state.owner_account_id||
    row.operator_id!==state.operator_id||row.terminal_session_id!==state.session_id||row.quote_hash!==quoteHash)
    throw fail(409,'STAFF_ORDER_KEY_REUSED',messages.STAFF_ORDER_KEY_REUSED);
}
function approvalResult(row,state,key,hash){
  return {...binding(state,key,hash),challenge_id:row.id,expires_at:new Date(row.expires_at).toISOString(),
    already_confirmed:positiveId(row.order_id)};
}
function rejectionResult(row,state,key,hash){
  const code=row.rejection_code;
  return{denial:{status:409,code,error:messages[code],...binding(state,key,hash),order_created:false}};
}
async function rejectRequest(client,row,context,key,hash,code){
  const updated=await client.query(`UPDATE merchant_team_order_confirmations
    SET rejected_at=clock_timestamp(),rejection_code=$2
    WHERE id=$1 AND order_id IS NULL AND rejected_at IS NULL RETURNING id`,[row.id,code]);
  if(updated.rowCount!==1)throw fail(503,'STAFF_ORDER_UNAVAILABLE',messages.STAFF_ORDER_UNAVAILABLE);
  return rejectionResult({...row,rejection_code:code},context.state,key,hash);
}

async function prepareApproval(db,{token,secret,quoteSecret,body}){
  const key=requestKey(body.request_key);
  return withLockedStaff(db,{token,secret},async(client,context)=>{
    const parsed=parseQuote(body,context,quoteSecret,await clock(client)),state=context.state;
    const old=await existingRequest(client,state,key);
    const time=await clock(client);liveTime(context,time);
    if(old){
      sameRequest(old,state,parsed.quoteHash);
      if(old.rejected_at)return rejectionResult(old,state,key,parsed.quoteHash);
      if(!positiveId(old.order_id)&&(Date.parse(parsed.quote.expires_at)<=time.getTime()||
          new Date(old.expires_at).getTime()<=time.getTime()))
        return rejectRequest(client,old,context,key,parsed.quoteHash,'STAFF_APPROVAL_EXPIRED');
      liveTime(context,await clock(client));
      return approvalResult(old,state,key,parsed.quoteHash);
    }
    if(Date.parse(parsed.quote.expires_at)<=time.getTime())
      throw fail(409,'VOICE_QUOTE_STALE','Order quote expired. Check the current total again.');
    if(String(context.business.currency_code||'PHP')!=='PHP')
      throw fail(409,'STAFF_ORDER_CHANGED',messages.STAFF_ORDER_CHANGED);
    const count=await client.query(`SELECT COUNT(*)::int count FROM merchant_team_order_confirmations
      WHERE operator_id=$1 AND order_id IS NULL AND rejected_at IS NULL AND expires_at>clock_timestamp()`,[state.operator_id]);
    if(Number(count.rows?.[0]?.count)>=10)throw fail(429,'STAFF_APPROVAL_LIMIT',messages.STAFF_APPROVAL_LIMIT);
    const end=Math.min(time.getTime()+90000,Date.parse(parsed.quote.expires_at),new Date(state.expires_at).getTime(),
      context.operator.expires_at?new Date(context.operator.expires_at).getTime():Infinity);
    const row={id:crypto.randomUUID(),expires_at:new Date(end)};
    const latest=await clock(client);liveTime(context,latest);
    if(end<=latest.getTime())throw fail(409,'VOICE_QUOTE_STALE','Order quote expired. Check the current total again.');
    await client.query(`INSERT INTO merchant_team_order_confirmations
      (id,business_id,owner_account_id,operator_id,terminal_session_id,request_key_hash,quote_hash,expires_at)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8)`,[row.id,state.business_id,state.owner_account_id,
      state.operator_id,state.session_id,digest(key),parsed.quoteHash,row.expires_at]);
    const finished=await clock(client);liveTime(context,finished);
    if(end<=finished.getTime())return rejectRequest(client,row,context,key,parsed.quoteHash,'STAFF_APPROVAL_EXPIRED');
    return approvalResult(row,state,key,parsed.quoteHash);
  });
}

async function checkPin(client,context,pin,pepper){
  const time=await clock(client),windowStart=new Date(Math.floor(time.getTime()/900000)*900000);
  const previous=await client.query(`SELECT attempt_count FROM merchant_team_pin_attempts
    WHERE operator_id=$1 AND window_start=$2 FOR UPDATE`,[context.state.operator_id,windowStart]);
  if(Number(previous.rows?.[0]?.attempt_count||0)>=5)
    return{denial:{status:429,code:'STAFF_PIN_LOCKED',error:messages.STAFF_PIN_LOCKED,
      retry_after_seconds:Math.max(1,Math.ceil((windowStart.getTime()+900000-time.getTime())/1000))}};
  if(!await verifyOperatorPin(pin,context.operator,{pepper})){
    await client.query(`INSERT INTO merchant_team_pin_attempts(operator_id,window_start,attempt_count)
      VALUES($1,$2,1) ON CONFLICT(operator_id,window_start) DO UPDATE
      SET attempt_count=LEAST(5,merchant_team_pin_attempts.attempt_count+1)`,[context.state.operator_id,windowStart]);
    await client.query(`INSERT INTO merchant_team_events(business_id,operator_id,actor_account_id,event_code)
      VALUES($1,$2,$3,'terminal.order_pin_rejected')`,[context.state.business_id,context.state.operator_id,context.state.owner_account_id]);
    return{denial:{status:403,code:'STAFF_PIN_REJECTED',error:messages.STAFF_PIN_REJECTED}};
  }
  return{windowStart};
}

async function confirmOrder(db,{token,secret,pepper,quoteSecret,body,canonicalSnapshots,
  createCanonicalOrder,checkCreateVelocity}){
  const key=requestKey(body.request_key);
  if(body.operator_confirmed!==true)throw fail(400,'STAFF_ORDER_CONFIRMATION_REQUIRED',messages.STAFF_ORDER_CONFIRMATION_REQUIRED);
  if(typeof body.challenge_id!=='string'||!uuid.test(body.challenge_id))
    throw fail(400,'STAFF_APPROVAL_REQUIRED',messages.STAFF_APPROVAL_REQUIRED);
  return withLockedStaff(db,{token,secret},async(client,context)=>{
    const state=context.state,parsed=parseQuote(body,context,quoteSecret,await clock(client));
    const row=await existingRequest(client,state,key);
    const time=await clock(client);liveTime(context,time);
    if(!row)throw fail(409,'STAFF_APPROVAL_REQUIRED',messages.STAFF_APPROVAL_REQUIRED);
    sameRequest(row,state,parsed.quoteHash);
    if(row.id!==body.challenge_id)throw fail(409,'STAFF_APPROVAL_REQUIRED',messages.STAFF_APPROVAL_REQUIRED);
    // Auth and the entire immutable binding were rechecked above. A retry is a
    // result lookup, so it does not consume a fresh PIN, quote, quota or stock.
    if(positiveId(row.order_id)){
      liveTime(context,await clock(client));
      return{...binding(state,key,parsed.quoteHash),order_id:Number(row.order_id),replayed:true};
    }
    if(row.rejected_at)return rejectionResult(row,state,key,parsed.quoteHash);
    if(Date.parse(parsed.quote.expires_at)<=time.getTime()||new Date(row.expires_at).getTime()<=time.getTime())
      return rejectRequest(client,row,context,key,parsed.quoteHash,'STAFF_APPROVAL_EXPIRED');
    const pin=await checkPin(client,context,body.pin,pepper);
    // Return normally so the denied attempt is COMMITTED before HTTP rejection.
    if(pin.denial)return pin;
    await client.query('SAVEPOINT staff_order_creation');
    try{
      const current=await clock(client);liveTime(context,current);
      if(Date.parse(parsed.quote.expires_at)<=current.getTime()||new Date(row.expires_at).getTime()<=current.getTime())
        throw fail(409,'STAFF_APPROVAL_EXPIRED',messages.STAFF_APPROVAL_EXPIRED);
      if(String(context.business.currency_code||'PHP')!=='PHP')
        throw fail(409,'STAFF_ORDER_CHANGED',messages.STAFF_ORDER_CHANGED);
      const snapshots=await canonicalSnapshots(client,{businessId:state.business_id,items:parsed.orderItems});
      assertVoiceQuoteMatchesSnapshots(parsed.quote,snapshots);
      await checkCreateVelocity({accountId:state.owner_account_id,businessId:state.business_id});
      const created=await createCanonicalOrder({businessId:state.business_id,customerAccountId:null,
        customerName:parsed.quote.customer_name,customerContact:'',items:parsed.orderItems,
        fulfilmentMethod:'pickup',paymentMethod:'cash',counterPresence:false,merchantCounter:true,
        expectedCurrencyCode:'PHP',client});
      const orderId=Number(created?.id??created?.order_id);
      if(!positiveId(orderId))throw fail(503,'STAFF_ORDER_RESULT_UNAVAILABLE',messages.STAFF_ORDER_RESULT_UNAVAILABLE);
      await recordStaffOrderAttribution(client,{orderId,businessId:state.business_id,
        ownerAccountId:state.owner_account_id,operatorId:state.operator_id,terminalSessionId:state.session_id,
        requestKey:key,quoteHash:parsed.quoteHash,confirmationMethod:'staff_pin',source:parsed.quote.order_source||'voice'},
      {now:await clock(client)});
      const saved=await client.query(`UPDATE merchant_team_order_confirmations
        SET order_id=$2,consumed_at=clock_timestamp()
        WHERE id=$1 AND order_id IS NULL AND rejected_at IS NULL RETURNING order_id`,[row.id,orderId]);
      if(saved.rowCount!==1)throw fail(503,'STAFF_ORDER_UNAVAILABLE',messages.STAFF_ORDER_UNAVAILABLE);
      await client.query('DELETE FROM merchant_team_pin_attempts WHERE operator_id=$1 AND window_start=$2',[state.operator_id,pin.windowStart]);
      await client.query(`INSERT INTO merchant_team_events(business_id,operator_id,actor_account_id,event_code)
        VALUES($1,$2,$3,'terminal.order_created')`,[state.business_id,state.operator_id,state.owner_account_id]);
      const finalTime=await clock(client);liveTime(context,finalTime);
      if(Date.parse(parsed.quote.expires_at)<=finalTime.getTime()||new Date(row.expires_at).getTime()<=finalTime.getTime())
        throw fail(409,'STAFF_APPROVAL_EXPIRED',messages.STAFF_APPROVAL_EXPIRED);
      await client.query('RELEASE SAVEPOINT staff_order_creation');
      return{...binding(state,key,parsed.quoteHash),order_id:orderId,replayed:false};
    }catch(error){
      // Only known product/quote business-rule rejections close the request.
      // Database failures, authorization loss and uncertain COMMIT never assert
      // that no order was created. Rejected rows prevent a parallel request from
      // creating this same key after the client receives a definite rejection.
      const close=error?.code==='STAFF_APPROVAL_EXPIRED'||error?.code==='VOICE_QUOTE_STALE'||
        error?.code==='STAFF_ORDER_CHANGED'||(!error?.code&&[400,409,422].includes(error?.status));
      if(!close)throw error;
      await client.query('ROLLBACK TO SAVEPOINT staff_order_creation');
      const code=error.code==='STAFF_APPROVAL_EXPIRED'?'STAFF_APPROVAL_EXPIRED':'STAFF_ORDER_CHANGED';
      return rejectRequest(client,row,context,key,parsed.quoteHash,code);
    }
  });
}

export function installMerchantTeamOrderConfirmation(app,{
  db,bodyMiddleware,secret='',pepper='',quoteSecret='',canonicalSnapshots,createCanonicalOrder,orderDetail,
  checkCreateVelocity=async()=>{},env=process.env
}={}){
  if(!app?.post||!db?.connect||typeof canonicalSnapshots!=='function'||
      typeof createCanonicalOrder!=='function'||typeof orderDetail!=='function'||typeof checkCreateVelocity!=='function')
    throw new TypeError('Staff order confirmation requires the existing canonical Orders services.');
  const ready=()=>staffOrderConfirmationReady({env,secret,pepper,quoteSecret});
  const route=action=>async(req,res)=>{
    res.set('Cache-Control','private, no-store, max-age=0');res.set('X-Content-Type-Options','nosniff');
    try{
      if(!ready())throw fail(503,'STAFF_ORDER_CREATE_DISABLED',messages.STAFF_ORDER_CREATE_DISABLED);
      const token=terminalRequestToken(req,{secret,csrf:true});
      if(!req.body||typeof req.body!=='object'||Array.isArray(req.body))
        throw fail(400,'STAFF_ORDER_BAD_REQUEST',messages.STAFF_ORDER_BAD_REQUEST);
      let result=await action({token,body:req.body});
      if(result.denial){
        const {status,...payload}=result.denial;
        if(status===429)res.set('Retry-After',String(payload.retry_after_seconds||900));
        return res.status(status).json(payload);
      }
      if(result.order_id){
        const order=await orderDetail(result.order_id);
        if(!order||Number(order.id??order.order_id)!==result.order_id||Number(order.business_id)!==result.business_id||
          !Number.isFinite(Number(order.total))||Number(order.total)<0||!Number.isFinite(Number(order.subtotal))||
          !/^[A-Z]{3}$/.test(String(order.currency_code||'')))
          throw fail(503,'STAFF_ORDER_RESULT_UNAVAILABLE',messages.STAFF_ORDER_RESULT_UNAVAILABLE);
        // A delayed post-COMMIT read must not reveal a result to a revoked worker.
        const current=await resolveMerchantTeamTerminal(db,{token,secret,permission:'orders.create'});
        if(current.operator_id!==result.operator_id||current.session_id!==result.terminal_session_id||
          current.business_id!==result.business_id)throw fail(401,'OPERATOR_SESSION_REQUIRED','Staff shift changed. Sign in again.');
        result={...result,order_number:String(order.order_number||'').slice(0,80),
          order_status:String(order.order_status||'').slice(0,60),payment_status:String(order.payment_status||'').slice(0,40),
          subtotal:order.subtotal,total:order.total,currency_code:order.currency_code};
        return res.status(result.replayed?200:201).json(result);
      }
      return res.json(result);
    }catch(error){
      const status=[400,401,403,409,422,428,429,503].includes(error?.status)?error.status:503;
      const code=safeCodes.has(error?.code)?error.code:'STAFF_ORDER_UNAVAILABLE';
      if(status===429)res.set('Retry-After',String(Math.max(1,Number(error.retryAfterSeconds)||900)));
      return res.status(status).json({code,error:messages[code]||String(error.message||'Staff action unavailable.').slice(0,220)});
    }
  };
  const install=(path,handler)=>bodyMiddleware?app.post(path,bodyMiddleware,route(handler)):app.post(path,route(handler));
  install('/api/orders/operator/approval',args=>prepareApproval(db,{...args,secret,quoteSecret}));
  install('/api/orders/operator/confirm',args=>confirmOrder(db,{...args,secret,pepper,quoteSecret,
    canonicalSnapshots,createCanonicalOrder,checkCreateVelocity}));
  return{ready};
}
