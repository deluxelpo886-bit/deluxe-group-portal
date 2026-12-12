/* Deluxe Fleet & Operations Portal — © 2026 Deluxe Heavy Equipment Rental L.L.C & Deluxe Energy Solutions L.L.C. All rights reserved. Proprietary & confidential. */
'use strict';
/*
 * Executive finance engine.
 *
 * One place that turns the raw books (costs, rentals, petty cash, loans, and
 * Netsonic income when live) into the numbers a boss reads in one glance:
 * revenue, cost, profit, margin — per fleet, per company and per generator —
 * plus a reconciliation that proves every dirham is accounted for.
 *
 * Currency: AED (United Arab Emirates dirham). Everything is AED.
 *
 * ---- The costing formulas (kept deliberately simple & explainable) ----
 *   Revenue (monthly run-rate)  = Σ monthly rental rate of every ON-HIRE unit
 *   Cost to date (per unit)     = Σ every bill tagged to that unit
 *                                 (service + breakdown + parts + fuel + rent
 *                                  + salary + transport + other)
 *   Cost this month             = Σ those bills dated in the current month
 *   Monthly profit (per unit)   = monthly rate − cost this month
 *   Margin %                    = profit ÷ revenue × 100
 *   Cost / running hour         = cost to date ÷ running hours
 *   Fleet profit (month)        = Σ revenue − Σ cost this month
 * Reconciliation proves:  Σ by-category = Σ by-unit (+general) = grand total,
 * and reports the petty-cash balance and the net loan position alongside.
 */

const costs = require('./costs');
const rentals = require('./rentals');
const cashbook = require('./cashbook');
let hire = null; try { hire = require('./hire'); } catch (_) { hire = null; }
let netsonic = null; try { netsonic = require('./netsonic'); } catch (_) { netsonic = null; }

const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const curMonth = () => new Date().toISOString().slice(0, 10).slice(0, 7);

function hireMap() {
  try { if (hire && hire.getMap) return hire.getMap(); } catch (_) { /* ignore */ }
  return {};
}

// Single pass over every cost entry -> totals by category, by unit, by unit+month.
function scanCosts() {
  let all = [];
  try { all = costs.getAll() || []; } catch (_) { all = []; }
  const ym = curMonth();
  const byType = {}; const byDg = {}; const byDgMonth = {};
  const byCompany = { Heavy: 0, Energy: 0, Unassigned: 0 };
  let total = 0; let totalMonth = 0; let unassigned = 0;
  let fuelLitres = 0; let fuelCost = 0;
  const fuelByKind = { diesel: { litres: 0, cost: 0 }, petrol: { litres: 0, cost: 0 } };
  all.forEach((e) => {
    const a = Number(e.amount) || 0;
    total += a;
    byType[e.type || 'other'] = r2((byType[e.type || 'other'] || 0) + a);
    const dg = (e.dg && String(e.dg).toUpperCase()) || '';
    if (dg) byDg[dg] = r2((byDg[dg] || 0) + a); else unassigned = r2(unassigned + a);
    const m = String(e.date || '').slice(0, 7);
    if (m === ym) {
      totalMonth += a;
      if (dg) { byDgMonth[dg] = r2((byDgMonth[dg] || 0) + a); }
    }
    const co = (e.company === 'Energy' || e.company === 'Heavy') ? e.company : (dg ? 'Heavy' : 'Unassigned');
    byCompany[co] = r2((byCompany[co] || 0) + a);
    if ((e.type || '') === 'fuel') {
      fuelCost += a; fuelLitres += Number(e.litres) || 0;
      const fk = e.fuelType === 'petrol' ? 'petrol' : 'diesel';
      fuelByKind[fk].cost = r2(fuelByKind[fk].cost + a);
      fuelByKind[fk].litres = r2(fuelByKind[fk].litres + (Number(e.litres) || 0));
    }
  });
  return {
    count: all.length,
    total: r2(total), totalMonth: r2(totalMonth), unassigned: r2(unassigned),
    byType, byDg, byDgMonth, byCompany,
    fuel: { litres: r2(fuelLitres), cost: r2(fuelCost), byKind: fuelByKind },
  };
}

// The executive object the dashboard renders.
function exec(runHoursMap) {
  runHoursMap = runHoursMap || {};
  const hm = hireMap();
  const c = scanCosts();
  let rent = { totalMonthly: 0, earningCount: 0, idleCount: 0, idlePotential: 0, rentalCount: 0, byCustomer: [] };
  try { rent = rentals.stats(hm) || rent; } catch (_) { /* ignore */ }
  const petty = cashbook.pettyBalance();
  const loans = cashbook.loansSummary();
  let ns = null; try { ns = netsonic && netsonic.getStatus ? netsonic.getStatus() : null; } catch (_) { ns = null; }

  const revenueMonthly = r2(rent.totalMonthly);
  const costThisMonth = c.totalMonth;
  const profitMonthly = r2(revenueMonthly - costThisMonth);
  const marginMonthly = revenueMonthly > 0 ? r2(profitMonthly / revenueMonthly * 100) : null;

  // Per-generator P&L line.
  const rmap = {};
  try { (rentals.getAll() || []).forEach((r) => { rmap[String(r.dg).toUpperCase()] = r; }); } catch (_) { /* ignore */ }
  const dgs = new Set();
  Object.keys(c.byDg).forEach((d) => dgs.add(d));
  Object.keys(rmap).forEach((d) => dgs.add(d));
  const gensets = Array.from(dgs).filter(Boolean).map((dg) => {
    const costToDate = r2(c.byDg[dg] || 0);
    const costMonth = r2(c.byDgMonth[dg] || 0);
    const r = rmap[dg] || {};
    const rateMonthly = r2(r.rate || 0);
    const offHire = !!(hm[dg] && hm[dg].offHire);
    const hours = Number(runHoursMap[dg]) || 0;
    const profitMonth = rateMonthly > 0 ? r2(rateMonthly - costMonth) : null;
    const margin = rateMonthly > 0 ? r2((rateMonthly - costMonth) / rateMonthly * 100) : null;
    return {
      dg, customer: r.customer || '', offHire,
      rateMonthly, costToDate, costMonth,
      profitMonth, margin,
      costPerHour: hours > 0 ? r2(costToDate / hours) : null,
      hours: hours || null,
    };
  }).sort((a, b) => b.costToDate - a.costToDate);

  // Company roll-up: Heavy = rental (income from rentals) + fleet cost; Energy =
  // repair/rewind income (Netsonic) + any Energy-tagged cost.
  const nsBc = (ns && ns.byCompany) || {};
  const company = {
    Heavy: {
      revenueMonthly, revenueNetsonic: r2((nsBc.heavy || {}).income || 0),
      cost: r2(c.byCompany.Heavy || 0),
    },
    Energy: {
      revenueNetsonic: r2((nsBc.energy || {}).income || 0),
      cost: r2(c.byCompany.Energy || 0),
    },
  };

  // Reconciliation — prove every dirham ties out.
  const sumByType = r2(Object.values(c.byType).reduce((s, v) => s + v, 0));
  const sumByDg = r2(Object.values(c.byDg).reduce((s, v) => s + v, 0) + c.unassigned);
  const recon = {
    grandTotal: c.total,
    sumByType, typesTie: Math.abs(sumByType - c.total) < 0.01,
    sumByUnit: sumByDg, unitsTie: Math.abs(sumByDg - c.total) < 0.01,
    assigned: r2(c.total - c.unassigned), unassigned: c.unassigned,
    assignedPct: c.total > 0 ? r2((c.total - c.unassigned) / c.total * 100) : 100,
    petty, loans: { weOwe: loans.weOwe, owedToUs: loans.owedToUs, net: r2(loans.owedToUs - loans.weOwe), parties: loans.parties },
  };

  return {
    currency: 'AED', asOf: new Date().toISOString(), month: curMonth(),
    headline: {
      revenueMonthly, costThisMonth, profitMonthly, marginMonthly,
      costToDate: c.total, costToDateCount: c.count,
      onHireEarning: rent.earningCount, idle: rent.idleCount, idlePotential: r2(rent.idlePotential),
      pettyBalance: petty.balance, loansNet: r2(loans.owedToUs - loans.weOwe),
    },
    costByType: c.byType, costByMonth: null, fuel: c.fuel,
    company, gensets, byCustomer: rent.byCustomer || [],
    recon,
    netsonic: ns ? { configured: !!ns.configured, apply: !!ns.apply, updatedAt: ns.updatedAt || null } : { configured: false },
  };
}

module.exports = { exec, scanCosts };
