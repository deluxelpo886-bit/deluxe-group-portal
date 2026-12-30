/* Deluxe Fleet & Operations Portal — © 2026 Deluxe Heavy Equipment Rental L.L.C & Deluxe Energy Solutions L.L.C. All rights reserved. Proprietary & confidential. */
'use strict';
/*
 * Cost ledger for the fleet P&L.
 *
 * The office records what each generator COSTS to keep running - service jobs,
 * breakdown repairs and purchased parts - as dated entries tagged to a DG. The
 * P&L dashboard sums these against rental income (monthly rate x time on hire)
 * to show per-unit and fleet profit/loss.
 *
 * Kept in a small JSON file on the same persistent disk as the other stores so
 * it survives deploys without touching the main DB schema.
 */
const fs = require('fs');
const path = require('path');

const DIR = path.dirname(process.env.DB_PATH || path.join(__dirname, '..', 'data', 'deluxe.db'));
const FILE = path.join(DIR, 'costs.json');

// Per-generator cost categories. 'fuel' (diesel/petrol) is a running cost; the
// rest are maintenance. 'rent','salary','transport' are overheads that may or
// may not be tied to a specific DG.
const TYPES = ['service', 'breakdown', 'parts', 'fuel', 'rent', 'salary', 'transport', 'other'];
const PAID_FROM = ['petty', 'bank', 'cash', 'loan', 'credit'];

let store = []; // array of { id, dg, type, amount, date, note, createdBy, createdAt }
try {
  if (fs.existsSync(FILE)) store = JSON.parse(fs.readFileSync(FILE, 'utf8')) || [];
  if (!Array.isArray(store)) store = [];
} catch (_) { store = []; }

function persist() {
  try {
    if (!fs.existsSync(DIR)) fs.mkdirSync(DIR, { recursive: true });
    fs.writeFileSync(FILE, JSON.stringify(store, null, 2));
  } catch (_) { /* best-effort */ }
}

function newId() {
  return 'C' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
}

function normType(v) {
  const t = String(v || '').trim().toLowerCase();
  return TYPES.indexOf(t) !== -1 ? t : 'other';
}

// Add a cost entry. Returns the stored entry.
// Has a cost with this external reference already been imported? (idempotent sync)
function existsRef(ref) {
  const r = String(ref || '').trim();
  return !!r && store.some((e) => e.ref === r);
}

function add(rec, noPersist) {
  rec = rec || {};
  const ref = String(rec.ref || '').trim().slice(0, 80);
  if (ref && existsRef(ref)) return store.find((e) => e.ref === ref);   // don't duplicate a synced bill
  const dg = String(rec.dg || '').trim().toUpperCase();   // optional: '' = general overhead
  const type = normType(rec.type);
  // Fuel can be entered as litres x rate; otherwise a straight amount.
  const litres = Number(rec.litres);
  const rate = Number(rec.rate);
  let amount = Number(rec.amount);
  if ((!isFinite(amount) || amount === 0) && isFinite(litres) && isFinite(rate)) amount = litres * rate;
  if (!isFinite(amount) || amount < 0) throw new Error('A valid amount (or litres x rate) is required');
  const entry = {
    id: newId(),
    dg,
    type,
    amount: Math.round(amount * 100) / 100,
    date: (rec.date && /^\d{4}-\d\d-\d\d/.test(String(rec.date))) ? String(rec.date).slice(0, 10) : new Date().toISOString().slice(0, 10),
    note: String((rec.note) || '').trim().slice(0, 300),
    vendor: String((rec.vendor) || '').trim().slice(0, 80),
    billNo: String((rec.billNo) || '').trim().slice(0, 50),
    paidFrom: PAID_FROM.indexOf(String(rec.paidFrom || '').toLowerCase()) !== -1 ? String(rec.paidFrom).toLowerCase() : '',
    ref: ref || undefined,
    source: String(rec.source || '').trim().slice(0, 30) || undefined,
    company: /energy/i.test(String(rec.company || '')) ? 'energy' : (/heavy/i.test(String(rec.company || '')) ? 'heavy' : ''),
    createdBy: String((rec.createdBy) || '').trim().slice(0, 60),
    createdAt: new Date().toISOString(),
  };
  if (type === 'fuel') {
    entry.fuelType = /petrol/i.test(String(rec.fuelType || '')) ? 'petrol' : 'diesel';
    if (isFinite(litres) && litres > 0) entry.litres = Math.round(litres * 100) / 100;
    if (isFinite(rate) && rate > 0) entry.rate = Math.round(rate * 1000) / 1000;
  }
  store.push(entry);
  if (!noPersist) persist();
  return entry;
}

function remove(id) {
  const key = String(id || '');
  const i = store.findIndex((e) => e.id === key);
  if (i === -1) return false;
  store.splice(i, 1);
  persist();
  return true;
}

function getAll() { return store.slice(); }

// Roll-up: grand total, by type, by DG, by month, fuel litres, and per-DG
// cost-to-date (every cost ever recorded against a generator).
function summary(opts) {
  opts = opts || {};
  const rows = store.filter((e) => {
    if (opts.from && e.date < opts.from) return false;
    if (opts.to && e.date > opts.to) return false;
    if (opts.dg && e.dg !== String(opts.dg).toUpperCase()) return false;
    return true;
  });
  const byType = {}; const byDg = {}; const byMonth = {};
  let total = 0; let fuelLitres = 0; let fuelCost = 0;
  const fuelByKind = { diesel: { litres: 0, cost: 0 }, petrol: { litres: 0, cost: 0 } };
  rows.forEach((e) => {
    const a = Number(e.amount) || 0;
    total += a;
    byType[e.type] = (byType[e.type] || 0) + a;
    const k = e.dg || '(general)';
    byDg[k] = (byDg[k] || 0) + a;
    const m = (e.date || '').slice(0, 7);
    if (m) byMonth[m] = (byMonth[m] || 0) + a;
    if (e.type === 'fuel') {
      fuelCost += a; fuelLitres += Number(e.litres) || 0;
      const fk = e.fuelType === 'petrol' ? 'petrol' : 'diesel';
      fuelByKind[fk].cost += a; fuelByKind[fk].litres += Number(e.litres) || 0;
    }
  });
  return {
    total: Math.round(total * 100) / 100,
    count: rows.length,
    byType, byDg, byMonth,
    fuel: { litres: Math.round(fuelLitres * 100) / 100, cost: Math.round(fuelCost * 100) / 100, byKind: fuelByKind },
  };
}

// Full cost-to-date for one generator (all categories), newest first.
function forDg(dg) {
  const key = String(dg || '').trim().toUpperCase();
  const rows = store.filter((e) => e.dg === key).sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  const total = rows.reduce((s, e) => s + (Number(e.amount) || 0), 0);
  return { dg: key, total: Math.round(total * 100) / 100, count: rows.length, rows };
}

// Seed one-time import of historical costs, guarded by a marker keyed by version.
function applySeed(records, version) {
  if (!Array.isArray(records) || !version) return { skipped: true };
  const marker = path.join(DIR, 'costs-seed.json');
  let applied = {};
  try { if (fs.existsSync(marker)) applied = JSON.parse(fs.readFileSync(marker, 'utf8')) || {}; } catch (_) { applied = {}; }
  if (applied[version]) return { skipped: true, version };
  let n = 0;
  for (const r of records) { try { add(r, true); n += 1; } catch (_) { /* skip bad row */ } }
  persist();   // one write for the whole batch
  applied[version] = { at: new Date().toISOString(), count: n };
  try {
    if (!fs.existsSync(DIR)) fs.mkdirSync(DIR, { recursive: true });
    fs.writeFileSync(marker, JSON.stringify(applied, null, 2));
  } catch (_) { /* best-effort */ }
  return { applied: n, version };
}

// Parse the Tally "Machinery wise" ISSUE lines (server/seed/ledger-issues-*.txt).
// Each data line is:  DG|dd/mm/yyyy|ISS number|description|amount
// TOTAL|... lines are the report's own subtotals and are skipped here.
function parseLedgerText(text, sourceTag) {
  const out = [];
  String(text || '').split(/\r?\n/).forEach((raw, i) => {
    const line = raw.trim();
    if (!line || line.charAt(0) === '#') return;
    const p = line.split('|');
    if (p.length < 5 || p[0] === 'TOTAL') return;
    const dg = String(p[0]).trim().toUpperCase();
    const m = String(p[1]).trim().match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
    const amount = Number(String(p[4]).replace(/,/g, ''));
    if (!dg || !m || !isFinite(amount) || amount <= 0) return;
    const iss = String(p[2]).trim();
    const desc = String(p[3]).trim();
    const unreconciled = iss === 'UNRECONCILED';
    const routine = /filter|oil|coolant|abu dhabi|labour|service|overhaul|repair|test|weld|fabricat|pressure|site visit|electrical|diagnos|trip/i.test(desc);
    out.push({
      ref: sourceTag + ':L' + (i + 1),   // unique per line, so re-running never doubles a cost
      dg,
      type: unreconciled ? 'other' : (routine ? 'service' : 'parts'),
      amount,
      date: m[3] + '-' + m[2] + '-' + m[1],
      note: desc + (unreconciled ? '' : ' · ' + iss) + ' (Tally ledger)',
      billNo: unreconciled ? '' : iss,
      source: sourceTag,
    });
  });
  return out;
}

module.exports = { add, remove, getAll, summary, forDg, existsRef, applySeed, parseLedgerText, flush: persist, TYPES, PAID_FROM };
