// Token Radar's page. Everything it shows comes from window.RADAR, written beside dashboard/ by
// main.ts. No fetch, no framework, no external asset: the page works from a local file with no network.
(function () {
  'use strict';

  var DATA = window.RADAR;
  var app = document.getElementById('board');
  if (!DATA) {
    app.textContent = 'Token Radar could not find its data bundle. Run main.ts to write data.js beside dashboard/.';
    return;
  }

  var state = { q: '', cat: 'all', chain: 'all', signal: 'all', tab: 'pre', watch: false, sort: 'implied', dir: -1, selected: null };
  var dialog = null;
  var searchEl = null;
  var categoryEl = null;
  var chainEl = null;
  var signalEl = null;
  var watchEl = null;
  var countEl = null;
  var resultsEl = null;
  var preTab = null;
  var liveTab = null;
  var maxImplied = 1;
  var categories = [];
  var chains = [];

  // ---------------------------------------------------------------- numbers and words

  var usd0 = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
  var usd2 = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 2 });
  function fmtUsd(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    if (Math.abs(n) >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (Math.abs(n) >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (Math.abs(n) >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return usd0.format(n);
  }
  function fmtUsdExact(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    return usd0.format(Math.round(n));
  }
  function fmtPct(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    return (n > 0 ? '+' : '') + n.toFixed(2) + '%';
  }
  function fmtAge(days) {
    if (days === null || days === undefined || !isFinite(days)) return 'unknown';
    if (days >= 365) return (days / 365).toFixed(1) + 'y';
    return Math.max(0, Math.round(days)) + 'd';
  }
  function fmtPrior(n) { return (n === null || n === undefined ? 0 : n).toFixed(2) + '×'; }
  function pctClass(n) { return n === null || n === undefined ? 'flat' : n > 0 ? 'up' : n < 0 ? 'down' : 'flat'; }
  function signalOf(r) {
    if (r.change_7d === null || r.change_7d === undefined) return 'no 7d record';
    if (r.change_7d >= 5) return 'warming';
    if (r.change_7d <= -5) return 'cooling';
    return 'steady';
  }
  function ageOf(r) {
    if (r.age_days !== null && r.age_days !== undefined) return r.age_days;
    return ageDays(DATA.as_of, r.listed_at);
  }
  function ageDays(asOf, listedAt) {
    if (!listedAt) return null;
    var a = Date.parse(asOf + 'T00:00:00Z');
    var b = Date.parse(listedAt + 'T00:00:00Z');
    if (!isFinite(a) || !isFinite(b)) return null;
    return Math.max(0, Math.floor((a - b) / 86400000));
  }
  function clamp(n, lo, hi) { return Math.min(hi, Math.max(lo, n)); }
  function categoryOf(r) { return r.category || 'Other'; }
  function chainLabel(r) {
    return r.chains && r.chains.length ? r.chains.slice(0, 3).join(' · ') : 'unnamed chain';
  }
  function findRow(slug) {
    for (var i = 0; i < DATA.rows.length; i++) if (DATA.rows[i].slug === slug) return DATA.rows[i];
    for (var j = 0; j < DATA.live.length; j++) if (DATA.live[j].slug === slug) return DATA.live[j];
    return null;
  }
  function isLive(r) { return r.token_status === 'listed'; }
  function activeRows() { return state.tab === 'pre' ? DATA.rows : DATA.live; }

  // ---------------------------------------------------------------- DOM

  function el(tag, attrs) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        var v = attrs[k];
        if (v === null || v === undefined || v === false) return;
        if (k === 'class') node.className = v;
        else if (k === 'text') node.textContent = v;
        else if (k === 'value' || k === 'checked' || k === 'selected') node[k] = v;
        else if (k.slice(0, 2) === 'on' && typeof v === 'function') node.addEventListener(k.slice(2), v);
        else node.setAttribute(k, String(v));
      });
    }
    for (var i = 2; i < arguments.length; i++) {
      var child = arguments[i];
      if (child === null || child === undefined) continue;
      if (Array.isArray(child)) {
        child.forEach(function (c) { if (c !== null && c !== undefined) node.appendChild(c); });
      } else if (typeof child === 'string') {
        node.appendChild(document.createTextNode(child));
      } else {
        node.appendChild(child);
      }
    }
    return node;
  }

  function chip(text, kind) { return el('span', { class: 'chip' + (kind ? ' ' + kind : ''), text: text }); }

  function clear(node) { while (node.firstChild) node.removeChild(node.firstChild); }

  // ---------------------------------------------------------------- URL state

  function readHash() {
    var raw = window.location.hash.replace(/^#/, '');
    if (!raw) return;
    var p = new URLSearchParams(raw);
    if (p.get('q')) state.q = p.get('q');
    if (p.get('cat')) state.cat = p.get('cat');
    if (p.get('chain')) state.chain = p.get('chain');
    if (p.get('signal')) state.signal = p.get('signal');
    if (p.get('tab') === 'live') state.tab = 'live';
    if (p.get('watch') === '1') state.watch = true;
    if (p.get('sort')) state.sort = p.get('sort');
    if (p.get('dir') === '1' || p.get('dir') === '-1') state.dir = Number(p.get('dir'));
    if (p.get('p')) state.selected = p.get('p');
  }
  function writeHash() {
    var p = new URLSearchParams();
    if (state.q) p.set('q', state.q);
    if (state.cat !== 'all') p.set('cat', state.cat);
    if (state.chain !== 'all') p.set('chain', state.chain);
    if (state.signal !== 'all') p.set('signal', state.signal);
    if (state.tab === 'live') p.set('tab', 'live');
    if (state.watch) p.set('watch', '1');
    if (state.sort !== 'implied') p.set('sort', state.sort);
    if (state.dir !== -1) p.set('dir', String(state.dir));
    if (state.selected) p.set('p', state.selected);
    var next = p.toString();
    try {
      if (next) window.history.replaceState(null, '', '#' + next);
      else window.history.replaceState(null, '', window.location.pathname + window.location.search);
    } catch (e) {
      // A local file may refuse history writes; the page still works without a shareable hash.
    }
  }

  // ---------------------------------------------------------------- filtering and sorting

  function haystack(r) {
    return [r.name, r.slug, r.category, (r.chains || []).join(' '), r.symbol, r.gecko_id].join(' ').toLowerCase();
  }
  function matchesFilters(r) {
    if (state.tab === 'pre' && state.watch && !r.is_watchlist) return false;
    if (state.cat !== 'all' && categoryOf(r) !== state.cat) return false;
    if (state.chain !== 'all' && (r.chains || []).indexOf(state.chain) < 0) return false;
    if (state.signal !== 'all') {
      var sig = signalOf(r);
      if (state.signal === 'unknown') { if (r.growth_known !== false && r.change_7d !== null && r.change_7d !== undefined) return false; }
      else if (state.signal === 'warming') { if (!(r.change_7d >= 5)) return false; }
      else if (state.signal === 'cooling') { if (!(r.change_7d <= -5)) return false; }
      else if (state.signal === 'steady') { if (sig !== 'steady') return false; }
      else if (state.signal === 'old') { var a = ageOf(r); if (a === null || a < 730) return false; }
      else if (state.signal === 'young') { var y = ageOf(r); if (y === null || y >= 180) return false; }
    }
    var q = state.q.trim().toLowerCase();
    if (q && haystack(r).indexOf(q) < 0) return false;
    return true;
  }
  function filteredRows() { return activeRows().filter(matchesFilters); }

  function sortValue(r, key) {
    if (key === 'name') return r.name.toLowerCase();
    if (key === 'rank') return r.rank;
    if (key === 'tvl') return r.tvl_usd;
    if (key === 'growth') return r.change_7d === null || r.change_7d === undefined ? -Infinity : r.change_7d;
    if (key === 'age') { var a = ageOf(r); return a === null ? Infinity : a; }
    if (key === 'prior') return r.category_prior || 0;
    if (key === 'mcap') return r.mcap_usd === null || r.mcap_usd === undefined ? -Infinity : r.mcap_usd;
    return r.implied_value_usd;
  }
  function sortedRows(list) {
    return list.slice().sort(function (a, b) {
      var av = sortValue(a, state.sort);
      var bv = sortValue(b, state.sort);
      if (av < bv) return -state.dir;
      if (av > bv) return state.dir;
      if (a.slug < b.slug) return -1;
      if (a.slug > b.slug) return 1;
      return 0;
    });
  }

  // ---------------------------------------------------------------- masthead, hero, controls

  function masthead() {
    return el('header', { class: 'masthead' },
      el('div', { class: 'brand' },
        el('span', { class: 'scope', 'aria-hidden': 'true' }),
        el('div', null,
          el('div', { class: 'brand-name', text: 'Token Radar' }),
          el('div', { class: 'brand-sub', text: 'pre-token signal desk · offline build' })
        )
      ),
      el('div', { class: 'meta' },
        el('span', { text: 'snapshot ' + DATA.as_of }),
        el('span', { text: DATA.model.version }),
        el('span', { text: DATA.universe_size + ' protocols indexed' }),
        el('span', { class: 'live', text: 'no network' })
      )
    );
  }

  function hero() {
    var watch = DATA.watchlist_size;
    var early = DATA.early_size;
    return el('section', { class: 'hero' },
      el('div', null,
        el('div', { class: 'kicker', text: 'launch intelligence / pre-token only' }),
        el('h1', { text: 'Find the launch before the chart does.' }),
        el('p', { class: 'lede' },
          'A ranked board of ',
          el('b', { text: String(DATA.board_size) }),
          ' protocols whose DefiLlama record carries no token. All ',
          el('b', { text: String(watch) }),
          ' watchlist names are covered, and ',
          el('b', { text: String(early) }),
          ' early records sit outside the watchlist floor. DefiLlama records no token for these protocols; that is not proof one will ever launch.'
        )
      ),
      el('div', { class: 'stats' },
        el('div', { class: 'stat accent' }, el('b', { text: watch + ' / ' + watch }), el('span', { text: 'watchlist coverage' })),
        el('div', { class: 'stat' }, el('b', { text: String(DATA.board_size) }), el('span', { text: 'pre-token rows ranked' })),
        el('div', { class: 'stat' }, el('b', { text: String(DATA.live_size) }), el('span', { text: 'listed tokens set aside' })),
        el('div', { class: 'stat' }, el('b', { text: DATA.median_growth_7d === null ? 'n/a' : fmtPct(DATA.median_growth_7d) }), el('span', { text: 'median 7d TVL change' }))
      )
    );
  }

  function option(value, label, selected) {
    return el('option', { value: value, text: label, selected: selected });
  }

  function controls() {
    var catOptions = [option('all', 'All categories', state.cat === 'all')].concat(categories.map(function (c) { return option(c, c, state.cat === c); }));
    var chainOptions = [option('all', 'All chains', state.chain === 'all')].concat(chains.map(function (c) { return option(c, c, state.chain === c); }));
    var signalOptions = [
      option('all', 'Any signal', state.signal === 'all'),
      option('warming', 'Warming · 7d ≥ +5%', state.signal === 'warming'),
      option('cooling', 'Cooling · 7d ≤ −5%', state.signal === 'cooling'),
      option('steady', 'Steady · inside ±5%', state.signal === 'steady'),
      option('unknown', 'No 7d record', state.signal === 'unknown'),
      option('old', 'Long-running · 2y+', state.signal === 'old'),
      option('young', 'Young · under 180d', state.signal === 'young')
    ];
    searchEl = el('input', { class: 'input', id: 'q', type: 'search', placeholder: 'Search a protocol, category or chain', value: state.q, autocomplete: 'off', 'aria-label': 'Search the board' });
    searchEl.addEventListener('input', function () { state.q = searchEl.value; writeHash(); updateResults(); });
    categoryEl = el('select', { class: 'select', id: 'category', 'aria-label': 'Filter by category' }, catOptions);
    categoryEl.addEventListener('change', function () { state.cat = categoryEl.value; writeHash(); updateResults(); });
    chainEl = el('select', { class: 'select', id: 'chain', 'aria-label': 'Filter by chain' }, chainOptions);
    chainEl.addEventListener('change', function () { state.chain = chainEl.value; writeHash(); updateResults(); });
    signalEl = el('select', { class: 'select', id: 'signal', 'aria-label': 'Filter by signal' }, signalOptions);
    signalEl.addEventListener('change', function () { state.signal = signalEl.value; writeHash(); updateResults(); });
    watchEl = el('input', { type: 'checkbox', checked: state.watch, id: 'watch', disabled: state.tab !== 'pre' });
    watchEl.addEventListener('change', function () { state.watch = watchEl.checked; writeHash(); updateResults(); });
    preTab = el('button', { class: 'tab', type: 'button', text: 'Pre-token', 'aria-pressed': state.tab === 'pre' ? 'true' : 'false' });
    liveTab = el('button', { class: 'tab', type: 'button', text: 'Already trading', 'aria-pressed': state.tab === 'live' ? 'true' : 'false' });
    preTab.addEventListener('click', function () { setTab('pre'); });
    liveTab.addEventListener('click', function () { setTab('live'); });
    countEl = el('span', { class: 'count' });
    var reset = el('button', { class: 'reset', type: 'button', text: 'Reset filters' });
    reset.addEventListener('click', resetFilters);
    return el('section', { class: 'controls', 'aria-label': 'Board controls' },
      el('div', { class: 'field search-field' }, el('label', { for: 'q', text: 'Search' }), searchEl),
      el('div', { class: 'field' }, el('label', { for: 'category', text: 'Category' }), categoryEl),
      el('div', { class: 'field' }, el('label', { for: 'chain', text: 'Chain' }), chainEl),
      el('div', { class: 'field' }, el('label', { for: 'signal', text: 'Signal' }), signalEl),
      el('div', { class: 'field tabs-field' }, el('span', { class: 'label', text: 'Record' }), el('div', { class: 'tabs' }, preTab, liveTab)),
      el('div', { class: 'field' }, el('span', { class: 'label', text: 'Filter' }), reset),
      el('div', { class: 'controls-foot' },
        el('label', { class: 'toggle', for: 'watch' }, watchEl, 'Watchlist rows only'),
        countEl,
        el('span', { class: 'spacer' }),
        el('span', { class: 'count', text: 'Click any row for its model, risk limits and farm plan.' })
      )
    );
  }

  function setTab(tab) {
    state.tab = tab;
    preTab.setAttribute('aria-pressed', tab === 'pre' ? 'true' : 'false');
    liveTab.setAttribute('aria-pressed', tab === 'live' ? 'true' : 'false');
    if (watchEl) watchEl.disabled = tab !== 'pre';
    writeHash();
    updateResults();
  }
  function resetFilters() {
    state.q = '';
    state.cat = 'all';
    state.chain = 'all';
    state.signal = 'all';
    state.watch = false;
    state.sort = 'implied';
    state.dir = -1;
    if (searchEl) searchEl.value = '';
    if (categoryEl) categoryEl.value = 'all';
    if (chainEl) chainEl.value = 'all';
    if (signalEl) signalEl.value = 'all';
    if (watchEl) watchEl.checked = false;
    writeHash();
    updateResults();
  }

  // ---------------------------------------------------------------- table

  function sortHeader(key, label, align) {
    var active = state.sort === key;
    return el('th', { scope: 'col', class: align || null },
      el('button', { type: 'button', onclick: function () {
        if (state.sort === key) state.dir = -state.dir;
        else { state.sort = key; state.dir = key === 'name' || key === 'rank' ? 1 : -1; }
        writeHash();
        updateResults();
      } },
        label,
        active ? el('span', { class: 'sort', 'aria-hidden': 'true', text: state.dir < 0 ? '↓' : '↑' }) : null
      )
    );
  }

  function boardTable() {
    var list = sortedRows(filteredRows());
    if (list.length === 0) return emptyState();
    var tbody = el('tbody');
    list.forEach(function (r) {
      var tr = el('tr', {
        'data-slug': r.slug,
        'data-selected': state.selected === r.slug ? 'true' : 'false',
        tabindex: '0',
        onclick: function () { openDetail(r.slug); },
        onkeydown: function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openDetail(r.slug); } }
      },
        el('td', { class: 'rank' }, '#', el('small', { text: String(r.rank) })),
        el('td', { class: 'protocol' },
          el('div', { class: 'pname' }, r.name, r.is_watchlist ? chip('watchlist', 'watch') : chip('early', 'early')),
          el('div', { class: 'chips' }, chip(categoryOf(r)), (r.chains || []).slice(0, 2).map(function (c) { return chip(c); }))
        ),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'num ' + pctClass(r.change_7d), text: fmtPct(r.change_7d) }),
        el('td', { class: 'num', text: fmtAge(r.age_days) + (r.age_known ? '' : '*') }),
        el('td', { class: 'num prior', text: fmtPrior(r.category_prior) }),
        el('td', null,
          el('div', { class: 'implied' },
            el('div', { class: 'bar', 'aria-hidden': 'true' }, el('i', { style: 'width:' + Math.max(3, Math.round((r.implied_value_usd / maxImplied) * 100)) + '%' })),
            el('b', { text: fmtUsd(r.implied_value_usd) })
          )
        ),
        el('td', null, el('span', { class: 'status', text: 'no token recorded' }))
      );
      tbody.appendChild(tr);
    });
    return el('div', { class: 'panel' },
      el('div', { class: 'panel-head' },
        el('h2', { text: 'Pre-token board' }),
        el('p', { text: 'Ranked by implied value. The watchlist is a floor, never a ceiling; * marks an age default.' })
      ),
      el('div', { class: 'table-wrap' },
        el('table', { 'aria-label': 'Pre-token protocols ranked by implied value' },
          el('thead', null, el('tr', null,
            sortHeader('rank', 'Rank'),
            sortHeader('name', 'Protocol'),
            sortHeader('tvl', 'TVL'),
            sortHeader('growth', '7d TVL'),
            sortHeader('age', 'Age'),
            sortHeader('prior', 'Prior'),
            sortHeader('implied', 'Implied value'),
            el('th', { scope: 'col', text: 'Record' })
          )),
          tbody
        )
      )
    );
  }

  function liveTable() {
    var list = sortedRows(filteredRows());
    if (list.length === 0) return emptyState();
    var tbody = el('tbody');
    list.forEach(function (r) {
      var tr = el('tr', {
        'data-slug': r.slug,
        'data-selected': state.selected === r.slug ? 'true' : 'false',
        tabindex: '0',
        onclick: function () { openDetail(r.slug); },
        onkeydown: function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openDetail(r.slug); } }
      },
        el('td', { class: 'rank', text: r.symbol || '—' }),
        el('td', { class: 'protocol' },
          el('div', { class: 'pname' }, r.name, chip('listed', 'listed')),
          el('div', { class: 'chips' }, chip(categoryOf(r)), (r.chains || []).slice(0, 2).map(function (c) { return chip(c); }))
        ),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'num ' + pctClass(r.change_7d), text: fmtPct(r.change_7d) }),
        el('td', { class: 'num', text: fmtAge(ageOf(r)) }),
        el('td', { class: 'num', text: fmtUsd(r.mcap_usd) }),
        el('td', null, el('span', { class: 'status trading', text: 'already trades' }))
      );
      tbody.appendChild(tr);
    });
    return el('div', { class: 'panel' },
      el('div', { class: 'panel-head' },
        el('h2', { text: 'Already trading' }),
        el('p', { text: 'DefiLlama records a token here, so these records are kept out of the implied-value ranking.' })
      ),
      el('div', { class: 'table-wrap' },
        el('table', { 'aria-label': 'Protocols whose record already carries a token' },
          el('thead', null, el('tr', null,
            el('th', { scope: 'col', text: 'Token' }),
            sortHeader('name', 'Protocol'),
            sortHeader('tvl', 'TVL'),
            sortHeader('growth', '7d TVL'),
            sortHeader('age', 'Age'),
            sortHeader('mcap', 'Market cap'),
            el('th', { scope: 'col', text: 'Record' })
          )),
          tbody
        )
      )
    );
  }

  function emptyState() {
    return el('div', { class: 'panel' },
      el('div', { class: 'empty' },
        el('h2', { text: 'No record matches those filters' }),
        el('p', { text: 'Clear the search or choose another category, chain or signal. The board never invents a protocol to fill a gap.' }),
        el('button', { class: 'reset', type: 'button', text: 'Clear filters', onclick: resetFilters })
      )
    );
  }

  function updateResults() {
    if (!resultsEl) return;
    clear(resultsEl);
    resultsEl.appendChild(state.tab === 'pre' ? boardTable() : liveTable());
    clear(countEl);
    var shown = filteredRows().length;
    var total = activeRows().length;
    countEl.appendChild(document.createTextNode('Showing '));
    countEl.appendChild(el('b', { text: String(shown) }));
    countEl.appendChild(document.createTextNode(' of ' + total + (state.tab === 'pre' ? ' pre-token rows' : ' trading records')));
    if (state.selected) markSelected();
  }

  function markSelected() {
    var trs = document.querySelectorAll('tr[data-slug]');
    for (var i = 0; i < trs.length; i++) {
      trs[i].setAttribute('data-selected', trs[i].getAttribute('data-slug') === state.selected ? 'true' : 'false');
    }
  }

  // ---------------------------------------------------------------- method panel

  function methodPanel() {
    var m = DATA.model;
    var boardCats = [];
    var seen = {};
    DATA.rows.forEach(function (r) {
      var c = categoryOf(r);
      if (!seen[c]) { seen[c] = true; boardCats.push(c); }
    });
    boardCats.sort(function (a, b) {
      var pa = m.category_priors[a] !== undefined ? m.category_priors[a] : m.default_prior;
      var pb = m.category_priors[b] !== undefined ? m.category_priors[b] : m.default_prior;
      return pb - pa || (a < b ? -1 : 1);
    });
    var priorLines = boardCats.map(function (c) {
      var p = m.category_priors[c] !== undefined ? m.category_priors[c] : m.default_prior;
      return el('div', { class: 'prior-line' }, el('span', { text: c }), el('b', { text: p.toFixed(2) + '×' }));
    });
    return el('section', { class: 'method', 'aria-label': 'Model, provenance, uncertainty and risks' },
      el('div', { class: 'card' },
        el('h2', null, 'The formula ', el('span', { class: 'tag', text: DATA.model.version })),
        el('p', { text: 'One function scores every pre-token record. No protocol name is special-cased, and no row is hand-picked.' }),
        el('div', { class: 'formula' },
          'implied = round( tvl_usd × category_prior × ',
          el('em', { text: '(1 + clamp(change_7d, ' + m.growth_floor + ', ' + m.growth_cap + ') / 100 × ' + m.growth_weight + ')' }),
          ' × ',
          el('em', { text: '(' + m.maturity_floor + ' + min(age_days, ' + m.maturity_days + ') / ' + m.maturity_days + ' × ' + m.maturity_range + ')' }),
          ' )'
        ),
        el('div', { class: 'notes' },
          el('div', { class: 'note' },
            el('b', { text: 'Selection' }),
            el('p', { text: 'Every watchlist slug is included. The early radar adds other pre-token records unless they are a CEX, a bridge, a liquid-staking or restaking receipt, a wrapped or staked product, a versioned pool, or an exchange-branded product. ' + DATA.excluded_pre_token + ' structural receipts were left out; live-token records are shown separately.' })
          ),
          el('div', { class: 'note prov' },
            el('b', { text: 'Provenance' }),
            el('p', { text: DATA.notes.provenance + ' Read the snapshot at ' + DATA.as_of + '; floor $' + Math.round(DATA.floor_usd / 1e6) + 'M.' })
          ),
          el('div', { class: 'note warn' },
            el('b', { text: 'Uncertainty' }),
            el('p', { text: DATA.notes.uncertainty })
          ),
          el('div', { class: 'note risk' },
            el('b', { text: 'Risk limits' }),
            el('p', { text: DATA.notes.risk })
          )
        )
      ),
      el('div', { class: 'card' },
        el('h2', null, 'Category priors ', el('span', { class: 'tag', text: 'broad, not per-name' })),
        el('p', { text: m.prior_note + ' A category not in the table uses ' + m.default_prior.toFixed(2) + '×.' }),
        el('div', { class: 'prior-grid' }, priorLines)
      )
    );
  }

  function footer() {
    return el('footer', { class: 'footer' },
      el('span', null, el('b', { text: 'Token Radar' }), ' · ' + DATA.model.version + ' · snapshot ' + DATA.as_of),
      el('span', { text: 'Offline static page. Not investment advice; no token or airdrop is promised.' })
    );
  }

  // ---------------------------------------------------------------- detail drawer

  function makeDialog() {
    dialog = el('dialog', { class: 'detail', id: 'detail', 'aria-labelledby': 'detail-title' });
    dialog.addEventListener('close', function () {
      state.selected = null;
      writeHash();
      markSelected();
    });
    document.body.appendChild(dialog);
  }

  function closeDialog() {
    if (typeof dialog.close === 'function' && dialog.open) dialog.close();
    else {
      dialog.removeAttribute('open');
      state.selected = null;
      writeHash();
      markSelected();
    }
  }

  function parseStep(s) {
    var at = s.indexOf(' Cost: ');
    if (at < 0) return { action: s, cost: '', time: '' };
    var action = s.slice(0, at);
    var rest = s.slice(at + 7);
    var t = rest.lastIndexOf('. Time: ');
    if (t < 0) return { action: action, cost: rest.replace(/\.$/, ''), time: '' };
    return { action: action, cost: rest.slice(0, t), time: rest.slice(t + 8).replace(/\.$/, '') };
  }

  function chainSummary(r) {
    var list = r.chains || [];
    if (list.length === 0) return 'unnamed chain';
    if (list.length <= 4) return list.join(' · ');
    return list.slice(0, 4).join(' · ') + ' +' + (list.length - 4) + ' more';
  }

  function detailHead(r) {
    var live = isLive(r);
    return el('div', { class: 'detail-head' },
      el('div', null,
        el('div', { class: 'detail-kicker', text: live ? 'listed token · set aside' : 'rank #' + r.rank + ' of ' + DATA.board_size + (r.is_watchlist ? ' · watchlist' : ' · early radar') }),
        el('h2', { id: 'detail-title', text: r.name }),
        el('p', { class: 'detail-sub', text: categoryOf(r) + ' · ' + chainSummary(r) + ' · ' + r.slug })
      ),
      el('button', { class: 'close', type: 'button', 'aria-label': 'Close details', text: 'Close', onclick: closeDialog })
    );
  }

  function metric(label, value, cls) {
    return el('div', { class: 'metric' + (cls ? ' ' + cls : '') }, el('span', { text: label }), el('b', { text: value }));
  }

  function preDetail(r) {
    var m = DATA.model;
    var growthText = r.growth_known ? fmtPct(r.change_7d) : '0% (default)';
    var ageText = r.age_known ? fmtAge(r.age_days) : fmtAge(r.age_days) + ' (default)';
    var rawGrowth = r.growth_known ? r.change_7d : 0;
    var growthPct = clamp(rawGrowth, m.growth_floor, m.growth_cap);
    var growthMult = 1 + (growthPct / 100) * m.growth_weight;
    var maturityMult = m.maturity_floor + (Math.min(Math.max(r.age_days, 0), m.maturity_days) / m.maturity_days) * m.maturity_range;
    var recomputed = Math.min(100000000000000, Math.max(1, Math.round(r.tvl_usd * r.category_prior * growthMult * maturityMult)));
    var ageDefault = r.age_known ? '' : ' A null listed_at is treated as ' + m.unknown_age_days + ' days.';
    return [
      el('div', { class: 'status-banner' },
        el('b', { text: 'DefiLlama records no token for this protocol.' }),
        ' That is a record, not proof that no token exists or will be issued. The row is ranked by the model below; the value is an estimate, never a promise.'
      ),
      el('div', { class: 'metric-grid' },
        metric('implied value', fmtUsdExact(r.implied_value_usd), 'hero-metric wide'),
        metric('tvl', fmtUsd(r.tvl_usd)),
        metric('7d tvl change', growthText),
        metric('age with no token', ageText),
        metric('category prior', fmtPrior(r.category_prior)),
        metric('growth multiplier', String(r.growth_multiplier)),
        metric('maturity multiplier', String(r.maturity_multiplier))
      ),
      el('section', { class: 'detail-section' },
        el('h3', { text: 'The arithmetic' }),
        el('div', { class: 'equation' },
          'implied = round( ' + fmtUsdExact(r.tvl_usd) + ' × ' + r.category_prior.toFixed(2) + ' × (1 + clamp(' + growthPct + ', ' + m.growth_floor + ', ' + m.growth_cap + ')/100 × ' + m.growth_weight + ') × (' + m.maturity_floor + ' + min(' + r.age_days + ', ' + m.maturity_days + ')/' + m.maturity_days + ' × ' + m.maturity_range + ') )',
          el('br'),
          el('span', { class: 'op', text: '= ' + fmtUsdExact(recomputed) })
        ),
        el('div', { class: 'work' },
          el('div', { class: 'work-row' }, el('span', { text: 'TVL in the snapshot' }), el('b', { text: fmtUsdExact(r.tvl_usd) })),
          el('div', { class: 'work-row' }, el('span', { text: 'Category prior (' + categoryOf(r) + ')' }), el('b', { text: r.category_prior.toFixed(2) + '×' })),
          el('div', { class: 'work-row' }, el('span', { text: '7d input → multiplier' }), el('b', { text: growthText + ' → ' + r.growth_multiplier })),
          el('div', { class: 'work-row' }, el('span', { text: 'Age input → multiplier' }), el('b', { text: ageText + ' → ' + r.maturity_multiplier })),
          el('div', { class: 'work-row' }, el('span', { text: 'Recomputed from those inputs' }), el('b', { text: fmtUsdExact(recomputed) + (recomputed === r.implied_value_usd ? ' ✓' : ' ≠ board') }))
        ),
        el('p', { class: 'detail-foot', text: 'The page recomputes the row from the snapshot figures and the model constants; it does not trust a stored total. Multipliers are shown to four decimals, and the calculation uses full precision. Growth is clamped to ' + m.growth_floor + '%..' + m.growth_cap + '%; age is capped at ' + m.maturity_days + ' days.' + ageDefault })
      ),
      el('section', { class: 'detail-section' },
        el('h3', { text: 'Farm plan · cost and time at each step' }),
        el('ol', { class: 'steps' }, r.farm_steps.map(function (s) {
          var p = parseStep(s);
          return el('li', { class: 'step' },
            el('div', { class: 'step-body' },
              el('p', { text: p.action }),
              el('div', { class: 'step-meta' },
                p.cost ? el('span', { class: 'pill cost', text: 'cost · ' + p.cost }) : null,
                p.time ? el('span', { class: 'pill time', text: 'time · ' + p.time }) : null
              )
            )
          );
        }))
      ),
      el('section', { class: 'detail-section' },
        el('h3', { text: 'What this estimate does not know' }),
        el('div', { class: 'notes' },
          el('div', { class: 'note warn' }, el('b', { text: 'Uncertainty' }), el('p', { text: DATA.notes.uncertainty })),
          el('div', { class: 'note risk' }, el('b', { text: 'Risk limits' }), el('p', { text: DATA.notes.risk })),
          el('div', { class: 'note prov' }, el('b', { text: 'Provenance' }), el('p', { text: DATA.notes.provenance }))
        )
      )
    ];
  }

  function liveDetail(r) {
    var age = ageOf(r);
    return [
      el('div', { class: 'status-banner listed' },
        el('b', { text: 'A token is already listed in this record.' }),
        ' ' + (r.symbol ? 'Ticker ' + r.symbol + '. ' : '') + 'Market cap ' + fmtUsd(r.mcap_usd) + '. This record is kept out of the implied-value ranking because its launch is no longer hypothetical.'
      ),
      el('div', { class: 'metric-grid' },
        metric('market cap', fmtUsd(r.mcap_usd), 'hero-metric wide'),
        metric('tvl', fmtUsd(r.tvl_usd)),
        metric('7d tvl change', fmtPct(r.change_7d)),
        metric('age', age === null ? 'unknown' : fmtAge(age)),
        metric('token symbol', r.symbol || 'not recorded'),
        metric('gecko id', r.gecko_id || 'not recorded'),
        metric('listed at', r.listed_at || 'not recorded')
      ),
      el('section', { class: 'detail-section' },
        el('h3', { text: 'Why it is not scored' }),
        el('p', { text: 'The board ranks protocols whose record carries no token. When DefiLlama records a token, the market cap is a fact about a traded asset and is shown as such; applying a pre-token model to it would mix two different questions.' })
      ),
      el('section', { class: 'detail-section' },
        el('h3', { text: 'Provenance and risk' }),
        el('div', { class: 'notes' },
          el('div', { class: 'note prov' }, el('b', { text: 'Provenance' }), el('p', { text: DATA.notes.provenance })),
          el('div', { class: 'note risk' }, el('b', { text: 'Risk limits' }), el('p', { text: DATA.notes.risk }))
        )
      )
    ];
  }

  function openDetail(slug) {
    var r = findRow(slug);
    if (!r) return;
    state.selected = slug;
    writeHash();
    clear(dialog);
    dialog.appendChild(detailHead(r));
    var body = el('div', { class: 'detail-body' });
    (isLive(r) ? liveDetail(r) : preDetail(r)).forEach(function (node) { body.appendChild(node); });
    dialog.appendChild(body);
    if (typeof dialog.showModal === 'function') {
      if (!dialog.open) dialog.showModal();
    } else {
      dialog.setAttribute('open', '');
    }
    markSelected();
  }

  // ---------------------------------------------------------------- boot

  readHash();
  maxImplied = 1;
  DATA.rows.forEach(function (r) { if (r.implied_value_usd > maxImplied) maxImplied = r.implied_value_usd; });
  var catSet = {};
  DATA.rows.concat(DATA.live).forEach(function (r) { catSet[categoryOf(r)] = true; });
  categories = Object.keys(catSet).sort();
  var chainSet = {};
  DATA.rows.concat(DATA.live).forEach(function (r) { (r.chains || []).forEach(function (c) { chainSet[c] = true; }); });
  chains = Object.keys(chainSet).sort();
  if (categories.indexOf(state.cat) < 0) state.cat = 'all';
  if (chains.indexOf(state.chain) < 0) state.chain = 'all';

  makeDialog();
  app.textContent = '';
  resultsEl = el('div', { id: 'results' });
  var shell = el('div', { class: 'shell' });
  shell.appendChild(masthead());
  shell.appendChild(hero());
  shell.appendChild(controls());
  shell.appendChild(resultsEl);
  shell.appendChild(methodPanel());
  shell.appendChild(footer());
  app.appendChild(shell);
  app.setAttribute('aria-busy', 'false');
  updateResults();
  if (state.selected) openDetail(state.selected);
  window.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && dialog.open) closeDialog();
  });
})();
