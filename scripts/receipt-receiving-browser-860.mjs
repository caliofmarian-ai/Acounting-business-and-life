// Native browser + full gateway + disposable PostgreSQL. Receipt source metadata
// is synthetic CI-only evidence; manual review, authentication, CSRF, receiving
// and reconciliation use the actual HTTP routes and shipped UI. Preview separately
// proves the private upload/scanner path. No provider or financial payment runs.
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

const API = '/api/inventory/receipt-receivings';
const VAULT = '/api/procurement/purchase-documents';
const viewport = { width: 390, height: 844 };
const revision = process.env.RECEIPT_RECEIVING_BROWSER_REVISION || '';
const gatewayPort = Number(process.env.RECEIPT_RECEIVING_BROWSER_GATEWAY_PORT || 3000);
if (process.env.NODE_ENV !== 'test' || process.env.APP_ENV !== 'test'
    || process.env.PGDATABASE !== 'abl_receipt_receiving_browser_ci' || process.env.PGHOST !== '127.0.0.1'
    || process.env.RAILWAY_SERVICE_NAME !== 'accounting-receipt-receiving-browser-ci'
    || process.env.DATABASE_URL || process.env.PAYMONGO_LIVE_ENABLED !== 'false'
    || process.env.AUTH_EMAIL_PROVIDER !== 'disabled' || process.env.RECEIPT_AI_ENABLED !== '0'
    || Object.entries(process.env).some(([key, value]) => /^(?:RECEIPT_AI_API_KEY|OPENAI_API_KEY|RESEND_API_KEY|PAYMONGO_SECRET_KEY|(?:WEB_PUSH_)?VAPID_(?:PUBLIC|PRIVATE)_KEY)/.test(key) && value)
    || !Number.isInteger(gatewayPort) || gatewayPort < 1 || gatewayPort > 65535
    || !/^[a-f0-9]{40}$/i.test(revision) || process.env.RAILWAY_GIT_COMMIT_SHA !== revision) {
  throw new Error('Receipt receiving browser acceptance requires its disposable local CI database, exact revision and disabled external transports.');
}

const pool = new pg.Pool();
const client = await pool.connect();
try {
  assert.equal(client.connection.stream.remoteAddress, '127.0.0.1', 'Database peer must be loopback');
  assert.equal((await client.query('SELECT current_database() name')).rows[0].name, 'abl_receipt_receiving_browser_ci');
} finally { client.release(); }

const { chromium } = await import(process.env.RECEIPT_RECEIVING_BROWSER_MODULE || 'playwright');
const evidence = process.env.RECEIPT_RECEIVING_BROWSER_EVIDENCE_DIR;
if (evidence) mkdirSync(evidence, { recursive: true });
const temp = mkdtempSync(join(tmpdir(), 'receipt-receiving-860-tls-'));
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
const assetHashes = Object.fromEntries(['receipt-intelligence-ui.js','receipt-receiving-ui.js'].map(name =>
  [name, crypto.createHash('sha256').update(readFileSync(new URL('../public/' + name, import.meta.url))).digest('hex')]));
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
  const email = 'browser860-' + marker + '-' + label + '@example.test';
  const created = await pool.query(`INSERT INTO accounts(display_name,email,password_salt,password_hash,
      auth_status,email_verified_at,active_role,account_mode,test_role)
    VALUES($1,$2,$3,$4,'active',NOW(),$5,'company_test',$5) RETURNING id`,
  ['Synthetic 860 ' + label, email, salt, hash, role]);
  const id = Number(created.rows[0].id);
  await recordCompanyTestEligibilityExemption(pool, { accountId: id, source: 'disposable_browser_860' });
  await pool.query("INSERT INTO profiles(account_id,role,enabled,status,visibility) VALUES($1,$2,TRUE,'active','private')", [id, role]);
  if (role === 'merchant') {
    await pool.query(`INSERT INTO profile_authorizations(account_id,role,status,approved_at,reason)
      VALUES($1,'merchant','active',NOW(),'Disposable browser fixture')`, [id]);
  }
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
  const created = await pool.query("INSERT INTO businesses(name,country_code,currency_code) VALUES($1,'PH','PHP') RETURNING id", ['Synthetic 860 Merchant ' + label]);
  const id = Number(created.rows[0].id);
  await pool.query("INSERT INTO business_memberships(business_id,account_id,membership_role,active) VALUES($1,$2,'owner',TRUE)", [id, merchant.id]);
  await pool.query("INSERT INTO profile_business_bindings(account_id,role,business_id,status,is_primary) VALUES($1,'merchant',$2,'active',FALSE)", [merchant.id, id]);
  return id;
}

async function stock(businessId, merchant, label) {
  const name = 'Synthetic ' + label + ' ' + marker;
  const location = (await pool.query(`INSERT INTO inventory_storage_locations
    (business_id,name,storage_condition,storage_area_type,location_label,created_by_account_id)
    VALUES($1,$2,'dry','pantry',$2,$3) RETURNING id`, [businessId, name, merchant.id])).rows[0];
  const item = (await pool.query(`INSERT INTO inventory(business_id,item,unit,base_unit,measurement_family,
    quantity,unit_cost,inventory_type,inventory_domain,stock_role,storage_condition,storage_area_type,storage_location_label)
    VALUES($1,$2,'g','g','mass',0,0.05,'ingredient','food','ingredient','dry','pantry',$2) RETURNING id`, [businessId, name])).rows[0];
  await pool.query('INSERT INTO inventory_location_balances(business_id,inventory_id,location_id,quantity) VALUES($1,$2,$3,0)',
    [businessId, item.id, location.id]);
  return { id: Number(item.id), name, locationId: Number(location.id) };
}

async function receipt(businessId, merchant, label) {
  const key = 'browser860-' + marker + '-' + label;
  const sourceSha = crypto.createHash('sha256').update(key).digest('hex');
  // This is an explicitly synthetic private-object reference in a disposable DB.
  // No scanner, storage upload or original-file download is claimed by this suite.
  const object = (await pool.query(`INSERT INTO private_evidence_objects(object_key,owner_account_id,
    created_by_account_id,source_type,source_id,purpose,detected_mime,byte_size,sha256,scan_status,retention_state)
    VALUES($1,$2,$2,'merchant_purchase_document','unbound','disposable_ci_metadata_only','image/png',1,$3,'clean','active') RETURNING id`,
    [key, merchant.id, sourceSha])).rows[0];
  const row = (await pool.query(`INSERT INTO merchant_purchase_documents(business_id,created_by_account_id,
    client_request_key,request_fingerprint,document_kind,issuer_name,document_number,issue_date,currency_code,
    gross_amount,private_evidence_object_id)
    VALUES($1,$2,$3,$4,'purchase_receipt',$5,$3,'2026-11-30','PHP',80,$6) RETURNING id`,
    [businessId, merchant.id, key, sourceSha, 'Synthetic market ' + label, object.id])).rows[0];
  await pool.query('UPDATE private_evidence_objects SET source_id=$1 WHERE id=$2', [String(row.id), object.id]);
  return { id: Number(row.id), businessId, label, vendor: 'Synthetic market ' + label };
}

async function economics(businessIds) {
  return (await pool.query(`SELECT
    (SELECT COUNT(*)::int FROM inventory_purchases WHERE business_id=ANY($1::bigint[])) purchases,
    (SELECT COUNT(*)::int FROM supply_lots WHERE business_id=ANY($1::bigint[])) lots,
    (SELECT COUNT(*)::int FROM inventory_purchase_intents WHERE business_id=ANY($1::bigint[])) intents,
    (SELECT COUNT(*)::int FROM receipt_intelligence_receivings WHERE business_id=ANY($1::bigint[])) receivings,
    (SELECT COUNT(*)::int FROM transactions WHERE business_id=ANY($1::bigint[])) money,
    (SELECT COUNT(*)::int FROM merchant_purchase_document_links l JOIN merchant_purchase_documents d ON d.id=l.document_id
      WHERE d.business_id=ANY($1::bigint[])) links,
    (SELECT COALESCE(SUM(quantity),0)::text FROM inventory WHERE business_id=ANY($1::bigint[])) quantity,
    (SELECT COALESCE(SUM(quantity),0)::text FROM inventory_location_balances WHERE business_id=ANY($1::bigint[])) located,
    (SELECT COALESCE(SUM(quantity),0)::text FROM inventory_lot_location_balances WHERE business_id=ANY($1::bigint[])) lot_located`,
  [businessIds])).rows[0];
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
  if (await pause.count()) { await pause.click(); await overlay.waitFor({ state: 'detached' }); }
  else if (await overlay.count()) throw new Error('Onboarding must be dismissed through its normal pause action');
}

async function openStock(merchant, existingPage) {
  const page = existingPage || await merchant.context.newPage();
  page.setDefaultTimeout(15000);
  if (!existingPage) page.on('pageerror', error => pageErrors.push(error.message));
  await page.goto(origin + '/');
  const profile = page.locator('[data-account-role="merchant"]');
  await profile.waitFor({ state: 'visible' }); await dismissGuide(page);
  const switched = page.waitForResponse(response => response.url() === origin + '/api/me/active-role' && response.request().method() === 'PATCH');
  await profile.click(); assert.equal((await switched).status(), 200);
  await page.waitForFunction(() => window.BusinessLifeProfileState?.surface === 'profile' && window.BusinessLifeProfileState?.activeRole === 'merchant');
  await dismissGuide(page);
  await page.locator('#merchantStockTopButton').click();
  await page.locator('#viewStock:not(.hidden) #receiptIntelligenceButton').waitFor({ state: 'visible' });
  return page;
}

async function closeReceipt(page) {
  if (await page.locator('.riOverlay').count()) {
    await page.locator('.riOverlay .riClose').click();
    await page.locator('.riOverlay').waitFor({ state: 'detached' });
  }
}

async function selectReceipt(page, doc) {
  await closeReceipt(page);
  await page.locator('#receiptIntelligenceButton').click();
  await page.locator('[data-ri-document="' + doc.id + '"]').click();
}

async function reviewThroughUI(page, doc, items) {
  await selectReceipt(page, doc);
  await page.locator('#riManual').waitFor({ state: 'visible' });
  assert.equal(await page.locator('#riAnalyze').count(), 0, 'No external AI processing action when provider is disabled');
  await page.locator('#riManual [name="vendor"]').fill(doc.vendor);
  await page.locator('#riManual [name="issued"]').fill('2026-11-30');
  await page.locator('#riManual [name="total"]').fill('80');
  await page.locator('#riAdd').click();
  for (const [index, item] of items.entries()) {
    const line = page.locator('.riManualLine').nth(index);
    await line.locator('[data-name]').fill(item.name);
    await line.locator('[data-qty]').fill(index ? '0.5' : '1');
    await line.locator('[data-unit]').fill('kg');
    await line.locator('[data-cost]').fill(index ? '30' : '50');
  }
  const saved = page.waitForResponse(response => response.url() === origin + VAULT + '/' + doc.id + '/intelligence/manual');
  await page.locator('#riManual button[type="submit"]').click();
  assert.equal((await saved).status(), 201, 'Actual UI creates a manual draft');
  await page.locator('#riReview').waitFor({ state: 'visible' });
  for (const [index, item] of items.entries()) {
    const line = page.locator('[data-review-line="' + index + '"]');
    await line.locator('[data-action]').selectOption('receive');
    await line.locator('[data-product]').selectOption(String(item.id));
    await line.locator('[data-physical]').fill(index ? '0.5' : '1');
    await line.locator('[data-verified-unit]').selectOption('kg');
    await line.locator('[data-confirmed-cost]').fill(index ? '30' : '50');
  }
  const reviewed = page.waitForResponse(response => response.url() === origin + VAULT + '/' + doc.id + '/intelligence/review');
  await page.locator('#riReview button[type="submit"]').click();
  assert.equal((await reviewed).status(), 200, 'Actual UI saves explicit two-line review');
}

async function noOverflow(page, label) {
  const sizes = await page.evaluate(() => {
    const panel = document.querySelector('.riPanel');
    return { viewport: innerWidth, document: document.documentElement.scrollWidth,
      panel: panel && { content: panel.scrollWidth, width: panel.clientWidth, right: panel.getBoundingClientRect().right } };
  });
  assert.ok(sizes.document <= sizes.viewport, label + ': page fits mobile viewport');
  if (sizes.panel) {
    assert.ok(sizes.panel.content <= sizes.panel.width, label + ': receipt form has no horizontal overflow');
    assert.ok(sizes.panel.right <= sizes.viewport, label + ': receipt panel fits mobile viewport');
  }
}
async function screenshot(page, name) {
  if (evidence) await page.screenshot({ path: join(evidence, name + '.png') });
}

async function holdPrepare(page, doc) {
  const ready = deferred(), resume = deferred(), finished = deferred(); let used = false;
  ready.promise.catch(() => {}); finished.promise.catch(() => {});
  releases.push(() => resume.resolve());
  const handler = async route => {
    if (used || route.request().method() !== 'POST' || Number(route.request().postDataJSON().document_id) !== doc.id) return route.continue();
    used = true;
    try {
      const response = await route.fetch(); assert.equal(response.status(), 200);
      assert.equal((await response.json()).can_receive, true);
      ready.resolve(); await resume.promise;
      await route.fulfill({ response }); finished.resolve();
    } catch (error) { ready.reject(error); finished.reject(error); await route.abort().catch(() => {}); }
  };
  await page.route(origin + API + '/prepare', handler);
  return { ready: () => bounded(ready.promise, 'delayed authentic preparation'), async release() {
    const delivered = page.waitForResponse(response => response.url() === origin + API + '/prepare' &&
      response.request().method() === 'POST' && Number(response.request().postDataJSON().document_id) === doc.id);
    resume.resolve(); await bounded(finished.promise, 'preparation response release');
    await (await delivered).finished();
    await page.unroute(origin + API + '/prepare', handler);
    // Drain the actual fetch/JSON continuation before checking the replacement view.
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  } };
}

try {
  browser = await chromium.launch({ headless: true,
    ...(process.env.RECEIPT_RECEIVING_BROWSER_CHANNEL ? { channel: process.env.RECEIPT_RECEIVING_BROWSER_CHANNEL } : {}),
    ...(process.env.RECEIPT_RECEIVING_BROWSER_EXECUTABLE ? { executablePath: process.env.RECEIPT_RECEIVING_BROWSER_EXECUTABLE } : {}) });
  const guest = await browser.newContext({ ignoreHTTPSErrors: true });
  const health = await guest.request.get(origin + '/health');
  assert.equal(health.status(), 200);
  assert.equal((await health.json()).deployment.revision, revision.slice(0, 12));
  const html = await (await guest.request.get(origin + '/')).text();
  assert.equal([...html.matchAll(/<script[^>]+src=["']([^"']+)["']/g)]
    .filter(match => new URL(match[1], origin).pathname === '/receipt-intelligence-ui.js').length, 1);
  for (const [name, hash] of Object.entries(assetHashes)) {
    const served = await guest.request.get(origin + '/' + name);
    assert.equal(served.status(), 200);
    assert.equal(crypto.createHash('sha256').update(await served.body()).digest('hex'), hash, 'Exact shipped asset: ' + name);
  }
  assert.equal((await guest.request.post(origin + API + '/prepare', { data: {} })).status(), 401);
  checks.push('Exact gateway revision and both actual UI assets; anonymous receiving denied');

  const merchant = await actor('merchant', 'merchant'), nextMerchant = await actor('new-session-merchant', 'merchant');
  const a = await business(merchant, 'A'), b = await business(merchant, 'B'), other = await business(nextMerchant, 'C');
  const items = [await stock(a, merchant, 'Rice'), await stock(a, merchant, 'Sugar')];
  const original = await receipt(a, merchant, 'original'), pending = await receipt(a, merchant, 'pending');
  const bReceipt = await receipt(b, merchant, 'business-B'), cReceipt = await receipt(other, nextMerchant, 'session-C');
  await request(merchant, '/api/accounting/active-workspace', { method: 'PATCH', data: { business_id: a } });
  await request(nextMerchant, '/api/accounting/active-workspace', { method: 'PATCH', data: { business_id: other } });
  const before = await economics([a, b, other]);
  const page = await openStock(merchant);
  let commitPosts = 0;
  page.on('request', req => { if (req.url() === origin + API && req.method() === 'POST') commitPosts++; });
  await reviewThroughUI(page, original, items);
  await page.locator('[data-ri-receive-form]').waitFor({ state: 'visible' });
  assert.deepEqual(await economics([a, b, other]), before, 'Draft, review and preflight leave every economic table unchanged');
  await page.locator('[data-ri-receive-form] button[type="submit"]').click();
  assert.equal(commitPosts, 0, 'Browser required physical checkbox prevents implicit confirmation');
  for (const item of items) await page.locator('[data-ri-stock="' + item.id + '"] [data-ri-location]').selectOption(String(item.locationId));
  await page.locator('[data-ri-confirm]').check();
  await noOverflow(page, 'Two-line receiving'); await screenshot(page, 'review-and-explicit-confirmation');
  checks.push('Actual Merchant Account Home → Stock → receipt transcription, mapped two-line review, explicit locations and physical confirmation at 390px');

  const committed = deferred(); let originalBody, originalResult, intercepted = false;
  const loseAck = async route => {
    if (intercepted || route.request().method() !== 'POST') return route.continue();
    intercepted = true;
    try {
      originalBody = route.request().postDataJSON();
      assert.equal(route.request().headers()['x-abl-inventory-origin-business'], String(a));
      const actual = await route.fetch(); assert.equal(actual.status(), 201);
      originalResult = await actual.json();
      assert.equal(originalResult.status, 'received'); assert.equal(originalResult.purchases.length, 2);
      assert.equal(originalResult.payment_recorded, false); assert.equal(originalResult.expense_recorded, false);
      await route.fulfill({ response: actual, body: '{"status":', contentType: 'application/json' }); committed.resolve();
    } catch (error) { committed.reject(error); await route.abort().catch(() => {}); }
  };
  await page.route(origin + API, loseAck);
  await page.locator('[data-ri-receive-form] button[type="submit"]').click();
  await bounded(committed.promise, 'canonical two-item commit followed by lost acknowledgement');
  await page.locator('[data-ri-check]').waitFor({ state: 'visible' });
  assert.match(await page.locator('.riReceiving').innerText(), /Stock may already have been received/);
  await screenshot(page, 'unknown-acknowledgement-keeps-original-intent');
  await page.unroute(origin + API, loseAck);
  const reconcile = page.waitForResponse(response => response.url() === origin + API + '/reconcile');
  await page.locator('[data-ri-check]').click();
  const reconciled = await reconcile;
  assert.equal(reconciled.status(), 200); assert.deepEqual(reconciled.request().postDataJSON(), originalBody);
  assert.equal((await reconciled.json()).receiving_id, originalResult.receiving_id);
  await page.getByRole('heading', { name: 'Stock receipt recorded', exact: true }).waitFor();
  assert.equal(commitPosts, 1, 'Acknowledgement loss uses read-only original-intent reconciliation, never another commit POST');
  const after = await economics([a, b, other]);
  assert.deepEqual({ ...after, quantity: Number(after.quantity), located: Number(after.located), lot_located: Number(after.lot_located) },
    { purchases: 2, lots: 2, intents: 2, receivings: 1, money: 0, links: 2, quantity: 1500, located: 1500, lot_located: 1500 });
  for (const [index, item] of items.entries()) {
    const proof = await pool.query(`SELECT p.id,p.transaction_id,p.base_quantity,p.total_cost,l.id lot_id,
      l.quantity_received_base,l.quantity_remaining_base,ll.location_id,ll.quantity located,i.quantity stock
      FROM inventory_purchases p JOIN inventory i ON i.id=p.inventory_id
      JOIN supply_lots l ON l.business_id=p.business_id AND l.inventory_id=p.inventory_id AND l.internal_lot_code='INV-'||p.business_id||'-'||p.id
      JOIN inventory_lot_location_balances ll ON ll.lot_id=l.id AND ll.inventory_id=p.inventory_id AND ll.business_id=p.business_id
      JOIN inventory_purchase_intents intent ON intent.purchase_id=p.id AND intent.account_id=$3 AND intent.committed_at IS NOT NULL
      JOIN merchant_purchase_document_links link ON link.link_kind='inventory_purchase' AND link.linked_id=p.id AND link.document_id=$4
      WHERE p.business_id=$1 AND p.inventory_id=$2`, [a, item.id, merchant.id, original.id]);
    assert.equal(proof.rowCount, 1); const row = proof.rows[0];
    assert.equal(row.transaction_id, null); assert.equal(Number(row.location_id), item.locationId);
    for (const field of ['base_quantity', 'quantity_received_base', 'quantity_remaining_base', 'located', 'stock'])
      assert.equal(Number(row[field]), index ? 500 : 1000, 'Canonical ' + field);
    assert.equal(Number(row.total_cost), index ? 30 : 50);
    const result = originalResult.purchases.find(purchase => Number(purchase.inventory_id) === item.id);
    assert.equal(Number(result.purchase_id), Number(row.id)); assert.equal(Number(result.lot_id), Number(row.lot_id));
  }
  assert.equal(await page.locator('.riReceiving a').getAttribute('href'), VAULT + '/' + original.id + '/file?business_id=' + a);
  await noOverflow(page, 'Confirmed receipt'); await screenshot(page, 'canonical-receiving-confirmed');
  checks.push('One explicit stock-only commit creates exactly two purchases, lots, locations, source links and intents; zero Money; lost acknowledgement reconciles the original payload without another commit');

  // Hold a real read-only prepare response, then replace the selected receipt.
  const receiptGate = await holdPrepare(page, pending);
  await reviewThroughUI(page, pending, items); await receiptGate.ready();
  await selectReceipt(page, original);
  await page.getByRole('heading', { name: 'Stock receipt recorded', exact: true }).waitFor();
  await receiptGate.release();
  assert.equal(await page.locator('[data-ri-receive-form]').count(), 0);
  assert.match(await page.locator('.riReceiving').innerText(), /Stock receipt recorded/);
  assert.deepEqual(await economics([a, b, other]), after);
  checks.push('Delayed preparation of another receipt cannot replace the confirmed receipt or enable a stale confirmation');

  // Use the shipped workspace selector, not an injected business-state mutation.
  const businessGate = await holdPrepare(page, pending);
  await selectReceipt(page, pending); await businessGate.ready(); await closeReceipt(page);
  await page.locator('#businessWorkspaceSelect').selectOption(String(b));
  await page.waitForFunction(id => document.querySelector('#businessWorkspaceSelect')?.value === String(id) &&
    !document.querySelector('#businessWorkspaceSelect')?.disabled, b);
  await businessGate.release();
  assert.equal(await page.locator('.riOverlay').count(), 0);
  await page.locator('#receiptIntelligenceButton').click();
  await page.locator('[data-ri-document="' + bReceipt.id + '"]').waitFor();
  assert.equal(await page.locator('[data-ri-document="' + pending.id + '"]').count(), 0);
  assert.equal(await page.locator('[data-ri-receive-form]').count(), 0);
  await closeReceipt(page); await page.locator('#businessWorkspaceSelect').selectOption(String(a));
  await page.waitForFunction(id => document.querySelector('#businessWorkspaceSelect')?.value === String(id) &&
    !document.querySelector('#businessWorkspaceSelect')?.disabled, a);
  checks.push('Actual workspace switch preserves business isolation while stale preparation finishes');

  // Rotate real cookies through canonical logout/login without reloading first,
  // so the old module's pending response must honor the new session boundary.
  const sessionGate = await holdPrepare(page, pending);
  await selectReceipt(page, pending); await sessionGate.ready();
  await request(merchant, '/api/auth/logout', { method: 'POST', data: {} });
  await login(merchant.context, nextMerchant);
  await sessionGate.release();
  assert.equal(await page.locator('[data-ri-receive-form]').count(), 0, 'Former session cannot paint receiving controls');
  assert.equal(commitPosts, 1);
  await openStock(merchant, page);
  await page.locator('#receiptIntelligenceButton').click();
  await page.locator('[data-ri-document="' + cReceipt.id + '"]').waitFor();
  assert.equal(await page.locator('[data-ri-document="' + pending.id + '"]').count(), 0);
  assert.equal(await page.locator('[data-ri-document="' + original.id + '"]').count(), 0);
  assert.deepEqual(await economics([a, b, other]), after);
  assert.equal((await pool.query("SELECT COUNT(*)::int count FROM receipt_intelligence_drafts WHERE business_id=ANY($1::bigint[]) AND provider<>'manual'", [[a, b, other]])).rows[0].count, 0);
  assert.deepEqual(pageErrors, [], 'No JavaScript errors in actual receipt journeys');
  await screenshot(page, 'rotated-session-private-receipt-isolation');
  checks.push('Canonical cookie session rotation discards old receiving controls; new account sees only its private receipts; zero provider calls and no additional writes');
  const result = { status: 'PASS', revision, asset_sha256: assetHashes, browser: browser.version(), viewport,
    gateway: 'full application on disposable loopback PostgreSQL', synthetic_data: true,
    private_original: 'synthetic metadata reference only; upload and scanning belong to isolated Preview acceptance',
    real_http_authentication: true, real_canonical_stock_writes: true, money_transactions: 0,
    external_providers: 'disabled', physical_android: false, deployed_preview: false, production: false, checks };
  if (evidence) writeFileSync(join(evidence, 'result.json'), JSON.stringify(result, null, 2));
  console.log(JSON.stringify(result, null, 2));
} catch (error) {
  if (evidence) {
    const pages = browser?.contexts().flatMap(context => context.pages()) || [];
    await pages.at(-1)?.screenshot({ path: join(evidence, 'failure.png') }).catch(() => {});
    writeFileSync(join(evidence, 'result.json'), JSON.stringify({ status: 'FAIL', revision, asset_sha256: assetHashes,
      viewport, checks, error: error.message }, null, 2));
  }
  throw error;
} finally {
  for (const release of releases) release();
  await browser?.close();
  edge.closeAllConnections(); await new Promise(resolve => edge.close(resolve));
  await pool.end(); rmSync(temp, { recursive: true, force: true });
}
