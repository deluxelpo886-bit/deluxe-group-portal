/* Deluxe Fleet & Operations Portal — © 2026 Deluxe Heavy Equipment Rental L.L.C & Deluxe Energy Solutions L.L.C. All rights reserved. Proprietary & confidential. */
'use strict';
/*
 * Hire income history per generator.
 *
 * Holds the hire INVOICES raised against each DG (Tally "Machinery wise Income &
 * Expense" report). It is shown on each genset history page only. It is NOT fed
 * into the P&L: revenue there still comes from rentals.json, so nothing is counted twice.
 *
 * Seeded once from server/seed/hire-invoices-*.txt (version marker in income-seed.json).
 */
const fs = require('fs');
const path = require('path');

const DIR = path.dirname(process.env.DB_PATH || path.join(__dirname, '..', 'data', 'deluxe.db'));
const FILE = path.join(DIR, 'income.json');

let store = []; // [{ ref, dg, date, invoiceNo, description, amount, source }]
try {
  if (fs.existsSync(FILE)) store = JSON.parse(fs.readFileSync(FILE, 'utf8')) || [];
  if (!Array.isArray(store)) store = [];
} catch (_) { store = []; }

function persist() {
  try {
    if (!fs.existsSync(DIR)) fs.mkdirSync(DIR, { recursive: true });
    fs.writeFileSync(FILE, JSON.stringify(store));
  } catch (e) { console.warn('[income] persist failed:', e && e.message); }
}

function forDg(dg) {
  const key = String(dg || '').trim().toUpperCase();
  const rows = store.filter((e) => e.dg === key).sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  const total = rows.reduce((s, e) => s + (Number(e.amount) || 0), 0);
  return { dg: key, total: Math.round(total * 100) / 100, count: rows.length, rows };
}

// Income to date per generator: { DG: total }. Used by the P&L (income - issue costs).
function totalsByDg() {
  const m = {};
  store.forEach((e) => { m[e.dg] = Math.round(((m[e.dg] || 0) + (Number(e.amount) || 0)) * 100) / 100; });
  return m;
}

// Seed one-time import, guarded by a marker keyed by version.
function applySeed(records, version) {
  if (!Array.isArray(records) || !version) return { skipped: true };
  const marker = path.join(DIR, 'income-seed.json');
  let applied = {};
  try { if (fs.existsSync(marker)) applied = JSON.parse(fs.readFileSync(marker, 'utf8')) || {}; } catch (_) { applied = {}; }
  if (applied[version]) return { skipped: true, version };
  const seen = new Set(store.map((e) => e.ref));
  let n = 0;
  for (const r of records) {
    if (!r || seen.has(r.ref)) continue;
    store.push(r); seen.add(r.ref); n += 1;
  }
  persist();
  applied[version] = { at: new Date().toISOString(), count: n };
  try {
    if (!fs.existsSync(DIR)) fs.mkdirSync(DIR, { recursive: true });
    fs.writeFileSync(marker, JSON.stringify(applied, null, 2));
  } catch (_) { /* best-effort */ }
  return { applied: n, version };
}

// Parse the invoice seed file. Data line:  DG|dd/mm/yyyy|SAL number|description|amount
// INVTOTAL|... lines are the report's own subtotals and are skipped here.
// The ref is per source line, so re-running the import never doubles an invoice.
function parseInvoiceText(text, sourceTag) {
  const out = [];
  String(text || '').split(/\r?\n/).forEach((raw, i) => {
    const line = raw.trim();
    if (!line || line.charAt(0) === '#') return;
    const p = line.split('|');
    if (p.length < 5 || p[0] === 'INVTOTAL') return;
    const dg = String(p[0]).trim().toUpperCase();
    const m = String(p[1]).trim().match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
    const amount = Number(String(p[4]).replace(/,/g, ''));
    if (!dg || !m || !isFinite(amount)) return;
    out.push({
      ref: sourceTag + ':L' + (i + 1),
      dg,
      date: m[3] + '-' + m[2] + '-' + m[1],
      invoiceNo: String(p[2]).trim(),
      description: String(p[3]).trim(),
      amount,
      source: sourceTag,
    });
  });
  return out;
}

module.exports = { forDg, totalsByDg, applySeed, parseInvoiceText };
