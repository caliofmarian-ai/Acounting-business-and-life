import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const source = readFileSync(new URL('../public/merchant-team-ui.js', import.meta.url), 'utf8');
const tick = () => new Promise(resolve => setImmediate(resolve));
const rosterPath = bid => '/api/orders/team/operators?business_id=' + bid;
const pairPath = '/api/orders/team/terminal/pair';
const roster = (bid, name = 'Current business ' + bid, legacy = false) => ({
  terminal_enabled: !legacy, legacy_shift_allowed: legacy,
  operators: [{ id: 'operator-' + bid, name, role: 'order_operator', active: true }]
});

// Run the complete deployed owner script, unmodified. The small DOM supports its
// real rendered forms; deferred HTTP/clipboard replies make context changes
// deterministic. All accounts, passwords, PINs and links here are synthetic.
function harness({ holdInitial = false, legacy = false } = {}) {
  const nodes = new Map(), listeners = new Map(), observers = [], requests = [], replies = new Map(), prompts = [], copies = [];
  let authenticated = true, session = 'synthetic-session-A', businessId = 7;
  const decode = value => String(value).replace(/&(?:amp|lt|gt|quot|#39);/g, token => ({ '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'" }[token]));
  const camel = name => name.replace(/-([a-z])/g, (_, letter) => letter.toUpperCase());
  class Element {
    constructor(tag = 'div', attrs = {}, parent = null) {
      this.tag = tag;this.parent = parent;this.children = [];this.dataset = {};this.events = new Map();
      this.id = attrs.id || '';this.name = attrs.name || '';this.value = attrs.value || '';this.disabled = Object.hasOwn(attrs, 'disabled');
      this.classes = new Set((attrs.class || '').split(/\s+/).filter(Boolean));this._text = '';this._html = '';
      this.classList = { contains: name => this.classes.has(name), add: name => this.classes.add(name), remove: name => this.classes.delete(name) };
      for (const [name, value] of Object.entries(attrs)) if (name.startsWith('data-')) this.dataset[camel(name.slice(5))] = value;
      if (this.id) nodes.set(this.id, this);
    }
    clear() {
      const retire = node => { for (const child of node.children) retire(child);if (node.id && nodes.get(node.id) === node) nodes.delete(node.id); };
      for (const child of this.children) retire(child);this.children = [];this._text = '';this._html = '';
    }
    set innerHTML(value) { this.clear();this._html = String(value);parse(value, this); }
    get innerHTML() { return this._html; }
    get textContent() { return this._text + this.children.map(child => child.textContent).join(''); }
    matches(selector) {
      if (selector.startsWith('#')) return this.id === selector.slice(1);
      const data = selector.match(/^\[data-([\w-]+)\]$/);if (data) return Object.hasOwn(this.dataset, camel(data[1]));
      const match = selector.match(/^([a-z]+)?(?:\.([\w-]+))?$/);
      return Boolean(match && (!match[1] || this.tag === match[1]) && (!match[2] || this.classes.has(match[2])));
    }
    querySelectorAll(selector) { return this.children.flatMap(child => [...(child.matches(selector) ? [child] : []), ...child.querySelectorAll(selector)]); }
    querySelector(selector) { return this.querySelectorAll(selector)[0] || null; }
    closest(selector) { return this.matches(selector) ? this : this.parent?.closest(selector) || null; }
    insertAdjacentElement(position, child) {
      assert.equal(position, 'beforebegin');child.parent = this.parent;this.parent.children.splice(this.parent.children.indexOf(this), 0, child);
      if (child.id) nodes.set(child.id, child);
    }
    addEventListener(type, fn) { if (!this.events.has(type)) this.events.set(type, []);this.events.get(type).push(fn); }
    reset() { for (const input of [...this.querySelectorAll('input'), ...this.querySelectorAll('select')]) input.value = input.tag === 'select' ? input.querySelector('option')?.value || '' : ''; }
  }
  function parse(html, parent) {
    const stack = [parent], voidTags = new Set(['input', 'br', 'hr']);
    for (const token of String(html).matchAll(/<!--[\s\S]*?-->|<\/?[a-z][^>]*>|[^<]+/gi)) {
      const raw = token[0];if (raw.startsWith('<!--')) continue;
      if (raw.startsWith('</')) { if (stack.length > 1) stack.pop();continue; }
      const owner = stack.at(-1);
      if (!raw.startsWith('<')) { const child = new Element('#text', {}, owner);child._text = decode(raw);owner.children.push(child);continue; }
      const tag = raw.match(/^<([a-z\d-]+)/i)[1].toLowerCase(), attrs = {};
      for (const attr of raw.slice(tag.length + 1, -1).matchAll(/([\w-]+)(?:="([^"]*)")?/g)) attrs[attr[1]] = decode(attr[2] ?? '');
      const child = new Element(tag, attrs, owner);owner.children.push(child);
      if (!voidTags.has(tag)) stack.push(child);
    }
    for (const select of parent.querySelectorAll('select')) select.value = select.querySelector('option')?.value || '';
  }
  const shell = new Element('main', { id: 'shell' }), workspace = new Element('section', { id: 'ordersWorkspace' }, shell);
  shell.children.push(workspace);
  const mountForm = () => { workspace.innerHTML = '<section class="orderCreateCard"><form id="counterOrderForm"></form></section>'; };
  mountForm();
  const profile = { accountId: 11, surface: 'profile', activeRole: 'merchant', navigationEpoch: 1 };
  const document = {
    readyState: 'complete', hidden: false, getElementById: id => nodes.get(id) || null, createElement: tag => new Element(tag),
    addEventListener(type, fn) { if (!listeners.has(type)) listeners.set(type, []);listeners.get(type).push(fn); },
    dispatchEvent(event) { for (const fn of listeners.get(event.type) || []) fn(event);return true; }
  };
  const window = {
    BusinessLifeProfileState: profile,
    BusinessLifeAccounting: { getState: () => ({ role: 'merchant', activeBusinessId: businessId }) },
    ABLSession: { authenticated: () => authenticated, csrfToken: () => session },
    confirm: () => true, prompt: (...args) => prompts.push(args)
  };
  let clipboard = async () => {};
  const HOLD = Symbol('hold');
  const enqueue = (path, reply) => { if (!replies.has(path)) replies.set(path, []);replies.get(path).push(reply); };
  if (holdInitial) enqueue(rosterPath(7), HOLD);
  const fetch = (path, init = {}) => new Promise((resolve, reject) => {
    const request = { path, init, body: init.body ? JSON.parse(init.body) : null,
      respond(body = {}, status = 200) { resolve({ ok: status >= 200 && status < 300, status, json: async () => structuredClone(body) }); },
      fail() { reject(new Error('Synthetic late failure')); }
    };
    requests.push(request);const reply = replies.get(path)?.shift();if (reply === HOLD) return;
    if (typeof reply === 'function') { reply(request);return; }
    if (reply !== undefined) { request.respond(reply);return; }
    if (path.startsWith('/api/orders/team/operators?')) { request.respond(roster(Number(new URL(path, 'https://example.test').searchParams.get('business_id')), undefined, legacy));return; }
    if (path === pairPath) { request.respond({ url_fragment: '#pair=synthetic-link-' + request.body.business_id });return; }
    if (path.endsWith('/shift/start')) { request.respond({ shift: { operator_id: request.body.operator_id, shift_id: 'shift-' + request.body.business_id, name: 'Synthetic worker', role: 'order_operator', permissions: [], token: 'synthetic-shift-token', expires_at: '2030-01-01T00:00:00Z' } });return; }
    request.respond({ ok: true });
  });
  class FormData {
    constructor(form) { this.fields = new Map([...form.querySelectorAll('input'), ...form.querySelectorAll('select')].map(node => [node.name, node.value])); }
    get(name) { return this.fields.get(name) || ''; }
  }
  const context = vm.createContext({ document, window, fetch, FormData, Date, location: { origin: 'https://example.test' },
    navigator: { clipboard: { writeText: value => { copies.push(value);return clipboard(value); } } },
    CustomEvent: class { constructor(type, options) { this.type = type;this.detail = options?.detail; } },
    MutationObserver: class { constructor(fn) { this.fn = fn; } observe(target) { observers.push({ target, fn: this.fn }); } disconnect() {} }, queueMicrotask });
  vm.runInContext(source, context, { timeout: 1000 });
  const flush = async () => { for (let i = 0; i < 6; i++) await tick(); };
  const notify = () => { for (const observer of observers) observer.fn([]); };
  const node = id => { const result = nodes.get(id);assert.ok(result, 'Missing owner control #' + id);return result; };
  const fireNode = (element, type = 'click') => {
    const event = { target: element, currentTarget: element, preventDefault() {} };
    return Promise.all([...(element.events.get(type) || []), ...(element['on' + type] ? [element['on' + type]] : [])].map(fn => fn(event)));
  };
  const fire = (id, type) => fireNode(node(id), type);
  const emit = async (type, detail) => { document.dispatchEvent({ type, detail });await flush(); };
  const panel = () => nodes.get('merchantTeamPanel')?.innerHTML || '';
  const calls = path => requests.filter(request => request.path === path);
  return { requests, calls, enqueue, hold: path => enqueue(path, HOLD), node, fire, fireNode, flush, notify, emit, panel, window, prompts, copies,
    profile, setSession: value => { session = value; }, setAuthenticated: value => { authenticated = value; },
    clipboard: fn => { clipboard = fn; },
    field(formId, name, value) { const form = node(formId), field = [...form.querySelectorAll('input'), ...form.querySelectorAll('select')].find(node => node.name === name);assert.ok(field);if (value !== undefined) field.value = value;return field; },
    async ready() { await flush();assert.match(panel(), /Current business/); },
    async business(bid) { businessId = bid;document.dispatchEvent({ type: 'abl:business-workspace-changed', detail: { role: 'merchant', activeBusinessId: bid } });notify();await flush(); },
    async hide() { workspace.classList.add('hidden');notify();await flush(); },
    async show() { workspace.classList.remove('hidden');notify();await flush(); },
    async replaceWorkspaceForm() { mountForm();notify();await flush(); }
  };
}

test('current owner can verify, create/copy a staff link, add and disable only the selected business', async () => {
  const h = harness();await h.ready();
  h.field('merchantTeamVerify', 'password', 'synthetic-owner-password');await h.fire('merchantTeamVerify', 'submit');
  assert.equal(h.calls('/api/auth/step-up/password')[0].body.password, 'synthetic-owner-password');assert.match(h.panel(), /Owner verified/);
  await h.fire('merchantTeamPair');assert.equal(h.node('merchantTeamPairLink').value, 'https://example.test/operator#pair=synthetic-link-7');
  await h.fire('merchantTeamPairCopy');assert.deepEqual(h.copies, ['https://example.test/operator#pair=synthetic-link-7']);
  h.field('merchantTeamAdd', 'name', 'Synthetic new operator');h.field('merchantTeamAdd', 'pin', '654321');await h.fire('merchantTeamAdd', 'submit');
  assert.deepEqual(h.calls('/api/orders/team/operators')[0].body, { business_id: 7, name: 'Synthetic new operator', role: 'order_operator', pin: '654321' });
  const button = h.node('merchantTeamPanel').querySelector('[data-team-disable]');await h.fireNode(button);
  assert.equal(h.calls('/api/orders/team/operators/operator-7/disable')[0].body.business_id, 7);assert.match(h.panel(), /Operator access disabled/);
});

test('late business A pairing response cannot enter B or release B operation busy state', async () => {
  const h = harness();await h.ready();h.hold(pairPath);const a = h.fire('merchantTeamPair');
  await h.business(19);h.hold(pairPath);const b = h.fire('merchantTeamPair');
  h.calls(pairPath)[0].respond({ url_fragment: '#pair=STALE-PRIVATE-A' });await a;
  assert.doesNotMatch(h.panel(), /STALE-PRIVATE-A|Private link created/);
  await h.fire('merchantTeamPair');assert.equal(h.calls(pairPath).length, 2, 'Old finally must not unlock the new operation');
  h.calls(pairPath)[1].respond({ url_fragment: '#pair=CURRENT-B' });await b;
  assert.match(h.panel(), /CURRENT-B/);assert.doesNotMatch(h.panel(), /STALE-PRIVATE-A/);
});

test('A-to-B-to-A cannot accept a roster from the first A view', async () => {
  const h = harness({ holdInitial: true });await h.flush();const first = h.calls(rosterPath(7))[0];
  await h.business(19);await h.business(7);assert.match(h.panel(), /Current business 7/);
  first.respond(roster(7, 'STALE-PRIVATE-FIRST-A'));await h.flush();
  assert.match(h.panel(), /Current business 7/);assert.doesNotMatch(h.panel(), /STALE-PRIVATE-FIRST-A/);
});

test('closing Orders clears roster and private pairing even without a legacy shift', async () => {
  const h = harness();await h.ready();await h.fire('merchantTeamPair');await h.hide();
  assert.doesNotMatch(h.panel(), /synthetic-link-7|Current business 7/);
  await h.show();assert.match(h.panel(), /Current business 7/);assert.doesNotMatch(h.panel(), /synthetic-link-7/);
});

test('late add/disable success or error cannot change another business or request its roster', async t => {
  for (const action of ['add', 'disable']) for (const outcome of ['success', 'error']) await t.test(action + ' ' + outcome, async () => {
    const h = harness();await h.ready();const path = action === 'add' ? '/api/orders/team/operators' : '/api/orders/team/operators/operator-7/disable';h.hold(path);
    let pending;
    if (action === 'add') { h.field('merchantTeamAdd', 'name', 'Synthetic new operator');h.field('merchantTeamAdd', 'pin', '654321');pending = h.fire('merchantTeamAdd', 'submit'); }
    else pending = h.fireNode(h.node('merchantTeamPanel').querySelector('[data-team-disable]'));
    await h.business(19);const reads = h.requests.filter(request => request.path.includes('operators?')).length;
    if (outcome === 'success') h.calls(path)[0].respond({ ok: true });else h.calls(path)[0].respond({ error: 'STALE-PRIVATE-ERROR' }, 409);
    await pending;assert.match(h.panel(), /Current business 19/);assert.doesNotMatch(h.panel(), /Operator added|Operator access disabled|STALE-PRIVATE-ERROR/);
    assert.equal(h.requests.filter(request => request.path.includes('operators?')).length, reads, 'No follow-up read belongs to the stale write');
  });
});

test('owner step-up completion cannot mark a replacement session verified or reset its password form', async t => {
  for (const outcome of ['success', 'error']) await t.test(outcome, async () => {
    const h = harness();await h.ready();const path = '/api/auth/step-up/password';h.hold(path);
    h.field('merchantTeamVerify', 'password', 'synthetic-old-password');const pending = h.fire('merchantTeamVerify', 'submit');
    assert.equal(h.field('merchantTeamVerify', 'password').value, '', 'Submitted password is removed immediately');
    h.setSession('synthetic-session-B');await h.emit('abl:profile-state', h.profile);h.notify();await h.flush();
    h.field('merchantTeamVerify', 'password', 'synthetic-new-password');
    h.calls(path)[0].respond(outcome === 'success' ? { ok: true } : { error: 'STALE-PRIVATE-STEP-UP' }, outcome === 'success' ? 200 : 401);await pending;
    assert.doesNotMatch(h.panel(), /Owner verified|STALE-PRIVATE-STEP-UP/);assert.equal(h.field('merchantTeamVerify', 'password').value, 'synthetic-new-password');
  });
});

test('late clipboard completion cannot report success or prompt a private link after a context change', async t => {
  for (const outcome of ['success', 'error']) await t.test(outcome, async () => {
    const h = harness();await h.ready();await h.fire('merchantTeamPair');let complete;
    h.clipboard(() => new Promise((resolve, reject) => { complete = outcome === 'success' ? resolve : reject; }));const pending = h.fire('merchantTeamPairCopy');
    await h.business(19);complete(new Error('Synthetic clipboard denied'));await pending;
    assert.deepEqual(h.prompts, []);assert.doesNotMatch(h.panel(), /synthetic-link-7|Access link copied/);
  });
});

test('role, authentication and root workspace changes invalidate private owner work', async t => {
  for (const change of ['role', 'auth', 'account', 'navigation', 'session without event', 'replacement form']) await t.test(change, async () => {
    const h = harness();await h.ready();h.hold(pairPath);const pending = h.fire('merchantTeamPair');
    if (change === 'role') { h.profile.activeRole = 'customer';await h.emit('abl:profile-state', h.profile); }
    if (change === 'auth') { h.setAuthenticated(false);await h.emit('abl:auth-expired'); }
    if (change === 'account') { h.profile.accountId = 12;await h.emit('abl:profile-state', h.profile); }
    if (change === 'navigation') { h.profile.navigationEpoch++;await h.emit('abl:profile-state', h.profile); }
    if (change === 'session without event') h.setSession('synthetic-session-B');
    if (change === 'replacement form') await h.replaceWorkspaceForm();
    h.calls(pairPath)[0].respond({ url_fragment: '#pair=STALE-PRIVATE-LINK' });await pending;await h.flush();
    assert.doesNotMatch(h.panel(), /STALE-PRIVATE-LINK|Private link created/);
    if (change === 'role' || change === 'auth') assert.doesNotMatch(h.panel(), /Current business/);
  });
});

test('a retired rendered owner form cannot submit for a newly selected business', async () => {
  const h = harness();await h.ready();const oldForm = h.node('merchantTeamAdd');
  h.field('merchantTeamAdd', 'name', 'Synthetic stale operator');h.field('merchantTeamAdd', 'pin', '654321');
  await h.business(19);await h.fireNode(oldForm, 'submit');assert.equal(h.calls('/api/orders/team/operators').length, 0);
});

test('legacy test-only shift start cannot restore authority after Orders closes', async () => {
  const h = harness({ legacy: true });await h.ready();const path = '/api/orders/team/shift/start';h.hold(path);
  h.field('merchantTeamStart', 'pin', '654321');const pending = h.fire('merchantTeamStart', 'submit');await h.hide();
  h.calls(path)[0].respond({ shift: { operator_id: 'operator-7', shift_id: 'stale-shift', permissions: [], token: 'stale-token' } });await pending;
  assert.equal(h.window.BusinessLifeMerchantTeam.active(), false);assert.equal(h.window.BusinessLifeMerchantTeam.current(), null);
  assert.equal(Object.keys(h.window.BusinessLifeMerchantTeam.headers()).length, 0);
});

test('a current 401 clears private owner UI, while a late old 401 leaves the new owner view intact', async t => {
  for (const changed of [false, true]) await t.test(changed ? 'old request' : 'current request', async () => {
    const h = harness();await h.ready();await h.fire('merchantTeamPair');h.hold(pairPath);const pending = h.fire('merchantTeamPair');
    if (changed) await h.business(19);
    h.calls(pairPath)[1].respond({ error: 'Synthetic expired owner session' }, 401);await pending;
    assert.doesNotMatch(h.panel(), /synthetic-link-7/);
    if (changed) assert.match(h.panel(), /Current business 19/);else assert.equal(h.panel(), '');
  });
});

test('a follow-up roster read is discarded if the owner leaves after the add has succeeded', async () => {
  const h = harness();await h.ready();h.hold(rosterPath(7));
  h.field('merchantTeamAdd', 'name', 'Synthetic new operator');h.field('merchantTeamAdd', 'pin', '654321');const pending = h.fire('merchantTeamAdd', 'submit');
  await h.flush();assert.equal(h.calls(rosterPath(7)).length, 2);await h.business(19);
  h.calls(rosterPath(7))[1].respond(roster(7, 'STALE-PRIVATE-POST-ADD'));await pending;
  assert.match(h.panel(), /Current business 19/);assert.doesNotMatch(h.panel(), /STALE-PRIVATE-POST-ADD|Operator added/);
});

test('a delayed legacy shift end cannot end a newly selected operator shift', async () => {
  const h = harness({ legacy: true });await h.ready();h.field('merchantTeamStart', 'pin', '654321');await h.fire('merchantTeamStart', 'submit');
  const path = '/api/orders/team/shift/end';h.hold(path);const pending = h.fire('merchantTeamEnd');
  await h.business(19);h.field('merchantTeamStart', 'pin', '654321');await h.fire('merchantTeamStart', 'submit');
  h.calls(path)[0].respond({ ok: true });await pending;
  assert.equal(h.window.BusinessLifeMerchantTeam.current().business_id, 19);assert.equal(h.window.BusinessLifeMerchantTeam.current().operator_id, 'operator-19');
  assert.doesNotMatch(h.panel(), /Shift ended/);
});
