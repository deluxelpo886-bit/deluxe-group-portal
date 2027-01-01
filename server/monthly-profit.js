/* Deluxe Fleet & Operations Portal — © 2026 Deluxe Heavy Equipment Rental L.L.C & Deluxe Energy Solutions L.L.C. All rights reserved. Proprietary & confidential. */
'use strict';
/*
 * Monthly profit per company for generators.
 *
 * Reads server/seed/machinery-*.txt (every spares issue and hire invoice per unit,
 * from the Tally "Machinery wise Income & Expense" report). Only numbered
 * generators (DG-###) are counted. Company comes from the document number:
 * SAL1 / ISS1 = Deluxe Heavy, SAL2 / ISS2 = Deluxe Energy. Amounts are before VAT.
 *
 * This is its own store, separate from the P&L (costs.js / income.js), so nothing
 * is counted twice in the existing dashboards.
 */
const fs = require('fs');
const path = require('path');

const SEED = path.join(__dirname, 'seed', 'machinery-2026-12-30.txt');
const GEN = /^DG-\d+$/;
const CENTRE = /^G-\d+$/;
const COMPANY = { SAL1: 'Heavy', ISS1: 'Heavy', SAL2: 'Energy', ISS2: 'Energy' };

let rows = []; // { type, unit, month, doc, company, amount }
try {
  if (fs.existsSync(SEED)) {
    fs.readFileSync(SEED, 'utf8').split(/\r?\n/).forEach((ln) => {
      if (!ln || ln.charAt(0) === '#') return;
      const p = ln.split('|');
      if (p.length < 5) return;
      const type = p[0];
      const unit = String(p[1]).trim().toUpperCase();
      const m = String(p[2]).match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
      const amount = Number(String(p[4]).replace(/,/g, ''));
      if (!m || !isFinite(amount)) return;
      const doc = String(p[3]).trim();
      rows.push({
        type, unit, doc,
        month: m[3] + '-' + m[2],
        company: COMPANY[doc.slice(0, 4)] || 'Unknown',
        amount: Math.round(amount * 100) / 100,
      });
    });
  }
} catch (e) { console.warn('[monthly-profit] could not read seed:', e && e.message); rows = []; }

const r2 = (n) => Math.round(n * 100) / 100;

// Months that have data, oldest first.
function months() {
  return [...new Set(rows.map((r) => r.month))].sort();
}

// Profit for one month: income (hire invoices), cost (spares issues), profit, per company.
function summary(month) {
  const mm = String(month || '').trim();
  const out = { month: mm, companies: {}, excluded: { income: 0, cost: 0, lines: 0 } };
  ['Heavy', 'Energy'].forEach((c) => {
    out.companies[c] = { income: 0, cost: 0, profit: 0, incomeLines: 0, costLines: 0, generators: 0, costCentre: 0 };
  });
  const seen = new Set();
  rows.forEach((r) => {
    if (r.month !== mm) return;
    if (!out.companies[r.company]) return;
    // Energy books its spares to G-number cost centres (not DG units). Those
    // costs belong to the company, so they count as Energy cost, shown apart.
    if (!GEN.test(r.unit) && r.company === 'Energy' && r.type !== 'INV' && CENTRE.test(r.unit)) {
      const e = out.companies.Energy;
      e.cost += r.amount; e.costLines += 1; e.costCentre += r.amount;
      return;
    }
    if (!GEN.test(r.unit)) { out.excluded.lines += 1; r.type === 'INV' ? (out.excluded.income += r.amount) : (out.excluded.cost += r.amount); return; }
    const c = out.companies[r.company];
    if (r.type === 'INV') { c.income += r.amount; c.incomeLines += 1; }
    else { c.cost += r.amount; c.costLines += 1; }
    seen.add(r.company + '|' + r.unit);
  });
  Object.keys(out.companies).forEach((k) => {
    const c = out.companies[k];
    c.income = r2(c.income); c.cost = r2(c.cost); c.profit = r2(c.income - c.cost); c.costCentre = r2(c.costCentre);
    c.generators = [...seen].filter((x) => x.indexOf(k + '|') === 0).length;
  });
  out.excluded.income = r2(out.excluded.income); out.excluded.cost = r2(out.excluded.cost);
  return out;
}

// Per generator for one month and company, sorted by profit.
function byUnit(month, company) {
  const mm = String(month || '').trim();
  const map = {};
  rows.forEach((r) => {
    if (r.month !== mm || r.company !== company || !GEN.test(r.unit)) return;
    const u = map[r.unit] || (map[r.unit] = { unit: r.unit, income: 0, cost: 0 });
    if (r.type === 'INV') u.income += r.amount; else u.cost += r.amount;
  });
  return Object.keys(map).map((k) => {
    const u = map[k];
    return { unit: u.unit, income: r2(u.income), cost: r2(u.cost), profit: r2(u.income - u.cost) };
  }).sort((a, b) => b.profit - a.profit);
}

module.exports = { months, summary, byUnit, _count: () => rows.length };
