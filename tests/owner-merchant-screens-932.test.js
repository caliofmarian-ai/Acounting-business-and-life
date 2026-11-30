import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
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
    assert.equal((await submit({outcome:'layout', field:'recentItem', reason:'offscreen'})).status, 204);
    id = 2;
    assert.equal((await frame()).status, 403);
    assert.equal((await submit({})).status, 403);
    assert.equal((await fetch(origin + '/api/owner-phone-check/screens.js')).status, 403);
    id = 1; now = Date.UTC(2026, 11, 8);
    assert.equal((await frame()).status, 410);
  } finally {await new Promise(resolve => server.close(resolve));}
});

test('the phone check recenters an offscreen title and continues to reject actual layout failures', async () => {
  const script = readFileSync(new URL('../phone-check/screens.js', import.meta.url), 'utf8');
  const functions = script.slice(script.indexOf('  function shown('), script.indexOf('  async function journey('));
  const inspect = vm.runInNewContext(functions + '\ninspect', {
    pause: async () => {},
    requireCheck(ok, message) { if (!ok) throw new Error(message); }
  });

  async function check(positions, {overlay = false, left = 20, scrollWidth = 390} = {}) {
    let scrolls = 0;
    const rect = () => {
      const top = positions[Math.min(scrolls - 1, positions.length - 1)];
      return {top, bottom: top + 20, width: 140, left, right: left + 140};
    };
    const node = {
      id: '', matches: selector => selector === 'strong', isConnected: true,
      getBoundingClientRect: rect, getClientRects: () => [rect()],
      scrollIntoView() { scrolls++; }, contains: element => element === node,
      ownerDocument: {
        documentElement: {clientWidth: 390, scrollWidth},
        defaultView: {innerHeight: 844, getComputedStyle: () => ({visibility: 'visible'})},
        elementFromPoint: () => overlay ? {} : node
      }
    };
    try {
      await inspect(node, new AbortController().signal);
      return {scrolls};
    } catch (error) {
      return {scrolls, reason: error.reason, field: error.field};
    }
  }
  assert.deepEqual(await check([1150, 410]), {scrolls: 2});
  assert.deepEqual(await check([410], {overlay: true}), {scrolls: 1, reason: 'covered', field: 'recentItem'});
  assert.deepEqual(await check([410], {left: -5}), {scrolls: 1, reason: 'clipped', field: 'recentItem'});
  assert.deepEqual(await check([410], {scrollWidth: 450}), {scrolls: 1, reason: 'overflow', field: 'recentItem'});
  const stuck = await check([1150]);
  assert.equal(stuck.reason, 'offscreen');
  assert.equal(stuck.field, 'recentItem');
  assert.ok(stuck.scrolls > 1 && stuck.scrolls <= 8);
});
