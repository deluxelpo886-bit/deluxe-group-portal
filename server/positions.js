/* Deluxe Fleet & Operations Portal — © 2026 Deluxe Heavy Equipment Rental L.L.C & Deluxe Energy Solutions L.L.C. All rights reserved. Proprietary & confidential. */
'use strict';
/*
 * Live vehicle positions from Total Secure (a Traccar GPS server).
 *
 * This module logs into the Traccar server using credentials kept ONLY in
 * environment variables (never in the repo or the browser), polls the fleet's
 * live positions on an interval, and keeps the latest snapshot in memory. The
 * snapshot is also mirrored to a small JSON file under data/ so that a restart
 * doesn't blank the map. The web server exposes the snapshot at /api/positions;
 * the /fleet page reads that. The Total Secure password never reaches the
 * browser, so the /fleet link is safe to share.
 *
 * Environment variables:
 *   TRACCAR_URL       e.g. https://tracking.totalsecureme.com   (required to enable)
 *   TRACCAR_USER      Total Secure / Traccar username (or email)
 *   TRACCAR_PASSWORD  Total Secure / Traccar password
 *   TRACCAR_POLL_MS   poll interval in ms (default 30000, minimum 10000)
 *
 * If TRACCAR_* are not set, live tracking is simply disabled (the rest of the
 * portal is unaffected and /api/positions reports "not configured").
 */

const fs = require('fs');
const path = require('path');

const URL_BASE = (process.env.TRACCAR_URL || '').replace(/\/+$/, '');
const USER = process.env.TRACCAR_USER || '';
const PASS = process.env.TRACCAR_PASSWORD || '';
const POLL_MS = Math.max(10000, parseInt(process.env.TRACCAR_POLL_MS || '30000', 10) || 30000);

const CACHE_DIR = path.join(__dirname, '..', 'data');
const CACHE_FILE = path.join(CACHE_DIR, 'positions.json');

let cookie = null;
let snapshot = { vehicles: [], updatedAt: null, source: 'totalsecure', error: null };

// Best-effort: load the last snapshot from disk on boot so the map isn't blank
// during the first poll (or if Total Secure is briefly unreachable at startup).
try {
  if (fs.existsSync(CACHE_FILE)) {
    const saved = JSON.parse(fs.readFileSync(CACHE_FILE, 'utf8'));
    if (saved && Array.isArray(saved.vehicles)) {
      snapshot = Object.assign(snapshot, saved, { error: null });
    }
  }
} catch (_) { /* ignore a corrupt/missing cache */ }

function isConfigured() {
  return !!(URL_BASE && USER && PASS);
}

// Last-known vehicle positions from the daily GPS trails (seed file). Used as a
// fallback so the map still shows where each team van last was when the live
// Total Secure feed isn't connected (or is briefly empty). Read fresh each call
// so an updated trail file is picked up without a restart.
const LASTKNOWN_FILE = path.join(__dirname, 'seed', 'fleet-vehicles.json');
function loadLastKnown() {
  try {
    const j = JSON.parse(fs.readFileSync(LASTKNOWN_FILE, 'utf8'));
    const vehicles = (j.vehicles || [])
      .filter((v) => typeof v.lat === 'number' && typeof v.lon === 'number')
      .map((v) => ({
        id: v.id, name: v.name, plate: v.plate, team: v.team, driver: v.driver,
        lat: v.lat, lon: v.lon, area: v.area || '',
        speed: 0, course: null, status: 'lastknown',
        lastUpdate: v.lastUpdate || j.updatedAt || null,
      }));
    return { vehicles, updatedAt: j.updatedAt || null, source: 'last-known-trail', note: j.note || '' };
  } catch (_) {
    return { vehicles: [], updatedAt: null, source: 'last-known-trail' };
  }
}

function persist() {
  try {
    if (!fs.existsSync(CACHE_DIR)) fs.mkdirSync(CACHE_DIR, { recursive: true });
    fs.writeFileSync(CACHE_FILE, JSON.stringify(snapshot));
  } catch (_) { /* cache is best-effort only */ }
}

// Log into Traccar and keep the session cookie. Traccar's login endpoint takes
// form-encoded email + password and returns a JSESSIONID cookie.
async function login() {
  const body = new URLSearchParams({ email: USER, password: PASS }).toString();
  const r = await fetch(URL_BASE + '/api/session', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
    body,
  });
  if (!r.ok) {
    throw new Error('login failed (HTTP ' + r.status + ') - check TRACCAR_USER/PASSWORD');
  }
  const setCookie = r.headers.get('set-cookie');
  if (setCookie) cookie = setCookie.split(';')[0]; // keep just "JSESSIONID=..."
  if (!cookie) throw new Error('login succeeded but no session cookie was returned');
  return cookie;
}

async function api(pathname) {
  const r = await fetch(URL_BASE + pathname, {
    headers: Object.assign({ Accept: 'application/json' }, cookie ? { Cookie: cookie } : {}),
  });
  if (r.status === 401 || r.status === 403) { cookie = null; throw new Error('unauthorized'); }
  if (!r.ok) throw new Error('HTTP ' + r.status + ' for ' + pathname);
  return r.json();
}

async function refresh() {
  if (!isConfigured()) {
    snapshot = {
      vehicles: [],
      updatedAt: null,
      source: 'totalsecure',
      error: 'not configured (set TRACCAR_URL, TRACCAR_USER, TRACCAR_PASSWORD)',
    };
    return;
  }
  try {
    if (!cookie) await login();

    let devices;
    let livePositions;
    try {
      [devices, livePositions] = await Promise.all([api('/api/devices'), api('/api/positions')]);
    } catch (e) {
      // Session likely expired - log in once more and retry.
      if (String(e.message).includes('unauthorized')) {
        await login();
        [devices, livePositions] = await Promise.all([api('/api/devices'), api('/api/positions')]);
      } else {
        throw e;
      }
    }

    const nameById = {};
    const statusById = {};
    (devices || []).forEach((d) => { nameById[d.id] = d.name; statusById[d.id] = d.status; });

    const vehicles = (livePositions || [])
      .map((p) => ({
        id: p.deviceId,
        name: nameById[p.deviceId] || ('Device ' + p.deviceId),
        lat: p.latitude,
        lon: p.longitude,
        speed: p.speed,           // knots (Traccar default) - the page converts to km/h
        course: p.course,         // heading in degrees
        lastUpdate: p.deviceTime || p.fixTime || p.serverTime || null,
        status: statusById[p.deviceId] || null,
      }))
      .filter((v) => typeof v.lat === 'number' && typeof v.lon === 'number');

    snapshot = { vehicles, updatedAt: new Date().toISOString(), source: 'totalsecure', error: null };
    persist();
  } catch (e) {
    // Keep the last good vehicles on screen; just surface the error for the badge.
    snapshot = Object.assign({}, snapshot, { error: (e && e.message) || 'fetch failed' });
    console.error('[positions] refresh failed:', snapshot.error);
  }
}

let timer = null;
function startPolling() {
  if (!isConfigured()) {
    console.log('[positions] Total Secure not configured - set TRACCAR_URL / TRACCAR_USER / '
      + 'TRACCAR_PASSWORD to enable live tracking. (The rest of the portal runs normally.)');
    snapshot.error = 'not configured';
    return;
  }
  console.log('[positions] Live tracking enabled -> ' + URL_BASE
    + ' (polling every ' + Math.round(POLL_MS / 1000) + 's)');
  refresh();
  timer = setInterval(refresh, POLL_MS);
  if (timer && timer.unref) timer.unref();
}

function getSnapshot() {
  // If the live feed has vehicles, use them. Otherwise fall back to the
  // last-known positions from the uploaded GPS trails so the map still shows
  // each team van (clearly flagged as "last known", not live).
  if (snapshot && Array.isArray(snapshot.vehicles) && snapshot.vehicles.length) {
    return snapshot;
  }
  const lk = loadLastKnown();
  if (lk.vehicles.length) {
    return {
      vehicles: lk.vehicles,
      updatedAt: lk.updatedAt,
      source: 'last-known-trail',
      live: false,
      note: lk.note || 'Last-known positions from the daily GPS trails (live feed not connected).',
      error: snapshot && snapshot.error ? snapshot.error : null,
    };
  }
  return snapshot;
}

// Traccar STOP report for all devices in a time window. A "stop" is a period
// the vehicle sat still - which is what tells the office where a van stopped
// and for how long (e.g. how long a genset service took). Returns
// [{deviceId, deviceName, startTime, endTime, durationMs, lat, lon, address}].
async function getStops(fromISO, toISO) {
  if (!isConfigured()) return { configured: false, stops: [] };
  try {
    if (!cookie) await login();
    let devices;
    try { devices = await api('/api/devices'); }
    catch (e) {
      if (String(e.message).includes('unauthorized')) { await login(); devices = await api('/api/devices'); }
      else throw e;
    }
    const ids = (devices || []).map((d) => d.id).filter((x) => x != null);
    if (!ids.length) return { configured: true, stops: [] };
    const q = ids.map((id) => 'deviceId=' + id).join('&')
      + '&from=' + encodeURIComponent(fromISO) + '&to=' + encodeURIComponent(toISO);
    let rows;
    try { rows = await api('/api/reports/stops?' + q); }
    catch (e) {
      if (String(e.message).includes('unauthorized')) { await login(); rows = await api('/api/reports/stops?' + q); }
      else throw e;
    }
    const nameById = {};
    (devices || []).forEach((d) => { nameById[d.id] = d.name; });
    const stops = (rows || []).map((s) => ({
      deviceId: s.deviceId,
      deviceName: s.deviceName || nameById[s.deviceId] || ('Device ' + s.deviceId),
      startTime: s.startTime,
      endTime: s.endTime,
      durationMs: s.duration,
      lat: s.latitude,
      lon: s.longitude,
      address: s.address || '',
    }));
    return { configured: true, stops };
  } catch (e) {
    return { configured: true, stops: [], error: (e && e.message) || 'stops fetch failed' };
  }
}

// Traccar TRIP report for all devices in a time window. A "trip" is a driving
// segment (engine on, vehicle moving between two stops) with its distance and
// duration - which is what tells the office how much time a van spent DRIVING
// vs sitting. Returns [{deviceId, deviceName, startTime, endTime, durationMs,
// distanceM, startAddress, endAddress, avgSpeed, maxSpeed}].
async function getTrips(fromISO, toISO) {
  if (!isConfigured()) return { configured: false, trips: [] };
  try {
    if (!cookie) await login();
    let devices;
    try { devices = await api('/api/devices'); }
    catch (e) {
      if (String(e.message).includes('unauthorized')) { await login(); devices = await api('/api/devices'); }
      else throw e;
    }
    const ids = (devices || []).map((d) => d.id).filter((x) => x != null);
    if (!ids.length) return { configured: true, trips: [] };
    const q = ids.map((id) => 'deviceId=' + id).join('&')
      + '&from=' + encodeURIComponent(fromISO) + '&to=' + encodeURIComponent(toISO);
    let rows;
    try { rows = await api('/api/reports/trips?' + q); }
    catch (e) {
      if (String(e.message).includes('unauthorized')) { await login(); rows = await api('/api/reports/trips?' + q); }
      else throw e;
    }
    const nameById = {};
    (devices || []).forEach((d) => { nameById[d.id] = d.name; });
    const trips = (rows || []).map((t) => ({
      deviceId: t.deviceId,
      deviceName: t.deviceName || nameById[t.deviceId] || ('Device ' + t.deviceId),
      startTime: t.startTime,
      endTime: t.endTime,
      durationMs: t.duration,
      distanceM: t.distance,
      startAddress: t.startAddress || '',
      endAddress: t.endAddress || '',
      avgSpeed: t.averageSpeed,
      maxSpeed: t.maxSpeed,
    }));
    return { configured: true, trips };
  } catch (e) {
    return { configured: true, trips: [], error: (e && e.message) || 'trips fetch failed' };
  }
}

// The list of tracked devices (vehicles), so a report can show every van even
// if it logged no trips/stops in the window. [{id, name, status}].
async function getDevices() {
  if (!isConfigured()) return { configured: false, devices: [] };
  try {
    if (!cookie) await login();
    let devices;
    try { devices = await api('/api/devices'); }
    catch (e) {
      if (String(e.message).includes('unauthorized')) { await login(); devices = await api('/api/devices'); }
      else throw e;
    }
    return { configured: true, devices: (devices || []).map((d) => ({ id: d.id, name: d.name, status: d.status })) };
  } catch (e) {
    return { configured: true, devices: [], error: (e && e.message) || 'devices fetch failed' };
  }
}

module.exports = { startPolling, getSnapshot, isConfigured, loadLastKnown, getStops, getTrips, getDevices };
