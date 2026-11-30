// Shipped UI + canonical cookie sessions + full gateway + disposable PostgreSQL.
// Only response timing/failures are synthetic; successful preference writes are real.
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {mkdirSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import pg from 'pg';
import {recordCompanyTestEligibilityExemption} from '../account-safety-eligibility-core.js';

const viewport={width:390,height:844};
const revision=process.env.NOTIFICATION_LOCALE_BROWSER_REVISION||'';
if(process.env.NODE_ENV!=='test'||process.env.APP_ENV!=='test'
  ||process.env.PGDATABASE!=='abl_notification_locale_ci'||process.env.PGHOST!=='127.0.0.1'
  ||process.env.RAILWAY_SERVICE_NAME!=='accounting-notification-locale-ci'
  ||process.env.DATABASE_URL||process.env.PAYMONGO_LIVE_ENABLED!=='false'
  ||process.env.AUTH_EMAIL_PROVIDER!=='disabled'
  ||Object.entries(process.env).some(([key,value])=>/^(?:RESEND_API_KEY|PAYMONGO_SECRET_KEY|(?:WEB_PUSH_)?VAPID_(?:PUBLIC|PRIVATE)_KEY)/.test(key)&&value)
  ||!/^[a-f0-9]{40}$/i.test(revision)||process.env.RAILWAY_GIT_COMMIT_SHA!==revision)
  throw new Error('Locale browser acceptance requires its disposable loopback database, exact revision and disabled external transports.');

const pool=new pg.Pool();
const client=await pool.connect();
try{
  assert.equal(client.connection.stream.remoteAddress,'127.0.0.1');
  assert.equal((await client.query('SELECT current_database() name')).rows[0].name,'abl_notification_locale_ci');
}finally{client.release()}
const {chromium}=await import(process.env.NOTIFICATION_LOCALE_BROWSER_MODULE||'playwright');
const evidence=process.env.NOTIFICATION_LOCALE_BROWSER_EVIDENCE_DIR;
if(evidence)mkdirSync(evidence,{recursive:true});
const temp=mkdtempSync(join(tmpdir(),'notification-locale-25-tls-'));
execFileSync('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-keyout',join(temp,'key.pem'),
  '-out',join(temp,'cert.pem'),'-days','1','-subj','/CN=localhost'],{stdio:'ignore'});
const edge=https.createServer({key:readFileSync(join(temp,'key.pem')),cert:readFileSync(join(temp,'cert.pem'))},(req,res)=>{
  const upstream=http.request({hostname:'127.0.0.1',port:3000,path:req.url,method:req.method,
    headers:{...req.headers,'x-forwarded-proto':'https'}},response=>{res.writeHead(response.statusCode,response.headers);response.pipe(res)});
  upstream.on('error',()=>{if(!res.headersSent)res.writeHead(502);res.end()});req.pipe(upstream);
});
await new Promise(resolve=>edge.listen(0,'127.0.0.1',resolve));
const origin='https://127.0.0.1:'+edge.address().port;
const localePath=origin+'/api/notifications/locale',prefsPath=origin+'/api/notifications/preferences';
const marker=crypto.randomBytes(6).toString('hex'),password=crypto.randomBytes(24).toString('base64url');
const salt=crypto.randomBytes(16).toString('hex'),hash=crypto.scryptSync(password,salt,64).toString('hex');
const sourceHash=crypto.createHash('sha256').update(readFileSync(new URL('../public/notifications-ui.js',import.meta.url))).digest('hex');
const checks=[],pageErrors=[],releases=[],actors=[];
let browser,page;

function deferred(){let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no});return{promise,resolve,reject}}
async function bounded(promise,label){let timer;try{return await Promise.race([promise,new Promise((_,reject)=>{
  timer=setTimeout(()=>reject(new Error('Timed out: '+label)),15000);
})])}finally{clearTimeout(timer)}}
async function frames(){await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))))}
async function createActor(label){
  const email='browser25-'+marker+'-'+label+'@example.test';
  const row=await pool.query(`INSERT INTO accounts(display_name,email,password_salt,password_hash,
    auth_status,email_verified_at,active_role,account_mode,test_role,identity_country_code,preferred_locale)
    VALUES($1,$2,$3,$4,'active',NOW(),'customer','company_test','customer','PH','en-PH') RETURNING id`,
  ['Synthetic locale '+label,email,salt,hash]);
  const actor={id:Number(row.rows[0].id),label,email};actors.push(actor);
  await recordCompanyTestEligibilityExemption(pool,{accountId:actor.id,source:'disposable_browser_25'});
  await pool.query("INSERT INTO profiles(account_id,role,enabled,status,visibility) VALUES($1,'customer',TRUE,'active','private')",[actor.id]);
  await pool.query(`INSERT INTO notification_preferences(account_id,profile_role,category,in_app_enabled,email_enabled,push_enabled)
    VALUES($1,'customer','operational',TRUE,FALSE,FALSE)`,[actor.id]);
  return actor;
}
async function login(context,actor){
  const response=await context.request.post(origin+'/api/auth/login',{data:{email:actor.email,password}});
  assert.equal(response.status(),200,'Canonical login: '+actor.label);
  assert.equal((await response.json()).token,undefined,'Browser login does not expose a bearer token');
  const cookies=await context.cookies(origin),session=cookies.find(cookie=>cookie.name==='__Host-abl_session');
  assert.ok(session?.httpOnly&&session?.secure);
  assert.ok(cookies.some(cookie=>cookie.name==='__Host-abl_csrf'));
}
async function logout(context){
  const csrf=(await context.cookies(origin)).find(cookie=>cookie.name==='__Host-abl_csrf')?.value;
  const response=await context.request.post(origin+'/api/auth/logout',{data:{},headers:{'X-CSRF-Token':csrf||''}});
  assert.equal(response.status(),200,'Only the synthetic current session is logged out');
}
async function saved(actor){return(await pool.query('SELECT preferred_locale FROM accounts WHERE id=$1',[actor.id])).rows[0].preferred_locale}
async function contextSnapshot(actor){
  const account=await pool.query('SELECT active_role,identity_country_code,account_mode,test_role FROM accounts WHERE id=$1',[actor.id]);
  const profiles=await pool.query('SELECT role,enabled,status,visibility FROM profiles WHERE account_id=$1 ORDER BY role',[actor.id]);
  const businesses=await pool.query('SELECT role,business_id FROM account_business_preferences WHERE account_id=$1 ORDER BY role',[actor.id]);
  const preferences=await pool.query('SELECT profile_role,category,in_app_enabled,email_enabled,push_enabled FROM notification_preferences WHERE account_id=$1 ORDER BY profile_role,category',[actor.id]);
  return{account:account.rows,profiles:profiles.rows,businesses:businesses.rows,preferences:preferences.rows};
}
async function dismissGuide(){
  const overlay=page.locator('#guidedOnboardingOverlay');
  await overlay.waitFor({state:'attached',timeout:3000}).catch(()=>{});
  if(!await overlay.count())return;
  const language=overlay.locator('[data-guide-locale="en-PH"]');
  if(await language.count()){
    await language.click();await overlay.locator('.guidedLanguageCoach').waitFor({state:'detached'});
  }
  const pause=overlay.locator('[data-guide-pause]');
  if(await pause.count()){await pause.click();await overlay.waitFor({state:'detached'})}
  else if(await overlay.count())throw new Error('Onboarding must be paused through its normal action');
}
async function languageOpen(){
  await page.locator('#notificationSettings').waitFor({state:'visible'});
  const details=page.locator('#notificationSettings details').filter({has:page.locator('#notificationLocale')});
  if(!await details.evaluate(element=>element.open))await details.locator('summary').click();
  await page.locator('#notificationLocale').waitFor({state:'visible'});
}
async function openLanguage(){
  await page.locator('#accountAvatarButton').click();
  await page.locator('#accountHomeSettings').click();
  // Reopening keeps the prior settings DOM visible during its new read. Wait
  // for this read/render before clicking its fresh, initially closed accordion;
  // otherwise an old accordion click can be replaced by the arriving snapshot.
  const refreshed=page.waitForResponse(response=>response.url()===prefsPath&&response.request().method()==='GET');
  await page.locator('#accountNotifications').click();
  const response=await refreshed;assert.equal(response.status(),200,'Reopened settings reads current preferences');
  await response.finished();
  await page.waitForFunction(()=>{
    const body=document.getElementById('notificationBody');
    return body&&body.getAttribute('aria-busy')!=='true'&&body.querySelector('#notificationLocale');
  });
  await languageOpen();
}
async function choose(locale){await languageOpen();await page.locator('#notificationLocale').selectOption(locale)}
async function confirmed(actor,locale){
  await page.waitForFunction(expected=>{
    const select=document.getElementById('notificationLocale');
    return select?.value===expected&&select.getAttribute('aria-busy')==='false'
      &&document.getElementById('notificationLocaleStatus')?.textContent==='';
  },locale);
  assert.equal(await saved(actor),locale,'Confirmed selection matches real PostgreSQL');
}
async function noOverflow(label){
  const sizes=await page.evaluate(()=>{const panel=document.querySelector('.notificationSheet');return{
    viewport:innerWidth,document:document.documentElement.scrollWidth,
    panel:panel?{content:panel.scrollWidth,width:panel.clientWidth,right:panel.getBoundingClientRect().right}:null};});
  assert.ok(sizes.document<=sizes.viewport,label+': no page overflow');
  if(sizes.panel){assert.ok(sizes.panel.content<=sizes.panel.width,label+': no panel overflow');assert.ok(sizes.panel.right<=sizes.viewport,label+': panel fits viewport')}
}
async function screenshot(name){if(evidence)await page.screenshot({path:join(evidence,name+'.png')})}
function holdRealPreferences(){
  const held=deferred(),release=deferred(),finished=deferred();releases.push(release.resolve);let first=true;
  const handler=async route=>{
    if(route.request().method()!=='GET'||!first)return route.continue();first=false;
    try{const response=await route.fetch();assert.equal(response.status(),200);held.resolve(await response.json());
      await release.promise;await route.fulfill({response});finished.resolve();
    }catch(error){held.reject(error);finished.reject(error);await route.abort().catch(()=>{})}
  };
  return{held,release,finished,handler};
}
async function releasePreferences(hold){hold.release.resolve();await bounded(hold.finished.promise,'held preferences released');await frames();await page.unroute(prefsPath,hold.handler)}

try{
  browser=await chromium.launch({headless:true,
    ...(process.env.NOTIFICATION_LOCALE_BROWSER_CHANNEL?{channel:process.env.NOTIFICATION_LOCALE_BROWSER_CHANNEL}:{}),
    ...(process.env.NOTIFICATION_LOCALE_BROWSER_EXECUTABLE?{executablePath:process.env.NOTIFICATION_LOCALE_BROWSER_EXECUTABLE}:{})});
  const guest=await browser.newContext({ignoreHTTPSErrors:true});
  const health=await guest.request.get(origin+'/health');assert.equal(health.status(),200);
  assert.equal((await health.json()).deployment.revision,revision.slice(0,12));
  const served=await guest.request.get(origin+'/notifications-ui.js');assert.equal(served.status(),200);
  assert.equal(crypto.createHash('sha256').update(await served.body()).digest('hex'),sourceHash);
  assert.equal((await guest.request.get(prefsPath)).status(),401);
  assert.equal((await guest.request.put(localePath,{data:{locale:'fil-PH'}})).status(),401);
  checks.push('Exact revision/client bytes; anonymous preference reads and writes denied');

  const customerA=await createActor('customer-a'),customerB=await createActor('customer-b');
  const context=await browser.newContext({ignoreHTTPSErrors:true,viewport,isMobile:true,hasTouch:true,serviceWorkers:'block'});
  await context.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
  await login(context,customerA);page=await context.newPage();page.setDefaultTimeout(15000);
  page.on('pageerror',error=>pageErrors.push(error.message));
  await page.goto(origin+'/');await page.locator('#accountHomeSettings').waitFor({state:'visible'});await dismissGuide();
  const beforeA=await contextSnapshot(customerA),beforeB=await contextSnapshot(customerB);
  await openLanguage();await choose('fil-PH');await confirmed(customerA,'fil-PH');
  await choose('en-PH');await confirmed(customerA,'en-PH');
  await noOverflow('Mobile language settings');checks.push('Real Account Home → Settings → Notifications → locale roundtrip at 390×844');

  // Hold the first outgoing PUT before it reaches the real server. The second
  // choice equals the old saved value, but must still be sent after the first.
  const firstPut=deferred(),releasePut=deferred();releases.push(releasePut.resolve);const ordered=[];
  const delayPut=async route=>{
    if(route.request().method()!=='PUT')return route.continue();ordered.push(route.request().postDataJSON().locale);
    if(ordered.length===1){firstPut.resolve();await releasePut.promise}await route.continue();
  };
  await page.route(localePath,delayPut);await choose('fil-PH');await bounded(firstPut.promise,'first locale PUT');
  await choose('en-PH');await frames();assert.deepEqual(ordered,['fil-PH']);assert.equal(await saved(customerA),'en-PH');
  releasePut.resolve();await confirmed(customerA,'en-PH');assert.deepEqual(ordered,['fil-PH','en-PH']);
  await page.unroute(localePath,delayPut);checks.push('Rapid choices serialize real PUTs and preserve the final choice equal to the initial value');

  const oldRead=holdRealPreferences();await page.route(prefsPath,oldRead.handler);
  await choose('fil-PH');assert.equal((await bounded(oldRead.held.promise,'old genuine readback')).preferred_locale,'fil-PH');
  await choose('en-PH');await confirmed(customerA,'en-PH');await releasePreferences(oldRead);
  await confirmed(customerA,'en-PH');checks.push('A delayed genuine earlier GET cannot replace the latest rendered or saved locale');

  const failedEarlier=deferred(),releaseFailure=deferred();releases.push(releaseFailure.resolve);let attempted=0;
  const failEarlier=async route=>{
    if(route.request().method()!=='PUT'||++attempted!==1)return route.continue();
    failedEarlier.resolve();await releaseFailure.promise;
    await route.fulfill({status:503,contentType:'application/json',body:JSON.stringify({error:'Synthetic transport failure'})});
  };
  await page.route(localePath,failEarlier);await choose('fil-PH');await bounded(failedEarlier.promise,'earlier failed PUT');
  await choose('en-PH');releaseFailure.resolve();await confirmed(customerA,'en-PH');assert.equal(attempted,2);
  await page.unroute(localePath,failEarlier);checks.push('An earlier failed PUT does not discard a newer queued choice or show its stale error');

  const failLatest=async route=>route.request().method()==='PUT'
    ?route.fulfill({status:503,contentType:'application/json',body:JSON.stringify({error:'Synthetic transport failure'})}):route.continue();
  await page.route(localePath,failLatest);await choose('fil-PH');
  await page.locator('#notificationLocaleRetry').waitFor({state:'visible'});
  assert.equal(await page.locator('#notificationLocale').inputValue(),'fil-PH');assert.equal(await saved(customerA),'en-PH');
  assert.match(await page.locator('#notificationLocaleStatus').innerText(),/not confirmed/);
  await noOverflow('Unconfirmed selection');await screenshot('locale-unsaved-selection');
  await page.unroute(localePath,failLatest);await page.locator('#notificationLocaleRetry').click();await confirmed(customerA,'fil-PH');
  checks.push('Latest failure keeps the explicit selection, reports unconfirmed status, and real Retry persists it');

  const profileRead=holdRealPreferences();await page.route(prefsPath,profileRead.handler);
  await choose('en-PH');await bounded(profileRead.held.promise,'readback before profile change');
  await page.locator('.notificationClose').click();await page.locator('#accountSettingsBack').click();
  const profileChanged=page.waitForResponse(response=>response.url()===origin+'/api/me/active-role'&&response.request().method()==='PATCH');
  await page.locator('[data-account-role="customer"]').click();assert.equal((await profileChanged).status(),200);
  await page.waitForFunction(()=>window.BusinessLifeProfileState?.surface==='profile'&&window.BusinessLifeProfileState?.activeRole==='customer');
  await dismissGuide();await releasePreferences(profileRead);
  assert.equal(await page.locator('#notificationBackdrop').isVisible(),false);assert.equal(await saved(customerA),'en-PH');
  checks.push('Closing Settings and navigating into Customer suppresses an old view result while preserving its valid account preference');
  await openLanguage();await confirmed(customerA,'en-PH');

  // Complete A's real write, hold its response, and queue a second A choice.
  // Change the real HttpOnly/CSRF cookies through logout/login on the same page.
  // B's independent write must finish without waiting for A's held response.
  const heldAccount=deferred(),releaseAccount=deferred();releases.push(releaseAccount.resolve);const accountWrites=[];let oldRequest;
  const holdAccountPut=async route=>{
    if(route.request().method()!=='PUT')return route.continue();accountWrites.push(route.request().postDataJSON().locale);
    if(accountWrites.length!==1)return route.continue();oldRequest=route.request();
    try{const response=await route.fetch();assert.equal(response.status(),200);heldAccount.resolve();
      await releaseAccount.promise;await route.fulfill({response});
    }catch(error){heldAccount.reject(error);await route.abort().catch(()=>{})}
  };
  await page.route(localePath,holdAccountPut);await choose('fil-PH');await bounded(heldAccount.promise,'real A write with held acknowledgement');
  await choose('en-PH');await frames();assert.deepEqual(accountWrites,['fil-PH']);
  await logout(context);await login(context,customerB);
  await page.evaluate(()=>window.BusinessLifeShell.refreshProfile(true));
  await page.waitForFunction(id=>window.BusinessLifeProfileState?.accountId===id,customerB.id);
  await page.locator('#notificationBackdrop').waitFor({state:'hidden'});await dismissGuide();
  await openLanguage();await choose('fil-PH');await confirmed(customerB,'fil-PH');
  const oldAcknowledged=page.waitForResponse(response=>response.request()===oldRequest);
  releaseAccount.resolve();await (await oldAcknowledged).finished();await frames();
  assert.deepEqual(accountWrites,['fil-PH','fil-PH'],'Queued A choice never dispatches using B cookies');
  assert.equal(await saved(customerA),'fil-PH');await confirmed(customerB,'fil-PH');
  await page.unroute(localePath,holdAccountPut);checks.push('Real same-page account switch cancels A queued writes; B saves independently of A pending response');

  const accountRead=holdRealPreferences();await page.route(prefsPath,accountRead.handler);
  await choose('en-PH');assert.equal((await bounded(accountRead.held.promise,'B readback before account switch')).preferred_locale,'en-PH');
  await logout(context);await login(context,customerA);await page.evaluate(()=>window.BusinessLifeShell.refreshProfile(true));
  await page.waitForFunction(id=>window.BusinessLifeProfileState?.accountId===id,customerA.id);
  await page.locator('#notificationBackdrop').waitFor({state:'hidden'});await openLanguage();await confirmed(customerA,'fil-PH');
  await releasePreferences(accountRead);await confirmed(customerA,'fil-PH');
  checks.push('A held genuine B preference GET cannot replace A state after real session rotation');
  await languageOpen();await noOverflow('Final confirmed language');await screenshot('locale-final-confirmed');

  assert.deepEqual(await contextSnapshot(customerA),beforeA);assert.deepEqual(await contextSnapshot(customerB),beforeB);
  const deliveries=await pool.query(`SELECT COUNT(*)::int count FROM notification_deliveries d
    JOIN notification_recipients r ON r.id=d.recipient_id
    WHERE r.account_id=ANY($1::bigint[]) AND d.channel IN ('email','push')`,[actors.map(actor=>actor.id)]);
  assert.equal(deliveries.rows[0].count,0,'No external-message delivery was requested');
  assert.deepEqual(pageErrors,[],'Actual shipped journeys have no uncaught page errors');
  // Explicitly restore the two owned ephemeral preferences before disposal.
  const restored=await pool.query(`UPDATE accounts SET preferred_locale='en-PH' WHERE id=ANY($1::bigint[])
    AND email=ANY($2::text[]) AND account_mode='company_test' AND test_role='customer' RETURNING id`,
  [actors.map(actor=>actor.id),actors.map(actor=>actor.email)]);assert.equal(restored.rowCount,2);
  await logout(context);checks.push('Account/profile/business/channel settings unchanged; zero external deliveries; preferences restored and own session logged out');
  const result={status:'PASS',revision,ui_sha256:sourceHash,browser:browser.version(),viewport,
    gateway:'full application on disposable loopback PostgreSQL',synthetic_data:true,
    external_email_provider:'disabled',physical_android:false,deployed_preview:false,production:false,
    ordering_scope:'one client session; no claim of cross-device or uncertain-network total order',checks};
  if(evidence)writeFileSync(join(evidence,'result.json'),JSON.stringify(result,null,2));console.log(JSON.stringify(result,null,2));
}catch(error){
  if(evidence){await page?.screenshot({path:join(evidence,'failure.png')}).catch(()=>{});
    writeFileSync(join(evidence,'result.json'),JSON.stringify({status:'FAIL',revision,ui_sha256:sourceHash,viewport,checks,error:error.message},null,2));}
  throw error;
}finally{
  for(const release of releases)release();await browser?.close();
  // Only fixtures created by this run can be restored, including on failure.
  if(actors.length)await pool.query(`UPDATE accounts SET preferred_locale='en-PH' WHERE id=ANY($1::bigint[])
    AND email=ANY($2::text[]) AND account_mode='company_test' AND test_role='customer'`,
  [actors.map(actor=>actor.id),actors.map(actor=>actor.email)]);
  edge.closeAllConnections();await new Promise(resolve=>edge.close(resolve));await pool.end();rmSync(temp,{recursive:true,force:true});
}
