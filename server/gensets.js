/* Deluxe Fleet & Operations Portal — © 2026 Deluxe Heavy Equipment Rental L.L.C & Deluxe Energy Solutions L.L.C. All rights reserved. Proprietary & confidential. */
/*
 * Generator profiles — the permanent "life history" of each generator that the
 * office enters by hand: identity & serial numbers (engine / alternator /
 * controller / chassis), purchase & warranty details, and historical service /
 * breakdown / purchase records that pre-date the live logs.
 *
 * The live service history comes from service.js and the live breakdowns from
 * breakdowns.js; this module only stores what a person types in. The profile
 * page then merges all three into one timeline.
 *
 * Stored as plain JSON keyed by DG number, on the persistent disk, so it is
 * trivial to back up and restore.
 */
const fs = require('fs');
const path = require('path');

const DIR = path.dirname(process.env.DB_PATH || path.join(__dirname, '..', 'data', 'deluxe.db'));
const FILE = path.join(DIR, 'gensets.json');

let store = {};
try {
  if (fs.existsSync(FILE)) {
    const raw = JSON.parse(fs.readFileSync(FILE, 'utf8'));
    store = (raw && typeof raw === 'object' && !Array.isArray(raw)) ? (raw.profiles || raw) : {};
  }
} catch (_) { store = {}; }

function persist() {
  try {
    if (!fs.existsSync(DIR)) fs.mkdirSync(DIR, { recursive: true });
    fs.writeFileSync(FILE, JSON.stringify({ profiles: store }, null, 2));
  } catch (e) { console.error('gensets persist failed:', e && e.message); }
}

function key(dg) { return String(dg || '').trim().toUpperCase(); }
function s(v) { return (v == null ? '' : String(v)).trim(); }
function num(v) { const n = Number(String(v).replace(/[^0-9.\-]/g, '')); return isFinite(n) ? n : null; }
function id(p) { return p + Date.now().toString(36) + Math.floor(Math.random() * 1000).toString(36); }

// ---- identity + purchase fields the office fills in -------------------------
const IDENTITY = [
  'make', 'model', 'kva', 'yearMake',
  'serialNo', 'engineMake', 'engineModel', 'engineSerial',
  'altMake', 'altModel', 'altSerial', 'controller', 'chassisNo',
];
const PURCHASE = [
  'purchaseDate', 'supplier', 'purchaseCost', 'invoiceNo', 'warrantyUntil', 'inServiceSince',
];

function blank(dg) {
  const p = { dg: key(dg), services: [], breakdowns: [], purchases: [], notes: '',
    targeting: false, targetNote: '', targetSince: null, updatedAt: null, updatedBy: '' };
  IDENTITY.concat(PURCHASE).forEach((f) => { p[f] = ''; });
  return p;
}

// Mark / unmark a generator as actively being pitched for a long-term hire.
function setTarget(dg, on, note, user) {
  const k = key(dg);
  if (!k) throw new Error('Generator (DG) number is required');
  const p = store[k] || blank(k);
  p.targeting = !!on;
  p.targetNote = s(note);
  p.targetSince = on ? (p.targetSince || new Date().toISOString()) : null;
  p.dg = k; p.updatedAt = new Date().toISOString(); p.updatedBy = s(user);
  store[k] = p; persist();
  return get(k);
}
// Map of every generator currently targeted → { since, note }.
function targets() {
  const out = {};
  Object.keys(store).forEach((k) => { if (store[k] && store[k].targeting) out[k] = { since: store[k].targetSince, note: store[k].targetNote || '' }; });
  return out;
}

function get(dg) {
  const k = key(dg);
  if (!k) return null;
  return store[k] ? Object.assign(blank(k), store[k]) : blank(k);
}

function has(dg) { return !!store[key(dg)]; }

// Save the identity / purchase / notes fields (does not touch the sub-lists).
function saveProfile(dg, fields, user) {
  const k = key(dg);
  if (!k) throw new Error('Generator (DG) number is required');
  const p = store[k] || blank(k);
  IDENTITY.concat(PURCHASE).forEach((f) => { if (fields[f] != null) p[f] = s(fields[f]); });
  if (fields.notes != null) p.notes = s(fields.notes);
  p.dg = k;
  p.services = p.services || []; p.breakdowns = p.breakdowns || []; p.purchases = p.purchases || [];
  p.updatedAt = new Date().toISOString(); p.updatedBy = s(user);
  store[k] = p; persist();
  return get(k);
}

// Add a historical record to one of the sub-lists: 'services' | 'breakdowns' | 'purchases'
function addRecord(dg, list, rec, user) {
  const k = key(dg);
  if (!k) throw new Error('Generator (DG) number is required');
  if (['services', 'breakdowns', 'purchases'].indexOf(list) < 0) throw new Error('Bad list');
  const p = store[k] || blank(k);
  p[list] = p[list] || [];
  let item;
  if (list === 'services') {
    item = { id: id('S'), date: s(rec.date), hours: num(rec.hours), work: s(rec.work), by: s(rec.by), cost: num(rec.cost) };
  } else if (list === 'breakdowns') {
    item = { id: id('B'), date: s(rec.date), issue: s(rec.issue), cause: s(rec.cause), fix: s(rec.fix), downtime: s(rec.downtime), cost: num(rec.cost), by: s(rec.by) };
  } else {
    item = { id: id('P'), date: s(rec.date), item: s(rec.item), supplier: s(rec.supplier), cost: num(rec.cost), invoiceNo: s(rec.invoiceNo) };
  }
  p[list].unshift(item);
  p.dg = k; p.updatedAt = new Date().toISOString(); p.updatedBy = s(user);
  store[k] = p; persist();
  return item;
}

function removeRecord(dg, list, recId) {
  const k = key(dg);
  const p = store[k];
  if (!p || !Array.isArray(p[list])) return false;
  const before = p[list].length;
  p[list] = p[list].filter((x) => x.id !== recId);
  if (p[list].length === before) return false;
  p.updatedAt = new Date().toISOString();
  persist();
  return true;
}

function allKeys() { return Object.keys(store); }
function dump() { return { profiles: store }; }

module.exports = { get, has, saveProfile, addRecord, removeRecord, setTarget, targets, allKeys, dump, blank, IDENTITY, PURCHASE };
