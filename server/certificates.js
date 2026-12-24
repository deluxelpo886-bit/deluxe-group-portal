/* Deluxe Fleet & Operations Portal — © 2026 Deluxe Heavy Equipment Rental L.L.C & Deluxe Energy Solutions L.L.C. All rights reserved. Proprietary & confidential. */
'use strict';
/*
 * Third-party test certificates per generator (DG number).
 *
 * Staff upload a PDF. It can hold one certificate or many (for example a scanned
 * bundle with one certificate per page). Each page is:
 *   1. split into its own single-page PDF,
 *   2. read by Claude for the DG (Company ID), certificate number, job number,
 *      manufacturer/model/serial, test date, due date and result,
 *   3. stored as "to confirm" until staff check the DG against the page.
 * Only confirmed certificates appear when a DG is looked up and can be sent to
 * a customer. This is the safety step: a wrong DG never reaches a customer.
 *
 * Downloads for WhatsApp use signed links that expire after 7 days, so Twilio can
 * fetch the PDF without a login. Links are checked with an HMAC over the id and expiry.
 *
 * Environment variables:
 *   ANTHROPIC_API_KEY   needed to read pages (without it, enter the DG by hand)
 *   PUBLIC_BASE_URL     public address used in WhatsApp links
 *                       (default https://deluxe-group-portal.onrender.com)
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const express = require('express');
const { PDFDocument } = require('pdf-lib');
const Anthropic = require('@anthropic-ai/sdk');

const DATA_DIR = path.dirname(process.env.DB_PATH || path.join(__dirname, '..', 'data', 'deluxe.db'));
const CERT_DIR = path.join(DATA_DIR, 'certificates');
const INDEX = path.join(DATA_DIR, 'certificates.json');
const MODEL = 'claude-sonnet-4-6';
const LINK_DAYS = 7;
const READ_CONCURRENCY = 4;

// Automatic reading of pages with Claude is OFF unless CERT_AUTO_READ=on.
// With it off, uploads are split and stored, and staff type the DG and details.
function autoRead() {
  return /^(on|true|1|yes)$/i.test(String(process.env.CERT_AUTO_READ || '').trim());
}
const MAX_PDF_BYTES = 40 * 1024 * 1024;
const DEFAULT_PUBLIC = 'https://deluxe-group-portal.onrender.com';

let items = [];
const jobs = {};

function loadIndex() {
  try {
    if (fs.existsSync(INDEX)) {
      const raw = JSON.parse(fs.readFileSync(INDEX, 'utf8'));
      if (Array.isArray(raw)) return raw;
    }
  } catch (_) { /* start empty */ }
  return [];
}
items = loadIndex();

function persist() {
  try {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(INDEX, JSON.stringify(items, null, 2));
  } catch (e) {
    console.error('[certificates] could not save index: ' + (e && e.message));
  }
}

function newId(prefix) {
  return prefix + Date.now().toString(36) + crypto.randomBytes(4).toString('hex');
}

// "DG532", "dg-532", "DG 532", "DG - 553" or "532" -> "DG-532". Anything else -> ''.
function normDg(x) {
  const s = String(x || '').trim().toUpperCase();
  const m = s.match(/^DG\s*-?\s*(\d{1,4})$/) || s.match(/^(\d{1,4})$/);
  return m ? 'DG-' + m[1] : '';
}

const ISO = /^\d{4}-\d{2}-\d{2}$/;
function cleanDate(v) {
  const s = String(v || '').trim();
  return ISO.test(s) ? s : '';
}

// 2026-01-12 -> 12-01-2026 (the day-first format used on the documents and in the UAE).
function fmtDate(iso) {
  return ISO.test(String(iso || '')) ? iso.slice(8, 10) + '-' + iso.slice(5, 7) + '-' + iso.slice(0, 4) : '';
}

// Valid / due within 30 days / expired, based on the due date (end of that day).
function statusOf(dueIso, now) {
  const t = now || new Date();
  if (!ISO.test(String(dueIso || ''))) return { key: 'unknown', label: 'Due date not known' };
  const days = Math.floor((Date.parse(dueIso + 'T23:59:59Z') - t.getTime()) / 86400000);
  if (days < 0) return { key: 'expired', label: 'Expired' };
  if (days <= 30) return { key: 'due', label: 'Due in ' + days + ' day' + (days === 1 ? '' : 's') };
  return { key: 'valid', label: 'Valid' };
}

// ---------- signed file links ----------

function sign(id, exp, secret) {
  return crypto.createHmac('sha256', secret).update(id + '|' + exp).digest('hex');
}

function signedPath(id, secret) {
  const exp = Math.floor(Date.now() / 1000) + LINK_DAYS * 86400;
  return '/api/certificates/file/' + id + '?exp=' + exp + '&sig=' + sign(id, exp, secret);
}

function verifySig(id, exp, sig, secret) {
  const e = Number(exp);
  if (!e || e * 1000 < Date.now()) return false;
  const want = sign(id, e, secret);
  const got = String(sig || '');
  return got.length === want.length && crypto.timingSafeEqual(Buffer.from(got), Buffer.from(want));
}

function publicBase() {
  return String(process.env.PUBLIC_BASE_URL || DEFAULT_PUBLIC).replace(/\/+$/, '');
}

// ---------- reading pages ----------

const READ_TOOL = {
  name: 'record_certificate',
  description: 'Record the details printed on a generator test or examination certificate page.',
  input_schema: {
    type: 'object',
    properties: {
      readable: { type: 'boolean', description: 'False if the page is too blurry or is not a certificate.' },
      dg: { type: ['string', 'null'], description: 'The generator company ID, e.g. DG-853 or DG532. Usually labelled "Company ID" or "ID No.". Null if not printed.' },
      certificate_no: { type: ['string', 'null'], description: 'Certificate No., exactly as printed.' },
      job_no: { type: ['string', 'null'], description: 'Job No., exactly as printed.' },
      manufacturer: { type: ['string', 'null'] },
      model: { type: ['string', 'null'] },
      serial_no: { type: ['string', 'null'] },
      kva: { type: ['number', 'null'], description: 'Rated power in kVA as a number.' },
      test_date: { type: ['string', 'null'], description: 'Test date as YYYY-MM-DD. The documents are day-first: 12-01-2026 is 12 January 2026.' },
      due_date: { type: ['string', 'null'], description: 'Due date as YYYY-MM-DD, day-first as printed.' },
      result: { type: ['string', 'null'], description: 'Result, e.g. PASS.' },
    },
    required: ['readable', 'dg', 'certificate_no', 'job_no', 'test_date', 'due_date', 'result'],
  },
};

function cleanReading(r) {
  const s = (v) => (v == null ? '' : String(v)).trim().slice(0, 120);
  const kva = Number(r.kva);
  return {
    readable: r.readable !== false,
    dg: normDg(r.dg),
    certificateNo: s(r.certificate_no),
    jobNo: s(r.job_no),
    manufacturer: s(r.manufacturer),
    model: s(r.model),
    serial: s(r.serial_no),
    kva: isFinite(kva) && kva > 0 ? kva : null,
    testDate: cleanDate(r.test_date),
    dueDate: cleanDate(r.due_date),
    result: s(r.result),
  };
}

// Default reader: sends one page PDF to Claude. Replaced in tests.
async function readPageWithClaude(pagePdf) {
  if (!process.env.ANTHROPIC_API_KEY) {
    return { ok: false, message: 'AI reading is not set up (ANTHROPIC_API_KEY is not set). Enter the DG by hand.' };
  }
  const client = new Anthropic();
  const resp = await client.messages.create({
    model: MODEL,
    max_tokens: 600,
    tools: [READ_TOOL],
    tool_choice: { type: 'tool', name: READ_TOOL.name },
    messages: [{
      role: 'user',
      content: [
        { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: pagePdf.toString('base64') } },
        { type: 'text', text: 'This is one page of a third-party generator test certificate from a UAE inspection company. '
          + 'Read the printed fields exactly. Find the generator company ID (labelled "Company ID" or "ID No.", e.g. DG532 or DG-853). '
          + 'Dates are day-first. Never guess a value that is not printed; use null. Record it with the ' + READ_TOOL.name + ' tool.' },
      ],
    }],
  });
  const block = (resp.content || []).find((b) => b.type === 'tool_use');
  if (!block || !block.input) return { ok: false, message: 'The page could not be read' };
  return { ok: true, reading: cleanReading(block.input) };
}

let readPage = readPageWithClaude;

async function readOne(pagePdf) {
  try {
    const r = await readPage(pagePdf);
    if (!r.ok) return { error: r.message };
    return { reading: r.reading };
  } catch (e) {
    return { error: 'Reading failed: ' + ((e && e.message) || 'unknown error') };
  }
}

// Runs fn over items with at most `limit` in flight. Keeps order of results.
async function mapLimit(list, limit, fn) {
  const out = new Array(list.length);
  let next = 0;
  async function worker() {
    while (next < list.length) {
      const i = next++;
      out[i] = await fn(list[i], i);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, list.length) }, worker));
  return out;
}

// ---------- splitting and ingesting ----------

async function splitPdf(buffer) {
  const src = await PDFDocument.load(buffer, { ignoreEncryption: true });
  const n = src.getPageCount();
  const pages = [];
  for (let i = 0; i < n; i++) {
    const out = await PDFDocument.create();
    const [p] = await out.copyPages(src, [i]);
    out.addPage(p);
    pages.push(Buffer.from(await out.save()));
  }
  return pages;
}

// Starts a background job for an uploaded PDF. Returns { bundleId, total } at once.
async function startUpload(buffer, sourceName, uploadedBy) {
  const pages = await splitPdf(buffer);
  if (!pages.length) throw new Error('The PDF has no pages');
  if (!fs.existsSync(CERT_DIR)) fs.mkdirSync(CERT_DIR, { recursive: true });
  const bundleId = newId('BUN');
  const job = { id: bundleId, sourceName, total: pages.length, done: 0, failed: 0, startedAt: new Date().toISOString(), finished: false };
  jobs[bundleId] = job;

  // Save each page first so it can be viewed even if reading fails.
  const records = pages.map((pdf, i) => {
    const id = newId('CERT');
    fs.writeFileSync(path.join(CERT_DIR, id + '.pdf'), pdf);
    return {
      id, bundleId, sourceName: String(sourceName || 'upload.pdf').slice(0, 200), page: i + 1,
      dg: '', certificateNo: '', jobNo: '', manufacturer: '', model: '', serial: '', kva: null,
      testDate: '', dueDate: '', result: '', status: 'review', error: null,
      uploadedAt: new Date().toISOString(), uploadedBy: String(uploadedBy || 'staff'),
      confirmedAt: null,
    };
  });
  items.push(...records);
  persist();

  if (!autoRead()) {
    // Manual mode: nothing to read. Each page waits under "To confirm" for the DG to be typed.
    job.done = job.total;
    job.finished = true;
    persist();
    return { bundleId, total: pages.length };
  }

  // Read in the background so a long bundle doesn't hold the request open.
  mapLimit(records, READ_CONCURRENCY, async (rec, i) => {
    const r = await readOne(pages[i]);
    const it = items.find((x) => x.id === rec.id);
    if (it) {
      if (r.reading && r.reading.readable) {
        const reading = Object.assign({}, r.reading);
        delete reading.readable;
        Object.assign(it, reading, { error: reading.dg ? null : 'DG number not found on this page. Enter it below.' });
      } else {
        it.error = (r.error) || 'Could not read this page. Enter the details below.';
        job.failed++;
      }
    }
    job.done++;
    persist();
  }).then(() => { job.finished = true; persist(); })
    .catch((e) => { job.finished = true; job.error = (e && e.message) || 'Reading stopped'; });

  return { bundleId, total: pages.length };
}

// ---------- queries ----------

function view(it, secret) {
  const st = statusOf(it.dueDate);
  return {
    id: it.id,
    dg: it.dg,
    certificateNo: it.certificateNo,
    jobNo: it.jobNo,
    manufacturer: it.manufacturer,
    model: it.model,
    serial: it.serial,
    kva: it.kva,
    testDate: it.testDate,
    dueDate: it.dueDate,
    testDateDisplay: fmtDate(it.testDate),
    dueDateDisplay: fmtDate(it.dueDate),
    result: it.result,
    status: it.status,
    dueStatus: st,
    sourceName: it.sourceName,
    page: it.page,
    error: it.error || null,
    viewUrl: '/api/certificates/file/' + it.id + '?' + signedQuery(it.id, secret),
  };
}

function signedQuery(id, secret) {
  const p = signedPath(id, secret);
  return p.slice(p.indexOf('?') + 1);
}

function confirmedFor(dg, secret) {
  return items
    .filter((x) => x.status === 'confirmed' && x.dg === dg)
    .sort((a, b) => String(b.testDate).localeCompare(String(a.testDate)))
    .map((x) => view(x, secret));
}

function reviewList(secret) {
  return items.filter((x) => x.status === 'review')
    .sort((a, b) => String(a.uploadedAt).localeCompare(String(b.uploadedAt)) || a.page - b.page)
    .map((x) => view(x, secret));
}

function activeJobs() {
  return Object.values(jobs).slice(-10).map((j) => ({
    id: j.id, sourceName: j.sourceName, total: j.total, done: j.done, failed: j.failed, finished: j.finished, error: j.error || null,
  }));
}

// Site with this generator listed, for the customer's phone and name. Matches the
// DG in the site's free-text generator list, ignoring spaces and dashes.
function contactFor(dg, sites) {
  if (!dg || !sites || !sites.getAll) return null;
  const digits = dg.replace(/\D/g, '');
  const re = new RegExp('DG\\W*' + digits + '(?!\\d)', 'i');
  const hit = sites.getAll().find((s) => re.test(String(s.generators || '')));
  if (!hit) return null;
  return { company: hit.company || '', contact: hit.contact || '', phone: hit.phone || '' };
}

// ---------- routes ----------

function register(app, deps) {
  const { fleetProtect, secret, sendWhatsApp, sites } = deps;
  const sendFn = () => sendWhatsApp || require('./whatsapp').sendWhatsApp;

  // Upload a PDF (raw body). Responds at once; reading continues in the background.
  app.post('/api/certificates/upload', fleetProtect,
    express.raw({ type: 'application/pdf', limit: MAX_PDF_BYTES }), async (req, res) => {
      const buf = req.body;
      if (!Buffer.isBuffer(buf) || buf.length < 5 || buf.slice(0, 4).toString() !== '%PDF') {
        return res.status(400).json({ error: 'Please upload a PDF file' });
      }
      try {
        const name = String(req.query.name || 'certificate.pdf');
        const r = await startUpload(buf, name, (req.user && req.user.sub) || 'staff');
        return res.status(202).json({ ok: true, bundleId: r.bundleId, total: r.total });
      } catch (e) {
        return res.status(400).json({ error: 'Could not read this PDF: ' + ((e && e.message) || 'unknown') });
      }
    });

  // Pages waiting for a staff check, plus progress of uploads being read.
  app.get('/api/certificates/review', fleetProtect, (req, res) => {
    res.set('Cache-Control', 'no-store');
    res.json({ items: reviewList(secret), jobs: activeJobs() });
  });

  // Confirmed certificates for one DG.
  app.get('/api/certificates', fleetProtect, (req, res) => {
    res.set('Cache-Control', 'no-store');
    const dg = normDg(req.query.dg);
    if (!dg) return res.status(400).json({ error: 'Enter a DG number, e.g. DG-532' });
    res.json({ dg, items: confirmedFor(dg, secret), contact: contactFor(dg, sites) });
  });

  // Staff confirm a page: the DG (and any corrected fields) become live.
  app.post('/api/certificates/:id/confirm', fleetProtect, (req, res) => {
    const it = items.find((x) => x.id === req.params.id);
    if (!it) return res.status(404).json({ error: 'Certificate not found' });
    const b = req.body || {};
    const dg = normDg(b.dg);
    if (!dg) return res.status(400).json({ error: 'Enter the DG number, e.g. DG-532' });
    it.dg = dg;
    if (b.certificateNo != null) it.certificateNo = String(b.certificateNo).trim().slice(0, 120);
    if (b.jobNo != null) it.jobNo = String(b.jobNo).trim().slice(0, 120);
    if (b.testDate != null) it.testDate = cleanDate(b.testDate) || it.testDate;
    if (b.dueDate != null) it.dueDate = cleanDate(b.dueDate) || it.dueDate;
    if (b.result != null) it.result = String(b.result).trim().slice(0, 40);
    it.status = 'confirmed';
    it.confirmedAt = new Date().toISOString();
    it.error = null;
    persist();
    return res.json({ ok: true, item: view(it, secret) });
  });

  app.post('/api/certificates/:id/delete', fleetProtect, (req, res) => {
    const idx = items.findIndex((x) => x.id === req.params.id);
    if (idx < 0) return res.status(404).json({ error: 'Certificate not found' });
    const [it] = items.splice(idx, 1);
    try { fs.unlinkSync(path.join(CERT_DIR, it.id + '.pdf')); } catch (_) { /* already gone */ }
    persist();
    return res.json({ ok: true });
  });

  // Signed PDF link. Used by staff (View) and by WhatsApp when sending the file.
  app.get('/api/certificates/file/:id', (req, res) => {
    const id = String(req.params.id || '');
    if (!/^CERT[a-z0-9]+$/.test(id)) return res.status(400).json({ error: 'Invalid id' });
    if (!verifySig(id, req.query.exp, req.query.sig, secret)) return res.status(403).json({ error: 'This link has expired' });
    const file = path.join(CERT_DIR, id + '.pdf');
    if (!fs.existsSync(file)) return res.status(404).json({ error: 'File not found' });
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', 'inline; filename="' + id + '.pdf"');
    res.set('Cache-Control', 'private, max-age=300');
    fs.createReadStream(file).pipe(res);
  });

  // Send selected confirmed certificates to the customer, one WhatsApp message each.
  app.post('/api/certificates/send', fleetProtect, async (req, res) => {
    const b = req.body || {};
    const to = String(b.to || '').replace(/\D/g, '');
    const ids = Array.isArray(b.ids) ? b.ids.map(String).slice(0, 20) : [];
    if (!to || to.length < 8) return res.status(400).json({ error: 'Enter the customer WhatsApp number with country code' });
    if (!ids.length) return res.status(400).json({ error: 'Select at least one certificate' });
    const send = sendFn();
    const out = [];
    for (const id of ids) {
      const it = items.find((x) => x.id === id && x.status === 'confirmed');
      if (!it) { out.push({ id, ok: false, message: 'Not a confirmed certificate' }); continue; }
      const link = publicBase() + signedPath(it.id, secret);
      const custom = String(b.message || '').trim();
      const body = custom || ('Deluxe Heavy Equipment Rental: third-party test certificate for ' + it.dg
        + '. Certificate ' + (it.certificateNo || '-') + ', tested ' + (fmtDate(it.testDate) || '-')
        + ', valid until ' + (fmtDate(it.dueDate) || '-') + '.');
      let r;
      try { r = await send({ to, body: body.slice(0, 1500), mediaUrl: [link] }); }
      catch (e) { r = { ok: false, message: (e && e.message) || 'Send failed' }; }
      out.push({ id, ok: !!r.ok, sid: r.sid || '', message: r.ok ? '' : (r.message || 'Send failed') });
    }
    const failed = out.filter((x) => !x.ok);
    const notConfigured = failed.some((x) => /not configured/i.test(x.message || ''));
    if (notConfigured) return res.status(503).json({ error: 'WhatsApp is not set up on the server', results: out });
    return res.json({ ok: failed.length === 0, results: out, sent: out.length - failed.length, failed: failed.length });
  });
}

module.exports = {
  register, normDg, statusOf, fmtDate, cleanReading, contactFor, splitPdf, verifySig, signedPath,
  _setReader: (fn) => { readPage = fn || readPageWithClaude; },
  _state: () => items,
  _jobs: () => jobs,
  _waitForJobs: async () => { while (Object.values(jobs).some((j) => !j.finished)) await new Promise((r) => setTimeout(r, 10)); },
};
