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
    festive: { name: 'Festive', icon: '\uD83C\uDF84', scheme: 'dark', vars: {
      '--bg': '#0b1a12', '--bg2': '#10241a', '--card': '#132a1e', '--card2': '#183526', '--panel': '#132a1e', '--panel2': '#183526',
      '--line': 'rgba(233,197,107,.14)', '--line2': 'rgba(233,197,107,.26)', '--text': '#f4fff7', '--muted': '#a9c7b3',
      '--amber': '#e9c56b', '--gold': '#f7d774', '--red': '#e5484d', '--green': '#41c98a' } }
  };
  var ORDER = ['night', 'day', 'desert', 'festive'];
  var LEGACY = { dark: 'night', light: 'day' };

  function saved() {
    var v = null;
    try { v = localStorage.getItem(KEY); } catch (e) { v = null; }
    v = LEGACY[v] || v;
    return THEMES[v] ? v : 'night';
  }

  // Light palette. Pages that use the shared CSS variables switch fully; the
  // extra rules repaint the common hard-coded dark surfaces so text stays readable.
  var CSS = ''
    + 'html[data-theme="light"]{--bg:#f3f5f8;--bg2:#eaeef3;--panel:#ffffff;--panel2:#f4f6f9;--card:#ffffff;--card2:#f7f9fb;'
    + '--line:#dbe2ea;--line2:#c3cdd8;--text:#16202b;--muted:#4f5f70;--faint:#7b8794;--glass:rgba(255,255,255,.85);color-scheme:light;}'
    + 'html[data-theme="light"] body{background:#f3f5f8 !important;color:#16202b !important;}'
    + 'html[data-theme="light"] .panel,html[data-theme="light"] .card,html[data-theme="light"] .stat,html[data-theme="light"] .tile{background:#ffffff !important;border-color:#dbe2ea !important;color:#16202b !important;}'
    + 'html[data-theme="light"] h1,html[data-theme="light"] h2,html[data-theme="light"] h3,html[data-theme="light"] h4{color:#16202b !important;}'
    + 'html[data-theme="light"] input,html[data-theme="light"] select,html[data-theme="light"] textarea{background:#ffffff !important;color:#16202b !important;border-color:#c3cdd8 !important;}'
    + 'html[data-theme="light"] [style*="background:#20262c"],html[data-theme="light"] [style*="background: #20262c"],html[data-theme="light"] [style*="background:#1c2126"],html[data-theme="light"] [style*="background:#14181c"],html[data-theme="light"] [style*="background:#161b20"],html[data-theme="light"] [style*="background:#181d22"]{background:#ffffff !important;color:#16202b !important;border-color:#c3cdd8 !important;}'
    + 'html[data-theme="light"] [style*="color:#e8ecef"],html[data-theme="light"] [style*="color:#eef3f7"],html[data-theme="light"] [style*="color: #e8ecef"]{color:#16202b !important;}'
    + 'html[data-theme="light"] .leaflet-popup-content-wrapper,html[data-theme="light"] .leaflet-popup-tip{background:#ffffff !important;color:#16202b !important;}'
    + 'html[data-theme="light"] .leaflet-popup-content{color:#16202b !important;}'
    + 'html[data-theme="light"] .leaflet-control button,html[data-theme="light"] .leaflet-control-zoom a{background:#ffffff !important;color:#16202b !important;border-color:#c3cdd8 !important;}'
    + 'html[data-theme="light"] .dg-label{background:#ffffff !important;color:#16202b !important;border-color:#c3cdd8 !important;}'
    + 'html[data-theme="light"] .mapcat{background:#ffffff !important;color:#16202b !important;border-color:#c3cdd8 !important;}'
    + 'html[data-theme="light"] .mapcat.active{background:#f4a83a !important;color:#1a1300 !important;}';

  // Background graphics per theme (light, decorative, never in the way of content).
  var GRAPHICS = ''
    + 'html[data-palette="night"] body::before{content:"";position:fixed;inset:0;pointer-events:none;z-index:-1;'
    + 'background-image:linear-gradient(rgba(255,255,255,.028) 1px,transparent 1px),linear-gradient(90deg,rgba(255,255,255,.028) 1px,transparent 1px);background-size:44px 44px;}'
    + 'html[data-palette="desert"] body::after{content:"";position:fixed;left:0;right:0;bottom:0;height:70px;pointer-events:none;z-index:-1;'
    + 'background:url("data:image/svg+xml,%3Csvg xmlns=%27http://www.w3.org/2000/svg%27 viewBox=%270 0 240 70%27%3E%3Cpath d=%27M0 46 Q60 18 120 42 T240 40 V70 H0Z%27 fill=%27%23e8a24a%27 fill-opacity=%27.12%27/%3E%3Cpath d=%27M0 58 Q70 36 140 56 T240 54 V70 H0Z%27 fill=%27%23e8a24a%27 fill-opacity=%27.08%27/%3E%3C/svg%3E") repeat-x left bottom / 240px 70px;}'
    + 'html[data-palette="festive"] body::before{content:"";position:fixed;left:0;right:0;top:0;height:16px;pointer-events:none;z-index:30;opacity:.9;'
    + 'background:radial-gradient(circle,#e5484d 4px,transparent 5px) 0 4px/26px 16px repeat-x,radial-gradient(circle,#f7d774 3px,transparent 4px) 13px 9px/26px 16px repeat-x;}'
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

  function label(t) { var n = ORDER[(ORDER.indexOf(t) + 1) % ORDER.length]; return THEMES[n].icon + ' ' + THEMES[n].name; }

  function apply(name) {
    inject();
    var t = THEMES[name] ? name : 'night';
    var root = document.documentElement;
    root.setAttribute('data-theme', THEMES[t].scheme);
    root.setAttribute('data-palette', t);
    var vars = THEMES[t].vars || {};
    VAR_KEYS.forEach(function (k) { if (vars[k]) root.style.setProperty(k, vars[k]); else root.style.removeProperty(k); });
    var m = document.querySelector('meta[name="theme-color"]');
    if (m) m.setAttribute('content', THEMES[t].scheme === 'light' ? '#f3f5f8' : (vars['--bg'] || '#0a0e13'));
    document.querySelectorAll('[data-theme-toggle]').forEach(function (b) {
      b.textContent = label(t);
      b.setAttribute('aria-label', 'Switch theme. Current theme: ' + THEMES[t].name);
    });
    snow(t === 'festive');
  }

  window.DxTheme = {
    get: saved,
    apply: apply,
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
