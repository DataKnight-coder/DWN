// Currency switcher for the static DWN pricing block. Prices are in the HTML (US dollars by
// default); this picks the visitor's likely currency from their time zone and lets them switch.
(() => {
  const block = document.querySelector('[data-pricing]');
  if (!block) return;
  const tabs = [...block.querySelectorAll('[data-currency]')];
  const canada = /^America\/(Toronto|Edmonton|Vancouver|Winnipeg|Halifax|Regina|St_Johns|Moncton|Whitehorse|Yellowknife|Iqaluit|Glace_Bay|Goose_Bay|Swift_Current|Dawson_Creek|Fort_Nelson|Creston|Atikokan|Blanc-Sablon|Cambridge_Bay|Inuvik|Rankin_Inlet|Resolute|Dawson)$/;
  function guess() {
    try { const saved = localStorage.getItem('dwn-currency'); if (saved && tabs.some(t => t.dataset.currency === saved)) return saved; } catch { /* optional */ }
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
    if (canada.test(zone)) return 'CAD';
    if (zone === 'Europe/London' || zone === 'Europe/Belfast') return 'GBP';
    if (zone.startsWith('Europe/')) return 'EUR';
    return 'USD';
  }
  function show(code, remember) {
    const tab = tabs.find(t => t.dataset.currency === code); if (!tab) return;
    const symbol = tab.dataset.symbol;
    tabs.forEach(t => t.setAttribute('aria-selected', String(t === tab)));
    block.querySelectorAll('[data-amounts]').forEach(el => { el.textContent = symbol + JSON.parse(el.dataset.amounts)[code]; });
    block.querySelectorAll('[data-permonth]').forEach(el => { el.textContent = `About ${symbol}${JSON.parse(el.dataset.permonth)[code]} a month`; });
    block.querySelectorAll('a[data-cta]').forEach(a => { a.dataset.cta = a.dataset.cta.replace(/_(USD|GBP|EUR|CAD)$/, '') + '_' + code; });
    if (remember) { try { localStorage.setItem('dwn-currency', code); } catch { /* optional */ } }
  }
  tabs.forEach(t => t.addEventListener('click', () => show(t.dataset.currency, true)));
  show(guess(), false);
})();
