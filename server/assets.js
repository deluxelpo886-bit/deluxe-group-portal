/* Deluxe Fleet & Operations Portal — © 2026 Deluxe Heavy Equipment Rental L.L.C & Deluxe Energy Solutions L.L.C. All rights reserved. Proprietary & confidential. */
'use strict';
/*
 * Asset master: generators added from the portal (not in the built-in fleet list).
 *
 * The built-in list lives in fleet.html. Units added here are stored in a JSON
 * file next to the database (so they survive deploys on the persistent disk)
 * and merged into the directory, so the home page count, the genset list and
 * the service views all pick them up. Duplicates of existing units are refused.
 */
const fs = require('fs');
const path = require('path');

const DIR = path.dirname(process.env.DB_PATH || path.join(__dirname, '..', 'data', 'deluxe.db'));
const FILE = path.join(DIR, 'assets.json');

let store = [];
try {
  if (fs.existsSync(FILE)) store = JSON.parse(fs.readFileSync(FILE, 'utf8')) || [];
  if (!Array.isArray(store)) store = [];
} catch (_) { store = []; }

function persist() {
  try {
    if (!fs.existsSync(DIR)) fs.mkdirSync(DIR, { recursive: true });
    fs.writeFileSync(FILE, JSON.stringify(store, null, 2));
  } catch (e) { console.warn('[assets] persist failed:', e && e.message); }
}

const COMPANIES = ['Heavy', 'Energy'];
const STATUSES = ['On Hire', 'Available'];

function str(v, n) { return String(v == null ? '' : v).trim().slice(0, n || 200); }

// Validate and store one new generator. Throws on bad or duplicate input.
function add(rec, existingDgs) {
  const dg = str(rec && rec.dg, 20).toUpperCase();
  if (!/^DG-\d{1,5}$/.test(dg)) throw new Error('Generator number must look like DG-123');
  if (store.some((a) => a.dg === dg) || (existingDgs && existingDgs.has(dg))) throw new Error(dg + ' already exists');
  const kva = Number(rec && rec.kva);
  if (!isFinite(kva) || kva <= 0 || kva > 5000) throw new Error('kVA must be a number between 1 and 5000');
  const company = COMPANIES.includes(rec.company) ? rec.company : 'Heavy';
  const status = STATUSES.includes(rec.status) ? rec.status : 'Available';
  const rate = Number(rec.rate);
  const item = {
    dg,
    kva,
    brand: str(rec.brand, 60),
    serial: str(rec.serial, 60),
    company,
    status,
    customer: str(rec.customer, 120),
    location: str(rec.location, 160) || 'YARD',
    rate: isFinite(rate) && rate > 0 ? rate : null,
    notes: str(rec.notes, 300),
    createdAt: new Date().toISOString(),
  };
  store.push(item);
  persist();
  return item;
}

function remove(dg) {
  const k = str(dg, 20).toUpperCase();
  const before = store.length;
  store = store.filter((a) => a.dg !== k);
  if (store.length !== before) persist();
  return store.length !== before;
}

function getAll() { return store.slice(); }

module.exports = { add, remove, getAll, COMPANIES, STATUSES };
