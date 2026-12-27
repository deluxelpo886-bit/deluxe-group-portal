/* Deluxe Fleet & Operations Portal — © 2026 Deluxe Heavy Equipment Rental L.L.C & Deluxe Energy Solutions L.L.C. All rights reserved. Proprietary & confidential. */
/*
 * One consistent line-icon set for the menu tiles and the bottom tab bar.
 * The page keeps its emoji in the HTML; this script swaps each known emoji for a matching
 * line icon (24-grid, 1.8 stroke, currentColor), so icons follow the theme colours.
 * Unknown emoji fall back to a small dot. Icons are inline SVG, so no extra requests are made.
 */
(function () {
  var OPEN = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">';

  var ICONS = {
    house: '<path d="M3 11l9-7 9 7"/><path d="M5 10v10h14V10"/><path d="M10 20v-6h4v6"/>',
    map: '<path d="M9 4L3 6v14l6-2 6 2 6-2V4l-6 2-6-2z"/><path d="M9 4v14"/><path d="M15 6v14"/>',
    wrench: '<path d="M14.5 6.5a4.5 4.5 0 0 0 5.6 5.6l-8.1 8.1a2.1 2.1 0 0 1-3-3l8.1-8.1a4.5 4.5 0 0 0-2.6-2.6z"/>',
    pen: '<path d="M4 20h4L19 9l-4-4L4 16v4z"/><path d="M14 6l4 4"/>',
    files: '<path d="M8 3h9l4 4v12H8z"/><path d="M4 7v13h11"/>',
    pin: '<path d="M12 21s6-5.6 6-11a6 6 0 1 0-12 0c0 5.4 6 11 6 11z"/><circle cx="12" cy="10" r="2"/>',
    clipboard: '<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4h6v3H9z"/>',
    chart: '<path d="M4 20V4"/><path d="M4 20h16"/><path d="M8 16v-5"/><path d="M12 16V8"/><path d="M16 16v-7"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
    pulse: '<path d="M3 12h4l2-5 4 10 2-5h6"/>',
    box: '<path d="M3 7l9-4 9 4-9 4-9-4z"/><path d="M3 7v10l9 4 9-4V7"/><path d="M12 11v10"/>',
    compass: '<circle cx="12" cy="12" r="9"/><path d="M15.5 8.5l-2 5-5 2 2-5z"/>',
    grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
    spark: '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/>',
    cart: '<path d="M3 4h2l2.4 11h10.2L20 8H7"/><circle cx="9" cy="19" r="1.2"/><circle cx="17" cy="19" r="1.2"/>',
    alert: '<path d="M12 3l10 18H2z"/><path d="M12 10v5"/><circle cx="12" cy="18" r=".6"/>',
    truck: '<path d="M2 6h12v10H2z"/><path d="M14 10h4l3 3v3h-7"/><circle cx="6" cy="18" r="2"/><circle cx="17" cy="18" r="2"/>',
    car: '<path d="M5 15l1.5-5h11L19 15v3H5z"/><circle cx="7.5" cy="18" r="1.5"/><circle cx="16.5" cy="18" r="1.5"/>',
    calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18"/><path d="M8 3v4"/><path d="M16 3v4"/>',
    link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
    phone: '<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2"/>',
    mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/>',
    send: '<path d="M22 2L11 13"/><path d="M22 2l-7 20-4-9-9-4z"/>',
    inbox: '<path d="M3 13l3-8h12l3 8v6H3z"/><path d="M3 13h5l1 2h6l1-2h5"/>',
    megaphone: '<path d="M3 11v3h4l9 5V6L7 11z"/><path d="M18 9a4 4 0 0 1 0 6"/>',
    trend: '<path d="M3 17l6-6 4 4 8-8"/><path d="M14 7h7v7"/>',
    coin: '<circle cx="12" cy="12" r="9"/><path d="M14.5 9.5a2.5 2.5 0 0 0-2.5-1h-1a2.5 2.5 0 0 0 0 5h2a2.5 2.5 0 0 1 0 5h-1a2.5 2.5 0 0 1-2.5-1"/><path d="M12 6v2"/><path d="M12 16v2"/>',
    tag: '<path d="M3 12V4h8l10 10-8 8z"/><circle cx="7.5" cy="8.5" r="1"/>',
    globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18"/><path d="M12 3c3 3.5 3 14.5 0 18"/><path d="M12 3c-3 3.5-3 14.5 0 18"/>',
    layers: '<path d="M12 3l9 5-9 5-9-5z"/><path d="M3 13l9 5 9-5"/><path d="M3 17l9 5 9-5"/>',
    scale: '<path d="M12 3v18"/><path d="M6 21h12"/><path d="M5 7h14"/><path d="M5 7l-3 6a3 3 0 0 0 6 0z"/><path d="M19 7l-3 6a3 3 0 0 0 6 0z"/>',
    timer: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2 2"/><path d="M10 2h4"/>',
    book: '<path d="M4 4h6a2 2 0 0 1 2 2v14a2 2 0 0 0-2-2H4z"/><path d="M20 4h-6a2 2 0 0 0-2 2v14a2 2 0 0 1 2-2h6z"/>',
    calc: '<rect x="5" y="3" width="14" height="18" rx="2"/><rect x="8" y="6" width="8" height="3"/><path d="M9 13h.01M12 13h.01M15 13h.01M9 17h.01M12 17h.01M15 17h.01"/>',
    receipt: '<path d="M6 3h12v18l-2-1.5L14 21l-2-1.5L10 21l-2-1.5L6 21z"/><path d="M9 8h6"/><path d="M9 12h6"/>',
    print: '<path d="M6 9V3h12v6"/><rect x="3" y="9" width="18" height="8" rx="2"/><path d="M6 14h12v7H6z"/>',
    check: '<path d="M4 12.5l5 5L20 6.5"/>',
    x: '<path d="M6 6l12 12M18 6L6 18"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>',
    factory: '<path d="M3 21V10l5 3V10l5 3V7h8v14z"/><path d="M3 21h18"/>',
    road: '<path d="M8 3L4 21"/><path d="M16 3l4 18"/><path d="M12 5v2M12 11v2M12 17v2"/>',
    signal: '<circle cx="12" cy="12" r="2"/><path d="M8.5 8.5a5 5 0 0 0 0 7M15.5 8.5a5 5 0 0 1 0 7M5.5 5.5a9 9 0 0 0 0 13M18.5 5.5a9 9 0 0 1 0 13"/>',
    ticket: '<path d="M3 8a2 2 0 0 0 0 4v4h18v-4a2 2 0 0 1 0-4V4H3z"/><path d="M14 4v16" stroke-dasharray="2 2"/>',
    lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
    download: '<path d="M12 3v12"/><path d="M7 10l5 5 5-5"/><path d="M4 20h16"/>',
    refresh: '<path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4v7h-7"/>',
    bolt: '<path d="M13 2L4 14h7l-1 8 9-12h-7z"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    alarm: '<circle cx="12" cy="13" r="7"/><path d="M12 10v3l2 2"/><path d="M5 4L2 7M19 4l3 3"/>',
    thumb: '<path d="M7 11v9H4v-9z"/><path d="M7 11l4-7a2 2 0 0 1 2 2v4h6a2 2 0 0 1 2 2l-1 6a2 2 0 0 1-2 2H7"/>',
    nope: '<circle cx="12" cy="12" r="9"/><path d="M5.5 5.5l13 13"/>',
    help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6V14"/><circle cx="12" cy="17.5" r=".6"/>',
    upload: '<path d="M12 15V3"/><path d="M7 8l5-5 5 5"/><path d="M4 20h16"/>',
    bulb: '<path d="M9 18h6M10 21h4"/><path d="M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3z"/>',
    image: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="M21 16l-5-5-8 8"/>',
    menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
    moon: '<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/>',
    gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2 12h3M19 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1"/>',
    camera: '<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>',
    mobile: '<rect x="7" y="2" width="10" height="20" rx="2"/><path d="M11 18h2"/>',
    plug: '<path d="M9 2v5M15 2v5"/><path d="M6 7h12v4a6 6 0 0 1-12 0z"/><path d="M12 17v5"/>',
    dot: '<circle cx="12" cy="12" r="3" fill="currentColor" stroke="none"/>'
  };

  // Emoji (without variation selectors) -> icon name.
  var MAP = {
    '🏠': 'house', '🗺': 'map', '🔧': 'wrench', '🛠': 'wrench', '📝': 'pen', '📑': 'files', '📍': 'pin', '📋': 'clipboard',
    '📊': 'chart', '👷': 'user', '🩺': 'pulse', '🧰': 'box', '🧭': 'compass', '🧩': 'grid', '🧠': 'spark', '🛒': 'cart',
    '🚨': 'alert', '🚚': 'truck', '🚗': 'car', '🚐': 'truck', '🗓': 'calendar', '🔗': 'link', '📲': 'phone', '📬': 'mail',
    '📨': 'send', '📦': 'box', '📥': 'inbox', '📣': 'megaphone', '📜': 'files', '📖': 'book', '📈': 'trend', '📅': 'calendar',
    '💹': 'trend', '💰': 'coin', '🏷': 'tag', '🌐': 'globe', '🃏': 'layers', '⚖': 'scale', '⏱': 'timer', '🧾': 'receipt',
    '🧮': 'calc', '📄': 'files', '🔍': 'search',
    '🖨': 'print', '✓': 'check', '✔': 'check', '✕': 'x', '✗': 'x', '⚠': 'alert', '📞': 'phone', '☎': 'phone',
    '📱': 'mobile', '📷': 'camera', '🔎': 'search', '🏭': 'factory', '🛣': 'road', '🛰': 'signal', '🎫': 'ticket',
    '🔒': 'lock', '⬇': 'download', '🔄': 'refresh', '⚡': 'bolt', '➕': 'plus', '⏰': 'alarm', '👍': 'thumb',
    '⛔': 'nope', '❓': 'help', '📤': 'upload', '💡': 'bulb', '🖼': 'image', '👤': 'user', '☰': 'menu',
    '🌙': 'moon', '⚙': 'gear', '⊞': 'grid', '🔌': 'plug', '✅': 'check', '🔁': 'refresh'
  };

  function clean(s) { return String(s || '').replace(/\uFE0F/g, '').trim(); }

  function style() {
    if (document.getElementById('dx-icons-css')) return;
    var st = document.createElement('style'); st.id = 'dx-icons-css';
    st.textContent = '.chip svg,.t-ico svg,.ti svg,.t-ic svg,.dash-ic svg{display:block;margin:auto;width:22px;height:22px;flex:0 0 auto;}'
      + '.t-ico svg,.ti svg{width:22px;height:22px;}' + '.t-ic svg,.dash-ic svg{width:19px;height:19px;}';
    (document.head || document.documentElement).appendChild(st);
  }

  function swap(el) {
    if (el.getAttribute('data-ico') === '1') return;
    var key = MAP[clean(el.textContent)] || 'dot';
    el.innerHTML = OPEN + ICONS[key] + '</svg>';
    el.setAttribute('data-ico', '1');
    el.setAttribute('aria-hidden', 'true');
  }

  // Buttons: replace a leading emoji with the line icon, keep the label text.
  var BTN = '.btn, .mini, .mapcat, .mapshow, nav a, .side a, .links a, .qa a';
  function leading(el) {
    if (el.querySelector(':scope > .dx-bi')) return;
    var node = null;
    for (var i = 0; i < el.childNodes.length; i += 1) {
      var n = el.childNodes[i];
      if (n.nodeType === 3 && n.nodeValue.trim()) { node = n; break; }
      if (n.nodeType === 1) break;
    }
    if (!node) return;
    var t = node.nodeValue.replace(/^\s+/, '');
    var cp = Array.from(t)[0];
    var key = cp && MAP[clean(cp)];
    if (!key) return;
    var span = document.createElement('span');
    span.className = 'dx-bi';
    span.setAttribute('aria-hidden', 'true');
    span.innerHTML = OPEN + ICONS[key] + '</svg>';
    el.insertBefore(span, node);
    node.nodeValue = t.slice(cp.length).replace(/^\uFE0F?\s*/, '');
  }
  function styleBtn() {
    if (document.getElementById('dx-icons-btn-css')) return;
    var st = document.createElement('style'); st.id = 'dx-icons-btn-css';
    st.textContent = '.dx-bi{display:inline-flex;width:1.15em;height:1.15em;vertical-align:-0.22em;margin-right:.4em;}'
      + '.dx-bi svg{width:100%;height:100%;}';
    (document.head || document.documentElement).appendChild(st);
  }

  function run() {
    style();
    styleBtn();
    document.querySelectorAll('.chip, .t-ico, .ti, .t-ic, .dash-ic').forEach(swap);
    document.querySelectorAll(BTN).forEach(leading);
  }

  var queued = false;
  function schedule() {
    if (queued) return;
    queued = true;
    var later = function () { queued = false; run(); };
    if (window.requestAnimationFrame) window.requestAnimationFrame(later); else setTimeout(later, 16);
  }

  run();
  document.addEventListener('DOMContentLoaded', function () {
    run();
    if (window.MutationObserver) new MutationObserver(schedule).observe(document.body, { childList: true, subtree: true });
  });
})();
