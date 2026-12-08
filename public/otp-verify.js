/* Deluxe Fleet & Operations Portal — © 2026 Deluxe Heavy Equipment Rental L.L.C & Deluxe Energy Solutions L.L.C. All rights reserved. Proprietary & confidential. */
/*
 * Shared, branded login-code (email OTP) verification modal.
 *
 *   window.deluxeOtpVerify(pendingId, sentTo) -> Promise<token|null>
 *
 * Shows an in-page styled card (no ugly browser prompt), verifies the
 * 6-digit code against /api/fleet/login/verify, lets the user retry on a
 * wrong code, and resolves with the session token — or null if cancelled.
 */
(function () {
  if (window.deluxeOtpVerify) return;
  window.deluxeOtpVerify = function (pendingId, sentTo) {
    return new Promise(function (resolve) {
      var wrap = document.createElement('div');
      wrap.setAttribute('role', 'dialog');
      wrap.setAttribute('aria-modal', 'true');
      wrap.style.cssText =
        'position:fixed;inset:0;z-index:100000;display:flex;align-items:center;justify-content:center;padding:20px;' +
        'background:rgba(6,9,13,.74);-webkit-backdrop-filter:blur(7px);backdrop-filter:blur(7px);' +
        'font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Arial,sans-serif;' +
        'animation:dxOtpFade .18s ease both;';
      wrap.innerHTML =
        '<style>@keyframes dxOtpFade{from{opacity:0}to{opacity:1}}@keyframes dxOtpRise{from{opacity:0;transform:translateY(12px)}to{opacity:1;transform:none}}</style>' +
        '<div style="width:368px;max-width:100%;background:linear-gradient(160deg,#1a222c,#131a23);border:1px solid rgba(255,255,255,.14);' +
        'border-radius:20px;padding:26px 24px;box-shadow:0 34px 80px -34px #000;text-align:center;color:#eef3f7;animation:dxOtpRise .28s cubic-bezier(.22,.61,.36,1) both;">' +
        '<div style="width:62px;height:62px;border-radius:50%;margin:0 auto 12px;display:flex;align-items:center;justify-content:center;' +
        'font-size:27px;background:rgba(244,168,58,.14);border:1px solid rgba(244,168,58,.4);">🔐</div>' +
        '<div style="font-family:ui-monospace,Menlo,Consolas,monospace;font-size:10.5px;letter-spacing:.16em;text-transform:uppercase;color:#f4a83a;font-weight:700;">Verify it’s you</div>' +
        '<h2 style="font-size:20px;margin:6px 0 7px;font-weight:800;">Enter your login code</h2>' +
        '<p style="font-size:13px;color:#93a1b0;margin:0 0 17px;line-height:1.55;">We emailed a 6-digit code to <b style="color:#eef3f7;">' +
        (sentTo || 'your email') + '</b>.<br>Enter it below to finish signing in.</p>' +
        '<input id="dxOtp" type="tel" inputmode="numeric" maxlength="6" autocomplete="one-time-code" placeholder="••••••" ' +
        'style="width:100%;text-align:center;letter-spacing:14px;font-size:30px;font-weight:800;background:#0c1118;border:1px solid rgba(255,255,255,.16);' +
        'color:#eef3f7;border-radius:13px;padding:13px 10px;outline:none;font-family:ui-monospace,Menlo,monospace;">' +
        '<div id="dxOtpErr" style="color:#f0655a;font-size:12.5px;min-height:18px;margin:9px 0 3px;font-weight:600;"></div>' +
        '<button id="dxOtpOk" style="width:100%;background:linear-gradient(180deg,#f4b14a,#e79a2a);color:#1a1300;border:none;padding:13px;' +
        'border-radius:12px;font-weight:800;font-size:15px;cursor:pointer;box-shadow:0 10px 24px -10px rgba(244,168,58,.6);">Verify &amp; sign in</button>' +
        '<button id="dxOtpCancel" style="width:100%;background:none;border:none;color:#93a1b0;padding:12px 0 2px;margin-top:4px;font-size:13px;cursor:pointer;font-weight:600;">Cancel</button>' +
        '</div>';
      document.body.appendChild(wrap);
      var inp = wrap.querySelector('#dxOtp'),
        err = wrap.querySelector('#dxOtpErr'),
        ok = wrap.querySelector('#dxOtpOk'),
        cancel = wrap.querySelector('#dxOtpCancel');
      function done(val) {
        if (wrap.parentNode) wrap.parentNode.removeChild(wrap);
        document.removeEventListener('keydown', onKey, true);
        resolve(val);
      }
      function onKey(e) { if (e.key === 'Escape') { e.preventDefault(); done(null); } }
      document.addEventListener('keydown', onKey, true);
      inp.addEventListener('input', function () { this.value = this.value.replace(/[^0-9]/g, ''); err.textContent = ''; });
      inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); submit(); } });
      cancel.addEventListener('click', function () { done(null); });
      ok.addEventListener('click', submit);
      function submit() {
        var code = inp.value.trim();
        if (code.length < 4) { err.textContent = 'Enter the 6-digit code from the email.'; inp.focus(); return; }
        ok.disabled = true; ok.textContent = 'Verifying…'; err.textContent = '';
        fetch('/api/fleet/login/verify', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pendingId: pendingId, code: code }) })
          .then(function (r) { return r.json().catch(function () { return {}; }); })
          .then(function (vd) {
            if (vd && vd.token) {
              // One login for everything: keep the office-portal token the
              // server issued alongside, so the main portal won't re-ask.
              try { if (vd.officeToken) localStorage.setItem('dlxgrp_token', vd.officeToken); } catch (e) {}
              done(vd.token); return;
            }
            err.textContent = (vd && vd.error) || 'Code not accepted — try again';
            ok.disabled = false; ok.textContent = 'Verify & sign in'; try { inp.select(); } catch (e) {}
          })
          .catch(function () { err.textContent = 'Network error — try again'; ok.disabled = false; ok.textContent = 'Verify & sign in'; });
      }
      setTimeout(function () { try { inp.focus(); } catch (e) {} }, 60);
    });
  };
})();
