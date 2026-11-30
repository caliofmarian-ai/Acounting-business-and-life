import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const TARGETS = Object.freeze({
  production: Object.freeze({ origin: 'https://caliof.com', environment: 'production' }),
  preview: Object.freeze({ origin: 'https://preview.caliof.com', environment: 'qa' })
});
export const ASSETS = Object.freeze([
  ['public/merchant-operator.html', '/operator'],
  ['public/merchant-operator-ui.js', '/merchant-operator-ui.js'],
  ['public/merchant-operator.css', '/merchant-operator.css'],
  ['public/merchant-team-ui.js', '/merchant-team-ui.js'],
  ['public/marketplace-ui.js', '/marketplace-ui.js'],
  ['public/marketplace.css', '/marketplace.css'],
  ['public/orders-ui.js', '/orders-ui.js'],
  ['public/orders.css', '/orders.css'],
  ['public/orders-receivable-view.js', '/orders-receivable-view.js'],
  ['public/order-sales-documents-ui.js', '/order-sales-documents-ui.js'],
  ['public/notifications-ui.js', '/notifications-ui.js'],
  ['public/profile-settings-ui.js', '/profile-settings-ui.js'],
  ['public/receipt-intelligence-ui.js', '/receipt-intelligence-ui.js'],
  ['public/receipt-receiving-ui.js', '/receipt-receiving-ui.js', 'optional']
]);
const PUBLIC_PATHS = new Set([
  '/health', '/', '/help/account-access/status.json', '/help/account-access',
  '/api/orders/operator/session', '/admin/account-access', ...ASSETS.map(x => x[1])
]);
export function validateTarget(value) {
  assert.ok(value && Object.hasOwn(TARGETS, value.target), 'INVALID_TARGET');
  assert.match(value.revision, /^[a-f0-9]{40}$/, 'EXACT_SOURCE_REVISION_REQUIRED');
  return { target: value.target, revision: value.revision };
}
export function releasePlan(eventName, event, sha, pins) {
  let targets;
  if (eventName === 'push') {
    assert.equal(event.ref, 'refs/heads/main', 'MAIN_PUSH_REQUIRED');
    targets = [{ target: 'production', revision: sha }];
  } else if (eventName === 'workflow_dispatch') {
    targets = [{ target: event.inputs?.target, revision: event.inputs?.revision }];
  } else if (eventName === 'pull_request') {
    targets = pins?.targets;
  } else {
    throw new Error('UNSUPPORTED_EVENT');
  }
  assert.ok(Array.isArray(targets) && targets.length >= 1 && targets.length <= 2, 'INVALID_TARGET_COUNT');
  targets = targets.map(validateTarget);
  assert.equal(new Set(targets.map(x => x.target)).size, targets.length, 'DUPLICATE_TARGET');
  return { include: targets };
}
export function verifyHealth(body, target, revision) {
  validateTarget({ target, revision });
  assert.equal(body?.ok, true, 'APPLICATION_UNHEALTHY');
  assert.equal(body?.db, true, 'DATABASE_UNHEALTHY');
  assert.equal(body?.deployment?.environment, TARGETS[target].environment, 'ENVIRONMENT_MISMATCH');
  assert.equal(body?.deployment?.revision, revision.slice(0, 12), 'REVISION_MISMATCH');
  return { environment: body.deployment.environment, revision: body.deployment.revision };
}
export function digest(value) {
  return createHash('sha256').update(value).digest('hex');
}
export async function publicGet(target, path, fetcher = fetch) {
  assert.ok(Object.hasOwn(TARGETS, target), 'INVALID_TARGET');
  assert.ok(PUBLIC_PATHS.has(path), 'UNAPPROVED_PUBLIC_PATH');
  const response = await fetcher(TARGETS[target].origin + path, {
    method: 'GET', redirect: 'error', credentials: 'omit',
    headers: { 'Cache-Control': 'no-cache', 'User-Agent': 'Business-Life-Release-GET-Proof/1' },
    signal: AbortSignal.timeout(20000)
  });
  assert.equal(response.redirected, false, 'REDIRECT_REFUSED');
  const bytes = Buffer.from(await response.arrayBuffer());
  assert.ok(bytes.length <= 2 * 1024 * 1024, 'RESPONSE_TOO_LARGE');
  return { status: response.status, bytes, contentType: response.headers.get('content-type') || '',
    cacheControl: response.headers.get('cache-control') || '' };
}
function json(response) {
  assert.match(response.contentType, /application\/json/i, 'JSON_RESPONSE_REQUIRED');
  return JSON.parse(response.bytes.toString('utf8'));
}
export async function proveRelease({ target, revision, sourceRoot, fetcher = fetch, waitMs = 0, sleep = delay }) {
  validateTarget({ target, revision });
  assert.ok(Number.isInteger(waitMs) && waitMs >= 0 && waitMs <= 720000, 'INVALID_WAIT');
  const checkoutRevision = execFileSync('git', ['rev-parse', 'HEAD'], {
    cwd: sourceRoot, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore']
  }).trim();
  assert.equal(checkoutRevision, revision, 'SOURCE_CHECKOUT_MISMATCH');
  const expected = ASSETS.flatMap(([file, path, optional]) => {
    if (!existsSync(join(sourceRoot, file))) {
      assert.equal(optional, 'optional', 'REQUIRED_SOURCE_ASSET_MISSING: ' + file);
      return [];
    }
    return [{ file, path, sha256: digest(readFileSync(join(sourceRoot, file))) }];
  });
  const deadline = Date.now() + waitMs;
  let health;
  for (;;) {
    try {
      const response = await publicGet(target, '/health', fetcher);
      assert.equal(response.status, 200, 'HEALTH_HTTP_STATUS');
      health = verifyHealth(json(response), target, revision);
      break;
    } catch (error) {
      if (Date.now() >= deadline) throw new Error('EXPECTED_RELEASE_NOT_HEALTHY', { cause: error });
      await sleep(Math.min(5000, Math.max(0, deadline - Date.now())));
    }
  }
  const assets = [];
  for (const asset of expected) {
    const response = await publicGet(target, asset.path, fetcher);
    assert.equal(response.status, 200, 'ASSET_HTTP_STATUS: ' + asset.path);
    assert.equal(digest(response.bytes), asset.sha256, 'DEPLOYED_ASSET_MISMATCH: ' + asset.path);
    assets.push({ path: asset.path, sha256: asset.sha256, bytes: response.bytes.length });
  }
  const root = await publicGet(target, '/', fetcher);
  assert.equal(root.status, 200, 'APPLICATION_ENTRY_HTTP_STATUS');
  assert.match(root.contentType, /text\/html/i, 'APPLICATION_HTML_REQUIRED');
  const html = root.bytes.toString('utf8');
  assert.match(html, /merchant-team-ui\.js/, 'OWNER_TEAM_ENTRY_MISSING');
  assert.doesNotMatch(html, /merchant-voice-order-ui\.js/, 'OWNER_AI_UI_MUST_REMAIN_OFF');
  const availability = await publicGet(target, '/help/account-access/status.json', fetcher);
  assert.equal(availability.status, 200, 'PUBLIC_INTAKE_STATUS');
  assert.equal(json(availability).available, false, 'PUBLIC_INTAKE_MUST_REMAIN_OFF');
  const guidance = await publicGet(target, '/help/account-access', fetcher);
  assert.equal(guidance.status, 200, 'RECOVERY_GUIDANCE_STATUS');
  assert.match(guidance.cacheControl, /no-store/i, 'RECOVERY_GUIDANCE_NO_STORE');
  assert.doesNotMatch(guidance.bytes.toString('utf8'), /<(?:form|input|textarea|select)\b/i, 'DISABLED_INTAKE_HAS_INPUT');
  const privateDenials = [];
  for (const path of ['/api/orders/operator/session', '/admin/account-access']) {
    const response = await publicGet(target, path, fetcher);
    assert.equal(response.status, 401, 'ANONYMOUS_PRIVATE_ROUTE_DENIAL: ' + path);
    assert.match(response.cacheControl, /no-store/i, 'PRIVATE_DENIAL_NO_STORE: ' + path);
    privateDenials.push({ path, status: response.status });
  }
  const after = await publicGet(target, '/health', fetcher);
  assert.equal(after.status, 200, 'FINAL_HEALTH_HTTP_STATUS');
  assert.deepEqual(verifyHealth(json(after), target, revision), health, 'RELEASE_CHANGED_DURING_PROOF');
  return { status: 'PASS', target, origin: TARGETS[target].origin, expected_source_revision: revision,
    observed_health: health, observed_at: new Date().toISOString(), assets, private_denials: privateDenials,
    public_intake_available: false, ai_owner_ui_enabled: false,
    authenticated: false, methods: ['GET'], financial_scenarios: false, deployment_success_verified_by_this_script: false };
}
async function main() {
  if (process.argv[2] === '--plan') {
    const event = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, 'utf8'));
    const pins = JSON.parse(readFileSync(join(ROOT, '.github/release-get-proof-pins.json'), 'utf8'));
    const matrix = releasePlan(process.env.GITHUB_EVENT_NAME, event, process.env.GITHUB_SHA, pins);
    console.log('matrix=' + JSON.stringify(matrix));
    return;
  }
  assert.equal(process.argv.length, 2, 'UNEXPECTED_ARGUMENT');
  const result = await proveRelease({
    target: process.env.RELEASE_GET_TARGET, revision: process.env.RELEASE_GET_REVISION,
    sourceRoot: resolve(process.env.RELEASE_GET_SOURCE_ROOT || '.'),
    waitMs: 720000
  });
  writeFileSync(process.env.RELEASE_GET_OUTPUT || 'release-get-proof.json', JSON.stringify(result, null, 2) + '\n');
  console.log(JSON.stringify(result, null, 2));
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch(error => { console.error(error.message); process.exitCode = 1; });
}
