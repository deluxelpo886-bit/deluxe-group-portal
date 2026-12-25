/* Deluxe Fleet & Operations Portal — © 2026 Deluxe Heavy Equipment Rental L.L.C & Deluxe Energy Solutions L.L.C. All rights reserved. Proprietary & confidential. */
'use strict';
// Tests for company email follow-ups. Uses a stub mailer, so no mail server is needed:
//   node scripts/test-followups.js
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

process.env.DB_PATH = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'fu-test-')), 'deluxe.db');
const fu = require('../server/followups');

let passed = 0;
const names = [];
async function ok(name, fn) {
  names.push(name);
  try { await fn(); passed++; console.log('  ok  ' + name); }
  catch (e) { process.exitCode = 1; console.error('  FAIL ' + name + '\n       ' + (e && e.message)); }
}

const NOW = new Date('2026-12-25T06:00:00Z'); // 10:00 in Dubai
const sendOk = async (o) => ({ ok: true, id: 'M1', to: o.to });
const sendFail = async () => ({ ok: false, message: 'mailbox unavailable' });
const notConfigured = async () => ({ ok: false, configured: false, message: 'Email (SMTP) is not configured' });

async function main() {
  console.log('Company email follow-ups');

  await ok('add needs a name and a valid email when one is given', () => {
    assert.throws(() => fu.add({ name: '' }, NOW), /Name is required/);
    assert.throws(() => fu.add({ name: 'A', email: 'not-an-email' }, NOW), /does not look right/);
    const it = fu.add({ name: 'Trojan Ops', email: 'Ops@Trojan.ae', kind: 'customer', topic: 'hire of DG-841' }, NOW);
    assert.strictEqual(it.email, 'ops@trojan.ae', 'emails are stored lower case');
    assert.strictEqual(it.nextDue, fu.today(NOW), 'first due today by default');
  });

  await ok('due list: overdue and due today come first; done items are hidden', () => {
    const late = fu.add({ name: 'Late', email: 'late@x.ae', nextDue: '2026-12-20' }, NOW);
    const future = fu.add({ name: 'Future', email: 'f@x.ae', nextDue: '2027-02-01' }, NOW);
    const due = fu.list({ due: 'due' }, NOW).map((x) => x.name);
    assert.ok(due.includes('Late'));
    assert.ok(!due.includes('Future'));
    assert.strictEqual(fu.list({}, NOW)[0].name, 'Late', 'earliest due date first');
    fu.setStatus(future.id, 'done', NOW);
    assert.ok(!fu.list({}, NOW).some((x) => x.name === 'Future'), 'done items hidden from the open list');
    assert.ok(fu.list({ status: 'done' }, NOW).some((x) => x.name === 'Future'));
    fu.setStatus(future.id, 'open', NOW);
  });

  await ok('a successful send is logged and moves the due date on by the interval', async () => {
    const it = fu.add({ name: 'Vendor A', email: 'sales@vendor.ae', kind: 'vendor', intervalDays: 5 }, NOW);
    const r = await fu.send(it.id, { subject: 'Follow-up', body: 'Hello', by: 'Munna' }, sendOk, NOW);
    assert.strictEqual(r.ok, true);
    assert.strictEqual(r.follow.nextDue, fu.addDays(fu.today(NOW), 5));
    assert.strictEqual(r.follow.history[0].type, 'email');
    assert.strictEqual(r.follow.history[0].ok, true);
    assert.strictEqual(r.follow.history[0].to, 'sales@vendor.ae');
  });

  await ok('a failed send is logged as failed and does not move the due date', async () => {
    const it = fu.add({ name: 'Fail Co', email: 'x@fail.ae', nextDue: '2026-12-25' }, NOW);
    const r = await fu.send(it.id, { subject: 'S', body: 'B' }, sendFail, NOW);
    assert.strictEqual(r.ok, false);
    assert.strictEqual(r.follow.nextDue, '2026-12-25');
    assert.strictEqual(r.follow.history[0].ok, false);
    assert.match(r.follow.history[0].message, /mailbox/);
  });

  await ok('without SMTP settings the send says so, and nothing is marked as sent', async () => {
    const it = fu.add({ name: 'No Mail', email: 'n@x.ae', nextDue: '2026-12-25' }, NOW);
    const r = await fu.send(it.id, { subject: 'S', body: 'B' }, notConfigured, NOW);
    assert.strictEqual(r.ok, false);
    assert.strictEqual(r.configured, false);
    assert.strictEqual(r.follow.nextDue, '2026-12-25', 'due date unchanged');
    assert.strictEqual(r.follow.lastSentAt, '', 'nothing marked as sent');
    assert.strictEqual(r.follow.history[0].ok, false);
  });

  await ok('send refuses a missing email, empty subject or body, and done items', async () => {
    const noEmail = fu.add({ name: 'No Email' }, NOW);
    await assert.rejects(fu.send(noEmail.id, { subject: 'S', body: 'B' }, sendOk, NOW), /recipient email/);
    const it = fu.add({ name: 'Needs text', email: 'a@b.ae' }, NOW);
    await assert.rejects(fu.send(it.id, { subject: '', body: 'B' }, sendOk, NOW), /subject/);
    await assert.rejects(fu.send(it.id, { subject: 'S', body: '' }, sendOk, NOW), /message/);
    fu.setStatus(it.id, 'done', NOW);
    await assert.rejects(fu.send(it.id, { subject: 'S', body: 'B' }, sendOk, NOW), /marked done/);
  });

  await ok('notes are logged and can set the next date', () => {
    const it = fu.add({ name: 'Noted', email: 'n2@x.ae' }, NOW);
    const v = fu.note(it.id, { text: 'Called, they will reply Monday', nextDate: '2027-01-04', by: 'Munna' }, NOW);
    assert.strictEqual(v.nextDue, '2027-01-04');
    assert.strictEqual(v.history[0].type, 'note');
    assert.throws(() => fu.note(it.id, { text: '' }, NOW), /Write what was said/);
  });

  await ok('templates fill in the name, topic, sender and company', () => {
    const it = fu.add({ name: 'Ahmed', email: 'a@x.ae', topic: 'the DG-841 hire invoice', company: 'Energy' }, NOW);
    const t = fu.renderTemplate('reminder', it, 'Munna');
    assert.ok(t.subject.includes('DG-841 hire invoice'));
    assert.ok(t.body.startsWith('Dear Ahmed'));
    assert.ok(t.body.includes('Munna'));
    assert.ok(t.body.includes('Deluxe Energy Solutions L.L.C'));
    assert.throws(() => fu.renderTemplate('nope', it, 'x'), /Unknown template/);
  });

  await ok('remove deletes a follow-up', () => {
    const it = fu.add({ name: 'Temp', email: 't@x.ae' }, NOW);
    assert.ok(fu.remove(it.id));
    assert.strictEqual(fu.remove(it.id), false);
  });

  console.log('\n' + passed + ' of ' + names.length + ' passed');
  setTimeout(() => process.exit(process.exitCode || 0), 20);
}
main().catch((e) => { console.error(e); process.exit(1); });
