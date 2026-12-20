import { DatabaseSync } from 'node:sqlite';
import { argon2, randomBytes, randomUUID } from 'node:crypto';
import { promisify } from 'node:util';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { defaults } from './pricing.js';
import menu from './menu.json' with { type: 'json' };

const derive = promisify(argon2);
export async function passwordHash(password, salt = randomBytes(16).toString('hex')) {
  const key = await derive('argon2id', {
    message: password, nonce: salt, parallelism: 1, tagLength: 32, memory: 19456, passes: 2,
  });
  return salt + ':' + key.toString('hex');
}

export function transaction(db, work) {
  // Keep all reads and writes synchronous while holding the SQLite write lock.
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = work();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

export async function openDatabase(path) {
  const dir = dirname(path);
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(path);
  db.exec(`
    PRAGMA busy_timeout = 5000;
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS users(
      id TEXT PRIMARY KEY, name TEXT NOT NULL, email TEXT UNIQUE NOT NULL,
      role TEXT NOT NULL, phone TEXT NOT NULL, hash TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sessions(
      token TEXT PRIMARY KEY, userId TEXT NOT NULL REFERENCES users(id), expires INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS config(key TEXT PRIMARY KEY, value TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS quotes(
      id TEXT PRIMARY KEY, customerId TEXT NOT NULL REFERENCES users(id),
      snapshot TEXT NOT NULL, settings TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS orders(
      id TEXT PRIMARY KEY, quoteId TEXT UNIQUE NOT NULL REFERENCES quotes(id), snapshot TEXT NOT NULL,
      customerId TEXT GENERATED ALWAYS AS (json_extract(snapshot, '$.customerId')),
      riderId TEXT GENERATED ALWAYS AS (json_extract(snapshot, '$.riderId')),
      status TEXT GENERATED ALWAYS AS (json_extract(snapshot, '$.status'))
    );
    CREATE UNIQUE INDEX IF NOT EXISTS one_active_cod ON orders(customerId)
      WHERE status NOT IN ('completed', 'cancelled');
    CREATE UNIQUE INDEX IF NOT EXISTS one_active_trip ON orders(riderId)
      WHERE riderId IS NOT NULL AND status NOT IN ('completed', 'cancelled');
    CREATE TABLE IF NOT EXISTS events(
      id INTEGER PRIMARY KEY, actor TEXT NOT NULL REFERENCES users(id), at INTEGER NOT NULL,
      action TEXT NOT NULL, snapshot TEXT NOT NULL
    );
  `);
  try {
    for (const [key, value] of Object.entries({ settings: defaults, menu, zones: [] })) {
      db.prepare('INSERT OR IGNORE INTO config VALUES (?, ?)').run(key, JSON.stringify(value));
    }
    if (path !== ':memory:' && !db.prepare('SELECT 1 FROM users LIMIT 1').get()) {
      const staff = await Promise.all(['admin', 'rider'].map(async role => {
        const email = role + '@pasabuy.local';
        const password = randomBytes(18).toString('base64url');
        return { role, email, password, hash: await passwordHash(password) };
      }));
      transaction(db, () => {
        for (const { role, email, hash } of staff) {
          const name = role === 'admin' ? 'Administrator' : 'Pilot Rider';
          db.prepare('INSERT INTO users VALUES (?, ?, ?, ?, ?, ?)').run(randomUUID(), name, email, role, '', hash);
        }
        const accounts = staff.map(({ email, password }) => email + ' ' + password).join('\n');
        writeFileSync(join(dir, 'accounts.txt'), accounts + '\n', { flag: 'wx', mode: 0o600 });
      });
    }
    return db;
  } catch (error) {
    db.close();
    throw error;
  }
}
