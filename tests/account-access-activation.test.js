import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import express from 'express';
import { accountAccessPublicEnabled, registerPublicAccountAccessRoutes } from '../server-account-access.js';

async function gateway(t, { enabled = () => false, afterParse } = {}) {
  const calls = { parse: 0, database: 0 };
  const pool = {
    async connect() { calls.database++; throw new Error('Synthetic unavailable database'); },
    async query() { calls.database++; throw new Error('Synthetic unavailable database'); }
  };
  const json = options => {
    const parse = express.json(options);
    return (req, res, next) => {
      calls.parse++;
      parse(req, res, error => { afterParse?.(); next(error); });
    };
  };
  const app = express();
  registerPublicAccountAccessRoutes(app, { pool, json, enabled, secret: () => 'synthetic-activation-test-secret' });
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = 'http://127.0.0.1:' + server.address().port;
  return { calls, base, get: path => fetch(base + path), submit: (body, headers = {}) => fetch(base + '/api/public/account-access', {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Account-Access-Request': '1', Origin: base, ...headers }, body
  }) };
}

test('public collection defaults off and accepts only the explicit activation value', () => {
  assert.equal(accountAccessPublicEnabled({}), false);
  for (const value of ['', '0', 'true', 'false', 'on', 'yes', ' 1 ', true, 1, null]) {
    assert.equal(accountAccessPublicEnabled({ ACCOUNT_ACCESS_PUBLIC_ENABLED: value }), false, String(value));
  }
  assert.equal(accountAccessPublicEnabled({ ACCOUNT_ACCESS_PUBLIC_ENABLED: '1' }), true);
});

test('disabled intake rejects malformed, oversized and cross-origin bodies before parsing or storage', async t => {
  const g = await gateway(t);
  for (const [body, headers] of [
    ['{invalid', {}], ['x'.repeat(20000), {}], ['{}', { Origin: 'https://other.example' }],
    ['not JSON', { 'Content-Type': 'text/plain', 'X-Account-Access-Request': '' }]
  ]) {
    const response = await g.submit(body, headers);
    assert.equal(response.status, 503);
    assert.equal((await response.json()).code, 'ACCOUNT_ACCESS_DISABLED');
    assert.match(response.headers.get('cache-control'), /no-store/u);
  }
  assert.deepEqual(g.calls, { parse: 0, database: 0 });
});

test('disabled canonical and static form aliases serve recovery-only guidance in both languages without a database', async t => {
  const g = await gateway(t);
  for (const path of ['/help/account-access', '/account-access', '/account-access/', '/account-access/index.html']) {
    for (const locale of ['en-PH', 'fil-PH']) {
      const response = await g.get(path + '?lang=' + locale), html = await response.text();
      assert.equal(response.status, 200);assert.match(response.headers.get('cache-control'), /no-store/u);
      assert.doesNotMatch(html, /<(?:form|input|textarea|script)\b/iu);
      assert.ok(html.includes('lang="' + locale + '"'));
      assert.match(html, /\/help\/article\/sign-in-recovery/u);
      assert.match(html, /\/help\/article\/email-verification/u);
      assert.match(html, /currently unavailable|Hindi pa magagamit/u);
    }
  }
  const status = await g.get('/help/account-access/status.json');
  assert.deepEqual(await status.json(), { available: false });
  assert.match(status.headers.get('cache-control'), /no-store/u);
  assert.deepEqual(g.calls, { parse: 0, database: 0 });
});

test('explicitly enabled status and form preserve parser and origin boundaries', async t => {
  const g = await gateway(t, { enabled: () => true });
  assert.deepEqual(await (await g.get('/help/account-access/status.json')).json(), { available: true });
  const html = await (await g.get('/help/account-access')).text();
  assert.match(html, /<form id="access-form"[^>]* hidden/u);
  assert.equal((await g.submit('{}', { Origin: 'https://other.example' })).status, 403);
  assert.equal(g.calls.parse, 0);
  assert.equal((await g.submit('{invalid')).status, 400);
  assert.equal((await g.submit('x'.repeat(20000))).status, 413);
  assert.equal(g.calls.database, 0);
  const request = JSON.stringify({ contact_email: 'activation@example.test', name: '', reason: 'sign_in', message: 'Synthetic activation fixture request.', website: '' });
  const response = await g.submit(request);
  assert.equal(response.status, 503);assert.equal((await response.json()).code, 'ACCOUNT_ACCESS_UNAVAILABLE');
  assert.equal(g.calls.database, 1);
});

test('disabling during body parsing prevents storage and updates public status', async t => {
  let enabled = true;
  const g = await gateway(t, { enabled: () => enabled, afterParse: () => { enabled = false; } });
  const response = await g.submit('{}');
  assert.equal(response.status, 503);assert.equal((await response.json()).code, 'ACCOUNT_ACCESS_DISABLED');
  assert.deepEqual(g.calls, { parse: 1, database: 0 });
  assert.deepEqual(await (await g.get('/help/account-access/status.json')).json(), { available: false });
});
