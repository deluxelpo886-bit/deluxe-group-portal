/* Deluxe Fleet & Operations Portal — © 2026 Deluxe Heavy Equipment Rental L.L.C & Deluxe Energy Solutions L.L.C. All rights reserved. Proprietary & confidential. */
'use strict';
// Tests for the technician WhatsApp voice and analysis pipeline.
// Uses stub providers, so no API keys or network access are needed:
//   node scripts/test-whatsapp-ai.js

const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

// Keep the inbox file out of the real data folder.
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'wa-test-'));
process.env.DB_PATH = path.join(tmp, 'deluxe.db');
process.env.WHATSAPP_WEBHOOK_TOKEN = 'test-token';
process.env.WHATSAPP_ALLOWED_NUMBERS = '971551234567:Ramesh';
delete process.env.TWILIO_ACCOUNT_SID;
delete process.env.TWILIO_AUTH_TOKEN;
delete process.env.TWILIO_WHATSAPP_FROM;
delete process.env.OPENAI_API_KEY;
delete process.env.ANTHROPIC_API_KEY;
delete process.env.YOUTUBE_API_KEY;

const ai = require('../server/whatsapp-ai');
const intake = require('../server/whatsapp-intake');
const express = require('express');

let passed = 0;
const results = [];
function ok(name, fn) {
  results.push(name);
  return Promise.resolve().then(fn).then(() => { passed++; console.log('  ok  ' + name); },
    (e) => { console.error('  FAIL ' + name + '\n       ' + (e && e.message)); process.exitCode = 1; });
}

// --- pure helpers -----------------------------------------------------------

function pureTests() {
  return Promise.all([
    ok('parse keeps the existing DG, type and hours format', () => {
      const p = intake.parse('DG-471 SERVICE 32826h oil filter fuel filter done');
      assert.strictEqual(p.dg, 'DG-471');
      assert.strictEqual(p.type, 'service');
      assert.strictEqual(p.hours, 32826);
      assert.ok(p.oilFilter && p.fuelFilter);
    }),
    ok('safetyScan flags smoke and fuel leaks, not ordinary faults', () => {
      assert.ok(ai.safetyScan('thick smoke from the exhaust').includes('smoke'));
      assert.ok(ai.safetyScan('there is a fuel leak under the set').includes('fuel leak'));
      assert.deepStrictEqual(ai.safetyScan('not starting, low oil alarm'), []);
    }),
    ok('isTwilioHost only accepts Twilio hosts', () => {
      assert.ok(ai.isTwilioHost('https://api.twilio.com/2010-04-01/Accounts/AC1/Messages/ME1/Media/ME2'));
      assert.ok(ai.isTwilioHost('https://media.twiliocdn.com/x.ogg'));
      assert.ok(!ai.isTwilioHost('https://evil.example.com/x.ogg'));
      assert.ok(!ai.isTwilioHost('https://api.twilio.com.evil.example.com/x'));
      assert.ok(!ai.isTwilioHost('not a url'));
    }),
    ok('cleanAnalysis normalises a spoken DG number and clamps lists', () => {
      const a = ai.cleanAnalysis({
        dg: 'dg 874', language: 'Hindi', english_report: 'x', is_fault: true, category: 'Bogus',
        urgency: 'Huge', stop_work: false, safety_note: null, fault_summary: 'Low oil pressure',
        likely_causes: [{ cause: 'Low oil', check: 'Dipstick' }, { cause: '' }, { cause: 'A' }, { cause: 'B' }, { cause: 'C' }, { cause: 'D' }],
        first_steps: new Array(12).fill('step'), tools_or_parts: [], search_query: 'q', clarifying_question: null, reply_message: 'r',
      });
      assert.strictEqual(a.dg, 'DG-874');
      assert.strictEqual(a.category, 'Other');
      assert.strictEqual(a.urgency, 'Normal');
      assert.strictEqual(a.likely_causes.length, 4);
      assert.strictEqual(a.first_steps.length, 6);
    }),
    ok('findVideos without a YouTube key returns a search link only', async () => {
      const v = await ai.findVideos('Kirloskar 250 kVA low oil');
      assert.ok(v.searchUrl.startsWith('https://www.youtube.com/results?search_query='));
      assert.ok(v.searchUrl.includes('Kirloskar%20250%20kVA'));
      assert.deepStrictEqual(v.videos, []);
    }),
  ]);
}

// --- end-to-end through the real routes, with stub providers ----------------

function stubs(overrides) {
  const calls = { breakdownsAdd: [], transcribe: 0, analyse: 0 };
  const stub = Object.assign({
    downloadMedia: async () => ({ buffer: Buffer.from('audio'), type: 'audio/ogg' }),
    transcribe: async () => { calls.transcribe++; return { ok: true, text: 'DG 874 smoke coming from the exhaust, it is not starting' }; },
    analyse: async ({ dg }) => {
      calls.analyse++;
      return {
        ok: true,
        result: ai.cleanAnalysis({
          dg: dg || 'DG-874', language: 'English', english_report: 'Smoke from exhaust, not starting.', is_fault: true,
          category: 'Mechanical', urgency: 'High', stop_work: false, safety_note: null, fault_summary: 'Starter or fuel fault with exhaust smoke.',
          likely_causes: [{ cause: 'Fuel supply', check: 'Check fuel lift pump and filters' }],
          first_steps: ['Do not run the set', 'Check fuel level'], tools_or_parts: ['Torch'], search_query: 'generator smoke not starting fix',
          clarifying_question: null, reply_message: 'Please check fuel.',
        }),
      };
    },
    findVideos: async (q) => ({ searchUrl: 'https://www.youtube.com/results?search_query=' + encodeURIComponent(q), videos: [{ title: 'T', channel: 'C', url: 'https://www.youtube.com/watch?v=abc' }] }),
    safetyScan: ai.safetyScan,
  }, overrides || {});
  return { stub, calls };
}

function startApp(stub) {
  intake._setAi(stub);
  const app = express();
  app.use(express.json());
  const breakdownsStub = {
    add: (rec) => { breakdownsStub.calls.push(rec); return { id: 'BDTEST' }; },
    getAll: () => [{ dg: 'DG-874', reportedAt: '2026-11-02T08:00:00Z', status: 'Resolved', symptom: 'Hard start', category: 'Fuel', notes: 'old', cause: 'Blocked fuel filter' }],
    calls: [],
  };
  const directory = { getMap: () => ({ 'DG-874': { dg: 'DG-874', brand: 'Kirloskar', kva: 250, serial: 'S1', location: 'Yard', customer: 'Private Co' } }) };
  const fleetProtect = (req, res, next) => next();
  intake.register(app, { fleetProtect, serviceLog: { logService: () => ({ id: 'SVC' }) }, breakdowns: breakdownsStub, directory });
  return { app, breakdownsStub };
}

function listen(app) {
  return new Promise((resolve) => {
    const srv = app.listen(0, '127.0.0.1', () => resolve(srv));
  });
}

async function waitFor(base, id, pred) {
  for (let i = 0; i < 100; i++) {
    const r = await fetch(base + '/api/whatsapp/inbox', { headers: { Authorization: 'Bearer x' } });
    const j = await r.json();
    const it = j.items.find((x) => x.id === id);
    if (it && pred(it)) return it;
    await new Promise((res) => setTimeout(res, 20));
  }
  throw new Error('timed out waiting for ' + id);
}

async function inbound(base, fields) {
  const body = new URLSearchParams(fields);
  const r = await fetch(base + '/api/whatsapp/inbound', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'x-webhook-token': 'test-token' },
    body,
  });
  return { status: r.status, body: await r.json() };
}

async function e2eTests() {
  await ok('voice note is transcribed, analysed with a STOP flag, and stored for staff', async () => {
    const { stub, calls } = stubs();
    const { app } = startApp(stub);
    const srv = await listen(app);
    const base = 'http://127.0.0.1:' + srv.address().port;
    try {
      const r = await inbound(base, {
        From: 'whatsapp:+971551234567', NumMedia: '1',
        MediaUrl0: 'https://api.twilio.com/2010-04-01/Accounts/AC/Messages/MM/Media/ME',
        MediaContentType0: 'audio/ogg', MessageSid: 'SM-voice-1',
      });
      assert.strictEqual(r.status, 200);
      const it = await waitFor(base, r.body.id, (x) => x.processing === 'done');
      assert.strictEqual(calls.transcribe, 1);
      assert.strictEqual(it.text, 'DG 874 smoke coming from the exhaust, it is not starting');
      assert.strictEqual(it.parsed.dg, 'DG-874');
      assert.strictEqual(it.parsed.type, 'breakdown');
      assert.strictEqual(it.analysis.stop.active, true, 'smoke must set the stop flag even if the model did not');
      assert.ok(it.analysis.stop.reasons.includes('smoke'));
      assert.strictEqual(it.analysis.urgency, 'Critical');
      assert.ok(it.analysis.reply_message.startsWith('STOP:'), 'reply starts with the stop line');
      assert.strictEqual(it.analysis.videos[0].url, 'https://www.youtube.com/watch?v=abc');
      assert.strictEqual(it.status, 'pending', 'nothing is approved automatically');
    } finally { srv.close(); }
  });

  await ok('approve saves a Critical breakdown with the analysis summary', async () => {
    const { stub } = stubs();
    const { app, breakdownsStub } = startApp(stub);
    const srv = await listen(app);
    const base = 'http://127.0.0.1:' + srv.address().port;
    try {
      const r = await inbound(base, { From: 'whatsapp:+971551234567', NumMedia: '1', MediaUrl0: 'https://api.twilio.com/x', MediaContentType0: 'audio/ogg', MessageSid: 'SM-voice-2' });
      const it = await waitFor(base, r.body.id, (x) => x.processing === 'done');
      const ap = await fetch(base + '/api/whatsapp/inbox/' + it.id + '/approve', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dg: 'DG-874', type: 'breakdown', hours: null, oil: false, oilFilter: false, fuelFilter: false, airFilter: false }),
      });
      assert.strictEqual(ap.status, 200, await ap.clone().text());
      assert.strictEqual(breakdownsStub.calls.length, 1);
      assert.strictEqual(breakdownsStub.calls[0].priority, 'Critical');
      assert.strictEqual(breakdownsStub.calls[0].symptom, 'Starter or fuel fault with exhaust smoke.');
      assert.strictEqual(breakdownsStub.calls[0].category, 'Mechanical');
    } finally { srv.close(); }
  });

  await ok('a failed transcription is recorded, the report is still kept, and analysis can be retried', async () => {
    let fail = true;
    const { stub } = stubs({
      transcribe: async () => (fail ? { ok: false, message: 'Voice transcription is not set up (OPENAI_API_KEY is not set)' } : { ok: true, text: 'DG 874 not starting, low oil alarm' }),
    });
    const { app } = startApp(stub);
    const srv = await listen(app);
    const base = 'http://127.0.0.1:' + srv.address().port;
    try {
      const r = await inbound(base, { From: 'whatsapp:+971551234567', NumMedia: '1', MediaUrl0: 'https://api.twilio.com/x', MediaContentType0: 'audio/ogg', MessageSid: 'SM-voice-3' });
      const it = await waitFor(base, r.body.id, (x) => x.processing === 'failed');
      assert.ok(/OPENAI_API_KEY/.test(it.processError));
      assert.strictEqual(it.status, 'pending');
      fail = false;
      const re = await fetch(base + '/api/whatsapp/inbox/' + it.id + '/reanalyse', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
      assert.strictEqual(re.status, 202);
      const done = await waitFor(base, it.id, (x) => x.processing === 'done');
      assert.strictEqual(done.processError, null);
      assert.strictEqual(done.parsed.dg, 'DG-874');
    } finally { srv.close(); }
  });

  await ok('a text breakdown gets an analysis; an ordinary note does not', async () => {
    const { stub, calls } = stubs();
    const { app } = startApp(stub);
    const srv = await listen(app);
    const base = 'http://127.0.0.1:' + srv.address().port;
    try {
      const a = await inbound(base, { From: 'whatsapp:+971551234567', Body: 'DG-874 breakdown not starting', MessageSid: 'SM-text-1' });
      await waitFor(base, a.body.id, (x) => x.processing === 'done');
      const before = calls.analyse;
      const b = await inbound(base, { From: 'whatsapp:+971551234567', Body: 'DG-874 filters changed on the shelf', MessageSid: 'SM-text-2' });
      assert.strictEqual(b.body.id && typeof b.body.id, 'string');
      await new Promise((res) => setTimeout(res, 50));
      assert.strictEqual(calls.analyse, before, 'ordinary note must not be analysed');
    } finally { srv.close(); }
  });

  await ok('sending a reply without Twilio configured says so and marks it not sent', async () => {
    const { stub } = stubs();
    const { app } = startApp(stub);
    const srv = await listen(app);
    const base = 'http://127.0.0.1:' + srv.address().port;
    try {
      const r = await inbound(base, { From: 'whatsapp:+971551234567', NumMedia: '1', MediaUrl0: 'https://api.twilio.com/x', MediaContentType0: 'audio/ogg', MessageSid: 'SM-voice-4' });
      const it = await waitFor(base, r.body.id, (x) => x.processing === 'done');
      const s = await fetch(base + '/api/whatsapp/inbox/' + it.id + '/send-reply', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
      assert.strictEqual(s.status, 503);
      const after = await waitFor(base, it.id, (x) => !!x.replySent);
      assert.strictEqual(after.replySent.ok, false);
    } finally { srv.close(); }
  });

  await ok('webhook still refuses numbers that are not allowed technicians', async () => {
    const { stub } = stubs();
    const { app } = startApp(stub);
    const srv = await listen(app);
    const base = 'http://127.0.0.1:' + srv.address().port;
    try {
      const r = await inbound(base, { From: 'whatsapp:+971500000000', Body: 'DG-1 service', MessageSid: 'SM-x' });
      assert.strictEqual(r.status, 403);
    } finally { srv.close(); }
  });
}

(async () => {
  console.log('WhatsApp technician AI pipeline');
  await pureTests();
  await e2eTests();
  console.log('\n' + passed + ' of ' + results.length + ' passed');
  // The test server closes each app; make sure the process exits.
  setTimeout(() => process.exit(process.exitCode || 0), 50);
})();
