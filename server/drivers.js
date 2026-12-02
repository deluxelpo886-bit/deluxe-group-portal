/* Deluxe Fleet & Operations Portal — © 2026 Deluxe Heavy Equipment Rental L.L.C & Deluxe Energy Solutions L.L.C. All rights reserved. Proprietary & confidential. */
'use strict';
/*
 * Recovery / transport drivers directory.
 *
 * The recovery team signs in to the installed Recovery app with their name + a
 * 4-digit PIN (no admin password needed). Mirrors storekeepers.js / technicians.js.
 * Tokens and PINs are overridable via RECOVERY_TOKENS / RECOVERY_PINS env vars
 * (comma-separated "id:value" pairs) so they can be changed without a code edit.
 *
 * An "office" entry is included so the office/admin can sign in with a PIN to
 * view all stored handovers.
 */

const DEFAULT_TOKENS = {
  office:    'rcv-off-7Qm2xA9',
  adeel:     'rcv-ade-4Kp8wZ1',
  bakhtamal: 'rcv-bak-9Lr3tV6',
  roland:    'rcv-rol-2Nx7yB4',
  imran:     'rcv-imr-6Ts1qD8',
  sonu:      'rcv-son-3Wd5kH2',
  hussain:   'rcv-hus-8Gf4mJ7',
};
const DEFAULT_PINS = {
  office: '4000', adeel: '4001', bakhtamal: '4002', roland: '4003',
  imran: '4004', sonu: '4005', hussain: '4006',
};

function fromEnv(envName, defaults) {
  const out = Object.assign({}, defaults);
  const raw = String(process.env[envName] || '').trim();
  if (raw) raw.split(',').forEach((pair) => {
    const [id, v] = pair.split(':').map((s) => String(s || '').trim());
    if (id && v) out[id.toLowerCase()] = v;
  });
  return out;
}
const TOKENS = fromEnv('RECOVERY_TOKENS', DEFAULT_TOKENS);
const PINS = fromEnv('RECOVERY_PINS', DEFAULT_PINS);

const DRIVERS = [
  { id: 'office',    name: 'Office / Admin' },
  { id: 'adeel',     name: 'Adeel' },
  { id: 'bakhtamal', name: 'Bakhtamal' },
  { id: 'roland',    name: 'Roland' },
  { id: 'imran',     name: 'Imran' },
  { id: 'sonu',      name: 'Sonu' },
  { id: 'hussain',   name: 'Hussain' },
].map((d) => Object.assign(d, { token: TOKENS[d.id] || '', pin: PINS[d.id] || '' }));

function names() { return DRIVERS.map((d) => ({ id: d.id, name: d.name })); }
function byId(id) { return DRIVERS.find((d) => d.id === String(id || '').toLowerCase()) || null; }
function byToken(token) {
  const t = String(token || '').trim();
  if (!t) return null;
  return DRIVERS.find((d) => d.token && d.token === t) || null;
}
function login(id, pin) {
  const d = byId(id);
  if (!d || !d.pin) return null;
  return (String(pin || '').trim() === String(d.pin)) ? d : null;
}

module.exports = { names, byId, byToken, login };
