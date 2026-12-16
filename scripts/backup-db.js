#!/usr/bin/env node
'use strict';

// Daily backup of ALL portal data: the SQLite database plus every JSON data
// store (services, costs, income, hire, assets, shifts, spares, and so on).
//
// Each run writes one folder, BACKUP_DIR/<timestamp>/, containing:
//   - deluxe.db           a consistent copy of the SQLite database (online backup API,
//                         safe while the server is running - a plain file copy of a
//                         WAL database is not)
//   - *.json              a copy of each JSON data file in the data folder
// Folders older than BACKUP_RETENTION_DAYS (default 30) are deleted.
//
// Default location: a "backups" folder next to the database (so it lives on the
// same persistent disk). Set BACKUP_DIR to put it somewhere else.
//
// Run manually:           npm run backup
// Or enable the daily job: ENABLE_DAILY_BACKUP=true (see server.js)

const path = require('path');
const fs = require('fs');
const Database = require('better-sqlite3');

const DB_PATH = process.env.DB_PATH || path.join(__dirname, '..', 'data', 'deluxe.db');
const DATA_DIR = path.dirname(DB_PATH);
const BACKUP_DIR = process.env.BACKUP_DIR || path.join(DATA_DIR, 'backups');
const RETENTION_DAYS = parseInt(process.env.BACKUP_RETENTION_DAYS || '30', 10);

async function runBackup() {
  if (!fs.existsSync(DB_PATH)) {
    throw new Error('Database not found at ' + DB_PATH);
  }
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const dest = path.join(BACKUP_DIR, stamp);
  fs.mkdirSync(dest, { recursive: true });

  // 1. Database (online backup, consistent even while the server writes).
  const db = new Database(DB_PATH, { readonly: true });
  try {
    await db.backup(path.join(dest, 'deluxe.db'));
  } finally {
    db.close();
  }

  // 2. Every JSON data file in the data folder (small files; copied as-is).
  let jsonCount = 0;
  for (const file of fs.readdirSync(DATA_DIR)) {
    if (!file.endsWith('.json')) continue;
    const full = path.join(DATA_DIR, file);
    if (!fs.statSync(full).isFile()) continue;
    fs.copyFileSync(full, path.join(dest, file));
    jsonCount += 1;
  }

  console.log('Backup written to ' + dest + ' (database + ' + jsonCount + ' data files)');
  pruneOld();
  return dest;
}

function pruneOld() {
  if (!fs.existsSync(BACKUP_DIR)) return;
  const cutoff = Date.now() - RETENTION_DAYS * 24 * 60 * 60 * 1000;
  for (const name of fs.readdirSync(BACKUP_DIR)) {
    const full = path.join(BACKUP_DIR, name);
    const st = fs.statSync(full);
    // Current format: one folder per run. Older single-file copies (deluxe-*.db) are pruned too.
    if (st.mtimeMs >= cutoff) continue;
    fs.rmSync(full, { recursive: true, force: true });
    console.log('Pruned old backup ' + name);
  }
}

// Auto-run only when invoked directly (node scripts/backup-db.js), not when
// required by the in-process scheduler in server.js.
if (require.main === module) {
  runBackup().catch((err) => {
    console.error('Backup failed:', err.message);
    process.exit(1);
  });
}

module.exports = { runBackup };
