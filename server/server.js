/* Deluxe Fleet & Operations Portal — © 2026 Deluxe Heavy Equipment Rental L.L.C & Deluxe Energy Solutions L.L.C. All rights reserved. Proprietary & confidential. */
require('dotenv').config();
const path = require('path');

// Persist data on the Render disk automatically. When a persistent disk is
// mounted (at /var/data or /data) and no DB_PATH was set by hand, point the
// database and all JSON stores (service log, hire, reminders, breakdowns) at it
// so everything typed in the app survives restarts and deploys. With no disk
// (free tier / local dev) it falls back to the in-project ./data folder, exactly
// as before. This must run before the modules below are required, because each
// reads process.env.DB_PATH at load time.
if (!process.env.DB_PATH) {
  const fsBoot = require('fs');
  for (const dir of ['/var/data', '/data']) {
    try {
      if (fsBoot.existsSync(dir)) {
        process.env.DB_PATH = path.join(dir, 'deluxe.db');
        console.log('[storage] persistent disk detected -> data stored at ' + process.env.DB_PATH);
        break;
      }
    } catch (_) { /* ignore and fall back */ }
  }
  if (!process.env.DB_PATH) console.log('[storage] no persistent disk found - using in-project ./data (data resets on restart)');
}

const crypto = require('crypto');
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');

const { findUser, updateUserPassword, listUsers, createUser, deleteUser, countAdmins, getState, saveState, logActivity, getActivity, recordAlertSent, getAlertStatus, setSecret, getSecret, hasSecret, deleteSecret } = require('./db');
const { extractFields, extractServiceCard, extractEmiratesId } = require('./extract');
const { diagnosePanel } = require('./diagnose');
const { sendWhatsApp } = require('./whatsapp');
const { sendEmail, isConfigured: emailConfigured } = require('./email');
const { computeAlerts, buildMessage, buildHtml } = require('./alerts');
const createOpsRouter = require('./ops');
const positions = require('./positions');
const netsonic = require('./netsonic');
const oversee = require('./oversee');
// Oversee reads its login from the encrypted secure-settings store (entered in
// the portal) first, then OVERSEE_USER/OVERSEE_PASS env vars.
oversee.configure({ getCred: (key) => getSecret(key) });
const serviceLog = require('./service');
const overrides = require('./overrides');
const schedule = require('./schedule');
const spares = require('./spares');
const sites = require('./sites');
const recovery = require('./recovery');
const drivers = require('./drivers');
const hire = require('./hire');
const serviceAlert = require('./service-alert');
const breakdowns = require('./breakdowns');
const timesheet = require('./timesheet');
const weather = require('./weather');
const monthlyProfit = require('./monthly-profit');
const news = require('./news');
const gensheet = require('./gensheet');
const gensets = require('./gensets');
const repairdiv = require('./repairdiv');
const amc = require('./amc');
const reminders = require('./reminders');
const preventive = require('./preventive');
const leads = require('./leads');
const rentals = require('./rentals');
const lpo = require('./lpo');
const costs = require('./costs');
const income = require('./income');
const enquiries = require('./enquiries');
const technicians = require('./technicians');
const jobs = require('./jobs');
const push = require('./push');
const techalert = require('./techalert');
const storekeepers = require('./storekeepers');
const stock = require('./stock');
const procurers = require('./procurers');
const procurement = require('./procurement');
const repairs = require('./repairs');
const delivery = require('./delivery');
const returnNote = require('./returnnote');
const specs = require('./specs');
const directory = require('./directory');
const contracts = require('./contracts');
const outreach = require('./outreach');
const fuel = require('./fuel');
const dataflags = require('./dataflags');

const fs = require('fs');
// Uploaded PDFs are stored on the persistent disk next to the database, keyed
// by a random id that the LPO/invoice record references.
const DATA_DIR = path.dirname(process.env.DB_PATH || path.join(__dirname, '..', 'data', 'deluxe.db'));
const ATTACH_DIR = path.join(DATA_DIR, 'attachments');
try { fs.mkdirSync(ATTACH_DIR, { recursive: true }); } catch (e) { /* created on first write */ }

// --- Storage durability check ------------------------------------------------
// Everything the office enters (service logs, on/off-hire, delivery notes,
// rentals, spares, schedule, sites, uploaded files and the SQLite DB) is written
// under DATA_DIR. On Render a web service's ordinary filesystem is EPHEMERAL: it
// is wiped on every deploy and every restart. Data only survives if DATA_DIR
// points at a mounted persistent disk - which is exactly what setting DB_PATH to
// a path on that disk does. If DB_PATH is unset we are almost certainly writing
// to ephemeral storage, which is the usual cause of "my data disappeared after a
// deploy", so warn loudly and expose the status on /api/health so it can be
// verified after the disk is added. See STORAGE.md.
const STORAGE_PERSISTENT = !!process.env.DB_PATH;
if (!STORAGE_PERSISTENT) {
  console.warn('*****************************************************************');
  console.warn('[STORAGE] DB_PATH is NOT set - data is being written to a folder');
  console.warn('[STORAGE] inside the app (' + DATA_DIR + ').');
  console.warn('[STORAGE] On Render that folder is EPHEMERAL and is WIPED on every');
  console.warn('[STORAGE] deploy and restart, so everything entered in the portal');
  console.warn('[STORAGE] will be LOST. Add a persistent disk and set DB_PATH to a');
  console.warn('[STORAGE] path on it. Steps: see STORAGE.md.');
  console.warn('*****************************************************************');
} else {
  console.log('[STORAGE] Persistent storage enabled (DB_PATH set): ' + DATA_DIR);
}
// Write test: most stores save quietly and ignore write errors, so an entry can
// look saved while nothing reaches the disk. Prove the folder is writable at
// boot, log it loudly if not, and expose the result on /api/health.
const STORAGE_WRITABLE = (() => {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const probe = path.join(DATA_DIR, '.write-test');
    fs.writeFileSync(probe, new Date().toISOString());
    fs.unlinkSync(probe);
    console.log('[STORAGE] Write test passed: ' + DATA_DIR);
    return true;
  } catch (e) {
    console.error('[STORAGE] WRITE TEST FAILED in ' + DATA_DIR + ': ' + (e && e.message) + ' - entries will NOT be saved.');
    return false;
  }
})();

// One-time import of the full fleet's service data from the final asset list.
// Guarded by a marker file per version, so it's safe to leave wired in across
// deploys/restarts; a new version cleanly rebuilds the seeded generators.
try {
  const seedPath = path.join(__dirname, 'seed', 'fleet-service.json');
  if (fs.existsSync(seedPath)) {
    const seed = JSON.parse(fs.readFileSync(seedPath, 'utf8'));
    const r = serviceLog.applySeed(seed, 'fleet-asset-list-2026-12-15-r425');
    if (r && r.applied) console.log('[seed] imported ' + r.applied + ' generator service records');
  }
} catch (e) { console.warn('[seed] service import skipped:', e && e.message); }

// 15/12 services entered by the office: DG-481 (350 h) and DG-471 (450 h). One-time.
try {
  const r = serviceLog.applyManualEntries([
    { dg: "DG-481", date: "2026-12-15", hours: 24562, nextService: 24912, interval: 350, technician: "Jayraj & Imran",
      checks: { oil: true, oilFilter: true, fuelFilter: true, airFilter: false },
      notes: "Serviced 15/12/2026 at 24562h. Next service 24912h (+350). Air filter not recorded - check." },
    { dg: "DG-471", date: "2026-12-15", hours: 32819, nextService: 33269, interval: 450, technician: "Jayraj & Imran",
      checks: { oil: true, oilFilter: true, fuelFilter: true, airFilter: false },
      notes: "Serviced 15/12/2026 at 32819h. Next service 33269h (+450). AIR FILTER NOT DONE - pending." },
  ], "manual-services-2026-12-15-dg481-dg471");
  if (r && r.applied) console.log("[seed] logged " + r.applied + " services for DG-481 / DG-471 (15/12)");
} catch (e) { console.warn("[seed] manual services skipped:", e && e.message); }

// One-time import of on-hire/off-hire status from the final asset list:
// everything not "ON HIRE" (in the workshop/yard/repair) starts off-hire so its
// service is paused. Runs once per version.
try {
  const hireSeedPath = path.join(__dirname, 'seed', 'fleet-hire.json');
  if (fs.existsSync(hireSeedPath)) {
    const hs = JSON.parse(fs.readFileSync(hireSeedPath, 'utf8'));
    const r = hire.applySeed(hs, 'fleet-hire-2026-12-02-dg861offhire');
    if (r && r.applied) console.log('[seed] set ' + r.applied + ' generators off-hire');
  }
} catch (e) { console.warn('[seed] hire import skipped:', e && e.message); }

// Tally "Machinery wise Income & Expense" (ISSUE lines, 01/01/2025-14/12/2026):
// each generator's parts/service costs, so every genset history page shows them.
// Runs once (version marker in costs-seed.json).
try {
  const ledgerPath = path.join(__dirname, 'seed', 'ledger-issues-2026-12-14.txt');
  if (fs.existsSync(ledgerPath)) {
    const recs = costs.parseLedgerText(fs.readFileSync(ledgerPath, 'utf8'), 'tally-2026-12-14');
    const r = costs.applySeed(recs, 'tally-issues-2026-12-14');
    if (r && r.applied) console.log('[seed] imported ' + r.applied + ' Tally cost lines');
  }
} catch (e) { console.warn('[seed] tally cost import skipped:', e && e.message); }

// Tally hire INVOICES per generator (income history on each genset page; not in the P&L).
try {
  const invPath = path.join(__dirname, 'seed', 'hire-invoices-2026-12-14.txt');
  if (fs.existsSync(invPath)) {
    const recs = income.parseInvoiceText(fs.readFileSync(invPath, 'utf8'), 'tally-invoices-2026-12-14');
    const r = income.applySeed(recs, 'tally-invoices-2026-12-14');
    if (r && r.applied) console.log('[seed] imported ' + r.applied + ' Tally hire invoices');
  }
} catch (e) { console.warn('[seed] tally invoice import skipped:', e && e.message); }

// 16/12: three new yard assets (DG-566 250 kVA, DG-567 150 kVA, DG-568 60 kVA). Not on hire yet.
try {
  const h6 = hire.applySeed([
    { dg: "DG-566", offHire: true, since: "2026-12-16", note: "New asset in yard (16/12) - 250 kVA, not yet on hire" },
    { dg: "DG-567", offHire: true, since: "2026-12-16", note: "New asset in yard (16/12) - 150 kVA, not yet on hire" },
    { dg: "DG-568", offHire: true, since: "2026-12-16", note: "New asset in yard (16/12) - 60 kVA, not yet on hire" },
  ], "new-assets-2026-12-16");
  if (h6 && h6.applied) console.log("[seed] 3 new yard assets set off-hire (DG-566/567/568)");
} catch (e) { console.warn("[seed] new-assets hire seed skipped:", e && e.message); }

// 16/12: DG-548 back on hire (customer to confirm) at the Liwa site, with its accessories
// recorded on a delivery note: 4 heavy single-core cables and diesel tank DD-818. One-time.
try {
  const h7 = hire.applySeed([
    { dg: "DG-548", offHire: false, since: "2026-12-16", note: "On hire 16/12/2026 - customer to confirm (Liwa site)" },
  ], "dg548-on-hire-2026-12-16");
  if (h7 && h7.applied) console.log("[seed] DG-548 set on hire (16/12)");
  const already = delivery.getAll().some((x) => x.dg === "DG-548" && x.date === "2026-12-16" && String(x.notes || "").includes("one-time 16/12"));
  if (!already) {
    delivery.create({
      dg: "DG-548", kind: "on-hire", date: "2026-12-16", kva: "100", brand: "CATERPILLAR",
      site: "Liwa, Etihad Rail site (GPS 23.120219, 53.818825) - per contract",
      customer: "", notes: "one-time 16/12 - customer name to confirm",
      accessories: [
        { item: "Heavy single-core cable", qty: 4 },
        { item: "Diesel tank DD-818", qty: 1 },
      ],
    });
    console.log("[seed] DG-548 on-hire delivery note created (16/12)");
  }
} catch (e) { console.warn("[seed] DG-548 on-hire skipped:", e && e.message); }

// Targeted on/off-hire updates (05/12, ops-head): DG-871 & DG-837 on hire to MAG
// Events (Liwa), DG-850 on hire to Motherson (KIZAD), DG-553 returned to yard.
// Only touches these DGs; everything else keeps its current status.
try {
  const h2 = hire.applySeed([
    { dg: 'DG-871', offHire: false, note: 'On hire - MAG Events, Liwa (05/12/2026)' },
    { dg: 'DG-837', offHire: false, note: 'On hire - MAG Events, Liwa (05/12/2026)' },
    { dg: 'DG-850', offHire: false, note: 'On hire - Motherson, KIZAD (05/12/2026)' },
    { dg: 'DG-553', offHire: true, note: 'Returned to yard (05/12/2026)' },
  ], 'hire-update-2026-12-05-mag-motherson-553yard');
  if (h2 && h2.applied) console.log('[seed] hire status updated (05/12): ' + h2.applied + ' unit(s)');
} catch (e) { console.warn('[seed] hire update 05/12 skipped:', e && e.message); }

// Correction: the MAG Events (Liwa) unit is DG-834, not DG-837 — put DG-834 on
// hire and DG-837 back in the yard (off-hire).
try {
  const h3 = hire.applySeed([
    { dg: 'DG-834', offHire: false, note: 'On hire - MAG Events, Liwa (05/12/2026)' },
    { dg: 'DG-837', offHire: true, note: 'Back in yard - correction (MAG Events was DG-834)' },
  ], 'hire-fix-2026-12-05-834not837');
  if (h3 && h3.applied) console.log('[seed] hire correction 834-not-837: ' + h3.applied + ' unit(s)');
  const h4 = hire.applySeed([
    { dg: 'DG-494', offHire: true, note: 'Off-hired 05/12/2026 - returned to yard (ex KAT, Dubai Al Jadaf)' },
  ], 'hire-2026-12-07-dg494yard');
  if (h4 && h4.applied) console.log('[seed] DG-494 off-hire (to yard): ' + h4.applied + ' unit(s)');
  // 09/12: DG-847, DG-494 & DG-824 all on hire to MAG Events, Liwa (same site as
  // DG-871/DG-834). Serviced at the yard before dispatch. Re-hires DG-494 out of
  // the yard.
  const h5 = hire.applySeed([
    { dg: 'DG-847', offHire: false, note: 'On hire - MAG Events, Liwa (09/12/2026). Serviced before dispatch.' },
    { dg: 'DG-494', offHire: false, note: 'On hire - MAG Events, Liwa (09/12/2026). Serviced before dispatch.' },
    { dg: 'DG-824', offHire: false, note: 'On hire - MAG Events, Liwa (09/12/2026). Serviced before dispatch.' },
  ], 'hire-2026-12-09-mag-liwa-847-494-824');
  if (h5 && h5.applied) console.log('[seed] MAG Events Liwa on-hire (09/12): ' + h5.applied + ' unit(s)');
  // 10/12: cross-hire RSG-39 off-hired (returned to Red Square); our own
  // freshly-overhauled DG-547 deployed to the same site (Motor Way, ICAD III).
  const h6 = hire.applySeed([
    { dg: 'RSG-39', offHire: true, note: 'Off-hired 10/12/2026 - cross-hire returned to Red Square; replaced by DG-547.' },
    { dg: 'DG-547', offHire: false, note: 'On hire - Motor Way, ICAD III (10/12/2026). Freshly overhauled; replaced cross-hire RSG-39.' },
  ], 'hire-2026-12-10-rsg39off-dg547on-icad');
  if (h6 && h6.applied) console.log('[seed] RSG-39 off / DG-547 on at ICAD III (10/12): ' + h6.applied + ' unit(s)');
  // 12/12: DG-563 deployed to MAG Events (Liwa) replacing DG-834 (DG-834 back
  // to yard). DG-822 off-hired from City Const (Al Faya) - NOT yet collected.
  const h7 = hire.applySeed([
    { dg: 'DG-563', offHire: false, note: 'On hire - MAG Events, Liwa (12/12/2026). Replaced DG-834.' },
    { dg: 'DG-834', offHire: true, note: 'Off-hired 12/12/2026 - replaced by DG-563; returned to yard.' },
    { dg: 'DG-822', offHire: true, note: 'Off-hired 12/12/2026 - City Const, Al Faya. NOT yet collected (pending collection to yard).' },
  ], 'hire-2026-12-12-dg563-834-822');
  if (h7 && h7.applied) console.log('[seed] 12/12 hire moves (563/834/822): ' + h7.applied + ' unit(s)');
  // 12/12: DG-553 (100 kVA Weichai) on-hire to Gulf Contracting & Landscaping,
  // Khalifa City SE45 04 (DN DEL1-000279). Flips its 05/12 yard off-hire back on.
  const h8 = hire.applySeed([
    { dg: 'DG-553', offHire: false, note: 'On hire 12/12/2026 - Gulf Contracting & Landscaping, Khalifa City SE45 04 (DN DEL1-000279).' },
  ], 'hire-2026-12-12-dg553-gulf-contracting');
  if (h8 && h8.applied) console.log('[seed] 12/12 DG-553 on-hire Gulf Contracting: ' + h8.applied + ' unit(s)');
  // 15/12: DG-802 on hire at MAG Events (Madinat Zayed, same spot as DG-867); DG-839 back to yard.
  const h11 = hire.applySeed([
    { dg: 'DG-802', offHire: false, note: 'On hire 15/12/2026 - MAG Events Abu Dhabi, Madinat Zayed Shopping Centre (replaced DG-839).' },
    { dg: 'DG-839', offHire: true, note: 'In yard 15/12/2026 - replaced by DG-802; repair pending (cylinder head / compressor / radiator).' },
  ], 'hire-2026-12-15-dg802-magevents-839yard');
  if (h11 && h11.applied) console.log('[seed] 15/12 DG-802 on MAG Events / DG-839 yard: ' + h11.applied + ' unit(s)');
  // 14/12: DG-554 off-hired (ALNAWARS) - reached yard. DG-555 off-hired, replaced by
  // DG-822 which goes on hire at Hydro Power, Al Nabbagh 3, Al Ain.
  const h10 = hire.applySeed([
    { dg: 'DG-554', offHire: true, note: 'Off-hired 14/12/2026 - ex ALNAWARS; reached yard.' },
    { dg: 'DG-555', offHire: true, note: 'Off-hired 14/12/2026 - replaced by DG-822; pending collection at Al Ain.' },
    { dg: 'DG-822', offHire: false, note: 'On hire 14/12/2026 - Hydro Power, Al Nabbagh 3, Al Ain (replaced DG-555).' },
  ], 'hire-2026-12-14-dg554-555-822');
  if (h10 && h10.applied) console.log('[seed] 14/12 DG-554 yard / DG-555 off / DG-822 on: ' + h10.applied + ' unit(s)');
  // 13/12: DG-548 off-hired from Six Sigma (Jubail Island) - returned to yard.
  const h9 = hire.applySeed([
    { dg: 'DG-548', offHire: true, note: 'Off-hired 13/12/2026 - ex Six Sigma, Jubail Island; returned to yard.' },
  ], 'hire-2026-12-13-dg548-offhire');
  if (h9 && h9.applied) console.log('[seed] 13/12 DG-548 off-hire: ' + h9.applied + ' unit(s)');
} catch (e) { console.warn('[seed] hire correction skipped:', e && e.message); }

// Prune non-fleet units the office does not track. We only record DG- units, so
// any stray non-DG asset (e.g. DC-804, G-54) is removed from the service and
// hire stores on every boot. remove() is idempotent, so this guarantees they can
// never reappear from an older persisted record on the ephemeral disk.
try {
  const PRUNE = ['DC-804', 'G-54', 'DG-544', 'DG-999', 'DG-TEST',
    // Sold 03/10/2026 - removed from the fleet (map, service plan, hire).
    'DG-418', 'DG-404', 'DG-455', 'DG-483', 'DG-543', 'DG-496', 'DG-811', 'DG-452', 'DG-559', 'DG-863'];
  let pruned = 0;
  PRUNE.forEach((dg) => { if (serviceLog.remove(dg)) pruned += 1; hire.remove(dg); });
  if (pruned) console.log('[prune] removed ' + pruned + ' non-DG unit(s) from the service store');
} catch (e) { console.warn('[prune] skipped:', e && e.message); }

// One-time import of known data flags (cross-check findings to resolve) into
// the in-app notification list. Idempotent per version and never wipes flags
// already resolved in the app. See server/dataflags.js.
try {
  const flagSeedPath = path.join(__dirname, 'seed', 'fleet-dataflags.json');
  if (fs.existsSync(flagSeedPath)) {
    const fseed = JSON.parse(fs.readFileSync(flagSeedPath, 'utf8'));
    const r = dataflags.applySeed(fseed, 'fleet-dataflags-2026-10-14-dg812leak');
    if (r && r.applied) console.log('[seed] added ' + r.applied + ' data flags to resolve');
  }
} catch (e) { console.warn('[seed] data-flags import skipped:', e && e.message); }

// One-time import of office-known spare-part requests (e.g. a filter a service
// card recorded as not fitted) so they show on the parts list after a deploy.
try {
  const spareSeedPath = path.join(__dirname, 'seed', 'fleet-spares.json');
  if (fs.existsSync(spareSeedPath)) {
    const sseed = JSON.parse(fs.readFileSync(spareSeedPath, 'utf8'));
    const r = spares.applySeed(sseed, 'fleet-spares-2026-10-14-dg812');
    if (r && r.applied) console.log('[seed] added ' + r.applied + ' spare-part requests');
  }
} catch (e) { console.warn('[seed] spares import skipped:', e && e.message); }

// One-time import of known filter part numbers (from the daily store issue
// register) so the Parts & Oil page shows the right oil/fuel/air filter master
// numbers per generator. Only fills blank fields; never overwrites office edits.
try {
  const filterSeedPath = path.join(__dirname, 'seed', 'filter-parts.json');
  if (fs.existsSync(filterSeedPath)) {
    const fp = JSON.parse(fs.readFileSync(filterSeedPath, 'utf8'));
    const r = specs.applySeed(fp, 'filter-parts-2026-11-21');
    if (r && r.applied) console.log('[seed] filled filter part numbers for ' + r.applied + ' generators');
  }
} catch (e) { console.warn('[seed] filter-parts import skipped:', e && e.message); }

// Breakdown log wiped clean at the Operations Head's request (26/09). The full
// history - seeded reports, prunes, and confirmed-fixed resolutions - is cleared
// once on boot and stays cleared across deploys (the seed file is emptied so
// nothing is re-imported). Any NEW breakdown logged from the app afterwards
// persists as normal.
try {
  const r = breakdowns.wipeOnce('fleet-breakdowns-wipe-2026-09-26');
  if (r && r.cleared) console.log('[breakdowns] wiped ' + r.cleared + ' breakdown(s) - history cleared at ops-head request');
} catch (e) { console.warn('[breakdowns] wipe skipped:', e && e.message); }

// One-time import of reminders / follow-ups (dated nudges the office wants
// surfaced in the app). Runs once per version, de-duplicated by seedKey.
try {
  const rmSeedPath = path.join(__dirname, 'seed', 'fleet-reminders.json');
  if (fs.existsSync(rmSeedPath)) {
    const rseed = JSON.parse(fs.readFileSync(rmSeedPath, 'utf8'));
    const r = reminders.applySeed(rseed, 'fleet-reminders-2026-11-20b-rsg39');
    if (r && r.applied) console.log('[seed] added ' + r.applied + ' reminder(s)');
  }
} catch (e) { console.warn('[seed] reminders import skipped:', e && e.message); }

// Office asked to clear ALL reminders. One-time wipe (runs once per version key,
// recorded in the reminders seed marker) so new reminders added later survive.
try {
  const w = reminders.clearAll('reminders-wipe-2026-10-27-all');
  if (w && w.cleared) console.log('[reminders] cleared all ' + w.cleared + ' reminder(s) on request');
} catch (e) { console.warn('[reminders] wipe skipped:', e && e.message); }

// Remove superseded reminder seeds (e.g. the DG-476 note before the customer
// contact number was added). Idempotent, by stable seedKey.
try {
  const PRUNE_RM = ['DG-476-crosscheck-2026-09-19', 'hydropower-deliver-2026-09-19', 'delcotech-40kva-ready-2026-09-19', 'DG-430-hire-details-2026-09-21', 'motherson-gatepass-2026-09-25', 'DG-868-arrival-to-yard-2026-09-23', 'DG-537-overdue-breakdown-replace-2026-09-25', 'DG-473-14day-cycle-2026-10-08', 'DG-849-temp-sensor-2026-09-27', 'DG-501-heavy-use-2026-10-07', 'DG-834-offhire-contract-end-2026-09-28', 'DG-470-collect-offhire-2026-09-30', 'DG-538-collect-offhire-2026-09-30', 'DG-842-collect-offhire-2026-09-30', 'DG-549-speak-customer-usage-2026-09-24', 'DG-459-offhire-2026-10-07', 'DG-459-collect-offhire-2026-10-09', 'DG-476-crosscheck-2026-09-19-v2', 'DG-812-14day-cycle-2026-09-26', 'DG-494-24h-service-2026-10-06',
    // DG-508 gasket pulled-forward RED nudge - cleared to the normal 33559h/22-10 schedule (gasket now fitted at that regular service).
    'DG-508-gasket-seal-before-service-2026-10-09',
    // DG-564 first running-in service done 15/10 @83h - reminder no longer needed.
    'DG-564-first-service-50h-2026-10-14'];
  let removed = 0;
  reminders.getAll().forEach((r) => {
    if (r && r.seedKey && PRUNE_RM.indexOf(r.seedKey) !== -1) { reminders.remove(r.id); removed += 1; }
  });
  if (removed) console.log('[prune] removed ' + removed + ' superseded reminder(s)');
} catch (e) { console.warn('[prune] reminders skipped:', e && e.message); }

// One-time clear of stale manual map overrides that would otherwise shadow a
// newer seed deployment. Example: DG-844 was moved from the yard to Six Sigma,
// but an old "WORK SHOP / YARD" override (saved while it sat in the yard) kept
// masking the new customer/location on the map (mergeOverrides applies an
// override's customer/location unconditionally). Clearing the override lets the
// fresh embedded fleet data show. Version-gated so it runs ONCE and never wipes
// a legitimate office edit made later; add a new version string to clear more.
try {
  const OV_CLEAR = ['DG-844', 'DG-459', 'DG-815', 'DG-842', 'DG-507', 'DG-856', 'DG-535', 'DG-476', 'DG-470', 'DG-36', 'DG-457', 'DG-553', 'DG-861', 'DG-843'];
  const OV_CLEAR_VERSION = 'ov-clear-2026-12-02c-dg861';
  const ovMarkerFile = path.join(DATA_DIR, 'override-clear.json');
  let ovApplied = {};
  try { if (fs.existsSync(ovMarkerFile)) ovApplied = JSON.parse(fs.readFileSync(ovMarkerFile, 'utf8')) || {}; } catch (_) { ovApplied = {}; }
  if (!ovApplied[OV_CLEAR_VERSION]) {
    let cleared = 0;
    OV_CLEAR.forEach((dg) => { try { if (overrides.clear(dg)) cleared += 1; } catch (_) { /* skip */ } });
    ovApplied[OV_CLEAR_VERSION] = { at: new Date().toISOString(), count: cleared, dgs: OV_CLEAR };
    try { if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true }); fs.writeFileSync(ovMarkerFile, JSON.stringify(ovApplied, null, 2)); } catch (_) { /* best-effort */ }
    if (cleared) console.log('[prune] cleared ' + cleared + ' stale map override(s): ' + OV_CLEAR.join(', '));
  }
} catch (e) { console.warn('[override-clear] skipped:', e && e.message); }

// DG-508 gasket leak: the office cleared it from the pulled-forward RED "service
// now" state back to the NORMAL 450h schedule (33559h / 22-10). The service
// record replaces on the seed version bump, but the data-flag and spare note
// were seeded once and only ever add by key, so clear/refresh them in place on
// the live, persistent disk. Idempotent - resolveKeys only touches an OPEN flag
// and setByKey is a no-op if the part is gone, so this is safe to leave wired in.
try {
  const n = dataflags.resolveKeys(['DG-508|other'],
    'Cleared to the normal 450h schedule (33559h / 22-10). Gasket + oil seal to be fitted at that regular service - see spare-part list.');
  if (n) console.log('[dg-508] resolved ' + n + ' RED gasket flag(s) - back to normal schedule');
  spares.setByKey('DG-508', 'Head gasket + oil seal (leak)', {
    status: 'Needed',
    notes: 'Gasket leak seen at 33451h (7092 starts). Procure the head gasket + oil seal and fit them during the next REGULAR service (normal 450h schedule: 33559h / 22-10-2026). No longer pulled forward / RED. 250 kVA Kirloskar Green, TROJAN, AL BAHYAH.',
  });
} catch (e) { console.warn('[dg-508] gasket clear skipped:', e && e.message); }

// DG-564: the RED "FIRST running-in service CRITICAL" flag/reminder are done -
// the running-in service was completed 15/10 @ 83h. Clear the live flag (seed
// entries removed too). Idempotent - only resolves an OPEN flag.
try {
  const n = dataflags.resolveKeys(['DG-564|other'], 'First running-in service completed 15/10/2026 @ 83h (oil + oil filter). On the normal 350h schedule now - next 433h.');
  if (n) console.log('[dg-564] resolved ' + n + ' RED first-service flag(s) - running-in done');
} catch (e) { console.warn('[dg-564] flag clear skipped:', e && e.message); }

// One-time import of rental contracts (monthly rate + customer per generator)
// from the fleet's rate data, so the income tracker and dashboard show the real
// monthly income instead of zero. On/off-hire status still decides earning vs
// idle at read time. Runs once per version.
try {
  const rentalSeedPath = path.join(__dirname, 'seed', 'fleet-rentals.json');
  if (fs.existsSync(rentalSeedPath)) {
    const rs = JSON.parse(fs.readFileSync(rentalSeedPath, 'utf8'));
    const r = rentals.applySeed(rs, 'fleet-rentals-2026-12-01-dg843mag');
    if (r && r.applied) console.log('[seed] imported ' + r.applied + ' rental contracts');
  }
} catch (e) { console.warn('[seed] rentals import skipped:', e && e.message); }

// Targeted rental updates (ops-head): record new hires without re-importing the
// whole rental list. applySeed only rebuilds the DGs named here, so live edits to
// every other unit are left untouched. Rate left 0 - office to fill the rate.
try {
  const r2 = rentals.applySeed([
    { dg: 'DG-561', customer: 'BRIGHT ACCORD GENERAL CONTRACTING LLC', rate: 0, startDate: '2026-10-28', notes: 'Per Day 9,000 AED. LPO 00026116 (21/10/2026). HC HPP1-000258. Site M-37, Muroor, Abu Dhabi. Credit 90 days. (Rate kept out of monthly income total - per-day basis.)' },
    { dg: 'DG-430', customer: 'HYDRO POWER', rate: 0, startDate: '' },
  ], 'rentals-add-2026-12-12-561-430');
  if (r2 && r2.applied) console.log('[seed] rental hires updated: ' + r2.applied + ' unit(s)');
} catch (e) { console.warn('[seed] rental hires update skipped:', e && e.message); }

// More targeted hires (05/12): DG-871 & DG-837 to MAG Events (Liwa), DG-850 to
// Motherson (KIZAD). Rate left 0 for the office to fill.
try {
  const r3 = rentals.applySeed([
    { dg: 'DG-871', customer: 'MAG EVENTS', rate: 0, startDate: '' },
    { dg: 'DG-834', customer: 'MAG EVENTS', rate: 0, startDate: '' },
    { dg: 'DG-850', customer: 'MOTHERSON', rate: 0, startDate: '' },
  ], 'rentals-add-2026-12-05b-871-834-850');
  if (r3 && r3.applied) console.log('[seed] rental hires updated (05/12): ' + r3.applied + ' unit(s)');
  // Correction: the MAG Events unit is DG-834, not DG-837. Remove DG-837's
  // rental once (it was added by mistake). Guarded by a one-time marker.
  try {
    const dataDir = path.dirname(process.env.DB_PATH || path.join(__dirname, '..', 'data', 'deluxe.db'));
    const mk = path.join(dataDir, 'rentals-fix-837.json');
    if (!fs.existsSync(mk)) {
      rentals.remove('DG-837');
      if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });
      fs.writeFileSync(mk, JSON.stringify({ at: new Date().toISOString(), removed: 'DG-837' }));
      console.log('[seed] corrected: removed DG-837 rental (MAG Events was DG-834)');
    }
  } catch (e) { console.warn('[seed] DG-837 rental fix skipped:', e && e.message); }
} catch (e) { console.warn('[seed] rental hires 05/12 skipped:', e && e.message); }

// Pre-flag the portal customers' units (e.g. Trojan) in the LPO tracker so the
// office just fills the PO number - customer + upload portal are seeded. Only
// fills empty fields, so office edits are never overwritten.
try {
  const lpoSeedPath = path.join(__dirname, 'seed', 'fleet-lpo.json');
  if (fs.existsSync(lpoSeedPath)) {
    const ls = JSON.parse(fs.readFileSync(lpoSeedPath, 'utf8'));
    const r = lpo.applySeed(ls, 'fleet-lpo-2026-09-27a');
    if (r && r.applied) console.log('[seed] seeded ' + r.applied + ' LPO/billing records');
  }
} catch (e) { console.warn('[seed] lpo import skipped:', e && e.message); }

const app = express();
const PORT = process.env.PORT || 3000;

// Gzip every response. The map and dashboard HTML are large (fleet.html is
// ~460 KB of inline data + script); gzip shrinks that ~6x so the page fully
// downloads - and its closing <script> actually runs - even on a very slow
// site connection (the cause of the map page loading its header but never its
// map). Registered first so it also compresses static files. Wrapped in a
// try/catch so a missing dependency degrades to uncompressed, never a crash.
try {
  const compression = require('compression');
  app.use(compression());
  console.log('[http] gzip compression enabled');
} catch (e) {
  console.warn('[http] compression unavailable - serving uncompressed:', e.message);
}
// JWT signing secret. It MUST come from the environment - the old hardcoded
// fallback was public in the repo, so anyone could forge admin tokens. If it's
// missing (or still the placeholder), generate a strong random secret at
// startup and warn loudly. That closes the forgery hole; the trade-off is that
// tokens don't survive a restart until a stable JWT_SECRET is set in the env.
let JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET || JWT_SECRET === 'CHANGE_THIS_SECRET_BEFORE_DEPLOYING') {
  JWT_SECRET = crypto.randomBytes(48).toString('hex');
  console.warn('[SECURITY] JWT_SECRET is not set (or is the placeholder). Generated a random secret for this run. ' +
    'Set a strong JWT_SECRET environment variable so login sessions survive restarts and cannot be forged.');
}

// Global sign-out lever. Every portal and fleet login token is signed with the
// secret PLUS this salt, so bumping the salt (or setting SESSION_SALT in the
// env to a new value) instantly invalidates ALL existing sessions and forces
// everyone to sign in again on the next deploy. Bumped 2026-10-07 to sign all
// current logins out at the owner's request.
const SESSION_SALT = (process.env.SESSION_SALT || '2026-11-17-signout-2').trim();
JWT_SECRET = JWT_SECRET + '|' + SESSION_SALT;

const VALID_COMPANIES = ['energy', 'heavy'];

// ---------- Login OTP (email one-time code) ----------
// When turned on, a correct username+password does NOT log you in directly:
// the server emails a 6-digit code to a fixed address (sales@deluxehe.com by
// default) and the login is only completed once that code is entered. This is
// a second factor on top of the password.
//
// FAIL-SAFE BY DESIGN - it can never lock you out:
//   * It is OFF unless LOGIN_OTP is explicitly enabled AND email (SMTP) is
//     configured. Deploying this code changes nothing until you opt in.
//   * To turn it on in Render: set SMTP_HOST/SMTP_USER/SMTP_PASS (so mail can
//     be sent) and LOGIN_OTP=on. Optionally LOGIN_OTP_EMAIL to change the
//     address the codes go to.
//   * To turn it off again (e.g. if email ever fails): remove LOGIN_OTP.
const OTP_EMAIL = (process.env.LOGIN_OTP_EMAIL || 'sales@deluxehe.com').trim();
const OTP_FLAG_ON = /^(1|true|on|yes)$/i.test(String(process.env.LOGIN_OTP || '').trim());
function loginOtpActive() { return OTP_FLAG_ON && emailConfigured(); }
const OTP_TTL_MS = 10 * 60 * 1000;   // a code is valid for 10 minutes
const OTP_MAX_ATTEMPTS = 5;          // wrong-code tries before the pending login is void
const loginOtps = new Map();         // pendingId -> { username, isAdmin, codeHash, expires, attempts }
function pruneOtps() { const now = Date.now(); for (const [k, v] of loginOtps) { if (v.expires < now) loginOtps.delete(k); } }
function hashCode(code) { return crypto.createHash('sha256').update(String(code)).digest('hex'); }
function maskEmail(e) { const m = String(e).match(/^(.)(.*)(@.*)$/); return m ? (m[1] + '***' + m[3]) : e; }

// Render (and most PaaS hosts) terminate TLS at a proxy and forward the real
// client IP in X-Forwarded-For. Trust the first proxy hop so req.ip reflects
// the actual visitor - required for the login rate limiter below to work per
// user instead of lumping everyone under the proxy's IP.
app.set('trust proxy', 1);

// Security headers via Helmet (HSTS, X-Content-Type-Options, frameguard, etc).
// Content-Security-Policy. The single inline <script> in index.html is allowed
// by its SHA-256 hash (INLINE_SCRIPT_HASH) rather than 'unsafe-inline', so the
// policy still blocks any injected script. A static hash (not a per-request
// nonce) is used deliberately: the service worker caches the HTML, and a hash
// stays valid across cached loads. Inline style= attributes remain allowed via
// style-src 'unsafe-inline' (low XSS risk, and there are ~100 of them).
// NOTE: if the inline <script> in public/index.html changes, recompute this
// hash (npm run csp-hash) or the page's own script will be blocked.
const INLINE_SCRIPT_HASH = "'sha256-NgTb4eEcauDnxV7CPHKAYywuGr/SMZiJmNcWQcFx5vY='";
app.use(helmet({
  contentSecurityPolicy: {
    useDefaults: true,
    directives: {
      scriptSrc: ["'self'", INLINE_SCRIPT_HASH, 'https://cdn.jsdelivr.net'],
      styleSrc: ["'self'", "'unsafe-inline'", 'https://cdn.jsdelivr.net'],
      imgSrc: ["'self'", 'data:'],
      fontSrc: ["'self'", 'data:'],
      connectSrc: ["'self'", 'https://api.emailjs.com'],
      workerSrc: ["'self'"],
      manifestSrc: ["'self'"],
      frameAncestors: ["'none'"]
    }
  }
}));

// CORS: only allow the deployed frontend origin (and localhost for dev).
// Configurable via ALLOWED_ORIGINS (comma-separated). Requests with no Origin
// header - same-origin browser calls, curl, health checks - are allowed.
const ALLOWED_ORIGINS = (
  process.env.ALLOWED_ORIGINS ||
  'https://deluxe-group-portal.onrender.com,http://localhost:3000'
).split(',').map((o) => o.trim()).filter(Boolean);
app.use(cors({
  origin(origin, cb) {
    if (!origin || ALLOWED_ORIGINS.includes(origin)) return cb(null, true);
    return cb(new Error('Not allowed by CORS'));
  }
}));

app.use(express.json({ limit: '5mb' })); // company state blobs can be a few hundred KB with lots of records

// Throttle login attempts to slow brute-force / credential-stuffing: at most
// 10 attempts per IP per 15-minute window. Applied only to /api/login below.
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many login attempts. Please try again in a few minutes.' }
});

// ---------- Auth middleware ----------
function authRequired(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'Missing auth token' });
  try {
    req.user = jwt.verify(token, JWT_SECRET);
    next();
  } catch (e) {
    return res.status(401).json({ error: 'Invalid or expired token' });
  }
}

// Admin gate - checks the live is_admin flag from the DB (not the token).
function adminRequired(req, res, next) {
  const u = findUser(req.user.username);
  if (!u || !u.is_admin) return res.status(403).json({ error: 'Admin access required' });
  next();
}

function validCompany(req, res, next) {
  const company = req.params.company;
  if (!VALID_COMPANIES.includes(company)) {
    return res.status(400).json({ error: 'Unknown company workspace: ' + company });
  }
  next();
}

// ---------- Auth routes ----------
app.post('/api/login', loginLimiter, async (req, res) => {
  const { username, password } = req.body || {};
  if (!username || !password) return res.status(400).json({ error: 'Username and password required' });
  const user = findUser(username);
  if (!user || !bcrypt.compareSync(password, user.password_hash)) {
    return res.status(401).json({ error: 'Invalid username or password' });
  }

  // Password is correct. If the email OTP second factor is active, don't issue
  // a token yet - email a one-time code and return a pending login id instead.
  if (loginOtpActive()) {
    pruneOtps();
    const code = String(crypto.randomInt(100000, 1000000)); // 6 digits
    const pendingId = crypto.randomBytes(18).toString('hex');
    loginOtps.set(pendingId, {
      username, isAdmin: !!user.is_admin,
      codeHash: hashCode(code), expires: Date.now() + OTP_TTL_MS, attempts: 0,
    });
    try {
      await sendEmail({
        to: OTP_EMAIL,
        subject: 'Deluxe Portal login code: ' + code,
        text: 'Your Deluxe Group Portal login code is ' + code + '\n\n'
          + 'Requested for user "' + username + '". The code expires in 10 minutes.\n\n'
          + 'If you did NOT just try to sign in, ignore this email and change the portal password.',
        html: '<div style="font-family:Arial,sans-serif;max-width:460px;margin:auto">'
          + '<h2 style="color:#0b3d6e;margin:0 0 6px">Deluxe Group Portal</h2>'
          + '<p style="margin:0 0 14px;color:#555">Login verification code</p>'
          + '<div style="font-size:34px;font-weight:700;letter-spacing:8px;background:#f4f7fb;'
          + 'border:1px solid #cdd6e0;border-radius:10px;padding:16px;text-align:center;color:#0b3d6e">' + code + '</div>'
          + '<p style="color:#555;font-size:13px;margin:14px 0 0">Requested for user <b>' + username + '</b>. '
          + 'Expires in 10 minutes. If this was not you, ignore this email and change the portal password.</p></div>',
      });
    } catch (e) {
      loginOtps.delete(pendingId);
      console.error('[login-otp] failed to email code:', e && e.message);
      return res.status(502).json({ error: 'Could not send the login code by email. Please try again in a moment.' });
    }
    return res.json({ otpRequired: true, pendingId, sentTo: maskEmail(OTP_EMAIL) });
  }

  const token = jwt.sign({ username }, JWT_SECRET, { expiresIn: '30m' });
  // One login for everything: the same sign-in also opens the operations
  // (fleet) session, so the user is NOT asked to sign in again (nor for a
  // second OTP) when they open an ops/fleet page.
  const bridgeFleetTok = jwt.sign(fleetClaims(isEditorUser(user) ? 'editor' : 'viewer', user.username), FLEET_SECRET, { expiresIn: '30d' });
  setFleetCookie(req, res, bridgeFleetTok);
  res.json({ token, username, isAdmin: !!user.is_admin, fleetToken: bridgeFleetTok });
});

// Second step of OTP login: exchange the pending id + emailed code for a token.
app.post('/api/login/verify', loginLimiter, (req, res) => {
  const { pendingId, code } = req.body || {};
  const rec = pendingId && loginOtps.get(pendingId);
  if (!rec) return res.status(400).json({ error: 'Login session expired - please sign in again.' });
  if (rec.expires < Date.now()) { loginOtps.delete(pendingId); return res.status(400).json({ error: 'Code expired - please sign in again.' }); }
  rec.attempts += 1;
  if (rec.attempts > OTP_MAX_ATTEMPTS) { loginOtps.delete(pendingId); return res.status(429).json({ error: 'Too many wrong codes - please sign in again.' }); }
  if (hashCode(code || '') !== rec.codeHash) {
    const left = OTP_MAX_ATTEMPTS - rec.attempts + 1;
    return res.status(401).json({ error: 'Incorrect code. ' + Math.max(0, left) + ' attempt(s) left.' });
  }
  loginOtps.delete(pendingId);
  const token = jwt.sign({ username: rec.username }, JWT_SECRET, { expiresIn: '30m' });
  // One login for everything: also open the operations (fleet) session.
  const bridgeFleetTok = jwt.sign(fleetClaims(isEditorUser(findUser(rec.username)) ? 'editor' : 'viewer', rec.username), FLEET_SECRET, { expiresIn: '30d' });
  setFleetCookie(req, res, bridgeFleetTok);
  res.json({ token, username: rec.username, isAdmin: rec.isAdmin, fleetToken: bridgeFleetTok });
});

app.post('/api/change-password', authRequired, (req, res) => {
  const { currentPassword, newPassword } = req.body || {};
  if (!currentPassword || !newPassword) return res.status(400).json({ error: 'Both current and new password required' });
  if (newPassword.length < 6) return res.status(400).json({ error: 'New password must be at least 6 characters' });
  const user = findUser(req.user.username);
  if (!user || !bcrypt.compareSync(currentPassword, user.password_hash)) {
    return res.status(401).json({ error: 'Current password is incorrect' });
  }
  updateUserPassword(req.user.username, newPassword);
  res.json({ ok: true });
});

// ---------- Current user ----------
app.get('/api/me', authRequired, (req, res) => {
  const u = findUser(req.user.username);
  if (!u) return res.status(401).json({ error: 'Unknown user' });
  res.json({ username: u.username, isAdmin: !!u.is_admin });
});

// ---------- User management (admin only) ----------
app.get('/api/users', authRequired, adminRequired, (req, res) => {
  res.json(listUsers().map((u) => ({ username: u.username, isAdmin: !!u.is_admin, created_at: u.created_at })));
});

app.post('/api/users', authRequired, adminRequired, (req, res) => {
  const { username, password, isAdmin } = req.body || {};
  const uname = (username || '').trim();
  if (!uname || !password) return res.status(400).json({ error: 'Username and password are required' });
  if (!/^[a-zA-Z0-9._-]{3,32}$/.test(uname)) return res.status(400).json({ error: 'Username must be 3-32 characters: letters, numbers, . _ -' });
  if (String(password).length < 6) return res.status(400).json({ error: 'Password must be at least 6 characters' });
  if (findUser(uname)) return res.status(409).json({ error: 'That username already exists' });
  createUser(uname, password, !!isAdmin);
  res.json({ ok: true });
});

// Admin resets another user's password.
app.post('/api/users/:username/password', authRequired, adminRequired, (req, res) => {
  const target = req.params.username;
  const { newPassword } = req.body || {};
  if (!findUser(target)) return res.status(404).json({ error: 'User not found' });
  if (!newPassword || String(newPassword).length < 6) return res.status(400).json({ error: 'Password must be at least 6 characters' });
  updateUserPassword(target, newPassword);
  res.json({ ok: true });
});

app.delete('/api/users/:username', authRequired, adminRequired, (req, res) => {
  const target = req.params.username;
  const u = findUser(target);
  if (!u) return res.status(404).json({ error: 'User not found' });
  if (target === req.user.username) return res.status(400).json({ error: "You can't delete your own account" });
  if (u.is_admin && countAdmins() <= 1) return res.status(400).json({ error: "Can't delete the last remaining admin" });
  deleteUser(target);
  res.json({ ok: true });
});

// ---------- Company state routes ----------
// GET the full state blob for a company workspace
app.get('/api/state/:company', authRequired, validCompany, (req, res) => {
  const state = getState(req.params.company);
  if (!state) return res.json({ data: null, updated_at: null });
  res.json(state);
});

// PUT (replace) the full state blob for a company workspace.
// Optimistic concurrency: the client sends the `rev` it last loaded. If the
// stored rev has moved on (another device saved), respond 409 with the latest
// state so the client can re-sync instead of silently overwriting it.
app.put('/api/state/:company', authRequired, validCompany, (req, res) => {
  const { data, rev } = req.body || {};
  if (!data || typeof data !== 'object') return res.status(400).json({ error: 'Missing data payload' });
  const result = saveState(req.params.company, data, req.user.username, rev);
  if (result.conflict) {
    const current = getState(req.params.company);
    return res.status(409).json({
      error: 'conflict',
      message: 'This workspace was updated on another device since you loaded it.',
      rev: current.rev,
      updated_at: current.updated_at,
      updated_by: current.updated_by,
      data: current.data
    });
  }
  res.json({ ok: true, updated_at: result.updated_at, rev: result.rev });
});

// Lightweight activity log (who saved what, when) - useful once more than one person has access
app.get('/api/activity/:company', authRequired, validCompany, (req, res) => {
  res.json(getActivity(req.params.company, 50));
});
app.post('/api/activity/:company', authRequired, validCompany, (req, res) => {
  const { action } = req.body || {};
  logActivity(req.params.company, req.user.username, action || 'update');
  res.json({ ok: true });
});

// ---------- PDF extraction ----------
// Accepts a raw PDF (Content-Type: application/pdf), extracts LPO/invoice fields
// via the Anthropic API, and returns them for the frontend to pre-fill (never
// auto-saves). Always responds 200 with a `fields` object; on any failure the
// object is empty so the user can fill the form manually.
app.post('/api/extract/:type', authRequired, express.raw({ type: 'application/pdf', limit: '20mb' }), async (req, res) => {
  const type = req.params.type;
  if (type !== 'lpo' && type !== 'invoice') {
    return res.status(400).json({ ok: false, fields: {}, error: 'Unknown extract type: ' + type });
  }
  if (!req.body || !req.body.length) {
    return res.status(400).json({ ok: false, fields: {}, message: 'No PDF received' });
  }
  // Persist the uploaded PDF so it stays attached to the record. Keyed by a
  // random 32-hex id; failure to store must not block extraction.
  let attId = null;
  try {
    attId = crypto.randomBytes(16).toString('hex');
    fs.writeFileSync(path.join(ATTACH_DIR, attId + '.pdf'), req.body);
  } catch (e) {
    console.error('Attachment store failed:', e && e.message);
    attId = null;
  }
  try {
    const result = await extractFields(type, req.body);
    res.json(Object.assign({ attId: attId }, result));
  } catch (e) {
    console.error('PDF extraction failed:', e && e.message);
    res.json({ ok: false, fields: {}, attId: attId, message: 'Extraction failed - please enter the details manually' });
  }
});

// ---------- Service card auto-read (photo -> fields) ----------
// Accepts a raw service-card photo (Content-Type: image/*) and returns the
// fields read by Claude so the frontend can pre-fill the "Log a service" form.
// Never auto-saves - the office reviews and taps Save. Always 200 on non-fatal
// paths (empty fields => manual entry). Fleet-authenticated like the rest of the
// service API. Lights up as soon as ANTHROPIC_API_KEY is set on the server.
app.post('/api/service/extract-card', fleetProtect, express.raw({ type: ['image/*'], limit: '12mb' }), async (req, res) => {
  if (!req.body || !req.body.length) {
    return res.status(400).json({ ok: false, fields: {}, message: 'No image received' });
  }
  try {
    const mt = (req.get('content-type') || 'image/jpeg').split(';')[0].trim();
    const result = await extractServiceCard(req.body, mt);
    res.json(result);
  } catch (e) {
    console.error('Service card extraction failed:', e && e.message);
    res.json({ ok: false, fields: {}, message: 'Auto-read failed - please enter the details manually' });
  }
});

// ---------- Serve a stored PDF attachment ----------
// Streams a previously-uploaded PDF inline. The id is validated to a strict
// 32-hex pattern so it can't escape the attachments directory.
app.get('/api/attachment/:id', authRequired, (req, res) => {
  const id = req.params.id;
  if (!/^[a-f0-9]{32}$/.test(id)) return res.status(400).json({ ok: false, message: 'Invalid attachment id' });
  const file = path.join(ATTACH_DIR, id + '.pdf');
  if (!fs.existsSync(file)) return res.status(404).json({ ok: false, message: 'Attachment not found' });
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', 'inline; filename="' + id + '.pdf"');
  fs.createReadStream(file).pipe(res);
});

// ---------- Automated WhatsApp send (Twilio) ----------
// Sends a WhatsApp message via Twilio. Responds 200 in all non-fatal cases so
// the frontend can fall back to a wa.me link: { ok:false, configured:false }
// when Twilio isn't set up, or { ok:false, message } on a send error.
app.post('/api/send-wa', authRequired, async (req, res) => {
  const { to, body, contentSid, contentVariables } = req.body || {};
  if (!to) return res.status(400).json({ ok: false, message: 'Recipient number is required' });
  if (!body && !contentSid) return res.status(400).json({ ok: false, message: 'Message body or template is required' });
  try {
    const result = await sendWhatsApp({ to, body, contentSid, contentVariables });
    res.json(result);
  } catch (e) {
    console.error('WhatsApp send failed:', e && e.message);
    res.json({ ok: false, message: (e && e.message) || 'WhatsApp send failed' });
  }
});

// ---------- Automated alerts (email + WhatsApp) ----------
const COMPANY_NAMES = {
  energy: 'Deluxe Energy Solutions L.L.C',
  heavy: 'Deluxe Heavy Equipment Rental L.L.C'
};

// Compute a company's alerts from stored state and send them by email and/or
// WhatsApp. Each channel degrades independently. With opts.force=false the send
// is skipped entirely when there are no alerts (used by the daily scheduler so
// it doesn't send an "all clear" every day).
async function runCompanyAlerts(company, opts) {
  const force = !!(opts && opts.force);
  const row = getState(company);
  const state = (row && row.data) ? row.data : {};
  const result = computeAlerts(state);
  const companyName = COMPANY_NAMES[company] || company;
  const out = { company: company, count: result.count, sent: false, email: null, whatsapp: null };

  if (!force && result.count === 0) {
    out.email = { ok: false, skipped: true, message: 'No alerts' };
    out.whatsapp = { ok: false, skipped: true, message: 'No alerts' };
    return out;
  }
  out.sent = true;

  const message = buildMessage(companyName, result);
  const subject = companyName + ' - ' + result.count + ' alert(s) need attention';

  const to = (state.email && state.email.to) || process.env.ALERT_EMAIL_TO;
  if (to) {
    try { out.email = await sendEmail({ to: to, subject: subject, text: message, html: buildHtml(companyName, result) }); }
    catch (e) { out.email = { ok: false, message: (e && e.message) || 'email failed' }; }
  } else {
    out.email = { ok: false, message: 'No recipient email configured' };
  }

  const waNum = state.settings && state.settings.wa;
  if (waNum) {
    try { out.whatsapp = await sendWhatsApp({ to: waNum, body: message }); }
    catch (e) { out.whatsapp = { ok: false, message: (e && e.message) || 'whatsapp failed' }; }
  } else {
    out.whatsapp = { ok: false, message: 'No WhatsApp number configured' };
  }
  if (out.sent) {
    try { recordAlertSent(company, out.count, channelStatus(out.email), channelStatus(out.whatsapp)); } catch (e) { /* non-fatal */ }
  }
  return out;
}

// Short channel status label for the dashboard "last alert sent" indicator.
function channelStatus(ch) {
  if (!ch) return 'n/a';
  if (ch.ok) return 'sent';
  if (ch.configured === false) return 'not configured';
  if (ch.skipped) return 'skipped';
  if (ch.message && /no recipient|no whatsapp/i.test(ch.message)) return 'no recipient';
  return 'failed';
}

// Last alert-send status for the dashboard indicator.
app.get('/api/alert-status/:company', authRequired, validCompany, (req, res) => {
  res.json(getAlertStatus(req.params.company) || {});
});

// Manual trigger: compute and send this company's alerts now (always sends).
app.post('/api/send-alerts/:company', authRequired, validCompany, async (req, res) => {
  try {
    const out = await runCompanyAlerts(req.params.company, { force: true });
    res.json(Object.assign({ ok: true }, out));
  } catch (e) {
    console.error('Alert send failed:', e && e.message);
    res.json({ ok: false, message: (e && e.message) || 'Alert send failed' });
  }
});

// ---------- Deluxe Ops (generator operations tracking) ----------
// Role-based app (admin / ops head / technician) mounted under /api/ops. It
// shares this server's JWT auth and SQLite database. See server/ops.js and OPS.md.
app.use('/api/ops', createOpsRouter({ authRequired }));

// ---------- Health check ----------
app.get('/api/health', (req, res) => res.json({ ok: true, time: new Date().toISOString(), storagePersistent: STORAGE_PERSISTENT, storageWritable: STORAGE_WRITABLE, storageDir: DATA_DIR, aiConfigured: !!process.env.ANTHROPIC_API_KEY }));

// ---------- Live fleet: login + vehicle positions (Total Secure / Traccar) ----
// The /fleet map link is protected by a dedicated "Deluxe Operations" login.
// The Total Secure login itself lives only in env vars (see FLEET.md), is polled
// server-side by server/positions.js, and never reaches the browser. The live
// coordinates are served only to a signed-in user, so vehicle locations aren't
// public.
//
// The fleet login is overridable via env; the defaults match what was requested
// so the link works out of the box. Set FLEET_LOGIN_PASSWORD in the environment
// to change it for real use.
const FLEET_EMAIL = (process.env.FLEET_LOGIN_EMAIL || 'deluxeoperationhead').trim().toLowerCase();
const FLEET_PASSWORD = process.env.FLEET_LOGIN_PASSWORD || 'Deluxe123';
// One login for everything: a fleet sign-in also opens the office portal, as
// this office account. Must be a real user (see server/db.js); defaults to the
// built-in operations admin. Override with OFFICE_BRIDGE_USER if needed.
const OFFICE_BRIDGE_USER = (process.env.OFFICE_BRIDGE_USER || 'operations').trim();
const FLEET_SECRET = (process.env.JWT_SECRET || 'deluxe-fleet-dev-secret-change-me') + '|' + SESSION_SALT;
// Who may change fleet data. The shared fleet login is view-only; only an editor
// account can change overrides, hire actions, assets and sites. EDITOR_USERNAMES
// (comma list) picks the editors; if unset, every admin account is an editor.
const EDITOR_USERNAMES = (process.env.EDITOR_USERNAMES || '').split(',').map((x) => x.trim()).filter(Boolean);
function isEditorUser(u) {
  if (!u) return false;
  if (EDITOR_USERNAMES.length) return EDITOR_USERNAMES.includes(u.username);
  return !!u.is_admin;
}
function fleetClaims(role, username) {
  const c = { sub: 'fleet', role: role === 'editor' ? 'editor' : 'viewer' };
  if (username) c.username = username;
  return c;
}

// ---------- Fleet page gating (serve the map's data only to signed-in users) ----------
// The fleet map used to be served to anyone with the link, with the generator
// data embedded in the page - so a visitor could read it from "view source"
// without logging in. Now the page itself is gated: a request with a valid
// fleet session COOKIE gets the real page; everyone else gets a small sign-in
// page that contains no fleet data. Escape hatch: set FLEET_PAGE_OPEN=1 to
// serve the old open page (so a gating bug can never permanently lock you out).
const FLEET_PAGE_OPEN = /^(1|true|on|yes)$/i.test(String(process.env.FLEET_PAGE_OPEN || '').trim());
const FLEET_COOKIE = 'fleet_tok';
function readCookie(req, name) {
  const h = req.headers.cookie || '';
  const m = h.match(new RegExp('(?:^|;\\s*)' + name + '=([^;]*)'));
  return m ? decodeURIComponent(m[1]) : '';
}
function fleetAuthed(req) {
  try { jwt.verify(readCookie(req, FLEET_COOKIE), FLEET_SECRET); return true; } catch (_) { return false; }
}
function setFleetCookie(req, res, token) {
  res.cookie(FLEET_COOKIE, token, {
    httpOnly: true, sameSite: 'lax', secure: !!req.secure, path: '/',
    maxAge: 30 * 24 * 60 * 60 * 1000,
  });
}

app.post('/api/fleet/login', loginLimiter, async (req, res) => {
  const rawId = String((req.body && req.body.email) || '').trim();
  const email = rawId.toLowerCase();
  const password = String((req.body && req.body.password) || '');
  // An editor signs in here with their own portal ID and password. The shared
  // fleet login is view-only.
  const own = rawId ? findUser(rawId) : null;
  let role = '', username = '';
  if (own && isEditorUser(own) && bcrypt.compareSync(password, own.password_hash)) { role = 'editor'; username = own.username; }
  else if (email === FLEET_EMAIL && password === FLEET_PASSWORD) { role = 'viewer'; }
  if (!role) {
    return res.status(401).json({ error: 'Wrong email or password' });
  }
  // Credentials OK. If the email OTP second factor is active, don't issue a
  // token yet - email a one-time code and return a pending login id instead.
  if (loginOtpActive()) {
    pruneOtps();
    const code = String(crypto.randomInt(100000, 1000000)); // 6 digits
    const pendingId = crypto.randomBytes(18).toString('hex');
    loginOtps.set(pendingId, { fleet: true, role, username, codeHash: hashCode(code), expires: Date.now() + OTP_TTL_MS, attempts: 0 });
    try {
      await sendEmail({
        to: OTP_EMAIL,
        subject: 'Deluxe Fleet login code: ' + code,
        text: 'Your Deluxe Fleet & Dispatch login code is ' + code + '\n\n'
          + 'The code expires in 10 minutes.\n\n'
          + 'If you did NOT just try to sign in, ignore this email and change the fleet password.',
        html: '<div style="font-family:Arial,sans-serif;max-width:460px;margin:auto">'
          + '<h2 style="color:#0b3d6e;margin:0 0 6px">Deluxe Fleet &amp; Dispatch</h2>'
          + '<p style="margin:0 0 14px;color:#555">Login verification code</p>'
          + '<div style="font-size:34px;font-weight:700;letter-spacing:8px;background:#f4f7fb;'
          + 'border:1px solid #cdd6e0;border-radius:10px;padding:16px;text-align:center;color:#0b3d6e">' + code + '</div>'
          + '<p style="color:#555;font-size:13px;margin:14px 0 0">Expires in 10 minutes. '
          + 'If this was not you, ignore this email and change the fleet password.</p></div>',
      });
    } catch (e) {
      loginOtps.delete(pendingId);
      console.error('[fleet-otp] failed to email code:', e && e.message);
      return res.status(502).json({ error: 'Could not send the login code by email. Please try again in a moment.' });
    }
    return res.json({ otpRequired: true, pendingId, sentTo: maskEmail(OTP_EMAIL) });
  }
  const token = jwt.sign(fleetClaims(role, username), FLEET_SECRET, { expiresIn: '30d' });
  setFleetCookie(req, res, token);
  // Only an editor gets an office-portal token, and it is their own. The shared
  // fleet login gets none, so it cannot act as the office admin.
  let officeToken = '';
  if (role === 'editor') { try { officeToken = jwt.sign({ username: username }, JWT_SECRET, { expiresIn: '30m' }); } catch (_) {} }
  return res.json({ token, officeToken, role: role, username: username });
});

// Second step of the fleet OTP login: exchange pending id + emailed code for the
// fleet session token.
app.post('/api/fleet/login/verify', loginLimiter, (req, res) => {
  const { pendingId, code } = req.body || {};
  const rec = pendingId && loginOtps.get(pendingId);
  if (!rec || !rec.fleet) return res.status(400).json({ error: 'Login session expired - please sign in again.' });
  if (rec.expires < Date.now()) { loginOtps.delete(pendingId); return res.status(400).json({ error: 'Code expired - please sign in again.' }); }
  rec.attempts += 1;
  if (rec.attempts > OTP_MAX_ATTEMPTS) { loginOtps.delete(pendingId); return res.status(429).json({ error: 'Too many wrong codes - please sign in again.' }); }
  if (hashCode(code || '') !== rec.codeHash) {
    const left = OTP_MAX_ATTEMPTS - rec.attempts + 1;
    return res.status(401).json({ error: 'Incorrect code. ' + Math.max(0, left) + ' attempt(s) left.' });
  }
  loginOtps.delete(pendingId);
  const token = jwt.sign(fleetClaims(rec.role, rec.username), FLEET_SECRET, { expiresIn: '30d' });
  setFleetCookie(req, res, token);
  // Only an editor gets an office-portal token, and it is their own. The shared
  // fleet login gets none, so it cannot act as the office admin.
  let officeToken = '';
  if (rec.role === 'editor') { try { officeToken = jwt.sign({ username: rec.username }, JWT_SECRET, { expiresIn: '30m' }); } catch (_) {} }
  return res.json({ token, officeToken, role: rec.role, username: rec.username });
});

// Silent upgrade: a visitor who still has a valid Bearer token in localStorage
// (from before page-gating) can exchange it for the session cookie without
// re-typing the password.
app.post('/api/fleet/session', (req, res) => {
  const auth = req.get('authorization') || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : '';
  try { jwt.verify(token, FLEET_SECRET); setFleetCookie(req, res, token); return res.json({ ok: true }); }
  catch (_) { return res.status(401).json({ error: 'invalid token' }); }
});

// Map sign-in: if the browser already has a valid fleet session cookie (from the
// portal sign-in), hand back a fresh token so the map doesn't ask for a second login.
app.get('/api/fleet/whoami', (req, res) => {
  res.set('Cache-Control', 'no-store');
  const cookie = readCookie(req, FLEET_COOKIE) || '';
  try {
    const p = jwt.verify(cookie, FLEET_SECRET);
    const c = fleetClaims(p.role, p.username);
    const token = jwt.sign(c, FLEET_SECRET, { expiresIn: '30d' });
    return res.json({ ok: true, token, role: c.role, username: c.username || '' });
  } catch (_) {
    return res.status(401).json({ ok: false });
  }
});

// Full sign-out: clear the session cookie so the next page load shows sign-in.
app.post('/api/fleet/logout', (req, res) => {
  res.clearCookie(FLEET_COOKIE, { path: '/' });
  res.json({ ok: true });
});

// Require a valid fleet login token (Bearer header, ?token=, or the cookie).
// Sliding (inactivity) session: re-issue a fresh 30-minute token/cookie on every
// authenticated request, so an active user never gets logged out mid-work, but
// the session dies after 30 minutes with NO activity. Any valid token - the
// Authorization Bearer, the ?token query, or the session cookie - keeps it alive;
// a stale Bearer no longer breaks a still-fresh cookie session.
// Sliding refresh keeps the role the request was authenticated with.
function refreshFleetCookie(req, res) {
  try { setFleetCookie(req, res, jwt.sign(fleetClaims(req.fleet && req.fleet.role, req.fleet && req.fleet.username), FLEET_SECRET, { expiresIn: '30d' })); }
  catch (_) { /* best-effort */ }
}
// Any valid token passes; req.fleet records its role. An editor token wins if
// both the Bearer and the cookie are present. Tokens from before roles existed
// carry no role and count as viewers, so editors sign in once after this update.
function fleetAuthValid(req) {
  const auth = req.get('authorization') || '';
  const bearer = auth.startsWith('Bearer ') ? auth.slice(7) : (req.query.token || '');
  let found = null;
  for (const t of [bearer, readCookie(req, FLEET_COOKIE) || '']) {
    if (!t) continue;
    try {
      const p = jwt.verify(t, FLEET_SECRET);
      const who = { role: p.role === 'editor' ? 'editor' : 'viewer', username: p.username || '' };
      if (!found || who.role === 'editor') found = who;
    } catch (_) { /* try next */ }
  }
  if (!found) return false;
  req.fleet = found;
  return true;
}
function fleetProtect(req, res, next) {
  if (!fleetAuthValid(req)) return res.status(401).json({ error: 'login required' });
  refreshFleetCookie(req, res);   // slide the 30-min inactivity window forward
  return next();
}
// Fleet data changes: only an editor token may write.
function fleetEditor(req, res, next) {
  if (!fleetAuthValid(req)) return res.status(401).json({ error: 'login required' });
  if (req.fleet.role !== 'editor') return res.status(403).json({ error: 'View only: sign in with your own ID to make changes.' });
  refreshFleetCookie(req, res);
  return next();
}

// The standalone sign-in page served when the fleet map is locked and the
// visitor has no valid session. Contains NO fleet data.
function fleetLoginPageHtml() {
  return '<!doctype html><html lang="en"><head><meta charset="utf-8">'
    + '<meta name="viewport" content="width=device-width, initial-scale=1">'
    + '<title>Deluxe Operations — Sign in</title>'
    + '<link rel="apple-touch-icon" href="/apple-touch-icon.png"><meta name="theme-color" content="#0a0e13"><style>'
    + '*{box-sizing:border-box;margin:0;padding:0}'
    + 'body{min-height:100vh;display:flex;align-items:center;justify-content:center;padding:20px;color:#eef3f7;'
    + 'font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;background-color:#0a0e13;'
    + 'background:radial-gradient(130% 80% at 100% -10%,rgba(244,168,58,.15),transparent 55%),'
    + 'radial-gradient(120% 70% at -10% 110%,rgba(51,198,192,.12),transparent 55%),linear-gradient(180deg,#0e141c,#0a0e13 60%)}'
    + '.card{width:380px;max-width:100%;background:linear-gradient(180deg,rgba(23,31,41,.92),rgba(16,22,30,.94));'
    + 'border:1px solid rgba(255,255,255,.1);border-radius:22px;padding:30px 28px 24px;'
    + 'box-shadow:0 30px 70px -30px rgba(0,0,0,.8);backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px);'
    + 'animation:rise .55s cubic-bezier(.22,.61,.36,1) both}'
    + '@keyframes rise{from{opacity:0;transform:translateY(14px)}to{opacity:1;transform:none}}'
    + '.logos{display:flex;align-items:center;justify-content:center;gap:14px;margin-bottom:18px}'
    + '.logos img{height:46px;width:auto;display:block}.logos .sep{width:1px;height:34px;background:rgba(255,255,255,.14)}'
    + '.k{text-align:center;font-size:11px;letter-spacing:.18em;text-transform:uppercase;color:#f4a83a;font-weight:700;font-family:ui-monospace,Menlo,monospace}'
    + 'h1{text-align:center;margin:7px 0 4px;font-size:23px;font-weight:800;letter-spacing:-.02em}'
    + 'p.sub{text-align:center;margin:0 0 22px;color:#93a1b0;font-size:13px;line-height:1.5}'
    + 'label{display:block;font-size:10.5px;color:#93a1b0;text-transform:uppercase;letter-spacing:.06em;margin:0 0 7px;font-weight:700}'
    + 'input{width:100%;background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.12);color:#eef3f7;'
    + 'padding:13px 14px;border-radius:12px;font-size:15px;margin-bottom:15px;outline:none;font-family:inherit;transition:border-color .15s,background .15s}'
    + 'input:focus{border-color:#f4a83a;background:rgba(244,168,58,.06)}input::placeholder{color:#5f6b78}'
    + '#err{color:#f0655a;font-size:12.5px;min-height:18px;margin-bottom:10px;font-weight:600}'
    + 'button{width:100%;background:linear-gradient(135deg,#f4a83a,#e8922a);color:#231500;border:none;padding:14px;'
    + 'border-radius:12px;font-weight:800;font-size:15px;cursor:pointer;font-family:inherit;box-shadow:0 10px 24px -10px rgba(244,168,58,.6);transition:transform .1s}'
    + 'button:active{transform:scale(.98)}button:disabled{opacity:.6}'
    + '.foot{text-align:center;margin-top:18px;font-size:10.5px;color:#5f6b78;line-height:1.7}'
    + '</style></head><body><div class="card">'
    + '<div class="logos"><img src="/logo-heavy.png?v=6" alt="Deluxe Heavy"><span class="sep"></span><img src="/logo-energy.png?v=7" alt="Deluxe Energy"></div>'
    + '<div class="k">Deluxe Operations</div><h1>Fleet &amp; Dispatch</h1>'
    + '<p class="sub" id="sub">Sign in to view the live fleet map, vehicles &amp; dispatch.</p>'
    + '<div id="creds"><label>Email</label><input id="e" type="text" autocomplete="username" autocapitalize="off" spellcheck="false" placeholder="deluxeoperationhead">'
    + '<label>Password</label><input id="p" type="password" autocomplete="current-password" placeholder="Password">'
    + '<label style="display:flex;align-items:center;gap:8px;text-transform:none;letter-spacing:0;font-size:13px;margin:-6px 0 14px;cursor:pointer">'
    + '<input id="sp" type="checkbox" style="width:18px;height:18px;margin:0;padding:0"> Show password</label></div>'
    + '<div id="otp" style="display:none"><label>Email code</label>'
    + '<input id="c" type="text" inputmode="numeric" autocomplete="one-time-code" placeholder="6-digit code">'
    + '<div id="msg" style="color:#93a1b0;font-size:12px;margin:-6px 0 12px"></div></div>'
    + '<div id="err"></div><button id="b">Sign in</button>'
    + '<div class="foot"><span style="display:inline-flex;gap:14px;flex-wrap:wrap;justify-content:center;margin-bottom:7px;font-weight:700">'
    + '<a href="https://www.deluxehe.com" target="_blank" rel="noopener" style="color:#f4a83a;text-decoration:none">www.deluxehe.com</a>'
    + '<a href="https://www.deluxeenergy.ae" target="_blank" rel="noopener" style="color:#33c6c0;text-decoration:none">www.deluxeenergy.ae</a>'
    + '</span><br>Deluxe Heavy Equipment Rental L.L.C · Deluxe Energy Solutions L.L.C<br>Abu Dhabi, United Arab Emirates</div>'
    + '</div><script>'
    + 'var E=document.getElementById("e"),P=document.getElementById("p"),B=document.getElementById("b"),X=document.getElementById("err");'
    + 'var C=document.getElementById("c"),OT=document.getElementById("otp"),CR=document.getElementById("creds"),MSG=document.getElementById("msg"),SUB=document.getElementById("sub");'
    + 'var pending=null;'
    + 'try{localStorage.removeItem("deluxeFleetToken");}catch(e){}'
    + 'function go(){X.textContent="";B.disabled=true;B.textContent=pending?"Verifying...":"Signing in...";'
    + 'var url=pending?"/api/fleet/login/verify":"/api/fleet/login";'
    + 'var body=pending?{pendingId:pending,code:(C.value||"").trim()}:{email:E.value.trim(),password:P.value};'
    + 'fetch(url,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)})'
    + '.then(function(r){return r.json().then(function(b){return{ok:r.ok,b:b};});})'
    + '.then(function(res){if(!res.ok){X.textContent=res.b.error||"Wrong email or password";B.disabled=false;B.textContent=pending?"Verify code":"Sign in";return;}'
    + 'if(res.b.otpRequired){pending=res.b.pendingId;CR.style.display="none";OT.style.display="block";SUB.textContent="Enter the 6-digit code we emailed you.";MSG.textContent="Code sent to "+(res.b.sentTo||"your email")+" - valid 10 minutes.";B.disabled=false;B.textContent="Verify code";C.focus();return;}'
    + 'try{localStorage.setItem("deluxeFleetToken",res.b.token);localStorage.setItem("dxLastEmail",E.value.trim());}catch(e){}'
    + 'try{if(res.b.officeToken)localStorage.setItem("dlxgrp_token",res.b.officeToken);}catch(e){}location.reload();})'
    + '.catch(function(){X.textContent="Could not reach the server";B.disabled=false;B.textContent=pending?"Verify code":"Sign in";});}'
    + 'B.addEventListener("click",go);P.addEventListener("keydown",function(e){if(e.key==="Enter")go();});C.addEventListener("keydown",function(e){if(e.key==="Enter")go();});'
    + 'try{var le=localStorage.getItem("dxLastEmail");if(le)E.value=le;}catch(e){}'
    + 'var SP=document.getElementById("sp");SP.addEventListener("change",function(){P.type=SP.checked?"text":"password";});'
    + '(E.value?P:E).focus();'
    + '</script></body></html>';
}

// ---------- Central sign-in gate for office pages ----------
// Every office page used to render its OWN password form that logged in
// directly (expecting a token back). With the email-OTP second factor enabled,
// /api/fleet/login no longer returns a token straight away - it emails a code
// first - so those per-page forms would break ("Login failed"). Instead we gate
// all of them here: an un-signed-in visitor to any office page is served the
// single OTP-capable sign-in page (fleetLoginPageHtml), which sets the session
// cookie; after login the page itself loads and its inline form never shows.
// Public / technician-app / map pages are deliberately NOT in this set.
// Escape hatch: FLEET_PAGE_OPEN=1 bypasses gating entirely.
const GATED_PAGES = new Set([
  '/entry', '/manual',
  '/dashboard', '/command', '/morning', '/plan', '/schedule', '/service', '/servicecard',
  '/service-monthly', '/monthly-report', '/monthly', '/major-service', '/major', '/team',
  '/service-areas', '/servicebyarea', '/area-plan', '/service-plan-area',
  '/technicians', '/lpo', '/pnl', '/rentals', '/dispatch',
  '/pricelist', '/profit', '/customers', '/enquiries', '/spares', '/specs', '/strategy', '/health', '/breakdowns', '/timesheet', '/gensheet', '/flags',
  '/growth', '/sales', '/marketing', '/utilisation', '/usage', '/workshop',
  '/vehicles', '/cars', '/tracking',
  '/genset', '/history', '/profile', '/assets-master', '/shifts-live', '/daily-log', '/whatsapp-inbox', '/netsonic-import', '/management', '/certificates', '/followups', '/repair-guide',
  '/netsonic', '/integration', '/erp',
  '/netsonic-cost', '/netsonic-costing', '/integration-cost', '/erp-cost',
  '/exec', '/exec-dashboard', '/executive', '/finance-dashboard', '/boss',
  '/reconcile', '/reconciliation',
  '/costs', '/cost-control', '/expenses', '/finance',
  '/hire-status', '/hirelist', '/onoffhire',
  '/promote', '/rentout', '/marketing',
  '/repair-division', '/repairdiv', '/repairs-division',
  '/amc', '/contracts', '/maintenance-contract',
  '/idle', '/fuel', '/meter',
]);
app.use((req, res, next) => {
  if (req.method !== 'GET' || FLEET_PAGE_OPEN) return next();
  if (!GATED_PAGES.has(req.path)) return next();
  if (fleetAuthed(req)) { refreshFleetCookie(req, res); return next(); }
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; "
      + "img-src 'self' data:; connect-src 'self'; font-src 'self' data:;"
  );
  res.set('Cache-Control', 'no-store, no-cache, must-revalidate');
  return res.type('html').send(fleetLoginPageHtml());
});

// UAE weather for the home page (cached 20 min; "unavailable" if the service is down).
app.get('/api/weather', fleetProtect, async (req, res) => {
  res.set('Cache-Control', 'no-store');
  try { res.json(await weather.forecast()); }
  catch (e) { res.json({ ok: false, areas: [], rainLikely: false, maxRainChance: 0 }); }
});

// Construction news with generator leads (NEWS_FEEDS env; cached 30 min).
app.get('/api/news', fleetProtect, async (req, res) => {
  res.set('Cache-Control', 'no-store');
  try { res.json(await news.latest()); }
  catch (e) { res.json({ ok: false, configured: true, items: [] }); }
});
app.get('/api/positions', fleetProtect, (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json(positions.getSnapshot());
});

// ---------- Oversee / Myrope "iCruise" car tracking (overseetracking.com) ----
// The company cars (sales / rental / accounts sedans) are tracked on the Oversee
// platform, not Traccar. See server/oversee.js. The feed is disabled until the
// Oversee login is entered (secure-settings) or OVERSEE_* env vars are set.
app.get('/api/oversee', fleetProtect, (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json(oversee.getSnapshot());
});

// Trivial reachability check: confirms the browser can reach these new routes
// and is authorised, independent of the (slower) external recon probe.
app.get('/api/oversee/ping', fleetProtect, (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({ ok: true, time: new Date().toISOString(), configured: oversee.isConfigured() });
});

// Force an immediate Oversee refresh and return the fresh vehicle snapshot.
app.get('/api/oversee/refresh', fleetProtect, async (req, res) => {
  res.set('Cache-Control', 'no-store');
  try { res.json(await oversee.refreshNow()); }
  catch (e) { res.status(500).json({ error: (e && e.message) || 'refresh failed' }); }
});

// Read-only recon probe: learns the live login/data protocol from Render (which
// can reach Oversee) so the connector can be built against the real thing. Pass
// ?login=1 to also attempt a login once credentials are configured.
app.get('/api/oversee/debug', fleetProtect, async (req, res) => {
  res.set('Cache-Control', 'no-store');
  try {
    const report = await oversee.debug({ login: req.query.login === '1' });
    res.json(report);
  } catch (e) {
    res.status(500).json({ ok: false, error: (e && e.message) || 'debug failed' });
  }
});

// Status of the stored Oversee login (never reveals the password).
app.get('/api/oversee/credentials', fleetProtect, (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({
    hasUser: hasSecret('oversee_user') || !!process.env.OVERSEE_USER,
    hasPass: hasSecret('oversee_pass') || !!process.env.OVERSEE_PASS,
    configured: oversee.isConfigured(),
  });
});

// Save the Oversee login into the encrypted secure-settings store. The password
// is encrypted at rest and never returned to the browser afterwards.
app.post('/api/oversee/credentials', fleetProtect, (req, res) => {
  const b = req.body || {};
  const u = (b.username == null ? '' : String(b.username)).trim();
  const p = (b.password == null ? '' : String(b.password));
  if (!u || !p) return res.status(400).json({ ok: false, error: 'username and password are both required' });
  try {
    setSecret('oversee_user', u);
    setSecret('oversee_pass', p);
    // Start polling now if it wasn't running (no-op if already enabled).
    try { oversee.startPolling(); } catch (_) {}
    res.json({ ok: true, configured: oversee.isConfigured() });
  } catch (e) {
    res.status(500).json({ ok: false, error: (e && e.message) || 'could not save' });
  }
});

// Remove the stored Oversee login (disables the feed).
app.delete('/api/oversee/credentials', fleetProtect, (req, res) => {
  try { deleteSecret('oversee_user'); deleteSecret('oversee_pass'); res.json({ ok: true }); }
  catch (e) { res.status(500).json({ ok: false, error: (e && e.message) || 'could not remove' }); }
});

// Vehicle Tracking page (Oversee setup + recon + cars). Gated like other office pages.
// Page-scoped CSP that allows the inline script (the global CSP blocks inline JS).
app.get(['/vehicles', '/cars', '/tracking'], (req, res) => {
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; "
      + "img-src 'self' data:; connect-src 'self'; font-src 'self' data:; manifest-src 'self';"
  );
  res.set('Cache-Control', 'no-cache');
  res.sendFile(path.join(__dirname, 'vehicles.html'), { cacheControl: false });
});

// ---------- Netsonic (rental ERP) integration ----------
// Connector status + verify data (counts + sample rows) so the office can confirm
// the field mapping before enabling auto-apply. See server/netsonic.js. Disabled
// unless the NETSONIC_* env vars are set.
app.get('/api/netsonic/status', fleetProtect, (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json(netsonic.getStatus());
});
// Full fetched rows for verification (office only).
app.get('/api/netsonic/payloads', fleetProtect, (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json(netsonic.getPayloads());
});
// Trigger a sync on demand (otherwise it polls on its own interval).
app.post('/api/netsonic/sync', fleetProtect, async (req, res) => {
  try { res.json({ ok: true, status: await netsonic.syncNow() }); }
  catch (e) { res.status(400).json({ ok: false, error: (e && e.message) || 'sync failed' }); }
});

// Daily STOPS report: where each van stopped on a given day and for how long,
// with each stop matched to the nearest generator so the office can see, e.g.,
// "stopped 45 min at DG-844" (how long a service took). Data comes from the
// Total Secure / Traccar stop report.
app.get('/api/positions/stops', fleetProtect, async (req, res) => {
  res.set('Cache-Control', 'no-store');
  const tz = process.env.ALERT_TIMEZONE || 'Asia/Dubai';
  const date = /^\d{4}-\d\d-\d\d$/.test(req.query.date || '')
    ? req.query.date
    : new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  // Dubai is UTC+4 with no DST, so the local day is a fixed +04:00 window.
  const fromISO = new Date(date + 'T00:00:00+04:00').toISOString();
  const toISO = new Date(date + 'T23:59:59+04:00').toISOString();
  const R = 6371000, toRad = (d) => (d * Math.PI) / 180;
  const distM = (aLat, aLon, bLat, bLon) => {
    const dLat = toRad(bLat - aLat), dLon = toRad(bLon - aLon);
    const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(aLat)) * Math.cos(toRad(bLat)) * Math.sin(dLon / 2) ** 2;
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  };
  const r = await positions.getStops(fromISO, toISO);
  const dir = directory.getMap();
  const gens = Object.keys(dir).map((k) => dir[k]).filter((g) => typeof g.lat === 'number' && typeof g.lon === 'number');
  const OFFICE = { lat: 24.3462062, lon: 54.4998379 };
  function nearestGen(lat, lon) {
    let best = null;
    gens.forEach((g) => { const d = distM(lat, lon, g.lat, g.lon); if (!best || d < best.d) best = { dg: g.dg, loc: g.location, customer: g.customer, d }; });
    return best;
  }
  const stops = (r.stops || []).map((s) => {
    const atYard = (typeof s.lat === 'number') && distM(s.lat, s.lon, OFFICE.lat, OFFICE.lon) < 250;
    const near = (typeof s.lat === 'number') ? nearestGen(s.lat, s.lon) : null;
    const atGen = (near && near.d <= 300) ? near : null;
    return Object.assign({}, s, {
      durationMin: Math.round((s.durationMs || 0) / 60000),
      atYard,
      nearDg: atYard ? null : (atGen ? atGen.dg : null),
      place: atYard
        ? 'Yard / Office'
        : (atGen ? (atGen.dg + (atGen.customer ? ' — ' + atGen.customer : '')) : (s.address || 'Unknown location')),
    });
  });
  res.json({ date, configured: r.configured, error: r.error || null, stops });
});

// ---------- Service-team vehicle utilisation (last N days) ----------
// Breaks each tracked service VEHICLE's time over the window into: SERVICING
// (parked at a genset site), IDLE AT YARD (parked at the office/yard), OTHER
// STOPS (parked elsewhere) and DRIVING (moving between stops). Pulls the Traccar
// stop + trip reports once for the whole window and classifies each stop by
// proximity to a genset location (<=300m = on a job) or the yard (<=250m). This
// lets the office see whether a van's day is really spent on service vs parked
// or driving around. Read-only; needs Total Secure (TRACCAR_*) configured.
app.get('/api/team/utilisation', fleetProtect, async (req, res) => {
  res.set('Cache-Control', 'no-store');
  const tz = process.env.ALERT_TIMEZONE || 'Asia/Dubai';
  let days = parseInt(req.query.days, 10);
  if (!(days >= 1 && days <= 31)) days = 7;
  // Dubai is UTC+4 with no DST, so a local day is a fixed +04:00 window.
  const OFF = 4 * 3600 * 1000;
  const localDate = (ms) => new Date(ms + OFF).toISOString().slice(0, 10);
  const todayLocal = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  // Window: the last `days` local days, ending at the end of today.
  const endMs = new Date(todayLocal + 'T23:59:59+04:00').getTime();
  const startLocalDay = new Date(new Date(todayLocal + 'T00:00:00+04:00').getTime() - (days - 1) * 86400000);
  const startMs = startLocalDay.getTime();
  const fromISO = new Date(startMs).toISOString();
  const toISO = new Date(endMs).toISOString();
  // Ordered list of the local day strings in the window (for per-day columns).
  const dayList = [];
  for (let i = 0; i < days; i++) dayList.push(localDate(startMs + i * 86400000));

  const R = 6371000, toRad = (d) => (d * Math.PI) / 180;
  const distM = (aLat, aLon, bLat, bLon) => {
    const dLat = toRad(bLat - aLat), dLon = toRad(bLon - aLon);
    const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(aLat)) * Math.cos(toRad(bLat)) * Math.sin(dLon / 2) ** 2;
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  };
  const OFFICE = { lat: 24.3462062, lon: 54.4998379 };
  const dir = directory.getMap();
  const gens = Object.keys(dir).map((k) => dir[k]).filter((g) => typeof g.lat === 'number' && typeof g.lon === 'number');
  function nearestGen(lat, lon) {
    let best = null;
    gens.forEach((g) => { const d = distM(lat, lon, g.lat, g.lon); if (!best || d < best.d) best = { dg: g.dg, customer: g.customer, d }; });
    return best;
  }

  const [sr, tr, dv] = await Promise.all([
    positions.getStops(fromISO, toISO),
    positions.getTrips(fromISO, toISO),
    positions.getDevices(),
  ]);
  if (!sr.configured) {
    return res.json({ configured: false, error: 'Total Secure (GPS tracking) is not configured on the server.', days, from: fromISO, to: toISO, dayList, vehicles: [] });
  }

  // vehicles keyed by deviceId
  const V = {};
  function veh(id, name) {
    if (!V[id]) {
      const perDay = {};
      dayList.forEach((d) => { perDay[d] = { serviceMs: 0, yardMs: 0, otherMs: 0, driveMs: 0, distanceM: 0 }; });
      V[id] = { deviceId: id, name: name || ('Device ' + id), serviceMs: 0, yardMs: 0, otherMs: 0, driveMs: 0, distanceM: 0, serviceVisits: 0, otherVisits: 0, sites: {}, perDay };
    } else if (name && /^Device /.test(V[id].name)) { V[id].name = name; }
    return V[id];
  }
  // Seed every known device so idle/absent vans still appear.
  (dv.devices || []).forEach((d) => veh(d.id, d.name));

  (sr.stops || []).forEach((s) => {
    const v = veh(s.deviceId, s.deviceName);
    const dur = Math.max(0, s.durationMs || 0);
    const day = v.perDay[localDate(new Date(s.startTime).getTime())] || null;
    const hasPos = (typeof s.lat === 'number' && typeof s.lon === 'number');
    const atYard = hasPos && distM(s.lat, s.lon, OFFICE.lat, OFFICE.lon) < 250;
    const near = hasPos ? nearestGen(s.lat, s.lon) : null;
    const atGen = (near && near.d <= 300) ? near : null;
    if (atYard) { v.yardMs += dur; if (day) day.yardMs += dur; }
    else if (atGen) { v.serviceMs += dur; v.serviceVisits++; v.sites[atGen.dg] = (v.sites[atGen.dg] || 0) + dur; if (day) day.serviceMs += dur; }
    else { v.otherMs += dur; v.otherVisits++; if (day) day.otherMs += dur; }
  });
  (tr.trips || []).forEach((t) => {
    const v = veh(t.deviceId, t.deviceName);
    const dur = Math.max(0, t.durationMs || 0);
    const dist = Math.max(0, t.distanceM || 0);
    v.driveMs += dur; v.distanceM += dist;
    const day = v.perDay[localDate(new Date(t.startTime).getTime())] || null;
    if (day) { day.driveMs += dur; day.distanceM += dist; }
  });

  const hrs = (ms) => Math.round((ms / 3600000) * 10) / 10;
  // Only our tracked service-team vans belong in this report. Any other tracker
  // the GPS feed carries (Hafeez / procurement, substitute or hired trucks)
  // stays out, so the office gets a tidy 3-vehicle report, not a page per
  // device. Same plate allow-list the live map uses (actual Total Secure plates
  // 66912 / 43137 / 44107, with the older short forms 6692 / 44137 kept too).
  const TEAM_PLATES = ['66912', '6692', '43137', '44137', '44107'];
  const isTeamVeh = (name, id) => {
    const s = (String(name || '') + ' ' + String(id || '')).toLowerCase();
    return TEAM_PLATES.some((p) => s.indexOf(p) !== -1);
  };
  const vehicles = Object.keys(V).filter((id) => isTeamVeh(V[id].name, id)).map((id) => {
    const v = V[id];
    const totalMs = v.serviceMs + v.yardMs + v.otherMs + v.driveMs;
    const sitesArr = Object.keys(v.sites).sort((a, b) => v.sites[b] - v.sites[a]);
    const servicePct = totalMs > 0 ? Math.round((v.serviceMs / totalMs) * 100) : 0;
    return {
      deviceId: v.deviceId, name: v.name,
      serviceHrs: hrs(v.serviceMs), yardHrs: hrs(v.yardMs), otherHrs: hrs(v.otherMs), driveHrs: hrs(v.driveMs),
      trackedHrs: hrs(totalMs), distanceKm: Math.round(v.distanceM / 1000 * 10) / 10,
      serviceVisits: v.serviceVisits, otherVisits: v.otherVisits,
      siteCount: sitesArr.length, sites: sitesArr.slice(0, 12),
      servicePct,
      perDay: dayList.map((d) => ({ day: d, serviceHrs: hrs(v.perDay[d].serviceMs), yardHrs: hrs(v.perDay[d].yardMs), otherHrs: hrs(v.perDay[d].otherMs), driveHrs: hrs(v.perDay[d].driveMs), distanceKm: Math.round(v.perDay[d].distanceM / 1000 * 10) / 10 })),
    };
  }).sort((a, b) => b.serviceHrs - a.serviceHrs);

  res.json({
    configured: true,
    error: sr.error || tr.error || dv.error || null,
    days, from: fromISO, to: toISO, dayList,
    generatedAt: new Date().toISOString(),
    vehicles,
  });
});

// ---------- Map tile proxy (same-origin tiles for the fleet map) ----------
// Some mobile networks block third-party tile CDNs (OpenStreetMap etc.), which
// leaves the fleet map with a blank grey background. Relaying tiles through our
// own origin - which the client can always reach - keeps the map reliable, and
// same-origin tiles get cached by the browser and service worker for next time.
// Tiles are cached in memory to stay light on the upstream provider.
const tileCache = new Map(); // "z/x/y" -> { buf, type, ts }
const TILE_TTL = 7 * 24 * 3600 * 1000; // 7 days
const TILE_CACHE_MAX = 3000;
app.get('/tiles/:z/:x/:y.png', async (req, res) => {
  const { z, x, y } = req.params;
  if (!/^\d{1,2}$/.test(z) || !/^\d{1,7}$/.test(x) || !/^\d{1,7}$/.test(y)) {
    return res.status(400).end();
  }
  const key = z + '/' + x + '/' + y;
  const hit = tileCache.get(key);
  if (hit && (Date.now() - hit.ts) < TILE_TTL) {
    res.set('Content-Type', hit.type);
    res.set('Cache-Control', 'public, max-age=604800');
    return res.end(hit.buf);
  }
  try {
    // Esri's World Street Map - a clean, keyless street basemap on the same
    // ArcGIS Online infrastructure we already use for the satellite layer.
    // (Carto's basemaps.cartocdn.com now requires an API key and stamps an
    // "API KEY REQUIRED" watermark on every tile served without one; OpenStreetMap
    // blocks app/datacenter traffic to its own volunteer servers - so we use Esri.)
    // Note Esri's tile order is z/y/x.
    const url = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/'
      + z + '/' + y + '/' + x;
    const r = await fetch(url, { headers: { 'User-Agent': 'DeluxeFleet/1.0 (deluxe-group-portal)' } });
    if (!r.ok) return res.status(502).end();
    const buf = Buffer.from(await r.arrayBuffer());
    const type = r.headers.get('content-type') || 'image/png';
    if (tileCache.size > TILE_CACHE_MAX) tileCache.clear();
    tileCache.set(key, { buf, type, ts: Date.now() });
    res.set('Content-Type', type);
    res.set('Cache-Control', 'public, max-age=604800');
    return res.end(buf);
  } catch (e) {
    return res.status(502).end();
  }
});

// Satellite (aerial) tiles - Esri World Imagery - proxied the same way so the
// map can offer a Google-Maps-style satellite view on the restricted network.
// Note Esri's tile order is z/y/x.
const satCache = new Map();
app.get('/sat/:z/:x/:y.png', async (req, res) => {
  const { z, x, y } = req.params;
  if (!/^\d{1,2}$/.test(z) || !/^\d{1,7}$/.test(x) || !/^\d{1,7}$/.test(y)) {
    return res.status(400).end();
  }
  const key = z + '/' + x + '/' + y;
  const hit = satCache.get(key);
  if (hit && (Date.now() - hit.ts) < TILE_TTL) {
    res.set('Content-Type', hit.type);
    res.set('Cache-Control', 'public, max-age=604800');
    return res.end(hit.buf);
  }
  try {
    const url = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/'
      + z + '/' + y + '/' + x;
    const r = await fetch(url, { headers: { 'User-Agent': 'DeluxeFleet/1.0 (deluxe-group-portal)' } });
    if (!r.ok) return res.status(502).end();
    const buf = Buffer.from(await r.arrayBuffer());
    const type = r.headers.get('content-type') || 'image/jpeg';
    if (satCache.size > TILE_CACHE_MAX) satCache.clear();
    satCache.set(key, { buf, type, ts: Date.now() });
    res.set('Content-Type', type);
    res.set('Cache-Control', 'public, max-age=604800');
    return res.end(buf);
  } catch (e) {
    return res.status(502).end();
  }
});

// Driving-route proxy for the breakdown dispatch. The public OSRM routing
// server is often blocked on the office network (same reason we proxy tiles),
// so we route server-side and return the road geometry + distance/time. If OSRM
// is unreachable we fall back to a straight line so the map still shows a route.
app.get('/api/route', async (req, res) => {
  const q = req.query || {};
  const fLat = Number(q.fromLat), fLon = Number(q.fromLon), tLat = Number(q.toLat), tLon = Number(q.toLon);
  if (![fLat, fLon, tLat, tLon].every(Number.isFinite)) {
    return res.status(400).json({ error: 'fromLat, fromLon, toLat, toLon are required' });
  }
  res.set('Cache-Control', 'no-store');
  // Straight-line fallback (haversine distance, ~40 km/h for a rough ETA).
  const R = 6371000, toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(tLat - fLat), dLon = toRad(tLon - fLon);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(fLat)) * Math.cos(toRad(tLat)) * Math.sin(dLon / 2) ** 2;
  const straight = 2 * R * Math.asin(Math.min(1, Math.sqrt(a)));
  const fallback = {
    ok: true, approx: true, distance: Math.round(straight), duration: Math.round(straight / 11.1),
    geometry: { type: 'LineString', coordinates: [[fLon, fLat], [tLon, tLat]] },
  };
  try {
    const url = 'https://router.project-osrm.org/route/v1/driving/'
      + fLon + ',' + fLat + ';' + tLon + ',' + tLat + '?overview=full&geometries=geojson';
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 8000);
    const r = await fetch(url, { signal: ctrl.signal, headers: { 'User-Agent': 'DeluxeFleet/1.0' } });
    clearTimeout(timer);
    const data = await r.json();
    if (data && data.code === 'Ok' && data.routes && data.routes[0]) {
      const rt = data.routes[0];
      return res.json({ ok: true, approx: false, distance: Math.round(rt.distance), duration: Math.round(rt.duration), geometry: rt.geometry });
    }
    return res.json(fallback);
  } catch (e) {
    return res.json(fallback);
  }
});

// Location lookup (geocoding) for customer sites. Typing a company/site name
// searches OpenStreetMap (Nominatim), scoped to the UAE, and returns matching
// places with coordinates and address - so the office can locate a new site by
// name instead of hunting for a pin. Proxied server-side (the office network
// blocks external hosts) with a day-long cache to respect Nominatim's fair-use.
const geoCache = new Map();
app.get('/api/geosearch', fleetProtect, async (req, res) => {
  const q = String((req.query && req.query.q) || '').trim();
  res.set('Cache-Control', 'no-store');
  if (q.length < 2) return res.json({ results: [] });
  const key = q.toLowerCase();
  const hit = geoCache.get(key);
  if (hit && (Date.now() - hit.ts) < 24 * 3600 * 1000) return res.json({ results: hit.results });
  // A rough dust/harshness hint from the place description - only a suggestion.
  const dustHint = (text) => {
    const t = String(text || '').toLowerCase();
    if (/(quarry|mine|industrial|factory|cement|crusher|desert|sand|port|dockyard|icad|mussafah|musaffah|construction|labour camp|labor camp)/.test(t)) return 'High';
    if (/(farm|agri|depot|warehouse|yard|workshop|road|highway|outskirt)/.test(t)) return 'Medium';
    if (/(city|downtown|residential|tower|mall|villa|street|building|hotel|office)/.test(t)) return 'Low';
    return '';
  };
  try {
    const url = 'https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&limit=6&countrycodes=ae&q='
      + encodeURIComponent(q);
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 8000);
    const r = await fetch(url, { signal: ctrl.signal, headers: { 'User-Agent': 'DeluxeFleet/1.0 (deluxe-group-portal; site geocoding)' } });
    clearTimeout(timer);
    const data = await r.json();
    const results = (Array.isArray(data) ? data : []).map((d) => ({
      name: d.name || String(d.display_name || '').split(',')[0],
      address: d.display_name || '',
      lat: Number(d.lat),
      lon: Number(d.lon),
      kind: d.type || d.category || '',
      dustHint: dustHint((d.display_name || '') + ' ' + (d.type || '') + ' ' + (d.category || '')),
    })).filter((x) => Number.isFinite(x.lat) && Number.isFinite(x.lon));
    geoCache.set(key, { results, ts: Date.now() });
    res.json({ results });
  } catch (e) {
    res.json({ results: [], error: 'lookup-unavailable' });
  }
});

// ---------- Generator service log (hours-based servicing) ----------
// Technicians submit a generator's current running hours; the server computes
// the next service due (hours + interval, default 350) and stores it. Reuses the
// same fleet login as /fleet. See server/service.js.
app.post('/api/service/log', fleetProtect, (req, res) => {
  try {
    const entry = serviceLog.logService(req.body || {});
    res.json({ ok: true, entry });
  } catch (err) {
    res.status(400).json({ error: (err && err.message) || 'Invalid submission' });
  }
});
// Log a plain hours reading WITHOUT resetting the service. For low-usage / far
// sites (the Ruwais case): record the real current hours and hours-remaining
// while leaving the next-service target exactly where it was. See service.js.
app.post('/api/service/reading', fleetProtect, (req, res) => {
  try {
    const entry = serviceLog.logReading(req.body || {});
    res.json({ ok: true, entry });
  } catch (err) {
    res.status(400).json({ error: (err && err.message) || 'Invalid submission' });
  }
});
app.get('/api/service/status', fleetProtect, (req, res) => {
  res.set('Cache-Control', 'no-store');
  // Merge each generator's on-hire/off-hire status so the service list and the
  // live map can mute off-hire units and drop them from the service alarms.
  const hm = hire.getMap();
  const todayStr = new Intl.DateTimeFormat('en-CA', {
    timeZone: process.env.ALERT_TIMEZONE || 'Asia/Dubai', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(new Date());
  const dirMap = directory.getMap();
  const ov = overrides.getAll();
  const generators = serviceLog.getAll()
    // A unit the office manually removed disappears from the service list,
    // the plan, the schedule and the alarms - "check all, update all".
    .filter((g) => { const o = ov[String(g.dg || '').toUpperCase()]; return !(o && o.removed); })
    .map((g) => {
    // Manual office entry wins: a hand-typed current meter reading drives the
    // hours-left calculation (and therefore the plan) exactly like a technician
    // reading, and a forced next-service date is honoured too.
    //
    // BUT a service or reading the operator logged LATER must never be masked by
    // an older override - otherwise entering a fresh service in the app does not
    // update the map, the dashboard or the plan (the stale override keeps
    // winning). The most recently entered value wins: compare the override's
    // "as of" date (its confirmed-reading date, else the day it was saved) with
    // the service log's date (its service date, else its reading/updated date).
    // The override only overrides when it is strictly newer; on a tie or an older
    // override, the freshly logged service wins.
    const o = ov[String(g.dg || '').toUpperCase()];
    if (o) {
      const dOnly = (s) => String(s || '').slice(0, 10);
      const maxDate = (...xs) => xs.map(dOnly).filter(Boolean).sort().pop() || '';
      const ovrDate = maxDate(o.currentHoursDate, o.updatedAt);
      // The service log's freshness is the LATEST of its service date and its
      // confirmed-reading date (a service dated earlier can still carry a newer
      // meter reading), falling back to when it was last touched.
      const svcDate = maxDate(g.date, g.currentHoursDate) || dOnly(g.updatedAt);
      const overrideNewer = ovrDate && (!svcDate || ovrDate > svcDate);
      if (overrideNewer) {
        if (o.currentHours != null && isFinite(Number(o.currentHours))) {
          g.currentHours = Number(o.currentHours);
          if (o.currentHoursDate) g.currentHoursDate = o.currentHoursDate;
        }
      }
      // A next-service date saved by the office is compared by full timestamp,
      // not by day: saving it on the same day as a service log must still apply
      // (the day-only tie above was silently dropping it). A service logged after
      // the save still wins.
      const svcStamp = String(g.updatedAt || '');
      const dateSavedLater = !!o.nextServiceDate && (!svcStamp || String(o.updatedAt || '') > svcStamp);
      if (dateSavedLater) { g.nextServiceDate = o.nextServiceDate; g.forcedNextDate = true; }
    }
    const h = hm[g.dg];
    if (h) { g.offHire = !!h.offHire; g.hireSince = h.since; g.hireNote = h.note; }
    // A unit physically in the YARD / WORK SHOP is not on hire, even if no
    // off-hire status was set for it. Treat it as off-hire (in the workshop) so
    // it drops out of the on-hire list, the on-hire count, and the service
    // alarms everywhere at once.
    const d = dirMap[String(g.dg || '').toUpperCase()];
    if (d) {
      // Surface the asset details (brand, kVA, location, customer) so the
      // service list can show them alongside the hours.
      g.brand = d.brand || '';
      g.kva = (d.kva != null ? d.kva : null);
      g.location = d.location || '';
      g.customer = d.customer || '';
      g.contact = d.contact || '';
      g.gatePass = !!d.gatePass;
      // Coordinates too, so views can compute "nearby units" around a breakdown.
      g.lat = (typeof d.lat === 'number' ? d.lat : null);
      g.lon = (typeof d.lon === 'number' ? d.lon : null);
      const loc = String(d.location || '').toUpperCase();
      const cust = String(d.customer || '').toUpperCase();
      if (loc === 'YARD' || cust.indexOf('WORK SHOP') >= 0 || cust.indexOf('WORKSHOP') >= 0) {
        g.offHire = true;
        if (!g.hireNote) g.hireNote = 'in yard';
      }
    }
    // Manual office edits (entered in the app) win over the static asset list,
    // so a hire / site / coordinate change typed by hand shows on the map, the
    // dashboard and the service plan straight away - no file edit needed.
    if (o) {
      if (o.customer) g.customer = o.customer;
      if (o.location) g.location = o.location;
      if (o.lat != null && isFinite(Number(o.lat))) g.lat = Number(o.lat);
      if (o.lon != null && isFinite(Number(o.lon))) g.lon = Number(o.lon);
      // Re-decide yard/off-hire from the edited customer/location.
      const loc2 = String(g.location || '').toUpperCase();
      const cust2 = String(g.customer || '').toUpperCase();
      if (loc2 === 'YARD' || cust2.indexOf('WORK SHOP') >= 0 || cust2.indexOf('WORKSHOP') >= 0) {
        g.offHire = true;
        if (!g.hireNote) g.hireNote = 'in yard';
      }
    }
    // Attach the hours-first due classification so every view (service list,
    // schedule, dashboard) shares the same "confirm before dispatch" logic.
    g.due = serviceLog.classifyDue(g, todayStr);
    return g;
  });
  // Owned units in the fleet directory with no service history yet (e.g. new
  // assets such as DG-566/567/568) are listed too, so the owned-fleet count matches
  // the directory. They have no service due until a service or reading is logged.
  const listed = new Set(generators.map((g) => String(g.dg || '').toUpperCase()));
  Object.keys(dirMap).forEach((k) => {
    if (listed.has(k) || !/^DG-/i.test(k)) return;
    const o = ov[k];
    if (o && o.removed) return;
    const g = { dg: k, kva: dirMap[k].kva, brand: dirMap[k].brand || '', offHire: !!(hm[k] && hm[k].offHire) };
    g.due = serviceLog.classifyDue(g, todayStr);
    generators.push(g);
  });
  res.json({ generators, hire: hire.getAll() });
});

// ---- Monthly service report -------------------------------------------------
// "How many gensets serviced" per month, tracked properly. Aggregates every
// service event from each generator's service history (not just the latest),
// buckets by month, and returns a month-by-month summary plus a full detail
// list for one selected month (DG, date, hours, which filters, technician).
app.get('/api/service/report', fleetProtect, (req, res) => {
  res.set('Cache-Control', 'no-store');
  const dirMap = directory.getMap();
  const monthLabel = (ym) => {
    const [y, m] = ym.split('-');
    const names = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    return (names[Number(m) - 1] || m) + ' ' + y;
  };
  // Flatten every service event across all generators.
  const events = [];
  serviceLog.getAll().forEach((g) => {
    const dg = String(g.dg || '').toUpperCase();
    const d = dirMap[dg] || {};
    const hist = Array.isArray(g.history) ? g.history : [];
    hist.forEach((h) => {
      if (!h || h.reading === true) return;            // skip plain hour readings
      const date = String(h.date || '').slice(0, 10);
      if (!/^\d{4}-\d\d-\d\d$/.test(date)) return;
      const c = h.checks || {};
      // Skip "new unit registration" placeholders: a 0-hour entry with no filter
      // work is a yard/workshop asset-list stub, not an actual service.
      const anyFilter = !!(c.oil || c.oilFilter || c.fuelFilter || c.airFilter);
      const ranHours = (h.hours != null && Number(h.hours) > 0);
      if (!ranHours && !anyFilter) return;
      events.push({
        dg,
        date,
        month: date.slice(0, 7),
        hours: (h.hours != null ? Number(h.hours) : null),
        technician: String(h.technician || '').trim(),
        kva: (d.kva != null ? d.kva : (g.kva != null ? g.kva : null)),
        brand: d.brand || '',
        customer: d.customer || '',
        location: d.location || '',
        oil: !!c.oil, oilFilter: !!c.oilFilter, fuelFilter: !!c.fuelFilter, airFilter: !!c.airFilter,
      });
    });
  });

  // Month-by-month summary.
  const byMonth = {};
  events.forEach((e) => {
    const m = byMonth[e.month] || (byMonth[e.month] = { month: e.month, services: 0, gensets: new Set(), oil: 0, oilFilter: 0, fuelFilter: 0, airFilter: 0 });
    m.services += 1; m.gensets.add(e.dg);
    if (e.oil) m.oil += 1; if (e.oilFilter) m.oilFilter += 1; if (e.fuelFilter) m.fuelFilter += 1; if (e.airFilter) m.airFilter += 1;
  });
  const months = Object.keys(byMonth).sort().reverse().map((k) => {
    const m = byMonth[k];
    return { month: k, label: monthLabel(k), services: m.services, gensets: m.gensets.size, oil: m.oil, oilFilter: m.oilFilter, fuelFilter: m.fuelFilter, airFilter: m.airFilter };
  });

  // Selected month detail (default = current month in Dubai, else newest month).
  const todayYM = new Intl.DateTimeFormat('en-CA', { timeZone: process.env.ALERT_TIMEZONE || 'Asia/Dubai', year: 'numeric', month: '2-digit' }).format(new Date());
  let sel = String(req.query.month || '').slice(0, 7);
  if (!/^\d{4}-\d\d$/.test(sel)) sel = (byMonth[todayYM] ? todayYM : (months[0] ? months[0].month : todayYM));
  const rows = events.filter((e) => e.month === sel).sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : String(a.dg).localeCompare(String(b.dg))));
  const techMap = {};
  rows.forEach((r) => { const t = r.technician || '—'; techMap[t] = (techMap[t] || 0) + 1; });
  const technicians = Object.keys(techMap).map((t) => ({ name: t, count: techMap[t] })).sort((a, b) => b.count - a.count);
  const totals = {
    services: rows.length,
    gensets: new Set(rows.map((r) => r.dg)).size,
    oil: rows.filter((r) => r.oil).length,
    oilFilter: rows.filter((r) => r.oilFilter).length,
    fuelFilter: rows.filter((r) => r.fuelFilter).length,
    airFilter: rows.filter((r) => r.airFilter).length,
  };
  res.json({ months, selected: sel, selectedLabel: monthLabel(sel), detail: { rows, technicians, totals } });
});

// ---- Preventive service plan (Sunday service round) -------------------------
app.get('/api/preventive', fleetProtect, (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({ preventive: preventive.getAll(), nextSunday: preventive.nextSunday() });
});
app.post('/api/preventive/add', fleetProtect, (req, res) => {
  try { res.json({ ok: true, entry: preventive.add(req.body || {}) }); }
  catch (e) { res.status(400).json({ error: (e && e.message) || 'Invalid' }); }
});
app.post('/api/preventive/update', fleetProtect, (req, res) => {
  try {
    const id = String((req.body || {}).id || '');
    res.json({ ok: true, entry: preventive.update(id, req.body || {}) });
  } catch (e) { res.status(400).json({ error: (e && e.message) || 'Invalid' }); }
});
app.post('/api/preventive/resolve', fleetProtect, (req, res) => {
  const id = String((req.body || {}).id || '');
  res.json({ ok: preventive.resolve(id) });
});
app.post('/api/preventive/reopen', fleetProtect, (req, res) => {
  const id = String((req.body || {}).id || '');
  res.json({ ok: preventive.reopen(id) });
});
app.post('/api/preventive/remove', fleetProtect, (req, res) => {
  const id = String((req.body || {}).id || '');
  res.json({ ok: preventive.remove(id) });
});

// ---- Manual fleet overrides (office-entered, persistent) ----
// The map's asset list is a base list embedded in fleet.html. These endpoints
// let the office correct a few fields per unit by hand - GPS pin, current
// meter hours, next-service date - or hide a unit, and have it persist across
// restarts and deploys and "seat" on the map, the plan and the directory.
app.get('/api/fleet/overrides', fleetProtect, (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({ overrides: overrides.getAll() });
});
app.post('/api/fleet/override', fleetEditor, (req, res) => {
  try {
    const body = req.body || {};
    const dg = String(body.dg || '').trim().toUpperCase();
    if (!dg) return res.status(400).json({ error: 'DG number is required' });
    const entry = overrides.set(dg, body, 'office');
    return res.json({ ok: true, dg, override: entry });
  } catch (e) {
    return res.status(400).json({ error: (e && e.message) || 'Invalid' });
  }
});
// Hire actions from the map: off-hire (return to yard or pending collection),
// and replacing a unit on a hire contract. Writes the hire status AND the map
// position/customer/status overrides, so the change shows on the map at once.
app.post('/api/fleet/hire-action', fleetEditor, (req, res) => {
  try {
    const b = req.body || {};
    const action = String(b.action || '');
    const dg = String(b.dg || '').trim().toUpperCase();
    if (!dg) throw new Error('Choose a generator');
    const date = (b.date && /^\d{4}-\d\d-\d\d/.test(String(b.date))) ? String(b.date).slice(0, 10) : new Date().toISOString().slice(0, 10);
    const YARD = { location: 'YARD', customer: 'WORK SHOP', lat: 24.3462062, lon: 54.4998379, status: 'Available' };
    const clean = (o) => { const out = {}; Object.keys(o).forEach((k) => { if (o[k] !== undefined && o[k] !== null && o[k] !== '') out[k] = o[k]; }); return out; };
    const eff = (u) => Object.assign({}, directory.get(u) || {}, overrides.get(u) || {});
    const site = (u) => { const e = eff(u); return { customer: e.customer, location: e.location, lat: e.lat, lon: e.lon }; };
    const pendingLoc = (loc) => String(loc || '').replace(/\s*—\s*PENDING COLLECTION.*$/i, '') + ' — PENDING COLLECTION';
    const note = String(b.note || '').slice(0, 200);

    if (action === 'offhire-yard' || action === 'offhire-pending') {
      if (action === 'offhire-yard') {
        overrides.set(dg, clean(Object.assign({ coordsLocked: true }, YARD)), 'office');
        hire.setStatus({ dg, offHire: true, since: date, note: note || 'Off-hired - returned to yard' });
      } else {
        const s0 = site(dg);
        overrides.set(dg, clean({ status: 'Off Hire', location: pendingLoc(s0.location) }), 'office');
        hire.setStatus({ dg, offHire: true, since: date, note: note || 'Off-hired - pending collection' });
      }
    } else if (action === 'replace') {
      const newDg = String(b.newDg || '').trim().toUpperCase();
      if (!newDg || newDg === dg) throw new Error('Choose the replacement generator');
      const s0 = site(dg);
      // The replacement takes over the old unit's contract site.
      overrides.set(newDg, clean({ status: 'On Hire', customer: s0.customer, location: s0.location, lat: s0.lat, lon: s0.lon, coordsLocked: true }), 'office');
      hire.setStatus({ dg: newDg, offHire: false, since: date, note: note || ('On hire - replaced ' + dg) });
      // The old unit comes off: back to yard, or left on site awaiting collection.
      if (String(b.oldTo || '') === 'pending') {
        overrides.set(dg, clean({ status: 'Off Hire', location: pendingLoc(s0.location) }), 'office');
      } else {
        overrides.set(dg, clean(Object.assign({ coordsLocked: true }, YARD)), 'office');
      }
      hire.setStatus({ dg, offHire: true, since: date, note: note || ('Off-hired - replaced by ' + newDg) });
    } else {
      throw new Error('Unknown action');
    }
    res.json({ ok: true });
  } catch (e) {
    res.status(400).json({ error: (e && e.message) || 'Failed' });
  }
});

// Clear a unit's override entirely (revert to the base list).
app.post('/api/fleet/override/clear', fleetEditor, (req, res) => {
  const dg = String((req.body || {}).dg || '').trim().toUpperCase();
  if (!dg) return res.status(400).json({ error: 'DG number is required' });
  const cleared = overrides.clear(dg);
  return res.json({ ok: true, dg, cleared });
});

// ---- Data backup (download everything as one JSON file) ----
// "Keep a backup file / make data safe": one click exports the full live state
// - service log, manual overrides, reminders, breakdowns and hire status - so
// the office always has an off-server copy of the data.
app.get('/api/fleet/backup', fleetProtect, (req, res) => {
  const safe = (fn, dflt) => { try { return fn(); } catch (_) { return dflt; } };
  const bundle = {
    exportedAt: new Date().toISOString(),
    app: 'deluxe-group-portal',
    service: safe(() => serviceLog.getAll(), []),
    overrides: safe(() => overrides.getAll(), {}),
    reminders: safe(() => reminders.getAll(), []),
    breakdowns: safe(() => breakdowns.getAll(), []),
    hire: safe(() => hire.getAll(), []),
    recovery: safe(() => recovery.dump(), []),
  };
  const stamp = new Date().toISOString().slice(0, 10);
  res.set('Cache-Control', 'no-store');
  res.set('Content-Type', 'application/json');
  res.set('Content-Disposition', 'attachment; filename="deluxe-backup-' + stamp + '.json"');
  res.send(JSON.stringify(bundle, null, 2));
});

// On-hire / off-hire status for a generator.
app.post('/api/hire/set', fleetEditor, (req, res) => {
  try { res.json({ ok: true, entry: hire.setStatus(req.body || {}) }); }
  catch (e) { res.status(400).json({ error: (e && e.message) || 'Invalid' }); }
});
app.get('/api/hire', fleetProtect, (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({ hire: hire.getAll() });
});
// Morning WhatsApp service reminder: preview the digest, or send it now.
app.get('/api/service/alert/preview', fleetProtect, (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json(serviceAlert.preview());
});
app.post('/api/service/alert/send', fleetProtect, async (req, res) => {
  try { res.json(await serviceAlert.sendDigest({ force: true })); }
  catch (e) { res.status(500).json({ error: (e && e.message) || 'Send failed' }); }
});
app.get('/api/service/photo', fleetProtect, (req, res) => {
  const photo = serviceLog.getPhoto(req.query.dg);
  if (!photo) return res.status(404).json({ error: 'No photo' });
  res.set('Cache-Control', 'no-store');
  res.json({ photo });
});
app.post('/api/service/remove', fleetProtect, (req, res) => {
  serviceLog.remove((req.body || {}).dg);
  res.json({ ok: true });
});
// The technician-facing service page (shareable link). Its CSP additionally
// permits the Tesseract OCR library (loaded on demand from jsDelivr) for the
// optional "auto-read hours from photo" feature; everything else is same-origin.
app.get(['/entry', '/manual'], (req, res) => {
  // This page's inline script + its Save/Update buttons (onclick) need a
  // page-scoped CSP; the strict global CSP would block them. Also allow the
  // optional Tesseract OCR library (jsDelivr) + its web worker/wasm.
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; script-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net; "
      + "style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; "
      + "connect-src 'self' https://cdn.jsdelivr.net; font-src 'self' data:; "
      + "worker-src 'self' blob:; manifest-src 'self';"
  );
  res.set('Cache-Control', 'no-cache');
  res.sendFile(path.join(__dirname, 'entry.html'), { cacheControl: false });
});

app.get('/service', (req, res) => {
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; "
      + "script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' https://cdn.jsdelivr.net blob:; "
      + "style-src 'self' 'unsafe-inline'; "
      + "img-src 'self' data: blob:; "
      + "connect-src 'self' https://cdn.jsdelivr.net; "
      + "worker-src 'self' blob:; font-src 'self' data:; manifest-src 'self';"
  );
  res.set('Cache-Control', 'no-cache');
  res.sendFile(path.join(__dirname, 'service.html'), { cacheControl: false });
});

// ---------- Daily servicing schedule (two teams) ----------
app.get('/api/schedule', fleetProtect, (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json(schedule.get(req.query.date));
});
app.post('/api/schedule/add', fleetProtect, (req, res) => {
  const b = req.body || {};
  try { res.json(schedule.add(b.date, b.team, b.dg, b.note)); }
  catch (e) { res.status(400).json({ error: (e && e.message) || 'Invalid' }); }
});
app.post('/api/schedule/update', fleetProtect, (req, res) => {
  const b = req.body || {};
  try { res.json(schedule.update(b.date, b.team, b.dg, b.done)); }
  catch (e) { res.status(400).json({ error: (e && e.message) || 'Invalid' }); }
});
app.post('/api/schedule/remove', fleetProtect, (req, res) => {
  const b = req.body || {};
  try { res.json(schedule.remove(b.date, b.team, b.dg)); }
  catch (e) { res.status(400).json({ error: (e && e.message) || 'Invalid' }); }
});
app.get('/schedule', (req, res) => {
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; "
      + "img-src 'self' data:; connect-src 'self'; font-src 'self' data:; manifest-src 'self';"
  );
  res.set('Cache-Control', 'no-cache');
  res.sendFile(path.join(__dirname, 'schedule.html'), { cacheControl: false });
});

// ---------- Morning route plan ----------
// Each generator's location / GPS pin / customer, for the area-grouped morning
// route plan. Cached from the fleet map's data (see directory.js).
// Asset master: add a generator from the portal. It appears in the directory,
// the genset list, the home page count and the service views straight away.
const assetMaster = require('./assets');
app.get('/shifts-live', (req, res) => {
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; "
      + "img-src 'self' data:; connect-src 'self'; font-src 'self' data:; manifest-src 'self';"
  );
  res.set('Cache-Control', 'no-cache');
  res.sendFile(path.join(__dirname, 'shifts-live.html'), { cacheControl: false });
});
app.get('/assets-master', (req, res) => {
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; "
      + "img-src 'self' data:; connect-src 'self'; font-src 'self' data:; manifest-src 'self';"
  );
  res.set('Cache-Control', 'no-cache');
  res.sendFile(path.join(__dirname, 'assets-master.html'), { cacheControl: false });
});
app.get('/api/assets', fleetProtect, (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({ assets: assetMaster.getAll(), companies: assetMaster.COMPANIES, statuses: assetMaster.STATUSES });
});
app.post('/api/assets/add', fleetEditor, (req, res) => {
  try {
    // Include hidden (deleted) units too, so a deleted DG is restored, not duplicated.
    const existing = new Set([...Object.keys(directory.getMap()), ...assetMaster.getAll().map((x) => x.dg)]);
    const a = assetMaster.add(req.body || {}, existing);
    // On Hire units are on hire; anything else starts off hire in the yard.
    try {
      hire.setStatus({ dg: a.dg, offHire: a.status !== 'On Hire', since: new Date().toISOString().slice(0, 10), note: 'Added to asset master' });
    } catch (_) { /* best-effort */ }
    res.json({ ok: true, asset: a });
  } catch (e) {
    res.status(400).json({ error: (e && e.message) || 'Could not add generator' });
  }
});
app.post('/api/assets/remove', fleetEditor, (req, res) => {
  res.json({ ok: assetMaster.remove((req.body || {}).dg) });
});
// Edit any unit's details (built in or added from the asset master). Changes are
// stored as overrides, so they survive restarts and deploys, and every page reads
// them through the same directory (dashboard, home, map, service lists).
app.post('/api/assets/details', fleetEditor, (req, res) => {
  const b = req.body || {};
  const dg = String(b.dg || '').trim().toUpperCase();
  if (!/^DG-\d{1,5}$/.test(dg)) return res.status(400).json({ error: 'DG number must look like DG-874' });
  if (!directory.get(dg)) return res.status(404).json({ error: dg + ' is not in the fleet list.' });
  const patch = {};
  if (b.brand !== undefined) patch.brand = String(b.brand).trim().slice(0, 60);
  if (b.serial !== undefined) patch.serial = String(b.serial).trim().slice(0, 60);
  if (b.company !== undefined) patch.company = String(b.company).trim().slice(0, 80);
  if (b.status !== undefined) patch.status = String(b.status).trim().slice(0, 40);
  if (b.location !== undefined) patch.location = String(b.location).trim().slice(0, 120);
  if (b.customer !== undefined) patch.customer = String(b.customer).trim().slice(0, 120);
  if (b.kva !== undefined && b.kva !== '') {
    const k = Number(b.kva);
    if (!isFinite(k) || k < 1 || k > 5000) return res.status(400).json({ error: 'kVA must be between 1 and 5000' });
    patch.kva = k;
  }
  if (b.rate !== undefined && b.rate !== '') {
    const r = Number(b.rate);
    if (!isFinite(r) || r < 0) return res.status(400).json({ error: 'Rate must be a positive number' });
    patch.rate = r;
  }
  if (!Object.keys(patch).length) return res.status(400).json({ error: 'Nothing to change' });
  try {
    const entry = overrides.set(dg, patch, 'office');
    return res.json({ ok: true, dg, override: entry });
  } catch (e) {
    return res.status(400).json({ error: (e && e.message) || 'Could not save' });
  }
});

// Delete = hide the unit everywhere (map, dashboard, home, plan). Nothing is
// erased, so Restore brings it back with its history.
app.post('/api/assets/delete', fleetEditor, (req, res) => {
  const dg = String((req.body || {}).dg || '').trim().toUpperCase();
  if (!/^DG-\d{1,5}$/.test(dg)) return res.status(400).json({ error: 'DG number must look like DG-874' });
  overrides.set(dg, { removed: true }, 'office');
  return res.json({ ok: true, dg, removed: true });
});
app.post('/api/assets/restore', fleetEditor, (req, res) => {
  const dg = String((req.body || {}).dg || '').trim().toUpperCase();
  if (!/^DG-\d{1,5}$/.test(dg)) return res.status(400).json({ error: 'DG number must look like DG-874' });
  overrides.set(dg, { removed: false }, 'office');
  return res.json({ ok: true, dg, removed: false });
});
// Every unit the office can see or has deleted, with its current details.
app.get('/api/assets/all', fleetProtect, (req, res) => {
  res.set('Cache-Control', 'no-store');
  const dir = directory.getMap();
  const ov = overrides.getAll();
  const storeRows = {};
  assetMaster.getAll().forEach((a) => { storeRows[a.dg] = a; });
  const visible = Object.keys(dir).map((dg) => Object.assign({}, dir[dg], { dg, source: storeRows[dg] ? 'asset master' : 'built in', removed: false }));
  // Deleted units: show their last known details (asset master rows keep them).
  const hidden = Object.keys(ov).filter((dg) => ov[dg].removed && !dir[dg]).map((dg) => Object.assign({}, storeRows[dg] || {}, { dg, source: storeRows[dg] ? 'asset master' : 'built in', removed: true }));
  res.json({ units: visible.concat(hidden), statuses: assetMaster.STATUSES, companies: assetMaster.COMPANIES });
});
// Daily log: spare-part issues and breakdowns (see server/dailylog.js).
// Netsonic export upload: staged for review only (see server/netsonic-import.js).
require('./netsonic-import').register(app, { fleetProtect });
app.get('/management', (req, res) => {
  res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; font-src 'self' data:;");
  res.set('Cache-Control', 'no-cache');
  res.sendFile(path.join(__dirname, 'management.html'), { cacheControl: false });
});
app.get('/netsonic-import', (req, res) => {
  res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; font-src 'self' data:;");
  res.set('Cache-Control', 'no-cache');
  res.sendFile(path.join(__dirname, 'netsonic-import.html'), { cacheControl: false });
});
// WhatsApp intake: technician messages wait in a review inbox (see server/whatsapp-intake.js).
require('./whatsapp-intake').register(app, { fleetProtect, serviceLog, breakdowns, directory });
// Third-party test certificates per DG: upload, check, and send to the customer on WhatsApp.
require('./certificates').register(app, { fleetProtect, secret: FLEET_SECRET, sites });
// Company email follow-ups: enquiries, customers and vendors (see server/followups.js).
require('./followups').register(app, { fleetProtect });
// Repair and rewinding guide: quotation process, scope of work templates, parts and bearings (staff only).
app.get('/repair-guide', (req, res) => {
  res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; font-src 'self' data:; manifest-src 'self';");
  res.set('Cache-Control', 'no-cache');
  res.sendFile(path.join(__dirname, 'repair-guide.html'), { cacheControl: false });
});
app.get('/followups', (req, res) => {
  res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; font-src 'self' data:; manifest-src 'self';");
  res.set('Cache-Control', 'no-cache');
  res.sendFile(path.join(__dirname, 'followups.html'), { cacheControl: false });
});
app.get('/certificates', (req, res) => {
  res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; font-src 'self' data:; frame-src 'self';");
  res.set('Cache-Control', 'no-cache');
  res.sendFile(path.join(__dirname, 'certificates.html'), { cacheControl: false });
});
app.get('/whatsapp-inbox', (req, res) => {
  res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; font-src 'self' data:;");
  res.set('Cache-Control', 'no-cache');
  res.sendFile(path.join(__dirname, 'whatsapp-inbox.html'), { cacheControl: false });
});
const dailylog = require('./dailylog');
app.get('/daily-log', (req, res) => {
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; "
      + "img-src 'self' data:; connect-src 'self'; font-src 'self' data:; manifest-src 'self';"
  );
  res.set('Cache-Control', 'no-cache');
  res.sendFile(path.join(__dirname, 'daily-log.html'), { cacheControl: false });
});
app.get('/api/dailylog', fleetProtect, (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json(dailylog.forDate(req.query.date));
});
app.post('/api/dailylog/add', fleetProtect, (req, res) => {
  try { res.json({ ok: true, item: dailylog.add(req.body || {}) }); }
  catch (e) { res.status(400).json({ error: (e && e.message) || 'Could not save' }); }
});
app.post('/api/dailylog/update', fleetProtect, (req, res) => {
  try { res.json({ ok: true, item: dailylog.update(String((req.body || {}).id || ''), req.body || {}) }); }
  catch (e) { res.status(400).json({ error: (e && e.message) || 'Could not update' }); }
});
app.post('/api/dailylog/remove', fleetProtect, (req, res) => {
  res.json({ ok: dailylog.remove(String((req.body || {}).id || '')) });
});
app.get('/api/fleet/directory', fleetProtect, (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({ directory: directory.getMap() });
});
app.get('/plan', (req, res) => {
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; "
      + "img-src 'self' data:; connect-src 'self'; font-src 'self' data:; manifest-src 'self';"
  );
  res.set('Cache-Control', 'no-cache');
  res.sendFile(path.join(__dirname, 'plan.html'), { cacheControl: false });
});

// Service Run Sheet — pick today's units, auto-build a route (farthest-first),
// draw a real Leaflet map (same-origin /tiles proxy) and print a team run report
// (map + timeline + job sheets). Runs entirely off /api/service/status.
app.get(['/runsheet', '/run-sheet', '/route-plan'], (req, res) => {
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; "
      + "script-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net; "
      + "style-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net; "
      + "img-src 'self' data: https:; connect-src 'self'; font-src 'self' data:; "
      + "manifest-src 'self'; worker-src 'self';"
  );
  res.set('Cache-Control', 'no-cache');
  res.sendFile(path.join(__dirname, 'runsheet.html'), { cacheControl: false });
});

// Hire status: on-hire vs off-hire (returned to yard / not returned), printable.
app.get(['/hire-status', '/hirelist', '/onoffhire'], (req, res) => {
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; "
      + "img-src 'self' data:; connect-src 'self'; font-src 'self' data:; manifest-src 'self';"
  );
  res.set('Cache-Control', 'no-cache');
  res.sendFile(path.join(__dirname, 'hire-status.html'), { cacheControl: false });
});

// Cost Control: every bill, petty cash, loans and fuel - tied to each genset.
app.get(['/costs', '/cost-control', '/expenses', '/finance'], (req, res) => {
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; "
      + "img-src 'self' data:; connect-src 'self'; font-src 'self' data:; manifest-src 'self';"
  );
  res.set('Cache-Control', 'no-cache');
  res.sendFile(path.join(__dirname, 'cost-control.html'), { cacheControl: false });
});

// Netsonic ERP integration console (two-company: Heavy rental + Energy repair/rewind).
app.get(['/netsonic', '/integration', '/erp'], (req, res) => {
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; "
      + "img-src 'self' data:; connect-src 'self'; font-src 'self' data:; manifest-src 'self';"
  );
  res.set('Cache-Control', 'no-cache');
  res.sendFile(path.join(__dirname, 'netsonic.html'), { cacheControl: false });
});

// Executive cost dashboard — boss-facing revenue/cost/profit + reconciliation.
app.get(['/exec', '/exec-dashboard', '/executive', '/finance-dashboard', '/boss'], (req, res) => {
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; "
      + "img-src 'self' data:; connect-src 'self'; font-src 'self' data:; manifest-src 'self';"
  );
  res.set('Cache-Control', 'no-cache');
  res.sendFile(path.join(__dirname, 'exec-dashboard.html'), { cacheControl: false });
});

// Reconciliation day-book + Tally / CSV export.
app.get(['/reconcile', '/reconciliation'], (req, res) => {
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; "
      + "img-src 'self' data:; connect-src 'self'; font-src 'self' data:; manifest-src 'self';"
  );
  res.set('Cache-Control', 'no-cache');
  res.sendFile(path.join(__dirname, 'reconcile.html'), { cacheControl: false });
});


// Netsonic integration — cost & ROI + live per-genset cost dashboard.
app.get(['/netsonic-cost', '/netsonic-costing', '/integration-cost', '/erp-cost'], (req, res) => {
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; "
      + "img-src 'self' data:; connect-src 'self'; font-src 'self' data:; manifest-src 'self';"
  );
  res.set('Cache-Control', 'no-cache');
  res.sendFile(path.join(__dirname, 'netsonic-cost.html'), { cacheControl: false });
});

// Service plan grouped by AREA - a live, print-ready list of on-hire units due
// / overdue for service, grouped by area so the team can clear a zone at a time.
app.get(['/service-areas', '/servicebyarea', '/area-plan', '/service-plan-area'], (req, res) => {
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; "
      + "img-src 'self' data:; connect-src 'self'; font-src 'self' data:; manifest-src 'self';"
  );
  res.set('Cache-Control', 'no-cache');
  res.sendFile(path.join(__dirname, 'serviceplan-area.html'), { cacheControl: false });
});

// Consolidated: the old static "Service Plan PDF" is superseded by the live,
// print-ready by-area plan. Keep the URL working — redirect to /service-areas.
app.get('/serviceplan', (req, res) => res.redirect(301, '/service-areas'));
// Service-team vehicle utilisation report: per tracked van, how the last N days
// split between servicing (at a genset), idle at the yard, other stops and
// driving. Reads /api/team/utilisation (Total Secure GPS). Print-to-PDF.
app.get('/team', (req, res) => {
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; "
      + "img-src 'self' data:; connect-src 'self'; font-src 'self' data:; manifest-src 'self';"
  );
  res.set('Cache-Control', 'no-cache');
  res.sendFile(path.join(__dirname, 'team.html'), { cacheControl: false });
});
// LPO / billing tracker page: every on-hire genset with its PO number and the
// monthly timesheet + invoice status (uses /api/service/status for the live
// on-hire list and /api/lpo for the saved billing data).
app.get('/lpo', (req, res) => {
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; "
      + "img-src 'self' data:; connect-src 'self'; font-src 'self' data:; manifest-src 'self';"
  );
  res.set('Cache-Control', 'no-cache');
  res.sendFile(path.join(__dirname, 'lpo.html'), { cacheControl: false });
});

// Fleet P&L: rental income (rate x time on hire) vs costs (service / breakdown / parts).
app.get('/pnl', (req, res) => {
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; "
      + "img-src 'self' data:; connect-src 'self'; font-src 'self' data:; manifest-src 'self';"
  );
  res.set('Cache-Control', 'no-cache');
  res.sendFile(path.join(__dirname, 'pnl.html'), { cacheControl: false });
});

// Public rental marketing site (no login) - also installable as an app.
// Search engines: only the public rental pages are open to crawlers; everything else is private.
function publicBase() { return String(process.env.PUBLIC_URL || 'https://deluxe-group-portal.onrender.com').replace(/\/+$/, ''); }
app.get('/robots.txt', (req, res) => {
  res.type('text/plain').send([
    'User-agent: *', 'Allow: /rent', 'Allow: /install', 'Disallow: /',
    'Sitemap: ' + publicBase() + '/sitemap.xml', '',
  ].join('\n'));
});
app.get('/sitemap.xml', (req, res) => {
  const pages = ['/rent', '/install'];
  res.type('application/xml').send(
    '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    pages.map((p) => '  <url><loc>' + publicBase() + p + '</loc></url>').join('\n') + '\n</urlset>\n'
  );
});
app.get('/rent', (req, res) => {
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; "
      + "img-src 'self' data:; connect-src 'self'; font-src 'self' data:; worker-src 'self' blob:; manifest-src 'self';"
  );
  res.set('Cache-Control', 'no-cache');
  res.sendFile(path.join(__dirname, 'rent.html'), { cacheControl: false });
});

// Office view of incoming rental enquiries.
app.get('/enquiries', (req, res) => {
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; "
      + "img-src 'self' data:; connect-src 'self'; font-src 'self' data:; manifest-src 'self';"
  );
  res.set('Cache-Control', 'no-cache');
  res.sendFile(path.join(__dirname, 'enquiries.html'), { cacheControl: false });
});

// Office dispatch board: assign a job (service / breakdown / other) to a
// technician and watch their live status. Fleet login.
app.get('/dispatch', (req, res) => {
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; "
      + "img-src 'self' data:; connect-src 'self'; font-src 'self' data:; manifest-src 'self';"
  );
  res.set('Cache-Control', 'no-cache');
  res.sendFile(path.join(__dirname, 'dispatch.html'), { cacheControl: false });
});

// Technician field app: the installed app opens at /tech and signs in with a
// PIN; /tech/<token> still works as a direct link. Bilingual, big buttons.
app.get(['/tech', '/tech/:token'], (req, res) => {
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; "
      + "img-src 'self' data:; connect-src 'self'; font-src 'self' data:; manifest-src 'self';"
  );
  res.set('Cache-Control', 'no-cache');
  res.sendFile(path.join(__dirname, 'tech.html'), { cacheControl: false });
});

// Pre-delivery (yard-out) inspection checklist - fill on screen and print/sign
// before a generator leaves the yard. Static printable form.
app.get(['/predelivery', '/yardcheck'], (req, res) => {
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; "
      + "img-src 'self' data:; connect-src 'self'; font-src 'self' data:; manifest-src 'self';"
  );
  res.set('Cache-Control', 'no-cache');
  res.sendFile(path.join(__dirname, 'predelivery.html'), { cacheControl: false });
});

// Workshop repair-tracking page (moved off the map). Fleet login.
app.get('/workshop', (req, res) => {
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; "
      + "img-src 'self' data:; connect-src 'self'; font-src 'self' data:; manifest-src 'self';"
  );
  res.set('Cache-Control', 'no-cache');
  res.sendFile(path.join(__dirname, 'workshop.html'), { cacheControl: false });
});

// Store keeper app: installed app opens at /store and signs in with a PIN.
app.get(['/store', '/store/:token'], (req, res) => {
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; "
      + "img-src 'self' data:; connect-src 'self'; font-src 'self' data:; manifest-src 'self';"
  );
  res.set('Cache-Control', 'no-cache');
  res.sendFile(path.join(__dirname, 'store.html'), { cacheControl: false });
});

// Procurement app (Hafeez): installed app opens at /proc, signs in with a PIN.
app.get(['/proc', '/proc/:token'], (req, res) => {
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; "
      + "img-src 'self' data:; connect-src 'self'; font-src 'self' data:; worker-src 'self' blob:; manifest-src 'self';"
  );
  res.set('Cache-Control', 'no-cache');
  res.sendFile(path.join(__dirname, 'proc.html'), { cacheControl: false });
});

// Generator size advisor: a customer says what they need to run (ACs, pumps,
// other load) and the page recommends the right kVA and lists which yard units
// are available to match. Static page + it uses /api/fleet/directory for stock.
app.get(['/sizing', '/advisor'], (req, res) => {
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; "
      + "img-src 'self' data:; connect-src 'self'; font-src 'self' data:; manifest-src 'self';"
  );
  res.set('Cache-Control', 'no-cache');
  res.sendFile(path.join(__dirname, 'sizing.html'), { cacheControl: false });
});

// Printable fleet utilisation report: which units run heavy (near 24h) vs light
// / standby, so the office can see usage at a glance and relax or tighten dates.
app.get(['/utilisation', '/usage'], (req, res) => {
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; "
      + "img-src 'self' data:; connect-src 'self'; font-src 'self' data:; manifest-src 'self';"
  );
  res.set('Cache-Control', 'no-cache');
  res.sendFile(path.join(__dirname, 'utilisation.html'), { cacheControl: false });
});

// ---------- Spare-parts issue tracking ----------
app.get('/api/spares', fleetProtect, (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({ items: spares.getAll(), statuses: spares.STATUSES });
});
app.post('/api/spares/add', fleetProtect, (req, res) => {
  try { res.json({ ok: true, item: spares.add(req.body || {}) }); }
  catch (e) { res.status(400).json({ error: (e && e.message) || 'Invalid' }); }
});
app.post('/api/spares/update', fleetProtect, (req, res) => {
  const b = req.body || {};
  try { res.json({ ok: true, item: spares.update(b.id, b.status) }); }
  catch (e) { res.status(400).json({ error: (e && e.message) || 'Invalid' }); }
});
app.post('/api/spares/remove', fleetProtect, (req, res) => {
  spares.remove((req.body || {}).id);
  res.json({ ok: true });
});
app.get('/spares', (req, res) => {
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; "
      + "img-src 'self' data:; connect-src 'self'; font-src 'self' data:; manifest-src 'self';"
  );
  res.set('Cache-Control', 'no-cache');
  res.sendFile(path.join(__dirname, 'spares.html'), { cacheControl: false });
});

// ---------- Customer site profiles ----------
// Where each customer site is (map pin), how harsh it is (dust -> normal vs
// premium rate), gate-pass access notes, generators deployed, and a
// post-delivery review. Reuses the same fleet login. See server/sites.js.
app.get('/api/sites', fleetProtect, (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({ sites: sites.getAll(), dustLevels: sites.DUST_LEVELS, rates: sites.RATES });
});
app.post('/api/sites/save', fleetEditor, (req, res) => {
  try { res.json({ ok: true, site: sites.save(req.body || {}) }); }
  catch (e) { res.status(400).json({ error: (e && e.message) || 'Invalid' }); }
});
app.post('/api/sites/remove', fleetEditor, (req, res) => {
  sites.remove((req.body || {}).id);
  res.json({ ok: true });
});
app.get('/api/sites/photo', fleetProtect, (req, res) => {
  const photo = sites.getPhoto(req.query.id);
  if (!photo) return res.status(404).json({ error: 'No photo' });
  res.set('Cache-Control', 'no-store');
  res.json({ photo });
});

// ---------- Recovery / Transport handover log ----------
// The transport team records every delivery / pickup from their phone: a photo
// of the genset on site, the exact GPS drop location, and (for a delivery) the
// customer's Emirates ID. On a delivery the GPS is pushed to the fleet override
// so the map pin is the real spot. See recovery.js / drivers.js.
//
// Drivers sign in with a name + 4-digit PIN (recoveryAuth accepts their driver
// token); the office can also reach it with the full fleet login.
function recoveryAuth(req, res, next) {
  const h = req.get('authorization') || '';
  const tok = h.replace(/^Bearer\s+/i, '').trim();
  const d = tok ? drivers.byToken(tok) : null;
  if (d) { req.driver = d; return next(); }
  return fleetProtect(req, res, next);
}
app.get('/api/recovery/names', (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({ drivers: drivers.names() });
});
app.post('/api/recovery/login', loginLimiter, (req, res) => {
  const b = req.body || {};
  const d = drivers.login(b.driver, b.pin);
  if (!d) return res.status(401).json({ error: 'Wrong PIN' });
  res.json({ ok: true, token: d.token, driver: { id: d.id, name: d.name } });
});
// Shift location (foreground only): the driver's own token identifies them. See
// server/shifts.js for what is stored and how long it is kept.
const shifts = require('./shifts');
function driverOnly(req, res, next) {
  const h = req.get('authorization') || '';
  const tok = h.replace(/^Bearer\s+/i, '').trim();
  const d = tok ? drivers.byToken(tok) : null;
  if (!d) return res.status(401).json({ error: 'Sign in to the Recovery app first' });
  req.driver = d;
  next();
}
app.get('/api/shift/status', driverOnly, (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json(Object.assign({ consentVersion: shifts.CONSENT_VERSION, retainDays: shifts.RETAIN_DAYS }, shifts.status(req.driver)));
});
app.post('/api/shift/start', driverOnly, (req, res) => {
  try { res.json({ ok: true, shift: shifts.start(req.driver, (req.body || {}).consent === true) }); }
  catch (e) { res.status(400).json({ error: (e && e.message) || 'Could not start' }); }
});
app.post('/api/shift/ping', driverOnly, (req, res) => {
  try { res.json(shifts.ping(req.driver, req.body || {})); }
  catch (e) { res.status(400).json({ error: (e && e.message) || 'Could not record' }); }
});
app.post('/api/shift/end', driverOnly, (req, res) => {
  res.json({ ok: true, shift: shifts.end(req.driver) });
});
// Office: who is on shift now and where they last reported (signed-in staff only).
app.get('/api/shift/live', fleetProtect, (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({ shifts: shifts.live(), retainDays: shifts.RETAIN_DAYS });
});
app.get('/api/recovery/dglist', recoveryAuth, (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({ directory: directory.getMap() });
});
app.get('/api/recovery', recoveryAuth, (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({ items: recovery.getAll({ dg: req.query.dg || '' }), types: recovery.TYPES });
});
app.get('/api/recovery/detail', recoveryAuth, (req, res) => {
  const d = recovery.getDetail(req.query.id);
  if (!d) return res.status(404).json({ error: 'Not found' });
  res.set('Cache-Control', 'no-store');
  res.json({ item: d });
});
app.post('/api/recovery/add', recoveryAuth, (req, res) => {
  try {
    const entry = recovery.save(req.body || {});
    // On a delivery with GPS, update the genset's map pin to the real drop spot.
    if (entry.type === 'delivery' && entry.lat != null && entry.lng != null) {
      try {
        overrides.set(entry.dg, {
          lat: entry.lat, lon: entry.lng,
          location: entry.locationName || undefined,
          customer: entry.customer || undefined,
          status: 'On Hire',
        }, 'recovery');
      } catch (_) { /* pin update is best-effort; the handover is still saved */ }
    }
    res.json({ ok: true, item: recovery.getDetail(entry.id) });
  } catch (e) { res.status(400).json({ error: (e && e.message) || 'Invalid' }); }
});
app.post('/api/recovery/remove', recoveryAuth, (req, res) => {
  recovery.remove((req.body || {}).id);
  res.json({ ok: true });
});
app.get('/api/recovery/photo', recoveryAuth, (req, res) => {
  const photo = recovery.getPhoto(req.query.id, req.query.which || 'genset');
  if (!photo) return res.status(404).json({ error: 'No photo' });
  res.set('Cache-Control', 'no-store');
  res.json({ photo });
});
// Full backup: every handover record with all photos and IDs, as one JSON file
// the office can save to a PC / Google Drive. Behind the recovery login.
app.get('/api/recovery/backup', recoveryAuth, (req, res) => {
  const all = recovery.dump();
  const stamp = new Date().toISOString().slice(0, 10);
  const body = JSON.stringify({ exportedAt: new Date().toISOString(), count: all.length, records: all }, null, 2);
  res.set('Cache-Control', 'no-store');
  res.set('Content-Type', 'application/json; charset=utf-8');
  res.set('Content-Disposition', 'attachment; filename="deluxe-recovery-backup-' + stamp + '.json"');
  res.send(body);
});
// Auto-read a photographed Emirates ID (number / name / expiry) to pre-fill the
// handover form. The image is only read, never stored by this call. Behind the
// fleet login; lights up when ANTHROPIC_API_KEY is set.
app.post('/api/recovery/scan-eid', recoveryAuth, express.raw({ type: ['image/*'], limit: '12mb' }), async (req, res) => {
  if (!req.body || !req.body.length) return res.status(400).json({ ok: false, fields: {}, message: 'No image received' });
  try {
    const mt = (req.get('content-type') || 'image/jpeg').split(';')[0].trim();
    res.json(await extractEmiratesId(req.body, mt));
  } catch (e) {
    console.error('Emirates ID extraction failed:', e && e.message);
    res.json({ ok: false, fields: {}, message: 'Auto-read failed - please enter the details manually' });
  }
});
app.get(['/recovery', '/handover', '/transport'], (req, res) => {
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; "
      + "img-src 'self' data: blob:; connect-src 'self'; font-src 'self' data:; "
      + "worker-src 'self' blob:; manifest-src 'self';"
  );
  res.setHeader('Permissions-Policy', 'geolocation=(self), camera=(self)');
  res.set('Cache-Control', 'no-cache');
  res.sendFile(path.join(__dirname, 'recovery.html'), { cacheControl: false });
});
// The site-profiles page. It embeds the same local Leaflet map (vendored,
// same-origin) with our tile proxy so the office can drop/see a site pin.
// Customer Sites page removed from the portal - redirect any old links home.
app.get('/sites', (req, res) => res.redirect(302, '/menu'));

// ---------- Breakdown log ----------
// Records generator breakdowns and their resolution, for response-time history
// and repeat-offender tracking. Same fleet login. See server/breakdowns.js.
app.get('/api/breakdowns', fleetProtect, (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({ breakdowns: breakdowns.getAll(), stats: breakdowns.stats() });
});
app.post('/api/breakdowns/add', fleetProtect, (req, res) => {
  try { res.json({ ok: true, item: breakdowns.add(req.body || {}) }); }
  catch (e) { res.status(400).json({ error: (e && e.message) || 'Invalid' }); }
});
app.post('/api/breakdowns/resolve', fleetProtect, (req, res) => {
  const b = req.body || {};
  try { res.json({ ok: true, item: breakdowns.resolve(b.id, b) }); }
  catch (e) { res.status(400).json({ error: (e && e.message) || 'Invalid' }); }
});
app.post('/api/breakdowns/reopen', fleetProtect, (req, res) => {
  try { res.json({ ok: true, item: breakdowns.reopen((req.body || {}).id) }); }
  catch (e) { res.status(400).json({ error: (e && e.message) || 'Invalid' }); }
});
app.post('/api/breakdowns/update', fleetProtect, (req, res) => {
  const b = req.body || {};
  try { res.json({ ok: true, item: breakdowns.update(b.id, b) }); }
  catch (e) { res.status(400).json({ error: (e && e.message) || 'Invalid' }); }
});
// ---------- Technician timesheet (attendance + overtime) ----------
// Technicians record their own day from the technician app (token only, same
// as the job list). The office sees and corrects everyone from the portal.
function currentMonthDubai() { return new Date(Date.now() + 4 * 3600 * 1000).toISOString().slice(0, 7); }
app.get('/api/tech/:token/timesheet', (req, res) => {
  res.set('Cache-Control', 'no-store');
  const t = technicians.byToken(req.params.token);
  if (!t) return res.status(404).json({ error: 'Unknown link' });
  const month = timesheet.cleanMonth(req.query.month) || currentMonthDubai();
  if (!timesheet.cleanMonth(month)) return res.status(400).json({ error: 'Month must be YYYY-MM' });
  res.json({ tech: { id: t.id, name: t.name }, month, rows: timesheet.forMonth(month, t.id), summary: timesheet.summary(month, [t.id])[0] });
});
app.post('/api/tech/:token/timesheet', (req, res) => {
  const t = technicians.byToken(req.params.token);
  if (!t) return res.status(404).json({ error: 'Unknown link' });
  try { res.json({ ok: true, item: timesheet.setDay(t, req.body || {}, 'technician') }); }
  catch (e) { res.status(400).json({ error: (e && e.message) || 'Invalid' }); }
});
app.get('/api/timesheet', fleetProtect, (req, res) => {
  res.set('Cache-Control', 'no-store');
  const month = timesheet.cleanMonth(req.query.month) || currentMonthDubai();
  if (!timesheet.cleanMonth(month)) return res.status(400).json({ error: 'Month must be YYYY-MM' });
  const techs = technicians.list().map((x) => ({ id: x.id, name: x.name }));
  res.json({ month, techs, rows: timesheet.forMonth(month), summary: timesheet.summary(month, techs.map((x) => x.id)) });
});
app.post('/api/timesheet/set', fleetProtect, (req, res) => {
  const b = req.body || {};
  const t = technicians.byId(b.tech);
  if (!t) return res.status(400).json({ error: 'Unknown technician' });
  try { res.json({ ok: true, item: timesheet.setDay(t, b, 'office') }); }
  catch (e) { res.status(400).json({ error: (e && e.message) || 'Invalid' }); }
});
// ---------- Generator timesheet (monthly sheet per generator and PO) ----------
app.get('/api/gensheets', fleetProtect, (req, res) => {
  res.set('Cache-Control', 'no-store');
  try { res.json({ month: gensheet.cleanMonth(req.query.month), sheets: gensheet.forMonth(req.query.month) }); }
  catch (e) { res.status(400).json({ error: (e && e.message) || 'Invalid' }); }
});
app.post('/api/gensheets/save', fleetProtect, (req, res) => {
  try { res.json({ ok: true, item: gensheet.save(req.body || {}) }); }
  catch (e) { res.status(400).json({ error: (e && e.message) || 'Invalid' }); }
});
app.post('/api/gensheets/remove', fleetProtect, (req, res) => {
  res.json({ ok: gensheet.remove(String((req.body || {}).id || '')) });
});
app.get('/pricelist', (req, res) => {
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; "
      + "img-src 'self' data:; connect-src 'self'; font-src 'self' data:;"
  );
  res.set('Cache-Control', 'no-cache');
  res.sendFile(path.join(__dirname, 'pricelist.html'), { cacheControl: false });
});
app.get('/gensheet', (req, res) => {
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; "
      + "img-src 'self' data:; connect-src 'self'; font-src 'self' data:; manifest-src 'self';"
  );
  res.set('Cache-Control', 'no-cache');
  res.sendFile(path.join(__dirname, 'gensheet.html'), { cacheControl: false });
});

app.get('/timesheet', (req, res) => {
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; "
      + "img-src 'self' data:; connect-src 'self'; font-src 'self' data:; manifest-src 'self';"
  );
  res.set('Cache-Control', 'no-cache');
  res.sendFile(path.join(__dirname, 'timesheet.html'), { cacheControl: false });
});

app.post('/api/breakdowns/remove', fleetProtect, (req, res) => {
  breakdowns.remove((req.body || {}).id);
  res.json({ ok: true });
});

// ---------- Generator profile / life history ----------
// A per-generator record that merges three sources into one timeline:
//   - the live service log (serviceLog.history),
//   - the live breakdown log (breakdowns filtered by DG),
//   - and the office-entered profile (identity, serials, purchase, and any
//     historical service/breakdown/purchase records) from gensets.js.
function gensetServiceRecord(dg) {
  const d = String(dg || '').trim().toUpperCase();
  return serviceLog.getAll().find((x) => String(x.dg || '').trim().toUpperCase() === d) || null;
}
// List of every generator for the picker, with the basics for the header.
app.get('/api/genset/list', fleetProtect, (req, res) => {
  res.set('Cache-Control', 'no-store');
  const map = directory.getMap();
  const svc = {};
  serviceLog.getAll().forEach((x) => { svc[String(x.dg || '').trim().toUpperCase()] = x; });
  const keys = new Set(Object.keys(map));
  Object.keys(svc).forEach((k) => keys.add(k));
  gensets.allKeys().forEach((k) => keys.add(k));
  const list = Array.from(keys).filter(Boolean).map((k) => {
    const m = map[k] || {}; const s = svc[k] || {};
    return { dg: k, kva: m.kva || '', brand: m.brand || '', company: m.company || '', status: m.status || '', customer: m.customer || '', location: m.location || '', hours: s.currentHours != null ? s.currentHours : (s.hours != null ? s.hours : null) };
  }).sort((a, b) => a.dg.localeCompare(b.dg, undefined, { numeric: true }));
  res.json({ gensets: list });
});
// Full aggregated profile for one generator.
app.get('/api/genset', fleetProtect, (req, res) => {
  res.set('Cache-Control', 'no-store');
  const dg = String(req.query.dg || '').trim().toUpperCase();
  if (!dg) return res.status(400).json({ error: 'dg required' });
  const dir = directory.get(dg) || {};
  const svc = gensetServiceRecord(dg) || {};
  const profile = gensets.get(dg);
  const liveServices = (Array.isArray(svc.history) ? svc.history : []).filter((h) => h && h.service).map((h) => ({
    date: h.date, hours: h.hours, by: h.technician || '', nextService: h.nextService || null,
    checks: h.checks || {}, source: 'log',
  }));
  const liveBreakdowns = breakdowns.getAll().filter((b) => String(b.dg || '').trim().toUpperCase() === dg).map((b) => ({
    id: b.id, date: (b.reportedAt || b.createdAt || '').slice(0, 10), issue: b.symptom || b.notes || '', category: b.category || '',
    cause: b.cause || '', status: b.status, priority: b.priority, resolvedAt: b.resolvedAt, source: 'log',
  }));
  const repairJobs = repairdiv.forDg(dg).map((j) => ({
    jobNo: j.jobNo, date: j.dateIn, fault: j.fault, workDone: j.workDone, status: j.status, total: j.total, technician: j.technician,
  }));
  const stats = {
    totalServices: liveServices.length + (profile.services || []).length,
    totalBreakdowns: liveBreakdowns.length + (profile.breakdowns || []).length,
    openBreakdowns: liveBreakdowns.filter((b) => b.status !== 'Resolved').length,
    totalRepairs: repairJobs.length,
    currentHours: svc.currentHours != null ? svc.currentHours : (svc.hours != null ? svc.hours : null),
    lastServiceDate: svc.date || null,
    nextService: svc.nextService != null ? svc.nextService : null,
    nextServiceDate: svc.nextServiceDate || null,
  };
  const cost = costs.forDg(dg);   // full cost-to-date (fuel, service, parts, breakdown, other)
  const costByType = {};
  cost.rows.forEach((c) => { costByType[c.type] = (costByType[c.type] || 0) + (Number(c.amount) || 0); });
  stats.totalCost = cost.total;
  const inc = income.forDg(dg);   // hire invoices billed against this unit (history only, not P&L)
  stats.totalIncome = inc.total;
  res.json({
    dg,
    header: { kva: dir.kva || profile.kva || '', brand: dir.brand || profile.make || '', company: dir.company || '', status: dir.status || '', customer: dir.customer || '', location: dir.location || '' },
    profile, liveServices, liveBreakdowns, repairJobs, stats,
    cost: { total: cost.total, count: cost.count, byType: costByType, rows: cost.rows },
    income: { total: inc.total, count: inc.count, rows: inc.rows },
  });
});
app.post('/api/genset/save', fleetProtect, (req, res) => {
  try { res.json({ ok: true, profile: gensets.saveProfile((req.body || {}).dg, req.body || {}, 'office') }); }
  catch (e) { res.status(400).json({ ok: false, error: e.message }); }
});
app.post('/api/genset/add', fleetProtect, (req, res) => {
  const b = req.body || {};
  try { res.json({ ok: true, item: gensets.addRecord(b.dg, b.list, b.rec || {}, 'office') }); }
  catch (e) { res.status(400).json({ ok: false, error: e.message }); }
});
app.post('/api/genset/remove', fleetProtect, (req, res) => {
  const b = req.body || {};
  res.json({ ok: gensets.removeRecord(b.dg, b.list, b.id) });
});
// Problem generators: every unit with 2+ breakdowns in its whole history
// (live breakdown log + manually-entered past breakdowns), worst first.
app.get('/api/genset/problems', fleetProtect, (req, res) => {
  res.set('Cache-Control', 'no-store');
  const map = directory.getMap();
  const counts = {};
  const bump = (dg, dt, open) => {
    const k = String(dg || '').trim().toUpperCase(); if (!k) return;
    const c = counts[k] || (counts[k] = { total: 0, open: 0, last: '' });
    c.total++; if (open) c.open++;
    const d = (dt || '').slice(0, 10); if (d > c.last) c.last = d;
  };
  breakdowns.getAll().forEach((b) => bump(b.dg, b.reportedAt || b.createdAt, b.status !== 'Resolved'));
  gensets.allKeys().forEach((dg) => (gensets.get(dg).breakdowns || []).forEach((x) => bump(dg, x.date, false)));
  const list = Object.keys(counts).map((dg) => {
    const m = map[dg] || {}; const c = counts[dg];
    return { dg, total: c.total, open: c.open, last: c.last, kva: m.kva || '', brand: m.brand || '', customer: m.customer || '', status: m.status || '' };
  }).filter((x) => x.total >= 2).sort((a, b) => (b.total - a.total) || String(b.last).localeCompare(String(a.last)));
  res.json({ problems: list });
});
// Long-term rent-out targeting: mark / list units actively being pitched.
app.get('/api/promote/targets', fleetProtect, (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({ targets: gensets.targets() });
});
app.post('/api/promote/target', fleetProtect, (req, res) => {
  const b = req.body || {};
  try { res.json({ ok: true, profile: gensets.setTarget(b.dg, b.on, b.note || '', 'office') }); }
  catch (e) { res.status(400).json({ ok: false, error: e.message }); }
});
// Full backup of every generator profile, as one dated JSON file.
app.get('/api/genset/backup', fleetProtect, (req, res) => {
  const stamp = new Date().toISOString().slice(0, 10);
  res.set('Cache-Control', 'no-store');
  res.set('Content-Type', 'application/json; charset=utf-8');
  res.set('Content-Disposition', 'attachment; filename="deluxe-generator-profiles-' + stamp + '.json"');
  res.send(JSON.stringify(Object.assign({ exportedAt: new Date().toISOString() }, gensets.dump()), null, 2));
});

// ---------- Cost ledger (fleet P&L) ----------
app.get('/api/costs', fleetProtect, (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({ costs: costs.getAll() });
});
app.post('/api/costs/add', fleetProtect, (req, res) => {
  try { res.json({ ok: true, item: costs.add(req.body || {}) }); }
  catch (e) { res.status(400).json({ error: (e && e.message) || 'Invalid' }); }
});
app.post('/api/costs/remove', fleetProtect, (req, res) => {
  res.json({ ok: !!costs.remove((req.body || {}).id) });
});

// ---------- Cost Control: finance overview + petty cash + loans ----------
const cashbook = require('./cashbook');
// One call powers the Cost Control page: every cost, a roll-up, petty-cash
// balance and loans outstanding - so every bill is accounted for.
app.get('/api/finance', fleetProtect, (req, res) => {
  res.set('Cache-Control', 'no-store');
  const q = { from: req.query.from, to: req.query.to, dg: req.query.dg };
  res.json({
    costs: costs.getAll(),
    summary: costs.summary(q),
    petty: { entries: cashbook.all().petty, balance: cashbook.pettyBalance() },
    loans: { entries: cashbook.all().loans, summary: cashbook.loansSummary() },
    types: costs.TYPES, paidFrom: costs.PAID_FROM, loanTypes: cashbook.LOAN_TYPES,
  });
});
// Full cost-to-date for one generator (all categories).
app.get('/api/finance/genset', fleetProtect, (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json(costs.forDg(req.query.dg || ''));
});
// Executive finance view: revenue, cost, profit, margin, per-company + per-genset
// P&L and the reconciliation that proves every dirham is accounted for.
const finance = require('./finance');
// Issues per month from the cost ledger. An "issue" is one distinct issue or bill
// number (a spares issue with several lines counts once); a manual entry with no
// number counts as one.
function monthlyIssues() {
  const by = {};
  (costs.getAll() || []).forEach((e) => {
    const m = String(e.date || '').slice(0, 7);
    if (!/^\d{4}-\d{2}$/.test(m)) return;
    const b = by[m] || (by[m] = { docs: new Set(), entries: 0, amount: 0, byType: {} });
    b.entries += 1;
    b.amount += Number(e.amount) || 0;
    b.docs.add(e.billNo || e.ref || e.id);
    const t = e.type || 'other';
    b.byType[t] = (b.byType[t] || 0) + 1;
  });
  return Object.keys(by).sort().map((m) => ({
    month: m, issues: by[m].docs.size, entries: by[m].entries,
    amount: Math.round(by[m].amount * 100) / 100, byType: by[m].byType,
  }));
}
// Monthly profit per company for generators (Deluxe Heavy and Deluxe Energy).
app.get('/api/profit/monthly', fleetProtect, (req, res) => {
  res.set('Cache-Control', 'no-store');
  const month = String(req.query.month || '');
  if (!/^\d{4}-\d{2}$/.test(month)) return res.status(400).json({ error: 'month must be YYYY-MM', months: monthlyProfit.months() });
  const company = String(req.query.company || '');
  const body = monthlyProfit.summary(month);
  if (company === 'Heavy' || company === 'Energy') body.units = monthlyProfit.byUnit(month, company);
  body.months = monthlyProfit.months();
  res.json(body);
});
// ---------- Customer follow-ups, fuel log, idle units ----------
// Who made a log entry: the editor's own ID, or the shared login name.
function fleetWho(req) { return (req.fleet && req.fleet.username) || 'shared login'; }

app.get('/api/contracts/ending', fleetProtect, (req, res) => {
  res.set('Cache-Control', 'no-store');
  const days = Number(req.query.days) || 14;
  res.json({ days, items: contracts.ending(days) });
});

app.get('/api/idle', fleetProtect, (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({ items: contracts.idleUnits() });
});

app.post('/api/outreach/log', fleetProtect, (req, res) => {
  try { res.json({ ok: true, entry: outreach.add(req.body || {}, fleetWho(req)) }); }
  catch (e) { res.status(400).json({ error: (e && e.message) || 'Invalid' }); }
});

app.get('/api/outreach', fleetProtect, (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({ items: outreach.recent(Number(req.query.limit) || 30) });
});

app.get('/api/fuel', fleetProtect, (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({ entries: fuel.recent(200), summary: fuel.summary() });
});

app.post('/api/fuel/add', fleetProtect, (req, res) => {
  try { res.json({ ok: true, entry: fuel.add(req.body || {}, fleetWho(req)) }); }
  catch (e) { res.status(400).json({ error: (e && e.message) || 'Invalid' }); }
});

app.post('/api/fuel/remove', fleetProtect, (req, res) => {
  const ok = fuel.remove((req.body && req.body.id) || '');
  if (!ok) return res.status(404).json({ error: 'Entry not found' });
  res.json({ ok: true });
});

// Pages for the new tools (same headers as the customer page).
['idle', 'fuel', 'meter'].forEach((name) => {
  app.get('/' + name, (req, res) => {
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; "
        + "img-src 'self' data:; connect-src 'self'; font-src 'self' data:;"
    );
    res.set('Cache-Control', 'no-cache');
    res.sendFile(path.join(__dirname, name + '.html'), { cacheControl: false });
  });
});

app.get('/customers', (req, res) => {
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; "
      + "img-src 'self' data:; connect-src 'self'; font-src 'self' data:;"
  );
  res.set('Cache-Control', 'no-cache');
  res.sendFile(path.join(__dirname, 'customers.html'), { cacheControl: false });
});
app.get('/profit', (req, res) => {
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; "
      + "img-src 'self' data:; connect-src 'self'; font-src 'self' data:;"
  );
  res.set('Cache-Control', 'no-cache');
  res.sendFile(path.join(__dirname, 'profit.html'), { cacheControl: false });
});
app.get('/api/exec', fleetProtect, (req, res) => {
  res.set('Cache-Control', 'no-store');
  // running hours per unit (for cost/hour) from the service log
  const runHours = {};
  try {
    (serviceLog.getAll() || []).forEach((r) => {
      const dg = String(r.dg || '').toUpperCase();
      const h = Number(r.currentHours != null ? r.currentHours : r.hours);
      if (dg && isFinite(h) && h > 0) runHours[dg] = h;
    });
  } catch (_) { /* best-effort */ }
  try { res.json(Object.assign(finance.exec(runHours), { monthlyIssues: monthlyIssues() })); }
  catch (e) { res.status(500).json({ error: (e && e.message) || 'exec failed' }); }
});

// ---------- Tax invoicing (UAE, AED) — e-invoice ready ----------
const invoices = require('./invoices');
app.get('/api/invoices', fleetProtect, (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({ invoices: invoices.getAll(), settings: invoices.getSettings(), summary: invoices.summary(), vatRate: invoices.VAT_RATE });
});


// ---------- Reconciliation day-book + Tally / CSV export ----------
const tally = require('./tally');
app.get('/api/reconcile', fleetProtect, (req, res) => {
  res.set('Cache-Control', 'no-store');
  try { res.json(finance.ledger()); }
  catch (e) { res.status(500).json({ error: (e && e.message) || 'ledger failed' }); }
});

app.get('/api/export/csv', fleetProtect, (req, res) => {
  try {
    const csv = tally.buildCsv(finance.ledger());
    res.set('Content-Type', 'text/csv; charset=utf-8');
    res.set('Content-Disposition', 'attachment; filename="deluxe-daybook.csv"');
    res.send(csv);
  } catch (e) { res.status(500).json({ error: (e && e.message) || 'export failed' }); }
});
// Petty cash
app.post('/api/petty/add', fleetProtect, (req, res) => {
  try { res.json({ ok: true, item: cashbook.addPetty(req.body || {}) }); }
  catch (e) { res.status(400).json({ error: (e && e.message) || 'Invalid' }); }
});
app.post('/api/petty/remove', fleetProtect, (req, res) => {
  res.json({ ok: !!cashbook.removePetty((req.body || {}).id) });
});
// Loans
app.post('/api/loans/add', fleetProtect, (req, res) => {
  try { res.json({ ok: true, item: cashbook.addLoan(req.body || {}) }); }
  catch (e) { res.status(400).json({ error: (e && e.message) || 'Invalid' }); }
});
app.post('/api/loans/remove', fleetProtect, (req, res) => {
  res.json({ ok: !!cashbook.removeLoan((req.body || {}).id) });
});

// ---------- Public rental enquiries (from the /rent marketing site) ----------
// Public (no login) but rate-limited: a visitor submits a rental request and the
// office sees it in the portal. Best-effort WhatsApp + email notify to sales.
const enquiryLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, max: 20,
  standardHeaders: true, legacyHeaders: false,
  message: { error: 'Too many requests. Please try again in a few minutes.' },
});
app.post('/api/enquiry', enquiryLimiter, async (req, res) => {
  try {
    const item = enquiries.add(req.body || {});
    res.json({ ok: true, id: item.id });
    // Notify sales (best-effort, never blocks the response).
    const summary = 'New rental enquiry\n'
      + 'Name: ' + (item.name || '-') + '\n'
      + 'Phone: ' + (item.phone || '-') + '\n'
      + (item.company ? ('Company: ' + item.company + '\n') : '')
      + (item.kva ? ('Needs: ' + item.kva + '\n') : '')
      + (item.message ? ('Message: ' + item.message + '\n') : '');
    const waTo = process.env.ENQUIRY_WHATSAPP_TO;
    if (waTo) { try { await sendWhatsApp({ to: waTo, body: summary }); } catch (_) { /* best-effort */ } }
    const mailTo = process.env.ENQUIRY_EMAIL_TO || 'sales@deluxehe.com';
    try { await sendEmail({ to: mailTo, subject: 'New rental enquiry — ' + (item.name || item.phone || 'website'), text: summary }); } catch (_) { /* best-effort */ }
  } catch (e) { res.status(400).json({ error: (e && e.message) || 'Invalid request' }); }
});
app.get('/api/enquiries', fleetProtect, (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({ enquiries: enquiries.getAll(), stats: enquiries.stats() });
});
app.post('/api/enquiries/status', fleetProtect, (req, res) => {
  const b = req.body || {};
  res.json({ ok: true, item: enquiries.setStatus(b.id, b.status) });
});
app.post('/api/enquiries/followup', fleetProtect, (req, res) => {
  try {
    const it = enquiries.addFollowUp((req.body || {}).id, req.body || {});
    if (!it) return res.status(404).json({ error: 'Enquiry not found' });
    return res.json({ ok: true, item: it });
  } catch (e) { return res.status(400).json({ error: (e && e.message) || 'Could not save' }); }
});
app.post('/api/enquiries/update', fleetProtect, (req, res) => {
  const it = enquiries.update((req.body || {}).id, req.body || {});
  if (!it) return res.status(404).json({ error: 'Enquiry not found' });
  return res.json({ ok: true, item: it });
});
// ---------- Management summary (one page: fleet, money, sales, service) ----------
app.get('/api/management/summary', fleetProtect, async (req, res) => {
  res.set('Cache-Control', 'no-store');
  const today = new Date().toISOString().slice(0, 10);
  const sum = (arr) => arr.reduce((a, b) => a + (Number(b) || 0), 0);
  const r2 = (n) => Math.round(n * 100) / 100;
  try {
    // Fleet: every unit the office can see, and whether it is on hire.
    const dir = directory.getMap();
    const hireMap = hire.getMap();
    const dgs = Object.keys(dir);
    // Same order as the fleet map: a status saved for the unit wins, then its
    // hire record, then the built-in status. Off-Fleet units are not counted.
    const ovAll = overrides.getAll();
    const effectiveStatus = (dg) => {
      const o = ovAll[dg];
      if (o && o.status) return String(o.status);
      const h = hireMap[dg];
      if (h) return h.offHire ? 'Off Hire' : 'On Hire';
      return String(dir[dg].status || '');
    };
    const counted = dgs.filter((dg) => effectiveStatus(dg) !== 'Off-Fleet');
    const onHire = counted.filter((dg) => effectiveStatus(dg) === 'On Hire').length;
    const fleet = { total: counted.length, onHire, inYard: counted.length - onHire, utilisation: counted.length ? Math.round((onHire / counted.length) * 100) : 0 };

    // Money (to date, from the imported Tally and Netsonic records).
    const incomeTotal = r2(sum(Object.values(income.totalsByDg())));
    const costTotal = r2(costs.summary().total || 0);
    const money = { incomeToDate: incomeTotal, costsToDate: costTotal, netToDate: r2(incomeTotal - costTotal) };

    // Sales: rental enquiries and the sales pipeline.
    const enq = enquiries.getAll();
    const weekAgo = new Date(Date.now() - 30 * 86400000).toISOString();
    const salesEnq = {
      total: enq.length,
      new: enq.filter((e) => e.status === 'New').length,
      contacted: enq.filter((e) => e.status === 'Contacted').length,
      closed: enq.filter((e) => e.status === 'Closed').length,
      last30Days: enq.filter((e) => String(e.at || '') >= weekAgo).length,
      followUpDue: enq.filter((e) => e.status !== 'Closed' && e.nextFollowUp && e.nextFollowUp <= today).length,
    };
    const stages = {};
    leads.STAGES.forEach((st) => { stages[st] = 0; });
    leads.getAll().forEach((l) => { stages[l.stage] = (stages[l.stage] || 0) + 1; });
    const pipeline = { byStage: stages, total: leads.getAll().length };

    // Breakdowns still open.
    const bdOpen = breakdowns.getAll().filter((b) => b.status !== 'Resolved');
    const breakdownsOpen = { open: bdOpen.length, critical: bdOpen.filter((b) => b.priority === 'Critical').length };

    // Service: units due or needing a meter reading (off-hire units are excluded).
    let service = { due: 0, confirm: 0 };
    try {
      const r = await fetch('http://127.0.0.1:' + PORT + '/api/service/status', { headers: { Authorization: req.get('authorization') || '' } });
      if (r.ok) {
        const d = await r.json();
        (d.generators || []).forEach((g) => {
          if (g.offHire) return;
          const st = g.due && g.due.state;
          if (st === 'due') service.due += 1;
          else if (st === 'confirm') service.confirm += 1;
        });
      }
    } catch (_) { /* service figures left at zero */ }

    res.json({ generatedAt: new Date().toISOString(), fleet, money, salesEnquiries: salesEnq, pipeline, breakdowns: breakdownsOpen, service });
  } catch (e) {
    res.status(500).json({ error: (e && e.message) || 'Could not build the summary' });
  }
});
app.post('/api/enquiries/remove', fleetProtect, (req, res) => {
  res.json({ ok: !!enquiries.remove((req.body || {}).id) });
});

// Get (creating if needed) the secret customer-tracker link for one breakdown.
// Office-only; the returned link is what the office shares with the customer.
app.post('/api/breakdowns/share', fleetProtect, (req, res) => {
  try {
    const token = breakdowns.ensureToken((req.body || {}).id);
    const base = (req.get('x-forwarded-proto') ? req.get('x-forwarded-proto') : req.protocol) + '://' + req.get('host');
    res.json({ ok: true, token, url: base + '/track/' + token });
  } catch (e) { res.status(400).json({ error: (e && e.message) || 'error' }); }
});

// ---------- Customer breakdown status tracker (PUBLIC - no login) ------------
// The token in the URL is the only key: it maps to exactly one breakdown and
// exposes only that job's status. Unknown/expired tokens return 404. No other
// generator, customer, rate or map data is reachable from here.
app.get('/api/track/:token', (req, res) => {
  res.set('Cache-Control', 'no-store');
  const view = breakdowns.getPublic(req.params.token);
  if (!view) return res.status(404).json({ error: 'not found' });
  if (view.expired) return res.status(410).json({ expired: true });
  // Live tracking fallback via VEHICLE GPS: if the technician's phone isn't
  // sharing a fresh location, and the breakdown is assigned to a team truck that
  // we track (plate number appears in the assigned-team text), show that
  // vehicle's live position so the customer still sees the team approaching.
  try {
    if (!view.resolved && view.techLat == null && view.team) {
      const plates = String(view.team).match(/\d{3,}/g) || [];
      if (plates.length) {
        const snap = positions.getSnapshot() || {};
        const veh = (snap.vehicles || []).find((v) => {
          const vp = String(v.plate || '').replace(/\D/g, '');
          return vp && plates.some((p) => p === vp || p.indexOf(vp) !== -1 || vp.indexOf(p) !== -1);
        });
        if (veh && typeof veh.lat === 'number' && typeof veh.lon === 'number') {
          view.techLat = veh.lat;
          view.techLng = veh.lon;
          view.techLocAt = veh.lastUpdate || snap.updatedAt || new Date().toISOString();
          view.techSource = (snap.live === false || veh.status === 'lastknown') ? 'vehicle-lastknown' : 'vehicle-live';
          if (!view.teamContact && veh.driver) view.teamContact = veh.driver;
        }
      }
    }
  } catch (_) { /* best-effort: tracker still works without the vehicle pin */ }
  res.json(view);
});

// The public tracker page itself (no auth). Serves the same HTML for any token;
// the page reads the token from its own URL and calls /api/track/:token.
app.get('/track/:token', (req, res) => {
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; "
      + "img-src 'self' data:; connect-src 'self'; font-src 'self' data: https://fonts.gstatic.com; manifest-src 'self';"
  );
  res.set('Cache-Control', 'no-cache');
  res.sendFile(path.join(__dirname, 'track.html'), { cacheControl: false });
});

// ---------- Reminders / follow-ups (dated nudges shown in the app) ----------
app.get('/api/reminders', fleetProtect, (req, res) => {
  res.set('Cache-Control', 'no-store');
  const todayStr = new Intl.DateTimeFormat('en-CA', {
    timeZone: process.env.ALERT_TIMEZONE || 'Asia/Dubai', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(new Date());
  res.json({ reminders: reminders.getAll(), stats: reminders.stats(todayStr), today: todayStr });
});
app.post('/api/reminders/add', fleetProtect, (req, res) => {
  try { res.json({ ok: true, item: reminders.add(req.body || {}) }); }
  catch (e) { res.status(400).json({ error: (e && e.message) || 'Invalid' }); }
});
app.post('/api/reminders/resolve', fleetProtect, (req, res) => {
  try { res.json({ ok: true, item: reminders.resolve((req.body || {}).id) }); }
  catch (e) { res.status(400).json({ error: (e && e.message) || 'Invalid' }); }
});
app.post('/api/reminders/reopen', fleetProtect, (req, res) => {
  try { res.json({ ok: true, item: reminders.reopen((req.body || {}).id) }); }
  catch (e) { res.status(400).json({ error: (e && e.message) || 'Invalid' }); }
});
app.post('/api/reminders/remove', fleetProtect, (req, res) => {
  reminders.remove((req.body || {}).id);
  res.json({ ok: true });
});

// ---------- Sales leads / direct-marketing tracker ----------
app.get('/api/leads', fleetProtect, (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({ leads: leads.getAll(), stages: leads.STAGES });
});
app.post('/api/leads/add', fleetProtect, (req, res) => {
  try { res.json({ ok: true, item: leads.add(req.body || {}) }); }
  catch (e) { res.status(400).json({ error: (e && e.message) || 'Invalid' }); }
});
app.post('/api/leads/update', fleetProtect, (req, res) => {
  try { const b = req.body || {}; res.json({ ok: true, item: leads.update(b.id, b) }); }
  catch (e) { res.status(400).json({ error: (e && e.message) || 'Invalid' }); }
});
app.post('/api/leads/remove', fleetProtect, (req, res) => {
  leads.remove((req.body || {}).id);
  res.json({ ok: true });
});

// ---------- LPO / billing tracker ----------
// Per-generator LPO (PO) number and the monthly timesheet + invoice status,
// so portal customers (e.g. Trojan) are always billed against a valid PO.
// Same fleet login. See server/lpo.js.
app.get('/api/lpo', fleetProtect, (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({ lpo: lpo.getAll() });
});
app.post('/api/lpo/save', fleetProtect, (req, res) => {
  try { const b = req.body || {}; res.json({ ok: true, item: lpo.save(b.dg, b) }); }
  catch (e) { res.status(400).json({ error: (e && e.message) || 'Invalid' }); }
});
app.post('/api/lpo/month', fleetProtect, (req, res) => {
  try { const b = req.body || {}; res.json({ ok: true, item: lpo.newMonth(b.dg, b.period) }); }
  catch (e) { res.status(400).json({ error: (e && e.message) || 'Invalid' }); }
});
app.post('/api/lpo/remove', fleetProtect, (req, res) => {
  lpo.remove((req.body || {}).dg);
  res.json({ ok: true });
});

// ---------- Technician jobs (dispatch + field app) ----------
// Office side (fleet login): list technicians, assign jobs, monitor status.
app.get('/api/techs', fleetProtect, (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({
    techs: technicians.list(),
    push: push.isReady(),
    whatsapp: techalert.waConfigured(),
    sms: techalert.smsConfigured(),
  });
});
app.get('/api/jobs', fleetProtect, (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({ jobs: jobs.all(), stats: jobs.stats() });
});
app.post('/api/jobs/assign', fleetProtect, (req, res) => {
  try {
    const b = req.body || {};
    const tech = technicians.byId(b.tech);
    if (!tech) return res.status(400).json({ error: 'Unknown technician' });
    const item = jobs.add(b);
    // Fire a push to the technician's phone(s) - best effort, don't block.
    const typeLabel = item.type === 'breakdown' ? 'Breakdown / ब्रेकडाउन' : (item.type === 'service' ? 'Service / सर्विस' : 'Job / काम');
    push.sendToTech(tech.id, {
      title: 'New job / नया काम' + (item.dg ? ' — ' + item.dg : ''),
      body: typeLabel + (item.location ? ' · ' + item.location : '') + (item.title ? '\n' + item.title : ''),
      tag: 'job-' + item.id,
      url: '/tech',
    }).catch(() => {});
    // Backup alert over WhatsApp / SMS so the tech gets it even without the app.
    const appUrl = (process.env.PUBLIC_URL || 'https://deluxe-group-portal.onrender.com').replace(/\/+$/, '') + '/tech';
    const msg = 'Deluxe: New ' + (item.type === 'breakdown' ? 'BREAKDOWN' : (item.type === 'service' ? 'SERVICE' : 'job'))
      + (item.dg ? ' ' + item.dg : '') + (item.location ? ' at ' + item.location : '')
      + (item.title ? '. ' + item.title : '') + '. Open app: ' + appUrl + '  |  नया काम आया, ऐप खोलो।';
    techalert.alertTech(tech.phone, msg).catch(() => {});
    // Tell the store keeper(s) a parts request has come in.
    if (item.parts && item.parts.length) {
      storekeepers.list().forEach((k) => {
        push.sendToTech(storekeepers.pushKey(k.id), {
          title: 'Parts request / पुर्ज़े की माँग' + (item.dg ? ' — ' + item.dg : ''),
          body: (tech.name + ' · ' + item.parts.map((p) => p.en).join(', ')),
          tag: 'parts-' + item.id,
          url: '/store',
        }).catch(() => {});
      });
    }
    res.json({ ok: true, item, push: push.isReady(), alert: techalert.ready() });
  } catch (e) { res.status(400).json({ error: (e && e.message) || 'Invalid' }); }
});
app.post('/api/jobs/remove', fleetProtect, (req, res) => {
  jobs.remove((req.body || {}).id);
  res.json({ ok: true });
});

// Technician sign-in for the installed app: name + PIN -> the technician's
// private token, which the app stores and uses for all later calls.
app.get('/api/tech/names', (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({ techs: technicians.names(), push: push.isReady(), vapid: push.publicKey() });
});
app.post('/api/tech/login', (req, res) => {
  const b = req.body || {};
  const t = technicians.login(b.tech, b.pin);
  if (!t) return res.status(401).json({ error: 'Wrong PIN' });
  res.json({ ok: true, token: t.token, tech: { id: t.id, name: t.name, phone: t.phone } });
});

// Technician side (token only, no login): the field app reads its jobs and
// pushes status updates. The token maps to exactly one technician and exposes
// only that technician's jobs.
function techFromToken(req) { return technicians.byToken(req.params.token); }
// Push: give the app the VAPID public key and register a device subscription.
app.get('/api/tech/:token/vapid', (req, res) => {
  const t = techFromToken(req);
  if (!t) return res.status(404).json({ error: 'Unknown link' });
  res.json({ key: push.publicKey(), ready: push.isReady() });
});
app.post('/api/tech/:token/subscribe', (req, res) => {
  const t = techFromToken(req);
  if (!t) return res.status(404).json({ error: 'Unknown link' });
  const ok = push.subscribe(t.id, (req.body || {}).subscription);
  res.json({ ok: ok });
});

// ---------- Store keeper app (parts requests + stock) ----------
app.get('/api/store/names', (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({ keepers: storekeepers.names() });
});
app.post('/api/store/login', (req, res) => {
  const b = req.body || {};
  const k = storekeepers.login(b.keeper, b.pin);
  if (!k) return res.status(401).json({ error: 'Wrong PIN' });
  res.json({ ok: true, token: k.token, keeper: { id: k.id, name: k.name } });
});
function keeperFromToken(req) { return storekeepers.byToken(req.params.token); }
app.get('/api/store/:token', (req, res) => {
  res.set('Cache-Control', 'no-store');
  const k = keeperFromToken(req);
  if (!k) return res.status(404).json({ error: 'Unknown link' });
  res.json({ keeper: { id: k.id, name: k.name }, requests: jobs.forStore(), stock: stock.getAll() });
});
app.post('/api/store/:token/issue', (req, res) => {
  const k = keeperFromToken(req);
  if (!k) return res.status(404).json({ error: 'Unknown link' });
  try { res.json({ ok: true, item: jobs.setPartsIssued((req.body || {}).id, true) }); }
  catch (e) { res.status(400).json({ error: (e && e.message) || 'Invalid' }); }
});
// Store keeper doesn't have the parts -> send the request to Procurement (Hafeez).
app.post('/api/store/:token/procure', (req, res) => {
  const k = keeperFromToken(req);
  if (!k) return res.status(404).json({ error: 'Unknown link' });
  try {
    const job = jobs.get((req.body || {}).id);
    if (!job) return res.status(404).json({ error: 'Job not found' });
    const techName = (technicians.byId(job.tech) || {}).name || job.tech || '';
    const item = procurement.add({ dg: job.dg, parts: job.parts, tech: techName, location: job.location, fromJobId: job.id, sentBy: k.name });
    jobs.setSentToProc(job.id, true);
    res.json({ ok: true, item });
  } catch (e) { res.status(400).json({ error: (e && e.message) || 'Invalid' }); }
});
app.post('/api/store/:token/stock', (req, res) => {
  const k = keeperFromToken(req);
  if (!k) return res.status(404).json({ error: 'Unknown link' });
  const b = req.body || {};
  const it = (b.delta != null) ? stock.adjust(b.key, b.delta) : stock.setQty(b.key, b.qty);
  res.json({ ok: !!it, item: it });
});
app.get('/api/store/:token/vapid', (req, res) => {
  const k = keeperFromToken(req);
  if (!k) return res.status(404).json({ error: 'Unknown link' });
  res.json({ key: push.publicKey(), ready: push.isReady() });
});
app.post('/api/store/:token/subscribe', (req, res) => {
  const k = keeperFromToken(req);
  if (!k) return res.status(404).json({ error: 'Unknown link' });
  const ok = push.subscribe(storekeepers.pushKey(k.id), (req.body || {}).subscription);
  res.json({ ok: ok });
});

// ---------- Procurement app (Hafeez): parts to buy -> RFQ to supplier group ----------
function procFromToken(req) { return procurers.byToken(req.params.token); }
app.get('/api/proc/names', (req, res) => { res.json({ officers: procurers.names() }); });
app.post('/api/proc/login', (req, res) => {
  const b = req.body || {};
  const o = procurers.login(b.officer, b.pin);
  if (!o) return res.status(401).json({ error: 'Wrong PIN' });
  res.json({ token: o.token, name: o.name });
});
app.get('/api/proc/:token', (req, res) => {
  res.set('Cache-Control', 'no-store');
  const o = procFromToken(req);
  if (!o) return res.status(404).json({ error: 'Unknown link' });
  res.json({ officer: { id: o.id, name: o.name }, requests: procurement.all(), stats: procurement.stats(),
    supplierGroup: process.env.PROC_SUPPLIER_GROUP || '' });
});
app.post('/api/proc/:token/status', (req, res) => {
  const o = procFromToken(req);
  if (!o) return res.status(404).json({ error: 'Unknown link' });
  const b = req.body || {};
  res.json({ ok: true, item: procurement.setStatus(b.id, b.status) });
});
// Office list of procurement requests (read-only, fleet login).
app.get('/api/procurement', fleetProtect, (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({ requests: procurement.all(), stats: procurement.stats() });
});
app.get('/api/tech/:token', (req, res) => {
  res.set('Cache-Control', 'no-store');
  const t = techFromToken(req);
  if (!t) return res.status(404).json({ error: 'Unknown link' });
  res.json({ tech: { id: t.id, name: t.name, phone: t.phone }, jobs: jobs.forTech(t.id) });
});
app.post('/api/tech/:token/status', (req, res) => {
  const t = techFromToken(req);
  if (!t) return res.status(404).json({ error: 'Unknown link' });
  try {
    const b = req.body || {};
    const job = jobs.get(b.id);
    if (!job || job.tech !== t.id) return res.status(404).json({ error: 'Job not found' });
    res.json({ ok: true, item: jobs.setStatus(b.id, b.status) });
  } catch (e) { res.status(400).json({ error: (e && e.message) || 'Invalid' }); }
});
// Field app shares the technician's live location for a generator's active
// breakdown, so the customer tracker can show the team approaching. Token-gated
// (a valid technician link) and attached to the open breakdown for that DG.
app.post('/api/tech/:token/locate', (req, res) => {
  const t = techFromToken(req);
  if (!t) return res.status(404).json({ error: 'Unknown link' });
  const b = req.body || {};
  // Use the authenticated technician's own name/phone (not client-supplied) so
  // the customer tracker shows the correct, verified contact.
  const it = breakdowns.setTechLocationByDg(b.dg, b.lat, b.lng, t.name, t.phone);
  res.json({ ok: !!it, tracked: !!it });
});
// Lightweight DG directory for the technician app: when a tech types a DG
// number the app shows which company it belongs to (Energy vs Heavy) plus the
// customer / kVA, so they can confirm the unit before submitting. Keyed by the
// uppercased DG; values are compact: { co, kva, cust, loc }.
app.get('/api/tech/:token/dg-index', (req, res) => {
  res.set('Cache-Control', 'no-store');
  const t = techFromToken(req);
  if (!t) return res.status(404).json({ error: 'Unknown link' });
  const dir = directory.getMap();
  const idx = {};
  Object.keys(dir).forEach((k) => {
    const g = dir[k] || {};
    idx[k] = { co: g.company || '', kva: g.kva || null, cust: g.customer || '', loc: g.location || '',
      zone: g.zone || '', lat: (typeof g.lat === 'number') ? g.lat : null, lon: (typeof g.lon === 'number') ? g.lon : null };
  });
  res.json({ index: idx });
});
// Technician uploads the current running hours (with a controller photo) from the
// field - updates the unit's real-time reading so the office/service plan sees it.
app.post('/api/tech/:token/hours', (req, res) => {
  const t = techFromToken(req);
  if (!t) return res.status(404).json({ error: 'Unknown link' });
  try {
    const b = req.body || {};
    const dg = String(b.dg || '').trim().toUpperCase();
    const hours = Number(b.hours);
    if (!dg) return res.status(400).json({ error: 'DG number required' });
    if (!isFinite(hours) || hours < 0) return res.status(400).json({ error: 'Valid hours required' });
    const entry = serviceLog.logReading({ dg, hours, photo: b.photo, technician: t.name, source: 'manual' });
    res.json({ ok: true, dg, hours, hoursToService: entry.hoursToService });
  } catch (e) { res.status(400).json({ error: (e && e.message) || 'Invalid' }); }
});

// Technician submits a completed SERVICE from the field - a digital version of
// the paper service card (hours + which filters were done + next-service hours +
// optional photo). Flows straight into the service log / service plan as a
// 'manual' record (protected from seed re-imports), so the office does not have
// to hand-enter the paper card.
app.post('/api/tech/:token/service', (req, res) => {
  const t = techFromToken(req);
  if (!t) return res.status(404).json({ error: 'Unknown link' });
  try {
    const b = req.body || {};
    const dg = String(b.dg || '').trim().toUpperCase();
    const hours = Number(b.hours);
    if (!dg) return res.status(400).json({ error: 'DG number required' });
    if (!isFinite(hours) || hours < 0) return res.status(400).json({ error: 'Valid hours required' });
    const today = new Date().toISOString().slice(0, 10);
    const entry = serviceLog.logService({
      dg,
      hours,
      date: today,
      oil: !!b.oil,
      oilFilter: !!b.oilFilter,
      fuelFilter: !!b.fuelFilter,
      airFilter: !!b.airFilter,
      nextService: Number(b.nextService) > 0 ? Number(b.nextService) : undefined,
      interval: Number(b.interval) > 0 ? Number(b.interval) : undefined,
      notes: String(b.notes || '').trim(),
      photo: b.photo,
      technician: t.name,
      currentHours: hours,
      currentHoursDate: today,
      source: 'manual',
    });
    res.json({ ok: true, dg, hours, nextService: entry.nextService, nextServiceDate: entry.nextServiceDate });
  } catch (e) { res.status(400).json({ error: (e && e.message) || 'Invalid' }); }
});

// Technician reports a BREAKDOWN from the field. Opens an entry in the breakdown
// log (Open) that the office then assigns/chases. Supports an optional photo of
// the fault.
app.post('/api/tech/:token/breakdown', (req, res) => {
  const t = techFromToken(req);
  if (!t) return res.status(404).json({ error: 'Unknown link' });
  try {
    const b = req.body || {};
    const dg = String(b.dg || '').trim().toUpperCase();
    if (!dg) return res.status(400).json({ error: 'DG number required' });
    const it = breakdowns.add({
      dg,
      location: String(b.location || '').trim(),
      symptom: String(b.symptom || '').trim(),
      category: String(b.category || '').trim(),
      priority: b.priority,
      notes: String(b.notes || '').trim(),
      photo: b.photo,
      reportedBy: t.name,
    });
    res.json({ ok: true, id: it.id, dg });
  } catch (e) { res.status(400).json({ error: (e && e.message) || 'Invalid' }); }
});

// Technician reports a SALES LEAD from the field (the "scout" program): a
// competitor genset seen on site, a new construction site, a customer who may
// need another unit, etc. Flows straight into the Growth & Sales leads list
// (stage 'lead', source 'field-tech') for the office to follow up. The tech
// only spots & sends; the office does the selling. Optional photo + GPS.
app.post('/api/tech/:token/lead', (req, res) => {
  const t = techFromToken(req);
  if (!t) return res.status(404).json({ error: 'Unknown link' });
  try {
    const b = req.body || {};
    const type = String(b.leadType || '').trim();
    const loc = String(b.location || '').trim();
    const note = String(b.note || b.notes || '').trim();
    // Company is required by the store; a scout may not know it, so build a
    // readable placeholder the office can rename once they make contact.
    const company = String(b.company || '').trim()
      || ('Field lead' + (type ? ' · ' + type : '') + (loc ? ' @ ' + loc : ''));
    const it = leads.add({
      company,
      sector: type,
      contact: String(b.contact || '').trim(),
      phone: String(b.phone || '').trim(),
      location: loc,
      need: note.slice(0, 160),
      notes: note,
      leadType: type,
      lat: b.lat,
      lon: b.lon,
      photo: b.photo,
      source: 'field-tech',
      createdBy: t.name,
      stage: 'lead',
    });
    res.json({ ok: true, id: it.id });
  } catch (e) { res.status(400).json({ error: (e && e.message) || 'Invalid' }); }
});

// ---------- Workshop repair tracking ----------
// Generators in the workshop: queued / repairing / awaiting parts / completed.
// Same fleet login. See server/repairs.js. Its own page at /workshop.
app.get('/api/repairs', fleetProtect, (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({ repairs: repairs.all(), stats: repairs.stats() });
});
app.post('/api/repairs/save', fleetProtect, (req, res) => {
  try { res.json({ ok: true, item: repairs.save(req.body || {}) }); }
  catch (e) { res.status(400).json({ error: (e && e.message) || 'Invalid' }); }
});
app.post('/api/repairs/remove', fleetProtect, (req, res) => {
  repairs.remove((req.body || {}).id);
  res.json({ ok: true });
});

// ---------- Repair Division (customer & own-fleet repair job cards) ----------
app.get('/api/repairdiv', fleetProtect, (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({ jobs: repairdiv.all(req.query || {}), stats: repairdiv.stats(), statuses: repairdiv.STATUSES });
});
app.post('/api/repairdiv/save', fleetProtect, (req, res) => {
  try { res.json({ ok: true, job: repairdiv.save(req.body || {}, 'office') }); }
  catch (e) { res.status(400).json({ ok: false, error: (e && e.message) || 'Invalid' }); }
});
app.post('/api/repairdiv/remove', fleetProtect, (req, res) => {
  repairdiv.remove((req.body || {}).id);
  res.json({ ok: true });
});
app.get('/api/repairdiv/backup', fleetProtect, (req, res) => {
  const stamp = new Date().toISOString().slice(0, 10);
  res.set('Cache-Control', 'no-store');
  res.set('Content-Type', 'application/json; charset=utf-8');
  res.set('Content-Disposition', 'attachment; filename="deluxe-repair-division-' + stamp + '.json"');
  res.send(JSON.stringify(Object.assign({ exportedAt: new Date().toISOString() }, repairdiv.dump()), null, 2));
});

// ---------- AMC (Annual Maintenance Contracts) ----------
app.get('/api/amc', fleetProtect, (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({ contracts: amc.all(), stats: amc.stats(), bands: amc.BANDS, statuses: amc.STATUSES, vat: amc.VAT });
});
// Live price calculator — the "automatic quotation".
app.get('/api/amc/quote', fleetProtect, (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json(amc.quote({
    kva: req.query.kva, qty: req.query.qty, servicesPerYear: req.query.servicesPerYear,
    comprehensive: /^(1|true|on|yes)$/i.test(String(req.query.comprehensive || '')),
  }));
});
app.post('/api/amc/save', fleetProtect, (req, res) => {
  try { res.json({ ok: true, contract: amc.save(req.body || {}, 'office') }); }
  catch (e) { res.status(400).json({ ok: false, error: (e && e.message) || 'Invalid' }); }
});
app.post('/api/amc/remove', fleetProtect, (req, res) => { amc.remove((req.body || {}).id); res.json({ ok: true }); });
app.get('/api/amc/backup', fleetProtect, (req, res) => {
  const stamp = new Date().toISOString().slice(0, 10);
  res.set('Cache-Control', 'no-store');
  res.set('Content-Type', 'application/json; charset=utf-8');
  res.set('Content-Disposition', 'attachment; filename="deluxe-amc-' + stamp + '.json"');
  res.send(JSON.stringify(Object.assign({ exportedAt: new Date().toISOString() }, amc.dump()), null, 2));
});

// ---------- Data flags (in-app "to resolve" notifications) ----------
// Cross-check findings (missing map pins, meter/hours to confirm, filters
// pending, contract to confirm) that the office clears from the app once
// sorted. Same fleet login. See server/dataflags.js.
app.get('/api/dataflags', fleetProtect, (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({ flags: dataflags.getAll(), stats: dataflags.stats() });
});
app.post('/api/dataflags/add', fleetProtect, (req, res) => {
  try { res.json({ ok: true, item: dataflags.add(req.body || {}) }); }
  catch (e) { res.status(400).json({ ok: false, message: e && e.message }); }
});
app.post('/api/dataflags/resolve', fleetProtect, (req, res) => {
  const b = req.body || {};
  try { res.json({ ok: true, item: dataflags.resolve(b.id, b.note) }); }
  catch (e) { res.status(400).json({ ok: false, message: e && e.message }); }
});
app.post('/api/dataflags/reopen', fleetProtect, (req, res) => {
  try { res.json({ ok: true, item: dataflags.reopen((req.body || {}).id) }); }
  catch (e) { res.status(400).json({ ok: false, message: e && e.message }); }
});
app.post('/api/dataflags/remove', fleetProtect, (req, res) => {
  dataflags.remove((req.body || {}).id);
  res.json({ ok: true });
});
// Diagnose a control-panel photo. Accepts the raw image bytes (Content-Type
// image/jpeg|png|webp). Optional ?dg= and ?location= add context. Always
// responds 200 with { ok, diagnosis } or { ok:false, message } so the page can
// fall back to manual logging.
app.post('/api/breakdowns/diagnose', fleetProtect, express.raw({ type: ['image/*'], limit: '15mb' }), async (req, res) => {
  res.set('Cache-Control', 'no-store');
  if (!req.body || !req.body.length) {
    return res.status(400).json({ ok: false, message: 'No image received' });
  }
  try {
    const ctx = { dg: (req.query.dg || '').toString().slice(0, 20), location: (req.query.location || '').toString().slice(0, 80) };
    const result = await diagnosePanel(req.body, req.headers['content-type'], ctx);
    res.json(result);
  } catch (e) {
    console.error('Panel diagnosis failed:', e && e.message);
    res.json({ ok: false, message: 'Could not analyse the photo right now - please log the breakdown manually.' });
  }
});
// ---------- Rental income tracker ----------
// Per-generator rental terms (customer, monthly rate, start date). Combined with
// the on-hire/off-hire status for total income and earning-vs-idle. Same login.
app.get('/api/rentals', fleetProtect, (req, res) => {
  res.set('Cache-Control', 'no-store');
  const hm = hire.getMap();
  const list = rentals.getAll().map((r) => Object.assign({}, r, {
    offHire: !!(hm[r.dg] && hm[r.dg].offHire),
    days: rentals.daysOnHire(r.startDate),
  })).sort((a, b) => (b.rate || 0) - (a.rate || 0));
  res.json({ rentals: list, stats: rentals.stats(hm) });
});
app.post('/api/rentals/save', fleetProtect, (req, res) => {
  try { res.json({ ok: true, item: rentals.save(req.body || {}) }); }
  catch (e) { res.status(400).json({ error: (e && e.message) || 'Invalid' }); }
});
app.post('/api/rentals/remove', fleetProtect, (req, res) => {
  rentals.remove((req.body || {}).dg);
  res.json({ ok: true });
});
app.get('/rentals', (req, res) => {
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; "
      + "img-src 'self' data:; connect-src 'self'; font-src 'self' data:; manifest-src 'self';"
  );
  res.set('Cache-Control', 'no-cache');
  res.sendFile(path.join(__dirname, 'rentals.html'), { cacheControl: false });
});

// ---------- Delivery / on-hire notes ----------
// A numbered hand-over note raised when a generator leaves the yard on hire.
// Optionally, saving a note can flip the generator on-hire and log its meter
// reading in one step, so the map, service list and rental tracker stay in sync
// with what physically went out. Same fleet login. See server/delivery.js.
app.get('/api/delivery', fleetProtect, (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({ notes: delivery.getAll() });
});
app.post('/api/delivery/create', fleetProtect, (req, res) => {
  try {
    const body = req.body || {};
    const note = delivery.create(body);
    // Keep the rest of the system in step with what left the yard.
    // Only on-hire and replacement notes put a unit on hire; an off-hire note never does.
    if (body.setOnHire && note.kind !== 'off-hire') {
      try { hire.setStatus({ dg: note.dg, offHire: false, since: note.date, note: 'On hire — ' + note.number }); } catch (_) { /* best-effort */ }
    }
    if (note.meterReading != null) {
      try { serviceLog.logReading({ dg: note.dg, hours: note.meterReading, date: note.date, technician: note.driver }); } catch (_) { /* best-effort */ }
    }
    res.json({ ok: true, note });
  } catch (e) {
    res.status(400).json({ error: (e && e.message) || 'Invalid' });
  }
});
app.post('/api/delivery/remove', fleetProtect, (req, res) => {
  delivery.remove((req.body || {}).id);
  res.json({ ok: true });
});
// Delivery Note page removed from the portal - redirect any old links home.
app.get('/delivery', (req, res) => res.redirect(302, '/menu'));

// ---------- Return notes (off-hire hand-back) ----------
// The mirror of the delivery note (see server/returnnote.js). Raising a return
// note can flip the generator off-hire (service pauses) and record its final
// meter reading, so the map, service list and hire status stay in step with
// what physically came back to the yard. Same fleet login.
app.get('/api/return', fleetProtect, (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({ notes: returnNote.getAll() });
});
app.post('/api/return/create', fleetProtect, (req, res) => {
  try {
    const body = req.body || {};
    const note = returnNote.create(body);
    // Keep the rest of the system in step with what came back.
    if (body.setOffHire) {
      try { hire.setStatus({ dg: note.dg, offHire: true, since: note.date, note: 'Off hire — ' + note.number }); } catch (_) { /* best-effort */ }
    }
    // Record the final meter reading (informational; does not reset the service
    // — an off-hire unit's service is paused and keeps its next-350h target).
    if (note.meterReading != null) {
      try { serviceLog.logReading({ dg: note.dg, hours: note.meterReading, date: note.date, technician: note.driver }); } catch (_) { /* best-effort */ }
    }
    res.json({ ok: true, note });
  } catch (e) {
    res.status(400).json({ error: (e && e.message) || 'Invalid' });
  }
});
app.post('/api/return/remove', fleetProtect, (req, res) => {
  returnNote.remove((req.body || {}).id);
  res.json({ ok: true });
});
// Return Note page removed from the portal - redirect any old links home.
app.get('/return', (req, res) => res.redirect(302, '/menu'));

// ---------- Contract file ----------
// One page per generator that ties together its rental terms, hire status,
// service, and every delivery & return note — the digital "file" the paper
// documents are filed into. Composes the existing APIs client-side; no new data.
// Contract File page removed from the portal - redirect any old links home.
app.get('/contract', (req, res) => res.redirect(302, '/menu'));

// ---------- Service specs (filters + engine oil per generator) ----------
app.get('/api/specs', fleetProtect, (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({ specs: specs.getMap() });
});
app.post('/api/specs/save', fleetProtect, (req, res) => {
  try { res.json({ ok: true, spec: specs.save(req.body || {}) }); }
  catch (e) { res.status(400).json({ error: (e && e.message) || 'Invalid' }); }
});
app.get('/specs', (req, res) => {
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; "
      + "img-src 'self' data:; connect-src 'self'; font-src 'self' data:; manifest-src 'self';"
  );
  res.set('Cache-Control', 'no-cache');
  res.sendFile(path.join(__dirname, 'specs.html'), { cacheControl: false });
});

app.get('/servicecard', (req, res) => {
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; "
      + "img-src 'self' data:; connect-src 'self'; font-src 'self' data:; manifest-src 'self';"
  );
  res.set('Cache-Control', 'no-cache');
  res.sendFile(path.join(__dirname, 'servicecard.html'), { cacheControl: false });
});

app.get('/strategy', (req, res) => {
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; "
      + "img-src 'self' data:; connect-src 'self'; font-src 'self' data:; manifest-src 'self';"
  );
  res.set('Cache-Control', 'no-cache');
  res.sendFile(path.join(__dirname, 'strategy.html'), { cacheControl: false });
});

app.get('/health', (req, res) => {
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; "
      + "img-src 'self' data:; connect-src 'self'; font-src 'self' data:; manifest-src 'self';"
  );
  res.set('Cache-Control', 'no-cache');
  res.sendFile(path.join(__dirname, 'health.html'), { cacheControl: false });
});

app.get('/technicians', (req, res) => {
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; "
      + "img-src 'self' data:; connect-src 'self'; font-src 'self' data:; manifest-src 'self';"
  );
  res.set('Cache-Control', 'no-cache');
  res.sendFile(path.join(__dirname, 'technicians.html'), { cacheControl: false });
});

app.get('/breakdowns', (req, res) => {
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; "
      + "img-src 'self' data:; connect-src 'self'; font-src 'self' data:; manifest-src 'self';"
  );
  res.set('Cache-Control', 'no-cache');
  res.sendFile(path.join(__dirname, 'breakdowns.html'), { cacheControl: false });
});

app.get(['/genset', '/history', '/profile'], (req, res) => {
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; "
      + "img-src 'self' data:; connect-src 'self'; font-src 'self' data:; manifest-src 'self';"
  );
  res.set('Cache-Control', 'no-cache');
  res.sendFile(path.join(__dirname, 'genset.html'), { cacheControl: false });
});

// AMC — Annual Maintenance Contracts with automatic quotation.
app.get(['/amc', '/contracts', '/maintenance-contract'], (req, res) => {
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; "
      + "img-src 'self' data:; connect-src 'self'; font-src 'self' data:; manifest-src 'self';"
  );
  res.set('Cache-Control', 'no-cache');
  res.sendFile(path.join(__dirname, 'amc.html'), { cacheControl: false });
});

// Repair Division — customer & own-fleet repair job cards (manual entry, print).
app.get(['/repair-division', '/repairdiv', '/repairs-division'], (req, res) => {
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; "
      + "img-src 'self' data:; connect-src 'self'; font-src 'self' data:; manifest-src 'self';"
  );
  res.set('Cache-Control', 'no-cache');
  res.sendFile(path.join(__dirname, 'repairdiv.html'), { cacheControl: false });
});

// Rent-Out & Marketing — surfaces idle units and builds a shareable flyer.
// CSP allows html2canvas from cdnjs (for the "save flyer image" button).
app.get(['/promote', '/rentout', '/marketing'], (req, res) => {
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; script-src 'self' 'unsafe-inline' https://cdnjs.cloudflare.com; style-src 'self' 'unsafe-inline'; "
      + "img-src 'self' data: blob:; connect-src 'self'; font-src 'self' data:; manifest-src 'self';"
  );
  res.set('Cache-Control', 'no-cache');
  res.sendFile(path.join(__dirname, 'promote.html'), { cacheControl: false });
});

// Morning Command Centre — breakdowns-first daily workflow (then services).
app.get(['/command', '/morning'], (req, res) => {
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; "
      + "img-src 'self' data:; connect-src 'self'; font-src 'self' data:; manifest-src 'self';"
  );
  res.set('Cache-Control', 'no-cache');
  res.sendFile(path.join(__dirname, 'morning.html'), { cacheControl: false });
});

app.get('/flags', (req, res) => {
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; "
      + "img-src 'self' data:; connect-src 'self'; font-src 'self' data:; manifest-src 'self';"
  );
  res.set('Cache-Control', 'no-cache');
  res.sendFile(path.join(__dirname, 'dataflags.html'), { cacheControl: false });
});

// Operations dashboard: at-a-glance counts (fleet, service due, spares, sites)
// pulled from the existing APIs. Same fleet login as the other tools.
app.get('/dashboard', (req, res) => {
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; "
      + "img-src 'self' data:; connect-src 'self'; font-src 'self' data:; manifest-src 'self';"
  );
  res.set('Cache-Control', 'no-cache');
  res.sendFile(path.join(__dirname, 'dashboard.html'), { cacheControl: false });
});

app.get(['/growth', '/sales', '/marketing'], (req, res) => {
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; "
      + "img-src 'self' data:; connect-src 'self'; font-src 'self' data:; manifest-src 'self';"
  );
  res.set('Cache-Control', 'no-cache');
  res.sendFile(path.join(__dirname, 'growth.html'), { cacheControl: false });
});

// Operations menu (a simple home page linking to all the tools).
app.get(['/menu', '/home'], (req, res) => {
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; "
      + "img-src 'self' data:; connect-src 'self'; font-src 'self' data:; manifest-src 'self';"
  );
  res.set('Cache-Control', 'no-cache');
  res.sendFile(path.join(__dirname, 'menu.html'), { cacheControl: false });
});

// Public "how to install the app" guide (no login) - shareable with staff.
app.get('/install', (req, res) => {
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; "
      + "img-src 'self' data:; connect-src 'self'; font-src 'self' data:; worker-src 'self' blob:; manifest-src 'self';"
  );
  res.set('Cache-Control', 'no-cache');
  res.sendFile(path.join(__dirname, 'install.html'), { cacheControl: false });
});

// One link for all Deluxe apps (no login) - a shareable launcher/hub.
app.get('/apps', (req, res) => {
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; "
      + "img-src 'self' data:; connect-src 'self'; font-src 'self' data:; worker-src 'self' blob:; manifest-src 'self';"
  );
  res.set('Cache-Control', 'no-cache');
  res.sendFile(path.join(__dirname, 'apps.html'), { cacheControl: false });
});

// ---------- Serve the frontends ----------
app.use(express.static(path.join(__dirname, '..', 'public')));
// Deluxe Ops ships as two installable apps sharing one codebase:
//   /ops/tech  -> the field Technician app (ops-tech.html)
//   /ops       -> the Office console for admin/ops-head (ops.html)
// The technician route must be registered first so it isn't swallowed by /ops/*.
app.get(['/ops/tech', '/ops/tech/*'], (req, res) => {
  res.sendFile(path.join(__dirname, '..', 'public', 'ops-tech.html'));
});
// Self-contained demo (no login, no backend; runs on sample data) at /ops/demo.
app.get(['/ops/demo', '/ops/demo/*'], (req, res) => {
  res.sendFile(path.join(__dirname, '..', 'public', 'ops-demo.html'));
});
app.get(['/ops', '/ops/*'], (req, res) => {
  res.sendFile(path.join(__dirname, '..', 'public', 'ops.html'));
});
// Live Fleet Master & Dispatch map - a shareable link showing live vehicle
// positions from Total Secure. Served with a page-scoped Content-Security-Policy
// that permits exactly what this map page needs (Leaflet from unpkg, Esri map
// tiles, OSRM routing). The strict global CSP still applies to every other page.
function serveFleetPage(req, res, noStore) {
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; "
      + "script-src 'self' 'unsafe-inline' https://unpkg.com https://cdn.jsdelivr.net; "
      + "style-src 'self' 'unsafe-inline' https://unpkg.com https://cdn.jsdelivr.net; "
      + "img-src 'self' data: https:; "
      + "connect-src 'self' https://router.project-osrm.org; "
      + "font-src 'self' data:; "
      + "manifest-src 'self'; "
      + "worker-src 'self';"
  );
  res.set('Cache-Control', noStore ? 'no-store, no-cache, must-revalidate' : 'no-cache');
  // Locked: without a valid fleet session, serve the sign-in page (no data).
  if (!FLEET_PAGE_OPEN && !fleetAuthed(req)) {
    return res.type('html').send(fleetLoginPageHtml());
  }
  if (!FLEET_PAGE_OPEN) refreshFleetCookie(req, res);   // slide the inactivity window
  return res.sendFile(path.join(__dirname, 'fleet.html'), { cacheControl: false });
}

// Simple, bulletproof full-screen map: tiny page (~23KB), Leaflet + OSM tiles
// loaded directly in the browser, all generator pins with Google Maps links and
// a DG search. No login, no service worker, no caching - always loads fresh.
app.get(['/quickmap', '/m', '/locate'], (req, res) => {
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; "
      + "script-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net; "
      + "style-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net; "
      + "img-src 'self' data: https:; "
      + "connect-src 'self'; font-src 'self' data:;"
  );
  res.set('Cache-Control', 'no-store, no-cache, must-revalidate');
  res.sendFile(path.join(__dirname, 'quickmap.html'), { cacheControl: false });
});

// Service Report generator - fill a per-generator service report and print/save
// as PDF (Deluxe Heavy Equipment Rental format). Self-contained page; genset
// details (engine, serial, kVA, hours) auto-fill from the embedded asset list.
app.get(['/service-report', '/report'], (req, res) => {
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; "
      + "img-src 'self' data:; connect-src 'self'; font-src 'self' data:;"
  );
  res.set('Cache-Control', 'no-cache');
  res.sendFile(path.join(__dirname, 'service-report.html'), { cacheControl: false });
});

// Major service schedule: a Sunday-by-Sunday plan built from live hours data.
// Major service = every 1500 running hours; one genset per team per Sunday.
app.get(['/major-service', '/major'], (req, res) => {
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; "
      + "img-src 'self' data:; connect-src 'self'; font-src 'self' data:;"
  );
  res.set('Cache-Control', 'no-cache');
  res.sendFile(path.join(__dirname, 'major-service.html'), { cacheControl: false });
});

// Monthly service report (analytics: how many gensets serviced, filters,
// technicians) - a live dashboard page, distinct from the printable form above.
app.get(['/service-monthly', '/monthly-report', '/monthly'], (req, res) => {
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; "
      + "img-src 'self' data:; connect-src 'self'; font-src 'self' data:;"
  );
  res.set('Cache-Control', 'no-cache');
  res.sendFile(path.join(__dirname, 'service-monthly.html'), { cacheControl: false });
});

app.get('/fleet', (req, res) => serveFleetPage(req, res, false));
// Fresh alias at a never-before-cached URL, served with no-store so it can
// never be held in any browser/service-worker cache. Same page, same login.
app.get('/livemap', (req, res) => serveFleetPage(req, res, true));
app.get('/map', (req, res) => serveFleetPage(req, res, true));

// Everything else falls back to the original LPO/invoice portal.
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, '..', 'public', 'index.html'));
});

// ---------- Optional: seed Deluxe Ops demo data on boot ----------
// Set ENABLE_OPS_DEMO=true to auto-populate the operations app with sample
// generators, jobs, technicians and a service feed the first time it boots with
// an empty fleet (handy for a live prototype). It never overwrites real data -
// if the fleet already has generators it does nothing. See scripts/ops-seed.js.
if (process.env.ENABLE_OPS_DEMO === 'true') {
  try {
    require('../scripts/ops-seed').seed();
  } catch (e) {
    console.error('Ops demo seed failed:', e && e.message);
  }
}

// ---------- Optional in-process daily backups ----------
// On Render, a separate cron-job container cannot see the web service's
// persistent disk, so the most reliable way to back up the SQLite file is from
// inside this process. Enable by setting ENABLE_DAILY_BACKUP=true. Runs once on
// startup, then every 24h. See scripts/backup-db.js and BACKUPS.md.
if (process.env.ENABLE_DAILY_BACKUP === 'true') {
  const { runBackup } = require('../scripts/backup-db');
  const ONE_DAY_MS = 24 * 60 * 60 * 1000;
  const tick = () => runBackup().catch((e) => console.error('Scheduled backup failed:', e));
  tick();
  setInterval(tick, ONE_DAY_MS);
  console.log('Daily in-process DB backups enabled');
}

// ---------- Optional daily automated alerts (email + WhatsApp) ----------
// Enable with ENABLE_DAILY_ALERTS=true. Sends each company's alert summary once
// a day at a configurable hour (per-company Settings -> "Send daily alerts at",
// default 07:00) in ALERT_TIMEZONE (default Asia/Dubai). The scheduler checks
// every 15 minutes and fires when the local hour matches, deduping per day.
// See server/alerts.js and ALERTS.md.
if (process.env.ENABLE_DAILY_ALERTS === 'true') {
  const ALERT_TZ = process.env.ALERT_TIMEZONE || 'Asia/Dubai';
  const CHECK_MS = 15 * 60 * 1000;
  const lastSent = {}; // company -> 'YYYY-MM-DD' (in ALERT_TZ) already handled today

  function tzNow() {
    const fmt = new Intl.DateTimeFormat('en-CA', {
      timeZone: ALERT_TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hour12: false
    });
    const parts = {};
    fmt.formatToParts(new Date()).forEach(function (p) { parts[p.type] = p.value; });
    return { date: parts.year + '-' + parts.month + '-' + parts.day, hour: parseInt(parts.hour, 10) };
  }

  const check = async () => {
    const now = tzNow();
    for (const company of VALID_COMPANIES) {
      try {
        const row = getState(company);
        const state = (row && row.data) ? row.data : {};
        const hour = (state.settings && state.settings.alertHour != null) ? Number(state.settings.alertHour) : 7;
        if (now.hour !== hour) continue;
        if (lastSent[company] === now.date) continue; // already handled today
        const out = await runCompanyAlerts(company, { force: false });
        lastSent[company] = now.date;
        if (out.sent) {
          console.log('Daily alerts [' + company + '] at ' + now.hour + ':00 ' + ALERT_TZ + ': ' + out.count +
            ' alert(s) - email ok=' + (out.email && out.email.ok) + ', whatsapp ok=' + (out.whatsapp && out.whatsapp.ok));
        }
      } catch (e) {
        console.error('Daily alerts failed for ' + company + ':', e && e.message);
      }
    }
  };

  setTimeout(check, 15000); // first check shortly after startup
  setInterval(check, CHECK_MS);
  console.log('Daily automated alerts enabled (' + ALERT_TZ + '; per-company hour, default 07:00)');
}

// ---------- Morning WhatsApp service reminder ----------
// Once a day (SERVICE_ALERT_HOUR, default 07:00 in ALERT_TIMEZONE) send a
// WhatsApp digest of the generators due for service to SERVICE_ALERT_WHATSAPP_TO.
// Runs only when Twilio WhatsApp is configured and at least one recipient is
// set; otherwise it stays dormant (the digest is still previewable in the app).
{
  const wa = require('./whatsapp');
  const mail = require('./email');
  const waRecips = serviceAlert.recipients();
  const emRecips = serviceAlert.emailRecipients();
  const waReady = wa.isConfigured() && waRecips.length;
  const emReady = mail.isConfigured() && emRecips.length;
  if (waReady || emReady) {
    const SA_TZ = process.env.ALERT_TIMEZONE || 'Asia/Dubai';
    const SA_HOUR = Number(process.env.SERVICE_ALERT_HOUR) >= 0 ? Number(process.env.SERVICE_ALERT_HOUR) : 7;
    const SA_CHECK_MS = 15 * 60 * 1000;
    let saLastSent = null; // 'YYYY-MM-DD' in SA_TZ already sent today
    const saNow = () => {
      const fmt = new Intl.DateTimeFormat('en-CA', {
        timeZone: SA_TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hour12: false,
      });
      const parts = {};
      fmt.formatToParts(new Date()).forEach((p) => { parts[p.type] = p.value; });
      return { date: parts.year + '-' + parts.month + '-' + parts.day, hour: parseInt(parts.hour, 10) };
    };
    const saCheck = async () => {
      const now = saNow();
      if (now.hour !== SA_HOUR) return;
      if (saLastSent === now.date) return;
      saLastSent = now.date;
      try {
        const out = await serviceAlert.sendDigest({});
        if (out.sent) console.log('[service-alert] sent ' + out.digest.count + ' due to ' + (out.recipients || []).length + ' recipient(s)');
      } catch (e) { console.error('[service-alert] failed:', e && e.message); }
    };
    setTimeout(saCheck, 20000);
    setInterval(saCheck, SA_CHECK_MS);
    const channels = [waReady ? 'WhatsApp' : null, emReady ? 'email' : null].filter(Boolean).join(' + ');
    console.log('[service-alert] morning reminder enabled via ' + channels + ' (' + SA_TZ + ' ' + SA_HOUR + ':00)');
  } else {
    console.log('[service-alert] morning reminder DORMANT - no channel ready. '
      + 'Set SMTP_* + SERVICE_ALERT_EMAIL_TO for email, and/or TWILIO_* + SERVICE_ALERT_WHATSAPP_TO for WhatsApp.');
  }
}

// Start polling Total Secure for live vehicle positions (no-op unless the
// TRACCAR_* env vars are set). Runs in the background; failures never crash the
// server - the last good positions stay on the map and the badge shows status.
positions.startPolling();
netsonic.startPolling();
oversee.startPolling();

// ---------- Keep-alive (stop the free instance sleeping) ----------
// A free Render web service sleeps after ~15 min without inbound traffic, which
// pauses live GPS polling and makes the map look frozen. Ping our own public URL
// every 10 minutes so the service stays awake 24/7 on its own - no external
// uptime monitor required. Render provides RENDER_EXTERNAL_URL automatically;
// override with KEEPALIVE_URL, or set KEEPALIVE_URL=off to disable.
// Fallback chain: explicit KEEPALIVE_URL, then Render's auto-provided external
// URL, then the known production URL - so the keep-alive works even if
// RENDER_EXTERNAL_URL isn't present. Set KEEPALIVE_URL=off to disable.
const KEEPALIVE_URL = process.env.KEEPALIVE_URL
  || process.env.RENDER_EXTERNAL_URL
  || 'https://deluxe-group-portal.onrender.com';
if (KEEPALIVE_URL && KEEPALIVE_URL.toLowerCase() !== 'off') {
  const pingUrl = KEEPALIVE_URL.replace(/\/+$/, '') + '/api/health';
  const ping = () => {
    fetch(pingUrl).catch((e) => console.warn('[keepalive] ping failed:', e && e.message));
  };
  setInterval(ping, 5 * 60 * 1000); // every 5 minutes, well under the ~15 min sleep timer
  setTimeout(ping, 30 * 1000);       // first ping shortly after startup
  console.log('[keepalive] self-ping enabled -> ' + pingUrl + ' (every 5 min)');
}

if (loginOtpActive()) {
  console.log('[login-otp] ENABLED - a 6-digit code is emailed to ' + maskEmail(OTP_EMAIL) + ' on every portal login.');
} else if (OTP_FLAG_ON && !emailConfigured()) {
  console.warn('[login-otp] requested (LOGIN_OTP set) but EMAIL IS NOT CONFIGURED - OTP is OFF so no one is locked out. Set SMTP_HOST/SMTP_USER/SMTP_PASS to activate.');
} else {
  console.log('[login-otp] off (set LOGIN_OTP=on and configure SMTP email to require a login code).');
}

app.listen(PORT, () => {
  console.log('Deluxe Group Portal server running on port ' + PORT);
  console.log('Open http://localhost:' + PORT + ' in your browser');
});
