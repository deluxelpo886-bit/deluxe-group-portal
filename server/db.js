/* Deluxe Fleet & Operations Portal — © 2026 Deluxe Heavy Equipment Rental L.L.C & Deluxe Energy Solutions L.L.C. All rights reserved. Proprietary & confidential. */
const path = require('path');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const Database = require('better-sqlite3');

const DB_PATH = process.env.DB_PATH || path.join(__dirname, '..', 'data', 'deluxe.db');

// Ensure data directory exists
const fs = require('fs');
const dataDir = path.dirname(DB_PATH);
if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });

const db = new Database(DB_PATH);
db.pragma('journal_mode = WAL');

// ---- Schema ----
db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    username TEXT PRIMARY KEY,
    password_hash TEXT NOT NULL,
    is_admin INTEGER NOT NULL DEFAULT 0,
    created_at TEXT DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS company_state (
    company TEXT PRIMARY KEY,
    data TEXT NOT NULL,
    updated_at TEXT DEFAULT (datetime('now')),
    updated_by TEXT,
    rev INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS activity_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    company TEXT NOT NULL,
    username TEXT NOT NULL,
    action TEXT NOT NULL,
    at TEXT DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS alert_status (
    company TEXT PRIMARY KEY,
    last_sent_at TEXT,
    last_count INTEGER,
    last_email TEXT,
    last_whatsapp TEXT
  );

  CREATE TABLE IF NOT EXISTS secure_settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    updated_at TEXT DEFAULT (datetime('now'))
  );
`);

// Migration: add the `rev` version column to pre-existing company_state tables.
const hasRev = db.prepare("PRAGMA table_info(company_state)").all().some(function (c) { return c.name === 'rev'; });
if (!hasRev) {
  db.exec('ALTER TABLE company_state ADD COLUMN rev INTEGER NOT NULL DEFAULT 0');
}

// Migration: add the `is_admin` column to pre-existing users tables.
const hasIsAdmin = db.prepare("PRAGMA table_info(users)").all().some(function (c) { return c.name === 'is_admin'; });
if (!hasIsAdmin) {
  db.exec('ALTER TABLE users ADD COLUMN is_admin INTEGER NOT NULL DEFAULT 0');
}

// ---- Seed default admin user (matches the original app's hardcoded login) ----
function seedDefaultUser() {
  const existing = db.prepare('SELECT username FROM users WHERE username = ?').get('deluxelpoadmin');
  if (!existing) {
    const hash = bcrypt.hashSync('Deluxe@123', 10);
    db.prepare('INSERT INTO users (username, password_hash, is_admin) VALUES (?, ?, 1)').run('deluxelpoadmin', hash);
    console.log('Seeded default user: deluxelpoadmin (password: Deluxe@123 - CHANGE THIS after first login)');
  } else {
    // Ensure the original admin keeps admin rights after the is_admin migration.
    db.prepare('UPDATE users SET is_admin = 1 WHERE username = ?').run('deluxelpoadmin');
  }
}
seedDefaultUser();

// ---- Seed the Operations admin login ----
// The password is NEVER stored in plain text here - only a one-way bcrypt hash,
// so the repo cannot reveal it. Set an OPS_PASSWORD environment variable to
// rotate the password (applied on the next restart) without touching code.
function seedOperationsUser() {
  const envPw = process.env.OPS_PASSWORD;
  const existing = db.prepare('SELECT username FROM users WHERE username = ?').get('operations');
  if (!existing) {
    const hash = envPw ? bcrypt.hashSync(envPw, 10)
      : '$2a$10$SSHnH3W/oCyLUl4ERhrdPeVltD7iahKgQMpNT6aB77MvtamdlXAoa';
    db.prepare('INSERT INTO users (username, password_hash, is_admin) VALUES (?, ?, 1)').run('operations', hash);
    console.log('Seeded Operations admin login: operations');
  } else if (envPw) {
    db.prepare('UPDATE users SET password_hash = ?, is_admin = 1 WHERE username = ?')
      .run(bcrypt.hashSync(envPw, 10), 'operations');
  }
}
seedOperationsUser();

// ---- User helpers ----
function findUser(username) {
  return db.prepare('SELECT * FROM users WHERE username = ?').get(username);
}
function updateUserPassword(username, newPassword) {
  const hash = bcrypt.hashSync(newPassword, 10);
  db.prepare('UPDATE users SET password_hash = ? WHERE username = ?').run(hash, username);
}
function listUsers() {
  return db.prepare('SELECT username, is_admin, created_at FROM users ORDER BY username').all();
}
function createUser(username, password, isAdmin) {
  const hash = bcrypt.hashSync(password, 10);
  db.prepare('INSERT INTO users (username, password_hash, is_admin) VALUES (?, ?, ?)')
    .run(username, hash, isAdmin ? 1 : 0);
}
function deleteUser(username) {
  db.prepare('DELETE FROM users WHERE username = ?').run(username);
}
function countAdmins() {
  return db.prepare('SELECT COUNT(*) AS n FROM users WHERE is_admin = 1').get().n;
}

// ---- Company state helpers ----
function getState(company) {
  const row = db.prepare('SELECT data, updated_at, updated_by, rev FROM company_state WHERE company = ?').get(company);
  if (!row) return null;
  return { data: JSON.parse(row.data), updated_at: row.updated_at, updated_by: row.updated_by, rev: row.rev };
}
// Optimistic concurrency: if expectedRev is provided and doesn't match the
// stored rev, the save is rejected as a conflict so the caller can re-sync
// instead of silently overwriting another device's changes. better-sqlite3 is
// synchronous, so the read-check-write below runs without interleaving.
function saveState(company, dataObj, username, expectedRev) {
  const json = JSON.stringify(dataObj);
  const existing = db.prepare('SELECT rev FROM company_state WHERE company = ?').get(company);
  if (existing) {
    if (expectedRev !== undefined && expectedRev !== null && Number(expectedRev) !== existing.rev) {
      return { conflict: true, currentRev: existing.rev };
    }
    const newRev = existing.rev + 1;
    db.prepare("UPDATE company_state SET data = ?, updated_at = datetime('now'), updated_by = ?, rev = ? WHERE company = ?")
      .run(json, username, newRev, company);
  } else {
    db.prepare("INSERT INTO company_state (company, data, updated_at, updated_by, rev) VALUES (?, ?, datetime('now'), ?, 1)")
      .run(company, json, username);
  }
  const row = db.prepare('SELECT updated_at, rev FROM company_state WHERE company = ?').get(company);
  return { updated_at: row.updated_at, rev: row.rev };
}
function logActivity(company, username, action) {
  db.prepare('INSERT INTO activity_log (company, username, action) VALUES (?, ?, ?)').run(company, username, action);
}
function getActivity(company, limit) {
  return db.prepare('SELECT username, action, at FROM activity_log WHERE company = ? ORDER BY id DESC LIMIT ?')
    .all(company, limit || 50);
}

// ---- Last alert-send status (for the dashboard indicator) ----
function recordAlertSent(company, count, email, whatsapp) {
  db.prepare(
    "INSERT INTO alert_status (company, last_sent_at, last_count, last_email, last_whatsapp) " +
    "VALUES (?, datetime('now'), ?, ?, ?) " +
    "ON CONFLICT(company) DO UPDATE SET last_sent_at = datetime('now'), " +
    "last_count = excluded.last_count, last_email = excluded.last_email, last_whatsapp = excluded.last_whatsapp"
  ).run(company, count, email, whatsapp);
}
function getAlertStatus(company) {
  return db.prepare('SELECT last_sent_at, last_count, last_email, last_whatsapp FROM alert_status WHERE company = ?').get(company) || null;
}

// ---- Secure settings (encrypted at rest) ----
// Small key/value store for third-party credentials the portal needs at runtime
// (e.g. the Oversee tracking login), so they can be entered from the portal UI
// without a redeploy and never appear in the repo. Values are AES-256-GCM
// encrypted with a key derived from SETTINGS_KEY (falls back to a stable
// per-install value). The DB file lives on the server's private disk, not the
// repo, so even the ciphertext is never shipped in source control.
// Derive the encryption key from a STABLE source so stored secrets survive
// restarts/redeploys: prefer an explicit SETTINGS_KEY, else the always-set
// FLEET_SECRET (used for auth), else a fixed fallback. (Earlier this depended on
// DB_PATH, which could vary between deploys and silently invalidate secrets.)
const SKEY = crypto.createHash('sha256')
  .update(process.env.SETTINGS_KEY || process.env.FLEET_SECRET || 'deluxe-secure-settings-v1')
  .digest();
function encSecret(plain) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', SKEY, iv);
  const enc = Buffer.concat([c.update(String(plain), 'utf8'), c.final()]);
  return 'g:' + Buffer.concat([iv, c.getAuthTag(), enc]).toString('base64');
}
function decSecret(stored) {
  try {
    if (!stored) return null;
    if (stored.slice(0, 2) === 'g:') {
      const raw = Buffer.from(stored.slice(2), 'base64');
      const iv = raw.subarray(0, 12), tag = raw.subarray(12, 28), enc = raw.subarray(28);
      const d = crypto.createDecipheriv('aes-256-gcm', SKEY, iv);
      d.setAuthTag(tag);
      return Buffer.concat([d.update(enc), d.final()]).toString('utf8');
    }
    return stored;
  } catch (_) { return null; }
}
function setSecret(key, value) {
  db.prepare("INSERT INTO secure_settings (key, value, updated_at) VALUES (?, ?, datetime('now')) "
    + 'ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime(\'now\')')
    .run(key, encSecret(value));
}
function getSecret(key) {
  const row = db.prepare('SELECT value FROM secure_settings WHERE key = ?').get(key);
  return row ? decSecret(row.value) : null;
}
function hasSecret(key) {
  return !!db.prepare('SELECT 1 FROM secure_settings WHERE key = ?').get(key);
}
function deleteSecret(key) {
  db.prepare('DELETE FROM secure_settings WHERE key = ?').run(key);
}

module.exports = {
  db, findUser, updateUserPassword, listUsers, createUser, deleteUser, countAdmins,
  getState, saveState, logActivity, getActivity, recordAlertSent, getAlertStatus,
  setSecret, getSecret, hasSecret, deleteSecret
};
