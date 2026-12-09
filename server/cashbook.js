/* Deluxe Fleet & Operations Portal — © 2026 Deluxe Heavy Equipment Rental L.L.C & Deluxe Energy Solutions L.L.C. All rights reserved. Proprietary & confidential. */
'use strict';
/*
 * Internal cash book — PETTY CASH and LOANS.
 *
 * Petty cash: money the office holds in hand. Top-ups come IN, spends go OUT;
 * the running balance is in minus out. Each OUT can be tied to a category and a
 * generator (DG) so it also shows up in that unit's cost history.
 *
 * Loans: money borrowed (taken) or lent (given) internally, with repayments.
 * The outstanding balance = taken - repaid (we owe) and given - recovered
 * (owed to us), kept per party.
 *
 * Plain JSON on the persistent disk, like costs.js — survives deploys.
 */
const fs = require('fs');
const path = require('path');

const DIR = path.dirname(process.env.DB_PATH || path.join(__dirname, '..', 'data', 'deluxe.db'));
const FILE = path.join(DIR, 'cashbook.json');

let store = { petty: [], loans: [] };
try {
  if (fs.existsSync(FILE)) {
    const raw = JSON.parse(fs.readFileSync(FILE, 'utf8')) || {};
    store.petty = Array.isArray(raw.petty) ? raw.petty : [];
    store.loans = Array.isArray(raw.loans) ? raw.loans : [];
  }
} catch (_) { store = { petty: [], loans: [] }; }

function persist() {
  try {
    if (!fs.existsSync(DIR)) fs.mkdirSync(DIR, { recursive: true });
    fs.writeFileSync(FILE, JSON.stringify(store, null, 2));
  } catch (_) { /* best-effort */ }
}
function newId(p) { return (p || 'X') + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
function s(v, n) { return String(v == null ? '' : v).trim().slice(0, n || 200); }
function money(v) { const n = Number(v); return isFinite(n) ? Math.round(n * 100) / 100 : NaN; }
function today() { return new Date().toISOString().slice(0, 10); }
function normDate(v) { return (v && /^\d{4}-\d\d-\d\d/.test(String(v))) ? String(v).slice(0, 10) : today(); }

// ---------------- Petty cash ----------------
function addPetty(rec) {
  rec = rec || {};
  const dir = /in|top|add|receiv/i.test(String(rec.dir || rec.direction || '')) ? 'in' : 'out';
  const amount = money(rec.amount);
  if (!isFinite(amount) || amount <= 0) throw new Error('A valid amount is required');
  const e = {
    id: newId('P'), dir, amount, date: normDate(rec.date),
    purpose: s(rec.purpose || rec.note, 160),
    category: s(rec.category, 40),
    dg: String(rec.dg || '').trim().toUpperCase(),
    billNo: s(rec.billNo, 50),
    by: s(rec.by || rec.createdBy, 60),
    createdAt: new Date().toISOString(),
  };
  store.petty.push(e); persist();
  return e;
}
function removePetty(id) {
  const i = store.petty.findIndex((x) => x.id === String(id || ''));
  if (i === -1) return false;
  store.petty.splice(i, 1); persist(); return true;
}
function pettyBalance() {
  let inn = 0; let out = 0;
  store.petty.forEach((e) => { if (e.dir === 'in') inn += Number(e.amount) || 0; else out += Number(e.amount) || 0; });
  return { in: Math.round(inn * 100) / 100, out: Math.round(out * 100) / 100, balance: Math.round((inn - out) * 100) / 100 };
}

// ---------------- Loans ----------------
// type: 'taken' (we borrowed), 'given' (we lent), 'repaid-out' (we repay what we
// took), 'repaid-in' (someone repays what we gave).
const LOAN_TYPES = ['taken', 'given', 'repaid-out', 'repaid-in'];
function addLoan(rec) {
  rec = rec || {};
  const type = LOAN_TYPES.indexOf(String(rec.type || '').toLowerCase()) !== -1 ? String(rec.type).toLowerCase() : 'taken';
  const amount = money(rec.amount);
  if (!isFinite(amount) || amount <= 0) throw new Error('A valid amount is required');
  const e = {
    id: newId('L'), type, amount, date: normDate(rec.date),
    party: s(rec.party || rec.name, 80),
    note: s(rec.note, 160),
    by: s(rec.by || rec.createdBy, 60),
    createdAt: new Date().toISOString(),
  };
  store.loans.push(e); persist();
  return e;
}
function removeLoan(id) {
  const i = store.loans.findIndex((x) => x.id === String(id || ''));
  if (i === -1) return false;
  store.loans.splice(i, 1); persist(); return true;
}
function loansSummary() {
  let weOwe = 0; let owedToUs = 0;
  const byParty = {};
  store.loans.forEach((e) => {
    const a = Number(e.amount) || 0;
    const p = e.party || '(unnamed)';
    const rec = byParty[p] || (byParty[p] = { party: p, weOwe: 0, owedToUs: 0 });
    if (e.type === 'taken') { weOwe += a; rec.weOwe += a; }
    else if (e.type === 'repaid-out') { weOwe -= a; rec.weOwe -= a; }
    else if (e.type === 'given') { owedToUs += a; rec.owedToUs += a; }
    else if (e.type === 'repaid-in') { owedToUs -= a; rec.owedToUs -= a; }
  });
  Object.values(byParty).forEach((r) => { r.weOwe = Math.round(r.weOwe * 100) / 100; r.owedToUs = Math.round(r.owedToUs * 100) / 100; });
  return {
    weOwe: Math.round(weOwe * 100) / 100,
    owedToUs: Math.round(owedToUs * 100) / 100,
    parties: Object.values(byParty).filter((r) => r.weOwe !== 0 || r.owedToUs !== 0),
  };
}

function all() { return { petty: store.petty.slice(), loans: store.loans.slice() }; }

module.exports = {
  addPetty, removePetty, pettyBalance,
  addLoan, removeLoan, loansSummary, LOAN_TYPES,
  all,
};
