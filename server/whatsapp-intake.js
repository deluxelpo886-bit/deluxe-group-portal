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
 * Voice notes and fault reports also get an analysis (whatsapp-ai.js):
 *   1. a voice note is downloaded from Twilio and transcribed,
 *   2. Claude reads the report with the unit's details and past breakdowns and
 *      returns likely causes, checks, a safety flag and a reply for the
 *      technician in the language they used,
 *   3. a repair-video search link is added (real videos when YOUTUBE_API_KEY is set).
 * Staff see all of it on the inbox page. A reply goes to the technician only when
 * staff press Send, and they can edit it first.
 *
 * Environment variables:
 *   WHATSAPP_WEBHOOK_TOKEN     shared secret, sent as the x-webhook-token header
 *                              or as ?token= in the webhook URL. Unset = disabled.
 *   WHATSAPP_ALLOWED_NUMBERS   technicians allowed to report, as digits with
 *                              a name: "971551234567:Ramesh,971541234567:Sonu".
 *                              Unset = every message is refused.
 *   TWILIO_ACCOUNT_SID / TWILIO_AUTH_TOKEN / TWILIO_WHATSAPP_FROM
 *                              needed to download voice notes and to send replies.
 *   OPENAI_API_KEY             voice transcription. ANTHROPIC_API_KEY: analysis.
 *   YOUTUBE_API_KEY            optional, for real video results.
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
let ai = require('./whatsapp-ai');
const { sendWhatsApp } = require('./whatsapp');

const DIR = path.dirname(process.env.DB_PATH || path.join(__dirname, '..', 'data', 'deluxe.db'));
const FILE = path.join(DIR, 'whatsapp-inbox.json');
const MAX_ITEMS = 500;

// Words that mean a text message describes a fault, so it gets an analysis too.
const FAULT_WORDS = /\b(not starting|won'?t start|alarm|fault|shut ?down|trip(?:ped)?|low oil|high temp\w*|overheat\w*|leak\w*|smoke|noise|vibrat\w*|dead|no power|stopp?ed|breakdown|problem|issue)\b/i;
const STOP_LINE = 'STOP: do not run or touch the generator. Call your supervisor now.';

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

// Unit details for the analysis (no customer name is sent to the AI).
function unitFor(dg, deps) {
  if (!dg || !deps || !deps.directory) return null;
  const u = deps.directory.getMap()[dg];
  if (!u) return null;
  return { dg, brand: u.brand || '', kva: u.kva || null, serial: u.serial || '', location: u.location || '' };
}

// Past breakdowns on this unit, most recent first. A resolved record's cause is the one confirmed on site.
function historyFor(dg, deps) {
  if (!dg || !deps || !deps.breakdowns) return [];
  return deps.breakdowns.getAll()
    .filter((x) => x.dg === dg)
    .sort((a, b) => String(b.reportedAt).localeCompare(String(a.reportedAt)))
    .slice(0, 6)
    .map((x) => ({
      reportedAt: String(x.reportedAt || '').slice(0, 10),
      status: x.status || '',
      symptom: String(x.symptom || '').slice(0, 200),
      category: x.category || '',
      notes: String(x.notes || '').slice(0, 200),
      cause: String(x.cause || '').slice(0, 200),
    }));
}

// Voice transcription and AI analysis for one message. Safe to re-run.
// Never throws: a failure is stored on the item so staff can see it and retry.
async function runPipeline(id, deps) {
  const it = find(id);
  if (!it) return;
  try {
    let text = it.text || '';
    if (it.voice) {
      update(id, { processing: 'transcribing', processError: null });
      const media = await ai.downloadMedia(it.voice.url);
      const tr = await ai.transcribe(media.buffer, it.voice.type || media.type);
      if (!tr.ok) throw new Error(tr.message);
      text = tr.text;
      if (!text) throw new Error('No speech could be heard in the voice note');
      update(id, { text, processing: 'analysing' });
    } else {
      update(id, { processing: 'analysing', processError: null });
    }

    const parsedFirst = parse(text);
    let dg = parsedFirst.dg || '';
    let res = await ai.analyse({ text, dg, unit: unitFor(dg, deps), history: historyFor(dg, deps) });
    if (!res.ok) throw new Error(res.message);
    if (!dg && res.result.dg) {
      // The generator number was spoken, not typed. Re-run once with the unit's history.
      dg = res.result.dg;
      const again = await ai.analyse({ text, dg, unit: unitFor(dg, deps), history: historyFor(dg, deps) });
      if (again.ok) res = again;
    }
    const a = res.result;
    if (!dg) dg = a.dg || '';

    const scan = ai.safetyScan(text);
    const stop = a.stop_work || scan.length > 0;
    const unit = unitFor(dg, deps);
    const query = a.search_query || ['generator', a.category, a.fault_summary].filter(Boolean).join(' ');
    const v = await ai.findVideos(query);

    const parsedNow = parse(text);
    const newParsed = Object.assign({}, parsedNow, { dg: dg || parsedNow.dg });
    if (parsedNow.type === 'note' && (a.is_fault || stop)) newParsed.type = 'breakdown';

    const analysis = {
      generatedAt: new Date().toISOString(),
      language: a.language,
      english_report: a.english_report,
      is_fault: a.is_fault,
      category: a.category,
      urgency: stop ? 'Critical' : a.urgency,
      stop: { active: stop, reasons: scan, note: a.safety_note },
      fault_summary: a.fault_summary,
      likely_causes: a.likely_causes,
      first_steps: a.first_steps,
      tools_or_parts: a.tools_or_parts,
      clarifying_question: a.clarifying_question,
      reply_message: stop ? (STOP_LINE + (a.reply_message ? '\n\n' + a.reply_message : '')) : a.reply_message,
      search_query: query,
      videos: v.videos,
      searchUrl: v.searchUrl,
      videoNote: v.message || '',
      unit: unit ? { brand: unit.brand, kva: unit.kva } : null,
    };
    update(id, { processing: 'done', processError: null, parsed: newParsed, analysis });
  } catch (e) {
    update(id, { processing: 'failed', processError: (e && e.message) || 'Analysis failed' });
  }
}

// Register routes. fleetProtect guards the staff-only endpoints.
function register(app, deps) {
  const { fleetProtect, serviceLog, breakdowns } = deps;

  // Provider webhook. Accepts {from, text, name, messageId} or Twilio-style
  // {From: "whatsapp:+971...", Body, MessageSid, NumMedia, MediaUrl0, MediaContentType0}.
  // Twilio posts form data and cannot send custom headers, so the token may be
  // sent as a header or as ?token= in the webhook URL.
  app.post('/api/whatsapp/inbound', express.urlencoded({ extended: false }), (req, res) => {
    const expected = process.env.WHATSAPP_WEBHOOK_TOKEN || '';
    if (!expected) return res.status(503).json({ error: 'WhatsApp intake is not configured' });
    const given = req.get('x-webhook-token') || String(req.query.token || '');
    if (given !== expected) return res.status(401).json({ error: 'Unauthorised' });
    const b = req.body || {};
    const from = String(b.from || b.From || '').replace(/^whatsapp:/i, '');
    const messageId = String(b.messageId || b.MessageSid || '');
    const numMedia = Number(b.NumMedia || 0) || 0;
    const mediaUrl = String(b.MediaUrl0 || '');
    const mediaType = String(b.MediaContentType0 || '');
    const isVoice = numMedia > 0 && /^audio\//i.test(mediaType) && !!mediaUrl;
    let text = String(b.text || b.Body || '');
    if (!text && numMedia > 0 && !isVoice) text = '[photo or file sent]';
    const name = allowedName(from);
    if (!name) return res.status(403).json({ error: 'Number is not an allowed technician' });
    if (messageId && items.some((x) => x.messageId === messageId)) return res.json({ ok: true, duplicate: true });
    const parsed = parse(text);
    const needsAnalysis = isVoice || parsed.type === 'breakdown' || FAULT_WORDS.test(text);
    const entry = addItem({
      id: 'WA' + Date.now().toString(36) + Math.floor(Math.random() * 1000),
      messageId,
      from: from.replace(/\D/g, ''),
      name,
      text,
      receivedAt: new Date().toISOString(),
      parsed,
      status: 'pending',
      voice: isVoice ? { url: mediaUrl, type: mediaType } : null,
      processing: needsAnalysis ? 'queued' : null,
      processError: null,
      analysis: null,
    });
    res.json({ ok: true, id: entry.id });
    if (needsAnalysis) runPipeline(entry.id, deps).catch(() => {});
  });

  app.get('/api/whatsapp/inbox', fleetProtect, (req, res) => {
    res.set('Cache-Control', 'no-store');
    res.json({ items: list(200) });
  });

  // Run the transcription and analysis again (for example after a failed attempt).
  app.post('/api/whatsapp/inbox/:id/reanalyse', fleetProtect, (req, res) => {
    const it = find(req.params.id);
    if (!it) return res.status(404).json({ error: 'Message not found' });
    update(it.id, { processing: 'queued', processError: null });
    runPipeline(it.id, deps).catch(() => {});
    return res.status(202).json({ ok: true });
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
    const an = it.analysis || null;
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
        const danger = !!(an && an.stop && an.stop.active);
        result = breakdowns.add({
          dg,
          notes: 'WhatsApp from ' + it.name + ': ' + (p.notes || it.text),
          priority: danger ? 'Critical' : 'Normal',
          symptom: an && an.fault_summary ? an.fault_summary : '',
          category: an && an.category ? an.category : '',
        });
      }
      update(it.id, { status: 'approved', approvedType: p.type || 'note', result: result ? (result.id || result.dg || 'saved') : 'note' });
      return res.json({ ok: true, type: p.type || 'note' });
    } catch (e) {
      return res.status(400).json({ error: (e && e.message) || 'Could not save' });
    }
  });

  // Send the reply to the technician on WhatsApp. Staff press this; nothing is sent automatically.
  app.post('/api/whatsapp/inbox/:id/send-reply', fleetProtect, async (req, res) => {
    const it = find(req.params.id);
    if (!it) return res.status(404).json({ error: 'Message not found' });
    if (!it.from) return res.status(400).json({ error: 'No phone number on this message' });
    if (it.replySent && it.replySent.ok) return res.status(400).json({ error: 'Reply already sent' });
    const typed = String((req.body && req.body.message) || '').trim();
    const msg = typed || String((it.analysis && it.analysis.reply_message) || '').trim();
    if (!msg) return res.status(400).json({ error: 'There is no reply to send' });
    let r;
    try { r = await sendWhatsApp({ to: it.from, body: msg.slice(0, 1500) }); }
    catch (e) { r = { ok: false, message: (e && e.message) || 'Send failed' }; }
    update(it.id, { replySent: { at: new Date().toISOString(), ok: !!r.ok, sid: r.sid || '', message: r.ok ? '' : (r.message || 'Send failed') } });
    if (!r.ok) return res.status(r.configured === false ? 503 : 502).json({ error: r.message || 'Send failed' });
    return res.json({ ok: true });
  });

  app.post('/api/whatsapp/inbox/:id/reject', fleetProtect, (req, res) => {
    const it = update(req.params.id, { status: 'rejected' });
    if (!it) return res.status(404).json({ error: 'Message not found' });
    return res.json({ ok: true });
  });
}

module.exports = {
  register, parse, allowedName, runPipeline,
  _state: () => items,
  _setAi: (x) => { ai = x; },
};
