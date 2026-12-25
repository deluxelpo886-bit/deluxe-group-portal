/* Deluxe Fleet & Operations Portal — © 2026 Deluxe Heavy Equipment Rental L.L.C & Deluxe Energy Solutions L.L.C. All rights reserved. Proprietary & confidential. */
/*
 * Dark / light theme switch, shared by every portal page.
 * Include in <head> so the saved theme is applied before first paint.
 * Any element with [data-theme-toggle] flips the theme when clicked.
 */
(function () {
  var KEY = 'dxTheme';

  // Themes: night (dark, the default), day (light), desert (warm sand and gold), festive (green and gold).
  // Older saved choices 'dark' and 'light' map to night and day.
  var THEMES = {
    night:   { name: 'Night',   icon: '\uD83C\uDF19', scheme: 'dark',  vars: null },
    day:     { name: 'Day',     icon: '\u2600\uFE0F', scheme: 'light', vars: null },
    desert:  { name: 'Desert',  icon: '\uD83C\uDFDC\uFE0F', scheme: 'dark', vars: {
      '--bg': '#17120d', '--bg2': '#1e170f', '--card': '#241b12', '--card2': '#2c2215', '--panel': '#241b12', '--panel2': '#2c2215',
      '--line': 'rgba(233,197,107,.13)', '--line2': 'rgba(233,197,107,.22)', '--text': '#f7efe2', '--muted': '#c9b696',
      '--amber': '#e8a24a', '--gold': '#e9c56b', '--teal': '#d8a86a' } },
    uae:     { name: 'UAE holiday', icon: '\uD83C\uDDE6\uD83C\uDDEA', scheme: 'dark', vars: {
      '--bg': '#0e1321', '--bg2': '#131a2b', '--card': '#18213a', '--card2': '#1f2a46', '--panel': '#18213a', '--panel2': '#1f2a46',
      '--line': 'rgba(255,255,255,.08)', '--line2': 'rgba(233,197,107,.30)', '--text': '#f5f7fb', '--muted': '#a9b4c8',
      '--amber': '#e9c56b', '--gold': '#f2d27c', '--red': '#e5484d', '--green': '#2fbf71', '--teal': '#38c8a0' } },
    festive: { name: 'Festive', icon: '\uD83C\uDF84', scheme: 'dark', vars: {
      '--bg': '#0b1a12', '--bg2': '#10241a', '--card': '#132a1e', '--card2': '#183526', '--panel': '#132a1e', '--panel2': '#183526',
      '--line': 'rgba(233,197,107,.14)', '--line2': 'rgba(233,197,107,.26)', '--text': '#f4fff7', '--muted': '#a9c7b3',
      '--amber': '#e9c56b', '--gold': '#f7d774', '--red': '#e5484d', '--green': '#41c98a' } }
  };
  var ORDER = ['auto', 'night', 'day', 'desert', 'festive', 'uae'];
  var LEGACY = { dark: 'night', light: 'day' };

  // UAE public holidays (Dubai calendar). Dates follow the moon and are announced each year, so
  // they are approximate: check them against the official UAE announcements and edit this list.
  var HOLIDAYS = [
    { name: 'New Year', start: '2026-12-31', end: '2027-01-01' },
    { name: 'Ramadan', start: '2026-02-18', end: '2026-03-19' },
    { name: 'Eid Al Fitr', start: '2026-03-19', end: '2026-03-22' },
    { name: 'Eid Al Adha', start: '2026-05-26', end: '2026-05-30' },
    { name: 'Islamic New Year', start: '2026-06-16', end: '2026-06-17' },
    { name: 'Prophet\u2019s Birthday', start: '2026-08-25', end: '2026-08-26' },
    { name: 'UAE National Day', start: '2026-12-02', end: '2026-12-03' },
    { name: 'New Year', start: '2027-01-01', end: '2027-01-01' },
    { name: 'Ramadan', start: '2027-02-08', end: '2027-03-09' },
    { name: 'Eid Al Fitr', start: '2027-03-09', end: '2027-03-11' },
    { name: 'Eid Al Adha', start: '2027-05-15', end: '2027-05-18' },
    { name: 'Islamic New Year', start: '2027-06-06', end: '2027-06-06' },
    { name: 'Prophet\u2019s Birthday', start: '2027-08-14', end: '2027-08-15' },
    { name: 'UAE National Day', start: '2027-12-02', end: '2027-12-03' }
  ];

  // Today's date in Dubai as YYYY-MM-DD, so the holiday starts and ends on the local calendar.
  function dubaiDate(d) {
    try {
      return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dubai', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d || new Date());
    } catch (e) { return (d || new Date()).toISOString().slice(0, 10); }
  }

  // Name of the UAE holiday that falls on this date, or null.
  function holidayFor(d) {
    var day = dubaiDate(d);
    for (var i = 0; i < HOLIDAYS.length; i++) {
      if (day >= HOLIDAYS[i].start && day <= HOLIDAYS[i].end) return HOLIDAYS[i].name;
    }
    return null;
  }

  // What the user chose: 'auto' (default), or one of the named themes. Older 'dark' and 'light' map to night and day.
  function saved() {
    var v = null;
    try { v = localStorage.getItem(KEY); } catch (e) { v = null; }
    v = LEGACY[v] || v;
    return v === 'auto' || THEMES[v] ? v : 'auto';
  }

  // The theme actually shown: Auto becomes the UAE theme on a holiday, otherwise Night.
  function resolve(name) {
    if (name === 'auto') return holidayFor() ? 'uae' : 'night';
    return THEMES[name] ? name : 'night';
  }

  // Background graphics per theme (light, decorative, never in the way of content).
  var GRAPHICS = ''
    + 'html[data-palette="night"] body::before{content:"";position:fixed;inset:0;pointer-events:none;z-index:-1;'
    + 'background-image:linear-gradient(rgba(255,255,255,.028) 1px,transparent 1px),linear-gradient(90deg,rgba(255,255,255,.028) 1px,transparent 1px);background-size:44px 44px;}'
    + 'html[data-palette="desert"] body::after{content:"";position:fixed;left:0;right:0;bottom:0;height:70px;pointer-events:none;z-index:-1;'
    + 'background:url("data:image/svg+xml,%3Csvg xmlns=%27http://www.w3.org/2000/svg%27 viewBox=%270 0 240 70%27%3E%3Cpath d=%27M0 46 Q60 18 120 42 T240 40 V70 H0Z%27 fill=%27%23e8a24a%27 fill-opacity=%27.12%27/%3E%3Cpath d=%27M0 58 Q70 36 140 56 T240 54 V70 H0Z%27 fill=%27%23e8a24a%27 fill-opacity=%27.08%27/%3E%3C/svg%3E") repeat-x left bottom / 240px 70px;}'
    + 'html[data-palette="festive"] body::before{content:"";position:fixed;left:0;right:0;top:0;height:16px;pointer-events:none;z-index:30;opacity:.9;'
    + 'background:radial-gradient(circle,#e5484d 4px,transparent 5px) 0 4px/26px 16px repeat-x,radial-gradient(circle,#f7d774 3px,transparent 4px) 13px 9px/26px 16px repeat-x;}'
    + 'html[data-palette="uae"] body::before{content:"";position:fixed;left:0;right:0;top:0;height:6px;pointer-events:none;z-index:41;'
    + 'background:linear-gradient(90deg,#ff0000 0 7px,transparent 7px),linear-gradient(#00732f 0 33.3%,#ffffff 33.3% 66.6%,#000000 66.6%);}'
    + 'html[data-palette="uae"] body::after{content:"";position:fixed;inset:0;pointer-events:none;z-index:-1;opacity:.6;'
    + 'background:url("data:image/svg+xml,%3Csvg xmlns=%27http://www.w3.org/2000/svg%27 viewBox=%270 0 120 120%27%3E%3Cpath d=%27M30 40a18 18 0 1 0 14 26a14 14 0 1 1-14-26z%27 fill=%27%23e9c56b%27 fill-opacity=%27.07%27/%3E%3Cpath d=%27M92 20l2.2 5.4 5.6.4-4.3 3.6 1.4 5.5-4.9-3-4.9 3 1.4-5.5-4.3-3.6 5.6-.4z%27 fill=%27%23e9c56b%27 fill-opacity=%27.06%27/%3E%3C/svg%3E") repeat 0 0 / 120px 120px;}'
    + '.dx-snow{position:fixed;top:-14px;background:#ffffff;border-radius:50%;pointer-events:none;z-index:-1;opacity:.45;animation:dxfall linear infinite;}'
    + '@keyframes dxfall{from{transform:translateY(0)}to{transform:translateY(112vh)}}'
    + '@media (prefers-reduced-motion:reduce){.dx-snow{animation:none;}}';

  function inject() {
    if (!document.getElementById('dx-theme-css')) {
      var st = document.createElement('style'); st.id = 'dx-theme-css'; st.textContent = CSS;
      (document.head || document.documentElement).appendChild(st);
    }
    if (!document.getElementById('dx-graphics')) {
      var g = document.createElement('style'); g.id = 'dx-graphics'; g.textContent = GRAPHICS;
      (document.head || document.documentElement).appendChild(g);
    }
  }

  // Gentle snowfall for the festive theme only. Flakes are static under reduced-motion.
  function snow(on) {
    if (!document.body) return;
    var old = document.querySelectorAll('.dx-snow');
    if (!on) { old.forEach(function (n) { n.parentNode.removeChild(n); }); return; }
    if (old.length) return;
    var seed = 11;
    function r() { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }
    for (var i = 0; i < 26; i++) {
      var d = document.createElement('div'); d.className = 'dx-snow';
      var z = 3 + r() * 5;
      d.style.cssText = 'width:' + z + 'px;height:' + z + 'px;left:' + (r() * 100) + 'vw;animation-duration:' + (12 + r() * 16) + 's;animation-delay:-' + (r() * 20) + 's;';
      document.body.appendChild(d);
    }
  }

  var VAR_KEYS = ['--bg', '--bg2', '--card', '--card2', '--panel', '--panel2', '--line', '--line2', '--text', '--muted', '--amber', '--gold', '--red', '--green', '--teal'];

  function nameOf(k) { return k === 'auto' ? 'Auto' : THEMES[k].name; }
  function iconOf(k) { return k === 'auto' ? '\u2728' : THEMES[k].icon; }
  function label(choice) { var n = ORDER[(ORDER.indexOf(choice) + 1) % ORDER.length]; return iconOf(n) + ' ' + nameOf(n); }

  function apply(choice) {
    inject();
    var t = resolve(choice || saved());
    var root = document.documentElement;
    root.setAttribute('data-theme', THEMES[t].scheme);
    root.setAttribute('data-palette', t);
    var vars = THEMES[t].vars || {};
    VAR_KEYS.forEach(function (k) { if (vars[k]) root.style.setProperty(k, vars[k]); else root.style.removeProperty(k); });
    var m = document.querySelector('meta[name="theme-color"]');
    if (m) m.setAttribute('content', THEMES[t].scheme === 'light' ? '#f3f5f8' : (vars['--bg'] || '#0a0e13'));
    var now = choice || saved();
    var hol = holidayFor();
    document.querySelectorAll('[data-theme-toggle]').forEach(function (b) {
      b.textContent = label(now);
      var shown = now === 'auto' ? 'Auto (' + THEMES[t].name + (t === 'uae' && hol ? ': ' + hol : '') + ')' : THEMES[t].name;
      b.setAttribute('aria-label', 'Switch theme. Current theme: ' + shown);
      b.setAttribute('title', 'Theme: ' + shown);
    });
    snow(t === 'festive');
  }

  window.DxTheme = {
    get: saved,
    apply: apply,
    resolve: resolve,
    holidayFor: holidayFor,
    themes: THEMES,
    toggle: function () {
      var t = ORDER[(ORDER.indexOf(saved()) + 1) % ORDER.length];
      try { localStorage.setItem(KEY, t); } catch (e) { /* private mode */ }
      apply(t);
    }
  };

  apply(saved());
  document.addEventListener('click', function (e) {
    var b = e.target && e.target.closest ? e.target.closest('[data-theme-toggle]') : null;
    if (b) window.DxTheme.toggle();
  });
  document.addEventListener('DOMContentLoaded', function () { apply(saved()); });
})();
