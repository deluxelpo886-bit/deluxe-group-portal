/* Deluxe Fleet & Operations Portal — © 2026 Deluxe Heavy Equipment Rental L.L.C & Deluxe Energy Solutions L.L.C. All rights reserved. Proprietary & confidential. */
/* Offline outbox: entries made with no signal are kept on the phone and sent
   when the connection comes back. Server refusals (4xx) are not kept, because
   retrying them cannot succeed; the page gets the refusal to show. */
(function () {
  var KEY = 'deluxe.outbox.v1';
  function load() { try { return JSON.parse(localStorage.getItem(KEY) || '[]') || []; } catch (e) { return []; } }
  function save(q) { try { localStorage.setItem(KEY, JSON.stringify(q)); } catch (e) { /* storage full or blocked */ } }
  function headers() {
    var h = { 'Content-Type': 'application/json' };
    try { var t = localStorage.getItem('deluxeFleetToken') || ''; if (t) h.Authorization = 'Bearer ' + t; } catch (e) { /* none */ }
    return h;
  }
  function post(url, body) {
    return fetch(url, { method: 'POST', headers: headers(), credentials: 'same-origin', cache: 'no-store', body: JSON.stringify(body) });
  }
  function notify() {
    var n = load().length;
    var bar = document.getElementById('outboxBar');
    if (!n) { if (bar) bar.remove(); return; }
    if (!bar) {
      bar = document.createElement('div');
      bar.id = 'outboxBar';
      bar.style.cssText = 'position:fixed;left:12px;bottom:12px;z-index:99998;background:#7a4b00;color:#fff;font:600 12px/1.3 system-ui,sans-serif;padding:8px 12px;border-radius:10px;box-shadow:0 4px 14px rgba(0,0,0,.3);';
      document.body.appendChild(bar);
    }
    bar.textContent = n + ' saved on this phone, will send when online';
  }
  // Send now. A network failure (or a 5xx) keeps the entry for later.
  // Resolves { ok, queued, status, data }.
  function send(url, body) {
    return post(url, body).then(function (r) {
      if (r.status >= 500) throw new Error('server ' + r.status);
      return r.json().catch(function () { return {}; }).then(function (d) {
        return { ok: r.ok, queued: false, status: r.status, data: d };
      });
    }).catch(function () {
      var q = load();
      q.push({ url: url, body: body, at: Date.now() });
      save(q);
      notify();
      return { ok: true, queued: true, status: 0, data: {} };
    });
  }
  var flushing = false;
  function flush() {
    if (flushing) return Promise.resolve(0);
    var q = load();
    if (!q.length) { notify(); return Promise.resolve(0); }
    flushing = true;
    var done = {}; var sent = 0;
    return q.reduce(function (p, item) {
      return p.then(function () {
        return post(item.url, item.body).then(function (r) {
          if (r.status >= 500) return;               // keep for the next try
          done[item.at + '|' + item.url] = true;      // sent, or refused for good
          if (r.ok) sent += 1;
        }).catch(function () { /* still offline: keep */ });
      });
    }, Promise.resolve()).then(function () {
      save(load().filter(function (x) { return !done[x.at + '|' + x.url]; }));
      flushing = false;
      notify();
      if (sent) window.dispatchEvent(new CustomEvent('outbox:sent', { detail: { sent: sent } }));
      return sent;
    });
  }
  window.addEventListener('online', flush);
  window.addEventListener('load', function () { notify(); flush(); });
  setInterval(flush, 30000);
  window.Outbox = { send: send, flush: flush, pending: function () { return load().length; } };
})();
