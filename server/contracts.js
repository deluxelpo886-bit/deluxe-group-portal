/* Deluxe Fleet & Operations Portal — © 2026 Deluxe Heavy Equipment Rental L.L.C & Deluxe Energy Solutions L.L.C. All rights reserved. Proprietary & confidential. */
'use strict';
// Contract end dates and idle units, from the fleet map data.
//   - ending(days): units on hire whose hire end date is within `days` (overdue included).
//   - idleUnits():  units marked Available, with the day their status last changed.
const directory = require('./directory');

const TZ = process.env.ALERT_TIMEZONE || 'Asia/Dubai';
const DATE = /^\d{4}-\d\d-\d\d$/;

function todayStr() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}
// Whole days from one YYYY-MM-DD to another (to minus from).
function daysBetween(fromStr, toStr) {
  return Math.round((new Date(toStr + 'T00:00:00Z') - new Date(fromStr + 'T00:00:00Z')) / 86400000);
}

function ending(days) {
  const limit = days > 0 ? days : 14;
  const today = todayStr();
  const map = directory.getMap();
  const out = [];
  Object.keys(map).forEach((dg) => {
    const u = map[dg];
    if (!u || u.status !== 'On Hire' || !DATE.test(String(u.hireEnd || ''))) return;
    const left = daysBetween(today, u.hireEnd);
    if (left > limit) return;
    out.push({ dg, customer: u.customer || '', contact: u.contact || '', hireEnd: u.hireEnd, daysLeft: left });
  });
  return out.sort((a, b) => a.daysLeft - b.daysLeft);
}

function idleUnits() {
  const today = todayStr();
  const map = directory.getMap();
  const out = [];
  Object.keys(map).forEach((dg) => {
    const u = map[dg];
    if (!u || u.status !== 'Available') return;
    const since = DATE.test(String(u.statusAt || '')) ? u.statusAt : '';
    out.push({
      dg, kva: u.kva || null, brand: u.brand || '', company: u.company || '', location: u.location || '',
      statusAt: since, daysIdle: since ? daysBetween(since, today) : null,
    });
  });
  // Longest idle first; units with no recorded date go last.
  return out.sort((a, b) => (b.daysIdle == null ? -1 : b.daysIdle) - (a.daysIdle == null ? -1 : a.daysIdle));
}

module.exports = { ending, idleUnits, todayStr, daysBetween };
