/* Deluxe Fleet & Operations Portal — © 2026 Deluxe Heavy Equipment Rental L.L.C & Deluxe Energy Solutions L.L.C. All rights reserved. Proprietary & confidential. */
'use strict';
/*
 * Netsonic export uploader (runs on the office PC).
 *
 * Netsonic exports are saved as CSV files into one folder (by hand, or by a bot
 * that runs the Netsonic reports). This script finds new CSV files in that folder
 * and uploads each one to the portal's Netsonic import page. Each file is staged
 * for review at /netsonic-import. Nothing is applied to hires, service or invoices
 * here. A file is uploaded only once, and the uploaded list is kept in the folder.
 *
 * Requires Node.js 18 or newer.
 *
 * Usage:
 *   node netsonic-upload.js --dir "C:\Netsonic\Exports" [--url https://deluxe-group-portal.onrender.com] [--once] [--every 900]
 *
 * Login (environment variables; never put them in a file that is shared):
 *   PORTAL_EMAIL      the bot's portal login
 *   PORTAL_PASSWORD   its password
 *   PORTAL_TOKEN      (alternative) a token already issued to the bot
 *
 * Options:
 *   --dir    folder to watch (required)
 *   --url    portal address (default https://deluxe-group-portal.onrender.com)
 *   --once   upload what is there and exit (for Windows Task Scheduler)
 *   --every  seconds between checks when not --once (default 900)
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

function arg(name, fallback) {
  const i = process.argv.indexOf('--' + name);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}
const DIR = arg('dir', '');
const BASE = String(arg('url', 'https://deluxe-group-portal.onrender.com')).replace(/\/+$/, '');
const ONCE = process.argv.includes('--once');
const EVERY = Math.max(60, Number(arg('every', 900)) || 900) * 1000;
const STATE = () => path.join(DIR, 'uploaded.json');

function log(msg) { console.log(new Date().toISOString() + '  ' + msg); }

function loadState() {
  try { return JSON.parse(fs.readFileSync(STATE(), 'utf8')) || {}; } catch (_) { return {}; }
}
function saveState(s) { fs.writeFileSync(STATE(), JSON.stringify(s, null, 2)); }

async function login() {
  if (process.env.PORTAL_TOKEN) return process.env.PORTAL_TOKEN;
  const email = process.env.PORTAL_EMAIL;
  const password = process.env.PORTAL_PASSWORD;
  if (!email || !password) throw new Error('Set PORTAL_EMAIL and PORTAL_PASSWORD (or PORTAL_TOKEN) first.');
  const r = await fetch(BASE + '/api/fleet/login', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.token) throw new Error('Portal sign-in failed: ' + (j.error || r.status));
  if (j.otpRequired) throw new Error('This login needs an email code, so the bot cannot sign in. Ask for a bot login without email codes.');
  return j.token;
}

async function uploadFile(token, file, text) {
  const r = await fetch(BASE + '/api/netsonic-import/upload', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
    body: JSON.stringify({ filename: path.basename(file), text }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || ('upload failed (' + r.status + ')'));
  return j;
}

async function runOnce(token) {
  const state = loadState();
  const files = fs.readdirSync(DIR).filter((f) => /\.csv$/i.test(f)).sort();
  let sent = 0;
  for (const f of files) {
    const full = path.join(DIR, f);
    const text = fs.readFileSync(full, 'utf8');
    const hash = crypto.createHash('sha256').update(text).digest('hex');
    if (state[f] && state[f].sha256 === hash) continue; // already uploaded, unchanged
    try {
      const j = await uploadFile(token, full, text);
      state[f] = { sha256: hash, uploadedAt: new Date().toISOString(), importId: j.import && j.import.id, rows: j.import && j.import.rowCount };
      saveState(state);
      sent++;
      log('uploaded ' + f + ' (' + ((j.import && j.import.rowCount) || 0) + ' rows)');
    } catch (e) {
      log('FAILED ' + f + ': ' + e.message);
    }
  }
  log(sent ? (sent + ' file(s) uploaded.') : 'No new Netsonic exports.');
}

async function main() {
  if (!DIR || !fs.existsSync(DIR)) {
    console.error('Give an existing folder with --dir, e.g. --dir "C:\\Netsonic\\Exports"');
    process.exit(2);
  }
  const token = await login();
  await runOnce(token);
  if (ONCE) return;
  setInterval(() => {
    runOnce(token).catch((e) => log('error: ' + e.message));
  }, EVERY);
  log('Watching ' + DIR + ' every ' + (EVERY / 1000) + ' seconds. Press Ctrl+C to stop.');
}

main().catch((e) => { console.error(e.message); process.exit(1); });
