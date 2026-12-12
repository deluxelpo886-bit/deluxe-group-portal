/* Deluxe Fleet & Operations Portal — © 2026 Deluxe Heavy Equipment Rental L.L.C & Deluxe Energy Solutions L.L.C. All rights reserved. Proprietary & confidential. */
/*
 * Shared finance sub-navigation.
 *
 * Injects one consistent pill bar at the top of every finance / ERP page so the
 * boss can move between the Executive dashboard, Cost Control, Invoicing,
 * Reconciliation and the Netsonic screens in a single tap. Self-contained:
 * styles + markup, no dependencies, matches the portal dark theme.
 */
(function () {
  if (window.__dxFinNav) return; window.__dxFinNav = true;

  var ITEMS = [
    { href: '/menu',         label: 'Menu',        icon: '▤', match: ['/menu'] },
    { href: '/exec',         label: 'Executive',   icon: '📊', match: ['/exec', '/exec-dashboard', '/executive', '/finance-dashboard', '/boss'] },
    { href: '/costs',        label: 'Cost Control',icon: '🧮', match: ['/costs', '/cost-control', '/expenses', '/finance'] },
    { href: '/invoicing',    label: 'Invoicing',   icon: '🧾', match: ['/invoicing', '/invoice', '/invoices'] },
    { href: '/reconcile',    label: 'Reconcile',   icon: '⚖️', match: ['/reconcile', '/reconciliation', '/tally'] },
    { href: '/netsonic',     label: 'Netsonic',    icon: '🔗', match: ['/netsonic', '/integration', '/erp'] },
    { href: '/netsonic-cost',label: 'Cost & ROI',  icon: '💹', match: ['/netsonic-cost', '/netsonic-costing', '/integration-cost', '/erp-cost'] }
  ];

  var path = (location.pathname || '/').replace(/\/+$/, '') || '/';

  var css = ''
    + '.dxfn{position:sticky;top:0;z-index:500;margin:-22px -16px 16px;padding:9px 12px;'
    + 'background:rgba(10,14,19,.82);backdrop-filter:saturate(150%) blur(14px);-webkit-backdrop-filter:saturate(150%) blur(14px);'
    + 'border-bottom:1px solid rgba(255,255,255,.07);animation:dxfnIn .4s cubic-bezier(.22,.61,.36,1) both;}'
    + '.dxfn-in{display:flex;gap:6px;max-width:1080px;margin:0 auto;overflow-x:auto;scrollbar-width:none;-ms-overflow-style:none;}'
    + '.dxfn-in::-webkit-scrollbar{display:none;}'
    + '.dxfn a{flex:0 0 auto;display:inline-flex;align-items:center;gap:6px;text-decoration:none;white-space:nowrap;'
    + 'font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;font-size:12.5px;font-weight:700;'
    + 'color:#93a1b0;background:rgba(255,255,255,.035);border:1px solid rgba(255,255,255,.08);border-radius:999px;'
    + 'padding:7px 13px;transition:color .15s,background .15s,border-color .15s,transform .08s;}'
    + '.dxfn a .i{font-size:13px;opacity:.9;}'
    + '.dxfn a:hover{color:#eef3f7;background:rgba(255,255,255,.07);border-color:rgba(255,255,255,.16);}'
    + '.dxfn a:active{transform:scale(.97);}'
    + '.dxfn a.on{color:#0a0e13;background:linear-gradient(180deg,#5ad1c9,#33c6c0);border-color:transparent;box-shadow:0 6px 16px -8px rgba(51,198,192,.7);}'
    + '.dxfn a.on .i{opacity:1;}'
    + '@keyframes dxfnIn{from{opacity:0;transform:translateY(-8px)}to{opacity:1;transform:none}}'
    + '@media print{.dxfn{display:none;}}';

  function build() {
    var style = document.createElement('style'); style.textContent = css; document.head.appendChild(style);
    var nav = document.createElement('nav'); nav.className = 'dxfn';
    var inner = document.createElement('div'); inner.className = 'dxfn-in';
    ITEMS.forEach(function (it) {
      var a = document.createElement('a'); a.href = it.href;
      var on = it.match.indexOf(path) !== -1;
      if (on) a.className = 'on';
      a.innerHTML = '<span class="i">' + it.icon + '</span>' + it.label;
      inner.appendChild(a);
    });
    nav.appendChild(inner);
    // Put it as the very first thing inside the main .wrap (so it sits above the
    // page's own back-link), falling back to the top of <body>.
    var host = document.querySelector('.wrap') || document.body;
    host.insertBefore(nav, host.firstChild);
    // The pages' own "← back" link is now redundant with the Menu pill — soften it.
    var back = document.querySelector('.back'); if (back) back.style.marginTop = '2px';
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', build);
  else build();
})();
