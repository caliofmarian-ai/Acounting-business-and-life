(() => {
  'use strict';
  const holder = document.getElementById('screenHolder');
  const status = document.getElementById('screenStatus');
  const normalize = value => String(value).replace(/\s+/gu, ' ').trim();
  const money = new Intl.NumberFormat('en-PH', {style: 'currency', currency: 'PHP'});
  const portions = new Intl.NumberFormat('en-PH', {maximumFractionDigits: 3});
  const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
  const messages = {
    match: 'Verificat. Istoricul, vânzările finalizate și încasările coincid în ecranele Merchant la 390 × 844.',
    empty: 'Afacerea nu are o vânzare existentă cu care să verific istoricul.',
    unavailable: 'Aplicația Merchant nu s-a deschis în sesiunea curentă.',
    workspace: 'Aplicația Merchant afișează alt profil sau altă afacere.',
    viewport: 'Browserul nu a oferit dimensiunea cerută de 390 × 844.',
    today: 'Ecranul Merchant Today nu a afișat totalurile așteptate.',
    entry: 'Butonul Quick Sale nu este accesibil în Merchant Today.',
    history: 'Istoricul obișnuit Quick Sale nu a afișat vânzările așteptate.',
    layout: 'Cel puțin un element verificat depășește ecranul sau este acoperit.',
    changed: 'Datele sau sesiunea s-au schimbat în timpul verificării.'
  };
  let active;
  function cancel() {
    active?.abort();
    active = null;
    holder.replaceChildren();
    status.textContent = 'Aștept identificarea afacerii.';
  }
  function requireCheck(condition, code) {
    if (!condition) throw new Error(code);
  }
  async function waitFor(read, signal, code) {
    const until = Date.now() + 45000;
    do {
      signal.throwIfAborted();
      const value = read();
      if (value) return value;
      await pause(120);
    } while (Date.now() < until);
    throw new Error(code);
  }
  function shown(node) {
    return Boolean(node && node.getClientRects().length && node.getBoundingClientRect().width > 0 &&
      node.ownerDocument.defaultView.getComputedStyle(node).visibility === 'visible');
  }
  function layoutProblem(node) {
    const doc = node.ownerDocument;
    const rect = node.getBoundingClientRect();
    const width = doc.documentElement.clientWidth;
    if (rect.left < -1 || rect.right > width + 1) return 'clipped';
    if (doc.documentElement.scrollWidth > width + 1) return 'overflow';

    let inViewport = false;
    for (const box of node.getClientRects()) {
      const x = (box.left + box.right) / 2;
      const y = (box.top + box.bottom) / 2;
      if (y < 0 || y >= doc.defaultView.innerHeight) continue;
      inViewport = true;
      if (node.contains(doc.elementFromPoint(x, y))) return null;
    }
    return inViewport ? 'covered' : 'offscreen';
  }
  async function inspect(node, signal, code = 'layout') {
    requireCheck(shown(node), code);
    let reason;
    // Merchant navigation can scroll to the top while the independent history read is finishing.
    for (let attempt = 0; attempt < 8; attempt++) {
      signal.throwIfAborted();
      node.scrollIntoView({block: 'center', inline: 'nearest', behavior: 'instant'});
      await pause(100);
      signal.throwIfAborted();
      requireCheck(node.isConnected && shown(node), 'changed');
      reason = layoutProblem(node);
      if (!reason) return;
      if (reason !== 'offscreen') break;
    }
    throw Object.assign(new Error(code), {reason, field: node.id ||
      (node.matches('[data-today-action]') ? 'quickSaleButton' : node.matches('strong') ? 'recentItem' : 'recentAmount')});
  }
  async function journey(frame, expected, signal) {
    const win = frame.contentWindow;
    const profile = () => win.BusinessLifeProfileState;
    const profileState = await waitFor(() => profile()?.accountId && profile(), signal, 'unavailable');
    const doc = win.document;
    doc.addEventListener('submit', event => {event.preventDefault(); event.stopImmediatePropagation();}, true);
    requireCheck(win.innerWidth === 390 && win.innerHeight === 844, 'viewport');
    requireCheck(profileState.accountId === 1 && profileState.snapshot?.profiles?.some(p => p.role === 'merchant' && p.enabled), 'workspace');
    if (profileState.surface !== 'profile' || profileState.activeRole !== 'merchant') {
      // The app can show a previously selected Merchant without writing a preference.
      if (profileState.snapshot.account.active_role === 'merchant') win.BusinessLifeShell.showActiveWorkspace();
      else {
        const button = doc.querySelector('button[type="button"][data-account-role="merchant"]');
        requireCheck(shown(button), 'workspace');
        button.click();
      }
    }
    const currentBusiness = () => Number(win.BusinessLifeMerchantToday?.getState().businessId);
    const sameWorkspace = () => profile()?.surface === 'profile' && profile().activeRole === 'merchant' &&
      profile().accountId === 1 && currentBusiness() === Number(expected.business.id);
    await waitFor(() => shown(doc.getElementById('todayContent')) && currentBusiness(), signal, 'today');
    requireCheck(sameWorkspace(), 'workspace');
    const {sales} = expected;
    const completed = doc.getElementById('todayCompletedSales');
    const received = doc.getElementById('todayMoneyReceived');
    const sources = doc.getElementById('todaySalesSources');
    const quickSale = 'Quick Sale ' + portions.format(sales.portions) + ' portion(s) / ' + money.format(sales.amount);
    requireCheck(normalize(sources?.textContent).split(' · ').includes(normalize(quickSale)) &&
      normalize(completed?.textContent) === normalize(money.format(sales.completed)) &&
      normalize(received?.textContent) === normalize(money.format(sales.cash)) && sales.result === 'match', 'today');
    await inspect(completed, signal);
    await inspect(received, signal);
    await inspect(sources, signal);
    status.textContent = 'Merchant Today este verificat. Deschid Quick Sale și citesc istoricul.';
    const enter = doc.querySelector('button[type="button"][data-today-action="quick-sale"]');
    await inspect(enter, signal, 'entry');
    requireCheck(!enter.disabled && sameWorkspace(), 'changed');
    enter.click();
    const history = doc.getElementById('productSaleList');
    const rows = await waitFor(() => {
      if (!shown(doc.getElementById('viewSell')) || !shown(history)) return;
      const latest = [...history.querySelectorAll('.listRow')].filter(row => row.querySelector('.rowMain strong'));
      return latest.length && latest;
    }, signal, 'history');
    requireCheck(rows.length >= sales.rows.length && sales.rows.length > 0, 'history');
    for (const [index, sale] of sales.rows.entries()) {
      const row = rows[index];
      const title = row.querySelector('.rowMain strong'), value = row.querySelector('.rowRight span');
      requireCheck(normalize(title?.textContent) === normalize(portions.format(sale.quantity) + ' × ' + sale.name) &&
        normalize(value?.textContent) === normalize(money.format(sale.revenue)), 'history');
      await inspect(title, signal);
      await inspect(value, signal);
    }
    await inspect(history.querySelector('.rowMain strong'), signal);
    requireCheck(sameWorkspace(), 'changed');
    requireCheck(win.innerWidth === 390 && win.innerHeight === 844, 'viewport');
  }
  async function start(expected, run) {
    cancel();
    const control = new AbortController();
    active = control;
    let frame, outcome, field, reason;
    try {
      requireCheck(expected.sales.count > 0, 'empty');
      status.textContent = 'Deschid ecranul obișnuit Merchant Today pe acest dispozitiv…';
      frame = document.createElement('iframe');
      frame.title = 'Merchant Today și Quick Sale';
      frame.width = '390'; frame.height = '844'; frame.tabIndex = -1;
      frame.setAttribute('sandbox', 'allow-same-origin allow-scripts');
      frame.src = '/api/owner-phone-check/merchant-screen';
      holder.append(frame);
      await journey(frame, expected, control.signal);
      outcome = 'match';
    } catch (error) {
      if (control.signal.aborted) return;
      outcome = Object.hasOwn(messages, error.message) ? error.message : 'unavailable';
      field = error.field; reason = error.reason;
    }
    if (control.signal.aborted) return;
    status.textContent = messages[outcome];
    let width = 0, height = 0;
    try {
      width = frame?.contentWindow?.innerWidth || 0;
      height = frame?.contentWindow?.innerHeight || 0;
    } catch { /* A rejected navigation can leave an unreadable error document. */ }
    try {
      const response = await fetch('/api/owner-phone-check/result', {
        method: 'POST', credentials: 'same-origin', headers: {'Content-Type': 'application/json'},
        signal: control.signal, body: JSON.stringify({stage: 'merchant_screens', run, outcome, field, reason,
          width, height, touch: navigator.maxTouchPoints > 0,
          platformAndroid: navigator.userAgentData?.platform === 'Android' || /Android/i.test(navigator.userAgent)})
      });
      if (!response.ok) throw new Error('receipt');
      if (!control.signal.aborted) status.textContent += ' Rezultat transmis · ' + run.slice(0, 8) + '.';
    } catch {
      if (!control.signal.aborted) status.textContent += ' Transmiterea a eșuat. Apasă „Recitește datele” pentru a reîncerca.';
    }
  }
  window.OwnerMerchantScreens = Object.freeze({start, cancel});
})();
