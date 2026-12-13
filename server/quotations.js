/* Deluxe Fleet & Operations Portal — © 2026 Deluxe Heavy Equipment Rental L.L.C & Deluxe Energy Solutions L.L.C. All rights reserved. Proprietary & confidential. */
'use strict';
/*
 * Quotation generator (UAE, AED).
 *
 * Builds priced quotations automatically from an editable RATE CARD:
 *   - Generator RENTAL (Deluxe Heavy): monthly rate by kVA band + accessories
 *     (fuel tank, DP, cable, AMF/sync panel) + AREA-WISE mobilization &
 *     demobilization.
 *   - REPAIR & REWINDING (Deluxe Energy): alternator rewinding labour by kVA
 *     band + parts lines, or a free job estimate.
 * All rates are defaults the office can edit (never treated as final truth).
 * Sequential quote numbers per company per year; 5% VAT; stored on disk.
 */

const fs = require('fs');
const path = require('path');

const DIR = path.dirname(process.env.DB_PATH || path.join(__dirname, '..', 'data', 'deluxe.db'));
const FILE = path.join(DIR, 'quotations.json');
const VAT_RATE = 5;

// ---- default rate card (editable) ----
const DEFAULT_CARD = {
  // monthly rental AED by kVA ceiling
  rentalByKva: [
    { upTo: 20, rate: 2000 }, { upTo: 45, rate: 3000 }, { upTo: 82.5, rate: 4500 },
    { upTo: 125, rate: 6500 }, { upTo: 200, rate: 9000 }, { upTo: 320, rate: 14000 },
    { upTo: 500, rate: 22000 }, { upTo: 800, rate: 32000 }, { upTo: 1250, rate: 48000 },
    { upTo: 999999, rate: 60000 },
  ],
  accessories: [
    { key: 'fuelTank', label: 'External diesel fuel tank (1,500–2,000 L) + hoses', rate: 500 },
    { key: 'dp', label: 'Distribution panel (DP) with outlets', rate: 300 },
    { key: 'cable', label: 'Power cable, 15 m (sized to rating)', rate: 200 },
    { key: 'amf', label: 'AMF / auto-start panel', rate: 400 },
    { key: 'sync', label: 'Synchronizing panel (per set)', rate: 800 },
  ],
  // mobilization + demobilization, AED per package (round trip) by area
  areas: [
    { name: 'Abu Dhabi City', mob: 1600 },
    { name: 'Mussafah / ICAD / M-sectors', mob: 1200 },
    { name: 'Khalifa City / KIZAD / Kalifa Ind.', mob: 1800 },
    { name: 'Al Ain', mob: 3000 },
    { name: 'Al Dhafra / Liwa / Ruwais / Madinat Zayed', mob: 5000 },
    { name: 'Dubai / Northern Emirates', mob: 4000 },
  ],
  // alternator rewinding labour AED by kVA ceiling
  rewindByKva: [
    { upTo: 60, rate: 2500 }, { upTo: 150, rate: 4500 }, { upTo: 300, rate: 8000 },
    { upTo: 500, rate: 13000 }, { upTo: 800, rate: 20000 }, { upTo: 999999, rate: 30000 },
  ],
  repairTypes: [
    { key: 'rewind', label: 'Alternator rewinding' },
    { key: 'engine', label: 'Engine repair / overhaul' },
    { key: 'avr', label: 'AVR / controller replacement' },
    { key: 'bearing', label: 'Bearing / mechanical repair' },
    { key: 'other', label: 'Other workshop job' },
  ],
};

let store = { quotes: [], seq: {}, card: JSON.parse(JSON.stringify(DEFAULT_CARD)) };
try {
  if (fs.existsSync(FILE)) {
    const d = JSON.parse(fs.readFileSync(FILE, 'utf8')) || {};
    store.quotes = Array.isArray(d.quotes) ? d.quotes : [];
    store.seq = d.seq || {};
    store.card = Object.assign(JSON.parse(JSON.stringify(DEFAULT_CARD)), d.card || {});
  }
} catch (_) { /* fresh */ }

function persist() { try { if (!fs.existsSync(DIR)) fs.mkdirSync(DIR, { recursive: true }); fs.writeFileSync(FILE, JSON.stringify(store, null, 2)); } catch (_) {} }
function r2(n) { return Math.round((Number(n) || 0) * 100) / 100; }
function s(v, n) { return String(v == null ? '' : v).trim().slice(0, n || 240); }
function today() { return new Date().toISOString().slice(0, 10); }
function newId() { return 'q_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }

function bandRate(bands, kva) {
  kva = Number(kva) || 0;
  for (const b of bands) if (kva <= b.upTo) return b.rate;
  return bands.length ? bands[bands.length - 1].rate : 0;
}
function rentalRate(kva) { return bandRate(store.card.rentalByKva, kva); }
function rewindRate(kva) { return bandRate(store.card.rewindByKva, kva); }
function areaMob(area) { const a = store.card.areas.find((x) => x.name === area); return a ? a.rate : (a ? a.mob : 0) || (store.card.areas.find((x) => x.name === area) || {}).mob || 0; }
function mobForArea(area) { const a = store.card.areas.find((x) => x.name === area); return a ? a.mob : 0; }

function nextNumber(company) {
  const co = company === 'Energy' ? 'Energy' : 'Heavy';
  const yr = new Date().getFullYear();
  const key = co + '-' + yr;
  const n = (store.seq[key] || 0) + 1; store.seq[key] = n;
  const prefix = co === 'Energy' ? 'DES-Q' : 'DHE-Q';
  return prefix + '-' + yr + '-' + String(n).padStart(4, '0');
}

// ---- build a RENTAL quotation ----
function buildRental(rec) {
  const kva = Number(rec.kva) || 0;
  const qty = Math.max(1, Number(rec.qty) || 1);
  const months = Math.max(1, Number(rec.months) || 1);
  const rate = Number(rec.rentalRate) || rentalRate(kva);
  const lines = [{ desc: (kva ? kva + ' kVA ' : '') + 'diesel generator set, Prime, canopy/silent', unit: rate, qtyLabel: 'per month', amount: rate }];
  let pkgMonthly = rate;
  (rec.accessories || []).forEach((a) => {
    const def = store.card.accessories.find((x) => x.key === a) || null;
    if (def) { lines.push({ desc: def.label, unit: def.rate, qtyLabel: 'per month', amount: def.rate }); pkgMonthly += def.rate; }
  });
  pkgMonthly = r2(pkgMonthly);
  const rentalTotal = r2(pkgMonthly * qty * months);
  const mobEach = Number(rec.mobOverride != null && rec.mobOverride !== '' ? rec.mobOverride : mobForArea(rec.area));
  const mobTotal = r2(mobEach * qty);
  const net = r2(rentalTotal + mobTotal);
  const vat = r2(net * VAT_RATE / 100);
  return {
    kind: 'rental', kva, qty, months, area: s(rec.area, 80),
    packageLines: lines, packageMonthly: pkgMonthly,
    rentalTotal, mobEach: r2(mobEach), mobTotal,
    net, vatRate: VAT_RATE, vat, total: r2(net + vat),
  };
}

// ---- build a REPAIR / REWINDING quotation ----
function buildRepair(rec) {
  const kva = Number(rec.kva) || 0;
  const type = s(rec.repairType, 20) || 'rewind';
  const typeDef = store.card.repairTypes.find((x) => x.key === type) || { label: 'Workshop job' };
  const labour = Number(rec.labour != null && rec.labour !== '' ? rec.labour : (type === 'rewind' ? rewindRate(kva) : 0));
  const lines = [];
  if (labour > 0) lines.push({ desc: typeDef.label + (kva ? ' — ' + kva + ' kVA' : '') + ' (labour)', unit: labour, qtyLabel: 'job', amount: labour });
  let partsTotal = 0;
  (rec.parts || []).forEach((p) => {
    const qty = Number(p.qty) || 1; const unit = Number(p.unitPrice) || 0; const amt = r2(qty * unit);
    if (p.desc || unit) { lines.push({ desc: s(p.desc, 200), unit, qtyLabel: 'x' + qty, amount: amt }); partsTotal += amt; }
  });
  const net = r2(labour + partsTotal);
  const vat = r2(net * VAT_RATE / 100);
  return {
    kind: 'repair', kva, repairType: type, repairLabel: typeDef.label,
    lines, labour: r2(labour), partsTotal: r2(partsTotal),
    net, vatRate: VAT_RATE, vat, total: r2(net + vat),
  };
}

function create(rec) {
  rec = rec || {};
  const co = rec.kind === 'repair' ? 'Energy' : 'Heavy';
  if (!s(rec.customer)) throw new Error('Customer name is required');
  const built = rec.kind === 'repair' ? buildRepair(rec) : buildRental(rec);
  const q = Object.assign({
    id: newId(), number: nextNumber(co), company: co, date: rec.date && /^\d{4}-\d\d-\d\d/.test(rec.date) ? rec.date.slice(0, 10) : today(),
    validity: Number(rec.validity) || 30,
    customer: s(rec.customer), customerAddress: s(rec.customerAddress, 240), attn: s(rec.attn, 80),
    subject: s(rec.subject, 160), notes: s(rec.notes, 500), currency: 'AED',
    createdAt: new Date().toISOString(),
  }, built);
  store.quotes.unshift(q); persist(); return q;
}
function remove(id) { const i = store.quotes.findIndex((x) => x.id === id); if (i === -1) return false; store.quotes.splice(i, 1); persist(); return true; }
function getAll() { return store.quotes.slice(); }
function getOne(idOrNo) { return store.quotes.find((x) => x.id === idOrNo || x.number === idOrNo) || null; }
function getCard() { return JSON.parse(JSON.stringify(store.card)); }
function saveCard(patch) {
  patch = patch || {};
  ['rentalByKva', 'rewindByKva', 'areas', 'accessories'].forEach((k) => { if (Array.isArray(patch[k])) store.card[k] = patch[k]; });
  persist(); return getCard();
}

module.exports = { VAT_RATE, DEFAULT_CARD, create, remove, getAll, getOne, getCard, saveCard, buildRental, buildRepair, rentalRate, rewindRate, mobForArea };
