/* Deluxe Fleet & Operations Portal — © 2026 Deluxe Heavy Equipment Rental L.L.C & Deluxe Energy Solutions L.L.C. All rights reserved. Proprietary & confidential. */
'use strict';
/*
 * Shift location (foreground only).
 *
 * A driver starts a shift in the Recovery app after accepting the location
 * notice. While the app screen is open and the phone is on, it sends its
 * position about once a minute. Ending the shift, or closing the app, stops it.
 * Nothing is recorded outside an active shift.
 *
 * Positions and shifts older than RETAIN_DAYS (default 30) are deleted on every
 * write. Stored on the persistent disk next to the database.
 */
const fs = require('fs');
const path = require('path');

const DIR = path.dirname(process.env.DB_PATH || path.join(__dirname, '..', 'data', 'deluxe.db'));
const FILE = path.join(DIR, 'shifts.json');
const RETAIN_DAYS = Number(process.env.SHIFT_RETENTION_DAYS) > 0 ? Number(process.env.SHIFT_RETENTION_DAYS) : 30;
const MIN_PING_MS = 30 * 1000;        // never store more than one ping per 30 s per driver
const CONSENT_VERSION = '1';

let data = { shifts: [], pings: [] };
try {
  if (fs.existsSync(FILE)) {
    const raw = JSON.parse(fs.readFileSync(FILE, 'utf8')) || {};
    data = { shifts: Array.isArray(raw.shifts) ? raw.shifts : [], pings: Array.isArray(raw.pings) ? raw.pings : [] };
  }
} catch (_) { data = { shifts: [], pings: [] }; }

function persist() {
  try {
    if (!fs.existsSync(DIR)) fs.mkdirSync(DIR, { recursive: true });
    fs.writeFileSync(FILE, JSON.stringify(data));
  } catch (e) { console.warn('[shifts] persist failed:', e && e.message); }
}

function purge(now) {
  const cutoff = now - RETAIN_DAYS * 86400000;
  const before = data.shifts.length + data.pings.length;
  data.shifts = data.shifts.filter((s) => Date.parse(s.startedAt) >= cutoff);
  data.pings = data.pings.filter((p) => Date.parse(p.at) >= cutoff);
  return data.shifts.length + data.pings.length !== before;
}

function activeShift(driverId) {
  return data.shifts.find((s) => s.driverId === driverId && !s.endedAt) || null;
}

function start(driver, consent) {
  if (consent !== true) throw new Error('You must accept the location notice to start a shift');
  const now = Date.now();
  let s = activeShift(driver.id);
  if (!s) {
    s = {
      id: 'SH' + now.toString(36) + Math.floor(Math.random() * 1000),
      driverId: driver.id,
      name: driver.name,
      startedAt: new Date(now).toISOString(),
      consentAt: new Date(now).toISOString(),
      consentVersion: CONSENT_VERSION,
      endedAt: null,
    };
    data.shifts.push(s);
  }
  purge(now);
  persist();
  return s;
}

function ping(driver, body) {
  const s = activeShift(driver.id);
  if (!s) throw new Error('No active shift');
  const lat = Number(body && body.lat);
  const lon = Number(body && body.lon);
  if (!isFinite(lat) || !isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) throw new Error('Invalid position');
  const now = Date.now();
  const last = [...data.pings].reverse().find((p) => p.shiftId === s.id);
  if (last && now - Date.parse(last.at) < MIN_PING_MS) return { ok: true, skipped: true };
  const acc = Number(body && body.accuracy);
  data.pings.push({
    shiftId: s.id, driverId: driver.id, name: driver.name,
    lat: Math.round(lat * 1e6) / 1e6, lon: Math.round(lon * 1e6) / 1e6,
    accuracy: isFinite(acc) ? Math.round(acc) : null,
    at: new Date(now).toISOString(),
  });
  purge(now);
  persist();
  return { ok: true };
}

function end(driver) {
  const s = activeShift(driver.id);
  if (!s) return null;
  s.endedAt = new Date().toISOString();
  persist();
  return s;
}

function status(driver) {
  const s = activeShift(driver.id);
  return { active: !!s, shift: s || null };
}

// Office view: every active shift with its most recent position.
function live() {
  return data.shifts.filter((s) => !s.endedAt).map((s) => {
    const last = [...data.pings].reverse().find((p) => p.shiftId === s.id) || null;
    return {
      shiftId: s.id, driverId: s.driverId, name: s.name, startedAt: s.startedAt,
      last: last ? { lat: last.lat, lon: last.lon, accuracy: last.accuracy, at: last.at } : null,
      pingCount: data.pings.filter((p) => p.shiftId === s.id).length,
    };
  });
}

module.exports = { start, ping, end, status, live, CONSENT_VERSION, RETAIN_DAYS };
