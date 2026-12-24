/* Deluxe Fleet & Operations Portal — © 2026 Deluxe Heavy Equipment Rental L.L.C & Deluxe Energy Solutions L.L.C.
 * Inactivity sign-out (staff portal only; field apps are not affected). The limit is 30 days
 * by default and can be set to 12 hours or 24 hours on the menu.
 *
 * Matches the server's 30-day fleet session, so staff sign in once per device and
 * stay signed in. After 30 days with no activity — whether the app was left open
 * OR closed and reopened — the saved login is cleared, the server session cookie is
 * dropped, and the page returns to the sign-in screen. Any activity resets the timer.
 */
(function () {
  'use strict';
  var TKEY = 'deluxeFleetToken';      // the saved login token
  var AKEY = 'deluxeLastActivity';    // timestamp of last activity
  // Idle limit chosen on the menu (per device): 12 hours, 24 hours or 30 days.
  // Default 30 days, the same as the server session.
  function limit() {
    var h = parseInt(get('dxIdleHours') || '720', 10);
    if ([12, 24, 720].indexOf(h) < 0) h = 720;
    return h * 60 * 60 * 1000;
  }
  var WRITE_EVERY = 20 * 1000;        // only write the timestamp every 20s
  var CHECK_EVERY = 30 * 1000;        // re-check every 30s

  function get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  function del(k) { try { localStorage.removeItem(k); } catch (e) {} }

  // Not signed in → nothing to enforce.
  if (!get(TKEY)) return;

  var last = parseInt(get(AKEY) || '0', 10) || 0;
  // Already idle too long (e.g. the app was closed for a while) → sign out now.
  if (last && (Date.now() - last > limit())) { logout(); return; }

  var lastWrite = 0;
  function mark() { var n = Date.now(); set(AKEY, String(n)); lastWrite = n; }
  mark();

  function onActivity() {
    var n = Date.now();
    if (n - lastWrite > WRITE_EVERY) mark();
  }
  ['click', 'keydown', 'pointerdown', 'pointermove', 'touchstart', 'scroll', 'wheel']
    .forEach(function (ev) { window.addEventListener(ev, onActivity, { passive: true, capture: true }); });

  document.addEventListener('visibilitychange', function () { if (!document.hidden) check(); });
  window.addEventListener('focus', check);

  function check() {
    if (!get(TKEY)) return;                 // already signed out elsewhere
    var l = parseInt(get(AKEY) || '0', 10) || 0;
    if (l && (Date.now() - l > limit())) logout();
  }
  setInterval(check, CHECK_EVERY);

  var done = false;
  function logout() {
    if (done) return; done = true;
    del(TKEY); del(AKEY);
    try { sessionStorage.setItem('deluxeIdleSignedOut', '1'); } catch (e) {}
    var go = function () { try { location.reload(); } catch (e) { location.href = location.pathname; } };
    try {
      // Clear the httpOnly session cookie on the server, then return to sign-in.
      fetch('/api/fleet/logout', { method: 'POST', credentials: 'same-origin' }).then(go, go);
      setTimeout(go, 1500); // safety: never hang here
    } catch (e) { go(); }
  }
})();
