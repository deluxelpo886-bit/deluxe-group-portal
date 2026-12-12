/* Deluxe Fleet & Operations Portal — © 2026 Deluxe Heavy Equipment Rental L.L.C & Deluxe Energy Solutions L.L.C. All rights reserved. Proprietary & confidential. */
'use strict';
/*
 * Tax invoicing (UAE, AED) — e-invoice ready.
 *
 * Creates FTA-compliant Tax Invoices with the mandatory fields: the words
 * "Tax Invoice", supplier name/address/TRN, customer, a SEQUENTIAL invoice
 * number, dates, line items with unit price/qty, 5% VAT per line, net, VAT and
 * gross totals. Stores them on the persistent disk. Produces a structured
 * e-invoice JSON (UAE PINT / Peppol BIS shape) ready to hand to an accredited
 * service provider when FTA e-invoicing is switched on, and a Tally voucher
 * line for the accounting export.
 *
 * TRNs / addresses are kept in editable settings (one block per company) so the
 * office fills the real registration numbers — never hard-coded or invented.
 */

const fs = require('fs');
const path = require('path');

const DIR = path.dirname(process.env.DB_PATH || path.join(__dirname, '..', 'data', 'deluxe.db'));
const FILE = path.join(DIR, 'invoices.json');

const VAT_RATE = 5; // UAE standard VAT %

const DEFAULT_SETTINGS = {
  Heavy: { name: 'Deluxe Heavy Equipment Rental L.L.C', trn: '', address: 'Abu Dhabi, United Arab Emirates', prefix: 'DHE', website: 'www.deluxehe.com' },
  Energy: { name: 'Deluxe Energy Solutions L.L.C', trn: '', address: 'Abu Dhabi, United Arab Emirates', prefix: 'DES', website: 'www.deluxeenergy.ae' },
};

let store = { invoices: [], seq: {}, settings: JSON.parse(JSON.stringify(DEFAULT_SETTINGS)) };
try {
  if (fs.existsSync(FILE)) {
    const d = JSON.parse(fs.readFileSync(FILE, 'utf8')) || {};
    store.invoices = Array.isArray(d.invoices) ? d.invoices : [];
    store.seq = d.seq || {};
    store.settings = Object.assign(JSON.parse(JSON.stringify(DEFAULT_SETTINGS)), d.settings || {});
  }
} catch (_) { /* fresh */ }

function persist() {
  try { if (!fs.existsSync(DIR)) fs.mkdirSync(DIR, { recursive: true }); fs.writeFileSync(FILE, JSON.stringify(store, null, 2)); }
  catch (_) { /* best-effort */ }
}
function r2(n) { return Math.round((Number(n) || 0) * 100) / 100; }
function s(v, n) { return String(v == null ? '' : v).trim().slice(0, n || 240); }
function today() { return new Date().toISOString().slice(0, 10); }
function normDate(v) { return (v && /^\d{4}-\d\d-\d\d/.test(String(v))) ? String(v).slice(0, 10) : today(); }
function newId() { return 'inv_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }

function companyOf(v) { return v === 'Energy' ? 'Energy' : 'Heavy'; }

// Sequential invoice number per company per year, e.g. DHE-2026-0001.
function nextNumber(company) {
  const co = companyOf(company);
  const yr = new Date().getFullYear();
  const key = co + '-' + yr;
  const n = (store.seq[key] || 0) + 1;
  store.seq[key] = n;
  const prefix = (store.settings[co] && store.settings[co].prefix) || (co === 'Energy' ? 'DES' : 'DHE');
  return prefix + '-' + yr + '-' + String(n).padStart(4, '0');
}

function computeTotals(items, discount) {
  let net = 0;
  const lines = (Array.isArray(items) ? items : []).map((it) => {
    const qty = Number(it.qty) || 0;
    const unit = Number(it.unitPrice) || 0;
    const amount = r2(qty * unit);
    net += amount;
    return { desc: s(it.desc, 300), qty, unitPrice: r2(unit), amount };
  });
  net = r2(net);
  const disc = r2(discount || 0);
  const taxable = r2(net - disc);
  const vat = r2(taxable * VAT_RATE / 100);
  const total = r2(taxable + vat);
  return { lines, net, discount: disc, taxable, vatRate: VAT_RATE, vat, total };
}

// Create / save an invoice.
function create(rec) {
  rec = rec || {};
  const co = companyOf(rec.company);
  const t = computeTotals(rec.items, rec.discount);
  if (!t.lines.length) throw new Error('Add at least one line item');
  if (!s(rec.customer)) throw new Error('Customer name is required');
  const inv = {
    id: newId(),
    number: s(rec.number) || nextNumber(co),
    company: co,
    date: normDate(rec.date),
    supplyDate: rec.supplyDate ? normDate(rec.supplyDate) : normDate(rec.date),
    dueDate: rec.dueDate ? normDate(rec.dueDate) : '',
    customer: s(rec.customer),
    customerAddress: s(rec.customerAddress, 300),
    customerTRN: s(rec.customerTRN, 40),
    dg: s(rec.dg, 20).toUpperCase(),
    poNumber: s(rec.poNumber, 60),
    period: s(rec.period, 80),
    currency: 'AED',
    items: t.lines,
    net: t.net, discount: t.discount, taxable: t.taxable,
    vatRate: t.vatRate, vat: t.vat, total: t.total,
    status: ['draft', 'issued', 'paid', 'cancelled'].indexOf(rec.status) !== -1 ? rec.status : 'issued',
    notes: s(rec.notes, 500),
    createdAt: new Date().toISOString(),
  };
  store.invoices.unshift(inv);
  persist();
  return inv;
}

function remove(id) {
  const i = store.invoices.findIndex((x) => x.id === id);
  if (i === -1) return false;
  store.invoices.splice(i, 1); persist(); return true;
}
function setStatus(id, status) {
  const inv = store.invoices.find((x) => x.id === id);
  if (!inv) return false;
  if (['draft', 'issued', 'paid', 'cancelled'].indexOf(status) === -1) return false;
  inv.status = status; persist(); return true;
}
function getAll() { return store.invoices.slice(); }
function getOne(idOrNo) { return store.invoices.find((x) => x.id === idOrNo || x.number === idOrNo) || null; }
function getSettings() { return JSON.parse(JSON.stringify(store.settings)); }
function saveSettings(patch) {
  patch = patch || {};
  ['Heavy', 'Energy'].forEach((co) => {
    if (patch[co]) {
      store.settings[co] = Object.assign(store.settings[co] || {}, {
        name: s(patch[co].name, 120) || store.settings[co].name,
        trn: s(patch[co].trn, 40),
        address: s(patch[co].address, 300) || store.settings[co].address,
        prefix: s(patch[co].prefix, 8) || store.settings[co].prefix,
      });
    }
  });
  persist();
  return getSettings();
}

// Totals across invoices (for the dashboard / reconciliation).
function summary() {
  let net = 0, vat = 0, total = 0, paid = 0, outstanding = 0;
  const byCompany = { Heavy: { total: 0, vat: 0, count: 0 }, Energy: { total: 0, vat: 0, count: 0 } };
  store.invoices.forEach((v) => {
    if (v.status === 'cancelled') return;
    net += v.net; vat += v.vat; total += v.total;
    if (v.status === 'paid') paid += v.total; else outstanding += v.total;
    const b = byCompany[v.company] || (byCompany[v.company] = { total: 0, vat: 0, count: 0 });
    b.total = r2(b.total + v.total); b.vat = r2(b.vat + v.vat); b.count += 1;
  });
  return { count: store.invoices.length, net: r2(net), vat: r2(vat), total: r2(total), paid: r2(paid), outstanding: r2(outstanding), byCompany };
}

// e-invoice ready JSON — UAE PINT / Peppol BIS Billing shape (subset). This is
// handed to an accredited service provider (ASP) when FTA e-invoicing goes live.
function eInvoice(idOrNo) {
  const v = getOne(idOrNo);
  if (!v) return null;
  const sup = store.settings[v.company] || {};
  return {
    profile: 'urn:peppol:pint:billing-1@ae-1',
    invoiceNumber: v.number,
    issueDate: v.date,
    taxPointDate: v.supplyDate,
    dueDate: v.dueDate || undefined,
    documentCurrencyCode: 'AED',
    invoiceTypeCode: 388, // commercial invoice
    supplier: { name: sup.name, vatIdentifier: sup.trn || null, address: sup.address },
    customer: { name: v.customer, vatIdentifier: v.customerTRN || null, address: v.customerAddress || null },
    buyerReference: v.poNumber || undefined,
    lines: v.items.map((it, i) => ({
      id: i + 1, description: it.desc, quantity: it.qty, unitPrice: it.unitPrice,
      lineExtensionAmount: it.amount, vatCategory: 'S', vatRate: v.vatRate,
    })),
    taxTotal: { taxableAmount: v.taxable, taxAmount: v.vat, category: 'S', rate: v.vatRate },
    legalMonetaryTotal: { lineExtensionAmount: v.net, allowanceTotal: v.discount, taxExclusiveAmount: v.taxable, taxInclusiveAmount: v.total, payableAmount: v.total },
    note: v.notes || undefined,
    _status: 'ready', _submitted: false, _note: 'Ready for FTA e-invoicing via an accredited service provider (not yet submitted).',
  };
}

module.exports = {
  VAT_RATE, create, remove, setStatus, getAll, getOne, getSettings, saveSettings,
  summary, eInvoice, computeTotals, nextNumber,
};
