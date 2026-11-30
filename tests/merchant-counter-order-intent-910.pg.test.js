/**
 * #910: disposable PostgreSQL + native HTTP component acceptance.
 * Production code: intent handler, cookie/CSRF, V2 credentials, authority locks,
 * source-extracted createOrder and requireMerchant, catalog snapshots, stock
 * reservation, readOrderDetail and velocity. The initial /api/me read adapter
 * and supporting fixture schema are synthetic. No full gateway or live service.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {setTimeout as sleep} from 'node:timers/promises';
import {once} from 'node:events';
import express from 'express';
import pg from 'pg';
import {ensureMerchantCounterOrderIntentSchema,createMerchantCounterOrderIntentHandler,rejectLegacyCounterOrderCreate} from '../merchant-counter-order-intent-910.js';
import {liveOrderRequestKey} from '../merchant-counter-order-intent-910.js';
import {liveOrderCreationOptions} from '../merchant-live-order-call.js';
import {applyVoiceOrderTurn} from '../merchant-voice-order-core.js';
import {safeSessionId} from '../merchant-voice-order-routes.js';
import {assertVoiceQuoteMatchesSnapshots,authoritativeVoiceOrderQuote} from '../merchant-voice-order-quote.js';
import {merchantCounterSnapshots} from '../merchant-counter-catalog-core.js';
import {ensureOrderStockReservationSchema,reserveOrderStock,releaseOrderReservations} from '../order-stock-reservation.js';
import {readOrderDetail} from '../orders-read-core.js';
import {signV2SessionToken,resolveV2SessionToken} from '../auth-session-core.js';
import {sessionCredentialFromHeaders,SESSION_COOKIE_NAME,CSRF_COOKIE_NAME} from '../session-cookie-core.js';
import {ensureHighRiskVelocitySchema,enforceHighRiskVelocity} from '../abuse-velocity-core.js';

const requested=process.env.COUNTER_ORDER_TEST_ISOLATED==='1';
const connectionString=process.env.COUNTER_ORDER_TEST_DB_URL||'';
let target;try{target=new URL(connectionString)}catch{}
const safeTarget=Boolean(target&&['postgres:','postgresql:'].includes(target.protocol)&&
  ['localhost','127.0.0.1','[::1]'].includes(target.hostname)&&
  target.pathname==='/abl_counter_ci'&&!target.search&&!target.hash);
if(requested&&!safeTarget)throw new Error('Counter #910 tests require a loopback disposable abl_counter_ci database.');
const enabled=requested&&safeTarget;
const secret='synthetic-counter-session-secret-for-disposable-ci-only';
const protocol='owner-counter-intent-v1',createPath='/api/orders/merchant/create-intent';
const source=readFileSync(new URL('../server-orders.js',import.meta.url),'utf8');
function between(text,start,end){
  const from=text.indexOf(start);assert.ok(from>=0,'Production source marker: '+start);
  const to=text.indexOf(end,from+start.length);assert.ok(to>from,'Production source end marker: '+end);
  assert.equal(text.indexOf(start,from+start.length),-1,'Unique source marker: '+start);
  return text.slice(from,to);
}
const canonicalSource=between(source,'async function createOrder(','\nasync function consumeStock(');
const utilitySource=between(source,'function clean(value,','\nexport function isOrdersOwnedPath');
const merchantGateSource=between(source,'async function identity(req)','\nasync function initDb()');
const schemaSource=between(source,'async function initDb()','\nasync function orderDetail(');
const orderSchema=schemaSource.match(/await pool\.query\(\x60([\s\S]*?)\x60\);/);
assert.ok(orderSchema,'Extract canonical Orders DDL unchanged from initDb.');
assert.equal(orderSchema[1].includes('$'+'{'),false,'DDL has no unresolved interpolation.');
function canonicalOrder(db){
  const context=vm.createContext({crypto,Intl,Date,Math,Number,String,Boolean,Set,Map,JSON,
    pool:db,readOrderDetail,merchantCounterSnapshots,reserveOrderStock,assertVoiceQuoteMatchesSnapshots,
    FULFILMENT:new Set(['pickup','delivery']),PAYMENT_METHODS:new Set(['cash','online']),
    orderDetail:id=>readOrderDetail(db,id),
    productSnapshots:()=>{throw new Error('Owner test must use canonical Merchant counter snapshots.')}});
  vm.runInContext(utilitySource+'\n'+canonicalSource+'\nglobalThis.writer=createOrder;',context);
  return context.writer;
}
function latch(){
  let enter,release;const entered=new Promise(r=>{enter=r}),wait=new Promise(r=>{release=r});
  return{entered,enter,wait,release};
}
function barrier(parties){
  let arrivals=0,release;const wait=new Promise(r=>{release=r});
  return async()=>{arrivals++;if(arrivals===parties)release();await wait;};
}
function noAck(result){
  for(const key of ['counter_intent','id','order_id'])assert.equal(Object.hasOwn(result.body,key),false,'No private/definitive '+key);
}
function committed(result,who,key,business=101){
  assert.ok([200,201].includes(result.status),JSON.stringify(result.body));
  const ack=result.body.counter_intent;
  assert.equal(ack.protocol,protocol);assert.equal(ack.key,key);assert.equal(ack.actor_account_id,who.account);
  assert.equal(ack.business_id,business);assert.equal(ack.status,'committed');
  assert.equal(Number(result.body.id),ack.order_id);assert.equal(Number(result.body.business_id),business);
  assert.match(ack.request_hash,/^[a-f0-9]{64}$/);assert.equal(typeof ack.replayed,'boolean');
  return Number(result.body.id);
}
function rejected(result,who,key){
  assert.equal(result.status,409,JSON.stringify(result.body));assert.equal(result.body.code,'COUNTER_INTENT_REJECTED');
  const ack=result.body.counter_intent;
  assert.equal(ack.protocol,protocol);assert.equal(ack.key,key);assert.equal(ack.actor_account_id,who.account);
  assert.equal(ack.business_id,101);assert.equal(ack.status,'rejected');assert.equal(ack.order_id,null);
  assert.equal(ack.rejection_code,'COUNTER_ORDER_NOT_CREATED');
  assert.match(ack.request_hash,/^[a-f0-9]{64}$/);assert.equal(typeof ack.replayed,'boolean');
}

test('owner counter intents: real PostgreSQL, actual canonical writer and native HTTP',{skip:!enabled,timeout:180000},async t=>{
  const schema='counter_910_'+crypto.randomBytes(8).toString('hex'),appName='test-'+schema;
  const admin=new pg.Pool({connectionString,max:2,connectionTimeoutMillis:3000,statement_timeout:10000});
  let db;const servers=new Set(),extraPools=new Set();
  try{
    await admin.query('CREATE SCHEMA '+schema);
    const poolConfig={connectionString,max:12,connectionTimeoutMillis:3000,statement_timeout:10000,
      options:'-c search_path='+schema,application_name:appName};
    db=new pg.Pool(poolConfig);
    await db.query(
      "CREATE TABLE accounts(id BIGINT PRIMARY KEY,auth_status TEXT NOT NULL DEFAULT 'active',"+
      "email_verified_at TIMESTAMPTZ DEFAULT NOW(),account_mode TEXT NOT NULL DEFAULT 'company_test',"+
      "display_name TEXT NOT NULL DEFAULT 'Synthetic account',email TEXT NOT NULL DEFAULT '',phone TEXT NOT NULL DEFAULT '');"+
      "CREATE TABLE businesses(id BIGINT PRIMARY KEY,name TEXT NOT NULL,currency_code TEXT NOT NULL DEFAULT 'PHP');"+
      "CREATE TABLE profiles(account_id BIGINT NOT NULL REFERENCES accounts(id),role TEXT NOT NULL,enabled BOOLEAN NOT NULL DEFAULT TRUE,PRIMARY KEY(account_id,role));"+
      "CREATE TABLE business_memberships(business_id BIGINT NOT NULL REFERENCES businesses(id),account_id BIGINT NOT NULL REFERENCES accounts(id),"+
      "active BOOLEAN NOT NULL DEFAULT TRUE,membership_role TEXT NOT NULL,PRIMARY KEY(business_id,account_id));"+
      "CREATE TABLE account_sessions(session_id TEXT PRIMARY KEY,account_id BIGINT NOT NULL REFERENCES accounts(id),expires_at TIMESTAMPTZ NOT NULL,revoked_at TIMESTAMPTZ);"+
      "CREATE TABLE inventory(id BIGSERIAL PRIMARY KEY,business_id BIGINT NOT NULL REFERENCES businesses(id),item TEXT NOT NULL,"+
      "unit TEXT NOT NULL DEFAULT 'pcs',quantity NUMERIC(12,3) NOT NULL DEFAULT 0,unit_cost NUMERIC(12,4) NOT NULL DEFAULT 0,inventory_type TEXT NOT NULL DEFAULT 'ingredient');"+
      "CREATE TABLE transactions(id BIGSERIAL PRIMARY KEY,source TEXT,source_id BIGINT);"+
      "CREATE TABLE products(id BIGSERIAL PRIMARY KEY,business_id BIGINT NOT NULL REFERENCES businesses(id),name TEXT NOT NULL,"+
      "category TEXT NOT NULL DEFAULT 'Food',selling_price NUMERIC(12,2) NOT NULL,active BOOLEAN NOT NULL DEFAULT TRUE);"+
      "CREATE TABLE recipes(product_id BIGINT REFERENCES products(id),inventory_id BIGINT REFERENCES inventory(id),quantity NUMERIC(14,4) NOT NULL,PRIMARY KEY(product_id,inventory_id));"+
      "CREATE TABLE marketplace_products(id BIGSERIAL PRIMARY KEY,business_id BIGINT NOT NULL REFERENCES businesses(id),"+
      "name TEXT NOT NULL,category TEXT NOT NULL DEFAULT 'Retail',selling_price NUMERIC(12,2) NOT NULL,active BOOLEAN NOT NULL DEFAULT TRUE,published BOOLEAN NOT NULL DEFAULT FALSE,"+
      "product_domain TEXT NOT NULL DEFAULT 'retail',product_kind TEXT NOT NULL DEFAULT 'resale',inventory_id BIGINT REFERENCES inventory(id),"+
      "quantity_per_unit NUMERIC(14,4) NOT NULL DEFAULT 1,variant_mode BOOLEAN NOT NULL DEFAULT FALSE,legacy_product_id BIGINT REFERENCES products(id),"+
      "availability_state TEXT NOT NULL DEFAULT 'available',availability_until TIMESTAMPTZ,availability_note TEXT NOT NULL DEFAULT '',"+
      "stock_tracked BOOLEAN NOT NULL DEFAULT TRUE,stock_quantity NUMERIC(16,6) NOT NULL DEFAULT 1000,updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW());"+
      "INSERT INTO accounts(id) VALUES(1),(2);"+
      "INSERT INTO businesses(id,name) VALUES(101,'Synthetic counter A'),(201,'Synthetic counter B'),(301,'Synthetic other account');"+
      "INSERT INTO profiles(account_id,role) VALUES(1,'merchant'),(2,'merchant');"+
      "INSERT INTO business_memberships(business_id,account_id,membership_role) VALUES(101,1,'owner'),(201,1,'manager'),(301,2,'owner');");
    await db.query(orderSchema[1]);
    // Catalog normally installs these columns; only schema is synthetic.
    await db.query("ALTER TABLE order_items ADD COLUMN catalog_variant_id BIGINT,"+
      "ADD COLUMN variant_snapshot_json JSONB NOT NULL DEFAULT '{}',ADD COLUMN modifier_snapshot_json JSONB NOT NULL DEFAULT '{}'");
    await ensureOrderStockReservationSchema(db);await ensureMerchantCounterOrderIntentSchema(db);await ensureHighRiskVelocitySchema(db);
    const accountSession=async({account=1,expiresMs=3600000}={})=>{
      const session=crypto.randomUUID();
      await db.query("INSERT INTO account_sessions(session_id,account_id,expires_at) VALUES($1,$2,clock_timestamp()+($3::int*INTERVAL '1 millisecond'))",[session,account,expiresMs]);
      return{account,session,token:signV2SessionToken(secret,account,session),csrf:crypto.randomBytes(32).toString('base64url')};
    };
    const exhaustVelocity=async()=>{
      for(let attempt=0;attempt<24;attempt++){
        try{await enforceHighRiskVelocity(db,{actorAccountId:1,actionCode:'order_create',subjectType:'business',subjectId:101});}
        catch(error){if(error.code==='HIGH_RISK_VELOCITY_LIMIT')return;throw error;}
      }
      assert.fail('Expected the real order_create attempt limit.');
    };
    const product=async({business=101,stock=1000}={})=>Number((await db.query(
      "INSERT INTO marketplace_products(business_id,name,selling_price,stock_quantity) VALUES($1,'Synthetic private product',17.25,$2) RETURNING id",[business,stock])).rows[0].id);
    const bodyFor=(id,{business=101,quantity=2,...rest}={})=>({business_id:business,customer_name:'Synthetic counter customer',
      items:[{product_id:id,source_kind:'marketplace_product',quantity,variant_id:null,modifier_option_ids:[]}],
      fulfilment_method:'pickup',payment_method:'cash',counter_presence:true,note:'Disposable #910 evidence',...rest});
    const counts=async()=> (await db.query("SELECT "+
      "(SELECT COUNT(*)::int FROM orders) orders,(SELECT COUNT(*)::int FROM order_items) items,"+
      "(SELECT COUNT(*)::int FROM order_status_events) events,(SELECT COUNT(*)::int FROM order_stock_reservations) reservations,"+
      "(SELECT COUNT(*)::int FROM merchant_counter_order_requests WHERE order_id IS NOT NULL) committed,"+
      "(SELECT COUNT(*)::int FROM merchant_counter_order_requests WHERE rejected_at IS NOT NULL) rejected,"+
      "(SELECT COUNT(*)::int FROM order_payments) payments,(SELECT COUNT(*)::int FROM transactions) transactions")).rows[0];
    const oneOrder=(before,after)=>{
      for(const field of ['orders','items','events','reservations','committed'])assert.equal(after[field]-before[field],1,field);
      assert.equal(after.payments,before.payments);assert.equal(after.transactions,before.transactions);
    };
    const waitForLock=async pattern=>{
      const until=Date.now()+4000;
      while(Date.now()<until){
        const rows=await admin.query("SELECT query FROM pg_stat_activity WHERE application_name=$1 AND wait_event_type='Lock'",[appName]);
        if(rows.rows.some(row=>pattern.test(row.query)))return;
        await sleep(15);
      }
      assert.fail('Expected PostgreSQL lock wait not observed: '+pattern);
    };
    const legacyPayload=String(Date.now())+'.synthetic-legacy-counter';
    const legacyToken=legacyPayload+'.'+crypto.createHmac('sha256',secret).update(legacyPayload).digest('hex');
    const harness=async({pool=db,velocityBarrier=null}={})=>{
      const state={canonicalCalls:0,velocityCalls:0,loseCommit:false,failDetail:false,failWriter:false,detailGate:null,dropResponse:false,truncateResponse:false};
      // Read-only /api/me fixture; actual requireMerchant is source-executed.
      // Fresh locked authorization belongs to the production intent helper.
      const accountAuthFetch=async(path,options={})=>{
        assert.equal(path,'/api/me');const token=sessionCredentialFromHeaders(options.headers||{}).token;
        const parsed=token===legacyToken?{accountId:1,legacy:true}:await resolveV2SessionToken(pool,secret,token);
        if(!parsed)return new Response(JSON.stringify({error:'Unauthorized'}),{status:401});
        const actor=await pool.query('SELECT id,auth_status,email_verified_at,account_mode FROM accounts WHERE id=$1',[parsed.accountId]);
        if(actor.rowCount!==1)return new Response(JSON.stringify({error:'Unauthorized'}),{status:401});
        if(['suspended','closed'].includes(actor.rows[0].auth_status))return new Response(JSON.stringify({error:'Account unavailable'}),{status:403});
        const profiles=await pool.query('SELECT role,enabled FROM profiles WHERE account_id=$1',[parsed.accountId]);
        const businesses=await pool.query("SELECT b.id,b.name,b.currency_code,bm.membership_role,bm.active "+
          "FROM businesses b JOIN business_memberships bm ON bm.business_id=b.id WHERE bm.account_id=$1 AND bm.active=TRUE",[parsed.accountId]);
        return new Response(JSON.stringify({account:{id:parsed.accountId},profiles:profiles.rows,businesses:businesses.rows}),{status:200});
      };
      const merchantContext=vm.createContext({accountAuthFetch,Number,Error,bearer:req=>req.headers.authorization||''});
      vm.runInContext(merchantGateSource+'\nglobalThis.gate=requireMerchant;',merchantContext);
      const canonical=canonicalOrder(pool);
      const observedDb={query:(...args)=>pool.query(...args),async connect(){
        const client=await pool.connect();
        return{release:()=>client.release(),async query(sql,args){
          const result=await client.query(sql,args);
          if(String(sql).trim()==='COMMIT'&&state.loseCommit){state.loseCommit=false;throw new Error('Synthetic connection loss after actual PostgreSQL COMMIT');}
          return result;
        }};
      }};
      const handler=createMerchantCounterOrderIntentHandler({
        db:observedDb,tokenSecret:secret,requireMerchant:merchantContext.gate,
        createCanonicalOrder:async (input,review)=>{
          state.canonicalCalls++;assert.ok(input.client,'Canonical writer borrows the intent transaction.');assert.equal(input.merchantCounter,true);
          const created=await canonical(liveOrderCreationOptions(input,review,secret));
          if(state.failWriter)await input.client.query('SELECT synthetic_missing_910_column FROM orders');
          return created;
        },
        orderDetail:async id=>{
          if(state.failDetail)await pool.query('SELECT synthetic_missing_910_column FROM orders');
          const result=await readOrderDetail(pool,id);
          if(state.detailGate){const gate=state.detailGate;state.detailGate=null;gate.enter();await gate.wait;}
          return result;
        },
        checkCreateVelocity:async({accountId,businessId})=>{
          state.velocityCalls++;if(velocityBarrier)await velocityBarrier();
          return enforceHighRiskVelocity(pool,{actorAccountId:accountId,actionCode:'order_create',subjectType:'business',subjectId:businessId});
        }
      });
      const app=express();app.use(express.json({limit:'350kb'}));
      app.post('/api/orders/merchant/create',rejectLegacyCounterOrderCreate);
      app.post(createPath,async(req,res,next)=>{
        const originalJson=res.json.bind(res);
        res.json=value=>{
          if(value?.counter_intent?.status==='committed'&&state.dropResponse){state.dropResponse=false;res.destroy();return res;}
          if(value?.counter_intent?.status==='committed'&&state.truncateResponse){state.truncateResponse=false;res.setHeader('Content-Type','application/json');res.end('{"counter_intent":');return res;}
          return originalJson(value);
        };
        try{await handler(req,res,next)}catch(error){next(error)}
      });
      app.use((error,_req,res,_next)=>res.status(Number(error.status)||500).json({error:Number(error.status)<500?error.message:'Unexpected server error',code:error.code}));
      const server=app.listen(0,'127.0.0.1');servers.add(server);await once(server,'listening');
      const origin='http://127.0.0.1:'+server.address().port;
      const request=async(who,body,key,{path=createPath,cookie=false,csrf=true,token=who.token}={})=>{
        const headers={'Content-Type':'application/json'};if(key!=null)headers['Idempotency-Key']=key;
        if(cookie){headers.Cookie=SESSION_COOKIE_NAME+'='+encodeURIComponent(token)+'; '+CSRF_COOKIE_NAME+'='+who.csrf;if(csrf)headers['X-CSRF-Token']=who.csrf;}
        else headers.Authorization='Bearer '+token;
        const response=await fetch(origin+path,{method:'POST',headers,body:JSON.stringify(body),redirect:'error',signal:AbortSignal.timeout(9000)});
        return{status:response.status,body:await response.json()};
      };
      const close=async()=>{
        if(!servers.has(server))return;servers.delete(server);server.closeAllConnections?.();
        await new Promise((resolve,reject)=>server.close(error=>error?reject(error):resolve()));
      };
      return{state,request,close,origin};
    };
    const run=async(name,fn)=>{
      await t.test(name,{timeout:15000},async()=>{
        await db.query('TRUNCATE high_risk_velocity_buckets,high_risk_velocity_denials');const opened=[];
        try{await fn(async options=>{const h=await harness(options);opened.push(h);return h;});}
        finally{for(const h of opened)await h.close()}
      });
    };

    await run('a reviewed voice draft saves once as unpaid and a stale price cannot reserve stock',async open=>{
      const h=await open(),who=await accountSession(),id=await product();
      const sessionId=safeSessionId({ablSessionToken:who.token},who.account,101,secret);
      const catalog=[{id,name:'Synthetic private product',source_kind:'marketplace_product',business_id:101,available:true,selling_price:17.25}];
      async function prepare(quantity){
        const {draft}=applyVoiceOrderTurn({businessId:101,sessionId,catalog,turn:{operations:[
          {action:'set_customer',customer_name:'Ana'},{action:'add',product_name:catalog[0].name,quantity}
        ]}});
        const body=bodyFor(id,{quantity,note:'',customer_name:'Ana'});
        const snapshots=await merchantCounterSnapshots(db,{businessId:101,items:body.items});
        const signed=authoritativeVoiceOrderQuote({draft,businessId:101,sessionId,accountId:who.account,snapshots,secret});
        signed.key=liveOrderRequestKey(signed.signature);
        return {key:signed.key,body:{...body,live_order_quote:JSON.stringify(signed)}};
      }
      const good=await prepare(2),before=await counts();
      assert.equal((await h.request(who,good.body,crypto.randomUUID())).status,409);
      const original=await h.request(who,good.body,good.key),idSaved=committed(original,who,good.key);
      assert.equal(original.body.payment_status,'unpaid');assert.equal(Number(original.body.paid_amount),0);assert.equal(Number(original.body.total),34.50);
      const replay=await h.request(who,good.body,good.key);assert.equal(committed(replay,who,good.key),idSaved);
      assert.equal(replay.body.counter_intent.replayed,true);oneOrder(before,await counts());
      const stale=await prepare(1);
      await db.query('UPDATE marketplace_products SET selling_price=21 WHERE id=$1',[id]);
      const pre=await counts();rejected(await h.request(who,stale.body,stale.key),who,stale.key);
      const post=await counts();assert.equal(post.orders,pre.orders);assert.equal(post.reservations,pre.reservations);
    });
    await run('same-key concurrent HTTP creates one canonical order; racing first attempts may count twice',async open=>{
      const h=await open({velocityBarrier:barrier(2)}),who=await accountSession(),id=await product(),body=bodyFor(id),key=crypto.randomUUID(),before=await counts();
      const results=await Promise.all([h.request(who,body,key),h.request(who,body,key)]);
      assert.deepEqual(results.map(r=>r.status).sort(),[200,201]);
      const order=committed(results[0],who,key);assert.equal(committed(results[1],who,key),order);
      assert.deepEqual(results.map(r=>r.body.counter_intent.replayed).sort(),[false,true]);
      assert.equal(h.state.canonicalCalls,1);assert.equal(h.state.velocityCalls,2);oneOrder(before,await counts());
      const quota=await db.query("SELECT window_seconds,SUM(attempt_count)::int attempts FROM high_risk_velocity_buckets WHERE actor_account_id=1 AND action_code='order_create' GROUP BY window_seconds");
      assert.equal(quota.rowCount,3);assert.ok(quota.rows.every(row=>Number(row.attempts)===2));
      const stock=await db.query('SELECT stock_quantity,published FROM marketplace_products WHERE id=$1',[id]);
      assert.equal(Number(stock.rows[0].stock_quantity),1000);assert.equal(stock.rows[0].published,false);
      const reservation=await db.query('SELECT quantity_reserved,state FROM order_stock_reservations WHERE order_id=$1',[order]);
      assert.equal(reservation.rowCount,1);assert.equal(Number(reservation.rows[0].quantity_reserved),2);assert.equal(reservation.rows[0].state,'reserved');
      const retry=await h.request(who,body,key);assert.equal(retry.status,200);assert.equal(h.state.velocityCalls,2);
      assert.equal(Number(retry.body.total),34.5);assert.equal(retry.body.payment_status,'unpaid');assert.equal(Number(retry.body.paid_amount),0);
    });
    await run('changed request and changed authorized business reject the same actor key without another order',async open=>{
      const h=await open(),who=await accountSession(),id=await product(),body=bodyFor(id),key=crypto.randomUUID();
      committed(await h.request(who,body,key),who,key);const before=await counts();
      for(const changed of [{...body,note:'Different instruction'},bodyFor(id,{quantity:3}),{...body,business_id:201}]){
        const denied=await h.request(who,changed,key);assert.equal(denied.status,409);noAck(denied);
      }
      assert.deepEqual(await counts(),before);assert.equal(h.state.canonicalCalls,1);
    });
    await run('two independent keys with identical items remain two legitimate unpaid orders',async open=>{
      const h=await open(),who=await accountSession(),body=bodyFor(await product()),before=await counts();
      const aKey=crypto.randomUUID(),bKey=crypto.randomUUID();
      const a=committed(await h.request(who,body,aKey),who,aKey),b=committed(await h.request(who,body,bKey),who,bKey);
      assert.notEqual(a,b);const after=await counts();
      for(const field of ['orders','items','events','reservations','committed'])assert.equal(after[field]-before[field],2,field);
      assert.equal(after.payments,before.payments);assert.equal(after.transactions,before.transactions);
    });
    await run('actual COMMIT followed by connection loss replays the original order',async open=>{
      const h=await open(),who=await accountSession(),body=bodyFor(await product()),key=crypto.randomUUID(),before=await counts();
      h.state.loseCommit=true;const uncertain=await h.request(who,body,key);
      assert.equal(uncertain.status,503);noAck(uncertain);oneOrder(before,await counts());
      const replay=await h.request(who,body,key);committed(replay,who,key);
      assert.equal(replay.status,200);assert.equal(replay.body.counter_intent.replayed,true);
      assert.equal(h.state.canonicalCalls,1);assert.equal(h.state.velocityCalls,1);oneOrder(before,await counts());
    });
    await run('post-COMMIT detail read failure preserves replay without recharging velocity',async open=>{
      const h=await open(),who=await accountSession(),body=bodyFor(await product()),key=crypto.randomUUID(),before=await counts();
      h.state.failDetail=true;const uncertain=await h.request(who,body,key);
      assert.equal(uncertain.status,503);noAck(uncertain);oneOrder(before,await counts());
      h.state.failDetail=false;const replay=await h.request(who,body,key);committed(replay,who,key);
      assert.equal(replay.status,200);assert.equal(h.state.canonicalCalls,1);assert.equal(h.state.velocityCalls,1);
    });
    for(const [name,flag] of [['lost HTTP response','dropResponse'],['truncated 201 JSON','truncateResponse']]){
      await run(name+' retries the same immutable instruction to the existing order',async open=>{
        const h=await open(),who=await accountSession(),body=bodyFor(await product()),key=crypto.randomUUID(),before=await counts();
        h.state[flag]=true;await assert.rejects(h.request(who,body,key));oneOrder(before,await counts());
        const replay=await h.request(who,body,key);committed(replay,who,key);
        assert.equal(replay.status,200);assert.equal(h.state.canonicalCalls,1);oneOrder(before,await counts());
      });
    }
    await run('real stock shortage rolls back canonical order/items/event and persists terminal rejection',async open=>{
      const h=await open(),who=await accountSession(),id=await product({stock:1}),body=bodyFor(id),key=crypto.randomUUID(),before=await counts();
      rejected(await h.request(who,body,key),who,key);const after=await counts();
      for(const field of ['orders','items','events','reservations','committed','payments','transactions'])assert.equal(after[field],before[field],field);
      assert.equal(after.rejected,before.rejected+1);
      await db.query('UPDATE marketplace_products SET stock_quantity=1000 WHERE id=$1',[id]);
      const replay=await h.request(who,body,key);rejected(replay,who,key);assert.equal(replay.body.counter_intent.replayed,true);
      assert.equal(h.state.canonicalCalls,1);assert.equal(h.state.velocityCalls,1);
      const freshKey=crypto.randomUUID();committed(await h.request(who,body,freshKey),who,freshKey);assert.equal(h.state.canonicalCalls,2);
    });
    await run('unknown SQL failure after actual writes rolls back all effects without a terminal acknowledgement',async open=>{
      const h=await open(),who=await accountSession(),body=bodyFor(await product()),key=crypto.randomUUID(),before=await counts();
      h.state.failWriter=true;const uncertain=await h.request(who,body,key);
      assert.equal(uncertain.status,503);noAck(uncertain);assert.deepEqual(await counts(),before);
      h.state.failWriter=false;committed(await h.request(who,body,key),who,key);oneOrder(before,await counts());
    });
    await run('canceled order replay returns current status without reserving stock again',async open=>{
      const h=await open(),who=await accountSession(),body=bodyFor(await product()),key=crypto.randomUUID();
      const order=committed(await h.request(who,body,key),who,key),client=await db.connect();
      try{
        await client.query('BEGIN');await client.query("UPDATE orders SET order_status='cancelled',cancelled_at=clock_timestamp() WHERE id=$1",[order]);
        await releaseOrderReservations(client,{orderId:order,reason:'Synthetic #910 cancellation'});await client.query('COMMIT');
      }catch(error){await client.query('ROLLBACK');throw error}finally{client.release()}
      const before=await counts(),retry=await h.request(who,body,key);
      assert.equal(committed(retry,who,key),order);assert.equal(retry.body.order_status,'cancelled');
      assert.deepEqual(await counts(),before);assert.equal(h.state.canonicalCalls,1);
      const states=await db.query('SELECT state FROM order_stock_reservations WHERE order_id=$1',[order]);
      assert.ok(states.rows.every(row=>row.state==='released'));
    });
    await run('explicit absence and online payment preserve canonical unpaid status and do not record money',async open=>{
      const h=await open(),who=await accountSession(),id=await product(),before=await counts();
      for(const [options,status] of [[{counter_presence:false},'awaiting_customer_presence'],[{payment_method:'online'},'awaiting_payment']]){
        const key=crypto.randomUUID(),result=await h.request(who,bodyFor(id,options),key);
        committed(result,who,key);assert.equal(result.body.order_status,status);assert.equal(result.body.payment_status,'unpaid');
        assert.equal(Number(result.body.paid_amount),0);
      }
      const after=await counts();assert.equal(after.payments,before.payments);assert.equal(after.transactions,before.transactions);
    });
    await run('old durable mapping is replayable in a new authorized V2 session without the original session',async open=>{
      const h=await open(),who=await accountSession(),body=bodyFor(await product()),key=crypto.randomUUID();
      const order=committed(await h.request(who,body,key),who,key),before=await counts();
      await db.query('UPDATE account_sessions SET revoked_at=clock_timestamp() WHERE session_id=$1',[who.session]);
      await db.query("UPDATE merchant_counter_order_requests SET created_at=clock_timestamp()-INTERVAL '400 days',completed_at=clock_timestamp()-INTERVAL '400 days' WHERE order_id=$1",[order]);
      const old=await h.request(who,body,key);assert.equal(old.status,401);noAck(old);
      const renewed=await accountSession(),replay=await h.request(renewed,body,key);
      assert.equal(committed(replay,renewed,key),order);assert.equal(replay.status,200);
      assert.equal(h.state.velocityCalls,1);assert.equal(h.state.canonicalCalls,1);assert.deepEqual(await counts(),before);
    });
    await run('active non-owner membership preserves existing merchant authorization semantics',async open=>{
      const h=await open(),who=await accountSession(),body=bodyFor(await product({business:201}),{business:201}),key=crypto.randomUUID();
      committed(await h.request(who,body,key),who,key,201);
    });
    await run('another account cannot disclose or replay an order in the first account business',async open=>{
      const h=await open(),who=await accountSession(),other=await accountSession({account:2}),body=bodyFor(await product()),key=crypto.randomUUID();
      committed(await h.request(who,body,key),who,key);const before=await counts();
      const denied=await h.request(other,body,key);assert.equal(denied.status,403);noAck(denied);assert.deepEqual(await counts(),before);
    });
    for(const kind of ['session','account','profile','membership']){
      await run('replay rechecks '+kind+' after a real request-row lock wait',async open=>{
        const h=await open(),who=await accountSession(),body=bodyFor(await product()),key=crypto.randomUUID();
        const order=committed(await h.request(who,body,key),who,key),before=await counts(),holder=await db.connect();let pending;
        try{
          await holder.query('BEGIN');await holder.query('SELECT order_id FROM merchant_counter_order_requests WHERE order_id=$1 FOR UPDATE',[order]);
          pending=h.request(who,body,key);await waitForLock(/merchant_counter_order_requests/);
          if(kind==='session')await db.query('UPDATE account_sessions SET revoked_at=clock_timestamp() WHERE session_id=$1',[who.session]);
          if(kind==='account')await db.query("UPDATE accounts SET auth_status='suspended' WHERE id=1");
          if(kind==='profile')await db.query("UPDATE profiles SET enabled=FALSE WHERE account_id=1 AND role='merchant'");
          if(kind==='membership')await db.query('UPDATE business_memberships SET active=FALSE WHERE account_id=1 AND business_id=101');
          await holder.query('COMMIT');
          const denied=await pending;assert.ok([401,403].includes(denied.status),JSON.stringify(denied.body));
          noAck(denied);assert.deepEqual(await counts(),before);assert.equal(h.state.canonicalCalls,1);
        }finally{
          await holder.query('ROLLBACK').catch(()=>{});holder.release();
          await db.query("UPDATE accounts SET auth_status='active' WHERE id=1");
          await db.query("UPDATE profiles SET enabled=TRUE WHERE account_id=1 AND role='merchant'");
          await db.query('UPDATE business_memberships SET active=TRUE WHERE account_id=1 AND business_id=101');
          if(pending)await pending.catch(()=>{});
        }
      });
    }
    await run('new creation rechecks membership after the business FK lock wait',async open=>{
      const h=await open(),who=await accountSession(),body=bodyFor(await product()),key=crypto.randomUUID(),before=await counts();
      const holder=await db.connect();let pending;
      try{
        await holder.query('BEGIN');await holder.query('SELECT id FROM businesses WHERE id=101 FOR UPDATE');
        pending=h.request(who,body,key);await waitForLock(/merchant_counter_order_requests|businesses/);
        await db.query('UPDATE business_memberships SET active=FALSE WHERE account_id=1 AND business_id=101');
        await holder.query('COMMIT');const denied=await pending;
        assert.ok([401,403].includes(denied.status),JSON.stringify(denied.body));noAck(denied);
        assert.deepEqual(await counts(),before);assert.equal(h.state.canonicalCalls,0);
      }finally{
        await holder.query('ROLLBACK').catch(()=>{});holder.release();
        await db.query('UPDATE business_memberships SET active=TRUE WHERE account_id=1 AND business_id=101');
        if(pending)await pending.catch(()=>{});
      }
    });
    await run('session expiry during a canonical product lock wait prevents COMMIT using current time',async open=>{
      const h=await open(),who=await accountSession({expiresMs:2500}),id=await product(),body=bodyFor(id),key=crypto.randomUUID(),before=await counts();
      const holder=await db.connect();let pending;
      try{
        await holder.query('BEGIN');await holder.query('SELECT id FROM marketplace_products WHERE id=$1 FOR UPDATE',[id]);
        pending=h.request(who,body,key);await waitForLock(/marketplace_products/);
        const expiry=(await db.query('SELECT expires_at FROM account_sessions WHERE session_id=$1',[who.session])).rows[0].expires_at;
        await sleep(Math.max(0,new Date(expiry).getTime()-Date.now())+80);
        await holder.query('COMMIT');const denied=await pending;
        assert.ok([401,403].includes(denied.status),JSON.stringify(denied.body));noAck(denied);assert.deepEqual(await counts(),before);
      }finally{await holder.query('ROLLBACK').catch(()=>{});holder.release();if(pending)await pending.catch(()=>{});}
    });
    await run('membership removed during a held post-COMMIT detail suppresses private results but preserves replay',async open=>{
      const h=await open(),who=await accountSession(),body=bodyFor(await product()),key=crypto.randomUUID(),before=await counts();
      const gate=latch();h.state.detailGate=gate;const pending=h.request(who,body,key);
      try{
        await Promise.race([gate.entered,pending.then(result=>assert.fail('Expected post-COMMIT detail gate, got '+result.status))]);
        await db.query('UPDATE business_memberships SET active=FALSE WHERE account_id=1 AND business_id=101');
      }
      finally{gate.release()}
      try{const denied=await pending;assert.equal(denied.status,403);noAck(denied);oneOrder(before,await counts());}
      finally{await db.query('UPDATE business_memberships SET active=TRUE WHERE account_id=1 AND business_id=101')}
      const retry=await h.request(who,body,key);committed(retry,who,key);
      assert.equal(retry.status,200);assert.equal(h.state.canonicalCalls,1);assert.equal(h.state.velocityCalls,1);
    });
    await run('single-connection pool completes auth, pre-transaction velocity, canonical creation and replay',async open=>{
      const small=new pg.Pool({...poolConfig,max:1});extraPools.add(small);
      const h=await open({pool:small}),who=await accountSession(),body=bodyFor(await product()),key=crypto.randomUUID(),before=await counts();
      committed(await h.request(who,body,key),who,key);const retry=await h.request(who,body,key);committed(retry,who,key);
      assert.equal(retry.status,200);assert.equal(h.state.velocityCalls,1);assert.equal(h.state.canonicalCalls,1);oneOrder(before,await counts());
      await h.close();await small.end();extraPools.delete(small);
    });
    await run('rate-limited preflight is uncertain and the original key can create after quota reset',async open=>{
      const h=await open(),who=await accountSession(),body=bodyFor(await product()),key=crypto.randomUUID(),before=await counts();
      await exhaustVelocity();
      const limited=await h.request(who,body,key);assert.equal(limited.status,429);noAck(limited);
      assert.deepEqual(await counts(),before);assert.equal(h.state.canonicalCalls,0);
      await db.query('TRUNCATE high_risk_velocity_buckets,high_risk_velocity_denials');
      committed(await h.request(who,body,key),who,key);oneOrder(before,await counts());
    });
    await run('completed replay bypasses exhausted attempt quota',async open=>{
      const h=await open(),who=await accountSession(),body=bodyFor(await product()),key=crypto.randomUUID();
      committed(await h.request(who,body,key),who,key);
      await exhaustVelocity();
      const before=await counts(),retry=await h.request(who,body,key);committed(retry,who,key);
      assert.equal(retry.status,200);assert.equal(h.state.velocityCalls,1);assert.deepEqual(await counts(),before);
    });
    await run('native cookie CSRF requires paired token; bearer V2 replays the same result',async open=>{
      const h=await open(),who=await accountSession(),body=bodyFor(await product()),key=crypto.randomUUID(),before=await counts();
      const denied=await h.request(who,body,key,{cookie:true,csrf:false});
      assert.equal(denied.status,403);assert.equal(denied.body.code,'CSRF_VALIDATION_FAILED');noAck(denied);assert.deepEqual(await counts(),before);
      committed(await h.request(who,body,key,{cookie:true}),who,key);
      const replay=await h.request(who,body,key);assert.equal(replay.status,200);committed(replay,who,key);oneOrder(before,await counts());
    });
    await run('legacy route, missing/non-UUID key and legacy auth token never enter the writer',async open=>{
      const h=await open(),who=await accountSession(),body=bodyFor(await product()),before=await counts();
      const legacy=await h.request(who,body,crypto.randomUUID(),{path:'/api/orders/merchant/create'});
      assert.equal(legacy.status,426);assert.equal(legacy.body.code,'COUNTER_INTENT_PROTOCOL_REQUIRED');noAck(legacy);
      for(const key of [null,'not-a-uuid']){const missing=await h.request(who,body,key);assert.equal(missing.status,400);noAck(missing);}
      const oldToken=await h.request(who,body,crypto.randomUUID(),{token:legacyToken});
      assert.equal(oldToken.status,401);noAck(oldToken);
      assert.equal(h.state.canonicalCalls,0);assert.equal(h.state.velocityCalls,0);assert.deepEqual(await counts(),before);
    });
  }finally{
    for(const server of servers){server.closeAllConnections?.();await new Promise(resolve=>server.close(resolve));}
    for(const pool of extraPools)await pool.end();
    if(db)await db.end();
    await admin.query('DROP SCHEMA IF EXISTS '+schema+' CASCADE');await admin.end();
  }
});
