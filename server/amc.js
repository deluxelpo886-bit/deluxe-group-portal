/* Deluxe Fleet & Operations Portal — © 2026 Deluxe Heavy Equipment Rental L.L.C & Deluxe Energy Solutions L.L.C. All rights reserved. Proprietary & confidential. */
'use strict';
/*
 * AMC — Annual Maintenance Contracts for generators.
 *
 * Builds an automatic quotation from a transparent, market-based rate card
 * (by generator kVA, number of service visits a year, and whether consumables
 * are included), stores quotes/contracts, and prints a branded AMC quotation.
 * The computed price is a suggestion — the office can override the final price
 * before sending.
 *
 * Rate card is indicative of the UAE market for diesel-generator AMC and can be
 * tuned here (or overridden per quote). Prices in AED, before 5% VAT.
 */
const fs = require('fs');
const path = require('path');

const DIR = path.dirname(process.env.DB_PATH || path.join(__dirname, '..', 'data', 'deluxe.db'));
const FILE = path.join(DIR, 'amc.json');

// kVA bands → per-visit labour, and per-visit consumables (oil + filters).
const BANDS = [
  { max: 50, label: 'up to 50 kVA', visit: 300, parts: 260 },
  { max: 125, label: '51–125 kVA', visit: 450, parts: 420 },
  { max: 250, label: '126–250 kVA', visit: 650, parts: 680 },
  { max: 400, label: '251–400 kVA', visit: 900, parts: 1000 },
  { max: 750, label: '401–750 kVA', visit: 1300, parts: 1550 },
  { max: Infinity, label: 'above 750 kVA', visit: 1850, parts: 2300 },
];
const VAT = 0.05;

let items = [];
try { if (fs.existsSync(FILE)) { const raw = JSON.parse(fs.readFileSync(FILE, 'utf8')); items = Array.isArray(raw) ? raw : (raw && raw.contracts) || []; } } catch (_) { items = []; }
function persist() { try { if (!fs.existsSync(DIR)) fs.mkdirSync(DIR, { recursive: true }); fs.writeFileSync(FILE, JSON.stringify({ contracts: items }, null, 2)); } catch (e) { console.error('amc persist:', e && e.message); } }
function s(v) { return String(v == null ? '' : v).trim(); }
function num(v) { const n = Number(String(v).replace(/[^0-9.\-]/g, '')); return isFinite(n) ? n : null; }

function band(kva) { kva = Number(kva) || 0; return BANDS.find((b) => kva <= b.max) || BANDS[BANDS.length - 1]; }

// Pure price calculator — the "automatic quotation".
function quote(opts) {
  opts = opts || {};
  const kva = Number(opts.kva) || 0;
  const qty = Math.max(1, Number(opts.qty) || 1);
  const spy = Math.max(1, Number(opts.servicesPerYear) || 4);
  const comprehensive = !!opts.comprehensive;
  const b = band(kva);
  const visitYear = b.visit * spy;
  const partsYear = comprehensive ? b.parts * spy : 0;
  const perGenAnnual = visitYear + partsYear;
  // small multi-unit discount (per generator) above 1 unit
  const discPct = qty >= 5 ? 0.10 : (qty >= 2 ? 0.05 : 0);
  const subtotal = Math.round(perGenAnnual * qty * (1 - discPct));
  const vat = Math.round(subtotal * VAT);
  const total = subtotal + vat;
  const lines = [{ label: 'Scheduled service visits — ' + spy + '/yr × AED ' + b.visit.toLocaleString(), amount: visitYear }];
  if (comprehensive) lines.push({ label: 'Consumables (oil & filters) — ' + spy + '/yr × AED ' + b.parts.toLocaleString(), amount: partsYear });
  return {
    kva, qty, servicesPerYear: spy, comprehensive,
    band: b.label, perVisit: b.visit, perGenAnnual, discountPct: discPct,
    subtotal, vat, total, monthly: Math.round(total / 12), lines, vatRate: VAT,
  };
}

function nextNo() {
  let max = 0;
  items.forEach((r) => { const m = /^AMC-(\d+)$/.exec(r.quoteNo || ''); if (m) max = Math.max(max, parseInt(m[1], 10)); });
  return 'AMC-' + String(max + 1).padStart(5, '0');
}
function addMonths(iso, n) { const d = iso ? new Date(iso) : new Date(); if (isNaN(d)) return ''; d.setMonth(d.getMonth() + n); return d.toISOString().slice(0, 10); }

const STATUSES = ['Quoted', 'Active', 'Expired', 'Declined'];
function normStatus(v) { return STATUSES.find((x) => x.toLowerCase() === s(v).toLowerCase()) || 'Quoted'; }

function save(rec, user) {
  rec = rec || {};
  let it = rec.id ? items.find((x) => x.id === rec.id) : null;
  if (!it) { it = { id: 'AM' + Date.now().toString(36) + Math.floor(Math.random() * 1000), quoteNo: nextNo(), createdAt: new Date().toISOString() }; items.unshift(it); }
  it.customer = s(rec.customer); it.contact = s(rec.contact); it.location = s(rec.location);
  it.make = s(rec.make); it.kva = num(rec.kva); it.qty = Math.max(1, num(rec.qty) || 1);
  it.servicesPerYear = Math.max(1, num(rec.servicesPerYear) || 4);
  it.comprehensive = !!rec.comprehensive;
  it.months = Math.max(1, num(rec.months) || 12);
  it.startDate = s(rec.startDate) || it.startDate || new Date().toISOString().slice(0, 10);
  it.endDate = s(rec.endDate) || addMonths(it.startDate, it.months);
  const q = quote(it);
  it.autoPrice = q.total; it.autoSubtotal = q.subtotal; it.autoVat = q.vat; it.monthly = q.monthly; it.band = q.band;
  // optional manual override of the final (pre-VAT) price
  it.overrideSubtotal = (rec.overrideSubtotal != null && rec.overrideSubtotal !== '') ? num(rec.overrideSubtotal) : null;
  const subtotal = it.overrideSubtotal != null ? it.overrideSubtotal : q.subtotal;
  it.finalSubtotal = subtotal; it.finalVat = Math.round(subtotal * VAT); it.finalTotal = subtotal + it.finalVat;
  it.status = normStatus(rec.status);
  it.notes = s(rec.notes);
  it.updatedAt = new Date().toISOString(); it.updatedBy = s(user);
  persist();
  return it;
}
function remove(id) { items = items.filter((x) => x.id !== id); persist(); }
function get(id) { return items.find((x) => x.id === id) || null; }
function all() {
  const rank = (st) => (st === 'Active' ? 0 : (st === 'Quoted' ? 1 : 2));
  return items.slice().sort((a, b) => (rank(a.status) - rank(b.status)) || String(b.createdAt).localeCompare(String(a.createdAt)));
}
function stats() {
  const active = items.filter((r) => r.status === 'Active');
  const ym = new Date(); const soon = new Date(); soon.setDate(soon.getDate() + 45);
  const renewals = active.filter((r) => r.endDate && new Date(r.endDate) <= soon && new Date(r.endDate) >= ym);
  return {
    total: items.length,
    quoted: items.filter((r) => r.status === 'Quoted').length,
    active: active.length,
    renewalsDue: renewals.length,
    annualValue: active.reduce((t, r) => t + (r.finalTotal || 0), 0),
    quotedValue: items.filter((r) => r.status === 'Quoted').reduce((t, r) => t + (r.finalTotal || 0), 0),
  };
}
function dump() { return { contracts: items }; }

module.exports = { quote, save, remove, get, all, stats, dump, BANDS, STATUSES, VAT };
