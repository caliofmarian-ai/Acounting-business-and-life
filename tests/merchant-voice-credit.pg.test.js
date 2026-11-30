import test from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import {randomUUID} from 'node:crypto';
import {checkVoiceRefund,createTopup,creditBalance,creditSummary,ensureVoiceCreditSchema,fundTopup,reserveResponse,responseHold} from '../merchant-voice-credit.js';

const url=process.env.COUNTER_ORDER_TEST_DB_URL;
const isolated=process.env.COUNTER_ORDER_TEST_ISOLATED==='1'&&url&&new URL(url).pathname==='/abl_counter_ci'&&['127.0.0.1','localhost'].includes(new URL(url).hostname);
test('confirmed voice funding, mode isolation, simultaneous holds, duplicate events and refunds', {skip:!isolated},async()=>{
  const schema='voice_credit_'+randomUUID().replaceAll('-','');
  const admin=new pg.Pool({connectionString:url}),db=new pg.Pool({connectionString:url,options:'-c search_path='+schema});
  try{
    await admin.query('CREATE SCHEMA '+schema);
    await db.query(`CREATE TABLE accounts(id bigint primary key); CREATE TABLE businesses(id bigint primary key);
      INSERT INTO accounts VALUES(1); INSERT INTO businesses VALUES(2),(3);
      CREATE TABLE payment_intents(id bigserial primary key,public_id text unique,idempotency_key text unique,source_type text,
        source_id bigint,payer_account_id bigint,business_id bigint,logical_method text,currency_code text,amount numeric,status text,provider_session_id text);
      CREATE TABLE refunds(id bigserial primary key,payment_intent_id bigint,amount numeric,status text);`);
    await ensureVoiceCreditSchema(db);
    const args={accountId:1,businessId:2,key:randomUUID(),amountCentavos:3000,expectedFx:60000000,offer:{mode:'test',fxMicros:60000000}};
    const ids=await Promise.all([createTopup(db,args),createTopup(db,args)]);assert.equal(ids[0],ids[1]);
    await assert.rejects(createTopup(db,{...args,amountCentavos:3001}),{status:409});
    const intent=(await db.query("UPDATE payment_intents SET provider_session_id='cs_test' RETURNING *")).rows[0];
    const argsPaid={intent,providerPaymentId:'test-pay-1',sessionId:'cs_test',mode:'test'};
    assert.equal((await creditBalance(db,2,'test')).available,0n);
    assert.equal((await fundTopup(db,{...argsPaid,sessionId:'elsewhere'})).manual_review,true);
    assert.equal((await fundTopup(db,{...argsPaid,mode:'live'})).manual_review,true);
    assert.equal((await creditBalance(db,2,'test')).available,0n);
    for(let i=0;i<2;i++)assert.equal((await fundTopup(db,argsPaid)).voice_credit_posted,true);
    assert.equal((await creditBalance(db,2,'test')).available,500000000n);
    assert.equal((await creditBalance(db,2,'live')).available,0n);
    assert.equal((await creditBalance(db,3,'test')).available,0n);
    const call=randomUUID();
    const attempts=await Promise.allSettled([reserveResponse(db,2,call,'test'),reserveResponse(db,2,call,'test')]);
    assert.deepEqual(attempts.map(r=>r.status).sort(),['fulfilled','rejected']);
    const settle=attempts.find(r=>r.status==='fulfilled').value;
    assert.equal((await creditSummary(db,2,'test')).last_call_pending,true);
    await settle(null);assert.equal((await creditBalance(db,2,'test')).held,BigInt(responseHold));
    await assert.rejects(checkVoiceRefund(db,intent,3000n),{status:409});
    await settle({nanos:13217800,counts:{}});await settle({nanos:1,counts:{}});
    assert.equal((await creditSummary(db,2,'test')).last_call_usd,0.0132178);
    await db.query("INSERT INTO refunds(payment_intent_id,amount,status) VALUES($1,20,'requested')",[intent.id]);
    assert.equal((await creditBalance(db,2,'test')).available,153448866n);
    await assert.rejects(reserveResponse(db,2,randomUUID(),'test'),{status:402});
  }finally{await db.end();await admin.query('DROP SCHEMA IF EXISTS '+schema+' CASCADE');await admin.end();}
});
