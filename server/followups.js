/* Deluxe Fleet & Operations Portal — © 2026 Deluxe Heavy Equipment Rental L.L.C & Deluxe Energy Solutions L.L.C. All rights reserved. Proprietary & confidential. */
'use strict';
/*
 * Company email follow-ups.
 *
 * One list for everyone we need to chase: enquiries, customers and vendors. Each follow-up
 * has a recipient email, a due date, and a history. Staff send an email from the company
 * address (over SMTP, see email.js) with one click. Every send and note is logged, and the
 * next follow-up date moves forward automatically.
 *
 * Safety:
 *   - Nothing is sent automatically. A person presses Send, for one recipient at a time.
 *   - Recipient addresses are checked before sending.
 *   - A failed send is logged as failed and does not move the due date.
 *
 * Environment: the company SMTP settings (SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS and
 * ALERT_EMAIL_FROM), as used for the portal's alert emails. Without them, the page says so.
 */
const fs = require('fs');
const path = require('path');

const DIR = path.dirname(process.env.DB_PATH || path.join(__dirname, '..', 'data', 'deluxe.db'));
const FILE = path.join(DIR, 'followups.json');
const KINDS = ['enquiry', 'customer', 'vendor', 'other'];
const MAX_ITEMS = 2000;
const MAX_HISTORY = 200;
const DEFAULT_INTERVAL = 7;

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
    console.error('[followups] could not save: ' + (e && e.message));
  }
}

const cap = (v, n) => String(v == null ? '' : v).trim().slice(0, n || 200);
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const isDay = (v) => /^\d{4}-\d{2}-\d{2}$/.test(String(v || ''));

function today(now) {
  const d = now || new Date();
  // Dubai calendar day, so "due today" matches the office clock.
  const f = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dubai', year: 'numeric', month: '2-digit', day: '2-digit' });
  return f.format(d);
}
function addDays(iso, n) {
  const t = Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10)));
  return new Date(t + n * 86400000).toISOString().slice(0, 10);
}

function newId() {
  return 'FU' + Date.now().toString(36) + Math.floor(Math.random() * 1000);
}

function companyName(co) {
  return co === 'Energy' ? 'Deluxe Energy Solutions L.L.C' : 'Deluxe Heavy Equipment Rental L.L.C';
}

// Due state for display: overdue / today / upcoming / done.
function dueState(it, now) {
  if (it.status === 'done') return 'done';
  const t = today(now);
  if (!isDay(it.nextDue)) return 'upcoming';
  if (it.nextDue < t) return 'overdue';
  if (it.nextDue === t) return 'today';
  return 'upcoming';
}

function view(it, now) {
  return Object.assign({}, it, { due: dueState(it, now), history: (it.history || []).slice(0, 30) });
}

function add(rec, now) {
  const name = cap(rec && rec.name, 120);
  if (!name) throw new Error('Name is required');
  const email = cap(rec && rec.email, 160).toLowerCase();
  if (email && !EMAIL.test(email)) throw new Error('That email address does not look right');
  const kind = KINDS.indexOf(rec && rec.kind) >= 0 ? rec.kind : 'other';
  const interval = Math.max(1, Math.min(90, Number(rec && rec.intervalDays) || DEFAULT_INTERVAL));
  const nextDue = isDay(rec && rec.nextDue) ? rec.nextDue : today(now);
  const it = {
    id: newId(),
    kind,
    name,
    email,
    phone: cap(rec && rec.phone, 40),
    company: rec && rec.company === 'Energy' ? 'Energy' : 'Heavy',
    subject: cap(rec && rec.subject, 200),
    topic: cap(rec && rec.topic, 300),
    intervalDays: interval,
    nextDue,
    status: 'open',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    lastSentAt: '',
    history: [],
  };
  items.unshift(it);
  if (items.length > MAX_ITEMS) items = items.slice(0, MAX_ITEMS);
  persist();
  return it;
}

function find(id) { return items.find((x) => x.id === String(id || '')) || null; }

function list(opts, now) {
  const o = opts || {};
  let out = items.slice();
  if (o.kind && KINDS.indexOf(o.kind) >= 0) out = out.filter((x) => x.kind === o.kind);
  if (o.status === 'done') out = out.filter((x) => x.status === 'done');
  else if (o.status !== 'all') out = out.filter((x) => x.status !== 'done');
  if (o.due === 'due') out = out.filter((x) => ['overdue', 'today'].indexOf(dueState(x, now)) >= 0);
  out.sort((a, b) => String(a.nextDue).localeCompare(String(b.nextDue)));
  return out.map((x) => view(x, now));
}

function pushHistory(it, entry) {
  it.history = [Object.assign({ id: 'H' + Date.now().toString(36) + Math.floor(Math.random() * 1000), at: new Date().toISOString() }, entry)]
    .concat(it.history || []).slice(0, MAX_HISTORY);
  it.updatedAt = new Date().toISOString();
}

// Send one email to one recipient, log it, and move the next due date on when it succeeds.
// sendFn(opts) -> { ok, configured?, message?, id? }.
async function send(id, rec, sendFn, now) {
  const it = find(id);
  if (!it) throw new Error('Follow-up not found');
  if (it.status === 'done') throw new Error('This follow-up is marked done. Reopen it to send.');
  if (!it.email) throw new Error('Add the recipient email first');
  const subject = cap(rec && rec.subject, 200);
  const body = String((rec && rec.body) || '').trim().slice(0, 8000);
  if (!subject) throw new Error('Write a subject');
  if (!body) throw new Error('Write the message');
  let r;
  try {
    r = await sendFn({ to: it.email, subject, text: body });
  } catch (e) {
    r = { ok: false, message: (e && e.message) || 'Send failed' };
  }
  if (r && r.ok) {
    it.lastSentAt = new Date().toISOString();
    it.nextDue = addDays(today(now), it.intervalDays);
    pushHistory(it, { type: 'email', to: it.email, subject, body, ok: true, by: cap(rec && rec.by, 80) || 'staff' });
  } else {
    pushHistory(it, { type: 'email', to: it.email, subject, body, ok: false, message: (r && r.message) || 'Not sent', by: cap(rec && rec.by, 80) || 'staff' });
  }
  persist();
  return { ok: !!(r && r.ok), configured: !(r && r.configured === false), message: (r && r.message) || '', follow: view(it, now) };
}

function note(id, rec, now) {
  const it = find(id);
  if (!it) throw new Error('Follow-up not found');
  const text = cap(rec && rec.text, 1000);
  if (!text) throw new Error('Write what was said or done');
  pushHistory(it, { type: 'note', text, by: cap(rec && rec.by, 80) || 'staff' });
  if (isDay(rec && rec.nextDate)) it.nextDue = rec.nextDate;
  persist();
  return view(it, now);
}

function setStatus(id, status, now) {
  const it = find(id);
  if (!it) throw new Error('Follow-up not found');
  if (['open', 'done'].indexOf(status) < 0) throw new Error('Status must be open or done');
  it.status = status;
  pushHistory(it, { type: 'status', text: status === 'done' ? 'Marked done' : 'Reopened' });
  persist();
  return view(it, now);
}

function remove(id) {
  const i = items.findIndex((x) => x.id === String(id || ''));
  if (i < 0) return false;
  items.splice(i, 1);
  persist();
  return true;
}

// Ready-to-edit wording for each stage. {name} and {company} are filled in; {sender} is the staff member's name.
const TEMPLATES = {
  first: {
    label: 'First follow-up',
    subject: 'Following up: {topic}',
    body: 'Dear {name},\n\nI am following up on {topic}. Could you let us know where things stand, or whether you would like us to call?\n\nThank you,\n{sender}\n{company}',
  },
  reminder: {
    label: 'Reminder',
    subject: 'Reminder: {topic}',
    body: 'Dear {name},\n\nJust a reminder about {topic}. A short reply would help us plan.\n\nKind regards,\n{sender}\n{company}',
  },
  final: {
    label: 'Last follow-up',
    subject: 'Last follow-up: {topic}',
    body: 'Dear {name},\n\nWe have not heard back about {topic}, so we will close this for now. If you would like to pick it up later, just reply to this email.\n\nThank you,\n{sender}\n{company}',
  },
};

function renderTemplate(name, it, sender) {
  const t = TEMPLATES[name];
  if (!t) throw new Error('Unknown template');
  const topic = it.topic || it.subject || 'our earlier conversation';
  const fill = (s) => s
    .replace(/\{name\}/g, it.name || 'there')
    .replace(/\{topic\}/g, topic)
    .replace(/\{sender\}/g, sender || '[Your name]')
    .replace(/\{company\}/g, companyName(it.company));
  return { label: t.label, subject: fill(t.subject), body: fill(t.body) };
}

// Staff routes. deps: { fleetProtect, sendEmail }
function register(app, deps) {
  const { fleetProtect } = deps;
  const sendFn = (opts) => (deps.sendEmail ? deps.sendEmail(opts) : require('./email').sendEmail(opts));

  app.get('/api/followups', fleetProtect, (req, res) => {
    res.set('Cache-Control', 'no-store');
    res.json({ today: today(), items: list({ kind: req.query.kind, due: req.query.due, status: req.query.status }) });
  });

  app.get('/api/followups/:id/template', fleetProtect, (req, res) => {
    const it = find(req.params.id);
    if (!it) return res.status(404).json({ error: 'Follow-up not found' });
    try {
      res.json(renderTemplate(String(req.query.name || 'first'), it, cap(req.query.sender, 80)));
    } catch (e) {
      res.status(400).json({ error: e.message });
    }
  });

  app.post('/api/followups/add', fleetProtect, (req, res) => {
    try { res.json({ ok: true, item: view(add(req.body || {})) }); }
    catch (e) { res.status(400).json({ error: e.message }); }
  });

  app.post('/api/followups/:id/send', fleetProtect, async (req, res) => {
    try {
      const r = await send(req.params.id, req.body || {}, sendFn);
      if (!r.ok && !r.configured) return res.status(503).json({ error: 'Email is not set up on the server yet (SMTP settings are missing).', item: r.follow });
      if (!r.ok) return res.status(502).json({ error: 'Not sent: ' + (r.message || 'mail server error'), item: r.follow });
      return res.json({ ok: true, item: r.follow });
    } catch (e) {
      return res.status(400).json({ error: e.message });
    }
  });

  app.post('/api/followups/:id/note', fleetProtect, (req, res) => {
    try { res.json({ ok: true, item: note(req.params.id, req.body || {}) }); }
    catch (e) { res.status(400).json({ error: e.message }); }
  });

  app.post('/api/followups/:id/status', fleetProtect, (req, res) => {
    try { res.json({ ok: true, item: setStatus(req.params.id, String((req.body || {}).status || '')) }); }
    catch (e) { res.status(400).json({ error: e.message }); }
  });

  app.post('/api/followups/:id/remove', fleetProtect, (req, res) => {
    if (!remove(req.params.id)) return res.status(404).json({ error: 'Follow-up not found' });
    res.json({ ok: true });
  });
}

module.exports = { add, list, send, note, setStatus, remove, renderTemplate, dueState, today, addDays, register, TEMPLATES, _state: () => items };
