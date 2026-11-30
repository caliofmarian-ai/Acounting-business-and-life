import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {readFileSync} from 'node:fs';
import {validateRuntimeSafety} from './runtime-safety.js';

export const NOTIFICATION_LOCALE_25_WAVE='notification_locale_25';
const LOCALES=['en-PH','fil-PH'];

export function assertNotificationLocale25Safety({base,env=process.env}){
  const runtime=validateRuntimeSafety(env);
  if(!runtime.previewService||runtime.appEnvironment!=='qa'||!/(?:^|_)(?:qa|test)$/.test(runtime.databaseName))
    throw new Error('Notification locale QA requires the isolated accounting-preview database.');
  let origin;try{origin=new URL(base)}catch{throw new Error('Notification locale QA requires loopback HTTP.');}
  if(origin.protocol!=='http:'||origin.hostname!=='127.0.0.1'||origin.username||origin.password||
    origin.pathname!=='/'||origin.search||origin.hash)throw new Error('Notification locale QA requires loopback HTTP.');
  if(String(env.AUTH_EMAIL_PROVIDER||'').toLowerCase()!=='disabled')throw new Error('Notification locale QA requires disabled external email.');
  return runtime;
}

export async function restoreNotificationLocale25({pool,accountId,preferredLocale}){
  if(!Number.isSafeInteger(accountId)||accountId<=0||!LOCALES.includes(preferredLocale))
    throw new Error('Notification locale QA restoration scope is invalid.');
  const restored=await pool.query(`UPDATE accounts SET preferred_locale=$1,updated_at=NOW()
    WHERE id=$2 AND account_mode='company_test' AND test_role='customer'
      AND preferred_locale=ANY($3::text[]) RETURNING preferred_locale`,[preferredLocale,accountId,LOCALES]);
  if(restored.rowCount!==1||restored.rows[0]?.preferred_locale!==preferredLocale)
    throw new Error('Notification locale QA preference restoration was not confirmed.');
}

export async function runNotificationLocale25Acceptance({pool,base,secret,env=process.env,aliases,helpers}){
  const runtime=assertNotificationLocale25Safety({base,env});
  if(String(process.env.AUTH_EMAIL_PROVIDER||'').toLowerCase()!=='disabled')
    throw new Error('Notification locale QA runtime email transport must be disabled.');
  if(String(secret||'').length<32||!aliases?.customer)
    throw new Error('Notification locale QA requires its existing customer identity and automation secret.');
  const db=await pool.query('SELECT current_database() AS name');
  if(db.rows[0]?.name!==runtime.databaseName)throw new Error('Notification locale QA database target mismatch.');
  const found=await pool.query(`SELECT id,preferred_locale,email_verified_at FROM accounts
    WHERE LOWER(email)=$1 AND account_mode='company_test' AND test_role='customer'`,[aliases.customer]);
  if(found.rowCount!==1||!found.rows[0].email_verified_at||!LOCALES.includes(found.rows[0].preferred_locale))
    throw new Error('Notification locale QA requires one existing verified customer with a supported saved locale.');
  const saved=found.rows[0],accountId=Number(saved.id);
  if(!Number.isSafeInteger(accountId)||accountId<=0)throw new Error('Notification locale QA account scope is invalid.');
  const {qaAccountSession,requestJson}=helpers;
  let session=null,checks=0,restored=false,loggedOut=false,failure=null;
  const equal=(actual,expected,label)=>{assert.deepEqual(actual,expected,'Notification locale QA: '+label);checks++};
  const context=async()=>{
    const account=await pool.query('SELECT active_role,identity_country_code,account_mode,test_role FROM accounts WHERE id=$1',[accountId]);
    const profiles=await pool.query('SELECT role,enabled,status,visibility FROM profiles WHERE account_id=$1 ORDER BY role',[accountId]);
    const business=await pool.query('SELECT role,business_id FROM account_business_preferences WHERE account_id=$1 ORDER BY role',[accountId]);
    const preferences=await pool.query('SELECT profile_role,category,in_app_enabled,email_enabled,push_enabled FROM notification_preferences WHERE account_id=$1 ORDER BY profile_role,category',[accountId]);
    return{account:account.rows,profiles:profiles.rows,business:business.rows,preferences:preferences.rows};
  };
  try{
    session=await qaAccountSession({pool,base,secret,email:aliases.customer,role:'customer',label:'Notification locale controlled customer'});
    equal(session.accountId,accountId,'existing authenticated account');
    const before=await context();
    const guest=await requestJson(base,'/api/notifications/locale',{method:'PUT',body:{locale:'fil-PH'}});
    equal(guest.status,401,'anonymous write denied');
    const guestRead=await requestJson(base,'/api/notifications/preferences');
    equal(guestRead.status,401,'anonymous preference read denied');
    for(const locale of ['fil-PH','en-PH','en-PH']){
      const changed=await requestJson(base,'/api/notifications/locale',{method:'PUT',token:session.token,body:{locale}});
      equal(changed.status,200,'authenticated locale write');
      equal(changed.json,{ok:true,preferred_locale:locale},'canonical acknowledgement');
      const read=await requestJson(base,'/api/notifications/preferences',{token:session.token});
      equal(read.status,200,'authenticated preference read');equal(read.json?.preferred_locale,locale,'API readback');
      const persisted=await pool.query('SELECT preferred_locale FROM accounts WHERE id=$1',[accountId]);
      equal(persisted.rows[0]?.preferred_locale,locale,'PostgreSQL saved locale');
    }
    equal(await context(),before,'account/profile/business/channel preferences unchanged');
    const asset=await fetch(base+'/notifications-ui.js',{cache:'no-store',signal:AbortSignal.timeout(20000)});
    equal(asset.status,200,'deployed client asset');
    const actual=crypto.createHash('sha256').update(Buffer.from(await asset.arrayBuffer())).digest('hex');
    const expected=crypto.createHash('sha256').update(readFileSync(new URL('./public/notifications-ui.js',import.meta.url))).digest('hex');
    equal(actual,expected,'served exact-head client bytes');
  }catch(error){failure=error;}
  finally{
    try{await restoreNotificationLocale25({pool,accountId,preferredLocale:saved.preferred_locale});restored=true}
    catch{failure=new Error('Notification locale QA preference restoration failed.');}
    if(session?.token){
      try{
        const logout=await requestJson(base,'/api/auth/logout',{method:'POST',token:session.token,body:{}});
        equal(logout.status,200,'own QA session logout');
        const revoked=await requestJson(base,'/api/notifications/preferences',{token:session.token});
        equal(revoked.status,401,'revoked QA session denied');loggedOut=true;
      }catch{failure=new Error('Notification locale QA session cleanup failed.');}
    }
  }
  if(failure)throw failure;
  return{status:'PASS',wave:NOTIFICATION_LOCALE_25_WAVE,checks,authenticated_http_postgresql:true,
    existing_company_test:true,preference_restored:restored,own_session_logged_out:loggedOut,
    external_messages_sent:false,physical_android:false,client_races:'separate exact-head Chrome and deferred-response tests'};
}
