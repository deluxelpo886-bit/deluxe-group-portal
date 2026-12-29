/* Deluxe Fleet & Operations Portal — © 2026 Deluxe Heavy Equipment Rental L.L.C & Deluxe Energy Solutions L.L.C. All rights reserved. Proprietary & confidential. */
'use strict';
/*
 * Generator timesheet (monthly, per generator and PO).
 *
 * One sheet per generator per month: site, PO number, generator and kVA, a
 * daily P (present/running) or blank grid, and who prepared and approved it.
 * Stored as a small JSON file next to the database.
 */

const fs = require('fs');
const path = require('path');

const DIR = path.dirname(process.env.DB_PATH || path.join(__dirname, '..', 'data', 'deluxe.db'));
const FILE = path.join(DIR, 'gensheet.json');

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

const MONTH_RE = /^\d{4}-\d{2}$/;
function cleanMonth(v) { const s = String(v || '').trim(); return MONTH_RE.test(s) ? s : null; }
function cleanText(v, n) { return String(v == null ? '' : v).trim().slice(0, n || 120); }

// days: { '01': 'P' | '' ... } — only 'P' is stored; anything else is blank.
function cleanDays(v, month) {
  const out = {};
  const p = month.split('-');
  const last = new Date(Number(p[0]), Number(p[1]), 0).getDate();
  if (!v || typeof v !== 'object') return out;
  for (let d = 1; d <= last; d += 1) {
    const k = String(d).padStart(2, '0');
    if (String(v[k] || v[d] || '').toUpperCase() === 'P') out[k] = 'P';
  }
  return out;
}

function save(rec) {
  const month = cleanMonth(rec && rec.month);
  if (!month) throw new Error('Month must be YYYY-MM');
  const dg = cleanText(rec.dg, 30).toUpperCase();
  if (!dg) throw new Error('Generator (DG) number is required');
  const entry = {
    id: month + '|' + dg,
    month,
    dg,
    kva: cleanText(rec.kva, 20),
    site: cleanText(rec.site, 120),
    po: cleanText(rec.po, 60),
    client: cleanText(rec.client, 120),
    days: cleanDays(rec.days, month),
    prepBy: cleanText(rec.prepBy, 80),
    prepPh: cleanText(rec.prepPh, 30),
    apprBy: cleanText(rec.apprBy, 80),
    apprPh: cleanText(rec.apprPh, 30),
    updatedAt: new Date().toISOString(),
  };
  const i = items.findIndex((x) => x.id === entry.id);
  if (i === -1) items.push(entry); else items[i] = entry;
  persist();
  return entry;
}

function forMonth(month) {
  const m = cleanMonth(month);
  if (!m) throw new Error('Month must be YYYY-MM');
  return items.filter((x) => x.month === m).sort((a, b) => a.dg.localeCompare(b.dg, undefined, { numeric: true }));
}

function remove(id) {
  const before = items.length;
  items = items.filter((x) => x.id !== id);
  if (items.length !== before) persist();
  return items.length !== before;
}

module.exports = { save, forMonth, remove, cleanMonth };
