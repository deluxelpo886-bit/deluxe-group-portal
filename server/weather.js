/* Deluxe Fleet & Operations Portal — © 2026 Deluxe Heavy Equipment Rental L.L.C & Deluxe Energy Solutions L.L.C. All rights reserved. Proprietary & confidential. */
'use strict';
/*
 * UAE weather for the home page.
 *
 * Fetches the forecast for our three working areas (Abu Dhabi, Dubai, Al Ain)
 * from Open-Meteo (free, no key), summarises the next 24 hours and flags rain,
 * so the office can warn customers to keep generator doors closed.
 * Results are cached for 20 minutes. If the service cannot be reached, the
 * route says so and the home page shows "weather unavailable" instead of
 * guessing.
 */

const BASE = (process.env.WEATHER_BASE || 'https://api.open-meteo.com').replace(/\/+$/, '');
const AREAS = [
  { name: 'Abu Dhabi', lat: 24.45, lon: 54.38 },
  { name: 'Dubai', lat: 25.2, lon: 55.27 },
  { name: 'Al Ain', lat: 24.21, lon: 55.74 },
];
const RAIN_PROB = 40;      // % chance in the next 24 h that counts as "rain likely"
const RAIN_MM = 0.5;       // expected rainfall (mm) over the next 24 h
const RAIN_CODES = new Set([51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82, 95, 96, 99]);
const TTL_MS = 20 * 60 * 1000;

let cache = { at: 0, data: null };

async function fetchJson(url) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 8000);
  try {
    const r = await fetch(url, { signal: ctrl.signal, headers: { Accept: 'application/json' } });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return await r.json();
  } finally { clearTimeout(timer); }
}

function summarise(area, j) {
  const times = (j.hourly && j.hourly.time) || [];
  const probs = (j.hourly && j.hourly.precipitation_probability) || [];
  const mm = (j.hourly && j.hourly.precipitation) || [];
  const codes = (j.hourly && j.hourly.weather_code) || [];
  // Dubai local time: Open-Meteo returns local hours when timezone=Asia/Dubai.
  const nowIso = (j.current && j.current.time) || '';
  let start = times.findIndex((t) => t >= nowIso);
  if (start < 0) start = 0;
  const end = Math.min(times.length, start + 24);
  let maxProb = 0, total = 0, rainCode = false;
  for (let i = start; i < end; i += 1) {
    if (Number(probs[i]) > maxProb) maxProb = Number(probs[i]) || 0;
    total += Number(mm[i]) || 0;
    if (RAIN_CODES.has(Number(codes[i]))) rainCode = true;
  }
  const rainLikely = maxProb >= RAIN_PROB || total >= RAIN_MM || rainCode;
  return {
    area: area.name,
    tempC: j.current ? Math.round(Number(j.current.temperature_2m)) : null,
    maxRainChance: Math.round(maxProb),
    rainMm24h: Math.round(total * 10) / 10,
    rainLikely,
  };
}

async function forecast() {
  if (cache.data && Date.now() - cache.at < TTL_MS) return cache.data;
  const results = await Promise.all(AREAS.map(async (a) => {
    const url = BASE + '/v1/forecast?latitude=' + a.lat + '&longitude=' + a.lon
      + '&current=temperature_2m,weather_code&hourly=precipitation_probability,precipitation,weather_code'
      + '&forecast_days=2&timezone=Asia%2FDubai';
    try { return summarise(a, await fetchJson(url)); }
    catch (e) { return { area: a.name, error: true }; }
  }));
  const ok = results.filter((r) => !r.error);
  const data = {
    ok: ok.length > 0,
    updatedAt: new Date().toISOString(),
    areas: results,
    rainLikely: ok.some((r) => r.rainLikely),
    maxRainChance: ok.reduce((m, r) => Math.max(m, r.maxRainChance), 0),
  };
  // Only cache a usable answer, so a short outage does not hide for 20 minutes.
  if (data.ok) cache = { at: Date.now(), data };
  return data;
}

module.exports = { forecast, summarise };
