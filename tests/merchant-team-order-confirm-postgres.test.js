/**
 * Staff confirmation against REAL, disposable PostgreSQL. The route, credential,
 * quote, lock, idempotency, attribution and savepoint code is production code.
 * The injected canonical callback writes synthetic Orders/reservation tables;
 * the separate full-gateway HTTP/browser suite exercises the actual Orders engine.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {setTimeout as sleep} from 'node:timers/promises';
import pg from 'pg';
import {ensureMerchantTeamSchema,hashOperatorPin} from '../merchant-team-operators.js';
import {ensureMerchantTeamTerminalSchema,terminalCsrf,terminalSessionBinding,TERMINAL_COOKIE} from '../merchant-team-terminal-core.js';
import {ensureMerchantTeamOrderAttributionSchema} from '../merchant-team-order-attribution.js';
import {ensureMerchantTeamOrderConfirmationSchema,installMerchantTeamOrderConfirmation} from '../merchant-team-order-confirm.js';
import {authoritativeVoiceOrderQuote} from '../merchant-voice-order-quote.js';

const connectionString=process.env.VOICE_ORDER_TEST_DB_URL||'';
let target;try{target=new URL(connectionString)}catch{}
const enabled=process.env.VOICE_ORDER_TEST_ISOLATED==='1'&&target?.pathname==='/abl_voice_ci'&&
  ['127.0.0.1','localhost','[::1]'].includes(target?.hostname);
const secret='synthetic-staff-session-secret-at-least-24',pepper='synthetic-staff-pin-pepper-at-least-24',
  quoteSecret='synthetic-staff-quote-secret-at-least-24',pin='483927';
const env={MERCHANT_TEAM_ENABLED:'1',MERCHANT_TEAM_TERMINAL_ENABLED:'1',MERCHANT_TEAM_ORDER_CREATE_ENABLED:'1'};

test('real PostgreSQL staff confirmation: scoped PIN, atomic order attribution and immutable retry',{skip:!enabled,timeout:60000},async t=>{
  const schema='staff_confirm_'+crypto.randomBytes(8).toString('hex'),appName='test-'+schema;
  const admin=new pg.Pool({connectionString,max:1});let db;
  try{
    await admin.query(`CREATE SCHEMA ${schema}`);
    db=new pg.Pool({connectionString,max:12,options:`-c search_path=${schema}`,application_name:appName});
    await db.query(`CREATE TABLE accounts(id BIGINT PRIMARY KEY,auth_status TEXT NOT NULL DEFAULT 'active');
      CREATE TABLE businesses(id BIGINT PRIMARY KEY,currency_code TEXT NOT NULL DEFAULT 'PHP');
      CREATE TABLE profiles(account_id BIGINT NOT NULL REFERENCES accounts(id),role TEXT NOT NULL,
        enabled BOOLEAN NOT NULL DEFAULT TRUE,PRIMARY KEY(account_id,role));
      CREATE TABLE business_memberships(business_id BIGINT NOT NULL REFERENCES businesses(id),
        account_id BIGINT NOT NULL REFERENCES accounts(id),active BOOLEAN NOT NULL DEFAULT TRUE,
        membership_role TEXT NOT NULL,PRIMARY KEY(business_id,account_id));
      CREATE TABLE orders(id BIGSERIAL PRIMARY KEY,business_id BIGINT NOT NULL REFERENCES businesses(id),
        order_number TEXT NOT NULL,order_status TEXT NOT NULL,payment_status TEXT NOT NULL,
        currency_code TEXT NOT NULL,subtotal NUMERIC(12,2) NOT NULL,total NUMERIC(12,2) NOT NULL,
        paid_amount NUMERIC(12,2) NOT NULL DEFAULT 0,outstanding_amount NUMERIC(12,2) NOT NULL);
      CREATE TABLE order_stock_reservations(order_id BIGINT PRIMARY KEY REFERENCES orders(id),quantity INT NOT NULL);
      CREATE TABLE order_payments(id BIGSERIAL PRIMARY KEY);
      CREATE TABLE transactions(id BIGSERIAL PRIMARY KEY);
      CREATE TABLE test_catalog(id BIGINT NOT NULL,business_id BIGINT NOT NULL REFERENCES businesses(id),
        price NUMERIC(12,2) NOT NULL,PRIMARY KEY(business_id,id));
      INSERT INTO accounts(id) VALUES(1),(2);
      INSERT INTO businesses(id) VALUES(101),(201);
      INSERT INTO profiles(account_id,role) VALUES(1,'merchant'),(2,'merchant');
      INSERT INTO business_memberships(business_id,account_id,membership_role) VALUES(101,1,'owner'),(201,2,'owner');
      INSERT INTO test_catalog(id,business_id,price) VALUES(11,101,35),(11,201,35)`);
    await ensureMerchantTeamSchema(db);await ensureMerchantTeamTerminalSchema(db);
    await ensureMerchantTeamOrderAttributionSchema(db);await ensureMerchantTeamOrderConfirmationSchema(db);
    const hashed=await hashOperatorPin(pin,{pepper});
    const worker=async({business=101,owner=1,operator=null,role='order_operator'}={})=>{
      const operatorId=operator||crypto.randomUUID(),sessionId=crypto.randomUUID(),token=crypto.randomBytes(36).toString('base64url');
      if(!operator)await db.query(`INSERT INTO merchant_team_operators
        (id,business_id,owner_account_id,display_name,role,pin_salt,pin_hash,created_by_account_id)
        VALUES($1,$2,$3,'Synthetic staff operator',$4,$5,$6,$3)`,[operatorId,business,owner,role,hashed.salt,hashed.hash]);
      await db.query(`INSERT INTO merchant_team_terminal_sessions
        (id,business_id,owner_account_id,operator_id,token_digest,expires_at)
        VALUES($1,$2,$3,$4,$5,clock_timestamp()+INTERVAL '1 hour')`,[sessionId,business,owner,operatorId,
        crypto.createHmac('sha256',secret).update('terminal-session:'+token).digest('hex')]);
      return{operator:operatorId,session:sessionId,token,business,owner};
    };
    const quote=(who,{price=35,expiresIn=120000,source='voice'}={})=>{
      const session=terminalSessionBinding(secret,who.token,who.operator,who.business);
      const draft={status:'unposted_draft',business_id:who.business,session_id:session,customer_name:'Synthetic customer',
        lines:[{source_kind:'product',product_id:11,quantity:2,variant_id:null,modifier_option_ids:[]}]};
      return authoritativeVoiceOrderQuote({draft,businessId:who.business,accountId:who.owner,sessionId:session,
        secret:quoteSecret,source,now:new Date(Date.now()-(120000-expiresIn)),
        snapshots:[{source_kind:'product',source_id:11,name_snapshot:'Rice',quantity:2,
          catalog_variant_id:null,modifier_snapshot_json:{groups:[]},unit_price_snapshot:price,line_total:price*2}]});
    };
    const harness=()=>{
      const routes=new Map();let calls=0,velocity=0,behavior=null,loseCommit=false,detailGate=null;
      const observedDb={query:(...args)=>db.query(...args),async connect(){
        const client=await db.connect();
        return{release:()=>client.release(),async query(sql,args){
          const result=await client.query(sql,args);
          if(sql==='COMMIT'&&loseCommit){loseCommit=false;throw Error('Synthetic connection loss after actual COMMIT');}
          return result;
        }};
      }};
      const engine=installMerchantTeamOrderConfirmation({post:(path,...handlers)=>routes.set(path,handlers.at(-1))},{
        db:observedDb,env,secret,pepper,quoteSecret,
        canonicalSnapshots:async(client,{businessId,items})=>{
          const price=(await client.query('SELECT price FROM test_catalog WHERE business_id=$1 AND id=11 FOR UPDATE',[businessId])).rows[0].price;
          return items.map(item=>({source_kind:'product',source_id:11,name_snapshot:'Rice',quantity:item.quantity,
            catalog_variant_id:null,modifier_snapshot_json:{groups:[]},unit_price_snapshot:price,line_total:Number(price)*item.quantity}));
        },
        checkCreateVelocity:async()=>{velocity++},
        createCanonicalOrder:async input=>{
          calls++;assert.equal(input.customerAccountId,null);assert.equal(input.customerContact,'');
          assert.equal(input.paymentMethod,'cash');assert.equal(input.fulfilmentMethod,'pickup');
          assert.equal(input.counterPresence,false);assert.equal(input.merchantCounter,true);assert.equal(input.expectedCurrencyCode,'PHP');
          const price=(await input.client.query('SELECT price FROM test_catalog WHERE business_id=$1 AND id=11',[input.businessId])).rows[0].price;
          const total=Number(price)*2;
          const created=await input.client.query(`INSERT INTO orders
            (business_id,order_number,order_status,payment_status,currency_code,subtotal,total,outstanding_amount)
            VALUES($1,'CI-staff-order','awaiting_customer_presence','unpaid','PHP',$2,$2,$2) RETURNING id`,[input.businessId,total]);
          const id=Number(created.rows[0].id);
          await input.client.query('INSERT INTO order_stock_reservations(order_id,quantity) VALUES($1,2)',[id]);
          if(behavior==='domain_failure')throw Object.assign(new Error('Synthetic stock rule rejection'),{status:409});
          if(behavior==='delay')await input.client.query('SELECT pg_sleep(0.3)');
          return{id};
        },
        orderDetail:async id=>{
          if(behavior==='detail_failure')await db.query('SELECT synthetic_missing_column FROM orders');
          const row=(await db.query('SELECT * FROM orders WHERE id=$1',[id])).rows[0];
          if(detailGate){const gate=detailGate;detailGate=null;gate.enter();await gate.wait;}
          return row?{...row,customer_contact_snapshot:'private@example.invalid',public_token:'private-token',unit_cost:12}:null;
        }
      });
      const call=async(who,path,body)=>{
        let status=200,payload;const headers={};
        const res={set(name,value){headers[name]=value;return this},status(value){status=value;return this},json(value){payload=value;return this}};
        await routes.get('/api/orders/operator/'+path)({headers:{cookie:`${TERMINAL_COOKIE}=${who.token}`,
          'x-team-csrf-token':terminalCsrf(secret,who.token)},body},res);
        return{status,body:payload,headers};
      };
      const approve=async(who,signedQuote=quote(who),key='staff_'+crypto.randomBytes(20).toString('hex'))=>{
        const result=await call(who,'approval',{signed_quote:signedQuote,request_key:key});
        assert.equal(result.status,200,JSON.stringify(result.body));
        return{signed_quote:signedQuote,request_key:key,challenge_id:result.body.challenge_id,operator_confirmed:true,pin,
          binding:result.body};
      };
      return{...engine,call,approve,get calls(){return calls},get velocity(){return velocity},
        setBehavior:value=>{behavior=value},loseNextCommit:()=>{loseCommit=true},
        holdNextDetail:()=>{
          let enter,release;const entered=new Promise(resolve=>{enter=resolve}),wait=new Promise(resolve=>{release=resolve});
          detailGate={enter,wait};return{entered,release};
        }};
    };
    const counts=async()=> (await db.query(`SELECT
      (SELECT COUNT(*)::int FROM orders) orders,
      (SELECT COUNT(*)::int FROM order_stock_reservations) reservations,
      (SELECT COUNT(*)::int FROM merchant_team_order_attribution) attributions,
      (SELECT COUNT(*)::int FROM merchant_team_order_confirmations WHERE order_id IS NOT NULL) completed,
      (SELECT COUNT(*)::int FROM order_payments) payments,
      (SELECT COUNT(*)::int FROM transactions) transactions`)).rows[0];

    await t.test('simultaneous retries use one real transaction for order, reservation, attribution and request',async()=>{
      const h=harness(),who=await worker(),approval=await h.approve(who),before=await counts();
      const responses=await Promise.all([h.call(who,'confirm',approval),h.call(who,'confirm',approval)]);
      assert.deepEqual(responses.map(r=>r.status).sort(),[200,201]);
      assert.equal(responses[0].body.order_id,responses[1].body.order_id);assert.equal(h.calls,1);assert.equal(h.velocity,1);
      const after=await counts();for(const name of ['orders','reservations','attributions','completed'])assert.equal(after[name]-before[name],1);
      assert.equal(after.payments,0);assert.equal(after.transactions,0);
      const result=responses[0].body;
      assert.equal(result.operator_id,who.operator);assert.equal(result.business_id,who.business);
      assert.equal(result.request_key,approval.request_key);assert.equal(result.quote_hash,approval.binding.quote_hash);
      assert.equal(result.payment_status,'unpaid');assert.equal(Number(result.total),70);
      assert.equal(/private@example|private-token|unit_cost/.test(JSON.stringify(result)),false);
      const audit=(await db.query('SELECT * FROM merchant_team_order_attribution WHERE order_id=$1',[result.order_id])).rows[0];
      assert.equal(audit.operator_id,who.operator);assert.equal(audit.terminal_session_id,who.session);assert.equal(audit.confirmation_method,'staff_pin');
    });
    await t.test('actual COMMIT followed by lost acknowledgement replays the exact order without another PIN or write',async()=>{
      const h=harness(),who=await worker(),approval=await h.approve(who),before=await counts();
      h.loseNextCommit();const lost=await h.call(who,'confirm',approval);
      assert.equal(lost.status,503);assert.equal(Object.hasOwn(lost.body,'order_created'),false);
      const retry=await h.call(who,'confirm',{...approval,pin:''});
      assert.equal(retry.status,200,JSON.stringify(retry.body));assert.equal(retry.body.replayed,true);
      assert.equal(h.calls,1);assert.equal(h.velocity,1);assert.equal((await counts()).orders-before.orders,1);
    });
    await t.test('post-COMMIT detail query failure gives no definite result and replays without another creation',async()=>{
      const h=harness(),who=await worker(),approval=await h.approve(who),before=await counts();
      h.setBehavior('detail_failure');const failed=await h.call(who,'confirm',approval);
      assert.equal(failed.status,503);assert.equal(Object.hasOwn(failed.body,'order_id'),false);
      assert.equal(Object.hasOwn(failed.body,'order_created'),false);assert.equal((await counts()).orders-before.orders,1);
      h.setBehavior(null);const retry=await h.call(who,'confirm',{...approval,pin:''});
      assert.equal(retry.status,200);assert.equal(retry.body.replayed,true);assert.equal(h.calls,1);assert.equal(h.velocity,1);
    });
    await t.test('revocation while a committed order detail response is held suppresses every result field',async()=>{
      const h=harness(),who=await worker(),approval=await h.approve(who),before=await counts();
      const gate=h.holdNextDetail(),pending=h.call(who,'confirm',approval);
      try{
        await gate.entered;
        await db.query('UPDATE merchant_team_operators SET is_active=FALSE,revoked_at=clock_timestamp() WHERE id=$1',[who.operator]);
      }finally{gate.release()}
      const denied=await pending;assert.equal(denied.status,401);
      assert.equal(Object.hasOwn(denied.body,'order_id'),false);assert.equal(Object.hasOwn(denied.body,'order_created'),false);
      assert.equal((await counts()).orders-before.orders,1);
      await db.query('UPDATE merchant_team_operators SET is_active=TRUE,revoked_at=NULL WHERE id=$1',[who.operator]);
      const retry=await h.call(who,'confirm',{...approval,pin:''});
      assert.equal(retry.status,200);assert.equal(retry.body.replayed,true);assert.equal(h.calls,1);assert.equal(h.velocity,1);
    });
    await t.test('expired original quote and challenge can retrieve only their already committed order and current status',async()=>{
      const h=harness(),who=await worker(),signed=quote(who,{expiresIn:1500}),approval=await h.approve(who,signed);
      const first=await h.call(who,'confirm',approval);assert.equal(first.status,201,JSON.stringify(first.body));
      const remaining=Math.max(0,Date.parse(signed.quote.expires_at)-Date.now());await sleep(remaining+30);
      await db.query("UPDATE orders SET order_status='cancelled' WHERE id=$1",[first.body.order_id]);
      const retry=await h.call(who,'confirm',{...approval,pin:'wrong'});
      assert.equal(retry.status,200,JSON.stringify(retry.body));assert.equal(retry.body.order_id,first.body.order_id);
      assert.equal(retry.body.order_status,'cancelled');assert.equal(h.calls,1);
    });
    await t.test('same request cannot cross an operator, terminal session, business or signed quote',async()=>{
      const h=harness(),who=await worker(),approval=await h.approve(who);
      assert.equal((await h.call(who,'confirm',approval)).status,201);
      const other=await worker(),replacement=await worker({operator:who.operator}),foreign=await worker({business:201,owner:2});
      for(const actor of [other,replacement,foreign]){
        const result=await h.call(actor,'confirm',{...approval,signed_quote:quote(actor)});
        assert.ok([403,409].includes(result.status),JSON.stringify(result.body));
        assert.equal(Object.hasOwn(result.body,'order_id'),false);assert.equal(Object.hasOwn(result.body,'order_created'),false);
      }
      const changed=await h.call(who,'confirm',{...approval,signed_quote:quote(who,{price:36})});
      assert.equal(changed.status,409);assert.equal(changed.body.code,'STAFF_ORDER_KEY_REUSED');assert.equal(h.calls,1);
    });
    await t.test('revoked or downgraded staff cannot even replay an existing committed result',async()=>{
      const h=harness(),who=await worker(),approval=await h.approve(who);
      assert.equal((await h.call(who,'confirm',approval)).status,201);
      await db.query('UPDATE merchant_team_operators SET is_active=FALSE,revoked_at=clock_timestamp() WHERE id=$1',[who.operator]);
      const revoked=await h.call(who,'confirm',approval);assert.equal(revoked.status,401);assert.equal(Object.hasOwn(revoked.body,'order_created'),false);
      const stock=await worker({role:'stock_helper'});
      const denied=await h.call(stock,'approval',{signed_quote:quote(stock),request_key:'staff_'+crypto.randomBytes(20).toString('hex')});
      assert.equal(denied.status,403);assert.equal(denied.body.code,'OPERATOR_PERMISSION_DENIED');assert.equal(h.calls,1);
    });
    await t.test('wrong and malformed PIN attempts commit, share an operator limit and stay bounded under concurrency',async()=>{
      const h=harness(),who=await worker(),approval=await h.approve(who),before=await counts();
      const attempts=await Promise.all(Array.from({length:8},(_,i)=>h.call(who,'confirm',{...approval,pin:i%2?'123456':{not:'a PIN'}})));
      assert.equal(attempts.filter(r=>r.status===403).length,5);assert.equal(attempts.filter(r=>r.status===429).length,3);
      assert.ok(attempts.every(r=>!Object.hasOwn(r.body,'order_created')));
      const count=await db.query('SELECT MAX(attempt_count)::int attempts FROM merchant_team_pin_attempts WHERE operator_id=$1',[who.operator]);
      assert.equal(count.rows[0].attempts,5);assert.deepEqual(await counts(),before);
      const another=await h.approve(who);assert.equal((await h.call(who,'confirm',another)).status,429);assert.equal(h.calls,0);
    });
    await t.test('price changes close the original request and return a bound definitive no-order acknowledgement',async()=>{
      const h=harness(),who=await worker(),approval=await h.approve(who),before=await counts();
      await db.query('UPDATE test_catalog SET price=36 WHERE business_id=101 AND id=11');
      const denied=await h.call(who,'confirm',approval);
      assert.equal(denied.status,409);assert.equal(denied.body.code,'STAFF_ORDER_CHANGED');assert.equal(denied.body.order_created,false);
      assert.equal(denied.body.quote_hash,approval.binding.quote_hash);assert.equal(denied.body.request_key,approval.request_key);
      await db.query('UPDATE test_catalog SET price=35 WHERE business_id=101 AND id=11');
      const retry=await h.call(who,'confirm',approval);assert.equal(retry.body.order_created,false);assert.equal(h.calls,0);
      assert.deepEqual(await counts(),before);const fresh=await h.approve(who);assert.equal((await h.call(who,'confirm',fresh)).status,201);
    });
    await t.test('a canonical domain failure after order and stock writes rolls back to savepoint before closing the request',async()=>{
      const h=harness(),who=await worker(),approval=await h.approve(who),before=await counts();h.setBehavior('domain_failure');
      const denied=await h.call(who,'confirm',approval);
      assert.equal(denied.status,409);assert.equal(denied.body.order_created,false);assert.deepEqual(await counts(),before);
      h.setBehavior(null);const retry=await h.call(who,'confirm',approval);
      assert.equal(retry.status,409);assert.equal(retry.body.order_created,false);assert.equal(h.calls,1);
    });
    await t.test('an attribution storage failure rolls back every write and never asserts a definite result',async()=>{
      const h=harness(),who=await worker(),approval=await h.approve(who),before=await counts();
      await db.query(`CREATE FUNCTION test_reject_attribution() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN RAISE EXCEPTION 'Synthetic attribution store failure'; END $$;
        CREATE TRIGGER test_attr_failure BEFORE INSERT ON merchant_team_order_attribution
        FOR EACH ROW EXECUTE FUNCTION test_reject_attribution()`);
      try{
        const failed=await h.call(who,'confirm',approval);assert.equal(failed.status,503);
        assert.equal(Object.hasOwn(failed.body,'order_created'),false);assert.deepEqual(await counts(),before);
      }finally{await db.query('DROP TRIGGER test_attr_failure ON merchant_team_order_attribution')}
      const retry=await h.call(who,'confirm',approval);assert.equal(retry.status,201,JSON.stringify(retry.body));
      assert.equal((await counts()).orders-before.orders,1);
    });
    await t.test('expiry crossed during actual database work rolls back all created rows before a definitive refusal',async()=>{
      const h=harness(),who=await worker(),approval=await h.approve(who),before=await counts();
      await db.query("UPDATE merchant_team_order_confirmations SET expires_at=clock_timestamp()+INTERVAL '200 milliseconds' WHERE id=$1",[approval.challenge_id]);
      h.setBehavior('delay');const denied=await h.call(who,'confirm',approval);
      assert.equal(denied.status,409,JSON.stringify(denied.body));assert.equal(denied.body.code,'STAFF_APPROVAL_EXPIRED');
      assert.equal(denied.body.order_created,false);assert.deepEqual(await counts(),before);
      assert.equal((await h.call(who,'confirm',approval)).body.order_created,false);
    });
    await t.test('approval insert work cannot return an already expired challenge as a usable approval',async()=>{
      const h=harness(),who=await worker(),before=await counts();
      await db.query(`CREATE FUNCTION test_delay_approval() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN PERFORM pg_sleep(0.4); RETURN NEW; END $$;
        CREATE TRIGGER test_approval_delay BEFORE INSERT ON merchant_team_order_confirmations
        FOR EACH ROW EXECUTE FUNCTION test_delay_approval()`);
      try{
        const request={signed_quote:quote(who,{expiresIn:250}),request_key:'staff_'+crypto.randomBytes(20).toString('hex')};
        const result=await h.call(who,'approval',request);
        assert.equal(result.status,409,JSON.stringify(result.body));
        assert.equal(result.body.code,'STAFF_APPROVAL_EXPIRED');assert.equal(result.body.order_created,false);
        assert.equal(result.body.request_key,request.request_key);assert.equal(result.body.operator_id,who.operator);
        const stored=(await db.query('SELECT order_id,rejected_at FROM merchant_team_order_confirmations WHERE request_key_hash=$1',
          [crypto.createHash('sha256').update(request.request_key).digest('hex')])).rows[0];
        assert.equal(stored.order_id,null);assert.ok(stored.rejected_at);assert.deepEqual(await counts(),before);
      }finally{await db.query('DROP TRIGGER test_approval_delay ON merchant_team_order_confirmations')}
    });
    await t.test('an actual authorization row-lock wait cannot extend an expiring terminal session',async()=>{
      const h=harness(),who=await worker(),approval=await h.approve(who),before=await counts();
      await db.query("UPDATE merchant_team_terminal_sessions SET expires_at=clock_timestamp()+INTERVAL '250 milliseconds' WHERE id=$1",[who.session]);
      const blocker=await db.connect();let pending;
      try{
        await blocker.query('BEGIN');await blocker.query('SELECT id FROM merchant_team_operators WHERE id=$1 FOR UPDATE',[who.operator]);
        pending=h.call(who,'confirm',approval);
        const deadline=Date.now()+2000;let observed=false;
        while(Date.now()<deadline){
          const waits=await db.query(`SELECT COUNT(*)::int count FROM pg_stat_activity
            WHERE application_name=$1 AND wait_event_type='Lock'`,[appName]);
          if(waits.rows[0].count>0){observed=true;break}await sleep(10);
        }
        assert.equal(observed,true,'PostgreSQL must report an actual blocked request');
        await sleep(300);await blocker.query('COMMIT');
      }finally{await blocker.query('ROLLBACK').catch(()=>{});blocker.release()}
      const result=await pending;assert.equal(result.status,401,JSON.stringify(result.body));
      assert.equal(Object.hasOwn(result.body,'order_created'),false);assert.deepEqual(await counts(),before);assert.equal(h.calls,0);
    });
    await t.test('the attribution source is signed and cannot be substituted through an unsigned body field',async()=>{
      const h=harness(),who=await worker(),approval=await h.approve(who,quote(who,{source:'manual_counter'}));
      const result=await h.call(who,'confirm',{...approval,source:'voice'});assert.equal(result.status,201,JSON.stringify(result.body));
      const row=(await db.query('SELECT order_source FROM merchant_team_order_attribution WHERE order_id=$1',[result.body.order_id])).rows[0];
      assert.equal(row.order_source,'manual_counter');
    });
  }finally{
    if(db)await db.end();await admin.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);await admin.end();
  }
});
