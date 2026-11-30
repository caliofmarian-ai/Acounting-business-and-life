import {isVoiceTopup,checkVoiceRefund} from './merchant-voice-credit.js';
import crypto from 'node:crypto';
import {resolveAcceptedServiceJobPayable} from './local-services-pricing-core.js';

const clean=(v,max=1000)=>String(v??'').trim().slice(0,max);
const money=v=>Math.round((Number(v)+Number.EPSILON)*100)/100;
// A refund reservation is money movement authority, never display rounding.
// Reject coercions (booleans, arrays, exponents) and fractional cents BEFORE
// acquiring locks or writing anything. PostgreSQL NUMERIC(14,2) requests are
// stored as canonical decimal text to preserve each exact cent.
const refundCents=(value,{request=false}={})=>{
  if(typeof value!=='string'&&typeof value!=='number')
    throw Object.assign(new Error('Refund amount must contain exact decimal cents'),{status:409,code:'REFUND_AMOUNT_INVALID'});
  const raw=String(value);
  const pattern=request
    ? /^(?:0|[1-9]\d{0,11})(?:\.\d{1,2})?$/
    : /^(?:0|[1-9]\d{0,29})(?:\.\d{1,2})?$/;
  if(!pattern.test(raw))
    throw Object.assign(new Error('Refund amount must contain exact decimal cents'),{status:409,code:'REFUND_AMOUNT_INVALID'});
  const [whole,fraction='']=raw.split('.');
  return BigInt(whole)*100n+BigInt(fraction.padEnd(2,'0'));
};
const refundDecimal=cents=>(cents/100n).toString()+'.'+String(cents%100n).padStart(2,'0');
const hash=v=>crypto.createHash('sha256').update(String(v??''),'utf8').digest('hex');
const paymentIntentIdempotencyKey=raw=>{
  // This is a literal caller-owned identity, not display text. Trimming or
  // coercing a number can alias a different caller's already-committed intent.
  if(typeof raw!=='string'||!raw.length||raw.length>220||
     raw!==raw.trim()||/[\u0000-\u001F\u007F]/.test(raw)){
    throw Object.assign(new Error('Payment idempotency key must be a literal, unpadded 1-220-character string'),{
      status:400,code:'PAYMENT_IDEMPOTENCY_KEY_INVALID'
    });
  }
  return raw;
};

const paymentProviderCode=raw=>{
  // Provider identity is part of the original payment instruction. Trimming,
  // coercion or truncation could replay another provider's committed intent.
  if(raw==null||raw==='')return '';
  if(typeof raw!=='string'||raw.length>80||raw!==raw.trim()||
     /[\u0000-\u001F\u007F]/.test(raw)){
    throw Object.assign(new Error('Payment provider code must be a literal, unpadded string of 0-80 characters'),{
      status:400,code:'PAYMENT_PROVIDER_CODE_INVALID'
    });
  }
  return raw;
};
// Intent creation accepts canonical logical methods only. The broader
// normalizeMethod() is retained for legacy historical imports, but must not
// silently collapse two different customer-supplied payment instructions into
// one idempotent replay (e.g. unknown wallet names -> online_other).
const PAYMENT_INTENT_METHOD_CODES=new Set([
  'cash','external_transfer','ewallet','bank_transfer','card','online_other'
]);
function paymentIntentLogicalMethod(raw){
  if(typeof raw!=='string'||!PAYMENT_INTENT_METHOD_CODES.has(raw)){
    throw Object.assign(new Error('Use an explicit canonical payment method code'),{
      status:400,code:'PAYMENT_METHOD_INVALID'
    });
  }
  return raw;
}
// HTTP callers may supply this identity in either header or JSON body.
// Contradictory values cannot be silently resolved in favor of one channel:
// that could acknowledge a different committed same-scope payment.
export function paymentRequestIdempotencyKey(headers={},body={}){
  const header=headers?.['idempotency-key'];
  const payload=body?.idempotency_key;
  if(header!==undefined&&payload!==undefined&&header!==payload){
    throw Object.assign(new Error('Payment idempotency header and body conflict'),{
      status:400,code:'PAYMENT_IDEMPOTENCY_KEY_CONFLICT'
    });
  }
  return paymentIntentIdempotencyKey(header!==undefined?header:payload);
}

// A replay is authoritative only for its original payment channel and source
// currency. Reusing the same key for a different method/provider must not
// acknowledge an unrelated checkout, even when the Order/Job identity matches.
// Amount is intentionally NOT compared: a legitimate settled retry may see a
// smaller (or zero) outstanding balance than its original committed intent.
function assertPaymentIntentReplayDetails(existing,{logicalMethod,providerCode,currencyCode}){
  const method=paymentIntentLogicalMethod(logicalMethod),provider=paymentProviderCode(providerCode);
  const currency=String(currencyCode||'PHP').toUpperCase();
  if(existing.logical_method!==method||String(existing.provider_code??'')!==provider||
     String(existing.currency_code??'').toUpperCase()!==currency){
    throw Object.assign(new Error('Idempotency key belongs to different payment details'),{
      status:409,code:'PAYMENT_INTENT_DETAILS_CONFLICT'
    });
  }
}

// Serializes the global key across both Order and Service Job transactions.
// A SELECT of an absent row cannot lock another concurrent insert.
const lockPaymentIntentIdempotencyKey=(client,key)=>
  client.query('SELECT pg_advisory_xact_lock(hashtextextended($1::text, 0))',[key]);


export const PAYMENT_COMPONENTS=Object.freeze([
  'merchandise','delivery','platform_fee','country_operator_fee','territory_operator_fee',
  'processor_fee','tax','withholding','refund','merchant_net','supplier_net','service_provider_net','courier_net'
]);

export async function ensurePaymentSchema(pool){
  const statements=[
    "CREATE TABLE IF NOT EXISTS payment_provider_configs(id BIGSERIAL PRIMARY KEY,provider_code TEXT NOT NULL UNIQUE,display_name TEXT NOT NULL,adapter_version TEXT NOT NULL DEFAULT 'unconfigured',status TEXT NOT NULL DEFAULT 'disabled',country_code TEXT NOT NULL DEFAULT 'PH',supported_methods JSONB NOT NULL DEFAULT '[]'::jsonb,ledger_account TEXT NOT NULL DEFAULT 'other',config_metadata JSONB NOT NULL DEFAULT '{}'::jsonb,created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),CHECK(status IN ('disabled','sandbox','active','suspended')),CHECK(ledger_account IN ('cash','gcash','bank','other')))",
    "CREATE TABLE IF NOT EXISTS fee_policy_versions(id BIGSERIAL PRIMARY KEY,policy_code TEXT NOT NULL,version INTEGER NOT NULL,status TEXT NOT NULL DEFAULT 'draft',country_code TEXT NOT NULL DEFAULT 'PH',territory_id BIGINT REFERENCES territories(id),business_id BIGINT REFERENCES businesses(id),service_scope TEXT NOT NULL DEFAULT 'marketplace',currency_code TEXT NOT NULL DEFAULT 'PHP',description TEXT NOT NULL DEFAULT '',protected_platform_policy BOOLEAN NOT NULL DEFAULT TRUE,effective_from TIMESTAMPTZ,effective_until TIMESTAMPTZ,created_by_account_id BIGINT REFERENCES accounts(id),activated_by_account_id BIGINT REFERENCES accounts(id),created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),UNIQUE(policy_code,version),CHECK(status IN ('draft','approved','active','superseded','withdrawn')),CHECK(service_scope IN ('marketplace','delivery','supplier','local_services','all')))",
    "CREATE TABLE IF NOT EXISTS payment_intents(id BIGSERIAL PRIMARY KEY,public_id TEXT NOT NULL UNIQUE,idempotency_key TEXT NOT NULL UNIQUE,source_type TEXT NOT NULL,source_id BIGINT NOT NULL,payer_account_id BIGINT REFERENCES accounts(id),business_id BIGINT REFERENCES businesses(id),territory_id BIGINT REFERENCES territories(id),provider_code TEXT NOT NULL DEFAULT '',provider_intent_id TEXT NOT NULL DEFAULT '',logical_method TEXT NOT NULL,currency_code TEXT NOT NULL DEFAULT 'PHP',amount NUMERIC(14,2) NOT NULL CHECK(amount>=0),status TEXT NOT NULL DEFAULT 'requires_provider',provider_status TEXT NOT NULL DEFAULT '',fee_policy_version_id BIGINT REFERENCES fee_policy_versions(id),client_reference TEXT NOT NULL DEFAULT '',failure_code TEXT NOT NULL DEFAULT '',failure_message TEXT NOT NULL DEFAULT '',expires_at TIMESTAMPTZ,succeeded_at TIMESTAMPTZ,cancelled_at TIMESTAMPTZ,created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),CHECK(source_type IN ('order','purchase_order','service_job','external')),CHECK(logical_method IN ('cash','external_transfer','ewallet','bank_transfer','card','online_other')),CHECK(status IN ('requires_provider','requires_action','processing','succeeded','failed','cancelled','refunded','partially_refunded')))",
    "CREATE INDEX IF NOT EXISTS payment_intents_source_idx ON payment_intents(source_type,source_id,created_at DESC)",
    "CREATE INDEX IF NOT EXISTS payment_intents_provider_idx ON payment_intents(provider_code,provider_intent_id)",
    "CREATE TABLE IF NOT EXISTS payment_attempts(id BIGSERIAL PRIMARY KEY,payment_intent_id BIGINT NOT NULL REFERENCES payment_intents(id) ON DELETE CASCADE,attempt_no INTEGER NOT NULL,provider_code TEXT NOT NULL DEFAULT '',provider_attempt_id TEXT NOT NULL DEFAULT '',status TEXT NOT NULL DEFAULT 'created',amount NUMERIC(14,2) NOT NULL,currency_code TEXT NOT NULL DEFAULT 'PHP',failure_code TEXT NOT NULL DEFAULT '',failure_message TEXT NOT NULL DEFAULT '',started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),finished_at TIMESTAMPTZ,UNIQUE(payment_intent_id,attempt_no),CHECK(status IN ('created','requires_action','processing','succeeded','failed','cancelled')))",
    "CREATE TABLE IF NOT EXISTS provider_events(id BIGSERIAL PRIMARY KEY,provider_code TEXT NOT NULL,provider_event_id TEXT NOT NULL,event_type TEXT NOT NULL DEFAULT '',payment_intent_id BIGINT REFERENCES payment_intents(id),payload_sha256 TEXT NOT NULL,sanitized_payload JSONB NOT NULL DEFAULT '{}'::jsonb,signature_verified BOOLEAN NOT NULL DEFAULT FALSE,replay_key TEXT NOT NULL DEFAULT '',processing_status TEXT NOT NULL DEFAULT 'received',error_code TEXT NOT NULL DEFAULT '',received_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),processed_at TIMESTAMPTZ,UNIQUE(provider_code,provider_event_id),CHECK(processing_status IN ('received','processed','ignored','failed','manual_review')))",
    "CREATE TABLE IF NOT EXISTS fee_policy_rules(id BIGSERIAL PRIMARY KEY,fee_policy_version_id BIGINT NOT NULL REFERENCES fee_policy_versions(id) ON DELETE CASCADE,component_code TEXT NOT NULL,base_component TEXT NOT NULL,charged_to TEXT NOT NULL,beneficiary_type TEXT NOT NULL,beneficiary_ref TEXT NOT NULL DEFAULT '',calculation_type TEXT NOT NULL,rate NUMERIC(18,8),fixed_amount NUMERIC(14,2),min_amount NUMERIC(14,2),max_amount NUMERIC(14,2),sort_order INTEGER NOT NULL DEFAULT 100,created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),CHECK(component_code IN ('platform_fee','country_operator_fee','territory_operator_fee','processor_fee','tax','withholding')),CHECK(base_component IN ('merchandise','delivery','gross_payment')),CHECK(charged_to IN ('payer_addon','merchant_deduction','supplier_deduction','service_provider_deduction','courier_deduction','platform_cost')),CHECK(beneficiary_type IN ('platform','country_operator','territory_operator','processor','tax_authority','other')),CHECK(calculation_type IN ('percentage','fixed')))",
    "CREATE TABLE IF NOT EXISTS payment_allocations(id BIGSERIAL PRIMARY KEY,payment_intent_id BIGINT NOT NULL REFERENCES payment_intents(id) ON DELETE CASCADE,component_code TEXT NOT NULL,economic_party_type TEXT NOT NULL,economic_party_id TEXT NOT NULL DEFAULT '',gross_base NUMERIC(14,2) NOT NULL DEFAULT 0,amount NUMERIC(14,2) NOT NULL,currency_code TEXT NOT NULL DEFAULT 'PHP',fee_policy_version_id BIGINT REFERENCES fee_policy_versions(id),rule_snapshot JSONB NOT NULL DEFAULT '{}'::jsonb,settlement_status TEXT NOT NULL DEFAULT 'pending',created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),CHECK(component_code IN ('merchandise','delivery','platform_fee','country_operator_fee','territory_operator_fee','processor_fee','tax','withholding','refund','merchant_net','supplier_net','service_provider_net','courier_net')),CHECK(settlement_status IN ('pending','eligible','held','processing','paid','failed','reversed','manual_review')))",
    "CREATE INDEX IF NOT EXISTS payment_allocations_intent_idx ON payment_allocations(payment_intent_id,id)",
    "CREATE TABLE IF NOT EXISTS refunds(id BIGSERIAL PRIMARY KEY,payment_intent_id BIGINT NOT NULL REFERENCES payment_intents(id) ON DELETE RESTRICT,public_id TEXT NOT NULL UNIQUE,provider_refund_id TEXT NOT NULL DEFAULT '',amount NUMERIC(14,2) NOT NULL CHECK(amount>0),currency_code TEXT NOT NULL DEFAULT 'PHP',reason TEXT NOT NULL DEFAULT '',status TEXT NOT NULL DEFAULT 'requested',requested_by_account_id BIGINT REFERENCES accounts(id),provider_status TEXT NOT NULL DEFAULT '',created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),processed_at TIMESTAMPTZ,CHECK(status IN ('requested','processing','succeeded','failed','cancelled','manual_review')))",
    "ALTER TABLE refunds ADD COLUMN IF NOT EXISTS request_key TEXT",
    "CREATE UNIQUE INDEX IF NOT EXISTS refunds_request_key_unique ON refunds(request_key) WHERE request_key IS NOT NULL",
    "CREATE TABLE IF NOT EXISTS settlements(id BIGSERIAL PRIMARY KEY,public_id TEXT NOT NULL UNIQUE,beneficiary_type TEXT NOT NULL,beneficiary_ref TEXT NOT NULL,provider_code TEXT NOT NULL DEFAULT '',provider_settlement_id TEXT NOT NULL DEFAULT '',currency_code TEXT NOT NULL DEFAULT 'PHP',gross_amount NUMERIC(14,2) NOT NULL DEFAULT 0,deduction_amount NUMERIC(14,2) NOT NULL DEFAULT 0,net_amount NUMERIC(14,2) NOT NULL DEFAULT 0,status TEXT NOT NULL DEFAULT 'pending',evidence_reference TEXT NOT NULL DEFAULT '',period_start TIMESTAMPTZ,period_end TIMESTAMPTZ,created_by_account_id BIGINT REFERENCES accounts(id),paid_at TIMESTAMPTZ,created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),CHECK(status IN ('pending','eligible','held','processing','paid','failed','reversed','manual_review')))",
    "CREATE TABLE IF NOT EXISTS settlement_lines(id BIGSERIAL PRIMARY KEY,settlement_id BIGINT NOT NULL REFERENCES settlements(id) ON DELETE CASCADE,payment_allocation_id BIGINT NOT NULL REFERENCES payment_allocations(id) ON DELETE RESTRICT,amount NUMERIC(14,2) NOT NULL,created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),UNIQUE(settlement_id,payment_allocation_id))",
    "CREATE TABLE IF NOT EXISTS reconciliation_runs(id BIGSERIAL PRIMARY KEY,public_id TEXT NOT NULL UNIQUE,provider_code TEXT NOT NULL,period_start TIMESTAMPTZ NOT NULL,period_end TIMESTAMPTZ NOT NULL,status TEXT NOT NULL DEFAULT 'running',internal_payment_total NUMERIC(14,2) NOT NULL DEFAULT 0,provider_payment_total NUMERIC(14,2) NOT NULL DEFAULT 0,internal_settlement_total NUMERIC(14,2) NOT NULL DEFAULT 0,provider_settlement_total NUMERIC(14,2) NOT NULL DEFAULT 0,mismatch_count INTEGER NOT NULL DEFAULT 0,statement_sha256 TEXT NOT NULL DEFAULT '',started_by_account_id BIGINT REFERENCES accounts(id),created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),completed_at TIMESTAMPTZ,CHECK(status IN ('running','matched','mismatch','failed','manual_review')))",
    "CREATE TABLE IF NOT EXISTS reconciliation_items(id BIGSERIAL PRIMARY KEY,reconciliation_run_id BIGINT NOT NULL REFERENCES reconciliation_runs(id) ON DELETE CASCADE,item_type TEXT NOT NULL,internal_ref TEXT NOT NULL DEFAULT '',provider_ref TEXT NOT NULL DEFAULT '',internal_amount NUMERIC(14,2),provider_amount NUMERIC(14,2),variance NUMERIC(14,2),status TEXT NOT NULL,detail_json JSONB NOT NULL DEFAULT '{}'::jsonb,created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),CHECK(item_type IN ('payment','refund','settlement','balance')),CHECK(status IN ('matched','missing_internal','missing_provider','amount_mismatch','manual_review')))",
    "CREATE TABLE IF NOT EXISTS payment_audit_events(id BIGSERIAL PRIMARY KEY,actor_account_id BIGINT REFERENCES accounts(id),payment_intent_id BIGINT REFERENCES payment_intents(id),event_code TEXT NOT NULL,provider_code TEXT NOT NULL DEFAULT '',before_json JSONB,after_json JSONB,reason TEXT NOT NULL DEFAULT '',correlation_id TEXT NOT NULL DEFAULT '',created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())",
    "ALTER TABLE order_payments ADD COLUMN IF NOT EXISTS payment_intent_id BIGINT",
    "CREATE UNIQUE INDEX IF NOT EXISTS order_payments_payment_intent_unique ON order_payments(payment_intent_id) WHERE payment_intent_id IS NOT NULL"
  ];
  for(const sql of statements)await pool.query(sql);
  const fk=await pool.query("SELECT 1 FROM pg_constraint WHERE conname='order_payments_payment_intent_id_fkey'");
  if(!fk.rowCount)await pool.query("ALTER TABLE order_payments ADD CONSTRAINT order_payments_payment_intent_id_fkey FOREIGN KEY(payment_intent_id) REFERENCES payment_intents(id) ON DELETE RESTRICT");
}


export async function paymentExceptionSummary(pool){
  const [reconciliation,settlements,refunds,providers]=await Promise.all([
    pool.query(`
      WITH latest AS (
        SELECT DISTINCT ON(provider_code)
          id,provider_code,status,mismatch_count,created_at,completed_at
        FROM reconciliation_runs
        ORDER BY provider_code,created_at DESC,id DESC
      ),
      bad AS (
        SELECT id,status,mismatch_count FROM latest
        WHERE status IN ('mismatch','failed','manual_review')
      )
      SELECT
        COUNT(*)::int reconciliation_exceptions,
        COALESCE(SUM(mismatch_count),0)::int mismatch_items,
        COALESCE((
          SELECT SUM(ABS(COALESCE(i.variance,0)))
          FROM reconciliation_items i
          JOIN bad b ON b.id=i.reconciliation_run_id
          WHERE i.status<>'matched'
        ),0)::numeric mismatch_amount
      FROM bad
    `),
    pool.query(`
      SELECT COUNT(*) FILTER(WHERE status IN ('failed','manual_review'))::int failed_settlements
      FROM settlements
    `),
    pool.query(`
      SELECT COUNT(*) FILTER(WHERE status IN ('failed','manual_review'))::int refund_exceptions
      FROM refunds
    `),
    pool.query(`SELECT status FROM payment_provider_configs ORDER BY provider_code`)
  ]);
  const providerStates=providers.rows.map(row=>clean(row.status,30).toLowerCase()).filter(Boolean);
  const providerState=providerStates.includes('suspended')?'degraded'
    :providerStates.includes('active')?'active'
    :providerStates.includes('sandbox')?'sandbox'
    :providerStates.length?'disabled':null;
  const row=reconciliation.rows[0]||{};
  return{
    reconciliation_exceptions:Number(row.reconciliation_exceptions||0),
    mismatch_items:Number(row.mismatch_items||0),
    mismatch_amount:Number(row.mismatch_amount||0),
    failed_settlements:Number(settlements.rows[0]?.failed_settlements||0),
    refund_exceptions:Number(refunds.rows[0]?.refund_exceptions||0),
    provider_state:providerState,
    source:'payment_core',
    observed_at:new Date().toISOString()
  };
}

export function normalizeMethod(method){
  const m=clean(method,40).toLowerCase();
  if(m==='cash')return'cash';
  if(['gcash','maya','ewallet','wallet'].includes(m))return'ewallet';
  if(['bank','bank_transfer'].includes(m))return'bank_transfer';
  if(['card','credit_card','debit_card'].includes(m))return'card';
  if(['external_transfer','manual_external'].includes(m))return'external_transfer';
  return'online_other';
}

export function sanitizeProviderPayload(payload){
  const blocked=/secret|password|token|authorization|card|pan|cvv|cvc|expiry|account_number|routing|bank_account|customer_email|customer_phone/i;
  function walk(v,depth=0){
    if(depth>5)return'[truncated]';
    if(Array.isArray(v))return v.slice(0,50).map(x=>walk(x,depth+1));
    if(v&&typeof v==='object'){
      const out={};
      for(const [k,val] of Object.entries(v))out[clean(k,80)]=blocked.test(k)?'[redacted]':walk(val,depth+1);
      return out;
    }
    if(typeof v==='string')return clean(v,1000);
    if(typeof v==='number'||typeof v==='boolean'||v==null)return v;
    return clean(v,300);
  }
  return walk(payload);
}

export async function backfillLegacyOrderPayments(pool){
  const {rows}=await pool.query("SELECT p.id legacy_payment_id,p.order_id,p.amount,p.merchandise_amount,p.delivery_amount,p.account,p.method_code,p.provider_code,p.provider_reference,p.status,p.created_at,o.customer_account_id,o.business_id,o.currency_code,b.territory_id FROM order_payments p JOIN orders o ON o.id=p.order_id JOIN businesses b ON b.id=o.business_id WHERE p.status='confirmed' AND p.payment_intent_id IS NULL ORDER BY p.id LIMIT 5000");
  for(const p of rows){
    const client=await pool.connect();
    try{
      await client.query('BEGIN');
      const key='legacy-order-payment:'+p.legacy_payment_id;
      const q=await client.query("INSERT INTO payment_intents(public_id,idempotency_key,source_type,source_id,payer_account_id,business_id,territory_id,provider_code,provider_intent_id,logical_method,currency_code,amount,status,provider_status,succeeded_at,created_at,updated_at) VALUES($1,$2,'order',$3,$4,$5,$6,$7,$8,$9,$10,$11,'succeeded','legacy_confirmed',$12,$12,$12) ON CONFLICT(idempotency_key) DO UPDATE SET updated_at=payment_intents.updated_at RETURNING id",[
        'pi_legacy_'+p.legacy_payment_id,key,p.order_id,p.customer_account_id,p.business_id,p.territory_id,clean(p.provider_code,80),clean(p.provider_reference,160),normalizeMethod(p.method_code),p.currency_code||'PHP',money(p.amount),p.created_at
      ]);
      const intentId=Number(q.rows[0].id);
      if(Number(p.merchandise_amount)>0)await client.query("INSERT INTO payment_allocations(payment_intent_id,component_code,economic_party_type,economic_party_id,gross_base,amount,currency_code,settlement_status,rule_snapshot) SELECT $1,'merchandise','merchant_business',$2,$3,$3,$4,'eligible','{\"source\":\"legacy_order_payment\"}'::jsonb WHERE NOT EXISTS(SELECT 1 FROM payment_allocations WHERE payment_intent_id=$1 AND component_code='merchandise')",[intentId,String(p.business_id),money(p.merchandise_amount),p.currency_code||'PHP']);
      if(Number(p.delivery_amount)>0)await client.query("INSERT INTO payment_allocations(payment_intent_id,component_code,economic_party_type,economic_party_id,gross_base,amount,currency_code,settlement_status,rule_snapshot) SELECT $1,'delivery','delivery_service','',$2,$2,$3,'eligible','{\"source\":\"legacy_order_payment\"}'::jsonb WHERE NOT EXISTS(SELECT 1 FROM payment_allocations WHERE payment_intent_id=$1 AND component_code='delivery')",[intentId,money(p.delivery_amount),p.currency_code||'PHP']);
      await client.query("UPDATE order_payments SET payment_intent_id=$1 WHERE id=$2 AND payment_intent_id IS NULL",[intentId,p.legacy_payment_id]);
      await client.query('COMMIT');
    }catch(e){await client.query('ROLLBACK').catch(()=>{});throw e}finally{client.release()}
  }
  return rows.length;
}

async function insertBaseOrderAllocations(client,intent,order){
  const existing=await client.query("SELECT COALESCE(SUM(merchandise_amount),0) merchandise,COALESCE(SUM(delivery_amount),0) delivery FROM order_payments WHERE order_id=$1 AND status='confirmed'",[order.id]);
  let remaining=money(intent.amount);
  const merchRemaining=Math.max(0,money(Number(order.subtotal)-Number(existing.rows[0].merchandise)));
  const deliveryRemaining=Math.max(0,money(Number(order.delivery_fee)-Number(existing.rows[0].delivery)));
  const merchandise=money(Math.min(remaining,merchRemaining));remaining=money(remaining-merchandise);
  const delivery=money(Math.min(remaining,deliveryRemaining));remaining=money(remaining-delivery);
  if(Math.abs(remaining)>0.001)throw Object.assign(new Error('Order allocation does not equal payment amount'),{status:409});
  if(merchandise>0)await client.query("INSERT INTO payment_allocations(payment_intent_id,component_code,economic_party_type,economic_party_id,gross_base,amount,currency_code,settlement_status,rule_snapshot) VALUES($1,'merchandise','merchant_business',$2,$3,$3,$4,'pending','{\"policy\":\"none\",\"kind\":\"base\"}'::jsonb)",[intent.id,String(order.business_id),merchandise,order.currency_code||'PHP']);
  if(delivery>0)await client.query("INSERT INTO payment_allocations(payment_intent_id,component_code,economic_party_type,economic_party_id,gross_base,amount,currency_code,settlement_status,rule_snapshot) VALUES($1,'delivery','delivery_service','',$2,$2,$3,'pending','{\"policy\":\"none\",\"kind\":\"base\"}'::jsonb)",[intent.id,delivery,order.currency_code||'PHP']);
}

export async function createOrderPaymentIntent(pool,{orderId,payerAccountId,idempotencyKey,logicalMethod='online_other',providerCode='',clientReference=''}){
  const client=await pool.connect();
  try{
    await client.query('BEGIN');
    const provider=paymentProviderCode(providerCode);
    const requestedMethod=paymentIntentLogicalMethod(logicalMethod);
    const q=await client.query("SELECT o.*,b.territory_id FROM orders o JOIN businesses b ON b.id=o.business_id WHERE o.id=$1 FOR UPDATE OF o",[Number(orderId)]);
    if(!q.rowCount)throw Object.assign(new Error('Order not found'),{status:404});
    const o=q.rows[0];
    if(Number(o.customer_account_id)!==Number(payerAccountId))throw Object.assign(new Error('This order belongs to another Customer'),{status:403});
    if(o.payment_method!=='online')throw Object.assign(new Error('This order is not configured for online payment'),{status:409});
    const outstanding=money(o.outstanding_amount);
    const key=paymentIntentIdempotencyKey(idempotencyKey);
    await lockPaymentIntentIdempotencyKey(client,key);
    const existing=await client.query("SELECT * FROM payment_intents WHERE idempotency_key=$1",[key]);
    if(existing.rowCount){
      // An idempotency key is globally unique, but a replay may only read
      // the original Order, payer and business payment intent.
      const old=existing.rows[0];
      if(old.source_type!=='order'||
        Number(old.source_id)!==Number(o.id)||
        Number(old.payer_account_id)!==Number(payerAccountId)||
        Number(old.business_id)!==Number(o.business_id)){
        throw Object.assign(new Error('Idempotency key belongs to another payment scope'),{
          status:409,code:'PAYMENT_INTENT_SCOPE_CONFLICT'
        });
      }
      assertPaymentIntentReplayDetails(old,{logicalMethod,providerCode,currencyCode:o.currency_code});
      await client.query('COMMIT');
      return old;
    }
    // A retry of the original key must remain recoverable after settlement
    // reduced outstanding to zero; only a NEW key is rejected as already paid.
    if(outstanding<=0)throw Object.assign(new Error('Order is already paid'),{status:409});
    // A different key must not create a second live checkout for the same
    // Order. The FOR UPDATE lock above serializes distinct-key requests too.
    // Processing is never assumed safe to retry just because TTL elapsed.
    const pending=await client.query(`
      SELECT id FROM payment_intents
      WHERE source_type='order' AND source_id=$1
        AND (
          status='processing'
          OR (status IN ('requires_provider','requires_action')
              AND (expires_at IS NULL OR expires_at>NOW()))
        )
      LIMIT 1
    `,[o.id]);
    if(pending.rowCount)throw Object.assign(new Error('An Order payment is already pending'),{
      status:409,code:'ORDER_PAYMENT_ALREADY_PENDING'
    });
    const configured=provider?await client.query("SELECT 1 FROM payment_provider_configs WHERE provider_code=$1 AND status IN ('sandbox','active')",[provider]):{rowCount:0};
    const ins=await client.query("INSERT INTO payment_intents(public_id,idempotency_key,source_type,source_id,payer_account_id,business_id,territory_id,provider_code,logical_method,currency_code,amount,status,client_reference,expires_at) VALUES($1,$2,'order',$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,NOW()+INTERVAL '30 minutes') RETURNING *",[
      'pi_'+crypto.randomBytes(16).toString('hex'),key,o.id,payerAccountId,o.business_id,o.territory_id,provider,requestedMethod,o.currency_code||'PHP',outstanding,configured.rowCount?'requires_action':'requires_provider',clean(clientReference,200)
    ]);
    await insertBaseOrderAllocations(client,ins.rows[0],o);
    await client.query('COMMIT');
    return ins.rows[0];
  }catch(e){await client.query('ROLLBACK').catch(()=>{});throw e}finally{client.release()}
}


async function serviceJobPaymentSummaryDb(db,jobId,{jobRow=null,lockJob=false}={}){
  const id=Number(jobId);
  if(!Number.isInteger(id)||id<=0)throw Object.assign(new Error('Service Job id is invalid'),{status:400});
  let job=jobRow;
  if(!job){
    const q=await db.query(
      "SELECT * FROM service_jobs WHERE id=$1"+(lockJob?" FOR UPDATE":""),
      [id]
    );
    if(!q.rowCount)throw Object.assign(new Error('Service Job not found'),{status:404});
    job=q.rows[0];
  }

  const [activity,refunds,settlement,latest,acceptedQuote]=await Promise.all([
    db.query(`
      SELECT
        COALESCE(SUM(amount) FILTER(
          WHERE status IN ('succeeded','partially_refunded','refunded')
        ),0) gross_confirmed,
        COALESCE(SUM(amount) FILTER(
          WHERE status='processing'
            OR (status IN ('requires_provider','requires_action')
                AND (expires_at IS NULL OR expires_at>NOW()))
        ),0) pending_amount,
        COUNT(*) FILTER(WHERE status IN ('succeeded','partially_refunded','refunded'))::int confirmed_count,
        COUNT(*) FILTER(
          WHERE status='processing'
            OR (status IN ('requires_provider','requires_action')
                AND (expires_at IS NULL OR expires_at>NOW()))
        )::int pending_count
      FROM payment_intents
      WHERE source_type='service_job' AND source_id=$1
    `,[id]),
    db.query(`
      SELECT COALESCE(SUM(r.amount) FILTER(WHERE r.status='succeeded'),0) refunded_amount,
        COUNT(*) FILTER(WHERE r.status='succeeded')::int refund_count
      FROM refunds r
      JOIN payment_intents pi ON pi.id=r.payment_intent_id
      WHERE pi.source_type='service_job' AND pi.source_id=$1
    `,[id]),
    db.query(`
      SELECT COUNT(*)::int allocation_count,
        COALESCE(SUM(pa.amount) FILTER(WHERE pa.settlement_status='pending'),0) pending,
        COALESCE(SUM(pa.amount) FILTER(WHERE pa.settlement_status='eligible'),0) eligible,
        COALESCE(SUM(pa.amount) FILTER(WHERE pa.settlement_status='processing'),0) processing,
        COALESCE(SUM(pa.amount) FILTER(WHERE pa.settlement_status='paid'),0) paid,
        COALESCE(SUM(pa.amount) FILTER(WHERE pa.settlement_status='held'),0) held,
        COALESCE(SUM(pa.amount) FILTER(WHERE pa.settlement_status='reversed'),0) reversed
      FROM payment_allocations pa
      JOIN payment_intents pi ON pi.id=pa.payment_intent_id
      WHERE pi.source_type='service_job' AND pi.source_id=$1
        AND pa.component_code='service_provider_net'
    `,[id]),
    db.query(`
      SELECT id,public_id,provider_code,logical_method,amount,status,provider_status,
        provider_payment_id,created_at,updated_at,succeeded_at
      FROM payment_intents
      WHERE source_type='service_job' AND source_id=$1
      ORDER BY created_at DESC,id DESC LIMIT 1
    `,[id]),
    job.accepted_quote_id==null
      ?Promise.resolve({rows:[]})
      :db.query(`
        SELECT id,job_id,status,total_amount,currency_code,legacy_record
        FROM service_job_quotes WHERE id=$1
      `,[job.accepted_quote_id])
  ]);

  const pricing=resolveAcceptedServiceJobPayable(job,acceptedQuote.rows[0]||null);
  const payable=pricing.payable_value;
  const gross=money(activity.rows[0]?.gross_confirmed||0);
  const refunded=money(refunds.rows[0]?.refunded_amount||0);
  const effectivePaid=money(Math.max(0,gross-refunded));
  const outstanding=money(Math.max(0,payable-effectivePaid));
  const pending=money(activity.rows[0]?.pending_amount||0);
  const settlementRow=settlement.rows[0]||{};
  const allocationCount=Number(settlementRow.allocation_count||0);
  const payableState=
    job.status!=='completed'?'NOT_COMPLETED':
    !job.customer_confirmed_at?'AWAITING_CUSTOMER_CONFIRMATION':
    payable<=0?'NO_PAYABLE_AMOUNT':
    outstanding<=0?'PAID':'PAYABLE';

  return{
    service_job_id:id,
    customer_account_id:Number(job.customer_account_id),
    provider_account_id:Number(job.provider_account_id),
    currency_code:job.currency_code||'PHP',
    commercial:{
      status:job.status,
      customer_confirmed_at:job.customer_confirmed_at,
      quote_amount:job.quote_amount==null?null:money(job.quote_amount),
      final_price:job.final_price==null?null:money(job.final_price),
      accepted_quote_id:pricing.accepted_quote_id,
      agreed_total:pricing.agreed_total,
      legacy_final_adjustment:pricing.legacy_final_adjustment,
      payable_value:payable,
      payable_authority:pricing.payable_authority,
      payable_state:payableState
    },
    payment:{
      gross_confirmed:gross,
      refunded,
      effective_paid:effectivePaid,
      outstanding,
      pending_amount:pending,
      confirmed_count:Number(activity.rows[0]?.confirmed_count||0),
      pending_count:Number(activity.rows[0]?.pending_count||0),
      latest_intent:latest.rows[0]||null,
      authority:'payment_intents + succeeded refunds'
    },
    settlement:{
      status:allocationCount>0?'TRACKED':'NOT_CONFIGURED',
      allocation_count:allocationCount,
      pending:money(settlementRow.pending||0),
      eligible:money(settlementRow.eligible||0),
      held:money(settlementRow.held||0),
      processing:money(settlementRow.processing||0),
      paid:money(settlementRow.paid||0),
      reversed:money(settlementRow.reversed||0),
      authority:allocationCount>0?'payment_allocations.service_provider_net':'not_configured'
    },
    evidence_boundary:'Completed job value is commercial value. Only provider-backed payment evidence is treated as paid.'
  };
}

export async function serviceJobPaymentSummary(pool,serviceJobId){
  return serviceJobPaymentSummaryDb(pool,serviceJobId);
}

export async function createServiceJobPaymentIntent(pool,{
  serviceJobId,payerAccountId,idempotencyKey,logicalMethod='online_other',providerCode='',clientReference=''
}){
  const client=await pool.connect();
  try{
    await client.query('BEGIN');
    const provider=paymentProviderCode(providerCode);
    const requestedMethod=paymentIntentLogicalMethod(logicalMethod);
    const id=Number(serviceJobId);
    const q=await client.query("SELECT * FROM service_jobs WHERE id=$1 FOR UPDATE",[id]);
    if(!q.rowCount)throw Object.assign(new Error('Service Job not found'),{status:404});
    const job=q.rows[0];
    if(Number(job.customer_account_id)!==Number(payerAccountId))throw Object.assign(new Error('This Service Job belongs to another Customer'),{status:403});
    if(job.status!=='completed')throw Object.assign(new Error('Service Job is not completed yet'),{status:409});
    if(!job.customer_confirmed_at)throw Object.assign(new Error('Confirm Service Job completion before payment'),{status:409});
    const summary=await serviceJobPaymentSummaryDb(client,id,{jobRow:job});
    const payable=summary.commercial.payable_value;
    if(payable<=0)throw Object.assign(new Error('Service Job has no payable amount'),{status:409});

    const key=paymentIntentIdempotencyKey(idempotencyKey);
    await lockPaymentIntentIdempotencyKey(client,key);
    const existing=await client.query("SELECT * FROM payment_intents WHERE idempotency_key=$1",[key]);
    if(existing.rowCount){
      const old=existing.rows[0];
      if(old.source_type!=='service_job'||Number(old.source_id)!==id||Number(old.payer_account_id)!==Number(payerAccountId)){
        throw Object.assign(new Error('Idempotency key belongs to another payment scope'),{status:409});
      }
      assertPaymentIntentReplayDetails(old,{logicalMethod,providerCode,currencyCode:job.currency_code});
      await client.query('COMMIT');
      return old;
    }

    await client.query(`
      UPDATE payment_intents SET status='cancelled',cancelled_at=NOW(),updated_at=NOW()
      WHERE source_type='service_job' AND source_id=$1
        AND status IN ('requires_provider','requires_action')
        AND expires_at IS NOT NULL AND expires_at<=NOW()
    `,[id]);

    if(summary.payment.outstanding<=0)throw Object.assign(new Error('Service Job is already paid'),{status:409});
    // A processing provider may settle even after expires_at: never treat TTL as cancellation.
    if(summary.payment.pending_count>0||summary.payment.pending_amount>0)throw Object.assign(new Error('A Service Job payment is already pending'),{status:409});

    const ins=await client.query(`
      INSERT INTO payment_intents(
        public_id,idempotency_key,source_type,source_id,payer_account_id,business_id,territory_id,
        provider_code,logical_method,currency_code,amount,status,provider_status,client_reference,expires_at
      ) VALUES($1,$2,'service_job',$3,$4,NULL,NULL,$5,$6,$7,$8,'requires_provider','checkout_supported',$9,NOW()+INTERVAL '30 minutes')
      RETURNING *
    `,[
      'pi_'+crypto.randomBytes(16).toString('hex'),key,id,Number(payerAccountId),provider,
      requestedMethod,job.currency_code||'PHP',summary.payment.outstanding,clean(clientReference,200)
    ]);
    await client.query(`
      INSERT INTO payment_audit_events(actor_account_id,payment_intent_id,event_code,provider_code,after_json,correlation_id)
      VALUES($1,$2,'service_job_payment_intent_created',$3,$4::jsonb,$5)
    `,[
      Number(payerAccountId),ins.rows[0].id,provider,
      JSON.stringify({
        service_job_id:id,accepted_quote_id:summary.commercial.accepted_quote_id,
        payable_value:summary.commercial.payable_value,payable_authority:summary.commercial.payable_authority,
        outstanding:summary.payment.outstanding,checkout_supported:true
      }),
      'service-job-intent:'+ins.rows[0].public_id
    ]);
    await client.query('COMMIT');
    return ins.rows[0];
  }catch(e){await client.query('ROLLBACK').catch(()=>{});throw e}
  finally{client.release()}
}

export async function mirrorConfirmedOrderPayment(pool,orderPaymentId){
  const q=await pool.query("SELECT p.id legacy_payment_id,p.payment_intent_id,p.order_id,p.amount,p.merchandise_amount,p.delivery_amount,p.account,p.method_code,p.provider_code,p.provider_reference,p.status,p.created_at,o.customer_account_id,o.business_id,o.currency_code,b.territory_id FROM order_payments p JOIN orders o ON o.id=p.order_id JOIN businesses b ON b.id=o.business_id WHERE p.id=$1 AND p.status='confirmed'",[Number(orderPaymentId)]);
  if(!q.rowCount)return null;
  const p=q.rows[0];
  if(p.payment_intent_id)return paymentIntentDetail(pool,p.payment_intent_id);
  const client=await pool.connect();
  let intentId=null;
  try{
    await client.query('BEGIN');
    const locked=await client.query("SELECT payment_intent_id FROM order_payments WHERE id=$1 FOR UPDATE",[p.legacy_payment_id]);
    if(locked.rows[0]?.payment_intent_id){
      intentId=Number(locked.rows[0].payment_intent_id);
      await client.query('COMMIT');
      return paymentIntentDetail(pool,intentId);
    }
    const key='legacy-order-payment:'+p.legacy_payment_id;
    const ins=await client.query("INSERT INTO payment_intents(public_id,idempotency_key,source_type,source_id,payer_account_id,business_id,territory_id,provider_code,provider_intent_id,logical_method,currency_code,amount,status,provider_status,succeeded_at,created_at,updated_at) VALUES($1,$2,'order',$3,$4,$5,$6,$7,$8,$9,$10,$11,'succeeded','legacy_confirmed',$12,$12,$12) ON CONFLICT(idempotency_key) DO UPDATE SET updated_at=payment_intents.updated_at RETURNING id",[
      'pi_legacy_'+p.legacy_payment_id,key,p.order_id,p.customer_account_id,p.business_id,p.territory_id,clean(p.provider_code,80),clean(p.provider_reference,160),normalizeMethod(p.method_code),p.currency_code||'PHP',money(p.amount),p.created_at
    ]);
    intentId=Number(ins.rows[0].id);
    if(Number(p.merchandise_amount)>0)await client.query("INSERT INTO payment_allocations(payment_intent_id,component_code,economic_party_type,economic_party_id,gross_base,amount,currency_code,settlement_status,rule_snapshot) SELECT $1,'merchandise','merchant_business',$2,$3,$3,$4,'eligible','{\"source\":\"legacy_order_payment\"}'::jsonb WHERE NOT EXISTS(SELECT 1 FROM payment_allocations WHERE payment_intent_id=$1 AND component_code='merchandise')",[intentId,String(p.business_id),money(p.merchandise_amount),p.currency_code||'PHP']);
    if(Number(p.delivery_amount)>0)await client.query("INSERT INTO payment_allocations(payment_intent_id,component_code,economic_party_type,economic_party_id,gross_base,amount,currency_code,settlement_status,rule_snapshot) SELECT $1,'delivery','delivery_service','',$2,$2,$3,'eligible','{\"source\":\"legacy_order_payment\"}'::jsonb WHERE NOT EXISTS(SELECT 1 FROM payment_allocations WHERE payment_intent_id=$1 AND component_code='delivery')",[intentId,money(p.delivery_amount),p.currency_code||'PHP']);
    await client.query("UPDATE order_payments SET payment_intent_id=$1 WHERE id=$2",[intentId,p.legacy_payment_id]);
    await client.query('COMMIT');
  }catch(e){await client.query('ROLLBACK').catch(()=>{});throw e}finally{client.release()}
  return paymentIntentDetail(pool,intentId);
}

export async function paymentIntentDetail(pool,idOrPublic){
  const q=await pool.query("SELECT i.*,b.name business_name,t.name territory_name,COALESCE((SELECT jsonb_agg(a ORDER BY a.id) FROM payment_allocations a WHERE a.payment_intent_id=i.id),'[]'::jsonb) allocations,COALESCE((SELECT jsonb_agg(x ORDER BY x.id) FROM payment_attempts x WHERE x.payment_intent_id=i.id),'[]'::jsonb) attempts,COALESCE((SELECT jsonb_agg(r ORDER BY r.id) FROM refunds r WHERE r.payment_intent_id=i.id),'[]'::jsonb) refunds FROM payment_intents i LEFT JOIN businesses b ON b.id=i.business_id LEFT JOIN territories t ON t.id=i.territory_id WHERE i.id::text=$1 OR i.public_id=$1",[String(idOrPublic)]);
  return q.rows[0]||null;
}

export async function registerProviderEvent(pool,{providerCode,providerEventId,eventType='',payload={},signatureVerified=false,replayKey='',intentId=null}){
  const raw=JSON.stringify(payload??{});
  const q=await pool.query("INSERT INTO provider_events(provider_code,provider_event_id,event_type,payment_intent_id,payload_sha256,sanitized_payload,signature_verified,replay_key,processing_status) VALUES($1,$2,$3,$4,$5,$6::jsonb,$7,$8,'received') ON CONFLICT(provider_code,provider_event_id) DO UPDATE SET provider_event_id=EXCLUDED.provider_event_id RETURNING *",[
    clean(providerCode,80),clean(providerEventId,200),clean(eventType,100),intentId||null,hash(raw),JSON.stringify(sanitizeProviderPayload(payload)),Boolean(signatureVerified),clean(replayKey,200)
  ]);
  return q.rows[0];
}

export async function createFeePolicy(pool,{policyCode,version,serviceScope='marketplace',territoryId=null,businessId=null,description='',createdBy=null}){
  const q=await pool.query("INSERT INTO fee_policy_versions(policy_code,version,status,country_code,territory_id,business_id,service_scope,currency_code,description,created_by_account_id) VALUES($1,$2,'draft','PH',$3,$4,$5,'PHP',$6,$7) RETURNING *",[
    clean(policyCode,100),Number(version),territoryId||null,businessId||null,clean(serviceScope,40),clean(description,1000),createdBy||null
  ]);
  return q.rows[0];
}

export async function addFeeRule(pool,policyId,rule){
  if(!['percentage','fixed'].includes(rule.calculation_type))throw Object.assign(new Error('Choose percentage or fixed fee calculation'),{status:400});
  const q=await pool.query("INSERT INTO fee_policy_rules(fee_policy_version_id,component_code,base_component,charged_to,beneficiary_type,beneficiary_ref,calculation_type,rate,fixed_amount,min_amount,max_amount,sort_order) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING *",[
    Number(policyId),clean(rule.component_code,60),clean(rule.base_component,60),clean(rule.charged_to,60),clean(rule.beneficiary_type,60),clean(rule.beneficiary_ref,120),clean(rule.calculation_type,30),
    rule.rate==null?null:Number(rule.rate),rule.fixed_amount==null?null:money(rule.fixed_amount),rule.min_amount==null?null:money(rule.min_amount),rule.max_amount==null?null:money(rule.max_amount),Number(rule.sort_order)||100
  ]);
  return q.rows[0];
}

export async function feePolicyOverview(pool){
  const {rows}=await pool.query("SELECT p.*,COALESCE((SELECT jsonb_agg(r ORDER BY r.sort_order,r.id) FROM fee_policy_rules r WHERE r.fee_policy_version_id=p.id),'[]'::jsonb) rules FROM fee_policy_versions p ORDER BY p.created_at DESC,p.id DESC LIMIT 200");
  return rows;
}

// Hold the active assignment and its delegated payment.manage grant with
// transaction-scoped PostgreSQL SHARE row locks until refund COMMIT/ROLLBACK.
// Otherwise a revocation can commit after the last authorization SELECT.
export async function lockCurrentRefundAdminAuthority(client,{actorAccountId,assignmentId}){
  const actor=Number(actorAccountId),assignment=Number(assignmentId);
  if(!Number.isSafeInteger(actor)||actor<1||!Number.isSafeInteger(assignment)||assignment<1)
    throw Object.assign(new Error('Current refund admin authority is required'),{status:403});
  const assigned=await client.query(`
    SELECT admin_role,authority_rank FROM platform_admin_assignments
     WHERE id=$1 AND account_id=$2 AND status='active'
       AND effective_from<=clock_timestamp()
       AND (effective_until IS NULL OR effective_until>clock_timestamp())
     FOR SHARE`,[assignment,actor]);
  if(assigned.rowCount!==1)
    throw Object.assign(new Error('Refund admin assignment expired or was revoked'),{status:403});
  const row=assigned.rows[0];
  if(row.admin_role==='super_admin'||(row.authority_rank||row.admin_role)==='super_admin')return true;
  const granted=await client.query(`
    SELECT 1 FROM admin_permission_grants
     WHERE assignment_id=$1 AND permission_code='payment.manage' AND status='active'
       AND effective_from<=clock_timestamp()
       AND (effective_until IS NULL OR effective_until>clock_timestamp())
     FOR SHARE`,[assignment]);
  if(granted.rowCount<1)
    throw Object.assign(new Error('Refund admin permission expired or was revoked'),{status:403});
  return true;
}

export async function createRefundRequest(pool,{intentId,amount,reason='',requestedBy=null,idempotencyKey,adminAudit=null,reauthorize=null}){
  // Serialize one request identity globally (even across intent IDs) and all
  // refund reservations per parent intent. Recovery must never post twice.
  const requestKey=paymentIntentIdempotencyKey(idempotencyKey);
  const amtCents=refundCents(amount,{request:true});
  const amt=refundDecimal(amtCents),normalizedReason=clean(reason,1000);
  // Validate verified admin assignment before opening a financial transaction.
  // Core-only isolated ledgers may omit adminAudit; HTTP always supplies it.
  const auditAssignment=adminAudit===null?null:Number(adminAudit?.assignmentId);
  if(adminAudit!==null&&(!Number.isSafeInteger(auditAssignment)||auditAssignment<1))
    throw Object.assign(new Error('Verified admin assignment is required for refund audit'),{status:403});
  if(adminAudit!==null&&typeof reauthorize!=='function')
    throw Object.assign(new Error('Current admin authorization is required for refund reservation'),{status:403});
  if(amtCents<=0n)
    throw Object.assign(new Error('Refund amount must be positive'),{status:409});
  const client=await pool.connect();
  try{
    await client.query('BEGIN');
    await client.query("SELECT pg_advisory_xact_lock(hashtextextended('refund:' || $1::text, 0))",[requestKey]);
    const locked=await client.query(
      'SELECT id,amount,currency_code,status,public_id,idempotency_key,source_type,source_id,business_id,payer_account_id FROM payment_intents WHERE id::text=$1 OR public_id=$1 FOR UPDATE',
      [String(intentId)]
    );
    const i=locked.rows[0];
    if(!i)throw Object.assign(new Error('Payment intent not found'),{status:404});
    // A blocked transaction may resume after a session or admin grant was
    // revoked. Recheck authority AFTER the lock, before replay or mutation.
    // The callback uses the same client to avoid pool-connection starvation.
    if(adminAudit!==null)await reauthorize(client);
    const previousQuery=await client.query('SELECT * FROM refunds WHERE request_key=$1',[requestKey]);
    if(previousQuery.rowCount){
      const previous=previousQuery.rows[0];
      if(Number(previous.payment_intent_id)!==Number(i.id)||
         refundCents(previous.amount)!==amtCents||
         String(previous.currency_code)!==String(i.currency_code)||
         String(previous.reason)!==normalizedReason||
         Number(previous.requested_by_account_id??0)!==Number(requestedBy??0))
        throw Object.assign(new Error('Refund key belongs to different details'),{
          status:409,code:'REFUND_REQUEST_KEY_CONFLICT'
        });
      // A delayed replay read can outlive a time-limited grant or session.
      // Validate current authority again just before acknowledging its result.
      if(adminAudit!==null)await reauthorize(client);
      await client.query('COMMIT');
      return {...previous,__idempotent_replay:true};
    }
    if(!['succeeded','partially_refunded'].includes(i.status))
      throw Object.assign(new Error('Only confirmed payments can be refunded'),{status:409});
    const done=await client.query(
      "SELECT COALESCE(SUM(amount),0) total FROM refunds WHERE payment_intent_id=$1 AND status IN ('processing','succeeded','requested','manual_review')",
      [i.id]
    );
    if(isVoiceTopup(i))await checkVoiceRefund(client,i,amtCents);
    const remainingCents=refundCents(i.amount)-refundCents(done.rows[0].total);
    if(remainingCents<0n||amtCents>remainingCents)
      throw Object.assign(new Error('Refund amount exceeds refundable balance'),{status:409});
    const q=await client.query(
      "INSERT INTO refunds(payment_intent_id,public_id,amount,currency_code,reason,status,requested_by_account_id,request_key) VALUES($1,$2,$3,$4,$5,'requested',$6,$7) RETURNING *",
      [i.id,'rf_'+crypto.randomBytes(14).toString('hex'),amt,i.currency_code,normalizedReason,requestedBy||null,requestKey]
    );
    // appendAdminAudit is best-effort and historically runs AFTER COMMIT.
    // Financial reservation and mandatory audit must instead commit together:
    // a failed audit INSERT rolls back refund, idempotency key and row locks.
    if(adminAudit!==null){
      await client.query(`INSERT INTO admin_audit_events(
        actor_account_id,assignment_id,permission_code,country_code,target_type,
        target_id,event_code,after_json,reason,correlation_id
      ) VALUES($1,$2,'payment.manage','PH','refund',$3,
        'refund_requested_provider_action_required',$4::jsonb,$5,$6)`,[
        requestedBy,auditAssignment,String(q.rows[0].id),
        JSON.stringify({amount:q.rows[0].amount,status:q.rows[0].status}),
        normalizedReason,clean(adminAudit.correlationId,120)
      ]);
    }
    // Audit triggers and SQL can cross a wall-clock grant expiry. Assignment
    // and grant rows stay locked, but time can still pass while they are held.
    if(adminAudit!==null)await reauthorize(client);
    await client.query('COMMIT');
    return {...q.rows[0],__idempotent_replay:false};
  }catch(error){
    await client.query('ROLLBACK').catch(()=>{});
    throw error;
  }finally{client.release()}
}

export async function createReconciliationRun(pool,{providerCode,periodStart,periodEnd,statement='',startedBy=null}){
  const provider=clean(providerCode,80);
  const q=await pool.query("INSERT INTO reconciliation_runs(public_id,provider_code,period_start,period_end,status,statement_sha256,started_by_account_id) VALUES($1,$2,$3,$4,'running',$5,$6) RETURNING *",[
    'rec_'+crypto.randomBytes(12).toString('hex'),provider,periodStart,periodEnd,statement?hash(statement):'',startedBy||null
  ]);
  const run=q.rows[0];
  const internal=await pool.query("SELECT COALESCE(SUM(amount),0) total,COUNT(*)::int count FROM payment_intents WHERE provider_code=$1 AND status='succeeded' AND succeeded_at>=$2 AND succeeded_at<$3",[provider,periodStart,periodEnd]);
  await pool.query("UPDATE reconciliation_runs SET internal_payment_total=$1,status='manual_review',completed_at=NOW() WHERE id=$2",[money(internal.rows[0].total),run.id]);
  await pool.query("INSERT INTO reconciliation_items(reconciliation_run_id,item_type,internal_ref,provider_ref,internal_amount,provider_amount,variance,status,detail_json) VALUES($1,'balance','internal_provider_total','statement_adapter_pending',$2,NULL,NULL,'manual_review',$3::jsonb)",[
    run.id,money(internal.rows[0].total),JSON.stringify({internal_payment_count:Number(internal.rows[0].count),reason:'Provider statement parser/adapter not configured'})
  ]);
  return (await pool.query("SELECT * FROM reconciliation_runs WHERE id=$1",[run.id])).rows[0];
}

export async function paymentFinanceOverview(pool){
  const [intents,allocs,refunds,settlements,recon,providers]=await Promise.all([
    pool.query("SELECT status,COUNT(*)::int count,COALESCE(SUM(amount),0) total FROM payment_intents GROUP BY status ORDER BY status"),
    pool.query("SELECT component_code,settlement_status,COUNT(*)::int count,COALESCE(SUM(amount),0) total FROM payment_allocations GROUP BY component_code,settlement_status ORDER BY component_code,settlement_status"),
    pool.query("SELECT status,COUNT(*)::int count,COALESCE(SUM(amount),0) total FROM refunds GROUP BY status ORDER BY status"),
    pool.query("SELECT status,COUNT(*)::int count,COALESCE(SUM(net_amount),0) total FROM settlements GROUP BY status ORDER BY status"),
    pool.query("SELECT * FROM reconciliation_runs ORDER BY created_at DESC LIMIT 30"),
    pool.query("SELECT id,provider_code,display_name,adapter_version,status,supported_methods,ledger_account,created_at,updated_at FROM payment_provider_configs ORDER BY provider_code")
  ]);
  return{intents:intents.rows,allocations:allocs.rows,refunds:refunds.rows,settlements:settlements.rows,reconciliation_runs:recon.rows,providers:providers.rows};
}
