// Real gateway + disposable PostgreSQL acceptance. Only the response transport
// is interrupted: document creation, authentication, CSRF and queue commits are real.
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import pg from 'pg';
import { recordCompanyTestEligibilityExemption } from '../account-safety-eligibility-core.js';
import { recordResendProviderEvent } from '../resend-delivery-observability.js';

const API = '/api/notifications/order-sales-documents';
const viewport = { width: 390, height: 844 };
const gatewayPort = Number(process.env.PORT || 3000);
const revision = process.env.SALES_DOCUMENTS_BROWSER_REVISION || '';
if (process.env.NODE_ENV !== 'test' || process.env.APP_ENV !== 'test'
    || process.env.PGDATABASE !== 'abl_sales_documents_ci' || process.env.PGHOST !== '127.0.0.1'
    || process.env.RAILWAY_SERVICE_NAME !== 'accounting-sales-documents-ci'
    || process.env.DATABASE_URL || process.env.PAYMONGO_LIVE_ENABLED !== 'false'
    || process.env.AUTH_EMAIL_PROVIDER !== 'disabled'
    || !Number.isInteger(gatewayPort) || gatewayPort < 1024 || gatewayPort > 65535
    || Object.entries(process.env).some(([key, value]) => /^(?:RESEND_API_KEY|PAYMONGO_SECRET_KEY|(?:WEB_PUSH_)?VAPID_(?:PUBLIC|PRIVATE)_KEY)/.test(key) && value)
    || !/^[a-f0-9]{40}$/i.test(revision) || process.env.RAILWAY_GIT_COMMIT_SHA !== revision) {
  throw new Error('Sales documents browser acceptance requires its disposable local CI database, exact revision and disabled external transports.');
}

const pool = new pg.Pool();
const client = await pool.connect();
try {
  assert.equal(client.connection.stream.remoteAddress, '127.0.0.1', 'Database peer must be loopback');
  assert.equal((await client.query('SELECT current_database() name')).rows[0].name, 'abl_sales_documents_ci');
} finally { client.release(); }

const { chromium } = await import(process.env.SALES_DOCUMENTS_BROWSER_MODULE || 'playwright');
const evidence = process.env.SALES_DOCUMENTS_BROWSER_EVIDENCE_DIR;
if (evidence) mkdirSync(evidence, { recursive: true });
const temp = mkdtempSync(join(tmpdir(), 'sales-documents-857-tls-'));
execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', join(temp, 'key.pem'),
  '-out', join(temp, 'cert.pem'), '-days', '1', '-subj', '/CN=localhost'], { stdio: 'ignore' });
// Mirrors the gateway's HTTPS termination, restricted to the disposable loopback service.
const edge = https.createServer({ key: readFileSync(join(temp, 'key.pem')), cert: readFileSync(join(temp, 'cert.pem')) }, (req, res) => {
  const upstream = http.request({ hostname: '127.0.0.1', port: gatewayPort, path: req.url, method: req.method,
    headers: { ...req.headers, 'x-forwarded-proto': 'https' } }, response => {
    res.writeHead(response.statusCode, response.headers); response.pipe(res);
  });
  upstream.on('error', () => { if (!res.headersSent) res.writeHead(502); res.end(); });
  req.pipe(upstream);
});
await new Promise(resolve => edge.listen(0, '127.0.0.1', resolve));
const origin = 'https://127.0.0.1:' + edge.address().port;
const checks = [], pageErrors = [], releases = [];
const marker = crypto.randomBytes(6).toString('hex');
const password = crypto.randomBytes(24).toString('base64url');
const salt = crypto.randomBytes(16).toString('hex');
const hash = crypto.scryptSync(password, salt, 64).toString('hex');
const sourceHash = crypto.createHash('sha256').update(readFileSync(new URL('../public/order-sales-documents-ui.js', import.meta.url))).digest('hex');
let browser;

function deferred() {
  let resolve, reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}
async function bounded(promise, label) {
  let timer;
  try {
    return await Promise.race([promise, new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error('Timed out: ' + label)), 15000);
    })]);
  } finally { clearTimeout(timer); }
}
async function login(context, actor) {
  const response = await context.request.post(origin + '/api/auth/login', { data: { email: actor.email, password } });
  assert.equal(response.status(), 200, 'Canonical password login: ' + actor.label);
  assert.equal((await response.json()).token, undefined, 'Browser login must not return a bearer token');
  const cookies = await context.cookies(origin);
  const session = cookies.find(cookie => cookie.name === '__Host-abl_session');
  assert.ok(session?.secure && session?.httpOnly, 'Secure HttpOnly session cookie');
  assert.ok(cookies.some(cookie => cookie.name === '__Host-abl_csrf'), 'Canonical CSRF cookie');
}
async function actor(label, role) {
  const email = 'browser857-' + marker + '-' + label + '@example.test';
  const created = await pool.query(`INSERT INTO accounts(display_name,email,password_salt,password_hash,
      auth_status,email_verified_at,active_role,account_mode,test_role)
    VALUES($1,$2,$3,$4,'active',NOW(),$5,'company_test',$5) RETURNING id`,
  ['Synthetic 857 ' + label, email, salt, hash, role]);
  const id = Number(created.rows[0].id);
  await recordCompanyTestEligibilityExemption(pool, { accountId: id, source: 'disposable_browser_857' });
  await pool.query("INSERT INTO profiles(account_id,role,enabled,status,visibility) VALUES($1,$2,TRUE,'active','private')", [id, role]);
  if (role === 'merchant') {
    await pool.query(`INSERT INTO profile_authorizations(account_id,role,status,approved_at,reason)
      VALUES($1,'merchant','active',NOW(),'Disposable browser fixture')`, [id]);
  }
  // Email is intentionally queued but the real worker has no external transport.
  // Explicit push opt-out also overrides any future default preference change.
  await pool.query(`INSERT INTO notification_preferences(account_id,profile_role,category,in_app_enabled,email_enabled,push_enabled)
    VALUES($1,'customer','operational',TRUE,TRUE,FALSE)`, [id]);
  const context = await browser.newContext({ ignoreHTTPSErrors: true, viewport, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
  await context.route('**/*', route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
  const result = { id, label, email, role, context };
  await login(context, result);
  return result;
}
async function request(actor, path, { method = 'GET', data, status = 200 } = {}) {
  const csrf = (await actor.context.cookies(origin)).find(cookie => cookie.name === '__Host-abl_csrf')?.value;
  const response = await actor.context.request.fetch(origin + path, { method, data, headers: csrf ? { 'X-CSRF-Token': csrf } : {} });
  assert.equal(response.status(), status, method + ' ' + path);
  return response;
}
async function business(merchant, label) {
  const created = await pool.query("INSERT INTO businesses(name,country_code,currency_code) VALUES($1,'PH','PHP') RETURNING id", ['Synthetic 857 Merchant ' + label]);
  const id = Number(created.rows[0].id);
  await pool.query("INSERT INTO business_memberships(business_id,account_id,membership_role,active) VALUES($1,$2,'owner',TRUE)", [id, merchant.id]);
  await pool.query("INSERT INTO profile_business_bindings(account_id,role,business_id,status,is_primary) VALUES($1,'merchant',$2,'active',FALSE)", [merchant.id, id]);
  return id;
}
async function order(businessId, customer, label, paid, due) {
  const number = 'CI857-' + label.toUpperCase() + '-' + marker;
  const created = await pool.query(`INSERT INTO orders(order_number,public_token,business_id,customer_account_id,
      customer_name_snapshot,fulfilment_method,order_status,payment_status,payment_method,currency_code,
      subtotal,delivery_fee,total,paid_amount,outstanding_amount,created_at)
    VALUES($1,$2,$3,$4,'Synthetic Customer','pickup','completed',$5,'cash','PHP',100,0,100,$6,$7,
      '2026-11-28T18:00:00Z') RETURNING id`,
  [number, crypto.randomUUID(), businessId, customer.id, paid === 0 ? 'unpaid' : due > 0 ? 'partial' : 'paid', paid, due]);
  const id = Number(created.rows[0].id);
  await pool.query(`INSERT INTO order_items(order_id,source_kind,name_snapshot,quantity,unit_price_snapshot,line_total)
    VALUES($1,'product','Rice <b>QA</b>',1,100,100)`, [id]);
  return { id, number, label, paid, due, kind: paid > 0 ? 'payment_record' : 'order_summary' };
}
async function counts(orderId) {
  const result = await pool.query(`SELECT
    (SELECT COUNT(*)::int FROM customer_sales_documents WHERE order_id=$1) documents,
    (SELECT COUNT(*)::int FROM customer_sales_document_sends s JOIN customer_sales_documents d ON d.id=s.document_id WHERE d.order_id=$1) sends,
    (SELECT COUNT(*)::int FROM notification_events WHERE event_code='order.billing_document'
      AND source_service='sales_documents' AND entity_type='order' AND entity_id=$1::text) events`, [orderId]);
  return result.rows[0];
}
async function economicCounts() {
  return (await pool.query(`SELECT (SELECT COUNT(*)::int FROM orders) orders,
    (SELECT COUNT(*)::int FROM order_items) items, (SELECT COUNT(*)::int FROM order_payments) payments,
    (SELECT COUNT(*)::int FROM transactions) transactions`)).rows[0];
}
async function dismissGuide(page) {
  const overlay = page.locator('#guidedOnboardingOverlay');
  await overlay.waitFor({ state: 'attached', timeout: 3000 }).catch(() => {});
  if (!await overlay.count()) return;
  const language = overlay.locator('[data-guide-locale="en-PH"]');
  if (await language.count()) {
    await language.click();
    await page.locator('#guidedOnboardingOverlay .guidedLanguageCoach').waitFor({ state: 'detached' });
  }
  const pause = page.locator('#guidedOnboardingOverlay [data-guide-pause]');
  if (await pause.count()) {
    await pause.click();
    await overlay.waitFor({ state: 'detached' });
  } else if (await overlay.count()) throw new Error('Onboarding must be dismissed through its normal pause action');
}
async function openOrders(actor) {
  const page = await actor.context.newPage();
  page.setDefaultTimeout(15000);
  page.on('pageerror', error => pageErrors.push({ actor: actor.label, message: error.message }));
  await page.goto(origin + '/');
  const profile = page.locator('[data-account-role="' + actor.role + '"]');
  await profile.waitFor({ state: 'visible' });
  await dismissGuide(page);
  const switched = page.waitForResponse(response => response.url() === origin + '/api/me/active-role' && response.request().method() === 'PATCH');
  await profile.click();
  assert.equal((await switched).status(), 200, 'Profile opened through shipped Account Home');
  await page.waitForFunction(role => window.BusinessLifeProfileState?.surface === 'profile' && window.BusinessLifeProfileState?.activeRole === role, actor.role);
  await dismissGuide(page);
  const launch = actor.role === 'merchant' ? page.locator('#ordersQuickButton') : page.locator('#roleHub [data-hub-feature="Orders"]');
  await launch.click();
  await page.locator('#ordersWorkspace:not(.hidden) .osdEntry').waitFor({ state: 'visible' });
  return page;
}
async function openDocuments(page) {
  await page.locator('#ordersWorkspace .osdEntry').click();
  await page.locator('.osdModal').waitFor({ state: 'visible' });
}
async function noOverflow(page, label) {
  const sizes = await page.evaluate(() => {
    const panel = document.querySelector('.osdPanel');
    return { viewport: innerWidth, document: document.documentElement.scrollWidth,
      panel: panel ? { content: panel.scrollWidth, width: panel.clientWidth, right: panel.getBoundingClientRect().right } : null };
  });
  assert.ok(sizes.document <= sizes.viewport, label + ': page has no horizontal overflow');
  if (sizes.panel) {
    assert.ok(sizes.panel.content <= sizes.panel.width, label + ': document panel has no horizontal overflow');
    assert.ok(sizes.panel.right <= sizes.viewport, label + ': document panel fits viewport');
  }
}
async function screenshot(page, name) {
  if (evidence) await page.screenshot({ path: join(evidence, name + '.png') });
}
async function queuedThroughUI(page, order) {
  const responsePromise = page.waitForResponse(response => response.url() === origin + API + '/orders/' + order.id + '/send' && response.request().method() === 'POST');
  await page.locator('[data-osd-send="' + order.id + '"]').click();
  const response = await responsePromise;
  assert.equal(response.status(), 202, order.label + ': actual UI queues one document');
  const result = await response.json();
  assert.equal(result.delivery_status, 'queued');
  assert.equal(result.already_queued, false);
  await page.locator('#osdContent a[href="' + API + '/' + result.document.id + '/print"]').waitFor({ state: 'visible' });
  assert.match(await page.locator('#osdMessage').innerText(), /^Email queued/);
  assert.doesNotMatch(await page.locator('#osdMessage').innerText(), /sent|delivered/i);
  return result.document;
}

// These states are synthetic provider evidence, never an external email test.
// Exercise the actual private API and shipped UI over the disposable database.
async function verifyDeliveryStatusUI(document, pages) {
  let original;
  for(let attempt=0;attempt<40;attempt++){
    const result=await pool.query(`SELECT d.* FROM customer_sales_document_sends s
      JOIN notification_recipients r ON r.event_id=s.notification_event_id AND r.account_id=s.customer_account_id
      JOIN notification_deliveries d ON d.recipient_id=r.id AND d.channel='email'
      WHERE s.document_id=$1 ORDER BY s.created_at DESC,s.id DESC LIMIT 1`,[document.id]);
    if(result.rows[0]?.status==='not_configured'){original=result.rows[0];break}
    await new Promise(resolve=>setTimeout(resolve,250));
  }
  assert.ok(original,'Disabled worker finishes the exact fixture email before synthetic states');
  const reference='synthetic-browser857-'+marker,events=[];
  const refresh=async(page,status,label)=>{
    await page.locator('[data-osd-refresh]').click();
    const row=page.locator('#osdContent a[href="'+API+'/'+document.id+'/print"]').locator('..');
    await row.locator('[data-osd-email-status="'+status+'"]').waitFor({state:'visible'});
    assert.ok((await row.innerText()).includes(label));
    assert.equal(await row.locator('a').count(),1,'The document stays available regardless of delivery');
    assert.doesNotMatch(await row.innerText(),new RegExp(reference),'Provider reference is private');
    await page.waitForFunction(()=>!document.querySelector('[data-osd-refresh]')?.disabled);
    await noOverflow(page,'Email status '+status);
  };
  try{
    for(const page of pages)await refresh(page,'not_configured','Email unavailable');
    await pool.query(`UPDATE notification_deliveries SET status='delivered',provider='resend',
      provider_reference=$1,provider_status='accepted',provider_last_event_at=NULL,
      next_attempt_at=NOW()+INTERVAL '1 day',updated_at=NOW() WHERE id=$2`,[reference,original.id]);
    for(const page of pages){
      await refresh(page,'accepted','Email accepted by provider');
      const row=page.locator('#osdContent a[href="'+API+'/'+document.id+'/print"]').locator('..');
      assert.match(await row.innerText(),/Delivery is not yet confirmed/);
      assert.doesNotMatch(await row.innerText(),/Email delivery confirmed/);
    }
    const eventBase=Date.now();
    for(const [offset,status,label] of [[1,'delivered','Email delivery confirmed'],[2,'bounced','Email bounced']]){
      const event={type:'email.'+status,created_at:new Date(eventBase+offset*1000).toISOString(),data:{email_id:reference}};
      const providerEventId='synthetic-browser857-'+marker+'-'+status;events.push(providerEventId);
      const recorded=await recordResendProviderEvent(pool,{providerEventId,event,
        payloadDigest:crypto.createHash('sha256').update(JSON.stringify(event)).digest('hex')});
      assert.equal(recorded.matched,true);
      for(const page of pages)await refresh(page,status,label);
    }
    await screenshot(pages[0],'merchant-email-bounced');
    await screenshot(pages[1],'customer-email-bounced');
    checks.push('Synthetic provider evidence through real private API/UI: unavailable → accepted (not delivered) → delivered → bounced; manual refresh, private document access and mobile fit');
  }finally{
    await pool.query("DELETE FROM notification_provider_events WHERE provider='resend' AND provider_event_id=ANY($1::text[])",[events]);
    await pool.query(`UPDATE notification_deliveries SET status=$1,provider=$2,provider_reference=$3,
      provider_status=$4,provider_last_event_at=$5,next_attempt_at=$6,updated_at=$7 WHERE id=$8`,
      [original.status,original.provider,original.provider_reference,original.provider_status,
        original.provider_last_event_at,original.next_attempt_at,original.updated_at,original.id]);
  }
  assert.equal((await pool.query("SELECT COUNT(*)::int n FROM notification_provider_events WHERE provider_event_id=ANY($1::text[])",[events])).rows[0].n,0);
  const restored=(await pool.query('SELECT status,provider_reference FROM notification_deliveries WHERE id=$1',[original.id])).rows[0];
  assert.equal(restored.status,original.status);assert.equal(restored.provider_reference,original.provider_reference);
}

try {
  browser = await chromium.launch({ headless: true,
    ...(process.env.SALES_DOCUMENTS_BROWSER_CHANNEL ? { channel: process.env.SALES_DOCUMENTS_BROWSER_CHANNEL } : {}),
    ...(process.env.SALES_DOCUMENTS_BROWSER_EXECUTABLE ? { executablePath: process.env.SALES_DOCUMENTS_BROWSER_EXECUTABLE } : {}) });
  const guest = await browser.newContext({ ignoreHTTPSErrors: true });
  const health = await guest.request.get(origin + '/health');
  assert.equal(health.status(), 200);
  assert.equal((await health.json()).deployment.revision, revision.slice(0, 12), 'Gateway serves the tested revision');
  const root = await guest.request.get(origin + '/');
  const rootHtml = await root.text();
  const entryScripts = [...rootHtml.matchAll(/<script[^>]+src=["']([^"']+)["']/g)]
    .filter(match => new URL(match[1], origin).pathname === '/order-sales-documents-ui.js');
  assert.equal(entryScripts.length, 1, 'Actual root loads exactly one sales-documents entry');
  const served = await guest.request.get(new URL(entryScripts[0][1], origin).href);
  assert.equal(crypto.createHash('sha256').update(await served.body()).digest('hex'), sourceHash, 'Served UI equals checked-out bytes');
  assert.equal((await guest.request.get(origin + API + '/my')).status(), 401);
  checks.push('Exact revision and UI bytes; anonymous private archive denied');

  const merchant = await actor('merchant', 'merchant');
  const customer = await actor('customer', 'customer');
  const stranger = await actor('other-customer', 'customer');
  const businessA = await business(merchant, 'A'), businessB = await business(merchant, 'B');
  await request(merchant, '/api/accounting/active-workspace', { method: 'PATCH', data: { business_id: businessA } });
  const paid = await order(businessA, customer, 'paid', 100, 0);
  const unpaid = await order(businessA, customer, 'unpaid', 0, 100);
  const partial = await order(businessA, customer, 'partial', 40, 60);
  const before = await economicCounts();
  const merchantPage = await openOrders(merchant);
  await openDocuments(merchantPage);
  for (const item of [paid, unpaid, partial]) await merchantPage.locator('[data-osd-send="' + item.id + '"]').waitFor({ state: 'visible' });
  await noOverflow(merchantPage, 'Merchant eligible orders');
  checks.push('Real Merchant Account Home → Orders → document dialog at 390×844');

  // The backend really commits first. Corrupt only its HTTP acknowledgement,
  // then exercise the actual button and sessionStorage recovery path.
  const paidPath = origin + API + '/orders/' + paid.id + '/send';
  const intercepted = deferred();
  let lostOnce = false, originalKey, originalDocument;
  const loseAcknowledgement = async route => {
    if (route.request().method() !== 'POST' || lostOnce) return route.continue();
    lostOnce = true;
    try {
      originalKey = route.request().postDataJSON().client_request_key;
      const realResponse = await route.fetch();
      assert.equal(realResponse.status(), 202);
      const committed = await realResponse.json();
      assert.equal(committed.delivery_status, 'queued');
      originalDocument = committed.document;
      assert.deepEqual(await counts(paid.id), { documents: 1, sends: 1, events: 1 });
      await route.fulfill({ response: realResponse, body: '{"delivery_status":', contentType: 'application/json' });
      intercepted.resolve();
    } catch (error) { intercepted.reject(error); await route.abort().catch(() => {}); }
  };
  await merchantPage.route(paidPath, loseAcknowledgement);
  await merchantPage.locator('[data-osd-send="' + paid.id + '"]').click();
  await bounded(intercepted.promise, 'real queue commit and corrupted acknowledgement');
  await merchantPage.waitForFunction(() => document.querySelector('#osdMessage')?.textContent.includes('uncertain'));
  assert.equal(await merchantPage.locator('[data-osd-send="' + paid.id + '"]').isEnabled(), true);
  const keySlot = 'abl:order-sales-email:v1:' + merchant.id + ':' + businessA + ':' + paid.id;
  assert.equal(await merchantPage.evaluate(slot => sessionStorage.getItem(slot), keySlot), originalKey, 'Uncertain result retains original intent');
  await screenshot(merchantPage, 'merchant-uncertain-acknowledgement');

  // A legitimate economic change must not turn recovery into a new email intent.
  await pool.query("UPDATE orders SET paid_amount=40,outstanding_amount=60,payment_status='partial' WHERE id=$1", [paid.id]);
  await merchantPage.unroute(paidPath, loseAcknowledgement);
  const replayPromise = merchantPage.waitForResponse(response => response.url() === paidPath && response.request().method() === 'POST');
  await merchantPage.locator('[data-osd-send="' + paid.id + '"]').click();
  const replay = await replayPromise;
  assert.equal(replay.status(), 200);
  assert.equal(replay.request().postDataJSON().client_request_key, originalKey, 'Retry uses same request key');
  const replayBody = await replay.json();
  assert.equal(replayBody.already_queued, true);
  assert.equal(replayBody.document.id, originalDocument.id);
  assert.equal(replayBody.document.paid, 100, 'Recovery retains the original immutable paid evidence');
  await merchantPage.waitForFunction(() => document.querySelector('#osdMessage')?.textContent === 'Already queued.');
  await merchantPage.locator('#osdContent a[href="' + API + '/' + originalDocument.id + '/print"]').waitFor({ state: 'visible' });
  assert.equal(await merchantPage.evaluate(slot => sessionStorage.getItem(slot), keySlot), null, 'Only a valid acknowledgement clears the key');
  assert.deepEqual(await counts(paid.id), { documents: 1, sends: 1, events: 1 });
  checks.push('Real commit + truncated JSON → uncertain UI → same-key recovery after order revision; one document/send/event');

  paid.document = originalDocument;
  unpaid.document = await queuedThroughUI(merchantPage, unpaid);
  partial.document = await queuedThroughUI(merchantPage, partial);
  for (const item of [paid, unpaid, partial]) {
    const saved = await (await request(customer, API + '/' + item.document.id)).json();
    assert.equal(saved.snapshot.document_class, item.kind);
    assert.equal(saved.snapshot.total, 100);
    assert.equal(saved.snapshot.merchant_recorded_payment, item.paid);
    assert.equal(saved.snapshot.amount_due, item.due);
    assert.equal(saved.snapshot.official_tax_invoice, false);
    assert.deepEqual(await counts(item.id), { documents: 1, sends: 1, events: 1 });
  }
  await noOverflow(merchantPage, 'Merchant archive');
  await screenshot(merchantPage, 'merchant-archive');
  checks.push('Paid/unpaid/partial UI actions create truthful immutable records and queued copy');

  const customerPage = await openOrders(customer);
  await openDocuments(customerPage);
  for (const item of [paid, unpaid, partial]) {
    const link = customerPage.locator('#osdContent a[href="' + API + '/' + item.document.id + '/print"]');
    await link.waitFor({ state: 'visible' });
    const row = link.locator('..');
    assert.match(await row.innerText(), new RegExp(item.kind.replaceAll('_', ' ')));
    assert.ok((await row.innerText()).includes('Recorded paid: ₱' + item.paid.toFixed(2)));
    assert.ok((await row.innerText()).includes('Still due: ₱' + item.due.toFixed(2)));
    const popupPromise = customerPage.waitForEvent('popup');
    await link.click();
    const print = await popupPromise;
    await print.waitForLoadState('domcontentloaded');
    assert.equal(await print.locator('h1').innerText(), item.kind === 'payment_record' ? 'Merchant payment record' : 'Order summary');
    assert.equal(await print.locator('td b').count(), 0, 'Source markup is escaped in private print');
    assert.ok((await print.locator('body').innerText()).includes('Rice <b>QA</b>'));
    assert.ok((await print.locator('body').innerText()).includes('29 Nov 2026'));
    assert.ok((await print.locator('.totals').innerText()).includes('Merchant-recorded payment: PHP ' + item.paid.toFixed(2)));
    assert.ok((await print.locator('.totals').innerText()).includes('Outstanding: PHP ' + item.due.toFixed(2)));
    const privateResponse = await request(customer, API + '/' + item.document.id + '/print');
    assert.match(privateResponse.headers()['cache-control'], /no-store/);
    assert.match(privateResponse.headers()['content-security-policy'], /default-src 'none'/);
    await noOverflow(print, item.label + ' private print');
    await screenshot(print, 'customer-print-' + item.label);
    await print.close();
    assert.equal((await guest.request.get(origin + API + '/' + item.document.id + '/print')).status(), 401);
    await request(stranger, API + '/' + item.document.id + '/print', { status: 404 });
  }
  await noOverflow(customerPage, 'Customer archive');
  await screenshot(customerPage, 'customer-archive');
  checks.push('Real Customer navigation and three private print popups; amounts, PH date, escaped text, no-store/CSP, guest/foreign denial and mobile fit');

  await verifyDeliveryStatusUI(paid.document,[merchantPage,customerPage]);

  // Hold genuine list responses. Change the selected business through its real
  // authenticated endpoint, then prove those stale responses never paint A.
  await merchantPage.locator('.osdClose').click();
  const heldBusiness = deferred(), releaseBusiness = deferred(); releases.push(releaseBusiness.resolve);
  let heldLists = 0;
  const staleBusinessPattern = url => url.origin === origin && [API + '/merchant-orders', API + '/business'].includes(url.pathname) && url.searchParams.get('business_id') === String(businessA);
  const holdBusiness = async route => {
    try {
      const actual = await route.fetch(); assert.equal(actual.status(), 200);
      if (++heldLists === 2) heldBusiness.resolve();
      await releaseBusiness.promise; await route.fulfill({ response: actual });
    } catch (error) { heldBusiness.reject(error); await route.abort().catch(() => {}); }
  };
  await merchantPage.route(staleBusinessPattern, holdBusiness);
  await openDocuments(merchantPage);
  await bounded(heldBusiness.promise, 'both genuine business-A list responses');
  await request(merchant, '/api/accounting/active-workspace', { method: 'PATCH', data: { business_id: businessB } });
  releaseBusiness.resolve();
  await merchantPage.waitForFunction(() => document.querySelector('#osdContent')?.textContent.includes('Merchant workspace changed'));
  assert.equal(await merchantPage.locator('#osdContent a, #osdContent [data-osd-send]').count(), 0);
  assert.equal((await merchantPage.locator('#osdContent').innerText()).includes(paid.number), false);
  await screenshot(merchantPage, 'merchant-stale-business-blocked');
  await merchantPage.unroute(staleBusinessPattern, holdBusiness);
  await request(merchant, '/api/accounting/active-workspace', { method: 'PATCH', data: { business_id: businessA } });
  checks.push('Held real business-A responses are discarded after canonical selection of business B');

  // Change the HttpOnly session through real login while the old /my response
  // is pending; do not fabricate identity JSON, tokens or profile-state events.
  await customerPage.locator('.osdClose').click();
  const heldCustomer = deferred(), releaseCustomer = deferred(); releases.push(releaseCustomer.resolve);
  const myPath = origin + API + '/my';
  const holdCustomer = async route => {
    try {
      const actual = await route.fetch(); assert.equal(actual.status(), 200);
      assert.equal((await actual.json()).documents.length, 3);
      heldCustomer.resolve(); await releaseCustomer.promise;
      await route.fulfill({ response: actual });
    } catch (error) { heldCustomer.reject(error); await route.abort().catch(() => {}); }
  };
  await customerPage.route(myPath, holdCustomer);
  await openDocuments(customerPage);
  await bounded(heldCustomer.promise, 'genuine Customer-A archive response');
  await login(customer.context, stranger);
  releaseCustomer.resolve();
  await customerPage.waitForFunction(() => document.querySelector('#osdContent')?.textContent.includes('Account changed'));
  assert.equal(await customerPage.locator('#osdContent a').count(), 0);
  assert.equal((await customerPage.locator('#osdContent').innerText()).includes(paid.number), false);
  await screenshot(customerPage, 'customer-stale-account-blocked');
  await customerPage.unroute(myPath, holdCustomer);
  assert.deepEqual((await (await request(customer, API + '/my')).json()).documents, []);
  checks.push('Held real Customer-A archive is discarded after a real login as Customer B');

  assert.deepEqual(await economicCounts(), before, 'Document requests do not create orders, payments or ledger transactions');
  const deliveries = await pool.query(`SELECT COUNT(*) FILTER (WHERE d.channel='email')::int emails,
    COUNT(*) FILTER (WHERE d.channel='email' AND (d.status='delivered' OR d.provider_reference<>''))::int external_acceptances,
    COUNT(*) FILTER (WHERE d.channel='push')::int pushes
    FROM notification_deliveries d JOIN notification_recipients r ON r.id=d.recipient_id
    JOIN notification_events e ON e.id=r.event_id
    WHERE e.event_code='order.billing_document' AND e.entity_id=ANY($1::text[])`, [[paid, unpaid, partial].map(item => String(item.id))]);
  assert.deepEqual(deliveries.rows[0], { emails: 3, external_acceptances: 0, pushes: 0 });
  assert.deepEqual(pageErrors, [], 'No page JavaScript errors in the actual shipped journeys');
  checks.push('Three real queued emails, zero external acceptance/push, unchanged economic row counts and no page errors');
  const result = { status: 'PASS', revision, ui_sha256: sourceHash, browser: browser.version(), viewport,
    gateway: 'full application on disposable loopback PostgreSQL', synthetic_data: true,
    external_email_provider: 'disabled', provider_status_evidence: 'synthetic, restored after assertions',
    physical_android: false, deployed_preview: false, production: false, checks };
  if (evidence) writeFileSync(join(evidence, 'result.json'), JSON.stringify(result, null, 2));
  console.log(JSON.stringify(result, null, 2));
} catch (error) {
  if (evidence) writeFileSync(join(evidence, 'result.json'), JSON.stringify({ status: 'FAIL', revision,
    ui_sha256: sourceHash, viewport, checks, error: error.message }, null, 2));
  throw error;
} finally {
  for (const release of releases) release();
  await browser?.close();
  edge.closeAllConnections(); await new Promise(resolve => edge.close(resolve));
  await pool.end(); rmSync(temp, { recursive: true, force: true });
}
