/* Deluxe Fleet & Operations Portal — © 2026 Deluxe Heavy Equipment Rental L.L.C & Deluxe Energy Solutions L.L.C. All rights reserved. Proprietary & confidential. */
'use strict';
/*
 * Daily log: spare-part issues and breakdowns, one row each, per day.
 *
 * Parts: what was issued, against which DG and job, the NetSonic issue number,
 * and whether it is already entered in NetSonic. Breakdowns: what failed, what
 * was done, and whether it is still open. Stored in a JSON file on the persistent
 * disk, so it is covered by the daily backup.
 */
const fs = require('fs');
const path = require('path');

const DIR = path.dirname(process.env.DB_PATH || path.join(__dirname, '..', 'data', 'deluxe.db'));
const FILE = path.join(DIR, 'dailylog.json');

let store = [];
try {
  if (fs.existsSync(FILE)) store = JSON.parse(fs.readFileSync(FILE, 'utf8')) || [];
  if (!Array.isArray(store)) store = [];
} catch (_) { store = []; }

function persist() {
  try {
    if (!fs.existsSync(DIR)) fs.mkdirSync(DIR, { recursive: true });
    fs.writeFileSync(FILE, JSON.stringify(store, null, 2));
  } catch (e) { console.warn('[dailylog] persist failed:', e && e.message); }
}

function str(v, n) { return String(v == null ? '' : v).trim().slice(0, n || 200); }
function isDate(s) { return /^\d{4}-\d{2}-\d{2}$/.test(String(s || '')); }
function isTime(s) { return /^\d{2}:\d{2}$/.test(String(s || '')); }

function add(rec) {
  const type = rec && rec.type === 'breakdown' ? 'breakdown' : (rec && rec.type === 'part' ? 'part' : null);
  if (!type) throw new Error('Choose Parts or Breakdown');
  const date = isDate(rec.date) ? rec.date : new Date().toISOString().slice(0, 10);
  const time = isTime(rec.time) ? rec.time : '';
  const dg = str(rec.dg, 20).toUpperCase();
  if (!dg) throw new Error('Generator (DG) number is required');
  const item = {
    id: 'DL' + Date.now().toString(36) + Math.floor(Math.random() * 1000),
    type, date, time, dg,
    job: str(rec.job, 40),
    notes: str(rec.notes, 300),
    createdAt: new Date().toISOString(),
  };
  if (type === 'part') {
    const qty = Number(rec.qty);
    if (!str(rec.part, 120)) throw new Error('Part name is required');
    if (!isFinite(qty) || qty <= 0) throw new Error('Quantity must be more than zero');
    Object.assign(item, {
      part: str(rec.part, 120),
      qty,
      issueNo: str(rec.issueNo, 40),
      issuedBy: str(rec.issuedBy, 60),
      inNetsonic: rec.inNetsonic === true || rec.inNetsonic === 'true',
    });
  } else {
    if (!str(rec.problem, 200)) throw new Error('Describe the breakdown');
    Object.assign(item, {
      problem: str(rec.problem, 200),
      action: str(rec.action, 200),
      partsUsed: str(rec.partsUsed, 200),
      reportedBy: str(rec.reportedBy, 60),
      open: rec.open !== false && rec.open !== 'false',
    });
  }
  store.push(item);
  persist();
  return item;
}

// Only these fields can be changed after an entry is saved.
function update(id, patch) {
  const it = store.find((x) => x.id === id);
  if (!it) throw new Error('Entry not found');
  if (it.type === 'part' && typeof patch.inNetsonic !== 'undefined') {
    it.inNetsonic = patch.inNetsonic === true || patch.inNetsonic === 'true';
    if (typeof patch.issueNo === 'string') it.issueNo = str(patch.issueNo, 40);
  }
  if (it.type === 'breakdown') {
    if (typeof patch.open !== 'undefined') it.open = patch.open === true || patch.open === 'true';
    if (typeof patch.action === 'string') it.action = str(patch.action, 200);
  }
  it.updatedAt = new Date().toISOString();
  persist();
  return it;
}

function remove(id) {
  const before = store.length;
  store = store.filter((x) => x.id !== id);
  if (store.length !== before) persist();
  return store.length !== before;
}

function forDate(date) {
  const d = isDate(date) ? date : new Date().toISOString().slice(0, 10);
  const items = store.filter((x) => x.date === d).sort((a, b) => String(b.time || '').localeCompare(String(a.time || '')) || String(b.createdAt).localeCompare(String(a.createdAt)));
  const parts = items.filter((x) => x.type === 'part');
  const breakdowns = items.filter((x) => x.type === 'breakdown');
  return {
    date: d,
    items,
    summary: {
      parts: parts.length,
      partsNotInNetsonic: parts.filter((x) => !x.inNetsonic).length,
      breakdowns: breakdowns.length,
      breakdownsOpen: breakdowns.filter((x) => x.open).length,
    },
  };
}

module.exports = { add, update, remove, forDate };
