import { createHash } from 'node:crypto';
import { transaction } from './sqlite.js';

export class MigrationError extends Error {
  constructor(message, options) {
    super(message, options);
    this.name = 'MigrationError';
  }
}

// Versioned, append-only schema migrations. Never edit or reorder a migration
// that has shipped: add a new one with the next id instead. The checksum below
// is stored when a migration runs, so a changed definition is rejected.
export const migrations = [
  {
    id: 1,
    name: 'baseline pilot schema',
    sql: `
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
      CREATE TABLE IF NOT EXISTS events(
        id INTEGER PRIMARY KEY, actor TEXT NOT NULL REFERENCES users(id), at INTEGER NOT NULL,
        action TEXT NOT NULL, snapshot TEXT NOT NULL
      );
    `,
  },
  {
    id: 2,
    name: 'one active trip per rider',
    before(db) {
      // A rider may hold at most one unfinished delivery. Existing databases
      // must resolve duplicates explicitly; never guess which trip to release.
      const conflicts = db.prepare(`
        SELECT riderId, COUNT(*) AS active, GROUP_CONCAT(id, ', ') AS orders
        FROM orders
        WHERE riderId IS NOT NULL AND status NOT IN ('completed', 'cancelled')
        GROUP BY riderId
        HAVING COUNT(*) > 1
        ORDER BY riderId
      `).all();
      if (!conflicts.length) return;
      const detail = conflicts
        .map(row => `${row.riderId} (${row.active} active orders: ${row.orders})`)
        .join('; ');
      throw new Error(
        'Cannot enforce one active delivery per rider while these riders hold duplicate active orders: ' +
        detail + '. Cancel or complete the extra orders, then start the app again.',
      );
    },
    sql: `
      CREATE UNIQUE INDEX IF NOT EXISTS one_active_trip ON orders(riderId)
        WHERE riderId IS NOT NULL AND status NOT IN ('completed', 'cancelled');
    `,
  },
  {
    id: 3,
    name: 'personal shopping requests',
    sql: `
      CREATE TABLE IF NOT EXISTS requests(
        id TEXT PRIMARY KEY,
        quoteId TEXT UNIQUE NOT NULL REFERENCES quotes(id),
        snapshot TEXT NOT NULL,
        customerId TEXT GENERATED ALWAYS AS (json_extract(snapshot, '$.customerId')),
        riderId TEXT GENERATED ALWAYS AS (json_extract(snapshot, '$.riderId')),
        status TEXT GENERATED ALWAYS AS (json_extract(snapshot, '$.status')),
        reference TEXT GENERATED ALWAYS AS (json_extract(snapshot, '$.reference'))
      );
      CREATE UNIQUE INDEX IF NOT EXISTS unique_request_reference ON requests(reference);
      CREATE UNIQUE INDEX IF NOT EXISTS one_active_request ON requests(customerId)
        WHERE status NOT IN ('completed', 'cancelled');
      CREATE UNIQUE INDEX IF NOT EXISTS one_active_request_trip ON requests(riderId)
        WHERE riderId IS NOT NULL AND status NOT IN ('completed', 'cancelled');
      CREATE INDEX IF NOT EXISTS requests_status ON requests(status);
    `,
  },
  {
    id: 4,
    name: 'request messages, receipts and remittances',
    sql: `
      CREATE TABLE request_messages(
        id INTEGER PRIMARY KEY, requestId TEXT NOT NULL REFERENCES requests(id),
        senderId TEXT NOT NULL REFERENCES users(id), at INTEGER NOT NULL, body TEXT NOT NULL
      );
      CREATE INDEX request_messages_request ON request_messages(requestId, id);
      CREATE TABLE request_receipts(
        requestId TEXT PRIMARY KEY REFERENCES requests(id), image BLOB NOT NULL
      );
      CREATE TABLE remittances(
        id TEXT PRIMARY KEY, riderId TEXT NOT NULL REFERENCES users(id),
        adminId TEXT NOT NULL REFERENCES users(id), at INTEGER NOT NULL,
        due INTEGER NOT NULL, received INTEGER NOT NULL CHECK(received >= 0), note TEXT NOT NULL
      );
      CREATE TABLE remittance_items(
        requestId TEXT PRIMARY KEY REFERENCES requests(id),
        remittanceId TEXT NOT NULL REFERENCES remittances(id)
      );
    `,
  },
  {
    id: 5,
    name: 'platform share 25 percent',
    // New quotes only: existing quotes and bookings keep the share in their own snapshot.
    sql: `UPDATE config SET value=json_set(value, '$.share', 25) WHERE key='settings';`,
  },
  {
    id: 6,
    name: 'failed deliveries, rider repayments and booking limits',
    // A failed delivery must free the customer and the rider, as completed and cancelled do.
    sql: `
      DROP INDEX one_active_request;
      CREATE UNIQUE INDEX one_active_request ON requests(customerId)
        WHERE status NOT IN ('completed', 'cancelled', 'failed');
      DROP INDEX one_active_request_trip;
      CREATE UNIQUE INDEX one_active_request_trip ON requests(riderId)
        WHERE riderId IS NOT NULL AND status NOT IN ('completed', 'cancelled', 'failed');
      CREATE TABLE request_failure_photos(
        requestId TEXT PRIMARY KEY REFERENCES requests(id), image BLOB NOT NULL
      );
      ALTER TABLE remittances ADD COLUMN paid INTEGER NOT NULL DEFAULT 0 CHECK(paid >= 0);
      UPDATE config SET value=json_set(value, '$.limits', json('{"food":100000,"unclaimed":10,"stuck":30}'))
        WHERE key='settings';
    `,
  },
  {
    id: 7,
    name: 'blocked accounts and password reset codes',
    // A blocked customer cannot send requests. A blocked (suspended) rider cannot sign in.
    sql: `
      CREATE TABLE user_blocks(
        userId TEXT PRIMARY KEY REFERENCES users(id), at INTEGER NOT NULL, reason TEXT NOT NULL
      );
      CREATE TABLE password_resets(
        userId TEXT PRIMARY KEY REFERENCES users(id), hash TEXT NOT NULL, expires INTEGER NOT NULL
      );
    `,
  },
  {
    id: 8,
    name: 'one-time numbers of finished actions',
    // A phone repeats an action when the reply was lost. The number shows that it was already done.
    sql: `
      CREATE TABLE sent_actions(
        userId TEXT NOT NULL REFERENCES users(id), key TEXT NOT NULL, at INTEGER NOT NULL,
        PRIMARY KEY(userId, key)
      );
    `,
  },
  {
    id: 9,
    name: 'alerts, riders online and read chat messages',
    // Logging out ends the session, and with it the alerts of that phone and the rider's online time.
    sql: `
      CREATE TABLE rider_online(
        userId TEXT PRIMARY KEY REFERENCES users(id),
        session TEXT NOT NULL REFERENCES sessions(token) ON DELETE CASCADE, since INTEGER NOT NULL
      );
      CREATE TABLE alerts(
        id INTEGER PRIMARY KEY AUTOINCREMENT, userId TEXT NOT NULL REFERENCES users(id), at INTEGER NOT NULL,
        topic TEXT NOT NULL, text TEXT NOT NULL, once TEXT, UNIQUE(userId, once)
      );
      CREATE INDEX alerts_user ON alerts(userId, id);
      CREATE TABLE push_subscriptions(
        endpoint TEXT PRIMARY KEY, userId TEXT NOT NULL REFERENCES users(id),
        session TEXT NOT NULL REFERENCES sessions(token) ON DELETE CASCADE, origin TEXT NOT NULL,
        seen INTEGER NOT NULL, pushed INTEGER NOT NULL
      );
      CREATE TABLE chat_reads(
        requestId TEXT NOT NULL REFERENCES requests(id), userId TEXT NOT NULL REFERENCES users(id),
        lastId INTEGER NOT NULL, PRIMARY KEY(requestId, userId)
      );
    `,
  },
  {
    id: 10,
    name: 'problem reports, support contact and opening hours',
    sql: `
      CREATE TABLE reports(
        id TEXT PRIMARY KEY, requestId TEXT NOT NULL REFERENCES requests(id), at INTEGER NOT NULL,
        kind TEXT NOT NULL, text TEXT NOT NULL, notes TEXT NOT NULL DEFAULT '',
        answer TEXT, refund INTEGER NOT NULL DEFAULT 0 CHECK(refund>=0), closedAt INTEGER, closedBy TEXT REFERENCES users(id)
      );
      CREATE INDEX reports_request ON reports(requestId);
      CREATE UNIQUE INDEX reports_one_open ON reports(requestId) WHERE closedAt IS NULL;
      INSERT INTO config(key, value) VALUES
        ('service', '{"paused":false,"message":"","opens":null,"closes":null,"phone":"","messenger":""}');
    `,
  },
  {
    id: 11,
    name: 'store distance limit',
    sql: `UPDATE config SET value=json_set(value, '$.limits.storeKm', 10) WHERE key='settings';`,
  },
  {
    id: 12,
    name: 'photos in the booking chat',
    // Removed together with the chat message, so the 90-day rule covers them.
    sql: `
      CREATE TABLE message_photos(
        messageId INTEGER PRIMARY KEY REFERENCES request_messages(id) ON DELETE CASCADE, image BLOB NOT NULL
      );
    `,
  },
];

function fingerprint(migration) {
  const normalized = `${migration.id}\n${migration.name}\n${migration.sql.replace(/\r\n/g, '\n')}`;
  return createHash('sha256').update(normalized).digest('hex');
}

// Validate programmer-supplied definitions before touching the database.
function prepare(definitions) {
  if (!Array.isArray(definitions) || !definitions.length) {
    throw new MigrationError('No database migrations are defined.');
  }
  const names = new Set();
  return definitions.map((migration, index) => {
    const { id, name, sql, before } = migration ?? {};
    if (!Number.isInteger(id) || id < 1) {
      throw new MigrationError(`Migration at position ${index} needs a positive integer id.`);
    }
    if (index && id <= definitions[index - 1].id) {
      throw new MigrationError(`Migration ${id} is out of order or duplicated.`);
    }
    if (typeof name !== 'string' || !name.trim()) {
      throw new MigrationError(`Migration ${id} needs a name.`);
    }
    if (names.has(name)) throw new MigrationError(`Migration name "${name}" is duplicated.`);
    if (typeof sql !== 'string' || !sql.trim()) {
      throw new MigrationError(`Migration ${id} needs SQL.`);
    }
    if (before !== undefined && typeof before !== 'function') {
      throw new MigrationError(`Migration ${id} has an invalid before hook.`);
    }
    names.add(name);
    return { ...migration, checksum: fingerprint(migration) };
  });
}

export function runMigrations(db, { definitions = migrations, now = Date.now } = {}) {
  const planned = prepare(definitions);
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations(
      id INTEGER PRIMARY KEY, name TEXT NOT NULL, checksum TEXT NOT NULL, appliedAt INTEGER NOT NULL
    );
  `);
  const appliedRows = db.prepare('SELECT id, name, checksum, appliedAt FROM schema_migrations ORDER BY id').all();
  const byId = new Map(planned.map(migration => [migration.id, migration]));
  for (const row of appliedRows) {
    const definition = byId.get(row.id);
    if (!definition) {
      throw new MigrationError(
        `Database has migration ${row.id} (${row.name}) that this application does not define. ` +
        'Use the matching or newer application version; down-migrations are not supported.',
      );
    }
    if (definition.name !== row.name || definition.checksum !== row.checksum) {
      throw new MigrationError(
        `Applied migration ${row.id} (${row.name}) does not match this application's definition; ` +
        'it was not run again. Restore the original migration or add a new numbered migration.',
      );
    }
  }
  if (!appliedRows.every((row, index) => planned[index]?.id === row.id)) {
    throw new MigrationError('Database migration history is not a consecutive prefix of this application\'s migrations.');
  }

  const appliedIds = new Set(appliedRows.map(row => row.id));
  const applied = [];
  for (const migration of planned) {
    if (appliedIds.has(migration.id)) continue;
    try {
      const ran = transaction(db, () => {
        // Re-check under the write lock in case another process upgraded first.
        if (db.prepare('SELECT 1 FROM schema_migrations WHERE id=?').get(migration.id)) return false;
        migration.before?.(db);
        db.exec(migration.sql);
        db.prepare('INSERT INTO schema_migrations(id, name, checksum, appliedAt) VALUES (?, ?, ?, ?)')
          .run(migration.id, migration.name, migration.checksum, now());
        return true;
      });
      if (ran) applied.push(migration.id);
    } catch (error) {
      // The transaction rolled back, so a failed migration leaves no partial changes or history row.
      throw new MigrationError(
        `Migration ${migration.id} (${migration.name}) failed and was rolled back: ${error.message}`,
        { cause: error },
      );
    }
  }
  const version = db.prepare('SELECT MAX(id) AS version FROM schema_migrations').get().version ?? 0;
  return { applied, version };
}
