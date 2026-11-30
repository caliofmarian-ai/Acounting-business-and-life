// Real Chrome + canonical HTTPS gateway + disposable PostgreSQL. Staff identity,
// PIN attempts, confirmation, stock reservations and attribution use real APIs.
// Only selected response transports are delayed or malformed. No paid AI,
// microphone, email, payment, Production or physical Android action is exercised.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import http from 'node:http';
import https from 'node:https';
import pg from 'pg';
import { assertTerminal863Safety, createTerminal863Fixture, cleanupTerminal863Fixture, terminal863Http } from '../qa-merchant-team-terminal-863.js';
import { TERMINAL_COOKIE } from '../merchant-team-terminal-core.js';

const base = 'http://127.0.0.1:3000';
const revision = process.env.STAFF_TERMINAL_BROWSER_REVISION || '';
const safety = assertTerminal863Safety({ base });
if (!safety.ci || process.env.PAYMONGO_LIVE_ENABLED !== 'false'
  || !/^[a-f0-9]{40}$/i.test(revision) || process.env.RAILWAY_GIT_COMMIT_SHA !== revision
  || Object.entries(process.env).some(([key, value]) => /^(?:OPENAI_API_KEY|RESEND_API_KEY|PAYMONGO_SECRET_KEY|(?:WEB_PUSH_)?VAPID_(?:PUBLIC|PRIVATE)_KEY)$/.test(key) && value)) {
  throw new Error('Staff browser acceptance requires the exact disposable CI environment/revision and disabled external transports.');
}
const evidence = process.env.STAFF_TERMINAL_BROWSER_EVIDENCE_DIR;
if (evidence) mkdirSync(evidence, { recursive: true });
const pool = new pg.Pool(), checks = [], fixtures = [], contexts = [], releases = [], pageErrors = [], voiceCalls = [];
let browser, edge, temp, origin;
const ownerHttp = terminal863Http(base);
const endpoint = suffix => '/api/orders/operator' + suffix;
function deferred() { let resolve;const promise = new Promise(done => { resolve = done; });return { promise, resolve }; }
async function bounded(promise, label) {
  let timer;
  try { return await Promise.race([promise, new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(label)), 15000); })]); }
  finally { clearTimeout(timer); }
}
async function check(name, work) {
  try { await work();checks.push({ name, passed: true });console.log('PASS ' + name); }
  catch (error) {
    // Browser call logs can contain a synthetic PIN or one-time pairing URL.
    // Record the bounded check name/type, never raw exceptions or request data.
    checks.push({ name, passed: false, error_type: error?.name || 'Error' });
    console.error('FAIL ' + name);throw new Error('Staff terminal browser check failed');
  }
}
const settled = page => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
async function noOverflow(page) {
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 2), true, 'Mobile viewport must not overflow');
}
async function screenshot(page, name) { if (evidence) await page.screenshot({ path: join(evidence, name + '.png'), fullPage: true }); }
async function feedback(page, pattern) {
  await page.waitForFunction(expression => new RegExp(expression, 'i').test(document.getElementById('status')?.textContent || ''), pattern);
}
async function owner(fixture, path, options) { return ownerHttp(path, { token: fixture.ownerToken, ...options }); }
async function freshPair(fixture) {
  const response = await owner(fixture, '/api/orders/team/terminal/pair', { method: 'POST', body: { business_id: fixture.businessId } });
  assert.equal(response.status, 200);assert.match(response.json?.pair_code || '', /^[A-Za-z0-9_-]{30,100}$/);
  return response.json.pair_code;
}
async function pair(page, fixture, { navigate = false, code = fixture.pairCode } = {}) {
  if (navigate) {
    const [initial, response] = await Promise.all([
      page.waitForResponse(response => new URL(response.url()).pathname === endpoint('/session')),
      page.goto(origin + '/operator#pair=' + encodeURIComponent(code))
    ]);assert.equal(response.status(), 200);
    assert.equal(initial.status(), 401, 'An unpaired browser must not inherit the owner session');
    await page.waitForFunction(expected => document.getElementById('pairCode')?.value === expected, code);
    assert.equal(new URL(page.url()).hash, '', 'The private fragment must be removed from history');
  } else await page.locator('#pairCode').fill(code);
  await page.locator('#pairLookup button').click();
  await page.locator('#operatorChoice option[value="' + fixture.operatorId + '"]').waitFor({ state: 'attached' });
  await page.locator('#operatorChoice').selectOption(fixture.operatorId);
  await page.locator('#operatorPin').fill(fixture.pin);await page.locator('#shiftLogin button').click();
  await page.locator('#workPanel').waitFor({ state: 'visible' });
  await page.waitForFunction(expected => document.getElementById('operatorName')?.textContent === expected, fixture.operatorName);
  await page.locator('#manualProduct option').filter({ hasText: fixture.productName }).waitFor({ state: 'attached' });
  assert.equal(await page.locator('#operatorPin').inputValue(), '');
  const cookies = await page.context().cookies(origin), staff = cookies.find(cookie => cookie.name === TERMINAL_COOKIE);
  assert.ok(staff?.secure && staff.httpOnly && staff.sameSite === 'Strict', 'Pairing issues the real restricted secure session');
  assert.equal(cookies.some(cookie => cookie.name === '__Host-abl_session'), false, 'Owner credentials never enter the browser');
  await noOverflow(page);
}
async function draft(page, fixture) {
  await page.locator('#customerName').fill(fixture.customerName);
  const value = await page.locator('#manualProduct option').filter({ hasText: fixture.productName }).getAttribute('value');
  await page.locator('#manualProduct').selectOption(value);await page.locator('#manualQuantity').fill('2');
  await page.locator('#addItem').click();
  await page.waitForFunction(name => document.getElementById('draft')?.textContent.includes(name), fixture.productName);
}
async function quote(page) {
  await page.locator('#quote').click();await page.locator('#reviewPanel').waitFor({ state: 'visible' });
  await page.locator('#confirmButton:enabled').waitFor();await noOverflow(page);
}
async function confirm(page, pin) {
  await page.locator('#confirmationPin').fill(pin);
  const [response] = await Promise.all([
    page.waitForResponse(result => new URL(result.url()).pathname === endpoint('/confirm') && result.request().method() === 'POST'),
    page.locator('#confirmButton').click()
  ]);return response;
}
async function counts(fixture) {
  return (await pool.query(`SELECT
    (SELECT COUNT(*)::int FROM orders WHERE business_id=$1) orders,
    (SELECT COUNT(*)::int FROM merchant_team_order_attribution WHERE business_id=$1) attributions,
    (SELECT COUNT(*)::int FROM order_stock_reservations WHERE business_id=$1) reservations,
    (SELECT COALESCE(SUM(quantity_reserved),0)::numeric FROM order_stock_reservations WHERE business_id=$1 AND state='reserved') reserved,
    (SELECT quantity FROM inventory WHERE id=$2 AND business_id=$1) physical,
    (SELECT COUNT(*)::int FROM order_payments p JOIN orders o ON o.id=p.order_id WHERE o.business_id=$1) payments,
    (SELECT COUNT(*)::int FROM orders WHERE business_id=$1 AND (payment_status<>'unpaid' OR paid_amount<>0)) paid_orders`,
  [fixture.businessId, fixture.inventoryId])).rows[0];
}
async function oneUnpaidOrder(fixture) {
  const result = await counts(fixture);
  for (const key of ['orders', 'attributions', 'reservations']) assert.equal(result[key], 1, key);
  assert.equal(Number(result.reserved), 2);assert.equal(Number(result.physical), 10);
  assert.equal(result.payments, 0);assert.equal(result.paid_orders, 0);
}
function canonicalPayload(request) {
  const { signed_quote, request_key, challenge_id, operator_confirmed } = request.postDataJSON();
  return { signed_quote, request_key, challenge_id, operator_confirmed };
}
async function interruptNextConfirmation(page) {
  const received = deferred();let armed = true;
  const handler = async route => {
    if (!armed) return route.continue();armed = false;
    try {
      const original = canonicalPayload(route.request());
      const response = await route.fetch();assert.equal(response.status(), 201, 'The real confirmation must commit before its response is interrupted');
      const result = await response.json();received.resolve({ original, result });
      await route.fulfill({ status: 201, contentType: 'application/json', headers: { 'Cache-Control': 'private, no-store' }, body: '{malformed' });
    } catch (error) { received.resolve({ error: error?.name || 'Error' });await route.abort().catch(() => {}); }
  };
  await page.route(origin + endpoint('/confirm'), handler);
  return { received: received.promise, stop: () => page.unroute(origin + endpoint('/confirm'), handler) };
}

try {
  await check('Exact disposable PostgreSQL target and literal gateway revision', async () => {
    const client = await pool.connect();
    try {
      assert.equal(client.connection.stream.remoteAddress, '127.0.0.1');
      assert.equal((await client.query('SELECT current_database() name')).rows[0].name, 'abl_terminal_http_ci');
    } finally { client.release(); }
    const health = await fetch(base + '/health');assert.equal(health.status, 200);
    assert.equal((await health.json()).deployment.revision, revision.slice(0, 12));
  });
  const { chromium } = await import(process.env.STAFF_TERMINAL_BROWSER_MODULE || 'playwright');
  temp = mkdtempSync(join(tmpdir(), 'staff-terminal-863-tls-'));
  execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', join(temp, 'key.pem'), '-out', join(temp, 'cert.pem'), '-days', '1', '-subj', '/CN=localhost'], { stdio: 'ignore' });
  edge = https.createServer({ key: readFileSync(join(temp, 'key.pem')), cert: readFileSync(join(temp, 'cert.pem')) }, (request, response) => {
    const upstream = http.request({ hostname: '127.0.0.1', port: 3000, path: request.url, method: request.method, headers: { ...request.headers, 'x-forwarded-proto': 'https' } }, incoming => {
      response.writeHead(incoming.statusCode, incoming.headers);incoming.pipe(response);
    });
    upstream.on('error', () => { if (!response.headersSent) response.writeHead(502);response.end(); });request.pipe(upstream);
  });
  await new Promise(resolve => edge.listen(0, '127.0.0.1', resolve));origin = 'https://127.0.0.1:' + edge.address().port;
  browser = await chromium.launch({ headless: true, channel: process.env.STAFF_TERMINAL_BROWSER_CHANNEL || 'chrome' });
  const context = await browser.newContext({ ignoreHTTPSErrors: true, viewport: { width: 390, height: 844 } });contexts.push(context);
  const page = await context.newPage();page.setDefaultTimeout(10000);
  page.on('pageerror', error => pageErrors.push(error.name));
  page.on('request', request => { if (new URL(request.url()).pathname.includes('/operator/voice/')) voiceCalls.push(request.method()); });
  const first = await createTerminal863Fixture({ pool, base, ownerAccountId: 1 });fixtures.push(first);
  const second = await createTerminal863Fixture({ pool, base, ownerAccountId: 1 });fixtures.push(second);

  await check('Exact staff UI bytes and no-store headers are served by the canonical HTTPS gateway', async () => {
    for (const [path, file] of [['/operator', 'merchant-operator.html'], ['/merchant-operator-ui.js', 'merchant-operator-ui.js'], ['/merchant-operator.css', 'merchant-operator.css']]) {
      const response = await context.request.get(origin + path);assert.equal(response.status(), 200);
      assert.equal(await response.text(), readFileSync(new URL('../public/' + file, import.meta.url), 'utf8'));
      assert.match(response.headers()['cache-control'], /no-store/);
    }
  });
  await check('Pairing fragment survives initial 401, leaves history and starts a real individual staff shift', async () => {
    await pair(page, first, { navigate: true });assert.equal(await page.locator('#aiPanel').isVisible(), false);
  });
  await check('Manual English/Filipino review produces a quote and approval without creating any order', async () => {
    await draft(page, first);await quote(page);assert.equal((await counts(first)).orders, 0);
    assert.ok((await page.locator('#confirmButton').boundingBox()).height >= 44);
    await screenshot(page, 'review-en');await page.locator('#language').selectOption('fil-PH');
    assert.match(await page.locator('#confirmButton').textContent(), /Kumpirmahin/);
    assert.match(await page.locator('#status').textContent(), /Suriin ang bawat item/);await noOverflow(page);await screenshot(page, 'review-fil');
    await page.locator('#language').selectOption('en-PH');assert.match(await page.locator('#confirmButton').textContent(), /Confirm unpaid/);
  });
  let rejectedPayload;
  await check('An incorrect individual PIN records a failed attempt without posting an order', async () => {
    const [sent, response] = await Promise.all([
      page.waitForRequest(request => new URL(request.url()).pathname === endpoint('/confirm')),
      confirm(page, '00000000')
    ]);rejectedPayload = canonicalPayload(sent);assert.equal(response.status(), 403);
    assert.equal((await response.json()).code, 'STAFF_PIN_REJECTED');await feedback(page, 'Incorrect individual PIN');
    assert.equal((await counts(first)).orders, 0);
    const attempts = await pool.query('SELECT COALESCE(SUM(attempt_count),0)::int n FROM merchant_team_pin_attempts WHERE operator_id=$1', [first.operatorId]);
    assert.equal(attempts.rows[0].n, 1);assert.equal(await page.locator('#confirmationPin').inputValue(), '');
  });
  let interrupted, recoveredOrderNumber;
  await check('Lost confirmation response preserves one committed unpaid order and locks every new-draft control', async () => {
    const loss = await interruptNextConfirmation(page);
    try {
      await confirm(page, first.pin);interrupted = await bounded(loss.received, 'Interrupted real confirmation');assert.equal(interrupted.error, undefined);
      assert.deepEqual(interrupted.original, rejectedPayload);assert.equal(interrupted.result.currency_code, 'PHP');assert.equal(Number(interrupted.result.total), 70);
      assert.equal(interrupted.result.payment_status, 'unpaid');assert.equal(interrupted.result.order_status, 'awaiting_customer_presence');
      await feedback(page, 'not confirmed');await page.locator('#uncertainWarning').waitFor({ state: 'visible' });
      for (const id of ['customerName', 'manualProduct', 'manualQuantity', 'addItem', 'quote', 'discard', 'endShift']) assert.equal(await page.locator('#' + id).isDisabled(), true, id);
      assert.equal(await page.locator('#confirmationPin').inputValue(), '');await oneUnpaidOrder(first);await screenshot(page, 'uncertain');
    } finally { await loss.stop(); }
  });
  await check('Blank-PIN retry sends the identical immutable payload and recovers the existing order without another write', async () => {
    const [request, response] = await Promise.all([
      page.waitForRequest(request => new URL(request.url()).pathname === endpoint('/confirm')), confirm(page, '')
    ]);
    assert.deepEqual(canonicalPayload(request), interrupted.original);assert.equal(request.postDataJSON().pin, '');
    assert.equal(response.status(), 200);const replay = await response.json();assert.equal(replay.replayed, true);
    assert.equal(replay.order_id, interrupted.result.order_id);assert.equal(replay.request_key, interrupted.result.request_key);assert.equal(replay.quote_hash, interrupted.result.quote_hash);
    recoveredOrderNumber = replay.order_number;await feedback(page, 'Existing order found');await oneUnpaidOrder(first);
    assert.equal(await page.locator('#reviewPanel').isVisible(), false);await screenshot(page, 'recovered');
  });
  await check('A changed Catalog price yields a bound no-order response and reopens the existing draft', async () => {
    await draft(page, first);await quote(page);
    await pool.query('UPDATE products SET selling_price=36 WHERE id=$1 AND business_id=$2', [first.productId, first.businessId]);
    try {
      const [request, response] = await Promise.all([
        page.waitForRequest(request => new URL(request.url()).pathname === endpoint('/confirm')), confirm(page, first.pin)
      ]);assert.equal(response.status(), 409);
      const denial = await response.json();assert.equal(denial.order_created, false);assert.equal(denial.business_id, first.businessId);
      assert.equal(denial.operator_id, first.operatorId);assert.equal(denial.request_key, request.postDataJSON().request_key);
      assert.equal(denial.terminal_session_id, interrupted.result.terminal_session_id);
      const signed = request.postDataJSON().signed_quote;
      assert.equal(denial.quote_hash, createHash('sha256').update(JSON.stringify(signed.quote) + '.' + signed.signature).digest('hex'));
      await feedback(page, 'No order was created');assert.equal(await page.locator('#quote').isDisabled(), false);
      assert.equal(await page.locator('#reviewPanel').isVisible(), false);await oneUnpaidOrder(first);await page.locator('#discard').click();
    } finally { await pool.query('UPDATE products SET selling_price=35 WHERE id=$1 AND business_id=$2', [first.productId, first.businessId]); }
  });
  await check('Late Orders response from the previous shift is discarded after logout and pairing another business', async () => {
    const ready = deferred(), released = deferred();releases.push(released.resolve);let armed = true;
    const handler = async route => {
      if (!armed) return route.continue();armed = false;
      try { const response = await route.fetch();assert.equal(response.status(), 200);ready.resolve(true);await released.promise;await route.fulfill({ response }); }
      catch { ready.resolve(false);await route.abort().catch(() => {}); }
    };
    await page.route(origin + endpoint('/orders'), handler);
    try {
      await page.locator('#refreshOrders').click();assert.equal(await bounded(ready.promise, 'Held old Orders response'), true);
      await page.locator('#endShift').click();await page.locator('#pairPanel').waitFor({ state: 'visible' });
      await pair(page, second);await feedback(page, 'Shift active');
      const oldResponse = page.waitForResponse(response => new URL(response.url()).pathname === endpoint('/orders'));
      released.resolve();await oldResponse;await settled(page);
      assert.equal(await page.locator('#operatorName').textContent(), second.operatorName);
      assert.equal((await page.locator('#orders').textContent()).includes(recoveredOrderNumber), false);
      assert.equal((await page.locator('#manualProduct').textContent()).includes(first.productName), false);
    } finally { released.resolve();await page.unroute(origin + endpoint('/orders'), handler); }
  });
  await check('Revoked pending shift clears private data, retains generic handoff and permits fresh pairing before explicit review acknowledgement', async () => {
    await draft(page, second);await quote(page);const loss = await interruptNextConfirmation(page);
    try { await confirm(page, second.pin);assert.equal((await bounded(loss.received, 'Second interrupted confirmation')).error, undefined);await feedback(page, 'not confirmed'); }
    finally { await loss.stop(); }
    await oneUnpaidOrder(second);
    const disabled = await owner(second, '/api/orders/team/operators/' + second.operatorId + '/disable', { method: 'PATCH', body: { business_id: second.businessId } });
    assert.equal(disabled.status, 200);assert.equal(disabled.json.disabled, true);
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await page.locator('#handoffWarning').waitFor({ state: 'visible' });await page.locator('#workPanel').waitFor({ state: 'hidden' });
    for (const id of ['orders', 'catalog', 'operatorName', 'review']) assert.equal(await page.locator('#' + id).textContent(), '');
    assert.equal(await page.locator('#customerName').inputValue(), '');assert.equal(await page.locator('#confirmationPin').inputValue(), '');
    const warning = await page.locator('#handoffWarning').textContent();assert.equal(warning.includes(second.customerName), false);assert.equal(warning.includes(second.productName), false);
    await screenshot(page, 'handoff');await pair(page, first, { code: await freshPair(first) });
    assert.equal(await page.locator('#handoffWarning').isVisible(), true);assert.equal(await page.locator('#addItem').isDisabled(), true);
    await page.locator('#resumeAfterReview').click();assert.equal(await page.locator('#addItem').isDisabled(), false);
    assert.equal(await page.locator('#handoffWarning').isVisible(), false);await oneUnpaidOrder(first);await oneUnpaidOrder(second);
  });
  await check('No uncaught browser exceptions, background AI calls or mobile overflow', async () => {
    assert.deepEqual(pageErrors, []);assert.deepEqual(voiceCalls, []);await noOverflow(page);
  });
} catch (error) {
  if (checks.at(-1)?.passed !== false) checks.push({ name: 'Browser fixture initialization', passed: false, error_type: error?.name || 'Error' });
} finally {
  for (const release of releases) release();
  for (const context of contexts) await context.close().catch(() => {});
  if (browser) await browser.close().catch(() => {});
  for (const fixture of [...fixtures].reverse()) {
    try { await cleanupTerminal863Fixture({ pool, fixture });checks.push({ name: 'Exact synthetic fixture cleanup', passed: true }); }
    catch (error) { checks.push({ name: 'Exact synthetic fixture cleanup', passed: false, error_type: error?.name || 'Error' }); }
  }
  if (edge) await new Promise(resolve => edge.close(resolve));await pool.end();if (temp) rmSync(temp, { recursive: true, force: true });
  const result = { revision, scope: 'Disposable PostgreSQL and real HTTPS canonical gateway, individual staff sessions, 390×844 browser viewport. Only response transport is controlled; no paid AI, microphone, payment, Production or physical Android test.', browser: browser?.version() || null,
    passed: checks.filter(check => check.passed).length, failed: checks.filter(check => !check.passed).length, checks };
  if (evidence) writeFileSync(join(evidence, 'result.json'), JSON.stringify(result, null, 2) + '\n');
  console.log(JSON.stringify({ revision, passed: result.passed, failed: result.failed }));
}
assert.equal(checks.filter(check => !check.passed).length, 0, 'See the bounded synthetic staff browser evidence for the failed check.');
