import { DatabaseSync } from 'node:sqlite';
import { argon2, randomBytes, randomUUID } from 'node:crypto';
import { promisify } from 'node:util';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { defaults } from './pricing.js';
import { runMigrations } from './migrations.js';
import { transaction } from './sqlite.js';
import menu from './menu.json' with { type: 'json' };

export { transaction };

const derive = promisify(argon2);
export async function passwordHash(password, salt = randomBytes(16).toString('hex')) {
  const key = await derive('argon2id', {
    message: password, nonce: salt, parallelism: 1, tagLength: 32, memory: 19456, passes: 2,
  });
  return salt + ':' + key.toString('hex');
}

export async function openDatabase(path, { now = Date.now } = {}) {
  const dir = dirname(path);
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(path);
  try {
    db.exec(`
      PRAGMA busy_timeout = 5000;
      PRAGMA journal_mode = WAL;
      -- Removed customer details are overwritten in the file, not only hidden.
      PRAGMA secure_delete = ON;
    `);
    // Apply pending schema migrations before any seed or request can touch the data.
    runMigrations(db, { now });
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
