/* Deluxe Fleet & Operations Portal — © 2026 Deluxe Heavy Equipment Rental L.L.C & Deluxe Energy Solutions L.L.C. All rights reserved. Proprietary & confidential. */
'use strict';
// Fuel log per generator: each fill (litres, cost, meter hours when known).
const fs = require('fs');
const path = require('path');

const DIR = path.dirname(process.env.DB_PATH || path.join(__dirname, '..', 'data', 'deluxe.db'));
const FILE = path.join(DIR, 'fuel.json');
const MAX = 20000;

let rows = [];
try { if (fs.existsSync(FILE)) rows = JSON.parse(fs.readFileSync(FILE, 'utf8')) || []; } catch (_) { rows = []; }

function persist() {
  try { fs.writeFileSync(FILE, JSON.stringify(rows.slice(-MAX))); }
  catch (e) { console.warn('[fuel] could not save log:', e && e.message); }
}

const num = (v) => (v === '' || v == null ? null : Number(v));

function add(rec, who) {
  const dg = String((rec && rec.dg) || '').trim().toUpperCase().slice(0, 20);
  if (!dg) throw new Error('Generator (DG) number is required');
  const litres = num(rec.litres);
  if (litres == null || !isFinite(litres) || litres <= 0) throw new Error('Litres must be more than zero');
  const cost = num(rec.cost);
  if (cost != null && (!isFinite(cost) || cost < 0)) throw new Error('Cost must be zero or more');
  const hours = num(rec.hours);
  if (hours != null && (!isFinite(hours) || hours < 0)) throw new Error('Meter hours must be zero or more');
  const date = /^\d{4}-\d\d-\d\d$/.test(String(rec.date || '')) ? String(rec.date).slice(0, 10) : new Date().toISOString().slice(0, 10);
  const entry = {
    id: Date.now().toString(36) + Math.random().toString(36).slice(2, 7),
    at: new Date().toISOString(),
    dg, date,
    litres: Math.round(litres * 100) / 100,
    cost: cost == null ? null : Math.round(cost * 100) / 100,
    hours,
    note: String((rec && rec.note) || '').slice(0, 120),
    by: String(who || '').slice(0, 40),
  };
  rows.push(entry);
  persist();
  return entry;
}

function remove(id) {
  const before = rows.length;
  rows = rows.filter((r) => r.id !== String(id || ''));
  if (rows.length !== before) persist();
  return rows.length !== before;
}

function recent(limit) {
  return rows.slice(-(limit > 0 ? limit : 200)).reverse();
}

// Per generator: total litres and cost, and litres per meter hour where the
// meter readings allow it (litres of fills after the first reading, divided by
// the hours run between the first and last reading).
function summary() {
  const by = {};
  rows.forEach((r) => {
    const s = by[r.dg] || (by[r.dg] = { dg: r.dg, litres: 0, cost: 0, fills: 0 });
    s.litres += r.litres;
    if (r.cost != null) s.cost += r.cost;
    s.fills += 1;
  });
  return Object.keys(by).map((k) => {
    const s = by[k];
    const withHours = rows.filter((r) => r.dg === k && r.hours != null).sort((a, b) => (a.date + a.at).localeCompare(b.date + b.at));
    let lph = null;
    if (withHours.length >= 2) {
      const run = withHours[withHours.length - 1].hours - withHours[0].hours;
      const used = withHours.slice(1).reduce((t, r) => t + r.litres, 0);
      if (run > 0) lph = Math.round((used / run) * 100) / 100;
    }
    return {
      dg: k,
      litres: Math.round(s.litres * 100) / 100,
      cost: Math.round(s.cost * 100) / 100,
      fills: s.fills,
      lastHours: withHours.length ? withHours[withHours.length - 1].hours : null,
      litresPerHour: lph,
    };
  }).sort((a, b) => b.litres - a.litres);
}

module.exports = { add, remove, recent, summary };
