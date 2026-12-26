# PASA-BUY — Backup, restore and migration recovery

**Applies to:** the SQLite pilot (`data/pasa-buy.sqlite`, WAL mode) and the automatic migration runner in `server/migrations.js`.

**Last verified:** 22 December 2026 on Windows, Node v24.15.0.

This runbook is written for the single-host pilot. No public deployment exists yet.

## Automatic daily backups

The running server (`npm.cmd start`) makes two copies each day, at startup or within an hour after midnight in Manila. Failed copies are tried again every hour.

| Copy | Where | Encrypted | Kept |
|---|---|---|---|
| First | `backups/daily/pasa-buy-DATE.sqlite` | No | Newest 14 |
| Second | `BACKUP_COPY_DIR` in `.env`, now the owner's OneDrive folder `PASA-BUY Backups` | Yes, AES-256-GCM | Newest 14 |

- **The key is in `data/backup-key.txt`. Save it in a password manager or on paper, away from this computer.** Without it, nobody can open the second copies if this computer is lost. Do not store it in the same OneDrive.
- Every admin screen shows the last backup times, and a warning if a copy failed or OneDrive is not running. The app cannot see whether OneDrive finished uploading; check the OneDrive icon or website sometimes.
- No backup is made while the server is off. Up to one day of bookings can be lost.
- `data/accounts.txt`, `data/backup-key.txt` and `.env` are not in the backups.
- The test servers in `qa/` never make backups of the live database.
- To use a USB drive instead, change `BACKUP_COPY_DIR` and restart the server. You may upload the `.enc` files to another cloud service by hand.

### Deleted personal details

Customer details removed after 90 days, and deleted accounts, stay in older backups until those are replaced (the newest 14 daily copies are kept).

- Backups made by hand directly in `backups/` are never removed automatically. Delete old ones yourself when you no longer need them.
- After restoring a backup, delete again every account that was deleted after that backup. Old booking details are removed again when the server starts.

Make today's backup again now:

```powershell
npm.cmd run backup
```

Open a second copy, for example on a new computer. The last value is the key file; leave it out to use `data/backup-key.txt`:

```powershell
npm.cmd run backup:open -- "C:/path/pasa-buy-DATE.sqlite.enc" "restored.sqlite" "C:/path/backup-key.txt"
```

Then follow section 3 with the new file, and delete any extra copy: it holds personal details that are no longer encrypted.

If the app says the backup key is missing, put the saved key back. The app does not make a new key while older copies exist. If the key is truly lost, move the old `.enc` files out of the folder and a new key is made; the old files can never be opened.

## Test a restore

Do this once before the trial, and again every few months. Run it in PowerShell in the project folder. It opens the newest encrypted copy in a temporary folder, upgrades it as a real start would, counts the records and deletes it. The live database is not opened or changed.

```powershell
@'
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { backupOptions, decrypt, readKey } from './server/backup.js';
import { openDatabase } from './server/db.js';

const { copyDir, keyFile } = backupOptions();
const name = readdirSync(copyDir).filter(f => f.endsWith('.sqlite.enc')).sort().at(-1);
const folder = mkdtempSync(join(tmpdir(), 'pasa-restore-'));
try {
  const file = join(folder, 'test.sqlite');
  writeFileSync(file, decrypt(readFileSync(join(copyDir, name)), readKey(keyFile)));
  const db = await openDatabase(file);
  const count = table => db.prepare('SELECT count(*) AS n FROM ' + table).get().n;
  console.log('Backup:', name);
  console.log('Integrity:', db.prepare('PRAGMA integrity_check').get().integrity_check);
  console.log('Database version:', db.prepare('SELECT max(id) AS id FROM schema_migrations').get().id);
  console.log('Accounts:', count('users'), 'Bookings:', count('requests'), 'Remittances:', count('remittances'));
  db.close();
  console.log('RESTORE TEST PASSED');
} finally { rmSync(folder, { recursive: true, force: true }); }
'@ | node --env-file-if-exists=.env --input-type=module -
```

It must end with `RESTORE TEST PASSED`, and the number of bookings must look right. To prove that your **saved** key works, compare it with the text in `data/backup-key.txt`: all 64 characters must be the same.

The commands were rehearsed on 26 December 2026 with invented data. The owner's real copy has not been tested yet.

## Error log

Server errors go to `data/errors.log`, one per line, with time, route, booking ID, message and code location. Request bodies, web addresses and users are never written, and quoted text, emails and long numbers in messages are hidden. At 1 MB the file becomes `errors.log.old`. Admins see the last 24 hours in the dashboard.

---

## 1. What to protect

| Item | Location | Notes |
|---|---|---|
| Application database | `data/pasa-buy.sqlite` (+ `-wal`, `-shm` while running) | Users, hashed passwords, sessions, config (settings, menu, zones), quotes, orders and audit events. |
| Staff credentials | `data/accounts.txt` | Plaintext passwords generated on first start of an empty database. Store them in a password manager; never commit, copy into tickets, or leave in shared backups. |
| Environment configuration | `.env*` (if any) | None currently required beyond `HOST` and `PORT`. Never commit. |
| Source code | Git repository on branch `main` | Tags/commits identify the application version. Backups are ignored by Git. |

`data/`, `backups/`, `.superpowers/` and `*.sqlite*` are git-ignored. Never `git add` a database, backup or credentials file.

Do **not** copy only `pasa-buy.sqlite` while the server is running: recent committed transactions can still live in `pasa-buy.sqlite-wal`. Use the online backup procedure below, which reads the database through SQLite and includes WAL content.

---

## 2. Manual online backup, for example before an upgrade (safe while the app is running)

SQLite's `VACUUM INTO` writes a consistent, compacted single-file copy of the live database, including uncheckpointed WAL data. It refuses to overwrite an existing file. Run this from the project folder in PowerShell:

```powershell
@'
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';

mkdirSync('backups', { recursive: true });
const source = 'data/pasa-buy.sqlite';
const target = 'backups/pasa-buy-' + new Date().toISOString().replace(/[:.]/g, '-') + '.sqlite';
const db = new DatabaseSync(source, { readOnly: true });
db.exec("VACUUM INTO '" + target.replaceAll("'", "''") + "'");
db.close();
console.log('Backup written: ' + target);
'@ | node --input-type=module -
```

Verify the backup before trusting it (replace the path with the one printed above):

```powershell
@'
import { DatabaseSync } from 'node:sqlite';

const path = 'backups/pasa-buy-REPLACE-WITH-FILENAME.sqlite';
const db = new DatabaseSync(path, { readOnly: true });
const count = table => db.prepare('SELECT COUNT(*) c FROM ' + table).get().c;
console.log('integrity', db.prepare('PRAGMA integrity_check').get().integrity_check);
console.log('tables', db.prepare("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name").all().map(r => r.name).join(', '));
console.log('users', count('users'), 'orders', count('orders'), 'config', count('config'));
if (db.prepare("SELECT COUNT(*) c FROM sqlite_master WHERE name='schema_migrations'").get().c) {
  console.log('migrations', db.prepare('SELECT id FROM schema_migrations ORDER BY id').all().map(r => r.id).join(', '));
}
db.close();
'@ | node --input-type=module -
```

Record the expected row counts, copy the backup off the machine (encrypted storage because it contains names, phones and addresses), restrict access, and keep several generations. A backup on the same disk is not disaster protection. Do not include `accounts.txt` in shared storage.

### When to take a backup

- Before every application upgrade or server restart that deploys new code with pending migrations.
- Before any manual data correction.
- Daily backups are automatic; see the top of this document.

---

## 3. Restore procedure

1. **Stop the app** (`Ctrl+C` in the server terminal) so no process is writing. Confirm no `node server/index.js` or `node qa/serve.mjs` process is still using the database.
2. **Keep the failed/current data for diagnosis.** Move `data/pasa-buy.sqlite`, `data/pasa-buy.sqlite-wal` and `data/pasa-buy.sqlite-shm` (if present) into a separate folder such as `backups/failed-<timestamp>/`. Do not delete them before confirming recovery.
3. **Verify the chosen backup** with the verification command in section 2 (`integrity ok`).
4. **Copy the backup file** to `data/pasa-buy.sqlite`. Do not copy old `-wal` or `-shm` files next to it; SQLite rebuilds them. For example:
   ```powershell
   Copy-Item 'backups/pasa-buy-REPLACE-WITH-FILENAME.sqlite' 'data/pasa-buy.sqlite'
   ```
5. **Start the app** (`npm.cmd start`). Pending migrations run automatically before the server accepts requests.
6. **Verify:** the startup log prints the listening address; sign in as admin; check orders, settings and the migration list:
   ```powershell
   @'
   import { DatabaseSync } from 'node:sqlite';
   const db = new DatabaseSync('data/pasa-buy.sqlite', { readOnly: true });
   console.log('integrity', db.prepare('PRAGMA integrity_check').get().integrity_check);
   console.log('migrations', db.prepare('SELECT id, name FROM schema_migrations ORDER BY id').all());
   db.close();
   '@ | node --input-type=module -
   ```
7. **Credentials:** restoring an older database restores the password hashes that existed at that time. `data/accounts.txt` is never recreated while any user row exists, so use the staff passwords that were valid when the backup was taken (from your password manager, or from a copy of `accounts.txt` from that time). If no staff password is known, the operator must reset credentials deliberately; that is outside this runbook.
8. **Rehearse restores periodically** on a copy, never on the live database while staff are using it. A restore of the pre-migration backup was rehearsed in a temporary directory on 20 December 2026: opening it with the current server code applied the pending migrations and preserved all rows.

---

## 4. How migrations behave on startup

- `server/migrations.js` holds an ordered, append-only list of migrations. Each has a positive integer `id`, a unique `name`, optional preflight `before(db)` checks and `sql`.
- Applied migrations are recorded in `schema_migrations(id, name, checksum, appliedAt)`. The checksum is SHA-256 over the id, name and normalized SQL.
- Every pending migration runs in its own `BEGIN IMMEDIATE ... COMMIT` transaction together with its history row. If any statement fails, the whole migration rolls back and is not recorded; the process closes the database and refuses to start with `Migration <id> (<name>) failed and was rolled back: <reason>`.
- Already-applied migrations are skipped. Running the app again is a no-op. Two processes starting together serialize on the write lock and re-check the history row inside the transaction.
- If an applied migration's SQL or name no longer matches its stored checksum, or the database has a migration id the code does not define, startup fails with a clear error. Down-migrations are not supported; restore from backup instead of editing `schema_migrations`.
- Never edit, reorder or delete a migration that has shipped. Add a new migration with the next id.
- Fresh databases and legacy databases without `schema_migrations` both work: migration 1 uses `CREATE ... IF NOT EXISTS` to adopt existing pilot tables, then migration 2 enforces the rider rule, migration 3 adds the `requests` table and indexes, and migration 4 adds chat messages, receipt photos and remittances, migration 5 sets the platform share to 25%, migration 6 adds the `failed` status to the active-booking indexes, failure photos, cash paid to riders and the booking limits, migration 7 adds blocked accounts and password reset codes, migration 8 adds the one-time numbers of finished actions, migration 9 adds alerts, phones that receive them, riders online and read chat messages, and migration 10 adds problem reports and the service settings (pause, hours, support contact). The key that signs alerts is in the `config` table, so it is in every backup. If it is lost, each person must turn alerts on again.

### Migration 2 conflict: duplicate active deliveries

Migration 2 adds the unique partial index `one_active_trip` (one unfinished order per rider). If an old database already has a rider holding more than one unfinished order, the preflight check refuses to guess and reports the rider and order IDs, for example:

```
Migration 2 (one active trip per rider) failed and was rolled back: Cannot enforce one active delivery per rider while these riders hold duplicate active orders: <riderId> (2 active orders: <orderA>, <orderB>). Cancel or complete the extra orders, then start the app again.
```

In that case:

1. Migration 1 remains recorded; migration 2 left no index and no history row. All business data is unchanged.
2. Resolve the duplicates explicitly with the business owner (cancel or complete the extra order). Do not edit `schema_migrations`.
3. Start the app again; only pending migrations run (for example migrations 2 and 3 on an old pilot database). Verify `one_active_trip` exists and `schema_migrations` lists all migration ids defined by the code.
4. If the data cannot be reconciled, restore the pre-upgrade backup (section 3) and investigate on a copy.

---

## 5. Verified in this repository

| Check | Result |
|---|---|
| `VACUUM INTO` from a read-only connection on a WAL database with uncheckpointed writes | Pass — backup contained all rows, `integrity_check` = `ok` |
| Online backup of `data/pasa-buy.sqlite` before the migration upgrade | Pass — `backups/pasa-buy-2026-12-20T06-53-54-731Z.sqlite` (local, git-ignored) had 2 users, 0 orders, integrity ok |
| Opening the pre-migration backup copy with `openDatabase` | Pass — migrations applied, 2 users, 3 config rows, integrity ok |
| Automatic upgrade of live `data/pasa-buy.sqlite` and QA `pilot.sqlite` on restart | Pass — migrations recorded, indexes present, row counts preserved (see handoff for each increment) |
| Automated migration tests (`test/migrations.test.js`) | 7/7 pass after migration 3 |

## 6. Current limitations

- Daily copies only: no point-in-time recovery, and no backup while the server is off.
- Copies on this computer are not encrypted.
- The app cannot confirm that OneDrive finished uploading.
- SQLite is single-host. The blueprint's PostgreSQL/PostGIS target will need its own backup tooling (e.g. `pg_dump`/managed snapshots) when that migration happens.
- `data/accounts.txt` stays plaintext by design for first-run bootstrap; move credentials into a password manager and remove the file when operationally ready.
