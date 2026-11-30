import test from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import {customerMoneyHomeSnapshot,customerMoneySnapshot} from '../profile-money-core.js';

test('Customer gross confirmed payment history survives refund lifecycle in real PostgreSQL', {timeout:60000}, async t=>{
  assert.equal(process.env.NODE_ENV,'test');
  assert.equal(process.env.PGHOST,'127.0.0.1');
  assert.equal(process.env.PGDATABASE,'abl_customer_money_ci');
  assert.equal(process.env.ABL_CUSTOMER_MONEY_CI,'1');
  assert.ok(!process.env.DATABASE_URL,'A connection URL must not override the disposable local database');
  const pool=new pg.Pool({max:1,connectionTimeoutMillis:5000});
  const client=await pool.connect();
  try{
    assert.equal(client.connection.stream.remoteAddress,'127.0.0.1','Database peer must be loopback');
    const {rows:[ctx]}=await client.query("SELECT current_database() db,current_setting('server_version_num')::integer version");
    assert.equal(ctx.db,'abl_customer_money_ci');
    assert.ok(ctx.version>=160000);
    await client.query('BEGIN');
    for(const sql of [
      'CREATE TEMP TABLE businesses(id bigint,name text) ON COMMIT DROP',
      'CREATE TEMP TABLE orders(id bigint,order_number text,business_id bigint,customer_account_id bigint,total numeric(14,2),paid_amount numeric(14,2),outstanding_amount numeric(14,2),payment_method text,payment_status text,order_status text,currency_code text,created_at timestamptz) ON COMMIT DROP',
      'CREATE TEMP TABLE payment_intents(id bigint,public_id text,source_type text,source_id bigint,payer_account_id bigint,provider_code text,logical_method text,currency_code text,amount numeric(14,2),status text,provider_status text,created_at timestamptz,updated_at timestamptz) ON COMMIT DROP',
      'CREATE TEMP TABLE refunds(id bigint,payment_intent_id bigint,amount numeric(14,2),status text) ON COMMIT DROP'
    ])await client.query(sql);
    const readOnly={query:(sql,args)=>{
      assert.match(sql,/^\s*SELECT\b/i);
      return client.query(sql,args);
    }};
    const check=async(account,expected)=>{
      const home=await customerMoneyHomeSnapshot(readOnly,account);
      const detail=await customerMoneySnapshot(readOnly,account);
      assert.deepEqual(detail.summary,home.summary);
      assert.deepEqual(detail.authority,home.authority);
      for(const [key,value] of Object.entries(expected))assert.equal(home.summary[key],value,key);
      return detail;
    };
    await t.test('empty payer',async()=>{
      await check(7,{confirmed_payments:0,refunded:0,pending_payments:0,pending_refunds:0,failed_payment_count:0});
    });
    await client.query("INSERT INTO payment_intents(id,payer_account_id,source_type,amount,status,created_at) VALUES(1,7,'order',100.25,'succeeded',NOW()),(2,8,'order',999,'refunded',NOW())");
    await client.query("INSERT INTO refunds VALUES(2,2,999,'succeeded')");
    await t.test('success and foreign payer exclusion',async()=>{
      const detail=await check(7,{confirmed_payments:100.25,refunded:0});
      assert.deepEqual(detail.recent_payments.map(x=>String(x.id)),['1']);
    });
    await client.query("UPDATE payment_intents SET status='partially_refunded' WHERE id=1");
    await client.query("INSERT INTO refunds VALUES(1,1,20.15,'succeeded'),(3,1,5,'requested'),(4,1,3,'failed')");
    await t.test('partial refund retains gross and separates pending/failed refund',async()=>{
      await check(7,{confirmed_payments:100.25,refunded:20.15,pending_refunds:5});
    });
    await client.query("UPDATE payment_intents SET status='refunded' WHERE id=1");
    await client.query("UPDATE refunds SET status='cancelled' WHERE id=3");
    await client.query("INSERT INTO refunds VALUES(5,1,80.10,'succeeded')");
    await t.test('full refund retains original gross, not net',async()=>{
      await check(7,{confirmed_payments:100.25,refunded:100.25,pending_refunds:0});
    });
    await client.query("INSERT INTO payment_intents(id,payer_account_id,source_type,amount,status,created_at) VALUES(3,7,'service_job',50.20,'succeeded',NOW()),(4,7,'order',30.30,'partially_refunded',NOW()),(5,7,'order',99,'failed',NOW()),(6,7,'order',98,'cancelled',NOW()),(7,7,'order',9.50,'processing',NOW()),(8,7,'order',10.10,'requires_action',NOW()),(9,7,'order',11.20,'requires_provider',NOW())");
    await client.query("INSERT INTO refunds VALUES(6,4,10.10,'succeeded')");
    await t.test('mixed states, exact decimals and isolated payer',async()=>{
      await check(7,{confirmed_payments:180.75,refunded:110.35,pending_payments:30.8,failed_payment_count:1});
      await check(8,{confirmed_payments:999,refunded:999,pending_payments:0,failed_payment_count:0});
    });
  }finally{
    try{await client.query('ROLLBACK')}finally{client.release();await pool.end()}
  }
});
