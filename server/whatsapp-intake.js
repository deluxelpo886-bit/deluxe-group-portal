/* Deluxe Fleet & Operations Portal — © 2026 Deluxe Heavy Equipment Rental L.L.C & Deluxe Energy Solutions L.L.C. All rights reserved. Proprietary & confidential. */
'use strict';
/*
 * WhatsApp intake (technician messages -> portal review inbox).
 *
 * A WhatsApp Business provider (Twilio, Wati, Interakt, ...) forwards each
 * message sent to the company's business number to POST /api/whatsapp/inbound.
 * The message is parsed and stored as PENDING. Nothing reaches the service log
 * or breakdowns until office staff approve it on the WhatsApp inbox page. This
 * keeps a mistyped message from changing real records.
 *
 * Environment variables:
 *   WHATSAPP_WEBHOOK_TOKEN     shared secret, sent as the x-webhook-token header
 *                              or as ?token= in the webhook URL. Unset = disabled.
 *   WHATSAPP_ALLOWED_NUMBERS   technicians allowed to report, as digits with
 *                              a name: "971551234567:Ramesh,971541234567:Sonu".
 *                              Unset = every message is refused.
 *
 * Message format (not case sensitive, any order):
 *   DG-471 SERVICE 32826h oil filter fuel filter done
 *   DG-841 BREAKDOWN not starting, low oil alarm
 * The DG number is required. Hours are a 3 to 6 digit number. "service" or
 * "breakdown" sets the type. Anything else is kept as a note.
 */
const fs = require('fs');
const path = require('path');
const express = require('express');

const DIR = path.dirname(process.env.DB_PATH || path.join(__dirname, '..', 'data', 'deluxe.db'));
const FILE = path.join(DIR, 'whatsapp-inbox.json');
const MAX_ITEMS = 500;

let items = [];
try {
  if (fs.existsSync(FILE)) items = JSON.parse(fs.readFileSync(FILE, 'utf8')) || [];
  if (!Array.isArray(items)) items = [];
} catch (_) { items = []; }

function persist() {
  try {
    if (!fs.existsSync(DIR)) fs.mkdirSync(DIR, { recursive: true });
    fs.writeFileSync(FILE, JSON.stringify(items, null, 2));
  } catch (e) {
    console.error('[whatsapp] could not save inbox: ' + (e && e.message));
  }
}

// Parse one message. Pure function, so it can be tested without the server.
function parse(text) {
  const t = String(text || '').replace(/\s+/g, ' ').trim();
  const dgM = t.match(/\bDG[-\s]?(\d{1,4})\b/i);
  const dg = dgM ? 'DG-' + dgM[1] : '';
  const rest = dgM ? t.replace(dgM[0], ' ') : t;
  let type = 'note';
  if (/\b(breakdown|fault|not starting|down|alarm)\b|\bbd\b/i.test(t)) type = 'breakdown';
  else if (/\b(service|serviced|servicing|maintenance|oil change)\b/i.test(t)) type = 'service';
  const hM = rest.match(/\b(\d{3,6})\s*(?:h|hr|hrs|hours)?\b/i);
  const hours = hM ? Number(hM[1]) : null;
  const oilFilter = /oil\s*filter/i.test(t);
  const fuelFilter = /fuel\s*filter/i.test(t);
  const airFilter = /air\s*filter/i.test(t);
  const oil = /\boil\b(?!\s*filter)/i.test(t) || /oil change/i.test(t);
  const issues = [];
  if (!dg) issues.push('No DG number found');
  if (type === 'service' && !hours) issues.push('Service message has no hours');
  return { dg, type, hours, oil, oilFilter, fuelFilter, airFilter, notes: t, issues };
}

// Map an allowed technician number to a name, or null.
function allowedName(from) {
  const digits = String(from || '').replace(/\D/g, '');
  if (!digits) return null;
  const list = String(process.env.WHATSAPP_ALLOWED_NUMBERS || '');
  for (const pair of list.split(',')) {
    const [num, ...nameParts] = pair.split(':');
    if (num && num.replace(/\D/g, '') === digits) return nameParts.join(':').trim() || 'Technician';
  }
  return null;
}

function addItem(entry) {
  items.unshift(entry);
  if (items.length > MAX_ITEMS) items = items.slice(0, MAX_ITEMS);
  persist();
  return entry;
}

function list(limit) {
  return items.slice(0, limit || 200);
}

function find(id) {
  return items.find((x) => x.id === id) || null;
}

function update(id, patch) {
  const it = find(id);
  if (!it) return null;
  Object.assign(it, patch, { updatedAt: new Date().toISOString() });
  persist();
  return it;
}

// Register routes. fleetProtect guards the staff-only endpoints.
function register(app, deps) {
  const { fleetProtect, serviceLog, breakdowns } = deps;

  // Provider webhook. Accepts {from, text, name, messageId} or Twilio-style
  // {From: "whatsapp:+971...", Body, MessageSid}.
  // Twilio posts form data and cannot send custom headers, so the token may be
  // sent as a header or as ?token= in the webhook URL.
  app.post('/api/whatsapp/inbound', express.urlencoded({ extended: false }), (req, res) => {
    const expected = process.env.WHATSAPP_WEBHOOK_TOKEN || '';
    if (!expected) return res.status(503).json({ error: 'WhatsApp intake is not configured' });
    const given = req.get('x-webhook-token') || String(req.query.token || '');
    if (given !== expected) return res.status(401).json({ error: 'Unauthorised' });
    const b = req.body || {};
    const from = String(b.from || b.From || '').replace(/^whatsapp:/i, '');
    const text = String(b.text || b.Body || '');
    const messageId = String(b.messageId || b.MessageSid || '');
    const name = allowedName(from);
    if (!name) return res.status(403).json({ error: 'Number is not an allowed technician' });
    if (messageId && items.some((x) => x.messageId === messageId)) return res.json({ ok: true, duplicate: true });
    const entry = addItem({
      id: 'WA' + Date.now().toString(36) + Math.floor(Math.random() * 1000),
      messageId,
      from: from.replace(/\D/g, ''),
      name,
      text,
      receivedAt: new Date().toISOString(),
      parsed: parse(text),
      status: 'pending',
    });
    return res.json({ ok: true, id: entry.id });
  });

  app.get('/api/whatsapp/inbox', fleetProtect, (req, res) => {
    res.set('Cache-Control', 'no-store');
    res.json({ items: list(200) });
  });

  // Approve: writes the (optionally corrected) report into the portal.
  app.post('/api/whatsapp/inbox/:id/approve', fleetProtect, (req, res) => {
    const it = find(req.params.id);
    if (!it) return res.status(404).json({ error: 'Message not found' });
    if (it.status !== 'pending') return res.status(400).json({ error: 'Already ' + it.status });
    const c = req.body || {};
    const p = Object.assign({}, it.parsed, c);
    const dg = String(p.dg || '').trim().toUpperCase();
    if (!dg) return res.status(400).json({ error: 'DG number is required' });
    const date = String(it.receivedAt || '').slice(0, 10);
    try {
      let result = null;
      if (p.type === 'service') {
        const hours = Number(p.hours);
        if (!isFinite(hours) || hours <= 0) return res.status(400).json({ error: 'Hours are required for a service' });
        result = serviceLog.logService({
          dg, hours, date,
          oil: !!p.oil, oilFilter: !!p.oilFilter, fuelFilter: !!p.fuelFilter, airFilter: !!p.airFilter,
          technician: it.name, notes: 'WhatsApp: ' + it.text,
        });
      } else if (p.type === 'breakdown') {
        result = breakdowns.add({ dg, notes: 'WhatsApp from ' + it.name + ': ' + (p.notes || it.text), priority: 'Normal' });
      }
      update(it.id, { status: 'approved', approvedType: p.type || 'note', result: result ? (result.id || result.dg || 'saved') : 'note' });
      return res.json({ ok: true, type: p.type || 'note' });
    } catch (e) {
      return res.status(400).json({ error: (e && e.message) || 'Could not save' });
    }
  });

  app.post('/api/whatsapp/inbox/:id/reject', fleetProtect, (req, res) => {
    const it = update(req.params.id, { status: 'rejected' });
    if (!it) return res.status(404).json({ error: 'Message not found' });
    return res.json({ ok: true });
  });
}

module.exports = { register, parse, allowedName, _state: () => items };
