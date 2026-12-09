/* Deluxe Fleet & Operations Portal — © 2026 Deluxe Heavy Equipment Rental L.L.C & Deluxe Energy Solutions L.L.C. All rights reserved. Proprietary & confidential. */
'use strict';
/*
 * Netsonic integration (two-company ERP bridge).
 *
 * Deluxe runs as TWO companies in Netsonic, and the portal mirrors that split:
 *   - Deluxe Heavy Equipment Rental L.L.C  -> RENTAL business
 *       hires / off-hires, rental invoices, customers & sites, service-due.
 *   - Deluxe Energy Solutions L.L.C        -> REPAIR & REWINDING business
 *       workshop job cards (repair + rewinding), their parts/labour & invoices.
 *
 * Every financial record is tagged with its company ('heavy' = rental, 'energy'
 * = repair/rewinding) so the P&L and the per-generator history can show each
 * side separately and then roll up to a group total. This is the ERP shape the
 * portal now follows BEFORE Netsonic's API is switched on; once access is given
 * only the field names in the map*() adapters need confirming.
 *
 * Pulls data from Netsonic on an interval and brings it into the portal:
 *   - On/off-hire events   -> hire status + yard list      (hire.setStatus)   [HEAVY]
 *   - Service-due report    -> service-due feed             (ops-db.upsertServiceDue)
 *   - Rental invoices       -> real income for the P&L      (staged; tagged HEAVY)
 *   - Repair/rewind jobs    -> Repair Division + P&L        (staged; tagged ENERGY)
 *   - Customers & sites     -> kept for reference           (staged)
 *
 * SAFETY / DESIGN (same pattern as positions.js / Traccar):
 *   - Credentials live ONLY in environment variables, never in the repo or the
 *     browser. If they are not set, the connector is simply DISABLED and the rest
 *     of the portal runs exactly as before.
 *   - Nothing is written into the portal's own stores until NETSONIC_APPLY=true.
 *     Until then it runs in VERIFY-ONLY mode: it fetches, counts and keeps a few
 *     sample rows so the office (and whoever finishes the field mapping) can
 *     confirm the data looks right at GET /api/netsonic/status BEFORE any auto
 *     update is switched on. This prevents a wrong field mapping from corrupting
 *     the live hire/service data.
 *
 * Environment variables:
 *   NETSONIC_URL            Base URL of the Netsonic API, e.g. https://api.netsonic.ae   (required to enable)
 *   NETSONIC_API_KEY        Bearer token / API key  (preferred)
 *   NETSONIC_USER           -- or -- username  (Basic auth, if Netsonic uses that)
 *   NETSONIC_PASSWORD       -- or -- password  (Basic auth)
 *   NETSONIC_POLL_MS        poll interval in ms (default 900000 = 15 min, min 60000)
 *   NETSONIC_APPLY          "true" to WRITE into the portal (default off = verify only)
 *   NETSONIC_HIRES_PATH     endpoint path for on/off-hire list   (default /api/hires)
 *   NETSONIC_INVOICES_PATH  endpoint path for invoices            (default /api/invoices)
 *   NETSONIC_SERVICEDUE_PATH endpoint path for service-due        (default /api/service-due)
 *   NETSONIC_CUSTOMERS_PATH endpoint path for customers           (default /api/customers)
 *   NETSONIC_JOBS_PATH      endpoint path for repair/rewind jobs  (default /api/jobs)   [ENERGY]
 *
 * NOTE: the map*() adapter functions below convert Netsonic's response fields to
 * the portal's shape. The exact Netsonic field names are NOT yet confirmed, so
 * each adapter tries the most likely keys and is marked "ADJUST" - once Netsonic
 * API access + docs are in hand, confirm these against a real response (visible
 * at /api/netsonic/status) and tighten them before turning NETSONIC_APPLY on.
 */

const fs = require('fs');
const path = require('path');

const URL_BASE = (process.env.NETSONIC_URL || '').replace(/\/+$/, '');
const API_KEY = process.env.NETSONIC_API_KEY || '';
const USER = process.env.NETSONIC_USER || '';
const PASS = process.env.NETSONIC_PASSWORD || '';
const POLL_MS = Math.max(60000, parseInt(process.env.NETSONIC_POLL_MS || '900000', 10) || 900000);
const APPLY = String(process.env.NETSONIC_APPLY || '').toLowerCase() === 'true';

const PATHS = {
  hires: process.env.NETSONIC_HIRES_PATH || '/api/hires',
  invoices: process.env.NETSONIC_INVOICES_PATH || '/api/invoices',
  serviceDue: process.env.NETSONIC_SERVICEDUE_PATH || '/api/service-due',
  customers: process.env.NETSONIC_CUSTOMERS_PATH || '/api/customers',
  jobs: process.env.NETSONIC_JOBS_PATH || '/api/jobs',   // [ENERGY] repair & rewinding workshop jobs
  purchases: process.env.NETSONIC_PURCHASES_PATH || '/api/purchases',   // supplier bills -> Cost Control
};

// The two Deluxe companies, as Netsonic keeps them.
const COMPANIES = {
  heavy: 'Deluxe Heavy Equipment Rental L.L.C (rental)',
  energy: 'Deluxe Energy Solutions L.L.C (repair & rewinding)',
};

const CACHE_DIR = path.dirname(process.env.DB_PATH || path.join(__dirname, '..', 'data', 'deluxe.db'));
const CACHE_FILE = path.join(CACHE_DIR, 'netsonic.json');

let snapshot = {
  source: 'netsonic', configured: false, apply: APPLY, updatedAt: null,
  companies: COMPANIES,
  counts: { hires: 0, invoices: 0, serviceDue: 0, customers: 0, jobs: 0, purchases: 0 },
  samples: { hires: [], invoices: [], serviceDue: [], customers: [], jobs: [], purchases: [] },
  // Per-company roll-up (rental vs repair/rewinding) once data is flowing.
  byCompany: {
    heavy: { label: COMPANIES.heavy, rentalInvoices: 0, income: 0 },
    energy: { label: COMPANIES.energy, repairInvoices: 0, jobs: 0, income: 0 },
  },
  applied: { hires: 0, serviceDue: 0, costs: 0 },
  error: null,
};
try {
  if (fs.existsSync(CACHE_FILE)) {
    const raw = JSON.parse(fs.readFileSync(CACHE_FILE, 'utf8'));
    if (raw && raw.source === 'netsonic') snapshot = Object.assign(snapshot, raw);
  }
} catch (_) { /* ignore a corrupt/missing cache */ }

function isConfigured() {
  return !!(URL_BASE && (API_KEY || (USER && PASS)));
}

function authHeaders() {
  if (API_KEY) return { Authorization: 'Bearer ' + API_KEY };
  if (USER && PASS) return { Authorization: 'Basic ' + Buffer.from(USER + ':' + PASS).toString('base64') };
  return {};
}

function persist() {
  try {
    if (!fs.existsSync(CACHE_DIR)) fs.mkdirSync(CACHE_DIR, { recursive: true });
    // Don't persist full payloads - only the compact snapshot (counts + samples).
    fs.writeFileSync(CACHE_FILE, JSON.stringify(snapshot));
  } catch (_) { /* best-effort */ }
}

// Generic authenticated GET. Returns parsed JSON (array or object). Tolerates the
// common "{ data: [...] }" / "{ items: [...] }" / "{ results: [...] }" wrappers.
async function api(pathname) {
  const r = await fetch(URL_BASE + pathname, {
    headers: Object.assign({ Accept: 'application/json' }, authHeaders()),
  });
  if (r.status === 401 || r.status === 403) throw new Error('unauthorized (check NETSONIC_API_KEY / USER / PASSWORD) for ' + pathname);
  if (!r.ok) throw new Error('HTTP ' + r.status + ' for ' + pathname);
  const j = await r.json();
  if (Array.isArray(j)) return j;
  if (j && Array.isArray(j.data)) return j.data;
  if (j && Array.isArray(j.items)) return j.items;
  if (j && Array.isArray(j.results)) return j.results;
  return j;
}

function dgNorm(v) {
  const s = String(v == null ? '' : v).toUpperCase().replace(/\s+/g, '');
  const m = s.match(/DG-?(\d{1,4})/);
  if (m) return 'DG-' + m[1];
  return s ? (s.indexOf('DG') === 0 ? s : 'DG-' + s.replace(/^DG-?/, '')) : '';
}
function pick(o, keys) { for (const k of keys) { if (o && o[k] != null && o[k] !== '') return o[k]; } return undefined; }
function amt(r, keys) { const n = Number(String(pick(r, keys) == null ? '' : pick(r, keys)).toString().replace(/[^0-9.\-]/g, '')); return isFinite(n) ? n : 0; }

// Which Deluxe company a record belongs to: 'heavy' (rental) or 'energy'
// (repair & rewinding). Reads Netsonic's own company/division field when present,
// otherwise falls back from the record type (repair/rewind => energy).
function companyOf(r, fallback) {
  const t = String(pick(r, ['company', 'division', 'branch', 'businessUnit', 'bu', 'companyName']) || '').toLowerCase();
  if (/energy|repair|rewind|winding|solution|workshop/.test(t)) return 'energy';
  if (/heavy|rental|hire|equipment/.test(t)) return 'heavy';
  return fallback || '';
}
// repair vs rewinding vs rental, from a free-text type/category field.
function workType(r, fallback) {
  const t = String(pick(r, ['type', 'jobType', 'category', 'workType', 'invoiceType', 'service']) || '').toLowerCase();
  if (/rewind|winding|coil|stator|armature/.test(t)) return 'rewinding';
  if (/repair|overhaul|workshop|service job|fault/.test(t)) return 'repair';
  if (/rent|hire/.test(t)) return 'rental';
  return fallback || '';
}

// ---- Field-mapping adapters (ADJUST to Netsonic's real response) -------------
// Each tries the most likely field names. Confirm against a real payload at
// /api/netsonic/status, then tighten before enabling NETSONIC_APPLY.
function mapHire(r) {
  const dg = dgNorm(pick(r, ['dg', 'dgNumber', 'equipment', 'equipmentNo', 'machine', 'assetCode', 'asset']));
  const statusTxt = String(pick(r, ['status', 'hireStatus', 'state']) || '').toLowerCase();
  const offHire = /off|return|closed|ended/.test(statusTxt)
    || pick(r, ['offHire', 'isOffHire']) === true;
  return {
    dg,
    offHire,
    since: pick(r, ['since', 'date', 'offHireDate', 'onHireDate', 'eventDate', 'updatedAt']) || null,
    customer: pick(r, ['customer', 'customerName', 'client', 'account']) || '',
    location: pick(r, ['location', 'site', 'address']) || '',
    contract: pick(r, ['contract', 'contractNo', 'reference', 'ref', 'orderNo']) || '',
    note: pick(r, ['note', 'remarks', 'notes']) || '',
  };
}
function mapInvoice(r) {
  const kind = workType(r, 'rental');     // rental (Heavy) vs repair/rewinding (Energy)
  return {
    dg: dgNorm(pick(r, ['dg', 'dgNumber', 'equipment', 'equipmentNo', 'asset'])),
    invoiceNo: pick(r, ['invoiceNo', 'invoiceNumber', 'number', 'docNo']) || '',
    customer: pick(r, ['customer', 'customerName', 'client']) || '',
    date: pick(r, ['date', 'invoiceDate', 'issueDate']) || null,
    amount: amt(r, ['amount', 'total', 'netAmount', 'grandTotal', 'value']),
    currency: pick(r, ['currency', 'ccy']) || 'AED',
    type: kind,
    company: companyOf(r, kind === 'rental' ? 'heavy' : 'energy'),
  };
}

// [ENERGY] A Deluxe Energy Solutions workshop job: a customer generator (or
// alternator/motor) in for REPAIR or REWINDING. Maps to the Repair Division.
function mapJob(r) {
  const parts = amt(r, ['parts', 'partsCost', 'materialCost', 'spares', 'materials']);
  const labour = amt(r, ['labour', 'labourCost', 'labor', 'serviceCharge', 'workmanship']);
  const total = amt(r, ['total', 'amount', 'grandTotal', 'netAmount', 'value']) || (parts + labour);
  return {
    company: 'energy',
    type: workType(r, 'repair'),
    jobNo: pick(r, ['jobNo', 'jobNumber', 'docNo', 'number', 'reference', 'ref']) || '',
    customer: pick(r, ['customer', 'customerName', 'client', 'account']) || '',
    dg: dgNorm(pick(r, ['dg', 'equipment', 'equipmentNo', 'asset', 'machine', 'item'])),
    item: pick(r, ['item', 'machine', 'description', 'equipmentName', 'model', 'make']) || '',
    fault: pick(r, ['fault', 'complaint', 'problem', 'issue', 'faultReported']) || '',
    work: pick(r, ['work', 'workDone', 'diagnosis', 'repairDone', 'remarks', 'scope']) || '',
    parts, labour, total,
    currency: pick(r, ['currency', 'ccy']) || 'AED',
    status: pick(r, ['status', 'jobStatus', 'state']) || '',
    received: pick(r, ['received', 'receivedDate', 'inDate', 'date', 'createdAt']) || null,
    delivered: pick(r, ['delivered', 'deliveredDate', 'outDate', 'completedDate', 'closedDate']) || null,
    invoiceNo: pick(r, ['invoiceNo', 'invoiceNumber']) || '',
  };
}
function mapServiceDue(r) {
  return {
    dg: dgNorm(pick(r, ['dg', 'dgNumber', 'equipment', 'equipmentNo', 'asset'])),
    daysRemaining: Number(pick(r, ['daysRemaining', 'days', 'dueInDays', 'remainingDays'])),
    company: pick(r, ['company', 'division']) || '',
  };
}
function mapCustomer(r) {
  return {
    name: pick(r, ['name', 'customerName', 'customer']) || '',
    code: pick(r, ['code', 'customerCode', 'id', 'accountNo']) || '',
    site: pick(r, ['site', 'location', 'address']) || '',
    phone: pick(r, ['phone', 'mobile', 'contact']) || '',
  };
}

// A supplier bill / purchase invoice -> a COST in Cost Control, tied to a DG
// where Netsonic names one. Fuel, parts, service or other.
function purchaseType(r) {
  const t = String(pick(r, ['type', 'category', 'account', 'expenseType', 'description']) || '').toLowerCase();
  if (/fuel|diesel|petrol/.test(t)) return 'fuel';
  if (/part|spare|filter|material/.test(t)) return 'parts';
  if (/service|maintenance/.test(t)) return 'service';
  if (/transport|haul|mobil|crane/.test(t)) return 'transport';
  if (/rent/.test(t)) return 'rent';
  if (/salary|wage|labour/.test(t)) return 'salary';
  return 'other';
}
function mapPurchase(r) {
  const type = purchaseType(r);
  const o = {
    ref: 'ns:' + (pick(r, ['id', 'billNo', 'invoiceNo', 'docNo', 'number', 'reference']) || Math.random().toString(36).slice(2)),
    dg: dgNorm(pick(r, ['dg', 'equipment', 'equipmentNo', 'asset', 'machine'])),
    type,
    amount: amt(r, ['amount', 'total', 'netAmount', 'grandTotal', 'value']),
    date: pick(r, ['date', 'billDate', 'invoiceDate', 'issueDate']) || null,
    vendor: pick(r, ['vendor', 'supplier', 'payee', 'party', 'customerName']) || '',
    billNo: pick(r, ['billNo', 'invoiceNo', 'docNo', 'number']) || '',
    company: companyOf(r, 'heavy'),
    source: 'netsonic',
  };
  if (type === 'fuel') {
    o.fuelType = /petrol/i.test(String(pick(r, ['fuelType', 'fuel']) || '')) ? 'petrol' : 'diesel';
    const l = amt(r, ['litres', 'liters', 'qty', 'quantity']); if (l) o.litres = l;
    const rt = amt(r, ['rate', 'unitPrice', 'price']); if (rt) o.rate = rt;
  }
  return o;
}

// ---- Apply into the portal (only when NETSONIC_APPLY=true) -------------------
// Supplier bills (and own-fleet repair/rewind jobs that name a DG) become cost
// entries in Cost Control. Idempotent: each carries a 'ns:' ref so a re-sync
// never duplicates a bill.
function applyCosts(purchases, jobs) {
  let n = 0;
  let costs; try { costs = require('./costs'); } catch (_) { return 0; }
  if (!costs || typeof costs.add !== 'function') return 0;
  (purchases || []).forEach((p) => {
    if (!(p.amount > 0) || (p.ref && costs.existsRef(p.ref))) return;
    try { costs.add(p); n += 1; } catch (_) { /* skip */ }
  });
  // Own-fleet workshop jobs (DG named) are a cost to us; customer jobs are income.
  (jobs || []).forEach((j) => {
    if (!j.dg || !(j.total > 0)) return;
    const ref = 'ns-job:' + (j.jobNo || j.invoiceNo || '');
    if (costs.existsRef(ref)) return;
    try {
      costs.add({ ref, dg: j.dg, type: 'breakdown', amount: j.total, date: j.received,
        vendor: 'Deluxe Energy (workshop)', billNo: j.jobNo,
        note: (j.type === 'rewinding' ? 'Rewinding' : 'Repair') + (j.fault ? ' - ' + j.fault : ''),
        company: 'energy', source: 'netsonic' });
      n += 1;
    } catch (_) { /* skip */ }
  });
  return n;
}
function applyHires(rows) {
  let n = 0;
  const hire = require('./hire');
  rows.forEach((h) => {
    if (!h.dg) return;
    try {
      hire.setStatus({
        dg: h.dg,
        offHire: !!h.offHire,
        since: (h.since && String(h.since).slice(0, 10)) || undefined,
        note: [h.customer, h.location, h.contract].filter(Boolean).join(' - ') || h.note || '',
      });
      n += 1;
    } catch (_) { /* skip a bad row, keep going */ }
  });
  return n;
}
function applyServiceDue(rows) {
  let n = 0;
  const opsDb = require('./ops-db');
  if (!opsDb || typeof opsDb.upsertServiceDue !== 'function') return 0;
  rows.forEach((s) => {
    if (!s.dg || !isFinite(s.daysRemaining)) return;
    try { opsDb.upsertServiceDue(s.dg, s.daysRemaining, s.company, 'netsonic'); n += 1; } catch (_) { /* skip */ }
  });
  return n;
}

async function refresh() {
  if (!isConfigured()) {
    snapshot = Object.assign({}, snapshot, {
      configured: false,
      error: 'not configured (set NETSONIC_URL and NETSONIC_API_KEY, or NETSONIC_USER/PASSWORD)',
    });
    return snapshot;
  }
  const next = {
    source: 'netsonic', configured: true, apply: APPLY, updatedAt: new Date().toISOString(),
    counts: { hires: 0, invoices: 0, serviceDue: 0, customers: 0 },
    samples: { hires: [], invoices: [], serviceDue: [], customers: [] },
    applied: { hires: 0, serviceDue: 0, costs: 0 },
    error: null,
  };
  const errs = [];
  async function pull(name, pathname, mapFn) {
    try {
      const raw = await api(pathname);
      const rows = (Array.isArray(raw) ? raw : []).map(mapFn);
      next.counts[name] = rows.length;
      next.samples[name] = rows.slice(0, 3);
      return rows;
    } catch (e) { errs.push(name + ': ' + ((e && e.message) || 'failed')); return []; }
  }
  const [hires, invoices, serviceDue, customers, jobs, purchases] = await Promise.all([
    pull('hires', PATHS.hires, mapHire),
    pull('invoices', PATHS.invoices, mapInvoice),
    pull('serviceDue', PATHS.serviceDue, mapServiceDue),
    pull('customers', PATHS.customers, mapCustomer),
    pull('jobs', PATHS.jobs, mapJob),
    pull('purchases', PATHS.purchases, mapPurchase),
  ]);

  // Per-company roll-up: rental income (Heavy) vs repair/rewinding income (Energy).
  const rentalInv = invoices.filter((i) => i.company === 'heavy');
  const repairInv = invoices.filter((i) => i.company === 'energy');
  const sum = (arr, f) => arr.reduce((a, x) => a + (Number(f(x)) || 0), 0);
  next.byCompany = {
    heavy: {
      label: COMPANIES.heavy,
      rentalInvoices: rentalInv.length,
      income: Math.round(sum(rentalInv, (x) => x.amount)),
    },
    energy: {
      label: COMPANIES.energy,
      repairInvoices: repairInv.length,
      jobs: jobs.length,
      income: Math.round(sum(repairInv, (x) => x.amount) + sum(jobs, (x) => x.total)),
    },
  };

  if (APPLY) {
    try { next.applied.hires = applyHires(hires); } catch (e) { errs.push('applyHires: ' + e.message); }
    try { next.applied.serviceDue = applyServiceDue(serviceDue); } catch (e) { errs.push('applyServiceDue: ' + e.message); }
    try { next.applied.costs = applyCosts(purchases, jobs); } catch (e) { errs.push('applyCosts: ' + e.message); }
    // Rental invoices -> P&L income, repair/rewind jobs -> Repair Division, and
    // customers -> directory are STAGED for now (shown below). Confirm the field
    // mapping per company at /api/netsonic/status, then wire them in so a wrong
    // mapping can never duplicate jobs or corrupt the live financials.
  }

  // Keep the latest full payloads in memory (not persisted) for the office to
  // inspect/verify before apply is enabled.
  lastPayloads = { hires, invoices, serviceDue, customers, jobs, purchases };
  next.error = errs.length ? errs.join(' | ') : null;
  snapshot = next;
  persist();
  return snapshot;
}

let lastPayloads = { hires: [], invoices: [], serviceDue: [], customers: [], jobs: [], purchases: [] };

let timer = null;
function startPolling() {
  if (!isConfigured()) {
    console.log('[netsonic] not configured - set NETSONIC_URL + NETSONIC_API_KEY (or USER/PASSWORD) to enable. '
      + '(The rest of the portal runs normally.)');
    snapshot.error = 'not configured';
    return;
  }
  console.log('[netsonic] enabled -> ' + URL_BASE + ' (polling every ' + Math.round(POLL_MS / 60000)
    + ' min; apply=' + APPLY + ')');
  refresh();
  timer = setInterval(refresh, POLL_MS);
  if (timer && timer.unref) timer.unref();
}

function getStatus() {
  return Object.assign({}, snapshot, { pollMs: POLL_MS, endpoints: PATHS });
}
// Full fetched rows for verification (office only). Not persisted to disk.
function getPayloads() { return lastPayloads; }
// Manual "sync now" trigger (office button / cron).
async function syncNow() { return refresh(); }

module.exports = {
  startPolling, refresh, syncNow, getStatus, getPayloads, isConfigured,
  // exported for unit-testing the adapters
  _map: { mapHire, mapInvoice, mapServiceDue, mapCustomer, mapJob, mapPurchase, companyOf, workType, dgNorm },
  COMPANIES,
};
