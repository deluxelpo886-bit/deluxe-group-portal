# Backups

The portal keeps its data in two kinds of files, in the folder that `DB_PATH`
points to (on Render: the persistent disk, e.g. `/var/data`):

- `deluxe.db` - the SQLite database (users, invoices, breakdowns, and more)
- `*.json` - one file per data store (services, costs, income, hire status,
  rentals, assets, shifts, spares, reminders, and more)

`scripts/backup-db.js` backs up **both**.

## What a backup contains

Each run writes one folder, named by its time:

```
<BACKUP_DIR>/2026-12-16T02-30-00-000Z/
    deluxe.db        consistent copy of the database (safe while the server runs)
    services.json    copy of each JSON data file
    costs.json
    ...
```

- The database is copied with SQLite's online backup, so it is consistent even
  while the portal is writing. Do not copy `deluxe.db` by hand while it is in use.
- Folders older than `BACKUP_RETENTION_DAYS` (default 30) are deleted on each run.

## Where backups are kept

By default: a `backups/` folder next to the database, so on Render it sits on
the persistent disk (`/var/data/backups`). Set `BACKUP_DIR` to use another
location.

A backup on the same disk protects against accidental changes and deletions. It
does **not** protect against losing the disk. For that, copy backups off the
server regularly (see below).

## Settings (environment variables)

| Variable                | Default                       | Purpose                                         |
| ----------------------- | ----------------------------- | ----------------------------------------------- |
| `DB_PATH`               | `data/deluxe.db`              | Database; its folder holds the JSON data files. |
| `BACKUP_DIR`            | `<DB_PATH folder>/backups`    | Where backup folders are written.               |
| `BACKUP_RETENTION_DAYS` | `30`                          | Delete backup folders older than this.          |
| `ENABLE_DAILY_BACKUP`   | (unset)                       | `true` runs a backup at startup, then every 24 h. |

## Recommended settings on Render

- `DB_PATH` = `/var/data/deluxe.db` (the persistent disk)
- `ENABLE_DAILY_BACKUP` = `true`
- `BACKUP_RETENTION_DAYS` = `30`

Check `/api/health`: `storagePersistent` must be `true`, and the path in `DB_PATH`
must be inside the disk's mount path.

## Running a backup by hand

```bash
npm run backup
```

## Copy backups off the server

Backups on the disk are lost if the disk is lost. Download the newest backup
folder regularly (for example weekly) to a computer or cloud storage that is
not on Render. This is a manual step until an off-server copy is set up.

## Restoring

Stop the portal, then copy the files from the chosen backup folder back into the
data folder (the one `DB_PATH` points to), overwriting the current files:

```bash
cp <BACKUP_DIR>/2026-12-16T02-30-00-000Z/deluxe.db     <DB folder>/deluxe.db
cp <BACKUP_DIR>/2026-12-16T02-30-00-000Z/*.json        <DB folder>/
```

Remove any `deluxe.db-wal` and `deluxe.db-shm` files in the data folder before
starting, so the restored database is not mixed with old write-ahead logs.
Then start the portal.
