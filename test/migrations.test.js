import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openDatabase, passwordHash } from '../server/db.js';
import { migrations, runMigrations, MigrationError } from '../server/migrations.js';
import { defaults } from '../server/pricing.js';
import { buildApp } from '../server/app.js';

// Schema exactly as shipped by the pilot before migration tracking existed.
const legacySchema = `
  CREATE TABLE users(
    id TEXT PRIMARY KEY, name TEXT NOT NULL, email TEXT UNIQUE NOT NULL,
    role TEXT NOT NULL, phone TEXT NOT NULL, hash TEXT NOT NULL
  );
  CREATE TABLE sessions(
    token TEXT PRIMARY KEY, userId TEXT NOT NULL REFERENCES users(id), expires INTEGER NOT NULL
  );
  CREATE TABLE config(key TEXT PRIMARY KEY, value TEXT NOT NULL);
  CREATE TABLE quotes(
    id TEXT PRIMARY KEY, customerId TEXT NOT NULL REFERENCES users(id),
    snapshot TEXT NOT NULL, settings TEXT NOT NULL
  );
  CREATE TABLE orders(
    id TEXT PRIMARY KEY, quoteId TEXT UNIQUE NOT NULL REFERENCES quotes(id), snapshot TEXT NOT NULL,
    customerId TEXT GENERATED ALWAYS AS (json_extract(snapshot, '$.customerId')),
    riderId TEXT GENERATED ALWAYS AS (json_extract(snapshot, '$.riderId')),
    status TEXT GENERATED ALWAYS AS (json_extract(snapshot, '$.status'))
  );
  CREATE UNIQUE INDEX one_active_cod ON orders(customerId)
    WHERE status NOT IN ('completed', 'cancelled');
  CREATE TABLE events(
    id INTEGER PRIMARY KEY, actor TEXT NOT NULL REFERENCES users(id), at INTEGER NOT NULL,
    action TEXT NOT NULL, snapshot TEXT NOT NULL
  );
`;
const tripIndex = `CREATE UNIQUE INDEX one_active_trip ON orders(riderId)
  WHERE riderId IS NOT NULL AND status NOT IN ('completed', 'cancelled');`;

// Closes tracked databases/apps before deleting the temporary directory (Windows
// refuses to delete files that are still open).
function sandbox(t) {
  const dir = mkdtempSync(join(tmpdir(), 'pasa-migrate-'));
  const resources = [];
  t.after(async () => {
    for (const resource of resources.reverse()) {
      try { await resource.close(); } catch { /* already closed */ }
    }
    rmSync(dir, { recursive: true, force: true });
  });
  return {
    dir, path: join(dir, 'db.sqlite'),
    keep: resource => { resources.push(resource); return resource; },
  };
}

function legacyDb(box, { withTripIndex = false } = {}) {
  const db = box.keep(new DatabaseSync(box.path));
  db.exec(legacySchema + (withTripIndex ? tripIndex : ''));
  db.prepare("INSERT INTO config VALUES ('settings', ?), ('menu', ?), ('zones', ?)")
    .run(JSON.stringify(defaults), '[]', '[]');
  return db;
}

function addUser(db, { id, role = 'customer', hash = 'legacy-salt:legacy-key' }) {
  db.prepare('INSERT INTO users VALUES (?, ?, ?, ?, ?, ?)')
    .run(id, 'User ' + id, id + '@legacy.test', role, '09170000000', hash);
}

function addOrder(db, { id, customerId, riderId = null, status }) {
  const quoteId = 'quote-' + id;
  const snapshot = {
    id, quoteId, customerId, riderId, status, createdAt: 1700000000000,
    customerName: 'Customer ' + customerId, phone: '09171234567',
    address: 'Legacy street', pin: { lat: 8.0445, lng: 126.063 }, notes: 'Keep me',
  };
  db.prepare('INSERT INTO quotes VALUES (?, ?, ?, ?)')
    .run(quoteId, customerId, JSON.stringify({ id: quoteId }), JSON.stringify(defaults));
  db.prepare('INSERT INTO orders(id, quoteId, snapshot) VALUES (?, ?, ?)')
    .run(id, quoteId, JSON.stringify(snapshot));
  return snapshot;
}

function column(db, sql, ...params) {
  return db.prepare(sql).all(...params).map(row => Object.values(row)[0]);
}

test('fresh databases apply every migration once and record them', async t => {
  const box = sandbox(t);
  let clock = 1700000000000;
  let db = box.keep(await openDatabase(box.path, { now: () => clock }));
  const rows = db.prepare('SELECT id, name, checksum, appliedAt FROM schema_migrations ORDER BY id').all();
  assert.deepEqual(rows.map(r => r.id), migrations.map(m => m.id));
  assert.deepEqual(rows.map(r => r.name), migrations.map(m => m.name));
  assert.ok(rows.every(r => /^[0-9a-f]{64}$/.test(r.checksum)));
  assert.ok(rows.every(r => r.appliedAt === clock));

  const tables = column(db, "SELECT name FROM sqlite_master WHERE type='table' ORDER BY name");
  for (const name of ['config', 'events', 'orders', 'quotes', 'requests', 'sessions', 'schema_migrations', 'users']) {
    assert.ok(tables.includes(name), 'missing table ' + name);
  }
  const indexes = column(db, "SELECT name FROM sqlite_master WHERE type='index' AND sql IS NOT NULL");
  assert.ok(indexes.includes('one_active_cod'));
  assert.ok(indexes.includes('one_active_trip'));
  assert.ok(indexes.includes('one_active_request'));
  assert.ok(indexes.includes('one_active_request_trip'));
  assert.ok(indexes.includes('unique_request_reference'));
  assert.deepEqual(column(db, 'SELECT key FROM config ORDER BY key'), ['menu', 'service', 'settings', 'zones']);
  assert.equal(column(db, "SELECT COUNT(*) FROM users WHERE role='admin'")[0], 1);
  assert.equal(column(db, "SELECT COUNT(*) FROM users WHERE role='rider'")[0], 1);
  assert.equal(db.prepare('PRAGMA integrity_check').get().integrity_check, 'ok');
  db.close();

  // Reopening must not re-run recorded migrations or change their timestamps.
  clock = 1800000000000;
  db = box.keep(await openDatabase(box.path, { now: () => clock }));
  const again = db.prepare('SELECT id, checksum, appliedAt FROM schema_migrations ORDER BY id').all();
  assert.deepEqual(again.map(r => r.appliedAt), rows.map(r => r.appliedAt));
  assert.deepEqual(again.map(r => r.checksum), rows.map(r => r.checksum));
  assert.equal(column(db, 'SELECT COUNT(*) FROM users')[0], 2);
  db.close();
});

test('legacy databases upgrade in place, keep data, and serve the app', async t => {
  const box = sandbox(t);
  const { dir, path } = box;
  const adminHash = await passwordHash('legacy-admin-pass');
  const before = legacyDb(box);
  addUser(before, { id: 'u-admin', role: 'admin', hash: adminHash });
  addUser(before, { id: 'u-rider', role: 'rider', hash: adminHash });
  addUser(before, { id: 'c-one' });
  addUser(before, { id: 'c-two' });
  const orders = [
    addOrder(before, { id: 'o-done', customerId: 'c-one', riderId: 'u-rider', status: 'completed' }),
    addOrder(before, { id: 'o-claimed', customerId: 'c-two', riderId: 'u-rider', status: 'claimed' }),
    addOrder(before, { id: 'o-open', customerId: 'c-one', status: 'open' }),
  ];
  before.prepare("INSERT INTO events(actor, at, action, snapshot) VALUES ('u-admin', 5, 'settings', '{}')").run();
  assert.equal(column(before, "SELECT COUNT(*) FROM sqlite_master WHERE name='one_active_trip'")[0], 0);
  assert.equal(column(before, "SELECT COUNT(*) FROM sqlite_master WHERE name='schema_migrations'")[0], 0);
  before.close();

  let db = box.keep(await openDatabase(path, { now: () => 111 }));
  assert.deepEqual(
    db.prepare('SELECT id, name FROM schema_migrations ORDER BY id').all().map(r => [r.id, r.name]),
    migrations.map(m => [m.id, m.name]),
  );
  assert.equal(column(db, "SELECT COUNT(*) FROM sqlite_master WHERE name='one_active_trip'")[0], 1);
  assert.ok(!existsSync(join(dir, 'accounts.txt')), 'existing staff must not be reseeded');
  assert.equal(column(db, 'SELECT COUNT(*) FROM users')[0], 4);
  assert.equal(column(db, 'SELECT COUNT(*) FROM orders')[0], 3);
  assert.equal(column(db, 'SELECT COUNT(*) FROM events')[0], 1);
  assert.deepEqual(
    db.prepare('SELECT snapshot FROM orders ORDER BY id').all().map(r => JSON.parse(r.snapshot)),
    [...orders].sort((a, b) => a.id.localeCompare(b.id)),
  );
  assert.deepEqual(JSON.parse(db.prepare("SELECT value FROM config WHERE key='settings'").get().value), defaults);
  db.close();

  // A second start is a no-op and keeps migration timestamps stable.
  db = box.keep(await openDatabase(path, { now: () => 222 }));
  assert.deepEqual(column(db, 'SELECT appliedAt FROM schema_migrations ORDER BY id'), migrations.map(() => 111));
  assert.equal(column(db, 'SELECT COUNT(*) FROM requests')[0], 0);
  db.close();

  // The upgraded database works with the real application and the old credentials.
  const app = box.keep(await buildApp({ dbPath: path }));
  const login = await app.inject({
    method: 'POST', url: '/api/login',
    payload: { role: 'admin', email: 'u-admin@legacy.test', password: 'legacy-admin-pass' },
  });
  assert.equal(login.statusCode, 200, login.body);
  const cookies = { [login.cookies[0].name]: login.cookies[0].value };
  const state = await app.inject({ method: 'GET', url: '/api/state', cookies });
  assert.equal(state.statusCode, 200);
  assert.equal(state.json().user.role, 'admin');
  assert.equal(state.json().orders.length, 3);
});

test('a database that already has the trip index but no history is adopted cleanly', async t => {
  const box = sandbox(t);
  const before = legacyDb(box, { withTripIndex: true });
  addUser(before, { id: 'c-one' });
  const order = addOrder(before, { id: 'o-1', customerId: 'c-one', status: 'open' });
  before.close();

  let db = box.keep(await openDatabase(box.path, { now: () => 333 }));
  assert.deepEqual(column(db, 'SELECT id FROM schema_migrations ORDER BY id'), migrations.map(m => m.id));
  assert.equal(column(db, "SELECT COUNT(*) FROM sqlite_master WHERE name='one_active_trip'")[0], 1);
  assert.deepEqual(JSON.parse(db.prepare('SELECT snapshot FROM orders').get().snapshot), order);
  db.close();
  db = box.keep(await openDatabase(box.path, { now: () => 444 }));
  assert.deepEqual(column(db, 'SELECT appliedAt FROM schema_migrations ORDER BY id'), migrations.map(() => 333));
  db.close();
});

test('an upgrade blocked by duplicate active trips fails safely and succeeds after resolution', async t => {
  const box = sandbox(t);
  const before = legacyDb(box);
  addUser(before, { id: 'c-one' });
  addUser(before, { id: 'c-two' });
  addOrder(before, { id: 'o-1', customerId: 'c-one', riderId: 'r-duplicate', status: 'claimed' });
  addOrder(before, { id: 'o-2', customerId: 'c-two', riderId: 'r-duplicate', status: 'arrived' });
  before.close();

  await assert.rejects(openDatabase(box.path, { now: () => 555 }), error => {
    assert.ok(error instanceof MigrationError);
    assert.match(error.message, /Migration 2 \(one active trip per rider\) failed and was rolled back/);
    assert.match(error.message, /one active delivery/i);
    assert.match(error.message, /r-duplicate/);
    assert.match(error.message, /o-1/);
    assert.match(error.message, /o-2/);
    return true;
  });

  // The failed migration left no partial schema change and no history row.
  const raw = box.keep(new DatabaseSync(box.path));
  assert.deepEqual(column(raw, 'SELECT id FROM schema_migrations ORDER BY id'), [1]);
  assert.equal(column(raw, "SELECT COUNT(*) FROM sqlite_master WHERE name='one_active_trip'")[0], 0);
  assert.deepEqual(column(raw, "SELECT id || ':' || status FROM orders ORDER BY id"), ['o-1:claimed', 'o-2:arrived']);
  assert.equal(column(raw, 'SELECT COUNT(*) FROM quotes')[0], 2);
  assert.equal(raw.prepare('PRAGMA integrity_check').get().integrity_check, 'ok');

  // Resolve the business conflict by cancelling one of the duplicate trips.
  const snapshot = JSON.parse(raw.prepare("SELECT snapshot FROM orders WHERE id='o-2'").get().snapshot);
  snapshot.status = 'cancelled';
  raw.prepare("UPDATE orders SET snapshot=? WHERE id='o-2'").run(JSON.stringify(snapshot));
  raw.close();

  const db = box.keep(await openDatabase(box.path, { now: () => 666 }));
  assert.deepEqual(column(db, 'SELECT id FROM schema_migrations ORDER BY id'), migrations.map(m => m.id));
  assert.equal(column(db, "SELECT COUNT(*) FROM sqlite_master WHERE name='one_active_trip'")[0], 1);
  assert.equal(column(db, "SELECT COUNT(*) FROM sqlite_master WHERE name='one_active_request'")[0], 1);
  assert.deepEqual(column(db, "SELECT id || ':' || status FROM orders ORDER BY id"), ['o-1:claimed', 'o-2:cancelled']);
  assert.equal(column(db, 'SELECT appliedAt FROM schema_migrations WHERE id=1')[0], 555);
  assert.equal(column(db, 'SELECT appliedAt FROM schema_migrations WHERE id=2')[0], 666);
  assert.equal(column(db, 'SELECT appliedAt FROM schema_migrations WHERE id=3')[0], 666);

  // The index now blocks a second active delivery for the same rider at the database level.
  db.prepare('INSERT INTO quotes VALUES (?, ?, ?, ?)').run('quote-o-3', 'c-two', '{}', '{}');
  const conflict = JSON.stringify({ id: 'o-3', customerId: 'c-two', riderId: 'r-duplicate', status: 'claimed' });
  assert.throws(() => db.prepare('INSERT INTO orders(id, quoteId, snapshot) VALUES (?, ?, ?)')
    .run('o-3', 'quote-o-3', conflict), /UNIQUE/i);
  db.close();
});

test('a failed migration rolls back all of its statements and can be retried', t => {
  const box = sandbox(t);
  const db = box.keep(new DatabaseSync(box.path));
  const first = { id: 1, name: 'create items', sql: 'CREATE TABLE items(n INTEGER);' };
  const broken = {
    id: 2, name: 'broken step',
    sql: 'CREATE TABLE other(n INTEGER); INSERT INTO missing_table VALUES (1);',
  };
  assert.throws(
    () => runMigrations(db, { definitions: [first, broken], now: () => 1 }),
    error => error instanceof MigrationError &&
      /Migration 2 \(broken step\) failed and was rolled back/.test(error.message) &&
      error.cause !== undefined,
  );
  assert.deepEqual(column(db, 'SELECT id FROM schema_migrations ORDER BY id'), [1]);
  assert.equal(column(db, "SELECT COUNT(*) FROM sqlite_master WHERE name='items'")[0], 1);
  assert.equal(column(db, "SELECT COUNT(*) FROM sqlite_master WHERE name='other'")[0], 0);

  const fixed = { id: 2, name: 'fixed step', sql: 'CREATE TABLE other(n INTEGER); INSERT INTO other VALUES (1);' };
  assert.deepEqual(runMigrations(db, { definitions: [first, fixed], now: () => 2 }), { applied: [2], version: 2 });
  assert.deepEqual(column(db, 'SELECT id FROM schema_migrations ORDER BY id'), [1, 2]);
  assert.deepEqual(column(db, 'SELECT n FROM other'), [1]);

  // Running again executes nothing and changes no data.
  assert.deepEqual(runMigrations(db, { definitions: [first, fixed], now: () => 3 }), { applied: [], version: 2 });
  assert.deepEqual(column(db, 'SELECT n FROM other'), [1]);
  assert.deepEqual(column(db, 'SELECT appliedAt FROM schema_migrations ORDER BY id'), [1, 2]);
});

test('applied migrations cannot be silently changed, skipped or reordered', t => {
  const box = sandbox(t);
  const db = box.keep(new DatabaseSync(box.path));
  const one = { id: 1, name: 'seed', sql: 'CREATE TABLE things(n INTEGER); INSERT INTO things VALUES (1);' };
  const two = { id: 2, name: 'second', sql: 'CREATE TABLE more(n INTEGER);' };
  assert.deepEqual(runMigrations(db, { definitions: [one, two], now: () => 1 }), { applied: [1, 2], version: 2 });

  // Changing an applied migration's SQL or name is refused.
  assert.throws(
    () => runMigrations(db, { definitions: [{ ...one, sql: 'CREATE TABLE things(n INTEGER); INSERT INTO things VALUES (9);' }, two] }),
    /does not match/,
  );
  assert.throws(
    () => runMigrations(db, { definitions: [{ ...one, name: 'renamed' }, two] }),
    error => error instanceof MigrationError && /does not match/.test(error.message),
  );
  // Dropping an applied migration (downgrading) is refused.
  assert.throws(() => runMigrations(db, { definitions: [one] }), /does not define/);
  // Unknown or non-contiguous history is refused.
  assert.equal(column(db, 'SELECT COUNT(*) FROM things')[0], 1);
  db.prepare("INSERT INTO schema_migrations VALUES (7, 'unknown', 'x', 1)").run();
  assert.throws(() => runMigrations(db, { definitions: [one, two] }), /does not define/);
  assert.deepEqual(column(db, 'SELECT n FROM things'), [1]);

  // Definition errors fail before touching a new database.
  const freshBox = sandbox(t);
  const fresh = freshBox.keep(new DatabaseSync(freshBox.path));
  assert.throws(() => runMigrations(fresh, { definitions: [two, one] }), /out of order or duplicated/);
  assert.throws(() => runMigrations(fresh, { definitions: [one, { ...two, id: 1, name: 'again' }] }), /out of order or duplicated/);
  assert.throws(() => runMigrations(fresh, { definitions: [one, { ...two, name: 'seed' }] }), /duplicated/);
  assert.throws(() => runMigrations(fresh, { definitions: [] }), /No database migrations/);
  assert.equal(column(fresh, "SELECT COUNT(*) FROM sqlite_master WHERE type='table'")[0], 0);
});

test('a non-idempotent migration runs once even from separate database connections', t => {
  const box = sandbox(t);
  const definitions = [{
    id: 1, name: 'append once',
    sql: 'CREATE TABLE log(n INTEGER); INSERT INTO log VALUES (1);',
  }];
  const a = box.keep(new DatabaseSync(box.path));
  assert.deepEqual(runMigrations(a, { definitions, now: () => 10 }).applied, [1]);
  const b = box.keep(new DatabaseSync(box.path));
  // Re-running would throw "table log already exists" if the history check failed.
  assert.deepEqual(runMigrations(b, { definitions, now: () => 20 }).applied, []);
  assert.deepEqual(column(b, 'SELECT n FROM log'), [1]);
  assert.deepEqual(column(b, 'SELECT appliedAt FROM schema_migrations'), [10]);
});
