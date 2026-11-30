/** #863 disposable PG16 staff-only terminal, NEVER use on Preview/Production. */
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import pg from 'pg';
import {signV2SessionToken} from '../auth-session-core.js';
import {ensureMerchantTeamSchema,addTeamOperator,stopTeamOperator} from '../merchant-team-operators.js';
import {
 ensureMerchantTeamTerminalSchema,issueMerchantTeamPairing,listPairingOperators,
 activateMerchantTeamTerminal,resolveMerchantTeamTerminal,endMerchantTeamTerminal,
 terminalCsrf,verifyTerminalCsrf
} from '../merchant-team-terminal-core.js';
const enabled=process.env.VOICE_ORDER_TEST_ISOLATED==='1'&&/\/abl_voice_ci$/.test(process.env.VOICE_ORDER_TEST_DB_URL||'');
const secret='CI-terminal-owner-independent-staff-key-at-least-24',pepper='CI-terminal-private-PIN-pepper-at-least-24';
const tokenSecret='CI-terminal-main-account-token-secret-at-least-24';

test('PostgreSQL: two staff use one Merchant without owner session; pairing cannot repeat; revocation is immediate',
 {skip:!enabled},async()=>{
 const db=new pg.Pool({connectionString:process.env.VOICE_ORDER_TEST_DB_URL,max:6});
 try{
  await db.query(`CREATE TABLE IF NOT EXISTS accounts(id BIGINT PRIMARY KEY);
    ALTER TABLE accounts ADD COLUMN IF NOT EXISTS auth_status TEXT NOT NULL DEFAULT 'active';
    CREATE TABLE IF NOT EXISTS businesses(id BIGINT PRIMARY KEY);
    CREATE TABLE IF NOT EXISTS profiles(account_id BIGINT NOT NULL REFERENCES accounts(id),role TEXT NOT NULL,enabled BOOLEAN NOT NULL DEFAULT TRUE,PRIMARY KEY(account_id,role));
    CREATE TABLE IF NOT EXISTS business_memberships(business_id BIGINT NOT NULL REFERENCES businesses(id),account_id BIGINT NOT NULL REFERENCES accounts(id),active BOOLEAN NOT NULL DEFAULT TRUE,membership_role TEXT NOT NULL,PRIMARY KEY(business_id,account_id));
    CREATE TABLE IF NOT EXISTS account_sessions(session_id TEXT PRIMARY KEY,account_id BIGINT NOT NULL REFERENCES accounts(id),revoked_at TIMESTAMPTZ,expires_at TIMESTAMPTZ NOT NULL,step_up_verified_at TIMESTAMPTZ);`);
  await db.query(`INSERT INTO accounts(id,auth_status) VALUES (331,'active') ON CONFLICT(id) DO NOTHING;
    INSERT INTO businesses(id) VALUES(881),(882) ON CONFLICT DO NOTHING;
    INSERT INTO profiles(account_id,role,enabled) VALUES(331,'merchant',TRUE) ON CONFLICT DO NOTHING;
    INSERT INTO business_memberships(business_id,account_id,membership_role,active)
      VALUES(881,331,'owner',TRUE),(882,331,'owner',TRUE) ON CONFLICT DO NOTHING;
    INSERT INTO account_sessions(session_id,account_id,expires_at,step_up_verified_at)
      VALUES('merchant-terminal-owner-ci',331,NOW()+INTERVAL '1 hour',NOW()) ON CONFLICT DO NOTHING;`);
  await ensureMerchantTeamSchema(db);await ensureMerchantTeamTerminalSchema(db);
  const ownerBearer=signV2SessionToken(tokenSecret,331,'merchant-terminal-owner-ci');
  const base={businessId:881,accountId:331,token:ownerBearer,tokenSecret,pepper,secret};
  const mother=await addTeamOperator(db,{...base,input:{name:'Mother',role:'order_operator',pin:'753921'}});
  const replacement=await addTeamOperator(db,{...base,input:{name:'Temporary helper',role:'temporary',pin:'649253',expiresAt:new Date(Date.now()+3600_000).toISOString()}});
  assert.notEqual(mother.id,replacement.id);
  const pair1=await issueMerchantTeamPairing(db,base),pair2=await issueMerchantTeamPairing(db,base);
  assert.notEqual(pair1.pair_code,pair2.pair_code);
  const options=await listPairingOperators(db,{code:pair1.pair_code,secret});
  assert.deepEqual(options.operators.map(o=>o.name),['Mother','Temporary helper']);
  await assert.rejects(activateMerchantTeamTerminal(db,{code:pair1.pair_code,operatorId:mother.id,pin:'999888',secret,pepper}),e=>e.code==='OPERATOR_PIN_REJECTED');
  const attempt=await db.query(`SELECT attempt_count FROM merchant_team_terminal_pairs WHERE pair_digest=$1`,
    [((await db.query('SELECT pair_digest FROM merchant_team_terminal_pairs ORDER BY issued_at,id LIMIT 1')).rows[0]).pair_digest]);
  assert.ok(attempt.rows.length>=1);
  const s1=await activateMerchantTeamTerminal(db,{code:pair1.pair_code,operatorId:mother.id,pin:'753921',secret,pepper});
  const s2=await activateMerchantTeamTerminal(db,{code:pair2.pair_code,operatorId:replacement.id,pin:'649253',secret,pepper});
  assert.notEqual(s1.token,s2.token);assert.notEqual(s1.operator_id,s2.operator_id);
  assert.equal((await resolveMerchantTeamTerminal(db,{token:s1.token,secret})).business_id,881);
  assert.equal((await resolveMerchantTeamTerminal(db,{token:s2.token,secret})).role,'temporary');
  assert.equal(verifyTerminalCsrf(secret,s1.token,terminalCsrf(secret,s1.token)),true);
  assert.equal(verifyTerminalCsrf(secret,s2.token,terminalCsrf(secret,s1.token)),false);
  await assert.rejects(resolveMerchantTeamTerminal(db,{token:s1.token,secret,permission:'money.write'}),e=>e.code==='OPERATOR_PERMISSION_DENIED');
  await assert.rejects(activateMerchantTeamTerminal(db,{code:pair1.pair_code,operatorId:mother.id,pin:'753921',secret,pepper}),e=>e.code==='OPERATOR_PAIR_INVALID');
  await stopTeamOperator(db,{...base,operatorId:mother.id});
  await assert.rejects(resolveMerchantTeamTerminal(db,{token:s1.token,secret}),e=>e.code==='OPERATOR_SESSION_REQUIRED');
  assert.deepEqual(await Promise.all([
    endMerchantTeamTerminal(db,{token:s1.token,secret}),
    endMerchantTeamTerminal(db,{token:s1.token,secret})
  ]),[{ended:true},{ended:true}],'disabled worker can hand over the browser; concurrent endings are idempotent');
  const endedMother=await db.query(`SELECT COUNT(*)::int count FROM merchant_team_events
    WHERE business_id=881 AND operator_id=$1 AND event_code='terminal.ended'`,[mother.id]);
  assert.equal(endedMother.rows[0].count,1,'only one ending event for the disabled token');
  assert.equal((await resolveMerchantTeamTerminal(db,{token:s2.token,secret})).operator_id,replacement.id);
  assert.deepEqual(await Promise.all([
    endMerchantTeamTerminal(db,{token:s2.token,secret}),
    endMerchantTeamTerminal(db,{token:s2.token,secret})
  ]),[{ended:true},{ended:true}]);
  await assert.rejects(resolveMerchantTeamTerminal(db,{token:s2.token,secret}),e=>e.code==='OPERATOR_SESSION_REQUIRED');
  const pair3=await issueMerchantTeamPairing(db,base);
  const s3=await activateMerchantTeamTerminal(db,{code:pair3.pair_code,operatorId:replacement.id,pin:'649253',secret,pepper});
  await db.query(`UPDATE merchant_team_terminal_sessions SET expires_at=NOW()-INTERVAL '1 second' WHERE id=$1`,[s3.session_id]);
  await assert.rejects(resolveMerchantTeamTerminal(db,{token:s3.token,secret}),e=>e.code==='OPERATOR_SESSION_REQUIRED');
  assert.deepEqual(await endMerchantTeamTerminal(db,{token:s3.token,secret}),{ended:true},'expired token can be ended');
  assert.deepEqual(await endMerchantTeamTerminal(db,{token:s3.token,secret}),{ended:true},'same expired token can retry safely');
  assert.deepEqual(await endMerchantTeamTerminal(db,{token:'x'.repeat(48),secret}),{ended:true},'missing token is indistinguishable');
  const endedReplacement=await db.query(`SELECT COUNT(*)::int count FROM merchant_team_events
    WHERE business_id=881 AND operator_id=$1 AND event_code='terminal.ended'`,[replacement.id]);
  assert.equal(endedReplacement.rows[0].count,2,'one event per actual token; no retry or missing-token events');

  const lockedPair=await issueMerchantTeamPairing(db,base);
  const deniedPins=await Promise.allSettled(Array.from({length:7},()=>activateMerchantTeamTerminal(db,{
    code:lockedPair.pair_code,operatorId:replacement.id,pin:'999888',secret,pepper})));
  assert.equal(deniedPins.filter(x=>x.status==='rejected'&&x.reason.code==='OPERATOR_PIN_REJECTED').length,5);
  assert.equal(deniedPins.filter(x=>x.status==='rejected'&&x.reason.code==='OPERATOR_PAIR_INVALID').length,2);
  await assert.rejects(activateMerchantTeamTerminal(db,{code:lockedPair.pair_code,operatorId:replacement.id,
    pin:'649253',secret,pepper}),e=>e.code==='OPERATOR_PAIR_INVALID','correct PIN cannot bypass a consumed attempt budget');
  const bounded=await db.query(`SELECT attempt_count,consumed_at FROM merchant_team_terminal_pairs WHERE consumed_at IS NULL
    AND business_id=881 AND owner_account_id=331`);
  assert.equal(bounded.rows.length,1);assert.equal(bounded.rows[0].attempt_count,5);
  const audit=await db.query(`SELECT event_code FROM merchant_team_events WHERE business_id=881 AND operator_id=$1 ORDER BY id`,[mother.id]);
  assert.ok(audit.rows.some(x=>x.event_code==='terminal.paired'));
  assert.ok(audit.rows.some(x=>x.event_code==='operator.disabled'));
 }finally{await db.end()}
});

async function withExpiryFixture(action){
 const admin=new pg.Pool({connectionString:process.env.VOICE_ORDER_TEST_DB_URL,max:2});
 const schema='terminal_expiry_'+crypto.randomUUID().replaceAll('-','');
 let db;
 try{
  await admin.query(`CREATE SCHEMA ${schema}`);
  db=new pg.Pool({connectionString:process.env.VOICE_ORDER_TEST_DB_URL,max:8,options:`-c search_path=${schema}`});
  await db.query(`CREATE TABLE accounts(id BIGINT PRIMARY KEY,auth_status TEXT NOT NULL DEFAULT 'active');
    CREATE TABLE businesses(id BIGINT PRIMARY KEY);
    CREATE TABLE profiles(account_id BIGINT NOT NULL REFERENCES accounts(id),role TEXT NOT NULL,enabled BOOLEAN NOT NULL DEFAULT TRUE,PRIMARY KEY(account_id,role));
    CREATE TABLE business_memberships(business_id BIGINT NOT NULL REFERENCES businesses(id),account_id BIGINT NOT NULL REFERENCES accounts(id),active BOOLEAN NOT NULL DEFAULT TRUE,membership_role TEXT NOT NULL,PRIMARY KEY(business_id,account_id));
    CREATE TABLE account_sessions(session_id TEXT PRIMARY KEY,account_id BIGINT NOT NULL REFERENCES accounts(id),revoked_at TIMESTAMPTZ,expires_at TIMESTAMPTZ NOT NULL,step_up_verified_at TIMESTAMPTZ);
    INSERT INTO accounts VALUES(331,'active');INSERT INTO businesses VALUES(881);
    INSERT INTO profiles VALUES(331,'merchant',TRUE);
    INSERT INTO business_memberships VALUES(881,331,TRUE,'owner');
    INSERT INTO account_sessions VALUES('terminal-expiry-ci',331,NULL,clock_timestamp()+INTERVAL '1 hour',clock_timestamp());`);
  await ensureMerchantTeamSchema(db);await ensureMerchantTeamTerminalSchema(db);
  const base={businessId:881,accountId:331,token:signV2SessionToken(tokenSecret,331,'terminal-expiry-ci'),tokenSecret,pepper,secret};
  const operator=await addTeamOperator(db,{...base,input:{name:'Expiry operator',role:'order_operator',pin:'753921'}});
  await action({db,base,operator,activate:code=>({code,operatorId:operator.id,pin:'753921',secret,pepper})});
 }finally{
  if(db)await db.end();
  await admin.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
  await admin.end();
 }
}

// Every query, clock and lock below is real PostgreSQL. The wrapper only keeps
// one identifiable worker connection so the observer can prove it was blocked.
async function acrossObservedLock(db,prepare,run){
 const blocker=await db.connect(),worker=await db.connect();
 let pending,committed=false;
 try{
  const workerPid=(await worker.query('SELECT pg_backend_pid() AS pid')).rows[0].pid;
  await blocker.query('BEGIN');
  const expiry=await prepare(blocker);
  const scoped={query:(...args)=>worker.query(...args),connect:async()=>({query:(...args)=>worker.query(...args),release(){}})};
  pending=run(scoped).then(value=>({value}),error=>({error}));
  let waiting=false;
  for(let attempt=0;attempt<100;attempt++){
   const activity=await db.query('SELECT wait_event_type FROM pg_stat_activity WHERE pid=$1',[workerPid]);
   if(activity.rows[0]?.wait_event_type==='Lock'){waiting=true;break}
   await new Promise(resolve=>setTimeout(resolve,5));
  }
  assert.equal(waiting,true,'the actual worker must be observed waiting for a PostgreSQL lock');
  await db.query('SELECT pg_sleep(GREATEST(0, EXTRACT(EPOCH FROM ($1::timestamptz-clock_timestamp())) + 0.03))',[expiry]);
  await blocker.query('COMMIT');committed=true;
  return await pending;
 }finally{
  if(!committed)await blocker.query('ROLLBACK');
  if(pending)await pending;
  blocker.release();worker.release();
 }
}

test('PostgreSQL: pairing expiry across observed pair and operator lock waits cannot mint a staff session',
 {skip:!enabled},async()=>withExpiryFixture(async({db,base,operator,activate})=>{
  for(const lock of ['pair','operator']){
   const pairing=await issueMerchantTeamPairing(db,base);
   const pairId=(await db.query(`SELECT id FROM merchant_team_terminal_pairs WHERE consumed_at IS NULL ORDER BY issued_at DESC LIMIT 1`)).rows[0].id;
   let expiry;
   if(lock==='operator')expiry=(await db.query(`UPDATE merchant_team_terminal_pairs SET expires_at=clock_timestamp()+INTERVAL '350 milliseconds'
     WHERE id=$1 RETURNING expires_at`,[pairId])).rows[0].expires_at;
   const outcome=await acrossObservedLock(db,async blocker=>{
    if(lock==='pair')return(await blocker.query(`UPDATE merchant_team_terminal_pairs
      SET expires_at=clock_timestamp()+INTERVAL '350 milliseconds' WHERE id=$1 RETURNING expires_at`,[pairId])).rows[0].expires_at;
    await blocker.query('SELECT id FROM merchant_team_operators WHERE id=$1 FOR UPDATE',[operator.id]);return expiry;
   },scoped=>activateMerchantTeamTerminal(scoped,activate(pairing.pair_code)));
   assert.equal(outcome.error?.code,'OPERATOR_PAIR_INVALID',lock+' wait crossed real expiry');
   const saved=await db.query('SELECT consumed_at,attempt_count FROM merchant_team_terminal_pairs WHERE id=$1',[pairId]);
   assert.equal(saved.rows[0].consumed_at,null);assert.equal(saved.rows[0].attempt_count,0);
   assert.equal((await db.query('SELECT COUNT(*)::int count FROM merchant_team_terminal_sessions')).rows[0].count,0);
  }
 }));

test('PostgreSQL: session and operator expiry after observed authorization locks reject private access',
 {skip:!enabled},async()=>withExpiryFixture(async({db,base,operator,activate})=>{
  for(const lock of ['session','operator']){
   const pairing=await issueMerchantTeamPairing(db,base);
   const session=await activateMerchantTeamTerminal(db,activate(pairing.pair_code));
   const outcome=await acrossObservedLock(db,async blocker=>{
    if(lock==='session')return(await blocker.query(`UPDATE merchant_team_terminal_sessions
      SET expires_at=clock_timestamp()+INTERVAL '350 milliseconds' WHERE id=$1 RETURNING expires_at`,[session.session_id])).rows[0].expires_at;
    return(await blocker.query(`UPDATE merchant_team_operators SET expires_at=clock_timestamp()+INTERVAL '350 milliseconds'
      WHERE id=$1 RETURNING expires_at`,[operator.id])).rows[0].expires_at;
   },scoped=>resolveMerchantTeamTerminal(scoped,{token:session.token,secret}));
   assert.equal(outcome.error?.code,'OPERATOR_SESSION_REQUIRED',lock+' expiry after real authorization wait');
   assert.equal(outcome.value,undefined,'no operator data returned after expiry');
  }
 }));

test('PostgreSQL: pairing expiry during a real session INSERT rolls the entire pairing transaction back',
 {skip:!enabled},async()=>withExpiryFixture(async({db,base,activate})=>{
  const pairing=await issueMerchantTeamPairing(db,base);
  await db.query(`CREATE FUNCTION delay_terminal_insert() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN PERFORM pg_sleep(0.35); RETURN NEW; END $$;
    CREATE TRIGGER terminal_insert_delay BEFORE INSERT ON merchant_team_terminal_sessions
      FOR EACH ROW EXECUTE FUNCTION delay_terminal_insert();
    UPDATE merchant_team_terminal_pairs SET expires_at=clock_timestamp()+INTERVAL '250 milliseconds';`);
  await assert.rejects(activateMerchantTeamTerminal(db,activate(pairing.pair_code)),error=>error.code==='OPERATOR_PAIR_INVALID');
  assert.equal((await db.query('SELECT COUNT(*)::int count FROM merchant_team_terminal_sessions')).rows[0].count,0);
  assert.equal((await db.query(`SELECT COUNT(*)::int count FROM merchant_team_events WHERE event_code='terminal.paired'`)).rows[0].count,0);
  assert.equal((await db.query('SELECT consumed_at FROM merchant_team_terminal_pairs')).rows[0].consumed_at,null);
 }));
