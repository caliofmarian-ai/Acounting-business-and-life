import test from 'node:test';
import assert from 'node:assert/strict';
import { TARGETS, releasePlan, validateTarget, verifyHealth, publicGet, digest } from '../scripts/release-get-proof.mjs';
const revision = '0123456789abcdef0123456789abcdef01234567';
const good = { ok: true, db: true, deployment: { environment: 'production', revision: revision.slice(0, 12) } };
test('only exact revisions and fixed targets are accepted', () => {
  assert.deepEqual(validateTarget({ target: 'production', revision }), { target: 'production', revision });
  for (const value of ['', 'main', revision.slice(0, 12), revision + 'x', '$(echo test)']) {
    assert.throws(() => validateTarget({ target: 'production', revision: value }));
  }
  for (const target of ['https://other.example', 'localhost', 'constructor', '__proto__', null]) {
    assert.throws(() => validateTarget({ target, revision }));
  }
  assert.equal(TARGETS.production.origin, 'https://caliof.com');
  assert.equal(TARGETS.preview.origin, 'https://preview.caliof.com');
});
test('main push verifies its literal source, independent of stale manual pins', () => {
  assert.deepEqual(releasePlan('push', { ref: 'refs/heads/main' }, revision, { targets: [] }),
    { include: [{ target: 'production', revision }] });
  assert.throws(() => releasePlan('push', { ref: 'refs/heads/other' }, revision, {}));
});
test('explicit manual and PR checks validate every target and refuse duplicates', () => {
  const target = { target: 'preview', revision };
  assert.deepEqual(releasePlan('workflow_dispatch', { inputs: target }, null, null), { include: [target] });
  assert.deepEqual(releasePlan('pull_request', {}, null, { targets: [target] }), { include: [target] });
  for (const targets of [[], [target, target], [{ target: 'preview', revision: 'main' }], null]) {
    assert.throws(() => releasePlan('pull_request', {}, null, { targets }));
  }
  assert.throws(() => releasePlan('schedule', {}, revision, {}));
});
test('health binds environment, database, application and exact advertised prefix', () => {
  assert.deepEqual(verifyHealth(good, 'production', revision), good.deployment);
  for (const body of [
    { ...good, ok: false }, { ...good, db: false }, {},
    { ...good, deployment: { ...good.deployment, revision: 'aaaaaaaaaaaa' } },
    { ...good, deployment: { ...good.deployment, environment: 'qa' } }
  ]) assert.throws(() => verifyHealth(body, 'production', revision));
  assert.throws(() => verifyHealth(good, 'preview', revision));
});
test('network transport emits only unauthenticated GET with a fixed path and refuses redirects', async () => {
  const seen = [];
  const fetcher = async (url, options) => {
    seen.push({ url, options });
    return new Response('ok', { status: 200, headers: { 'Content-Type': 'text/plain' } });
  };
  const response = await publicGet('production', '/health', fetcher);
  assert.equal(response.status, 200);
  assert.equal(seen[0].url, 'https://caliof.com/health');
  assert.equal(seen[0].options.method, 'GET');
  assert.equal(seen[0].options.credentials, 'omit');
  assert.equal(seen[0].options.redirect, 'error');
  assert.equal(seen[0].options.body, undefined);
  assert.equal(seen[0].options.headers.Authorization, undefined);
  assert.equal(seen[0].options.headers.Cookie, undefined);
  for (const path of ['/api/payments', '//other.example', '/health?redirect=x', '/api/orders/operator/logout']) {
    await assert.rejects(publicGet('production', path, fetcher));
  }
  await assert.rejects(publicGet('production', '/health', async () => ({
    redirected: true, arrayBuffer: async () => new ArrayBuffer(0)
  })));
  assert.equal(seen.length, 1);
});
test('static content proof detects byte changes including a trailing newline', () => {
  assert.equal(digest('a'), digest(Buffer.from('a')));
  assert.notEqual(digest('a'), digest('a\n'));
});
