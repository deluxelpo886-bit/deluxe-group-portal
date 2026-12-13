/* Deluxe Fleet & Operations Portal — © 2026 Deluxe Heavy Equipment Rental L.L.C & Deluxe Energy Solutions L.L.C. All rights reserved. Proprietary & confidential. */
/*
 * Shared finance sub-navigation + print support.
 *
 * Injects one consistent pill bar at the top of every finance / ERP page so the
 * boss can move between the Executive dashboard, Cost Control, Invoicing,
 * Reconciliation and the Netsonic screens in a single tap — and a "Print / PDF"
 * button. A print stylesheet turns the dark page into a clean white report
 * (redefining the design tokens for @media print) with a company header, so any
 * screen saves/prints as a tidy A4 document. Self-contained, no dependencies.
 */
(function () {
  if (window.__dxFinNav) return; window.__dxFinNav = true;

  var ITEMS = [
    { href: '/menu',         label: 'Menu',        icon: '▤', match: ['/menu'] },
    { href: '/exec',         label: 'Executive',   icon: '📊', match: ['/exec', '/exec-dashboard', '/executive', '/finance-dashboard', '/boss'] },
    { href: '/quotation',    label: 'Quotation',   icon: '📝', match: ['/quotation', '/quote', '/quotations'] },
    { href: '/costs',        label: 'Cost Control',icon: '🧮', match: ['/costs', '/cost-control', '/expenses', '/finance'] },
    { href: '/invoicing',    label: 'Invoicing',   icon: '🧾', match: ['/invoicing', '/invoice', '/invoices'] },
    { href: '/reconcile',    label: 'Reconcile',   icon: '⚖️', match: ['/reconcile', '/reconciliation', '/tally'] },
    { href: '/netsonic',     label: 'Netsonic',    icon: '🔗', match: ['/netsonic', '/integration', '/erp'] },
    { href: '/netsonic-cost',label: 'Cost & ROI',  icon: '💹', match: ['/netsonic-cost', '/netsonic-costing', '/integration-cost', '/erp-cost'] }
  ];

  var path = (location.pathname || '/').replace(/\/+$/, '') || '/';
  // Invoicing prints a specific invoice via its own layout, so no whole-page button there.
  var noPrintBtn = ['/invoicing', '/invoice', '/invoices', '/quotation', '/quote', '/quotations'].indexOf(path) !== -1;

  var css = ''
    // ---- screen: nav bar ----
    + '.dxfn{position:sticky;top:0;z-index:500;margin:-22px -16px 16px;padding:9px 12px;'
    + 'background:rgba(10,14,19,.82);backdrop-filter:saturate(150%) blur(14px);-webkit-backdrop-filter:saturate(150%) blur(14px);'
    + 'border-bottom:1px solid rgba(255,255,255,.07);animation:dxfnIn .4s cubic-bezier(.22,.61,.36,1) both;}'
    + '.dxfn-in{display:flex;gap:6px;max-width:1080px;margin:0 auto;overflow-x:auto;scrollbar-width:none;-ms-overflow-style:none;}'
    + '.dxfn-in::-webkit-scrollbar{display:none;}'
    + '.dxfn a,.dxfn button{flex:0 0 auto;display:inline-flex;align-items:center;gap:6px;text-decoration:none;white-space:nowrap;cursor:pointer;'
    + 'font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;font-size:12.5px;font-weight:700;'
    + 'color:#93a1b0;background:rgba(255,255,255,.035);border:1px solid rgba(255,255,255,.08);border-radius:999px;'
    + 'padding:7px 13px;transition:color .15s,background .15s,border-color .15s,transform .08s;}'
    + '.dxfn a .i,.dxfn button .i{font-size:13px;opacity:.9;}'
    + '.dxfn a:hover,.dxfn button:hover{color:#eef3f7;background:rgba(255,255,255,.07);border-color:rgba(255,255,255,.16);}'
    + '.dxfn a:active,.dxfn button:active{transform:scale(.97);}'
    + '.dxfn a.on{color:#0a0e13;background:linear-gradient(180deg,#5ad1c9,#33c6c0);border-color:transparent;box-shadow:0 6px 16px -8px rgba(51,198,192,.7);}'
    + '.dxfn button.print{color:#f4a83a;background:rgba(244,168,58,.1);border-color:rgba(244,168,58,.4);margin-left:auto;}'
    + '.dxfn button.print:hover{color:#1a1300;background:#f4a83a;border-color:transparent;}'
    + '@keyframes dxfnIn{from{opacity:0;transform:translateY(-8px)}to{opacity:1;transform:none}}'
    // ---- print header (hidden on screen) ----
    + '.dx-print-head{display:none;}'
    // ---- print: clean white report ----
    + '@media print{'
    + '  @page{margin:13mm;}'
    + '  :root{--bg:#fff;--bg2:#fff;--card:#fff;--card2:#f6f8fb;--glass:#fff;'
    + '    --line:#dce3ea;--line2:#c6d1db;--text:#0d1b2a;--muted:#3f4f62;--faint:#6b7a89;}'
    + '  html,body{background:#fff !important;color:#0d1b2a !important;padding:0 !important;}'
    + '  .wrap{max-width:100% !important;margin:0 !important;}'
    + '  .dxfn,.back,.acts,.exports,.showall,.filters,.datahealth,.cotog,.warnbar,'
    + '  details,button,.dxfn button,.foot .ws,.web-wrap,#syncPill,#syncMeta{display:none !important;}'
    + '  .card{background:#fff !important;box-shadow:none !important;border:1px solid #dce3ea !important;'
    + '    break-inside:avoid;page-break-inside:avoid;}'
    + '  table{page-break-inside:auto;} tr{page-break-inside:avoid;}'
    + '  a{color:#0d1b2a !important;text-decoration:none !important;}'
    + '  .sec{color:#6b7a89 !important;} h1{color:#0a2a43 !important;}'
    + '  .hh.profit .v,.tile.net .v.pos,.co .rowline.net .val,.mg.hi{color:#0a7d4f !important;}'
    + '  .hh .v,.tile .v,.stat .sv,.tot .tv,.co2 .v{color:#0d1b2a !important;}'
    + '  .foot{color:#777 !important;}'
    + '  .dx-print-head{display:block !important;margin-bottom:16px;border-bottom:2.5px solid #0a2a43;padding-bottom:11px;}'
    + '  .dx-print-head .ph-co{font-size:11px;color:#0a2a43;font-weight:700;letter-spacing:.02em;}'
    + '  .dx-print-head .ph-title{font-size:21px;font-weight:800;color:#0a2a43;margin-top:3px;}'
    + '  .dx-print-head .ph-date{font-size:10.5px;color:#666;margin-top:3px;}'
    + '}';

  function build() {
    var style = document.createElement('style'); style.textContent = css; document.head.appendChild(style);
    var host = document.querySelector('.wrap') || document.body;

    // nav
    var nav = document.createElement('nav'); nav.className = 'dxfn';
    var inner = document.createElement('div'); inner.className = 'dxfn-in';
    ITEMS.forEach(function (it) {
      var a = document.createElement('a'); a.href = it.href;
      if (it.match.indexOf(path) !== -1) a.className = 'on';
      a.innerHTML = '<span class="i">' + it.icon + '</span>' + it.label;
      inner.appendChild(a);
    });
    if (!noPrintBtn) {
      var pb = document.createElement('button'); pb.type = 'button'; pb.className = 'print';
      pb.innerHTML = '<span class="i">🖨</span>Print / PDF';
      pb.addEventListener('click', function () { window.print(); });
      inner.appendChild(pb);
    }
    nav.appendChild(inner);

    // print-only header (company + page title + date)
    var title = (document.title || '').replace(/^Deluxe\s*[—\-]\s*/, '').trim() || 'Report';
    var head = document.createElement('div'); head.className = 'dx-print-head';
    var dstr = new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
    head.innerHTML = '<div class="ph-co">Deluxe Heavy Equipment Rental L.L.C · Deluxe Energy Solutions L.L.C</div>'
      + '<div class="ph-title">' + title + '</div>'
      + '<div class="ph-date">Printed ' + dstr + ' · All figures AED</div>';

    host.insertBefore(nav, host.firstChild);
    host.insertBefore(head, nav); // header before nav -> sits at the very top when printed
    var back = document.querySelector('.back'); if (back) back.style.marginTop = '2px';
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', build);
  else build();
})();
