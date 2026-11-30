import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import {registerPhoneCheck} from '../phone-check/routes.js';

test('normal root keeps its policy, while the expiring owner-only frame reuses the normal renderer', async () => {
  const app = express();
  let id = 1;
  let now = Date.UTC(2026, 10, 30);
  app.use((_req, res, next) => {
    res.set('Content-Security-Policy-Report-Only', "default-src 'self'; frame-ancestors 'none'");
    next();
  });
  registerPhoneCheck(app, {pool: null, identity: async () => ({account: {id}}), json: express.json, clock: () => now});
  app.get('/', (_req, res) => res.send('Ordinary application renderer'));
  const server = await new Promise(resolve => {const s = app.listen(0, '127.0.0.1', () => resolve(s));});
  try {
    const origin = 'http://127.0.0.1:' + server.address().port;
    const rendered = await fetch(origin);
    const ordinary = await rendered.text();
    assert.match(rendered.headers.get('content-security-policy-report-only'), /frame-ancestors 'none'/);
    const frame = async (path='/api/owner-phone-check/merchant-screen') => fetch(origin + path, {headers: {'Sec-Fetch-Dest': 'iframe'}});
    const permitted = await frame();
    assert.equal(permitted.status, 200);
    assert.equal(await permitted.text(), ordinary);
    assert.match(permitted.headers.get('content-security-policy'), /frame-ancestors 'self'; form-action 'none'/);
    assert.match(permitted.headers.get('permissions-policy'), /microphone=\(\)/);
    assert.match(permitted.headers.get('cache-control'), /no-store/);
    assert.equal(await (await frame('/?owner_merchant_screen=1')).text(),ordinary);
    assert.equal((await fetch(origin + '/api/owner-phone-check/merchant-screen')).status,403);
    assert.equal((await fetch(origin + '/?owner_merchant_screen=1')).status, 403);
    const submit = fields => fetch(origin + '/api/owner-phone-check/result', {
      method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({
        stage: 'merchant_screens', run: 'd8fbc2fe-9587-45e9-b46f-7e37edbb2a13',
        platformAndroid: false, touch: false, outcome: 'match', width: 390, height: 844, ...fields
      })
    });
    assert.equal((await submit({height: 843})).status, 400);
    assert.equal((await submit({outcome: 'arbitrary text'})).status, 400);
    id = 2;
    assert.equal((await frame()).status, 403);
    assert.equal((await submit({})).status, 403);
    assert.equal((await fetch(origin + '/api/owner-phone-check/screens.js')).status, 403);
    id = 1; now = Date.UTC(2026, 11, 8);
    assert.equal((await frame()).status, 410);
  } finally {await new Promise(resolve => server.close(resolve));}
});
