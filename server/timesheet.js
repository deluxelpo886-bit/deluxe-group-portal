/* Deluxe Fleet & Operations Portal — © 2026 Deluxe Heavy Equipment Rental L.L.C & Deluxe Energy Solutions L.L.C. All rights reserved. Proprietary & confidential. */
'use strict';
/*
 * Technician timesheet.
 *
 * One record per technician per day: morning and afternoon attendance
 * ('P' present, 'A' absent, '' not recorded) and overtime hours. Technicians
 * fill it in from the technician app; the office can correct any day from the
 * portal. Stored as a small JSON file next to the database so it survives
 * deploys, like the breakdown log.
 */

const fs = require('fs');
const path = require('path');

const DIR = path.dirname(process.env.DB_PATH || path.join(__dirname, '..', 'data', 'deluxe.db'));
const FILE = path.join(DIR, 'timesheet.json');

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

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MONTH_RE = /^\d{4}-\d{2}$/;

function cleanDate(v) {
  const s = String(v || '').trim();
  if (!DATE_RE.test(s)) return null;
  const d = new Date(s + 'T00:00:00Z');
  return isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== s ? null : s;
}
function cleanMonth(v) {
  const s = String(v || '').trim();
  return MONTH_RE.test(s) ? s : null;
}
function cleanHalf(v) {
  const s = String(v || '').trim().toUpperCase();
  return s === 'P' || s === 'A' ? s : '';
}
function cleanOt(v) {
  const n = Number(v);
  if (!isFinite(n) || n < 0) return 0;
  return Math.min(24, Math.round(n * 2) / 2); // half-hour steps, max 24h a day
}

// Upsert one day for one technician. `by` records whether the technician or the
// office made the change, so corrections are visible.
function setDay(tech, rec, by) {
  const techId = String((tech && tech.id) || tech || '').trim().toLowerCase();
  if (!techId) throw new Error('Technician is required');
  const date = cleanDate(rec && rec.date);
  if (!date) throw new Error('Date must be YYYY-MM-DD');
  const entry = {
    tech: techId,
    date,
    am: cleanHalf(rec.am),
    pm: cleanHalf(rec.pm),
    ot: cleanOt(rec.ot),
    note: String(rec.note || '').trim().slice(0, 200),
    by: by === 'office' ? 'office' : 'technician',
    updatedAt: new Date().toISOString(),
  };
  const i = items.findIndex((x) => x.tech === techId && x.date === date);
  if (i === -1) items.push(entry); else items[i] = entry;
  persist();
  return entry;
}

function forMonth(month, techId) {
  const m = cleanMonth(month);
  if (!m) throw new Error('Month must be YYYY-MM');
  return items
    .filter((x) => x.date.slice(0, 7) === m && (!techId || x.tech === techId))
    .sort((a, b) => (a.tech === b.tech ? a.date.localeCompare(b.date) : a.tech.localeCompare(b.tech)));
}

// Per technician: days present (a full day = 1, a half = 0.5), absences (halves),
// and overtime hours for the month.
function summary(month, techIds) {
  const rows = forMonth(month);
  const out = {};
  (techIds || []).forEach((t) => { out[t] = { tech: t, present: 0, absentHalves: 0, overtime: 0, daysRecorded: 0 }; });
  rows.forEach((r) => {
    if (!out[r.tech]) out[r.tech] = { tech: r.tech, present: 0, absentHalves: 0, overtime: 0, daysRecorded: 0 };
    const s = out[r.tech];
    if (r.am || r.pm) s.daysRecorded += 1;
    if (r.am === 'P') s.present += 0.5;
    if (r.pm === 'P') s.present += 0.5;
    if (r.am === 'A') s.absentHalves += 1;
    if (r.pm === 'A') s.absentHalves += 1;
    s.overtime += r.ot || 0;
  });
  return Object.values(out).map((s) => ({ ...s, present: Math.round(s.present * 10) / 10, overtime: Math.round(s.overtime * 10) / 10 }));
}

module.exports = { setDay, forMonth, summary, cleanMonth, cleanDate };
