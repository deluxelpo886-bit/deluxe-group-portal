/* Deluxe Fleet & Operations Portal — © 2026 Deluxe Heavy Equipment Rental L.L.C & Deluxe Energy Solutions L.L.C. All rights reserved. Proprietary & confidential. */
'use strict';
/*
 * Generator service log (hours-based servicing).
 *
 * Technicians submit a generator's current running hours after a service; the
 * system computes the next service due at (current hours + interval, default
 * 350) and stores it. The office can then see every generator's next-service
 * target. Data is kept in a small JSON file under data/ so it survives restarts
 * without touching the main database schema.
 */

const fs = require('fs');
const path = require('path');

// Store next to the database so the data lives on the same persistent disk
// (a plain app-folder path is wiped on every Render deploy).
const DIR = path.dirname(process.env.DB_PATH || path.join(__dirname, '..', 'data', 'deluxe.db'));
const FILE = path.join(DIR, 'service.json');
const DEFAULT_INTERVAL = 350;

// Portal rule: service interval depends on generator size. 250 kVA and above
// run 450 hours between services; anything below 250 kVA runs 350 hours.
function intervalForKva(kva) {
  const n = Number(kva);
  return (isFinite(n) && n >= 250) ? 450 : 350;
}

let store = {}; // DG (upper) -> latest record
try {
  if (fs.existsSync(FILE)) store = JSON.parse(fs.readFileSync(FILE, 'utf8')) || {};
} catch (_) { store = {}; }

function persist() {
  try {
    if (!fs.existsSync(DIR)) fs.mkdirSync(DIR, { recursive: true });
    fs.writeFileSync(FILE, JSON.stringify(store, null, 2));
  } catch (_) { /* best-effort */ }
}

// Record a service. Returns the stored entry (with computed nextService).
function logService(rec) {
  const dg = String((rec && rec.dg) || '').trim().toUpperCase();
  if (!dg) throw new Error('Generator (DG) number is required');

  const hours = Number(rec.hours);
  if (!isFinite(hours) || hours < 0) throw new Error('A valid current hours reading is required');

  // Interval: an explicit value wins; otherwise the kVA-based portal rule
  // (450h for >=250 kVA, 350h below) when the size is known; else the default.
  const interval = Number(rec.interval) > 0 ? Number(rec.interval)
    : (rec.kva != null ? intervalForKva(rec.kva) : DEFAULT_INTERVAL);
  // Next-service hours: use an explicit value when given (e.g. from an imported
  // asset list), otherwise current hours + interval.
  const nextService = Number(rec.nextService) > 0 ? Number(rec.nextService) : hours + interval;
  const date = (rec.date && String(rec.date).slice(0, 10)) || new Date().toISOString().slice(0, 10);
  const prev = store[dg];

  // Work out the real running rate (hours/day). Priority:
  //   1. an explicit value the technician entered,
  //   2. observed automatically from the gap between this reading and the last,
  //   3. the default 12h/day contract.
  // A 24h customer therefore reaches the next service (+interval hours) in about
  // half the days a 12h customer does - and the next-service DATE reflects that.
  const CONTRACT_DAILY_HOURS = 12;
  let observedDailyHours = null;
  if (prev && isFinite(prev.hours) && prev.date) {
    const days = (new Date(date + 'T00:00:00') - new Date(prev.date + 'T00:00:00')) / 86400000;
    const dh = hours - prev.hours;
    if (days > 0 && dh > 0) observedDailyHours = dh / days;
  }
  const explicitDaily = Number(rec.dailyHours) > 0 ? Number(rec.dailyHours) : null;
  const effectiveDailyHours = explicitDaily || observedDailyHours || CONTRACT_DAILY_HOURS;
  // Ops-head rule: the 250+ kVA machines are serviced every 450 HOURS, and the
  // contract runs them ~12-14 hours/day on average. So the next-service DATE is
  // 450h / 13h-per-day = about 35 days after the service (not a fixed calendar
  // gap). This is forced for 450-hour machines so the date always reflects the
  // real 12-14 h/day contract. Smaller (350-hour) machines keep the
  // explicit-date-or-observed-estimate behaviour.
  const FIXED_DAYS_450 = 38; // ops-head rule: 450-hour service (250 kVA and above) -> next date = service + 38 days
  // Optional per-record override of the fixed calendar gap (e.g. a low-use
  // STANDBY 450h unit that runs far less than the 12-14 h/day contract, so its
  // service stretches to more calendar days). Falls back to FIXED_DAYS_450.
  // A per-record fixed calendar cycle. Used for two cases:
  //  - a low-use STANDBY 450h unit that runs far less than contract, and
  //  - a heavy 24h-a-day unit the office keeps on a short fixed cycle (e.g. 14
  //    days) regardless of the hours estimate.
  // When set, it wins for ANY interval: next date = service date + fixedDays.
  const recFixedDays = (rec.fixedDays != null && isFinite(Number(rec.fixedDays)) && Number(rec.fixedDays) > 0)
    ? Math.round(Number(rec.fixedDays))
    : null;
  // Real MEASURED running rate (not the 12 h/day contract default): only an
  // explicit technician value or an observed meter-gap counts. Used to band the
  // unit's usage the way the ops head reads it: heavy >=12 h/day, moderate 6-12,
  // light <6.
  const measuredDaily = explicitDaily || observedDailyHours;
  const HEAVY_DAILY = 12;
  const usage = (measuredDaily == null) ? null
    : (measuredDaily >= HEAVY_DAILY ? 'heavy' : (measuredDaily >= 6 ? 'moderate' : 'light'));
  const isHeavyUse = usage === 'heavy';

  // Ops-head rule: a HEAVY-USE machine burns through the service interval far
  // faster than the calendar, so its next-service DATE is projected from the real
  // hours (counting down from the latest confirmed reading when we have one) - NOT
  // from a fixed calendar gap or an imported date. Moderate- and light-use
  // machines KEEP their recorded date exactly as it was.
  // Ops-head rule: we can't predict WHEN a customer will run the set, so EVERY
  // service is planned on at least the 12 h/day contract - and FASTER only for a
  // unit we have truly MEASURED running harder than 12 h/day (e.g. a 24 h
  // customer reaches the next service in about half the days). A low-use unit is
  // therefore NOT pushed months out on its tiny measured rate: it stays on the
  // 12 h/day plan so a sudden jump in the customer's usage never slips a service.
  const scheduleRate = Math.max(measuredDaily || CONTRACT_DAILY_HOURS, CONTRACT_DAILY_HOURS);
  // Count the interval hours down from the latest confirmed meter reading when we
  // have one (else from the service reading itself).
  const baseHours = (rec.currentHours != null && isFinite(Number(rec.currentHours)) && Number(rec.currentHours) >= 0)
    ? Number(rec.currentHours) : hours;
  const baseDate = (rec.currentHoursDate && /^\d{4}-\d\d-\d\d/.test(String(rec.currentHoursDate)))
    ? String(rec.currentHoursDate).slice(0, 10) : date;
  const remainingHrs = Number(nextService) - baseHours;
  const projDays = Math.max(1, Math.round(remainingHrs / scheduleRate));
  const projFrom = new Date(baseDate + 'T00:00:00');
  projFrom.setDate(projFrom.getDate() + projDays);
  const projDate = projFrom.toISOString().slice(0, 10);

  // A per-record fixedDays cycle the office hand-set still wins (a date the ops
  // head fixed, or a special short cycle): next date = service date + fixedDays.
  const daysToService = recFixedDays ? recFixedDays : projDays;
  const nsd = new Date(date + 'T00:00:00');
  nsd.setDate(nsd.getDate() + daysToService);
  // Next-service DATE: office fixedDays override, else the 12 h/day-floor
  // projection (which is already sooner for measured heavy/24h users).
  const nextServiceDate = recFixedDays
    ? nsd.toISOString().slice(0, 10)
    : projDate;
  const round1 = (n) => (n == null ? null : Math.round(n * 10) / 10);

  const entry = {
    dg,
    hours,
    interval,
    nextService,
    nextServiceDate,
    dailyHours: explicitDaily,
    observedDailyHours: round1(observedDailyHours),
    effectiveDailyHours: round1(effectiveDailyHours),
    // Usage band (from the real measured rate): 'heavy' >=12 h/day, 'moderate'
    // 6-12, 'light' <6, null when we have no measured rate yet.
    usage,
    // True when the next-service date was projected from real hours (heavy-use
    // rule) rather than a calendar date.
    dateFromHours: !recFixedDays,
    daysToService,
    date,
    checks: {
      oil: !!rec.oil,
      oilFilter: !!rec.oilFilter,
      fuelFilter: !!rec.fuelFilter,
      airFilter: !!rec.airFilter,
    },
    technician: String((rec.technician) || '').trim(),
    notes: String((rec.notes) || '').trim(),
    // Optional photo of the controller / service card, already resized to a small
    // JPEG data URL on the client. Rejected if not an image or unreasonably large.
    photo: (typeof rec.photo === 'string' && rec.photo.slice(0, 11) === 'data:image/' && rec.photo.length < 3000000) ? rec.photo : null,
    // Who created this record: 'seed' when replayed from the asset-list seed on
    // boot, 'manual' when a person entered it in the app. Manual entries are
    // protected from being wiped by a later seed re-import (see applySeed).
    source: (rec.source === 'seed') ? 'seed' : 'manual',
    // Office-set priority flag: forces the unit to show RED / top of the service
    // plan regardless of the hours/date window (e.g. a far-site big set the office
    // wants serviced on the next trip no matter what).
    urgent: !!rec.urgent,
    // Office "skip / snooze until" date (YYYY-MM-DD): the unit is held out of the
    // due/overdue lists until this date, then resumes normally. Used to skip an
    // area the team isn't visiting yet (e.g. a far site for a few days).
    snoozeUntil: (rec.snoozeUntil && /^\d{4}-\d\d-\d\d/.test(String(rec.snoozeUntil))) ? String(rec.snoozeUntil).slice(0, 10) : ((prev && prev.snoozeUntil) || null),
    updatedAt: new Date().toISOString(),
  };

  // Optional confirmed current-hours reading carried on the same record (e.g. a
  // service card plus a later "hours check" from the controller). When present it
  // lets the hours-first due engine treat the unit as confirmed, and it survives
  // deploys because it travels in the seed rather than only in a live reading.
  if (rec.currentHours != null && isFinite(Number(rec.currentHours)) && Number(rec.currentHours) >= 0) {
    entry.currentHours = Number(rec.currentHours);
    entry.currentHoursDate = (rec.currentHoursDate && /^\d{4}-\d\d-\d\d/.test(String(rec.currentHoursDate)))
      ? String(rec.currentHoursDate).slice(0, 10) : entry.date;
    entry.hoursToService = isFinite(entry.nextService) ? Math.round(Number(entry.nextService) - entry.currentHours) : null;
  }

  const history = (prev && Array.isArray(prev.history) ? prev.history : []).concat([{
    date: entry.date,
    hours: entry.hours,
    nextService: entry.nextService,
    technician: entry.technician,
    // Record WHICH filters were changed on this service, so the monthly service
    // report can count oil / oil-filter / fuel-filter / air-filter per event
    // (not only on the latest service). A plain service event (not a reading).
    checks: {
      oil: !!(entry.checks && entry.checks.oil),
      oilFilter: !!(entry.checks && entry.checks.oilFilter),
      fuelFilter: !!(entry.checks && entry.checks.fuelFilter),
      airFilter: !!(entry.checks && entry.checks.airFilter),
    },
    service: true,
    updatedAt: entry.updatedAt,
  }]).slice(-60);
  entry.history = history;

  store[dg] = entry;
  persist();
  return entry;
}

// Record a plain hours reading WITHOUT performing a service. Use this for the
// low-usage / far-site case (e.g. a generator in Ruwais that has only run 100h
// against a 350h interval): the office wants the real current hours and the
// real hours-remaining, but the generator is NOT due yet and its next-service
// target must stay exactly where it was. So we update currentHours /
// currentHoursDate / hoursToService on the existing entry and leave nextService,
// nextServiceDate and the service history untouched. If the generator has no
// service record yet we create a light one (nextService = hours + interval) so
// there is something to measure against.
function logReading(rec) {
  const dg = String((rec && rec.dg) || '').trim().toUpperCase();
  if (!dg) throw new Error('Generator (DG) number is required');

  const hours = Number(rec.hours);
  if (!isFinite(hours) || hours < 0) throw new Error('A valid current hours reading is required');

  const date = (rec.date && String(rec.date).slice(0, 10)) || new Date().toISOString().slice(0, 10);
  const prev = store[dg];

  // Base entry: keep the existing service record if there is one, otherwise
  // create a minimal one so the reading has a next-service target to count down
  // towards.
  let entry;
  if (prev) {
    entry = Object.assign({}, prev);
  } else {
    const interval = Number(rec.interval) > 0 ? Number(rec.interval) : DEFAULT_INTERVAL;
    entry = {
      dg,
      hours,
      interval,
      nextService: hours + interval,
      nextServiceDate: null,
      dailyHours: null,
      observedDailyHours: null,
      effectiveDailyHours: null,
      daysToService: null,
      date,
      checks: { oil: false, oilFilter: false, fuelFilter: false, airFilter: false },
      technician: '',
      notes: '',
      photo: null,
      history: [],
    };
  }

  // Observed running rate since the last known hours point (a previous reading
  // or the last service), used only to project a rough date for the remaining
  // hours - it does not move the service target.
  const lastHours = isFinite(entry.currentHours) ? Number(entry.currentHours) : Number(entry.hours);
  const lastDate = entry.currentHoursDate || entry.date;
  let observed = null;
  if (isFinite(lastHours) && lastDate) {
    const days = (new Date(date + 'T00:00:00') - new Date(lastDate + 'T00:00:00')) / 86400000;
    const dh = hours - lastHours;
    if (days > 0 && dh > 0) observed = dh / days;
  }
  const round1 = (n) => (n == null ? null : Math.round(n * 10) / 10);

  entry.currentHours = hours;
  entry.currentHoursDate = date;
  const target = Number(entry.nextService);
  entry.hoursToService = isFinite(target) ? Math.round(target - hours) : null;
  if (observed) entry.readingDailyHours = round1(observed);
  // Optional controller photo the technician uploaded with the reading (small
  // JPEG data URL, already resized on the phone). Lets the office verify the meter.
  if (typeof rec.photo === 'string' && rec.photo.slice(0, 11) === 'data:image/' && rec.photo.length < 3000000) {
    entry.photo = rec.photo;
    entry.photoAt = entry.updatedAt;
    entry.photoBy = String((rec.technician) || '').trim();
  }
  // A person logged this hours reading in the app, so protect it from seed re-import.
  if (rec.source !== 'seed') entry.source = 'manual';
  entry.updatedAt = new Date().toISOString();

  // Log the reading in history, tagged so it is distinguishable from a service.
  const history = (Array.isArray(entry.history) ? entry.history : []).concat([{
    date,
    hours,
    reading: true,
    hoursToService: entry.hoursToService,
    technician: String((rec.technician) || '').trim(),
    updatedAt: entry.updatedAt,
  }]).slice(-30);
  entry.history = history;

  store[dg] = entry;
  persist();
  return entry;
}

// All generators with a service record, most-recently-updated first. The photo
// is stripped from the list (fetched separately via getPhoto) to keep it light;
// a hasPhoto flag tells the UI whether one exists.
function getAll() {
  return Object.keys(store)
    .map((k) => {
      const copy = Object.assign({}, store[k]);
      copy.hasPhoto = !!copy.photo;
      delete copy.photo;
      return copy;
    })
    .sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
}

function getPhoto(dg) {
  const e = store[String(dg || '').trim().toUpperCase()];
  return e && e.photo ? e.photo : null;
}

function remove(dg) {
  const key = String(dg || '').trim().toUpperCase();
  if (store[key]) { delete store[key]; persist(); return true; }
  return false;
}

// One-time bulk import of historical service records (e.g. from an existing
// service report). Records are replayed in the order given through logService,
// so running-rate detection, next-service hours and next-service dates are all
// computed exactly as if a technician had entered each one by hand. Guarded by a
// marker file on the persistent disk keyed by `version`, so it imports at most
// once and is safe to leave wired into startup across deploys and restarts.
function applySeed(records, version) {
  if (!Array.isArray(records) || !version) return { skipped: true };
  const marker = path.join(DIR, 'service-seed.json');
  let applied = {};
  try {
    if (fs.existsSync(marker)) applied = JSON.parse(fs.readFileSync(marker, 'utf8')) || {};
  } catch (_) { applied = {}; }
  if (applied[version]) return { skipped: true, version };

  // Re-import the seed, but NEVER silently destroy what a person typed in the app.
  // A record entered manually (source 'manual') is preserved and the matching seed
  // row(s) are skipped, UNLESS the seed row is genuinely newer (a later service
  // date) - in which case the fresher office data wins. Seed-sourced records are
  // rebuilt cleanly (existing history dropped) so an updated report replaces the
  // old data instead of stacking duplicates. Generators not in the seed are left
  // untouched. Records for the same DG are replayed in order so running-rate,
  // next-service hours and dates compute exactly as if entered by hand.
  const up = (r) => String((r && r.dg) || '').trim().toUpperCase();
  const rebuilt = new Set(); // DGs already wiped-and-reset in this run
  let n = 0;
  let kept = 0;
  for (const r of records) {
    const dg = up(r);
    if (!dg) continue;
    const cur = store[dg];
    if (cur && cur.source === 'manual' && !rebuilt.has(dg)) {
      const seedDate = String((r && r.date) || '').slice(0, 10);
      const curDate = String((cur && cur.date) || '').slice(0, 10);
      const seedHrsDate = String((r && r.currentHoursDate) || '').slice(0, 10);
      const curHrsDate = String((cur && cur.currentHoursDate) || '').slice(0, 10);
      // The seed (office data) should win over a manual entry when it is fresher by
      // EITHER measure: a newer service date, OR a newer confirmed hour-meter reading
      // (currentHoursDate). The latter matters because a manual entry can be an old
      // service with no reading, while the office has since logged a current meter -
      // without this, that fresh reading would never land and the unit would show a
      // stale (often false "overdue") estimate date on the service plan.
      const seedServiceNewer = seedDate && curDate < seedDate;
      const seedReadingNewer = seedHrsDate && (!curHrsDate || curHrsDate < seedHrsDate);
      // Keep the operator's manual entry only when the seed brings nothing fresher.
      if (!seedServiceNewer && !seedReadingNewer) { kept += 1; continue; }
    }
    if (store[dg] && !rebuilt.has(dg)) { delete store[dg]; rebuilt.add(dg); }
    try { logService(Object.assign({}, r, { source: 'seed' })); n += 1; } catch (_) { /* skip an unparseable row */ }
  }
  applied[version] = { at: new Date().toISOString(), count: n, kept };
  try {
    if (!fs.existsSync(DIR)) fs.mkdirSync(DIR, { recursive: true });
    fs.writeFileSync(marker, JSON.stringify(applied, null, 2));
  } catch (_) { /* best-effort */ }
  return { applied: n, kept, version };
}

// Classify a generator's service urgency the way an operation head should read
// it: by real running HOURS when we have a confirmed reading (from an "Hours
// check"), and only falling back to the calendar-date estimate when we don't -
// and in that case telling the office to CONFIRM the hours before sending a team
// rather than treating the estimate as gospel. This is what stops a low-usage
// machine (ran 100h of 350) being dispatched just because a date passed.
//
// States: 'paused' (off-hire), 'due' (confirmed by hours - send), 'plan'
// (confirmed, within hoursSoon of due), 'confirm' (estimate says due/soon but
// hours not confirmed - verify first), 'ok' (not due).
function classifyDue(g, todayStr, opts) {
  opts = opts || {};
  const hoursSoon = opts.hoursSoon > 0 ? opts.hoursSoon : 50;
  const windowDays = opts.windowDays > 0 ? opts.windowDays : 7;
  if (!g) return { state: 'ok', send: false, confirmed: false, label: '' };
  if (g.offHire) return { state: 'paused', send: false, confirmed: false, label: 'Paused (off-hire)' };
  // Office "skip until" — hold this unit out of the due/overdue lists until the
  // snooze date passes, then it resumes normally.
  if (g.snoozeUntil && /^\d{4}-\d\d-\d\d/.test(String(g.snoozeUntil)) && String(g.snoozeUntil).slice(0, 10) >= todayStr) {
    return { state: 'snoozed', send: false, confirmed: false, snoozeUntil: String(g.snoozeUntil).slice(0, 10), label: 'Skipped until ' + String(g.snoozeUntil).slice(0, 10) };
  }

  // A next-service date set by the office (forcedNextDate) takes priority over an older hour reading.
  const hasReading = g.currentHours != null && isFinite(Number(g.currentHours)) && !g.forcedNextDate;
  if (hasReading) {
    const reading = Number(g.currentHours);
    const left = Math.round(Number(g.nextService) - reading);
    if (left <= 0) return { state: 'due', send: true, confirmed: true, hoursLeft: left, label: 'Due now — ' + Math.abs(left) + ' h over (confirmed)' };
    // Project a STALE reading forward by the unit's real daily run-rate before
    // trusting "x h left". A 24 h/day machine read two weeks ago has already run
    // ~340h since, so the raw reading badly understates the hours used and can
    // hide a unit that is actually due (this is exactly how a 24h genset slips
    // past a tight 15-day cycle). If the projection reaches the service hours we
    // surface it to CONFIRM (verify the meter) - never auto-dispatch on an
    // estimate, matching the confirmed-hours rule above.
    const daily = Number(g.dailyHours);
    const readDate = String(g.currentHoursDate || '').slice(0, 10);
    if (daily > 0 && /^\d{4}-\d\d-\d\d$/.test(readDate)) {
      const daysOld = Math.round((new Date(todayStr + 'T00:00:00') - new Date(readDate + 'T00:00:00')) / 86400000);
      if (daysOld >= 2) {
        const projected = reading + daily * daysOld;
        const leftProj = Math.round(Number(g.nextService) - projected);
        if (leftProj <= 0) return { state: 'confirm', send: false, confirmed: false, hoursLeft: left, projectedOver: Math.abs(leftProj), daysOld, label: 'Likely DUE — ~' + Math.abs(leftProj) + ' h over by projection (' + daily + ' h/day, meter ' + daysOld + 'd old) — confirm meter' };
        if (leftProj <= hoursSoon) return { state: 'confirm', send: false, confirmed: false, hoursLeft: left, projectedLeft: leftProj, daysOld, label: 'Likely due soon — ~' + leftProj + ' h left by projection (' + daily + ' h/day) — confirm meter' };
      }
    }
    if (left <= hoursSoon) return { state: 'plan', send: false, confirmed: true, hoursLeft: left, label: left + ' h left (confirmed) — plan soon' };
    return { state: 'ok', send: false, confirmed: true, hoursLeft: left, label: left + ' h left (confirmed)' };
  }

  if (g.nextServiceDate && /^\d{4}-\d\d-\d\d/.test(String(g.nextServiceDate))) {
    const days = Math.round((new Date(g.nextServiceDate + 'T00:00:00') - new Date(todayStr + 'T00:00:00')) / 86400000);
    if (days <= windowDays) {
      const when = days < 0 ? ('due ' + Math.abs(days) + 'd ago') : (days === 0 ? 'due today' : ('due in ' + days + 'd'));
      return { state: 'confirm', send: false, confirmed: false, daysEst: days, label: 'Estimate: ' + when + ' — confirm hours first' };
    }
  }
  return { state: 'ok', send: false, confirmed: false, label: 'Not due' };
}

// One-time services entered by the office (saved exactly as if typed on the
// Service page). Unlike applySeed this never rebuilds a unit or drops its history,
// and each entry is stored as manual so a later seed cannot overwrite it.
function applyManualEntries(entries, version) {
  if (!Array.isArray(entries) || !version) return { skipped: true };
  const marker = path.join(DIR, "service-manual-seed.json");
  let applied = {};
  try { if (fs.existsSync(marker)) applied = JSON.parse(fs.readFileSync(marker, "utf8")) || {}; } catch (_) { applied = {}; }
  if (applied[version]) return { skipped: true, version };
  let n = 0;
  for (const e of entries) {
    try { logService(Object.assign({}, e, { source: "manual" })); n += 1; } catch (_) { /* skip a bad row */ }
  }
  applied[version] = { at: new Date().toISOString(), count: n };
  try {
    if (!fs.existsSync(DIR)) fs.mkdirSync(DIR, { recursive: true });
    fs.writeFileSync(marker, JSON.stringify(applied, null, 2));
  } catch (_) { /* best-effort */ }
  return { applied: n, version };
}

module.exports = { logService, logReading, getAll, getPhoto, remove, applySeed, applyManualEntries, classifyDue, DEFAULT_INTERVAL, intervalForKva };
