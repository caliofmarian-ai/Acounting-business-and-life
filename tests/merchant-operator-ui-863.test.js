import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { createHash, randomUUID, webcrypto } from 'node:crypto';

const root = new URL('../', import.meta.url);
const source = readFileSync(new URL('public/merchant-operator-ui.js', root), 'utf8');
const markup = readFileSync(new URL('public/merchant-operator.html', root), 'utf8');
const apiRoot = '/api/orders/operator';
const tick = () => new Promise(resolve => setImmediate(resolve));
const clone = value => structuredClone(value);
const hash = signed => createHash('sha256').update(JSON.stringify(signed.quote) + '.' + signed.signature).digest('hex');
const session = (other = false) => ({
  active: true, business_id: other ? 19 : 7,
  session_id: other ? '88888888-8888-4888-8888-888888888888' : '11111111-1111-4111-8111-111111111111',
  operator: { id: other ? '99999999-9999-4999-8999-999999999999' : '22222222-2222-4222-8222-222222222222', name: other ? 'Second synthetic operator' : 'First synthetic operator' },
  draft_session_id: (other ? 'b' : 'a').repeat(48), csrf_token: (other ? 'd' : 'c').repeat(64),
  capabilities: { ai_draft: true, order_create: true }
});

// Execute the complete production script unchanged. The DOM implements only the
// browser operations this page uses; HTTP replies and session races are explicit
// synthetic fixtures. No endpoint, real PIN, microphone, AI or browser storage is used.
function harness({ currentSession = session(), fragment = '', holdInitial = [] } = {}) {
  const nodes = new Map(), listeners = new Map(), requests = [], queued = new Map(), intervals = [], speech = [];
  let activeSession = clone(currentSession), speechStarts = 0, speechStops = 0;
  const historyCalls = [];
  const camel = value => value.replace(/-([a-z])/g, (_, letter) => letter.toUpperCase());
  const decode = value => String(value).replace(/&(?:amp|lt|gt|quot|#39);/g, token => ({ '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'" }[token]));
  class Element {
    constructor(tag = 'div', attrs = {}, parent = null) {
      this.tag = tag;this.parent = parent;this.children = [];this.dataset = {};this.value = attrs.value || '';
      this.id = attrs.id || '';this.checked = Object.hasOwn(attrs, 'checked');this.disabled = Object.hasOwn(attrs, 'disabled');
      this._html = '';this._text = '';this.classes = new Set((attrs.class || '').split(/\s+/).filter(Boolean));
      this.classList = { contains: name => this.classes.has(name), add: name => this.classes.add(name), remove: name => this.classes.delete(name), toggle: (name, force) => {
        const add = force ?? !this.classes.has(name);add ? this.classes.add(name) : this.classes.delete(name);return add;
      } };
      for (const [name, value] of Object.entries(attrs)) if (name.startsWith('data-')) this.dataset[camel(name.slice(5))] = value;
      if (this.id) nodes.set(this.id, this);
    }
    clear() {
      const retire = node => { for (const child of node.children) retire(child);if (node.id && nodes.get(node.id) === node) nodes.delete(node.id); };
      for (const child of this.children) retire(child);this.children = [];this._html = '';this._text = '';
    }
    replaceChildren() { this.clear();if (this.tag === 'select') this.value = ''; }
    set innerHTML(value) { this.clear();this._html = String(value);parse(this._html, this); }
    get innerHTML() { return this._html; }
    set textContent(value) { this.clear();this._text = String(value); }
    get textContent() { return this._text + this.children.map(child => child.textContent).join(''); }
    matches(selector) {
      if (selector === '*') return this.tag !== '#text';
      if (selector === 'input:checked') return this.tag === 'input' && this.checked;
      if (/^[a-z]+$/.test(selector)) return this.tag === selector;
      const data = selector.match(/^\[data-([\w-]+)\]$/);
      return Boolean(data && Object.hasOwn(this.dataset, camel(data[1])));
    }
    querySelectorAll(selector) { return this.children.flatMap(child => [...(child.matches(selector) ? [child] : []), ...child.querySelectorAll(selector)]); }
    closest(selector) { return this.matches(selector) ? this : this.parent?.closest(selector) || null; }
    focus() {}
    scrollIntoView() {}
  }
  function parse(html, parent) {
    const stack = [parent], voidTags = new Set(['input', 'meta', 'link', 'br', 'hr', 'img']);
    for (const token of String(html).matchAll(/<!--[\s\S]*?-->|<![^>]*>|<\/?[a-z][^>]*>|[^<]+/gi)) {
      const raw = token[0];if (raw.startsWith('<!')) continue;
      if (raw.startsWith('</')) { if (stack.length > 1) stack.pop();continue; }
      const owner = stack.at(-1);
      if (!raw.startsWith('<')) { const child = new Element('#text', {}, owner);child._text = decode(raw);owner.children.push(child);continue; }
      const tag = raw.match(/^<([a-z\d-]+)/i)[1].toLowerCase(), attrs = {};
      for (const attr of raw.slice(tag.length + 1, -1).matchAll(/([\w-]+)(?:="([^"]*)")?/g)) attrs[attr[1]] = decode(attr[2] ?? '');
      const child = new Element(tag, attrs, owner);owner.children.push(child);
      if (!voidTags.has(tag) && !raw.endsWith('/>')) stack.push(child);
    }
    for (const select of [parent, ...parent.querySelectorAll('select')].filter(node => node.tag === 'select')) {
      const options = select.querySelectorAll('option');if (!options.some(option => option.value === select.value)) select.value = options[0]?.value || '';
    }
  }
  const dom = new Element('document');parse(markup, dom);
  const node = id => { const element = nodes.get(id);assert.ok(element, 'Missing actual page control #' + id);return element; };
  const on = (surface, type, fn) => { const name = surface + ':' + type;if (!listeners.has(name)) listeners.set(name, []);listeners.get(name).push(fn); };
  const document = { hidden: false, documentElement: nodes.get('html') || { lang: 'en-PH' }, getElementById: id => nodes.get(id) || null,
    querySelectorAll: selector => dom.querySelectorAll(selector), addEventListener: (type, fn) => on('document', type, fn) };
  class Recognition { start() { speechStarts++; } abort() { speechStops++; } }
  const window = { addEventListener: (type, fn) => on('window', type, fn), SpeechRecognition: Recognition,
    SpeechSynthesisUtterance: class { constructor(text) { this.text = text; } },
    speechSynthesis: { cancel() {}, speak: utterance => speech.push(utterance) } };
  function catalog(s = activeSession, label = s.operator.name) {
    return { business_id: s.business_id, operator_id: s.operator.id, products: [{ id: 10, source_kind: 'marketplace_product', name: label + ' product', selling_price: 120, available: true, active: true, variant_mode: false, variants: [], modifier_groups: [] }] };
  }
  function orders(s = activeSession, label = 'PRIOR-SYNTHETIC-ORDER') {
    return { business_id: s.business_id, orders: [{ id: 9, order_number: label, order_status: 'awaiting_customer_presence', payment_status: 'unpaid', total: 120 }] };
  }
  function binding(request, s = currentSession) {
    return { business_id: request.body.signed_quote.quote.business_id, operator_id: s.operator.id,
      terminal_session_id: s.session_id, request_key: request.body.request_key, quote_hash: hash(request.body.signed_quote) };
  }
  function created(request, overrides = {}) {
    return { ...binding(request), order_id: 501, order_number: 'SYNTHETIC-ORDER-501', replayed: false,
      order_status: 'awaiting_customer_presence', payment_status: 'unpaid', currency_code: 'PHP', total: request.body.signed_quote.quote.total_centavos / 100, ...overrides };
  }
  const HOLD = Symbol('held response');
  const enqueue = (path, response) => { const full = path.startsWith(apiRoot) ? path : apiRoot + path;if (!queued.has(full)) queued.set(full, []);queued.get(full).push(response); };
  for (const path of holdInitial) enqueue(path, HOLD);
  function defaultReply(request) {
    const path = request.path.slice(apiRoot.length);
    if (path === '/session') return activeSession ? clone(activeSession) : { status: 401, body: { error: 'Synthetic revoked shift', code: 'OPERATOR_SESSION_REQUIRED' } };
    if (path === '/catalog') return catalog();
    if (path === '/orders') return orders();
    if (path === '/logout') { activeSession = null;return { ok: true }; }
    if (path === '/quote' || path === '/voice/quote') {
      const draft = request.body.draft;
      const lines = draft.lines.map(line => ({ ...clone(line), unit_price_centavos: 12000, line_total_centavos: line.quantity * 12000 }));
      const total = lines.reduce((sum, line) => sum + line.line_total_centavos, 0);
      return { operator_id: activeSession.operator.id, creates_orders: false, stock_reserved: false, signature: 's'.repeat(43), quote: {
        business_id: activeSession.business_id, session_id: activeSession.draft_session_id, customer_name: draft.customer_name,
        currency_code: 'PHP', payment_status: 'unpaid', payment_method: 'cash', fulfilment_method: 'pickup',
        line_items: lines, total_centavos: total, subtotal_centavos: total, delivery_fee_centavos: 0, expires_at: new Date(Date.now() + 120000).toISOString()
      } };
    }
    if (path === '/approval') return { ...binding(request), challenge_id: '33333333-3333-4333-8333-333333333333', expires_at: new Date(Date.parse(request.body.signed_quote.quote.expires_at) - 1000).toISOString() };
    if (path === '/confirm') return created(request);
    throw new Error('Unexpected synthetic request: ' + request.method + ' ' + request.path);
  }
  const fetch = (path, init) => new Promise((resolve, reject) => {
    const request = { path, method: init.method, init, body: init.body ? JSON.parse(init.body) : null, settled: false,
      respond(reply, status = 200) { if (request.settled) return;request.settled = true;resolve({ ok: status >= 200 && status < 300, status, json: async () => clone(reply) }); },
      fail(error = new Error('Synthetic connection loss')) { if (request.settled) return;request.settled = true;reject(error); },
      malformed() { if (request.settled) return;request.settled = true;resolve({ ok: true, status: 200, json: async () => { throw new SyntaxError('Synthetic malformed response'); } }); }
    };
    requests.push(request);
    Promise.resolve().then(async () => {
      const list = queued.get(path), action = list?.length ? list.shift() : defaultReply;
      if (action === HOLD) return;
      const response = typeof action === 'function' ? await action(request) : action;
      if (request.settled || response === HOLD) return;
      if (response && Object.hasOwn(response, 'body') && Object.hasOwn(response, 'status')) request.respond(response.body, response.status);
      else request.respond(response);
    }).catch(error => request.fail(error));
  });
  const context = vm.createContext({ document, window, fetch, Intl, Date, URLSearchParams, TextEncoder, Uint8Array, AbortSignal,
    crypto: { subtle: webcrypto.subtle, randomUUID }, location: { hash: fragment, pathname: '/operator' },
    history: { replaceState: (...args) => historyCalls.push(args) }, setInterval: fn => { intervals.push(fn);return intervals.length; } });
  vm.runInContext(source, context, { timeout: 1000 });
  const flush = async () => { for (let i = 0; i < 6; i++) await tick(); };
  const until = async (condition, label) => { for (let i = 0; i < 60; i++) { if (condition()) return;await tick(); }assert.ok(condition(), label); };
  const visible = id => { for (let element = node(id); element; element = element.parent) if (element.classes.has('hidden')) return false;return true; };
  const fire = (id, type = 'click') => node(id)['on' + type]?.({ type, target: node(id), preventDefault() {} });
  const emit = async (surface, type, event = {}) => { for (const fn of listeners.get(surface + ':' + type) || []) await fn(event);await flush(); };
  return { node, document, window, requests, enqueue, hold: path => enqueue(path, HOLD), fire, emit, flush, until, visible,
    setSession: value => { activeSession = clone(value); }, catalog, orders, binding, created, historyCalls, speech,
    speechStarts: () => speechStarts, speechStops: () => speechStops,
    periodic: async () => { for (const fn of intervals) fn();await flush(); },
    ready: () => until(() => node('status').textContent.includes('Shift active'), 'Initial synthetic staff session and reads should settle'),
    calls: suffix => requests.filter(request => request.path === apiRoot + suffix),
    async draft() { node('manualProduct').value = '0';await fire('manualProduct', 'change');node('manualQuantity').value = '2';node('customerName').value = 'Synthetic counter customer';await fire('manualItem', 'submit'); },
    async quote() { await this.draft();await fire('quote');assert.equal(visible('reviewPanel'), true); },
    async confirm(pin = '654321') { node('confirmationPin').value = pin;await fire('confirmOrder', 'submit'); }
  };
}

function assertLocked(h) {
  for (const id of ['customerName', 'manualProduct', 'manualQuantity', 'addItem', 'prepare', 'microphone', 'discard', 'quote']) assert.equal(h.node(id).disabled, true, id + ' must be locked');
}
function assertPrivateCleared(h) {
  for (const id of ['orders', 'catalog', 'operatorName', 'manualProduct', 'manualVariant', 'manualOptions', 'operatorChoice', 'review']) assert.equal(h.node(id).textContent, '', id + ' must be cleared');
  for (const id of ['customerName', 'transcript', 'confirmationPin', 'operatorPin']) assert.equal(h.node(id).value, '', id + ' must be cleared');
  assert.equal(h.node('aiConsent').checked, false);assert.equal(h.visible('workPanel'), false);
}

test('manual draft, quote and approval precede the single explicit unpaid-order confirmation', async () => {
  const h = harness();await h.ready();await h.quote();
  assert.equal(h.calls('/confirm').length, 0);assert.equal(h.calls('/voice/turn').length, 0);
  const quote = h.calls('/quote')[0], approval = h.calls('/approval')[0];
  assert.equal(quote.body.draft.lines[0].quantity, 2);assert.equal(quote.body.draft.customer_name, 'Synthetic counter customer');
  assert.match(approval.body.request_key, /^staff_[a-f0-9]{32}$/);assert.equal(h.node('confirmButton').disabled, false);
  await h.confirm();const confirm = h.calls('/confirm')[0];assert.equal(h.calls('/confirm').length, 1);
  assert.deepEqual(confirm.body.signed_quote, approval.body.signed_quote);assert.equal(confirm.body.request_key, approval.body.request_key);
  assert.equal(confirm.body.challenge_id, '33333333-3333-4333-8333-333333333333');assert.equal(confirm.body.operator_confirmed, true);
  assert.equal(confirm.init.headers['x-team-csrf-token'], session().csrf_token);assert.equal(confirm.init.credentials, 'same-origin');
  assert.equal(h.node('confirmationPin').value, '');assert.match(h.node('status').textContent, /SYNTHETIC-ORDER-501/);
  assert.equal(h.visible('reviewPanel'), false);assert.equal(h.node('quote').disabled, true);
});

test('uncertain results keep the original key, quote hash and canonical payload while blocking new drafts', async t => {
  for (const kind of ['network loss', 'malformed JSON', 'mismatched acknowledgement', 'server failure']) await t.test(kind, async () => {
    const h = harness();await h.ready();await h.quote();
    h.enqueue('/confirm', request => {
      if (kind === 'network loss') return request.fail();
      if (kind === 'malformed JSON') return request.malformed();
      if (kind === 'mismatched acknowledgement') return h.created(request, { request_key: 'staff_wrong_request' });
      return { status: 503, body: { error: 'Synthetic storage uncertainty' } };
    });
    await h.confirm();const first = h.calls('/confirm')[0], originalDraft = h.node('draft').innerHTML;
    assertLocked(h);assert.equal(h.node('endShift').disabled, true);assert.equal(h.visible('uncertainWarning'), true);
    assert.match(h.node('status').textContent, /not confirmed/);assert.equal(h.node('confirmationPin').value, '');
    let warned = false;const leaving = { preventDefault() { warned = true; } };await h.emit('window', 'beforeunload', leaving);
    assert.equal(warned, true);assert.match(leaving.returnValue, /not confirmed/);
    await h.fire('manualItem', 'submit');await h.fire('discard');await h.fire('prepare');
    assert.equal(h.node('draft').innerHTML, originalDraft);assert.equal(h.calls('/voice/turn').length, 0);
    h.enqueue('/confirm', request => h.created(request, { replayed: true }));await h.confirm('');
    const retry = h.calls('/confirm')[1];assert.ok(retry);
    for (const key of ['request_key', 'challenge_id', 'operator_confirmed', 'signed_quote']) assert.deepEqual(retry.body[key], first.body[key], key);
    assert.equal(hash(retry.body.signed_quote), hash(first.body.signed_quote));assert.equal(h.calls('/approval').length, 1);
    assert.equal(retry.body.pin, '', 'The original PIN is not retained for a retry');assert.match(h.node('status').textContent, /SYNTHETIC-ORDER-501/);
  });
});

test('only a matching authoritative order_created:false response reopens the existing draft', async t => {
  for (const matching of [true, false]) await t.test(matching ? 'matching binding' : 'mismatched binding', async () => {
    const h = harness();await h.ready();await h.quote();const draft = h.node('draft').innerHTML;
    h.enqueue('/confirm', request => ({ status: 409, body: { ...h.binding(request), ...(matching ? {} : { quote_hash: '0'.repeat(64) }), order_created: false, code: 'QUOTE_EXPIRED', error: 'Synthetic catalog change' } }));
    await h.confirm();assert.equal(h.node('draft').innerHTML, draft);
    if (matching) {
      assert.equal(h.node('quote').disabled, false);assert.equal(h.node('customerName').disabled, false);
      assert.equal(h.visible('reviewPanel'), false);assert.match(h.node('status').textContent, /No order was created/);
    } else { assertLocked(h);assert.equal(h.visible('uncertainWarning'), true);assert.equal(h.node('confirmButton').disabled, false); }
  });
});

test('confirmed acknowledgement survives a failed ancillary Orders refresh', async () => {
  const h = harness();await h.ready();await h.quote();
  h.enqueue('/orders', { status: 503, body: { error: 'Synthetic Orders read failure after commit' } });
  await h.confirm();assert.match(h.node('status').textContent, /SYNTHETIC-ORDER-501/);
  assert.doesNotMatch(h.node('status').textContent, /not confirmed/);assert.equal(h.visible('uncertainWarning'), false);
  assert.equal(h.calls('/confirm').length, 1);assert.equal(h.node('quote').disabled, true);
});

test('old Catalog and Orders responses cannot repopulate the page after logout or a session swap', async t => {
  for (const change of ['logout', 'session swap']) await t.test(change, async () => {
    const first = session(), h = harness({ holdInitial: ['/catalog', '/orders'] });
    await h.until(() => h.calls('/catalog').length && h.calls('/orders').length, 'Both private reads should be in flight');
    const catalog = h.calls('/catalog')[0], orders = h.calls('/orders')[0];
    if (change === 'logout') await h.fire('endShift');else h.setSession(session(true));
    catalog.respond(h.catalog(first, 'LATE-PRIVATE-CATALOG'));orders.respond(h.orders(first, 'LATE-PRIVATE-ORDER'));
    await h.flush();assertPrivateCleared(h);
    assert.doesNotMatch(h.node('orders').innerHTML + h.node('manualProduct').innerHTML, /LATE-PRIVATE/);
    if (change === 'session swap') {
      await h.emit('window', 'focus');await h.ready();assert.match(h.node('operatorName').textContent, /Second synthetic/);
      assert.match(h.node('manualProduct').innerHTML, /Second synthetic/);assert.doesNotMatch(h.node('manualProduct').innerHTML, /LATE-PRIVATE/);
    }
  });
});

test('revoked shift clears all private controls and pending visible evidence', async () => {
  const h = harness();await h.ready();await h.quote();h.node('transcript').value = 'Synthetic private text';h.node('confirmationPin').value = '654321';h.node('aiConsent').checked = true;
  h.setSession(null);await h.emit('window', 'focus');assertPrivateCleared(h);assert.equal(h.visible('pairPanel'), true);
  assert.equal(h.calls('/confirm').length, 0);assert.equal(h.visible('handoffWarning'), false);
});

test('lost authority after a confirmation leaves a generic handoff and locks new drafts until explicit acknowledgement', async () => {
  const h = harness();await h.ready();await h.quote();
  h.enqueue('/confirm', request => { const acknowledgement = h.created(request);h.setSession(null);return acknowledgement; });
  await h.confirm();assertPrivateCleared(h);assert.equal(h.visible('handoffWarning'), true);
  const warning = h.node('handoffWarning').textContent;
  assert.doesNotMatch(warning, /SYNTHETIC-ORDER-501|Synthetic counter customer|staff_[a-f0-9]|654321/);
  let warned = false;const leaving = { preventDefault() { warned = true; } };await h.emit('window', 'beforeunload', leaving);
  assert.equal(warned, true, 'The unresolved handoff must warn before navigation even after private pending data is cleared');
  assert.doesNotMatch(leaving.returnValue, /SYNTHETIC-ORDER-501|Synthetic counter customer|staff_[a-f0-9]|654321/);
  h.setSession(session(true));await h.emit('window', 'focus');await h.ready();assert.equal(h.visible('workPanel'), true);assertLocked(h);
  assert.ok(h.node('orders').textContent);await h.fire('manualItem', 'submit');assert.equal(h.calls('/confirm').length, 1);
  await h.fire('resumeAfterReview');assert.equal(h.visible('handoffWarning'), false);assert.equal(h.node('addItem').disabled, false);
  assert.equal(h.calls('/confirm').length, 1, 'Acknowledging a manual check must not resubmit the previous order');
  warned = false;await h.emit('window', 'beforeunload', { preventDefault() { warned = true; } });assert.equal(warned, false);
});

test('transient session lookup failure hides private work and allows explicit reconnect without false logout', async () => {
  const h = harness();await h.ready();await h.draft();
  h.enqueue('/session', { status: 503, body: { error: 'Synthetic temporary session lookup failure' } });
  await h.emit('window', 'focus');assert.equal(h.visible('workPanel'), false);assert.equal(h.visible('reconnectShift'), true);
  assert.equal(h.visible('pairPanel'), false);assert.equal(h.calls('/logout').length, 0);
  await h.fire('reconnectShift');await h.flush();assert.equal(h.visible('workPanel'), true);assert.equal(h.visible('reconnectShift'), false);
  assert.match(h.node('draft').innerHTML, /First synthetic operator product/);
});

test('initial unauthenticated lookup preserves the one-time pairing fragment while removing it from history', async () => {
  const h = harness({ currentSession: null, fragment: '#pair=synthetic-one-time-pairing-code' });await h.flush();
  assert.equal(h.node('pairCode').value, 'synthetic-one-time-pairing-code');assert.equal(h.visible('pairPanel'), true);
  assert.deepEqual(h.historyCalls.at(-1), [null, '', '/operator']);
  assert.equal(h.requests.some(request => request.method === 'POST'), false);
});

test('English/Filipino switching preserves the draft and never triggers background AI or microphone capture', async () => {
  const h = harness();await h.ready();await h.quote();const original = clone(h.calls('/approval')[0].body.signed_quote);
  await h.fire('microphone');assert.equal(h.speechStarts(), 0, 'Speech requires explicit consent');
  h.node('language').value = 'fil-PH';await h.fire('language', 'change');
  assert.equal(h.document.documentElement.lang, 'fil-PH');assert.match(h.node('confirmButton').textContent, /Kumpirmahin/);
  assert.match(h.node('status').textContent, /Pumayag muna/);
  assert.doesNotMatch(h.node('status').textContent, /Accept text processing/);
  assert.match(h.node('orders').textContent, /Naghihintay sa customer/);assert.match(h.node('orders').textContent, /Hindi pa bayad/);
  assert.doesNotMatch(h.node('orders').textContent, /awaiting_customer_presence/);
  assert.match(h.node('draft').innerHTML, /First synthetic operator product/);
  await h.fire('readBack');assert.equal(h.speech.at(-1).lang, 'fil-PH');
  await h.emit('window', 'focus');await h.periodic();assert.equal(h.calls('/voice/turn').length, 0);assert.equal(h.calls('/voice/quote').length, 0);
  h.node('aiConsent').checked = true;await h.fire('microphone');assert.equal(h.speechStarts(), 1);
  h.node('language').value = 'en-PH';await h.fire('language', 'change');assert.equal(h.speechStops(), 1);
  assert.equal(h.document.documentElement.lang, 'en-PH');assert.match(h.node('confirmButton').textContent, /Confirm unpaid/);
  assert.match(h.node('orders').textContent, /Awaiting customer presence/);assert.match(h.node('orders').textContent, /Unpaid/);
  assert.deepEqual(h.calls('/approval')[0].body.signed_quote, original);assert.equal(h.calls('/confirm').length, 0);
  assert.equal(h.calls('/voice/turn').length, 0);
});

test('saved order acknowledgement changes language and is cleared before page handoff', async () => {
  const h = harness();await h.ready();await h.quote();await h.confirm();
  assert.match(h.node('status').textContent, /Order saved: SYNTHETIC-ORDER-501/);
  h.node('language').value = 'fil-PH';await h.fire('language', 'change');
  assert.match(h.node('status').textContent, /Nai-save ang order: SYNTHETIC-ORDER-501/);
  assert.match(h.node('status').textContent, /Hindi pa bayad/);
  assert.equal(h.calls('/confirm').length, 1);
  await h.emit('window', 'pagehide');assertPrivateCleared(h);
  assert.equal(h.node('status').textContent, '');
  h.node('language').value = 'en-PH';await h.fire('language', 'change');
  assert.equal(h.node('status').textContent, '', 'A locale change cannot restore the previous private acknowledgement');
});

async function staffTurn(h, transcript, response) {
  h.node('aiConsent').checked = true;
  h.node('transcript').value = transcript;
  if (response) h.enqueue('/voice/turn', req => ({
    operator_id: session().operator.id, needs_clarification: false,
    draft: clone(req.body.previous_draft), ...response(req.body.previous_draft)
  }));
  await h.fire('prepare');
}

const unclear = () => ({ needs_clarification: true, reason: 'QUANTITY_UNCLEAR', question: 'How many portions?' });

test('an unresolved correction revokes the old quote until a successful item change or explicit keep', async () => {
  const h = harness();await h.ready();await h.quote();
  await staffTurn(h, 'Change those portions', unclear);
  assert.equal(h.node('quote').disabled, true);
  assert.equal(h.visible('reviewPanel'), false);
  assert.equal(h.visible('clarificationPanel'), true);
  assert.equal(h.node('clarificationQuestion').textContent, 'How many portions?');
  await staffTurn(h, '   ');
  await staffTurn(h, 'Read it back', () => ({}));
  await staffTurn(h, 'Unrelated conversation', draft => ({
    draft: { ...draft, subtotal_centavos: 24000, lines: draft.lines.map(l => ({ ...l, unit_price_centavos: 12000 })) }
  }));
  await h.fire('quote');await h.confirm();
  assert.equal(h.node('quote').disabled, true);
  assert.equal(h.calls('/voice/turn').length, 3);
  assert.equal(h.calls('/voice/quote').length, 0);assert.equal(h.calls('/quote').length, 1);
  assert.equal(h.calls('/approval').length, 1);assert.equal(h.calls('/confirm').length, 0);
  h.node('language').value = 'fil-PH';await h.fire('language', 'change');
  assert.match(h.node('keepItems').textContent, /nakalistang item/i);
  await staffTurn(h, 'Gawing tatlo', draft => ({ draft: { ...draft, lines: draft.lines.map(l => ({ ...l, quantity: 3 })) } }));
  assert.equal(h.visible('clarificationPanel'), false);assert.equal(h.node('quote').disabled, false);
  await h.fire('quote');assert.equal(h.calls('/voice/quote')[0].body.draft.lines[0].quantity, 3);
  await staffTurn(h, 'Change it again', unclear);
  await h.fire('keepItems');
  assert.equal(h.visible('clarificationPanel'), false);assert.equal(h.node('quote').disabled, false);
  assert.equal(h.visible('reviewPanel'), false);assert.equal(h.calls('/voice/quote').length, 1);
});

test('manual draft changes, discard and ending the shift resolve or clear clarification deliberately', async () => {
  const h = harness();await h.ready();await h.draft();
  await staffTurn(h, 'Change the quantity', unclear);
  h.node('manualQuantity').value = '0';await h.fire('manualItem', 'submit');
  assert.equal(h.node('quote').disabled, true);
  h.node('manualQuantity').value = '1';await h.fire('manualItem', 'submit');
  assert.equal(h.visible('clarificationPanel'), false);assert.match(h.node('draft').innerHTML, /3 ×/);
  await staffTurn(h, 'Change it again', unclear);
  await h.fire('discard');assert.equal(h.visible('clarificationPanel'), false);assert.equal(h.node('quote').disabled, true);
  await h.draft();await staffTurn(h, 'Change these', unclear);
  await h.fire('endShift');assert.equal(h.node('clarificationQuestion').textContent, '');
  h.setSession(session(true));await h.emit('window', 'focus');await h.ready();await h.draft();
  assert.equal(h.visible('clarificationPanel'), false);assert.equal(h.node('quote').disabled, false);
});

test('customer edits and repeated clarification are resolved against the relevant part of the order', async () => {
  const h = harness();await h.ready();await h.draft();
  await staffTurn(h, 'Which portions?', unclear);
  await staffTurn(h, 'For Ana', draft => ({ draft: { ...draft, customer_name: 'Ana' } }));
  assert.equal(h.node('quote').disabled, true, 'A name change cannot resolve an item question');
  await staffTurn(h, 'For whom?', () => ({needs_clarification: true, reason: 'CUSTOMER_UNCLEAR', question: 'What customer name should I use?'}));
  assert.match(h.node('clarificationQuestion').textContent, /customer name/);
  const rename = async name => {
    h.node('customerName').value = name;await h.fire('customerName', 'input');await h.fire('customerName', 'change');
  };
  await rename('Ana');assert.equal(h.node('quote').disabled, true);
  await rename('Marian');assert.equal(h.node('quote').disabled, false);
  assert.equal(h.visible('clarificationPanel'), false);
  await staffTurn(h, 'Change those', unclear);
  await staffTurn(h, 'Clear order', draft => ({ draft: { ...draft, customer_name: '', lines: [] } }));
  assert.equal(h.visible('clarificationPanel'), false);assert.equal(h.node('quote').disabled, true);
  assert.equal(h.calls('/confirm').length, 0);
});
