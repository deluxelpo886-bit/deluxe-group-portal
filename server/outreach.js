/* Deluxe Fleet & Operations Portal — © 2026 Deluxe Heavy Equipment Rental L.L.C & Deluxe Energy Solutions L.L.C. All rights reserved. Proprietary & confidential. */
'use strict';
// Log of customer WhatsApp messages the office opened (one row per tap).
// The log records that a message was opened to send, not that it was delivered.
const fs = require('fs');
const path = require('path');

const DIR = path.dirname(process.env.DB_PATH || path.join(__dirname, '..', 'data', 'deluxe.db'));
const FILE = path.join(DIR, 'outreach.json');
const KINDS = ['general', 'rain', 'service', 'contract'];
const MAX = 2000;

let log = [];
try { if (fs.existsSync(FILE)) log = JSON.parse(fs.readFileSync(FILE, 'utf8')) || []; } catch (_) { log = []; }

function persist() {
  try { fs.writeFileSync(FILE, JSON.stringify(log.slice(-MAX))); }
  catch (e) { console.warn('[outreach] could not save log:', e && e.message); }
}

function add(rec, who) {
  const kind = KINDS.includes(rec.kind) ? rec.kind : null;
  if (!kind) throw new Error('Unknown message type');
  const entry = {
    at: new Date().toISOString(),
    kind,
    dg: String(rec.dg || '').trim().toUpperCase().slice(0, 20),
    customer: String(rec.customer || '').slice(0, 80),
    phone: String(rec.phone || '').replace(/[^\d+]/g, '').slice(0, 20),
    by: String(who || '').slice(0, 40),
  };
  log.push(entry);
  persist();
  return entry;
}

function recent(limit) {
  return log.slice(-(limit > 0 ? limit : 30)).reverse();
}

module.exports = { add, recent, KINDS };
