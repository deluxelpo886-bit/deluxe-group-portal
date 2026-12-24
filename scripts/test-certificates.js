/* Deluxe Fleet & Operations Portal — © 2026 Deluxe Heavy Equipment Rental L.L.C & Deluxe Energy Solutions L.L.C. All rights reserved. Proprietary & confidential. */
'use strict';
// Tests for third-party certificate handling: split, read, confirm, signed links, WhatsApp send.
// Uses a stub reader and stub WhatsApp sender, so no keys or network are needed:
//   node scripts/test-certificates.js

const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cert-test-'));
process.env.DB_PATH = path.join(tmp, 'deluxe.db');
process.env.PUBLIC_BASE_URL = 'https://portal.example.test';
delete process.env.ANTHROPIC_API_KEY;
process.env.CERT_AUTO_READ = 'on'; // these tests exercise the reader; manual mode is tested at the end

const express = require('express');
const { PDFDocument } = require('pdf-lib');
const cert = require('../server/certificates');

const SECRET = 'test-secret';
let passed = 0;
const names = [];
async function ok(name, fn) {
  names.push(name);
  try { await fn(); passed++; console.log('  ok  ' + name); }
  catch (e) { process.exitCode = 1; console.error('  FAIL ' + name + '\n       ' + (e && e.message)); }
}

// Build a PDF with `pages` pages. Each page's width is 400 + index, so the stub reader can tell pages apart.
async function makePdf(pages) {
  const doc = await PDFDocument.create();
  for (let i = 0; i < pages; i++) doc.addPage([400 + i, 600]);
  return Buffer.from(await doc.save());
}

// Stub reader: page 1 -> DG-853, page 2 -> DG532 (unformatted), page 3 -> unreadable.
const READINGS = [
  { readable: true, dg: 'DG-853', certificateNo: '2610-ITS-GEN13799-01', jobNo: 'GEN-13799', manufacturer: 'Stamford', model: 'HC1444C1', serial: 'N171365239', kva: 250, testDate: '2026-10-28', dueDate: '2027-10-27', result: 'PASS' },
  { readable: true, dg: 'DG532', certificateNo: '2601-ITS-GEN3691-01', jobNo: 'GEN-3691', manufacturer: 'CATERPILLAR', model: '3406', serial: '2R J0 4303', kva: 350, testDate: '2026-01-12', dueDate: '2027-01-11', result: 'PASS' },
  { readable: false, dg: '', certificateNo: '', jobNo: '', testDate: '', dueDate: '', result: '' },
];
let readerCalls = 0;
cert._setReader(async (pagePdf) => {
  readerCalls++;
  const doc = await PDFDocument.load(pagePdf);
  const idx = doc.getPage(0).getWidth() - 400;
  return { ok: true, reading: cert.cleanReading(READINGS[idx]) };
});

let sent = [];
let sendMode = 'ok';
const sendWhatsApp = async (opts) => {
  sent.push(opts);
  if (sendMode === 'unconfigured') return { ok: false, configured: false, message: 'Twilio WhatsApp is not configured' };
  return { ok: true, sid: 'SM' + sent.length, status: 'queued' };
};
const sites = { getAll: () => [{ company: 'Site Alpha', contact: 'Ali', phone: '971501112222', generators: 'DG-853, DG 532' }] };

function startApp() {
  const app = express();
  app.use(express.json());
  const fleetProtect = (req, res, next) => next();
  cert.register(app, { fleetProtect, secret: SECRET, sendWhatsApp, sites });
  return new Promise((resolve) => {
    const srv = app.listen(0, '127.0.0.1', () => resolve(srv));
  });
}

async function waitJobs() { await cert._waitForJobs(); }

async function main() {
  console.log('Third-party certificates');

  await ok('normDg accepts the forms staff type', () => {
    assert.strictEqual(cert.normDg('DG532'), 'DG-532');
    assert.strictEqual(cert.normDg('dg 853'), 'DG-853');
    assert.strictEqual(cert.normDg('dg-853'), 'DG-853');
    assert.strictEqual(cert.normDg('532'), 'DG-532');
    assert.strictEqual(cert.normDg('DG - 553'), 'DG-553', 'spaces around the dash, as printed on one page');
    assert.strictEqual(cert.normDg('DG'), '');
    assert.strictEqual(cert.normDg('hello'), '');
  });

  await ok('statusOf: valid, due soon, expired', () => {
    const now = new Date('2026-12-24T08:00:00Z');
    assert.strictEqual(cert.statusOf('2027-10-27', now).key, 'valid');
    assert.strictEqual(cert.statusOf('2027-01-05', now).key, 'due');
    assert.strictEqual(cert.statusOf('2026-06-01', now).key, 'expired');
    assert.strictEqual(cert.statusOf('', now).key, 'unknown');
  });

  await ok('splitPdf makes one single-page PDF per page', async () => {
    const parts = await cert.splitPdf(await makePdf(3));
    assert.strictEqual(parts.length, 3);
    for (const p of parts) assert.strictEqual((await PDFDocument.load(p)).getPageCount(), 1);
  });

  await ok('contactFor matches the DG in a site list, not a longer number', () => {
    assert.strictEqual(cert.contactFor('DG-853', sites).phone, '971501112222');
    assert.strictEqual(cert.contactFor('DG-532', sites).company, 'Site Alpha');
    assert.strictEqual(cert.contactFor('DG-85', sites), null);
    assert.strictEqual(cert.contactFor('DG-8532', sites), null);
  });

  const srv = await startApp();
  const base = 'http://127.0.0.1:' + srv.address().port;
  try {
    let bundleId = '';
    await ok('upload accepts a PDF, rejects a non-PDF, and reads each page in the background', async () => {
      const bad = await fetch(base + '/api/certificates/upload?name=x.txt', { method: 'POST', headers: { 'Content-Type': 'application/pdf' }, body: 'hello' });
      assert.strictEqual(bad.status, 400);
      const r = await fetch(base + '/api/certificates/upload?name=bundle.pdf', { method: 'POST', headers: { 'Content-Type': 'application/pdf' }, body: await makePdf(3) });
      assert.strictEqual(r.status, 202);
      const j = await r.json();
      assert.strictEqual(j.total, 3);
      bundleId = j.bundleId;
      await waitJobs();
      const rv = await (await fetch(base + '/api/certificates/review')).json();
      assert.strictEqual(rv.items.length, 3);
      assert.strictEqual(rv.items[0].dg, 'DG-853');
      assert.strictEqual(rv.items[1].dg, 'DG-532', 'DG532 is normalised');
      assert.strictEqual(rv.items[2].error != null, true, 'unreadable page carries an error');
      assert.ok(rv.jobs.some((x) => x.id === bundleId && x.finished && x.failed === 1));
    });

    await ok('nothing is shown for a DG until staff confirm it', async () => {
      const j = await (await fetch(base + '/api/certificates?dg=DG-853')).json();
      assert.strictEqual(j.items.length, 0, 'unconfirmed certificates must not show');
      const bad = await fetch(base + '/api/certificates?dg=hello');
      assert.strictEqual(bad.status, 400);
    });

    let confirmedId = '';
    await ok('confirm makes a certificate live under its DG; the typed DG wins over the reading', async () => {
      const rv = await (await fetch(base + '/api/certificates/review')).json();
      confirmedId = rv.items[0].id;
      const c = await fetch(base + '/api/certificates/' + confirmedId + '/confirm', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dg: 'dg 853', certificateNo: '2610-ITS-GEN13799-01', testDate: '2026-10-28', dueDate: '2027-10-27', result: 'PASS' }),
      });
      assert.strictEqual(c.status, 200);
      const j = await (await fetch(base + '/api/certificates?dg=DG-853')).json();
      assert.strictEqual(j.items.length, 1);
      assert.strictEqual(j.items[0].dueStatus.key, 'valid');
      assert.strictEqual(j.items[0].testDateDisplay, '28-10-2026');
      assert.strictEqual(j.contact.phone, '971501112222');
    });

    await ok('confirm needs a valid DG', async () => {
      const rv = await (await fetch(base + '/api/certificates/review')).json();
      const c = await fetch(base + '/api/certificates/' + rv.items[0].id + '/confirm', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ dg: 'nope' }),
      });
      assert.strictEqual(c.status, 400);
    });

    await ok('signed PDF links work, reject tampering and expiry', async () => {
      const j = await (await fetch(base + '/api/certificates?dg=DG-853')).json();
      const view = j.items[0].viewUrl;
      const good = await fetch(base + view);
      assert.strictEqual(good.status, 200);
      assert.strictEqual(good.headers.get('content-type'), 'application/pdf');
      const tampered = view.replace(/sig=[a-f0-9]+/, 'sig=' + '0'.repeat(64));
      assert.strictEqual((await fetch(base + tampered)).status, 403);
      const expired = '/api/certificates/file/' + confirmedId + '?exp=1000&sig=' + require('crypto').createHmac('sha256', SECRET).update(confirmedId + '|1000').digest('hex');
      assert.strictEqual((await fetch(base + expired)).status, 403);
    });

    await ok('send attaches the signed link to one WhatsApp message per certificate', async () => {
      sent = []; sendMode = 'ok';
      const j = await (await fetch(base + '/api/certificates?dg=DG-853')).json();
      const r = await fetch(base + '/api/certificates/send', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids: [j.items[0].id], to: '+971 50 111 2222' }),
      });
      const body = await r.json();
      assert.strictEqual(r.status, 200, JSON.stringify(body));
      assert.strictEqual(sent.length, 1);
      assert.strictEqual(sent[0].to, '971501112222');
      assert.ok(sent[0].mediaUrl[0].startsWith('https://portal.example.test/api/certificates/file/'));
      assert.ok(sent[0].body.includes('DG-853'));
      assert.strictEqual(body.sent, 1);
    });

    await ok('send says clearly when WhatsApp is not set up', async () => {
      sent = []; sendMode = 'unconfigured';
      const j = await (await fetch(base + '/api/certificates?dg=DG-853')).json();
      const r = await fetch(base + '/api/certificates/send', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids: [j.items[0].id], to: '971501112222' }),
      });
      assert.strictEqual(r.status, 503);
      sendMode = 'ok';
    });

    await ok('send refuses an unconfirmed certificate and a missing number', async () => {
      const rv = await (await fetch(base + '/api/certificates/review')).json();
      const r = await fetch(base + '/api/certificates/send', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids: [rv.items[0].id], to: '971501112222' }),
      });
      const b = await r.json();
      assert.strictEqual(b.results[0].ok, false);
      const none = await fetch(base + '/api/certificates/send', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ids: [confirmedId], to: '12' }),
      });
      assert.strictEqual(none.status, 400);
    });

    await ok('delete removes a page from review', async () => {
      const rv = await (await fetch(base + '/api/certificates/review')).json();
      const id = rv.items[rv.items.length - 1].id;
      const d = await fetch(base + '/api/certificates/' + id + '/delete', { method: 'POST' });
      assert.strictEqual(d.status, 200);
      const after = await (await fetch(base + '/api/certificates/review')).json();
      assert.ok(!after.items.some((x) => x.id === id));
    });
    await ok('manual mode (default): upload is stored, nothing is read, staff type the DG', async () => {
      delete process.env.CERT_AUTO_READ;
      const before = readerCalls;
      const r = await fetch(base + '/api/certificates/upload?name=manual.pdf', { method: 'POST', headers: { 'Content-Type': 'application/pdf' }, body: await makePdf(2) });
      assert.strictEqual(r.status, 202);
      await waitJobs();
      assert.strictEqual(readerCalls, before, 'the reader must not run in manual mode');
      const rv = await (await fetch(base + '/api/certificates/review')).json();
      const mine = rv.items.filter((x) => x.sourceName === 'manual.pdf');
      assert.strictEqual(mine.length, 2);
      assert.ok(mine.every((x) => !x.dg && !x.error), 'pages have no DG and no error yet');
      const c = await fetch(base + '/api/certificates/' + mine[0].id + '/confirm', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ dg: 'DG-900' }),
      });
      assert.strictEqual(c.status, 200);
      const live = await (await fetch(base + '/api/certificates?dg=DG-900')).json();
      assert.strictEqual(live.items.length, 1);
      await fetch(base + '/api/certificates/' + mine[1].id + '/delete', { method: 'POST' });
    });
  } finally {
    srv.close();
  }

  console.log('\n' + passed + ' of ' + names.length + ' passed');
  setTimeout(() => process.exit(process.exitCode || 0), 50);
}

main().catch((e) => { console.error(e); process.exit(1); });
