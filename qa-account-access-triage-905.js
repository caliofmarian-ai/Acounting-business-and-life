import crypto from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {isDeepStrictEqual} from 'node:util';
import {validateRuntimeSafety} from './runtime-safety.js';
import {ensureAccountAccessSchema} from './account-access-core.js';
import {verifyV2SessionTokenSignature} from './auth-session-core.js';
import {SESSION_COOKIE_NAME,CSRF_COOKIE_NAME,parseCookieHeader} from './session-cookie-core.js';

export const ACCOUNT_ACCESS_TRIAGE_905_WAVE='account_access_triage_905';
const API='/api/admin/account-access';
const positive=value=>Number.isSafeInteger(Number(value))&&Number(value)>0;
const uuid=value=>typeof value==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(value);
class QaCheckError extends Error {}
const check=(condition,message)=>{if(!condition)throw new QaCheckError('Account access QA: '+message);};
const same=isDeepStrictEqual;
const stamp=value=>value==null?null:new Date(value).toISOString();
const digest=value=>crypto.createHash('sha256').update(value).digest('hex');

function loopback(base){
  let url;try{url=new URL(base);}catch{}
  check(url?.protocol==='http:'&&url.hostname==='127.0.0.1'&&!url.username&&!url.password&&
    url.pathname==='/'&&!url.search&&!url.hash,'an exact internal loopback HTTP origin is required');
  return url.origin;
}

// The deployed wave has no production/disposable-runner override. Its dedicated
// delayed-body regression continues to use the existing disposable CI runner.
export function assertAccountAccess905Safety({base,env=process.env}={}){
  loopback(base);
  const runtime=validateRuntimeSafety(env);
  check(runtime.previewService&&runtime.appEnvironment==='qa'&&/(?:^|_)(?:qa|test)$/.test(runtime.databaseName),
    'only the isolated accounting-preview QA database is allowed');
  check(String(env.AUTH_EMAIL_PROVIDER||'').trim().toLowerCase()==='disabled','email transport must be disabled');
  check(env.ACCOUNT_ACCESS_PUBLIC_ENABLED!=='1','public account-access intake must remain disabled');
  return runtime;
}

async function databaseTarget(pool,name){
  const result=await pool.query('SELECT current_database() AS name');
  check(result.rows[0]?.name===name,'database pool does not match the approved isolated target');
}

export function accountAccess905Http(base){
  const origin=loopback(base);
  return async(path,{method='GET',token='',cookie='',csrf='',body,headers={}}={})=>{
    check(typeof path==='string'&&path.startsWith('/')&&!path.startsWith('//')&&!path.includes('\\'),
      'invalid local request path');
    const response=await fetch(origin+path,{method,redirect:'error',cache:'no-store',signal:AbortSignal.timeout(25000),
      headers:{Accept:'application/json',...(token?{Authorization:'Bearer '+token}:{}),
        ...(cookie?{Cookie:cookie}:{}),...(csrf?{'X-CSRF-Token':csrf}:{}),
        ...(body===undefined?{}:{'Content-Type':'application/json'}),...headers},
      ...(body===undefined?{}:{body:JSON.stringify(body)})});
    const bytes=Buffer.from(await response.arrayBuffer()),text=bytes.toString('utf8');
    let json=null;try{json=JSON.parse(text);}catch{}
    return{status:response.status,headers:response.headers,json,bytes,
      setCookies:response.headers.getSetCookie?.()||[]};
  };
}

async function controlledAccount(db,{email,accountId=null,lock=false}){
  const result=await db.query(`SELECT a.id,a.email,a.account_mode,a.test_role,a.auth_status,a.email_verified_at
    FROM accounts a JOIN profiles p ON p.account_id=a.id AND p.role='customer' AND p.enabled=TRUE AND p.status='active'
    WHERE LOWER(a.email)=$1 AND ($2::bigint IS NULL OR a.id=$2)
    ${lock?'FOR UPDATE OF a FOR SHARE OF p':''}`,[email,accountId]);
  const row=result.rows[0];
  check(result.rowCount===1&&positive(row?.id)&&Number(row.id)!==1&&row.account_mode==='company_test'&&
    row.test_role==='customer'&&row.auth_status==='active'&&row.email_verified_at,
    'a verified, active, classified company_test Customer identity is required');
  return Number(row.id);
}

function fixtureScope({marker,databaseName,accountId,email}){
  return{marker,databaseName,accountId:Number(accountId),email,
    caseEmail:'qa905-'+marker+'@example.invalid',displayName:'QA account access 905 '+marker,
    message:'Synthetic account-access acceptance only. Reference '+marker,
    reason:'sign_in',dedupeKey:digest('account-access-905:'+marker),
    assignmentReason:'QA account access 905 '+marker,staffNote:'Synthetic triage 905 '+marker,
    caseId:null,assignmentId:null,createdAt:null,effectiveFrom:null,effectiveUntil:null};
}

function validateScope(f){
  check(f&&uuid(f.marker)&&positive(f.accountId)&&Number(f.accountId)!==1&&
    typeof f.email==='string'&&f.email===f.email.trim().toLowerCase()&&
    /(?:^|_)(?:qa|test)$/.test(f.databaseName||''),'fixture cleanup scope is invalid');
  const expected=fixtureScope(f);
  for(const key of ['caseEmail','displayName','message','reason','dedupeKey','assignmentReason','staffNote'])
    check(f[key]===expected[key],'fixture cleanup marker does not prove ownership');
  check((f.caseId===null||positive(f.caseId))&&(f.assignmentId===null||positive(f.assignmentId)),
    'fixture cleanup IDs are invalid');
}

export async function createAccountAccess905Fixture({pool,base,env=process.env,email,accountId}={}){
  const runtime=assertAccountAccess905Safety({base,env});await databaseTarget(pool,runtime.databaseName);
  const fixture=fixtureScope({marker:crypto.randomUUID(),databaseName:runtime.databaseName,accountId,email});
  validateScope(fixture);
  const existing=await pool.query(`SELECT to_regclass('public.guest_account_access_requests') IS NOT NULL AS requests,
    to_regclass('public.guest_account_access_limits') IS NOT NULL AS limits`);
  fixture.schemaInitialized=!existing.rows[0]?.requests||!existing.rows[0]?.limits;
  // Intake-OFF startup deliberately need not create these tables. Only native,
  // additive schema is initialized here; no schema is dropped during cleanup.
  await ensureAccountAccessSchema(pool);
  const client=await pool.connect();
  let failed=false;
  try{
    await client.query('BEGIN');
    await client.query("SET LOCAL lock_timeout='5s'");
    await controlledAccount(client,{email,accountId,lock:true});
    const prior=await client.query('SELECT id FROM platform_admin_assignments WHERE account_id=$1 FOR UPDATE',[accountId]);
    check(prior.rowCount===0,'the controlled Customer already has an admin assignment');
    // The account row lock also serializes new FK-backed assignment inserts.
    // No existing staff assignment or grant is edited or restored.
    const assignment=await client.query(`INSERT INTO platform_admin_assignments
      (account_id,admin_role,authority_rank,country_code,territory_id,status,assigned_by_account_id,effective_until,reason)
      VALUES($1,'territory_admin','specialist','PH',NULL,'active',$1,NOW()+INTERVAL '15 minutes',$2)
      RETURNING id,effective_from,effective_until`,[accountId,fixture.assignmentReason]);
    check(assignment.rowCount===1,'temporary assignment creation was not confirmed');
    fixture.assignmentId=Number(assignment.rows[0].id);
    fixture.effectiveFrom=stamp(assignment.rows[0].effective_from);fixture.effectiveUntil=stamp(assignment.rows[0].effective_until);
    const grant=await client.query(`INSERT INTO admin_permission_grants
      (assignment_id,permission_code,status,granted_by_account_id,effective_from,effective_until,reason)
      VALUES($1,'support.manage','active',$2,$3,$4,$5) RETURNING assignment_id`,
    [fixture.assignmentId,accountId,fixture.effectiveFrom,fixture.effectiveUntil,fixture.assignmentReason]);
    check(grant.rowCount===1,'temporary support grant creation was not confirmed');
    const request=await client.query(`INSERT INTO guest_account_access_requests
      (contact_email,display_name,reason,message,dedupe_key) VALUES($1,$2,$3,$4,$5) RETURNING id,created_at`,
    [fixture.caseEmail,fixture.displayName,fixture.reason,fixture.message,fixture.dedupeKey]);
    check(request.rowCount===1,'synthetic case creation was not confirmed');
    fixture.caseId=Number(request.rows[0].id);fixture.createdAt=stamp(request.rows[0].created_at);
    await client.query('COMMIT');
  }catch{failed=true;await client.query('ROLLBACK').catch(()=>{});}
  finally{client.release();}
  if(failed){
    // Discover the UUID marker after an uncertain COMMIT acknowledgement. An
    // exception is never used as evidence that the database did not commit.
    try{await cleanupAccountAccess905Fixture({pool,base,env,fixture,allowAbsent:true});}
    catch{throw new Error('Account access QA: setup failed and exact fixture cleanup was not confirmed');}
    throw new Error('Account access QA: controlled fixture setup failed');
  }
  return fixture;
}

function ownedAudit(row,f){
  if(Number(row.actor_account_id)!==f.accountId||Number(row.assignment_id)!==f.assignmentId||
    row.permission_code!=='support.manage'||row.country_code!=='PH'||row.territory_id!==null||
    row.target_type!=='guest_account_access'||row.reason!==''||row.correlation_id!=='')return false;
  if(row.event_code==='account_access_queue_read')return row.target_id==='queue'&&row.before_json===null&&row.after_json===null;
  if(row.event_code==='account_access_request_read')return row.target_id===String(f.caseId)&&row.before_json===null&&row.after_json===null;
  return row.event_code==='account_access_request_triaged'&&row.target_id===String(f.caseId)&&
    same(row.before_json,{status:'new',revision:1})&&same(row.after_json,{status:'reviewing',revision:2});
}

export async function cleanupAccountAccess905Fixture({pool,base,env=process.env,fixture:f,allowAbsent=false}={}){
  validateScope(f);
  const runtime=assertAccountAccess905Safety({base,env});
  check(runtime.databaseName===f.databaseName,'fixture cleanup database classification changed');
  await databaseTarget(pool,f.databaseName);
  const client=await pool.connect();
  try{
    await client.query('BEGIN');
    await client.query("SET LOCAL lock_timeout='5s'");
    await controlledAccount(client,{email:f.email,accountId:f.accountId,lock:true});
    const assignments=await client.query(`SELECT * FROM platform_admin_assignments
      WHERE (account_id=$1 AND reason=$2) OR id=$3 FOR UPDATE`,[f.accountId,f.assignmentReason,f.assignmentId]);
    const cases=await client.query(`SELECT * FROM guest_account_access_requests
      WHERE dedupe_key=$1 OR id=$2 FOR UPDATE`,[f.dedupeKey,f.caseId]);
    if(allowAbsent&&assignments.rowCount===0&&cases.rowCount===0){
      await client.query('COMMIT');return;
    }
    check(assignments.rowCount===1&&cases.rowCount===1,'fixture cleanup is missing an exact owned case or assignment');
    const assignment=assignments.rows[0],request=cases.rows[0];
    check((f.assignmentId===null||Number(assignment.id)===f.assignmentId)&&Number(assignment.account_id)===f.accountId&&
      assignment.reason===f.assignmentReason&&assignment.admin_role==='territory_admin'&&assignment.authority_rank==='specialist'&&
      assignment.country_code==='PH'&&assignment.territory_id===null&&assignment.status==='active'&&
      Number(assignment.assigned_by_account_id)===f.accountId&&
      (f.effectiveFrom===null||stamp(assignment.effective_from)===f.effectiveFrom)&&
      (f.effectiveUntil===null||stamp(assignment.effective_until)===f.effectiveUntil)&&
      new Date(assignment.effective_until)-new Date(assignment.effective_from)===15*60*1000,
      'fixture cleanup assignment ownership mismatch');
    check((f.caseId===null||Number(request.id)===f.caseId)&&request.dedupe_key===f.dedupeKey&&
      request.contact_email===f.caseEmail&&request.display_name===f.displayName&&request.reason===f.reason&&request.message===f.message&&
      (f.createdAt===null||stamp(request.created_at)===f.createdAt)&&
      ((request.status==='new'&&Number(request.revision)===1&&request.staff_note==='')||
       (request.status==='reviewing'&&Number(request.revision)===2&&request.staff_note===f.staffNote)),
      'fixture cleanup case ownership or revision mismatch');
    const scope={...f,assignmentId:Number(assignment.id),caseId:Number(request.id)};
    const grants=await client.query('SELECT * FROM admin_permission_grants WHERE assignment_id=$1 FOR UPDATE',[scope.assignmentId]);
    check(grants.rowCount===1&&grants.rows.every(g=>g.permission_code==='support.manage'&&['active','revoked'].includes(g.status)&&
      Number(g.granted_by_account_id)===f.accountId&&g.reason===f.assignmentReason&&
      stamp(g.effective_from)===stamp(assignment.effective_from)&&stamp(g.effective_until)===stamp(assignment.effective_until)),
      'fixture cleanup found an unexpected or changed permission grant');
    const functions=await client.query('SELECT function_code FROM admin_function_assignments WHERE assignment_id=$1 FOR UPDATE',[scope.assignmentId]);
    check(functions.rowCount===0,'fixture cleanup found an unexpected function assignment');
    const audits=await client.query(`SELECT * FROM admin_audit_events WHERE assignment_id=$1
      OR (target_type='guest_account_access' AND target_id=$2) FOR UPDATE`,[scope.assignmentId,String(scope.caseId)]);
    check(audits.rows.every(row=>ownedAudit(row,scope)),'fixture cleanup audit ownership mismatch');
    for(const event of ['account_access_queue_read','account_access_request_read','account_access_request_triaged'])
      check(audits.rows.filter(row=>row.event_code===event).length<=1,'fixture cleanup found unexpected repeated audit evidence');
    check(audits.rows.filter(row=>row.event_code==='account_access_request_triaged').length===Number(request.revision)-1,
      'fixture cleanup triage revision and audit do not agree');
    // Validate every row before the first DELETE. FK locks prevent new grants
    // or assignment-owned audits entering midway through the cleanup.
    const removedAudits=await client.query('DELETE FROM admin_audit_events WHERE id=ANY($1::bigint[]) RETURNING id',[audits.rows.map(row=>row.id)]);
    check(removedAudits.rowCount===audits.rowCount,'fixture audit cleanup was not confirmed');
    const removedGrant=await client.query("DELETE FROM admin_permission_grants WHERE assignment_id=$1 AND permission_code='support.manage' RETURNING assignment_id",[scope.assignmentId]);
    check(removedGrant.rowCount===1,'fixture grant cleanup was not confirmed');
    const removedCase=await client.query('DELETE FROM guest_account_access_requests WHERE id=$1 AND dedupe_key=$2 RETURNING id',[scope.caseId,f.dedupeKey]);
    check(removedCase.rowCount===1,'fixture case cleanup was not confirmed');
    const removedAssignment=await client.query('DELETE FROM platform_admin_assignments WHERE id=$1 AND account_id=$2 AND reason=$3 RETURNING id',
      [scope.assignmentId,f.accountId,f.assignmentReason]);
    check(removedAssignment.rowCount===1,'fixture assignment cleanup was not confirmed');
    const left=await client.query(`SELECT
      (SELECT COUNT(*)::int FROM guest_account_access_requests WHERE id=$1 OR dedupe_key=$2) AS cases,
      (SELECT COUNT(*)::int FROM platform_admin_assignments WHERE id=$3 OR (account_id=$4 AND reason=$5)) AS assignments,
      (SELECT COUNT(*)::int FROM admin_permission_grants WHERE assignment_id=$3) AS grants,
      (SELECT COUNT(*)::int FROM admin_audit_events WHERE assignment_id=$3
        OR (target_type='guest_account_access' AND target_id=$6)) AS audits`,
    [scope.caseId,f.dedupeKey,scope.assignmentId,f.accountId,f.assignmentReason,String(scope.caseId)]);
    check(left.rowCount===1&&Object.values(left.rows[0]).every(value=>Number(value)===0),'fixture cleanup left owned records');
    await client.query('COMMIT');
  }catch(error){await client.query('ROLLBACK').catch(()=>{});throw error;}
  finally{client.release();}
}

async function snapshot(pool,f){
  const request=await pool.query('SELECT status,revision,staff_note,updated_at FROM guest_account_access_requests WHERE id=$1',[f.caseId]);
  check(request.rowCount===1,'the synthetic case is missing');
  const audits=await pool.query('SELECT id,event_code,before_json,after_json FROM admin_audit_events WHERE assignment_id=$1 ORDER BY id',[f.assignmentId]);
  return{request:request.rows[0],audits:audits.rows};
}

export async function runAccountAccessTriage905Acceptance({pool,base,secret,env=process.env,aliases,helpers}={}){
  const runtime=assertAccountAccess905Safety({base,env});
  const actual=assertAccountAccess905Safety({base,env:process.env});
  check(runtime.databaseName===actual.databaseName,'runtime and wave database targets disagree');
  check(typeof secret==='string'&&secret.length>=32&&secret===process.env.QA_AUTOMATION_SECRET,
    'the canonical dedicated QA automation secret is required');
  await databaseTarget(pool,runtime.databaseName);
  const email=String(aliases?.customer||'').trim().toLowerCase();
  const accountId=await controlledAccount(pool,{email});
  const assigned=await pool.query('SELECT id FROM platform_admin_assignments WHERE account_id=$1',[accountId]);
  check(assigned.rowCount===0,'the controlled Customer already has an admin assignment');
  const baseline=await pool.query('SELECT session_id FROM account_sessions WHERE account_id=$1',[accountId]);
  const previousSessions=new Set(baseline.rows.map(row=>row.session_id)),sessions=[];
  const http=accountAccess905Http(base),results=[];
  let fixture=null,failures=[],credentialsStarted=false,fixturesRemoved=false,sessionsRevoked=false,schemaInitialized=false;
  const passed=name=>results.push(name);
  const safeResponse=(response,status,code)=>{
    check(response.status===status,'unexpected native HTTP response');
    if(code)check(response.json?.code===code,'unexpected native denial code');
    check(/\bno-store\b/i.test(response.headers.get('cache-control')||''),'private response is missing no-store');
  };
  const remember=(token,transport,cookie='',csrf='')=>{
    const parsed=verifyV2SessionTokenSignature(process.env.TOKEN_SECRET,token);
    check(parsed?.accountId===accountId&&!previousSessions.has(parsed.sessionId)&&!sessions.some(s=>s.id===parsed.sessionId),
      'native login did not establish a new controlled session');
    const session={id:parsed.sessionId,token,transport,cookie,csrf};sessions.push(session);return session;
  };
  try{
    const revision=String(env.RAILWAY_GIT_COMMIT_SHA||env.GITHUB_SHA||'');
    check(/^[a-f0-9]{40}$/i.test(revision),'an exact deployed source revision is required');
    const health=await http('/health');
    check(health.status===200&&health.json?.ok===true&&health.json?.db===true&&
      health.json?.deployment?.environment==='qa'&&health.json?.deployment?.revision===revision.slice(0,12),
      'deployed health/environment/revision does not match the wave source');
    const availability=await http('/help/account-access/status.json');
    safeResponse(availability,200);check(availability.json?.available===false,'public intake must remain OFF');
    const asset=await http('/account-access-assets/staff.js');
    safeResponse(asset,200);
    check(asset.bytes.equals(await readFile(new URL('./public/account-access/staff.js',import.meta.url))),
      'deployed staff asset does not match the exact source');passed('deployed_revision_asset_and_intake_off');
    safeResponse(await http(API),401,'ACCOUNT_ACCESS_AUTH_REQUIRED');passed('anonymous_staff_denied');

    credentialsStarted=true;
    const login=await helpers.qaAccountSession({pool,base,secret,email,role:'customer',label:'Account access 905 QA'});
    remember(login.token,'bearer');
    check(login.accountId===accountId&&login.alreadyVerified===true&&login.emailDelivery==='already_verified',
      'native QA login did not retain its verified controlled identity');
    const browserLogin=await http('/api/auth/login',{method:'POST',body:{email,password:login.password}});
    safeResponse(browserLogin,200);
    const sessionCookie=browserLogin.setCookies.find(value=>value.startsWith(SESSION_COOKIE_NAME+'='));
    const csrfCookie=browserLogin.setCookies.find(value=>value.startsWith(CSRF_COOKIE_NAME+'='));
    check(sessionCookie&&csrfCookie,'native browser login did not issue both cookies');
    const cookie=[sessionCookie,csrfCookie].map(value=>value.split(';',1)[0]).join('; '),values=parseCookieHeader(cookie);
    const browser=remember(values[SESSION_COOKIE_NAME],'cookie',cookie,values[CSRF_COOKIE_NAME]);
    check(/;\s*HttpOnly\b/i.test(sessionCookie)&&/;\s*Secure\b/i.test(sessionCookie)&&/;\s*Path=\//i.test(sessionCookie)&&
      /;\s*SameSite=Lax\b/i.test(sessionCookie)&&/;\s*Secure\b/i.test(csrfCookie)&&
      !browserLogin.json?.token&&browserLogin.json?.auth_transport==='cookie','native cookie transport contract changed');
    const staff=(path,options={})=>http(path,{cookie:browser.cookie,csrf:browser.csrf,...options});
    const identity=await staff('/api/me');
    safeResponse(identity,200);check(Number(identity.json?.account?.id)===accountId&&
      identity.json.account.account_mode==='company_test'&&identity.json.account.test_role==='customer',
      'cookie identity is not the controlled account');
    safeResponse(await staff(API),403,'ACCOUNT_ACCESS_FORBIDDEN');passed('native_cookie_identity_and_pregrant_denial');

    fixture=await createAccountAccess905Fixture({pool,base,env,email,accountId});schemaInitialized=fixture.schemaInitialized;
    safeResponse(await staff('/admin/account-access'),200);
    const queue=await staff(API);safeResponse(queue,200);
    check(queue.json?.items?.some(row=>Number(row.id)===fixture.caseId)&&
      queue.json.items.every(row=>!('contact_email' in row)&&!('message' in row)&&!('staff_note' in row)),
      'staff queue did not preserve metadata-only projection');
    const detail=await staff(API+'/'+fixture.caseId);safeResponse(detail,200);
    check(detail.json?.contact_email===fixture.caseEmail&&detail.json?.message===fixture.message&&detail.json?.revision===1,
      'authorized synthetic case read failed');
    const before=await snapshot(pool,fixture);
    check(before.audits.length===2&&before.audits.every(row=>row.before_json===null&&row.after_json===null),
      'private reads must produce exactly their content-free audit events');passed('authorized_case_page_queue_detail_and_private_audit');
    const input={status:'reviewing',revision:1,note:fixture.staffNote};
    safeResponse(await staff(API+'/'+fixture.caseId+'/triage',{method:'POST',csrf:'',body:input}),403,'CSRF_VALIDATION_FAILED');
    check(same(await snapshot(pool,fixture),before),'CSRF denial changed the case or audit');passed('missing_csrf_denied_without_mutation');
    const triage=await staff(API+'/'+fixture.caseId+'/triage',{method:'POST',body:input});safeResponse(triage,200);
    check(Number(triage.json?.id)===fixture.caseId&&triage.json?.status==='reviewing'&&triage.json?.revision===2,
      'authorized triage did not return the one committed revision');
    const after=await snapshot(pool,fixture);
    check(after.request.status==='reviewing'&&Number(after.request.revision)===2&&after.request.staff_note===fixture.staffNote&&
      after.audits.length===3&&after.audits.filter(row=>row.event_code==='account_access_request_triaged').length===1,
      'authorized triage did not create exactly one mutation and audit');passed('authorized_triage_committed_once');
    safeResponse(await staff(API+'/'+fixture.caseId+'/triage',{method:'POST',body:input}),409,'ACCOUNT_ACCESS_CHANGED');
    check(same(await snapshot(pool,fixture),after),'stale revision denial changed the case or audit');passed('stale_revision_denied_without_mutation');
    const revoked=await pool.query(`UPDATE admin_permission_grants SET status='revoked',updated_at=NOW()
      WHERE assignment_id=$1 AND permission_code='support.manage' AND status='active' AND reason=$2
        AND granted_by_account_id=$3 AND effective_until=$4 RETURNING assignment_id`,
    [fixture.assignmentId,fixture.assignmentReason,accountId,fixture.effectiveUntil]);
    check(revoked.rowCount===1,'owned support grant revocation was not confirmed');
    safeResponse(await staff(API+'/'+fixture.caseId),403,'ACCOUNT_ACCESS_FORBIDDEN');
    safeResponse(await staff(API+'/'+fixture.caseId+'/triage',{method:'POST',body:{status:'closed',revision:2,note:''}}),403,'ACCOUNT_ACCESS_FORBIDDEN');
    check(same(await snapshot(pool,fixture),after),'revoked permission changed status, revision, note, timestamp or audit');
    passed('revoked_native_permission_denied_without_case_or_audit_mutation');
    const end=await http('/health');
    check(end.status===200&&end.json?.ok===true&&end.json?.db===true&&end.json?.deployment?.environment==='qa'&&
      end.json?.deployment?.revision===revision.slice(0,12),
      'deployed revision changed during acceptance');passed('deployed_revision_stable');
  }catch(error){failures.push(error instanceof QaCheckError?error:new Error('Account access QA acceptance did not complete'));}
  finally{
    if(fixture){try{await cleanupAccountAccess905Fixture({pool,base,env,fixture});fixturesRemoved=true;}
      catch{failures.push(new Error('Account access QA exact fixture cleanup was not confirmed'));}}
    // Only signed session IDs returned by these two logins are owned. Native
    // login currently does not persist User-Agent; never infer ownership of an
    // unacknowledged session from a time window or an account-wide difference.
    for(const session of sessions){
      try{
        const logout=await http('/api/auth/logout',{method:'POST',body:{},
          ...(session.transport==='cookie'?{cookie:session.cookie}:{token:session.token})});
        check(logout.status===200&&logout.json?.ok===true,'native logout was not confirmed');
        const row=await pool.query('SELECT account_id,revoked_at FROM account_sessions WHERE session_id=$1',[session.id]);
        check(row.rowCount===1&&Number(row.rows[0].account_id)===accountId&&row.rows[0].revoked_at,
          'owned native session revocation was not confirmed');
      }catch{failures.push(new Error('Account access QA owned session logout was not confirmed'));}
    }
    if(credentialsStarted){
      try{
        const current=await pool.query('SELECT session_id,revoked_at FROM account_sessions WHERE account_id=$1',[accountId]);
        check(current.rows.every(row=>previousSessions.has(row.session_id)||
          sessions.some(session=>session.id===row.session_id)&&row.revoked_at),
          'an unacknowledged or concurrent session requires review; no unowned session was revoked');
        sessionsRevoked=sessions.length===2&&sessions.every(session=>current.rows.some(row=>row.session_id===session.id&&row.revoked_at));
      }catch{failures.push(new Error('Account access QA session ownership/cleanup was not confirmed'));}
    }
  }
  if(failures.length)throw new AggregateError(failures,'Account access QA failed: '+failures.map(error=>error.message).join('; '));
  check(fixturesRemoved&&sessionsRevoked,'fixture/session cleanup did not complete');
  return{status:'PASS',wave:ACCOUNT_ACCESS_TRIAGE_905_WAVE,checks:results.length,checks_passed:results,
    public_intake_enabled:false,native_cookie_auth:true,fixtures_removed:true,sessions_revoked:2,
    additive_schema_initialized:schemaInitialized,delayed_body_parser_admission:'covered_by_disposable_http_ci_only'};
}
