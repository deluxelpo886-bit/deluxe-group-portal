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

// ---- Customer requirements for repair & rewinding ----
// Choosing a requirement on the quotation sets the job type (repair or rewinding), fills the
// scope of work, the parts list, exclusions and customer responsibilities. Every line is editable
// before the quote is saved. Prices are never filled in here; the estimator enters them.
const REQUIREMENTS = [
  {
    key: 'rewind', label: 'Alternator rewinding', repairType: 'rewind',
    scope: [
      'Inspect the alternator: insulation resistance (megger) to earth on each phase, winding resistance of each phase, rotor and bearing check, AVR and rectifier diode check. Photograph the windings and record the nameplate.',
      'Remove the alternator from the set. Strip the end covers, bearings, AVR and rotor as required.',
      'Stator: remove the old windings and slot insulation, clean the core, check the laminations for hot spots and damage, and repair the core where possible.',
      'Rewind the stator with new enamelled copper wire of the original size, to the original winding pattern (turns per coil and connection). Use slot liners, phase separators and end-winding insulation rated to the insulation class of the machine.',
      'Impregnate the windings in insulating varnish (vacuum-pressure impregnation where available) and cure in an oven.',
      'Rotor: rewind or replace the field winding as found, check the slip rings, and balance as required.',
      'Replace the drive-end and non-drive-end bearings with the correct type, greased to the maker\u2019s specification.',
      'Test the rewound alternator: insulation resistance before and after curing, balanced winding resistance on each phase, high-voltage withstand test, phase sequence and polarity, no-load voltage build-up, and an on-load test on the set.',
      'Refit the alternator, align the coupling, and issue the test report and certificate with the readings.'
    ],
    parts: ['Enamelled copper wire (class to match the machine)', 'Slot liners, phase separators and end-winding insulation', 'Insulating varnish for impregnation', 'Drive-end and non-drive-end bearings', 'Rectifier diodes', 'AVR (only if found faulty)'],
    exclusions: ['Engine work and control panel repair, unless quoted separately', 'Damage to the rotor shaft or frame found after the strip-down, which will be quoted separately', 'Crane and lifting for removal and refit, unless included'],
    responsibilities: ['Safe access and a clean, flat working area', 'Crane or lifting, unless included', 'Load and fuel for the on-load test']
  },
  {
    key: 'major', label: 'Major overhaul (engine)', repairType: 'engine',
    scope: [
      'Preparation: record the engine hours and controller readings, photograph the unit, drain oil and coolant, and label and bag all fasteners.',
      'Strip-down: remove heads, injectors, rocker gear, turbocharger, manifolds, sump, oil pump, water pump, timing cover, and the flywheel or drive plate.',
      'Cylinder heads: pressure test, check flatness, reface if within the limit, and replace any head that is cracked or out of limit.',
      'Valves: lap or replace the valves, check guides and seats, and set the valve clearances at assembly.',
      'Injectors: bench test each injector for spray pattern, opening pressure and leak-down. Replace the nozzles or injectors that fail, and fit new seals.',
      'Pistons, rings and liners: measure bore wear and taper, fit new ring sets and pistons where needed, and replace the liners and liner seals where needed.',
      'Crankshaft: measure all journals, check for cracks, and regrind to the next undersize where needed (machine shop). Record the undersize used.',
      'Bearings: replace all main and connecting-rod bearing shells to the undersize, replace the thrust washers, and check end float and bearing clearances (plastigauge or micrometer).',
      'Connecting rods: check the bores and bushes, replace the rod bolts as a set, and check alignment.',
      'Camshaft and timing: check cam lobes, followers and bushes, and replace timing gears or chain and tensioners as a set where worn.',
      'Lubrication: replace the oil pump (or its repair kit), clean or replace the oil cooler, replace the oil filters, and fit new crankshaft seals and sump gasket.',
      'Cooling: replace the water pump, thermostat, belts and hoses where worn, pressure test and clean the radiator.',
      'Air, exhaust and turbocharger: replace the air filter element, overhaul or replace the turbocharger, replace the manifold gaskets, and check the exhaust and silencer.',
      'Fuel system: replace the fuel filters and water separator, check the lift pump and fuel pressure, and replace damaged fuel lines.',
      'Governor and electrical: check the governor linkage and actuator, set the speed to the rated frequency, check the starter, battery and charging, check the wiring and sensors, and clear and record the controller alarms.',
      'Reassembly: fit a full gasket set, set the valve and injector timing, prime the lubrication system, and check every joint for leaks.',
      'Testing: warm up, then load in steps (25%, 50%, 75% and 100%) on a load bank, recording voltage, frequency, oil pressure, coolant temperature and exhaust colour at each step. Full-load run for the agreed period.',
      'Handover: test report, list of parts fitted, list of parts recommended but not fitted, and the warranty card.'
    ],
    parts: ['Full engine gasket set', 'Main bearing shells (set)', 'Connecting-rod bearing shells (set)', 'Thrust washers', 'Piston and ring sets', 'Cylinder liners and seals (if wet liners)', 'Valve set', 'Injectors or nozzles', 'Oil, fuel, water separator and air filters', 'Water pump, thermostat and belts', 'Turbocharger (overhauled or new)', 'Timing gears or chain and tensioners (as required)', 'Oil and coolant (quantity per maker\u2019s manual)'],
    exclusions: ['Control panel repair or replacement, unless listed', 'Cabling outside the engine, the enclosure, the canopy and the fuel tank', 'The alternator rewind, unless quoted separately', 'Electronic service tool and ECM reprogramming, unless listed', 'Crane, lifting, power, fuel and test load, unless listed as included', 'Any work found necessary after the strip-down and not listed above (quoted separately, with written approval)'],
    responsibilities: ['Safe access and a clean, flat working area', 'Crane or lifting, unless included', 'Power, fuel and the test load, unless the load bank is included', 'Written approval before any extra work is carried out']
  },
  {
    key: 'topend', label: 'Top-end overhaul (engine)', repairType: 'engine',
    scope: [
      'Preparation: record hours and controller readings, drain coolant, and label all fasteners.',
      'Remove the cylinder heads, rocker gear, injectors and manifolds.',
      'Cylinder heads: pressure test, check flatness, reface if within the limit, replace any head that is cracked or out of limit.',
      'Valves: lap or replace the valves, check guides and seats, and set the valve clearances at assembly.',
      'Injectors: bench test each injector and replace the nozzles or injectors that fail. Fit new seals and copper washers.',
      'Pistons, rings and liners: measure bore wear, fit new ring sets (and pistons where damaged), and replace liners and liner seals where needed.',
      'Gaskets: fit a full top-end gasket set (head gaskets, manifold gaskets, valve cover gasket, injector seals).',
      'Reassembly: set valve clearances and injector timing, refit the fuel lines, and check for leaks.',
      'Testing: warm up, then load in steps on a load bank, recording voltage, frequency, oil pressure, coolant temperature and exhaust colour. Compression or injector balance test before and after the work.',
      'Handover: test report, list of parts fitted, list of parts recommended but not fitted, and the warranty card.'
    ],
    parts: ['Full top-end gasket set', 'Cylinder head gaskets', 'Valve set', 'Piston and ring sets (as required)', 'Cylinder liners and seals (as required)', 'Injectors or nozzles (as required)', 'Oil and fuel filters'],
    exclusions: ['Crankshaft and main or connecting-rod bearings (not part of a top-end overhaul)', 'Control panel and cabling', 'Crane, lifting, power, fuel and test load, unless listed as included', 'Any work found necessary after the strip-down and not listed above (quoted separately, with written approval)'],
    responsibilities: ['Safe access and a clean, flat working area', 'Crane or lifting, unless included', 'Power, fuel and the test load', 'Written approval before any extra work is carried out']
  },
  {
    key: 'rebuild', label: 'Engine rebuild', repairType: 'engine',
    scope: [
      'Everything in the major overhaul scope.',
      'Block and crankshaft: inspect for cracks, machine or replace the block and crankshaft as found, and record every measurement.',
      'Full reconditioning of the camshaft, followers and timing gear train.',
      'Test: full load test with the readings recorded, and a written statement of the rebuild standard.',
      'Warranty period and terms to be agreed in writing with the quotation.'
    ],
    parts: ['All parts listed in the major overhaul', 'Replacement block or crankshaft (as found)', 'Camshaft and followers (as required)'],
    exclusions: ['Control panel and cabling', 'Crane, lifting, power, fuel and test load, unless listed as included', 'Any work found necessary after the strip-down and not listed above (quoted separately, with written approval)'],
    responsibilities: ['Safe access and a clean, flat working area', 'Crane or lifting, unless included', 'Written approval of the rebuild standard and warranty before work starts']
  },
  {
    key: 'fault', label: 'Engine repair for a specific fault', repairType: 'engine',
    scope: [
      'Strip only the part of the engine affected by the fault. Describe the fault and the test result that proves it in the quotation.',
      'Replace the parts that have failed (listed below). Replace the gaskets and seals disturbed by the work.',
      'Check the parts that were not replaced against the limits, and list any that are close to the limit as recommendations.',
      'Refit, set clearances and timing, prime, and test on load.',
      'Test with readings recorded before and after the repair (compression, injector balance, boost, or load test in steps, as applicable).',
      'Handover with the test readings, the parts list and a recommendation for any further work.'
    ],
    parts: ['Failed parts (as found on inspection)', 'Gaskets and seals disturbed by the work'],
    exclusions: ['Work on other systems not connected with the fault, unless the customer approves it in writing', 'Parts found worn but not part of the fault (listed as recommendations)'],
    responsibilities: ['Safe access and a clean, flat working area', 'Power, fuel and the test load', 'Written approval before any extra work']
  },
  {
    key: 'avr', label: 'AVR / controller replacement', repairType: 'avr',
    scope: [
      'Remove the faulty AVR or controller and record its part number and settings.',
      'Fit the replacement, check the wiring, and set the AVR or controller to the machine settings.',
      'Test voltage build-up, regulation under load, and the protective alarms.',
      'Handover with the test readings and the settings record.'
    ],
    parts: ['AVR or controller (as required)', 'Wiring and connectors (as required)'],
    exclusions: ['Alternator rewinding, unless quoted separately', 'Engine work, unless listed'],
    responsibilities: ['Safe access', 'Power and the test load']
  },
  {
    key: 'bearing', label: 'Bearing / mechanical repair', repairType: 'bearing',
    scope: [
      'Inspect and measure the bearing, shaft or coupling concerned, and record the readings.',
      'Replace the bearing or the worn part as found, using the correct type and size.',
      'Check alignment and run the set to confirm the repair.',
      'Handover with the readings and a list of parts fitted.'
    ],
    parts: ['Bearing or mechanical part (as found)', 'Grease or oil (as required)'],
    exclusions: ['Other mechanical work not connected with the fault', 'Crane and lifting, unless included'],
    responsibilities: ['Safe access', 'Crane or lifting, if required']
  },
  {
    key: 'other', label: 'Other workshop job', repairType: 'other',
    scope: ['Describe the job, the findings and the work to be done. Add one line per task.'],
    parts: [],
    exclusions: ['Anything not described in the scope above'],
    responsibilities: ['Safe access and a clean working area']
  }
];

function requirementFor(key) { return REQUIREMENTS.find((x) => x.key === String(key || '')) || null; }

// Text lines from an array or from a newline-separated string. Keeps at most 60 lines of 400 characters.
function textLines(v) {
  const arr = Array.isArray(v) ? v : String(v || '').split(/\r?\n/);
  return arr.map((x) => String(x == null ? '' : x).trim().slice(0, 400)).filter(Boolean).slice(0, 60);
}

function buildRepair(rec) {
  const kva = Number(rec.kva) || 0;
  // A chosen customer requirement decides the job type (repair or rewinding); otherwise use the form value.
  const reqFirst = requirementFor(rec.requirement);
  const type = reqFirst ? reqFirst.repairType : (s(rec.repairType, 20) || 'rewind');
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
  // The requirement (if chosen) supplies the default scope; the office can edit each line.
  const req = requirementFor(rec.requirement);
  const scope = rec.scope != null ? textLines(rec.scope) : (req ? req.scope.slice() : []);
  const exclusions = rec.exclusions != null ? textLines(rec.exclusions) : (req ? req.exclusions.slice() : []);
  const responsibilities = rec.responsibilities != null ? textLines(rec.responsibilities) : (req ? req.responsibilities.slice() : []);
  return {
    kind: 'repair', kva, repairType: type, repairLabel: req ? req.label : typeDef.label,
    requirement: req ? req.key : '',
    scope, exclusions, responsibilities,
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

module.exports = { VAT_RATE, DEFAULT_CARD, create, remove, getAll, getOne, getCard, saveCard, buildRental, buildRepair, rentalRate, rewindRate, mobForArea, REQUIREMENTS, requirementFor, textLines };
