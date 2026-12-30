/* Deluxe Fleet & Operations Portal — © 2026 Deluxe Heavy Equipment Rental L.L.C & Deluxe Energy Solutions L.L.C. All rights reserved. Proprietary & confidential. */
'use strict';
/*
 * Netsonic export upload (staging only).
 *
 * Office staff upload a Netsonic export. Accepted files:
 *  - CSV: parsed and stored as rows.
 *  - Excel (.xlsx, or .xls that is really an .xlsx): read on the server. The
 *    first sheet is stored as rows. A per-generator report (one block per
 *    DG / DD asset with spares issues, hire invoices and profit) is flattened
 *    to one row per entry, tagged with its asset.
 *  - PDF: stored as a file for review and download. Its contents are not read.
 *
 * Nothing here writes to hires, costs, invoices or service records. Imports
 * are only staged, so a wrong column can never change live data.
 */
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const crypto = require('crypto');
const costs = require('./costs');

const DIR = path.dirname(process.env.DB_PATH || path.join(__dirname, '..', 'data', 'deluxe.db'));
const FILE = path.join(DIR, 'netsonic-imports.json');
const FILES_DIR = path.join(DIR, 'netsonic-files');
const MAX_IMPORTS = 50;
const MAX_ROWS = 5000;
const MAX_BYTES = 3.5 * 1024 * 1024; // the JSON body limit is 5 MB; base64 adds about a third

let imports = [];
try {
  if (fs.existsSync(FILE)) imports = JSON.parse(fs.readFileSync(FILE, 'utf8')) || [];
  if (!Array.isArray(imports)) imports = [];
} catch (_) { imports = []; }

function persist() {
  try {
    if (!fs.existsSync(DIR)) fs.mkdirSync(DIR, { recursive: true });
    fs.writeFileSync(FILE, JSON.stringify(imports, null, 2));
  } catch (e) {
    console.error('[netsonic-import] could not save: ' + (e && e.message));
  }
}

// Parse CSV text: quoted fields, commas inside quotes, CRLF or LF line endings.
// Pure function, so it can be tested without the server.
function parseCsv(text) {
  const src = String(text || '').replace(/^\uFEFF/, '');
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (inQuotes) {
      if (c === '"') {
        if (src[i + 1] === '"') { field += '"'; i++; } else { inQuotes = false; }
      } else {
        field += c;
      }
    } else if (c === '"') {
      inQuotes = true;
    } else if (c === ',') {
      row.push(field); field = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && src[i + 1] === '\n') i++;
      row.push(field); field = '';
      rows.push(row); row = [];
    } else {
      field += c;
    }
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row); }
  return tableFromRows(rows);
}

// First non-empty row is the header; the rest become objects keyed by header.
function tableFromRows(rows) {
  const nonEmpty = rows.filter((r) => r.some((v) => String(v).trim() !== ''));
  if (!nonEmpty.length) return { headers: [], rows: [] };
  const headers = nonEmpty[0].map((h) => String(h).trim());
  const data = nonEmpty.slice(1).map((r) => {
    const o = {};
    headers.forEach((h, idx) => { o[h || ('column_' + (idx + 1))] = r[idx] == null ? '' : String(r[idx]).trim(); });
    return o;
  });
  return { headers, rows: data };
}

// ---------- Excel (.xlsx) ----------

function xmlDecode(s) {
  return String(s)
    .replace(/&#x([0-9a-fA-F]+);/g, (m, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (m, d) => String.fromCodePoint(Number(d)))
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

// Read the files inside a zip archive (xlsx is a zip). Returns { name: Buffer }.
function readZipEntries(buf) {
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('not a zip archive');
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  const entries = {};
  for (let n = 0; n < count; n++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) break;
    const method = buf.readUInt16LE(p + 10);
    const csize = buf.readUInt32LE(p + 20);
    const nlen = buf.readUInt16LE(p + 28), elen = buf.readUInt16LE(p + 30), clen = buf.readUInt16LE(p + 32);
    const lho = buf.readUInt32LE(p + 42);
    const name = buf.toString('utf8', p + 46, p + 46 + nlen);
    p += 46 + nlen + elen + clen;
    const lnl = buf.readUInt16LE(lho + 26), lel = buf.readUInt16LE(lho + 28);
    const start = lho + 30 + lnl + lel;
    const raw = buf.subarray(start, start + csize);
    entries[name] = method === 0 ? raw : zlib.inflateRawSync(raw);
  }
  return entries;
}

// Rows of the first worksheet as arrays of strings (column A = index 0).
function parseXlsx(buf) {
  const z = readZipEntries(buf);
  const sheet = Object.keys(z).filter((n) => /^xl\/worksheets\/[^/]+\.xml$/.test(n)).sort()[0];
  if (!sheet) throw new Error('no worksheet found');
  const shared = [];
  if (z['xl/sharedStrings.xml']) {
    const sx = z['xl/sharedStrings.xml'].toString('utf8');
    (sx.match(/<si\b[\s\S]*?<\/si>/g) || []).forEach((si) => {
      const text = (si.match(/<t[^>]*>[\s\S]*?<\/t>/g) || []).map((t) => t.replace(/<[^>]+>/g, '')).join('');
      shared.push(xmlDecode(text));
    });
  }
  const xml = z[sheet].toString('utf8');
  const rows = [];
  (xml.match(/<row\b[^>]*?(?:\/>|>[\s\S]*?<\/row>)/g) || []).forEach((rx) => {
    const cells = {};
    (rx.match(/<c\b[^>]*?(?:\/>|>[\s\S]*?<\/c>)/g) || []).forEach((cx) => {
      const ref = (cx.match(/\br="([A-Z]+)\d+"/) || [])[1];
      if (!ref) return;
      const type = (cx.match(/\bt="([^"]+)"/) || [])[1];
      let val = '';
      if (type === 'inlineStr') {
        val = (cx.match(/<t[^>]*>[\s\S]*?<\/t>/g) || []).map((t) => t.replace(/<[^>]+>/g, '')).join('');
      } else {
        const v = (cx.match(/<v>([\s\S]*?)<\/v>/) || [])[1];
        if (v !== undefined) val = type === 's' ? (shared[Number(v)] || '') : v;
      }
      let idx = 0;
      for (const ch of ref) idx = idx * 26 + (ch.charCodeAt(0) - 64);
      cells[idx - 1] = xmlDecode(val);
    });
    const keys = Object.keys(cells).map(Number);
    if (!keys.length) return;
    const row = [];
    for (let i = 0; i <= Math.max(...keys); i++) row.push(cells[i] == null ? '' : cells[i]);
    rows.push(row);
  });
  return rows;
}

// Excel stores dates as day numbers counted from 30 Dec 1899.
function excelDate(serial) {
  const n = Number(serial);
  if (!isFinite(n) || n <= 0) return String(serial || '');
  const d = new Date(Date.UTC(1899, 11, 30) + Math.floor(n) * 86400000);
  return d.toISOString().slice(0, 10);
}

// Per-generator report: an asset header row (DG-35, DD-800, ...), then
// "Issue(s)" and "Invoice(s)" sections of entries, a total row per section,
// and a "Profit :" row. Returns flat rows, or null if the sheet is not this layout.
const ASSET_ID = /^[A-Z]{2}-\d+$/;
const FLAT_HEADERS = ['Asset', 'Description', 'Make', 'Size', 'Section', 'Date', 'Number', 'Item', 'Unit', 'Qty', 'Rate', 'Amount'];
function flattenAssetReport(rows) {
  if (!rows.some((r) => ASSET_ID.test(String(r[0] || '').trim()))) return null;
  const out = [];
  let asset = { id: '', desc: '', make: '', size: '' };
  let section = '';
  rows.forEach((r) => {
    const first = String(r[0] || '').trim();
    const cell = (i) => String(r[i] == null ? '' : r[i]).trim();
    if (ASSET_ID.test(first)) {
      asset = { id: first, desc: cell(1), make: cell(2), size: cell(3) };
      section = '';
    } else if (/^Issue/i.test(first)) {
      section = 'Issue';
    } else if (/^Invoice/i.test(first)) {
      section = 'Invoice';
    } else if (/^Profit/i.test(first)) {
      out.push([asset.id, asset.desc, asset.make, asset.size, 'Profit', '', '', '', '', '', '', cell(2)]);
    } else if (r.length === 1 && /^-?\d+(\.\d+)?$/.test(first)) {
      out.push([asset.id, asset.desc, asset.make, asset.size, 'Total ' + (section || 'rows'), '', '', '', '', '', '', first]);
    } else if (section && /^\d+(\.\d+)?$/.test(first)) {
      out.push([asset.id, asset.desc, asset.make, asset.size, section, excelDate(first),
        cell(1), cell(2), cell(3), cell(4), cell(5), cell(6)]);
    }
  });
  const data = out.map((r) => {
    const o = {};
    FLAT_HEADERS.forEach((h, i) => { o[h] = r[i]; });
    return o;
  });
  return { headers: FLAT_HEADERS, rows: data };
}

// Hire register (Deluxe Energy layout): a contract row (HPP2-…) followed by its
// invoice block (SAL2-…), then a single net-total line. Returns one row per
// contract and one per invoice, with Excel dates converted. Returns null if the
// sheet is not this layout. The net-total lines are not kept: they repeat the
// invoice total, and were checked to match it.
const CONTRACT_ID = /^HPP\d-\d+$/;
const INVOICE_ID = /^SAL\d-\d+$/;
const HIRE_HEADERS = ['Contract', 'Section', 'Date', 'Number', 'Customer', 'Location', 'LPO No.', 'Rate Type', 'Rate', 'Machines', 'Amount'];
function flattenHireRegister(rows) {
  const isContract = (r) => CONTRACT_ID.test(String(r[1] || '').trim());
  if (!rows.some(isContract)) return null;
  const out = [];
  let contract = '';
  rows.forEach((r) => {
    const cell = (i) => String(r[i] == null ? '' : r[i]).trim();
    if (isContract(r)) {
      contract = cell(1);
      out.push([contract, 'Contract', excelDate(cell(2).split('.')[0]), contract, cell(5), cell(6), cell(7), cell(3), cell(4), cell(8), '']);
    } else if (contract && INVOICE_ID.test(cell(1))) {
      out.push([contract, 'Invoice', excelDate(cell(0)), cell(1), cell(2), cell(3), cell(4), '', '', '', cell(5)]);
    }
  });
  const data = out.map((r) => {
    const o = {};
    HIRE_HEADERS.forEach((h, i) => { o[h] = r[i]; });
    return o;
  });
  return { headers: HIRE_HEADERS, rows: data };
}

// ---------- spares into the cost ledger ----------

// Only an asset-report import (flattened) can feed the cost ledger.
function isAssetReport(it) {
  return !!it && it.kind === 'xlsx' && /flattened/.test(it.mode || '');
}

// Spares issued to generators become 'parts' costs in the cost ledger (the P&L
// reads that ledger). Tanks (DD-) are not generators and are skipped. Each line
// gets a stable ref from its document, item and amount, so re-uploading an
// overlapping export never adds a cost twice.
function planCosts(it) {
  const seen = {};
  const lines = [];
  const skipped = { tanks: 0, zero: 0 };
  const sums = {};
  const totals = {};
  (it.rows || []).forEach((r) => {
    const asset = String(r.Asset || '').trim().toUpperCase();
    if (r.Section === 'Total Issue') { totals[asset] = Number(r.Amount) || 0; return; }
    if (r.Section !== 'Issue') return;
    sums[asset] = (sums[asset] || 0) + (Number(r.Amount) || 0);
    if (!/^DG-/.test(asset)) { skipped.tanks += 1; return; }
    const amt = Number(String(r.Amount || '').replace(/,/g, ''));
    if (!isFinite(amt) || amt <= 0) { skipped.zero += 1; return; }
    const base = [asset, r.Number, r.Item, r.Qty, r.Rate, r.Amount].join('|');
    seen[base] = (seen[base] || 0) + 1;
    const ref = 'ERP:' + crypto.createHash('sha1').update(base + '#' + seen[base]).digest('hex');
    lines.push({
      ref, dg: asset, type: 'parts', amount: amt,
      date: String(r.Date || '').slice(0, 10) || undefined,
      note: (r.Item || '') + ' · ' + (r.Number || '') + ' (ERP issue)',
      billNo: r.Number || '', source: 'erp-netsonic',
    });
  });
  const mismatches = Object.keys(totals)
    .filter((a) => Math.abs((sums[a] || 0) - totals[a]) > 0.01)
    .map((a) => ({ asset: a, lines: Math.round((sums[a] || 0) * 100) / 100, report: totals[a] }));
  return { lines, skipped, mismatches };
}

const round2 = (n) => Math.round(n * 100) / 100;

// ---------- summaries and routes ----------

function summary(it, sampleSize) {
  return {
    id: it.id, filename: it.filename, uploadedAt: it.uploadedAt, uploadedBy: it.uploadedBy,
    kind: it.kind || 'csv', mode: it.mode || '', fileSize: it.fileSize || 0,
    headers: it.headers, rowCount: it.rowCount, status: it.status,
    sample: (it.rows || []).slice(0, sampleSize || 5),
    costsApplied: it.costsApplied || null,
  };
}

function register(app, deps) {
  const { fleetProtect } = deps;

  app.get('/api/netsonic-import', fleetProtect, (req, res) => {
    res.set('Cache-Control', 'no-store');
    res.json({ imports: imports.map((it) => summary(it, 5)) });
  });

  app.post('/api/netsonic-import/upload', fleetProtect, (req, res) => {
    const b = req.body || {};
    const filename = String(b.filename || 'netsonic-export.csv').slice(0, 120);
    const lower = filename.toLowerCase();
    const it = {
      id: 'NSI' + Date.now().toString(36) + Math.floor(Math.random() * 1000),
      filename,
      uploadedAt: new Date().toISOString(),
      uploadedBy: (req.user && req.user.username) || 'office',
      status: 'staged',
    };

    if (/\.csv$/.test(lower)) {
      const text = String(b.text || '');
      if (!text.trim()) return res.status(400).json({ error: 'The file is empty.' });
      const parsed = parseCsv(text);
      if (!parsed.headers.length) return res.status(400).json({ error: 'No column headers found in the file.' });
      Object.assign(it, { kind: 'csv', mode: 'table', headers: parsed.headers, rowCount: parsed.rows.length, rows: parsed.rows.slice(0, MAX_ROWS) });
    } else if (/\.(xlsx|xls)$/.test(lower)) {
      const buf = Buffer.from(String(b.base64 || ''), 'base64');
      if (!buf.length) return res.status(400).json({ error: 'The file is empty.' });
      if (buf.length > MAX_BYTES) return res.status(400).json({ error: 'The file is too large (3.5 MB limit). Split it or export a shorter date range.' });
      if (buf.subarray(0, 2).toString('latin1') !== 'PK') {
        return res.status(400).json({ error: 'This is an old Excel (.xls) file. Open it in Excel and save it as .xlsx or CSV, then upload again.' });
      }
      let rows;
      try { rows = parseXlsx(buf); }
      catch (e) { return res.status(400).json({ error: 'Could not read this Excel file. Try saving it again as .xlsx or CSV.' }); }
      const flat = flattenAssetReport(rows);
      const hire = flat ? null : flattenHireRegister(rows);
      if (hire) {
        Object.assign(it, { kind: 'xlsx', mode: 'hire register (one row per invoice)', headers: hire.headers, rowCount: hire.rows.length, rows: hire.rows.slice(0, MAX_ROWS) });
      } else if (flat) {
        Object.assign(it, { kind: 'xlsx', mode: 'asset report (flattened)', headers: flat.headers, rowCount: flat.rows.length, rows: flat.rows.slice(0, MAX_ROWS) });
      } else {
        const t = tableFromRows(rows);
        if (!t.headers.length) return res.status(400).json({ error: 'The sheet is empty.' });
        Object.assign(it, { kind: 'xlsx', mode: 'table', headers: t.headers, rowCount: t.rows.length, rows: t.rows.slice(0, MAX_ROWS) });
      }
      it.fileSize = buf.length;
    } else if (/\.pdf$/.test(lower)) {
      const buf = Buffer.from(String(b.base64 || ''), 'base64');
      if (!buf.length) return res.status(400).json({ error: 'The file is empty.' });
      if (buf.length > MAX_BYTES) return res.status(400).json({ error: 'The file is too large (3.5 MB limit).' });
      if (buf.subarray(0, 4).toString('latin1') !== '%PDF') return res.status(400).json({ error: 'This file is not a valid PDF.' });
      try {
        if (!fs.existsSync(FILES_DIR)) fs.mkdirSync(FILES_DIR, { recursive: true });
        fs.writeFileSync(path.join(FILES_DIR, it.id + '.pdf'), buf);
      } catch (e) {
        return res.status(500).json({ error: 'Could not save the PDF on the server.' });
      }
      Object.assign(it, { kind: 'pdf', mode: 'stored for review', headers: [], rowCount: 0, rows: [], fileSize: buf.length });
    } else {
      return res.status(400).json({ error: 'Please upload a CSV, Excel (.xlsx) or PDF file.' });
    }

    imports.unshift(it);
    if (imports.length > MAX_IMPORTS) {
      imports.slice(MAX_IMPORTS).forEach((old) => removePdf(old));
      imports = imports.slice(0, MAX_IMPORTS);
    }
    persist();
    return res.json({ ok: true, import: summary(it, 10) });
  });

  // Download a stored PDF.
  app.get('/api/netsonic-import/:id/file', fleetProtect, (req, res) => {
    const it = imports.find((x) => x.id === req.params.id);
    if (!it || it.kind !== 'pdf') return res.status(404).json({ error: 'File not found' });
    const file = path.join(FILES_DIR, it.id + '.pdf');
    if (!fs.existsSync(file)) return res.status(404).json({ error: 'File not found' });
    res.set('Cache-Control', 'no-store');
    res.type('application/pdf');
    res.set('Content-Disposition', 'inline; filename="' + it.filename.replace(/"/g, '') + '"');
    res.sendFile(file);
  });

  // What Apply would add to the cost ledger. Nothing is written by this call.
  app.get('/api/netsonic-import/:id/cost-preview', fleetProtect, (req, res) => {
    const it = imports.find((x) => x.id === req.params.id);
    if (!it) return res.status(404).json({ error: 'Import not found' });
    if (!isAssetReport(it)) return res.status(400).json({ error: 'Only an Excel asset report can be added to costs.' });
    const plan = planCosts(it);
    const fresh = plan.lines.filter((l) => !costs.existsRef(l.ref));
    const perDg = {};
    fresh.forEach((l) => { perDg[l.dg] = (perDg[l.dg] || 0) + l.amount; });
    res.set('Cache-Control', 'no-store');
    res.json({
      ok: true,
      toAdd: fresh.length,
      toAddAmount: round2(fresh.reduce((s, l) => s + l.amount, 0)),
      alreadyImported: plan.lines.length - fresh.length,
      generators: Object.keys(perDg).length,
      topGenerators: Object.keys(perDg).map((dg) => ({ dg, amount: round2(perDg[dg]) }))
        .sort((a, b) => b.amount - a.amount).slice(0, 8),
      skipped: plan.skipped,
      mismatches: plan.mismatches,
      applied: it.costsApplied || null,
    });
  });

  // Adds the spares to the cost ledger. Runs only when someone presses Apply.
  app.post('/api/netsonic-import/:id/apply-costs', fleetProtect, (req, res) => {
    const it = imports.find((x) => x.id === req.params.id);
    if (!it) return res.status(404).json({ error: 'Import not found' });
    if (!isAssetReport(it)) return res.status(400).json({ error: 'Only an Excel asset report can be added to costs.' });
    const plan = planCosts(it);
    const by = (req.user && req.user.username) || 'office';
    let added = 0, already = 0;
    plan.lines.forEach((l) => {
      if (costs.existsRef(l.ref)) { already += 1; return; }
      try { costs.add(Object.assign({ createdBy: by }, l), true); added += 1; } catch (_) { /* skip a bad line */ }
    });
    costs.flush();
    it.costsApplied = { at: new Date().toISOString(), by, added, alreadyImported: already, skipped: plan.skipped };
    persist();
    res.json({ ok: true, added, alreadyImported: already, skipped: plan.skipped, mismatches: plan.mismatches });
  });

  app.get('/api/netsonic-import/:id', fleetProtect, (req, res) => {
    const it = imports.find((x) => x.id === req.params.id);
    if (!it) return res.status(404).json({ error: 'Import not found' });
    res.set('Cache-Control', 'no-store');
    res.json({ import: Object.assign(summary(it, 0), { rows: it.rows }) });
  });

  app.post('/api/netsonic-import/:id/discard', fleetProtect, (req, res) => {
    const before = imports.length;
    const gone = imports.filter((x) => x.id === req.params.id);
    imports = imports.filter((x) => x.id !== req.params.id);
    if (imports.length === before) return res.status(404).json({ error: 'Import not found' });
    gone.forEach(removePdf);
    persist();
    return res.json({ ok: true });
  });
}

function removePdf(it) {
  if (!it || it.kind !== 'pdf') return;
  try { fs.unlinkSync(path.join(FILES_DIR, it.id + '.pdf')); } catch (_) { /* already gone */ }
}

module.exports = { register, parseCsv, parseXlsx, flattenAssetReport, flattenHireRegister, _list: () => imports };
