/* Deluxe Fleet & Operations Portal — © 2026 Deluxe Heavy Equipment Rental L.L.C & Deluxe Energy Solutions L.L.C. All rights reserved. Proprietary & confidential. */
'use strict';
/*
 * Recovery / Transport handover log.
 *
 * Every time the recovery (transport) team delivers a generator to a customer -
 * or picks one back up - they record proof of the handover from their phone:
 *   - a photo of the generator on site (delivery condition),
 *   - the exact GPS location it was dropped (so the map pin is the REAL spot),
 *   - for a delivery, a photo of the customer's Emirates ID + its number,
 *   - driver, date, meter reading and notes.
 *
 * On a delivery the captured GPS is pushed to the fleet override so the genset's
 * map location always reflects where the recovery team actually left it. That is
 * the whole point of "always check the location": the office never has to guess.
 *
 * Stored as JSON next to the database (persistent disk, survives restarts).
 * Photos are base64 data URIs kept in the record and stripped from list views.
 *
 * PRIVACY: Emirates ID is personal data. Everything here is served only behind
 * the fleet login; the list view masks the ID number (full value and the ID
 * photo are returned only on an explicit, authenticated detail/photo fetch).
 */

const fs = require('fs');
const path = require('path');

const DIR = path.dirname(process.env.DB_PATH || path.join(__dirname, '..', 'data', 'deluxe.db'));
const FILE = path.join(DIR, 'recovery.json');

const TYPES = ['delivery', 'pickup'];

let items = [];
try {
  if (fs.existsSync(FILE)) {
    const raw = JSON.parse(fs.readFileSync(FILE, 'utf8'));
    items = Array.isArray(raw) ? raw : (raw && raw.items) || [];
  }
} catch (_) { items = []; }

function persist() {
  try {
    if (!fs.existsSync(DIR)) fs.mkdirSync(DIR, { recursive: true });
    fs.writeFileSync(FILE, JSON.stringify(items, null, 2));
  } catch (_) { /* best-effort */ }
}

function num(v) { const n = Number(v); return isFinite(n) ? n : null; }
function img(v, existing) {
  return (typeof v === 'string' && v.slice(0, 11) === 'data:image/' && v.length < 4000000)
    ? v : (existing || null);
}
// Mask an Emirates ID like 784-1990-1234567-1 -> 784-••••-•••••••-1
function maskEid(s) {
  const d = String(s || '').replace(/\D/g, '');
  if (d.length < 4) return '';
  return '784-••••-•••••••-' + d.slice(-1);
}

function clean(rec, existing) {
  const dg = String((rec && rec.dg) || '').trim().toUpperCase();
  if (!dg) throw new Error('Generator (DG) is required');
  const type = TYPES.indexOf(rec.type) >= 0 ? rec.type : 'delivery';
  const lat = num(rec.lat);
  const lng = num(rec.lng);
  const hasGps = lat != null && lng != null;
  return {
    id: (existing && existing.id) || ('RCV' + Date.now().toString(36) + Math.floor(Math.random() * 1000)),
    dg,
    type,
    customer: String(rec.customer || '').trim(),
    driver: String(rec.driver || '').trim(),
    company: String(rec.company || '').trim(),             // Heavy / Energy
    meterHours: num(rec.meterHours),
    lat: hasGps ? lat : (existing ? existing.lat : null),
    lng: hasGps ? lng : (existing ? existing.lng : null),
    accuracy: num(rec.accuracy),
    locationName: String(rec.locationName || '').trim(),
    eidNumber: String(rec.eidNumber || '').replace(/[^0-9]/g, '').slice(0, 15),
    eidName: String(rec.eidName || '').trim(),
    eidExpiry: String(rec.eidExpiry || '').trim(),
    gensetPhoto: img(rec.gensetPhoto, existing && existing.gensetPhoto),
    gensetPhoto2: img(rec.gensetPhoto2, existing && existing.gensetPhoto2),
    eidPhoto: img(rec.eidPhoto, existing && existing.eidPhoto),
    eidPhotoBack: img(rec.eidPhotoBack, existing && existing.eidPhotoBack),
    notes: String(rec.notes || '').trim(),
    at: String(rec.at || '').trim() || new Date().toISOString(),
    createdAt: (existing && existing.createdAt) || new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
}

function save(rec) {
  const id = rec && rec.id ? String(rec.id) : '';
  const idx = id ? items.findIndex((x) => x.id === id) : -1;
  const entry = clean(rec, idx >= 0 ? items[idx] : null);
  if (idx >= 0) items[idx] = entry; else items.unshift(entry);
  persist();
  return entry;
}

function remove(id) {
  items = items.filter((x) => x.id !== String(id));
  persist();
}

// List view: photos stripped (flags instead), Emirates ID masked. Light + safe.
function getAll(opts) {
  const dgFilter = opts && opts.dg ? String(opts.dg).toUpperCase() : '';
  return items
    .filter((it) => (dgFilter ? it.dg === dgFilter : true))
    .map((it) => {
      const c = Object.assign({}, it);
      c.hasGensetPhoto = !!c.gensetPhoto;
      c.hasGensetPhoto2 = !!c.gensetPhoto2;
      c.hasEidPhoto = !!c.eidPhoto;
      c.hasEidPhotoBack = !!c.eidPhotoBack;
      c.eidMasked = maskEid(c.eidNumber);
      delete c.gensetPhoto; delete c.gensetPhoto2; delete c.eidPhoto; delete c.eidPhotoBack; delete c.eidNumber;
      return c;
    })
    .sort((a, b) => String(b.at || b.createdAt || '').localeCompare(String(a.at || a.createdAt || '')));
}

// Latest handover record for one genset (used to show "last known location").
function latestFor(dg) {
  const d = String(dg || '').toUpperCase();
  return getAll({ dg: d })[0] || null;
}

function getPhoto(id, which) {
  const it = items.find((x) => x.id === String(id));
  if (!it) return null;
  if (which === 'eid') return it.eidPhoto || null;
  if (which === 'eidback') return it.eidPhotoBack || null;
  if (which === 'genset2') return it.gensetPhoto2 || null;
  return it.gensetPhoto || null;
}

// Full detail incl. unmasked Emirates ID number (authenticated office use only).
function getDetail(id) {
  const it = items.find((x) => x.id === String(id));
  if (!it) return null;
  const c = Object.assign({}, it);
  c.hasGensetPhoto = !!c.gensetPhoto;
  c.hasGensetPhoto2 = !!c.gensetPhoto2;
  c.hasEidPhoto = !!c.eidPhoto;
  c.hasEidPhotoBack = !!c.eidPhotoBack;
  delete c.gensetPhoto; delete c.gensetPhoto2; delete c.eidPhoto; delete c.eidPhotoBack;
  return c;
}

// Full export (photos + unmasked Emirates ID) for the office data backup only.
function dump() { return items.slice(); }

module.exports = { save, remove, getAll, getPhoto, getDetail, latestFor, dump, TYPES };
