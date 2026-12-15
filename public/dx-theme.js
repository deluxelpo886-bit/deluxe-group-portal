/* Deluxe Fleet & Operations Portal — © 2026 Deluxe Heavy Equipment Rental L.L.C & Deluxe Energy Solutions L.L.C. All rights reserved. Proprietary & confidential. */
/*
 * Dark / light theme switch, shared by every portal page.
 * Include in <head> so the saved theme is applied before first paint.
 * Any element with [data-theme-toggle] flips the theme when clicked.
 */
(function () {
  var KEY = 'dxTheme';

  function saved() {
    try { return localStorage.getItem(KEY) === 'light' ? 'light' : 'dark'; } catch (e) { return 'dark'; }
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

  function inject() {
    if (document.getElementById('dx-theme-css')) return;
    var st = document.createElement('style'); st.id = 'dx-theme-css'; st.textContent = CSS;
    (document.head || document.documentElement).appendChild(st);
  }

  function label(t) { return t === 'light' ? '🌙 Dark' : '☀️ Light'; }

  function apply(t) {
    inject();
    document.documentElement.setAttribute('data-theme', t);
    var m = document.querySelector('meta[name="theme-color"]');
    if (m) m.setAttribute('content', t === 'light' ? '#f3f5f8' : '#0a0e13');
    document.querySelectorAll('[data-theme-toggle]').forEach(function (b) { b.textContent = label(t); b.setAttribute('aria-label', 'Switch theme'); });
  }

  window.DxTheme = {
    get: saved,
    apply: apply,
    toggle: function () {
      var t = saved() === 'light' ? 'dark' : 'light';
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
