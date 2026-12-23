/* Deluxe Fleet & Operations Portal — © 2026 Deluxe Heavy Equipment Rental L.L.C & Deluxe Energy Solutions L.L.C. All rights reserved. Proprietary & confidential. */
'use strict';
/*
 * Netsonic export upload (staging only).
 *
 * Office staff upload a CSV exported from Netsonic. The file is parsed and
 * stored as a STAGED import, with its column headers and rows, so it can be
 * reviewed. Nothing here writes to hires, costs, invoices or service records.
 * Mapping the columns to portal records comes after a real Netsonic export has
 * been checked, so a wrong column can never change live data.
 *
 * CSV only. In Excel, use File > Save As > CSV (Comma delimited).
 */
const fs = require('fs');
const path = require('path');

const DIR = path.dirname(process.env.DB_PATH || path.join(__dirname, '..', 'data', 'deluxe.db'));
const FILE = path.join(DIR, 'netsonic-imports.json');
const MAX_IMPORTS = 50;
const MAX_ROWS = 5000;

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

function summary(it, sampleSize) {
  return {
    id: it.id, filename: it.filename, uploadedAt: it.uploadedAt, uploadedBy: it.uploadedBy,
    headers: it.headers, rowCount: it.rowCount, status: it.status,
    sample: (it.rows || []).slice(0, sampleSize || 5),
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
    const text = String(b.text || '');
    if (!text.trim()) return res.status(400).json({ error: 'The file is empty.' });
    if (!/\.csv$/i.test(filename)) return res.status(400).json({ error: 'Please upload a CSV file. In Excel use Save As > CSV.' });
    const parsed = parseCsv(text);
    if (!parsed.headers.length) return res.status(400).json({ error: 'No column headers found in the file.' });
    const it = {
      id: 'NSI' + Date.now().toString(36) + Math.floor(Math.random() * 1000),
      filename,
      uploadedAt: new Date().toISOString(),
      uploadedBy: (req.user && req.user.username) || 'office',
      headers: parsed.headers,
      rowCount: parsed.rows.length,
      rows: parsed.rows.slice(0, MAX_ROWS),
      status: 'staged',
    };
    imports.unshift(it);
    if (imports.length > MAX_IMPORTS) imports = imports.slice(0, MAX_IMPORTS);
    persist();
    return res.json({ ok: true, import: summary(it, 10) });
  });

  app.get('/api/netsonic-import/:id', fleetProtect, (req, res) => {
    const it = imports.find((x) => x.id === req.params.id);
    if (!it) return res.status(404).json({ error: 'Import not found' });
    res.set('Cache-Control', 'no-store');
    res.json({ import: Object.assign(summary(it, 0), { rows: it.rows }) });
  });

  app.post('/api/netsonic-import/:id/discard', fleetProtect, (req, res) => {
    const before = imports.length;
    imports = imports.filter((x) => x.id !== req.params.id);
    if (imports.length === before) return res.status(404).json({ error: 'Import not found' });
    persist();
    return res.json({ ok: true });
  });
}

module.exports = { register, parseCsv, _list: () => imports };
