
// Native units are billionths of a US dollar. One provider response can use at most
// 32k context tokens and 480 output tokens. Using the most expensive enabled
// input/output modalities gives a conservative $0.33 hold, never a flat charge.
export const responseHold = 330_000_000;
const prefix='voice-credit:';
const fail=(status,message)=>Object.assign(new Error(message),{status,voiceCredit:true});
const usd=n=>Number(n)/1_000_000_000;
const pricingSource='https://developers.openai.com/api/docs/pricing.md';

export async function ensureVoiceCreditSchema(db){
  await db.query(`
    CREATE TABLE IF NOT EXISTS merchant_voice_topups (
      id BIGSERIAL PRIMARY KEY, business_id BIGINT NOT NULL REFERENCES businesses(id),
      account_id BIGINT NOT NULL REFERENCES accounts(id), request_key UUID NOT NULL,
      amount_centavos INTEGER NOT NULL CHECK(amount_centavos>0), fx_micros INTEGER NOT NULL CHECK(fx_micros>0),
      credit_nanos BIGINT NOT NULL CHECK(credit_nanos>0), mode TEXT NOT NULL CHECK(mode IN ('test','live')),
      provider_payment_id TEXT UNIQUE, paid_at TIMESTAMPTZ, created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      UNIQUE(business_id,account_id,request_key));
    CREATE TABLE IF NOT EXISTS merchant_voice_response_costs (
      id BIGSERIAL PRIMARY KEY, business_id BIGINT NOT NULL REFERENCES businesses(id), call_id UUID NOT NULL, mode TEXT NOT NULL CHECK(mode IN ('test','live')),
      nanos BIGINT NOT NULL CHECK(nanos>=0), settled BOOLEAN NOT NULL DEFAULT false, usage_counts JSONB,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now());
    CREATE INDEX IF NOT EXISTS merchant_voice_response_costs_business ON merchant_voice_response_costs(business_id,created_at DESC);
  `);
}

export function usageCost(usage){
  const input=usage?.input_token_details,output=usage?.output_token_details;
  if(!input||!output)return null;
  const cached=input.cached_tokens??0, textCached=input.cached_tokens_details?.text_tokens??0, audioCached=input.cached_tokens_details?.audio_tokens??0;
  const counts={textIn:input.text_tokens,audioIn:input.audio_tokens,textCached,audioCached,textOut:output.text_tokens,audioOut:output.audio_tokens};
  if(![...Object.values(counts),cached,usage.input_tokens,usage.output_tokens].every(n=>Number.isSafeInteger(n)&&n>=0)||
    cached!==textCached+audioCached||textCached>counts.textIn||audioCached>counts.audioIn||
    usage.input_tokens!==counts.textIn+counts.audioIn||usage.output_tokens!==counts.textOut+counts.audioOut)return null;
  const nanos=(counts.textIn-textCached)*600+textCached*60+(counts.audioIn-audioCached)*10000+audioCached*300+
    counts.textOut*2400+counts.audioOut*20000;
  return Number.isSafeInteger(nanos)&&nanos<=responseHold?{nanos,counts}:null;
}

export function walletMode(env){
  if(env.APP_ENV==='qa'&&env.RAILWAY_SERVICE_NAME==='accounting-preview')return 'test';
  if(env.APP_ENV!=='qa'&&env.RAILWAY_SERVICE_NAME==='accounting-business-life')return 'live';
  return null;
}
export function fundingQuote(env,provider){
  // A published FX offer is binding for the top-up that accepts it, including delayed webhooks.
  const rate=Number(env.VOICE_CREDIT_PHP_PER_USD),expires=Date.parse(env.VOICE_CREDIT_FX_VALID_UNTIL||'');
  if(!Number.isFinite(rate)||rate<0.000001||rate>1000||!Number.isFinite(expires)||expires<=Date.now())return null;
  const mode=walletMode(env);
  if(!mode||provider.mode!==mode||!provider.checkoutEnabled||!env.OPENAI_API_KEY?.trim())return null;
  return {fxMicros:Math.round(rate*1e6),mode,expires:new Date(expires).toISOString()};
}

async function transaction(db,action){
  const client=await db.connect();
  try{await client.query('BEGIN');const value=await action(client);await client.query('COMMIT');return value;}
  catch(error){await client.query('ROLLBACK').catch(()=>{});throw error;}
  finally{client.release();}
}
const lock=(client,id)=>client.query("SELECT pg_advisory_xact_lock(hashtextextended('merchant-voice-credit:'||$1::text,0))",[id]);

// Pending refunds also reserve funds; failed/cancelled refunds restore availability.
export async function creditBalance(db,businessId,mode){
  const result=await db.query(`WITH funding AS (
    SELECT t.credit_nanos, t.amount_centavos, COALESCE((
      SELECT SUM(r.amount*100) FROM refunds r JOIN payment_intents i ON i.id=r.payment_intent_id
      WHERE i.public_id='voice_topup_'||t.id AND r.status IN ('requested','processing','succeeded','manual_review')
    ),0) AS refunded FROM merchant_voice_topups t WHERE t.business_id=$1 AND t.mode=$2 AND t.paid_at IS NOT NULL
  ), usage AS (
    SELECT COALESCE(SUM(nanos),0) used, COALESCE(SUM(nanos) FILTER(WHERE NOT settled),0) held
    FROM merchant_voice_response_costs WHERE business_id=$1 AND mode=$2
  ) SELECT (COALESCE((SELECT SUM(credit_nanos-ceil(credit_nanos*refunded/amount_centavos)) FROM funding),0)-used)::bigint available,
       held::bigint FROM usage`,[businessId,mode]);
  return {available:BigInt(result.rows[0].available),held:BigInt(result.rows[0].held)};
}

export async function creditSummary(db,businessId,mode){
  const balance=await creditBalance(db,businessId,mode);
  const recent=await db.query(`SELECT call_id,SUM(nanos) FILTER(WHERE settled) cost,bool_or(NOT settled) pending
    FROM merchant_voice_response_costs WHERE business_id=$1 AND mode=$2 GROUP BY call_id ORDER BY max(created_at) DESC,max(id) DESC LIMIT 1`,[businessId,mode]);
  const last=recent.rows[0];
  return {balance_usd:usd(balance.available>0n?balance.available:0n),held_usd:usd(balance.held),minimum_usd:usd(responseHold),
    last_call_usd:last?usd(last.cost||0):null,last_call_pending:Boolean(last?.pending),pricing_source:pricingSource};
}

export async function reserveResponse(db,businessId,callId,mode){
  const id=await transaction(db,async client=>{
    await lock(client,businessId);
    if((await creditBalance(client,businessId,mode)).available<responseHold)throw fail(402,'Voice credit is too low. You can review this order or add credit.');
    const saved=await client.query('INSERT INTO merchant_voice_response_costs(business_id,call_id,nanos,mode) VALUES($1,$2,$3,$4) RETURNING id',[businessId,callId,responseHold,mode]);
    return saved.rows[0].id;
  });
  return async charge=>{
    if(!charge)return; // Missing provider evidence stays on hold and is never displayed as a charge.
    await db.query('UPDATE merchant_voice_response_costs SET nanos=$2,usage_counts=$3::jsonb,settled=true WHERE id=$1 AND NOT settled',[id,charge.nanos,JSON.stringify(charge.counts)]);
  };
}

export async function createTopup(db,{businessId,accountId,amountCentavos,key,offer,expectedFx}){
  if(!offer)throw fail(503,'Credit top-ups are currently unavailable.');
  if(expectedFx!==offer.fxMicros)throw fail(409,'The exchange rate changed. Refresh the quote.');
  if(!Number.isInteger(amountCentavos)||amountCentavos<100||amountCentavos>10_000_000)throw fail(400,'Enter a top-up from PHP 1 to PHP 100,000.');
  if(!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(key||''))throw fail(400,'A top-up reference is required.');
  const nanos=BigInt(amountCentavos)*10_000_000_000_000n/BigInt(offer.fxMicros);
  return transaction(db,async client=>{
    const row=(await client.query(`INSERT INTO merchant_voice_topups(business_id,account_id,request_key,amount_centavos,fx_micros,credit_nanos,mode)
      VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT(business_id,account_id,request_key) DO UPDATE SET request_key=excluded.request_key
      RETURNING id,amount_centavos,fx_micros,mode`,[businessId,accountId,key,amountCentavos,offer.fxMicros,nanos.toString(),offer.mode])).rows[0];
    if(row.amount_centavos!==amountCentavos||row.fx_micros!==expectedFx||row.mode!==offer.mode)throw fail(409,'This top-up reference has different details.');
    const publicId='voice_topup_'+row.id;
    await client.query(`INSERT INTO payment_intents(public_id,idempotency_key,source_type,source_id,payer_account_id,business_id,logical_method,currency_code,amount,status)
      VALUES($1,$2,'external',$3,$4,$5,'online_other','PHP',$6,'requires_provider') ON CONFLICT(idempotency_key) DO NOTHING`,
      [publicId,prefix+row.id,row.id,accountId,businessId,(amountCentavos/100).toFixed(2)]);
    return publicId;
  });
}
export const isVoiceTopup=i=>i?.source_type==='external'&&i.public_id==='voice_topup_'+i.source_id&&i.idempotency_key===prefix+i.source_id;

export async function topupForIntent(db,intent){
  const row=(await db.query('SELECT * FROM merchant_voice_topups WHERE id=$1 AND business_id=$2 AND account_id=$3',
    [intent.source_id,intent.business_id,intent.payer_account_id])).rows[0];
  if(!row||intent.currency_code!=='PHP'||Math.round(Number(intent.amount)*100)!==row.amount_centavos)throw fail(409,'Voice credit payment details changed.');
  return row;
}
export async function fundTopup(client,{intent,providerPaymentId,sessionId,mode}){
  const row=await topupForIntent(client,intent);
  if(!providerPaymentId||!sessionId||sessionId!==intent.provider_session_id||row.mode!==mode)return {manual_review:true,reason:'voice_credit_payment_mismatch'};
  await lock(client,intent.business_id);
  const funded=await client.query('UPDATE merchant_voice_topups SET provider_payment_id=$2,paid_at=now() WHERE id=$1 AND paid_at IS NULL RETURNING id',[row.id,providerPaymentId]);
  if(!funded.rowCount&&row.provider_payment_id!==providerPaymentId)return {manual_review:true,reason:'voice_credit_already_funded'};
  return {source_type:'external',source_id:Number(row.id),voice_credit_posted:true};
}

export async function checkVoiceRefund(client,i,refundCentavos){
  if(!isVoiceTopup(i))return;
  const topup=await topupForIntent(client,i);
  await lock(client,i.business_id);
  const needed=(BigInt(topup.credit_nanos)*refundCentavos+BigInt(topup.amount_centavos)-1n)/BigInt(topup.amount_centavos);
  if(BigInt((await creditBalance(client,i.business_id,topup.mode)).available)<needed)throw fail(409,'The requested credit has already been used or reserved.');
}
