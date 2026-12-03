/* Deluxe Fleet & Operations Portal — © 2026 Deluxe Heavy Equipment Rental L.L.C & Deluxe Energy Solutions L.L.C. All rights reserved. Proprietary & confidential. */
'use strict';
/*
 * Repair Division — job cards for the "Power Solution & Repairing Services"
 * side of the business.
 *
 * Covers BOTH a customer's generator brought in for repair (a paid repair job)
 * and our own fleet units (which link to their Generator History). Everything is
 * entered by hand: customer, generator details, fault, diagnosis, work done,
 * parts, labour and cost, status and dates. Each job prints as a branded job
 * card / invoice, and an own-fleet job can be flagged "ready to rent" so it
 * flows back to the Rent-Out & Marketing side.
 */
const fs = require('fs');
const path = require('path');

const DIR = path.dirname(process.env.DB_PATH || path.join(__dirname, '..', 'data', 'deluxe.db'));
const FILE = path.join(DIR, 'repairdiv.json');

const STATUSES = ['Received', 'Diagnosing', 'Awaiting Parts', 'Repairing', 'Ready', 'Delivered'];
const OWNERS = ['Customer', 'Own fleet'];

let items = [];
try { if (fs.existsSync(FILE)) { const raw = JSON.parse(fs.readFileSync(FILE, 'utf8')); items = Array.isArray(raw) ? raw : (raw && raw.jobs) || []; } } catch (_) { items = []; }

function persist() { try { if (!fs.existsSync(DIR)) fs.mkdirSync(DIR, { recursive: true }); fs.writeFileSync(FILE, JSON.stringify({ jobs: items }, null, 2)); } catch (e) { console.error('repairdiv persist:', e && e.message); } }
function s(v) { return String(v == null ? '' : v).trim(); }
function num(v) { const n = Number(String(v).replace(/[^0-9.\-]/g, '')); return isFinite(n) ? n : null; }
function normStatus(v) { return STATUSES.find((x) => x.toLowerCase() === s(v).toLowerCase()) || 'Received'; }
function normOwner(v) { return OWNERS.find((x) => x.toLowerCase() === s(v).toLowerCase()) || 'Customer'; }
function todayISO() { return new Date().toISOString().slice(0, 10); }

function nextJobNo() {
  let max = 0;
  items.forEach((r) => { const m = /^RJ-(\d+)$/.exec(r.jobNo || ''); if (m) max = Math.max(max, parseInt(m[1], 10)); });
  return 'RJ-' + String(max + 1).padStart(5, '0');
}

function compute(it) {
  it.total = (num(it.partsCost) || 0) + (num(it.labourCost) || 0) + (num(it.otherCost) || 0);
  return it;
}

function save(rec, user) {
  rec = rec || {};
  let it = rec.id ? items.find((x) => x.id === rec.id) : null;
  if (!it) {
    it = { id: 'RJ' + Date.now().toString(36) + Math.floor(Math.random() * 1000), jobNo: nextJobNo(), createdAt: new Date().toISOString() };
    items.unshift(it);
  }
  it.owner = normOwner(rec.owner);
  it.customer = s(rec.customer);
  it.contact = s(rec.contact);
  it.dg = s(rec.dg).toUpperCase();
  it.make = s(rec.make); it.model = s(rec.model); it.kva = s(rec.kva); it.serial = s(rec.serial);
  it.dateIn = s(rec.dateIn) || it.dateIn || todayISO();
  it.dateOut = s(rec.dateOut);
  it.fault = s(rec.fault); it.diagnosis = s(rec.diagnosis); it.workDone = s(rec.workDone); it.parts = s(rec.parts);
  it.partsCost = num(rec.partsCost); it.labourCost = num(rec.labourCost); it.otherCost = num(rec.otherCost);
  it.technician = s(rec.technician);
  it.status = normStatus(rec.status);
  it.warranty = s(rec.warranty);
  it.notes = s(rec.notes);
  it.availableToRent = !!rec.availableToRent;
  if ((it.status === 'Ready' || it.status === 'Delivered') && !it.dateOut) it.dateOut = todayISO();
  compute(it);
  it.updatedAt = new Date().toISOString(); it.updatedBy = s(user);
  persist();
  return it;
}

function remove(id) { items = items.filter((x) => x.id !== id); persist(); }
function get(id) { return items.find((x) => x.id === id) || null; }

function all(opts) {
  opts = opts || {};
  let list = items.slice();
  if (opts.status) list = list.filter((x) => x.status === opts.status);
  if (opts.dg) { const d = s(opts.dg).toUpperCase(); list = list.filter((x) => x.dg === d); }
  const rank = (st) => (st === 'Delivered' ? 2 : (st === 'Ready' ? 1 : 0));
  return list.sort((a, b) => (rank(a.status) - rank(b.status)) || String(b.createdAt).localeCompare(String(a.createdAt)));
}

function forDg(dg) { return all({ dg: dg }); }

function stats() {
  const active = items.filter((r) => r.status !== 'Delivered');
  const ym = new Date().toISOString().slice(0, 7);
  const deliveredThisMonth = items.filter((r) => r.status === 'Delivered' && s(r.dateOut).slice(0, 7) === ym);
  const revenueThisMonth = deliveredThisMonth.reduce((t, r) => t + (r.total || 0), 0);
  const revenueTotal = items.filter((r) => r.status === 'Delivered').reduce((t, r) => t + (r.total || 0), 0);
  return {
    total: items.length,
    active: active.length,
    awaitingParts: items.filter((r) => r.status === 'Awaiting Parts').length,
    ready: items.filter((r) => r.status === 'Ready').length,
    deliveredThisMonth: deliveredThisMonth.length,
    revenueThisMonth,
    revenueTotal,
    customerJobs: items.filter((r) => r.owner === 'Customer').length,
    fleetJobs: items.filter((r) => r.owner === 'Own fleet').length,
  };
}

function dump() { return { jobs: items }; }

module.exports = { save, remove, get, all, forDg, stats, dump, STATUSES, OWNERS };
