import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { buildApp } from '../server/app.js';
import { changeAdmin } from '../server/admin-cli.js';
import { createBackups, decrypt, readKey } from '../server/backup.js';
import { createErrorLog } from '../server/errors.js';

// Removed at the very end, once every database in them is closed.
const folders = [];
after(() => folders.forEach(dir => rmSync(dir, { recursive: true, force: true })));
const temp = () => {
  const dir = mkdtempSync(join(tmpdir(), 'pasa-'));
  folders.push(dir);
  return dir;
};
const json = res => ({ status: res.statusCode, ...res.json() });

async function setup(t, options = {}) {
  const dir = temp();
  let time = Date.parse('2026-01-01T09:00:00+08:00');
  const app = await buildApp({ dbPath: join(dir, 'db.sqlite'), now: () => time, ...options });
  t.after(() => app.close());
  const [email, password] = readFileSync(join(dir, 'accounts.txt'), 'utf8').split('\n')
    .find(line => line.startsWith('admin')).split(' ');
  let ip = 0;
  const login = (secret = password, who = email, from = '10.0.0.' + ++ip) => app.inject({ method: 'POST', url: '/api/login',
    remoteAddress: from, payload: { role: 'admin', email: who, password: secret } });
  return { app, dir, login, advance: ms => { time += ms; } };
}

function sample(t) {
  const root = temp();
  const db = new DatabaseSync(join(root, 'live.sqlite'));
  t.after(() => db.close());
  db.exec("CREATE TABLE people(name TEXT); INSERT INTO people VALUES ('Test Buyer')");
  let time = Date.parse('2026-01-01T23:30:00+08:00');
  const options = { db, dir: join(root, 'daily'), copyDir: join(root, 'cloud'), keyFile: join(root, 'key.txt'), now: () => time };
  return { root, db, options, advance: ms => { time += ms; } };
}

test('a daily backup and an encrypted second copy can both be restored', t => {
  const { root, db, options, advance } = sample(t);
  const backups = createBackups(options);
  assert.equal(backups.run(), '');
  assert.deepEqual(readdirSync(options.dir), ['pasa-buy-2026-01-01.sqlite']);
  const file = join(options.copyDir, 'pasa-buy-2026-01-01.sqlite.enc');
  const secret = readFileSync(file);
  assert.ok(!secret.includes('Test Buyer') && !secret.includes('SQLite format'));
  assert.throws(() => decrypt(secret, Buffer.alloc(32)), /Wrong backup key/);
  const changed = Buffer.from(secret);
  changed[60] ^= 1;
  assert.throws(() => decrypt(changed, readKey(options.keyFile)), /damaged/);
  const restored = join(root, 'restored.sqlite');
  writeFileSync(restored, decrypt(secret, readKey(options.keyFile)));
  const copy = new DatabaseSync(restored);
  assert.equal(copy.prepare('SELECT name FROM people').get().name, 'Test Buyer');
  copy.close();

  // Same day: nothing is repeated. After midnight in Manila: a new file.
  db.exec("INSERT INTO people VALUES ('Second')");
  backups.run();
  assert.ok(readFileSync(file).equals(secret));
  advance(3600000);
  backups.run();
  assert.equal(readdirSync(options.dir).at(-1), 'pasa-buy-2026-01-02.sqlite');
});

test('old daily backups are removed but other files are kept', t => {
  const { options, advance } = sample(t);
  const backups = createBackups({ ...options, keep: 3 });
  mkdirSync(options.dir);
  writeFileSync(join(options.dir, 'pasa-buy-before-upgrade.sqlite'), 'manual');
  for (let day = 0; day < 5; day++) {
    assert.equal(backups.run(), '');
    advance(86400000);
  }
  assert.deepEqual(readdirSync(options.dir), ['pasa-buy-2026-01-03.sqlite', 'pasa-buy-2026-01-04.sqlite',
    'pasa-buy-2026-01-05.sqlite', 'pasa-buy-before-upgrade.sqlite']);
  assert.equal(readdirSync(options.copyDir).length, 3);
});

test('a missing drive or key is reported, and the copy is made once it is fixed', async t => {
  const { root, options, advance } = sample(t);
  const seen = [];
  const drive = join(root, 'drive');
  const backups = createBackups({ ...options, copyDir: join(drive, 'copies'), onError: e => seen.push(e) });
  assert.match(backups.run(), /second backup copy failed/);
  assert.equal(existsSync(drive), false);
  assert.match((await backups.status()).problem, /second backup copy failed/);
  assert.equal(seen.length, 1);
  mkdirSync(drive);
  assert.equal(backups.run(), '');
  const status = await backups.status();
  assert.ok(status.at && status.copyAt && !status.problem);

  rmSync(options.keyFile);
  advance(86400000);
  assert.match(backups.run(), /backup key is missing/);
  assert.equal(existsSync(options.keyFile), false);
});

test('the server makes its backup at startup and shows the status to admins only', async t => {
  const root = temp();
  const { app, login } = await setup(t, { backup: { dir: join(root, 'daily'), copyDir: join(root, 'copy'), keyFile: join(root, 'key.txt') } });
  assert.equal(readdirSync(join(root, 'copy')).length, 1);
  assert.equal((await app.inject('/api/system')).statusCode, 401);
  const session = (await login()).cookies[0].value;
  const system = json(await app.inject({ url: '/api/system', cookies: { session } }));
  assert.equal(system.backup.problem, '');
  assert.deepEqual(system.errors, []);
});

test('server errors are recorded without personal details', async t => {
  const { app, dir, login } = await setup(t, { maps: {
    address: () => { throw new Error('Bad reply "{"name":"Ana"}" for ana@example.test at 0912 345 6789'); },
  } });
  const session = (await login()).cookies[0].value;
  const res = json(await app.inject({ method: 'POST', url: '/api/address?token=abc', payload: { lat: 8.04, lng: 126.06 } }));
  assert.deepEqual(res, { status: 500, error: 'Could not complete this request.' });
  await app.inject('/api/staff');
  const text = readFileSync(join(dir, 'errors.log'), 'utf8');
  assert.equal(text.trim().split('\n').length, 1);
  for (const hidden of ['Ana', 'ana@', '0912', '6789', 'token', '8.04']) assert.ok(!text.includes(hidden), hidden);
  const { errors } = json(await app.inject({ url: '/api/system', cookies: { session } }));
  assert.equal(errors[0].route, 'POST /api/address');
  assert.ok(errors[0].stack.length);
});

test('a large error log is rotated', () => {
  const path = join(temp(), 'errors.log');
  writeFileSync(path, 'x'.repeat(1_000_001));
  const log = createErrorLog(path);
  log.write(new Error('after'), { route: 'server' });
  assert.ok(existsSync(path + '.old'));
  assert.equal(log.recent(0)[0].message, 'after');
});

test('every reply carries the browser security headers', async t => {
  const { app } = await setup(t, { trustProxy: '127.0.0.1' });
  for (const url of ['/', '/api/state', '/api/staff', '/missing']) {
    const { headers } = await app.inject(url);
    assert.match(headers['content-security-policy'], /default-src 'self'.*frame-ancestors 'none'/);
    assert.ok(!headers['content-security-policy'].includes('unsafe'));
    assert.equal(headers['x-frame-options'], 'DENY');
    assert.equal(headers['x-content-type-options'], 'nosniff');
    assert.equal(headers['strict-transport-security'], undefined);
  }
  const secure = await app.inject({ url: '/', headers: { 'x-forwarded-proto': 'https' } });
  assert.ok(secure.headers['strict-transport-security']);
});

test('ten failed sign-ins pause one account for one address only, known or not', async t => {
  const { login, advance } = await setup(t);
  const guesser = '10.9.9.9';
  for (const [who, from] of [[undefined, guesser], ['nobody@example.test', '10.9.9.8']]) {
    const tries = await Promise.all(Array.from({ length: 12 }, () => login('wrong-password', who, from)));
    assert.deepEqual(tries.map(r => r.statusCode).sort(), [...Array(10).fill(401), 429, 429]);
  }
  // The audit's attack: the owner still signs in elsewhere, and that does not free the guesser.
  assert.equal((await login()).statusCode, 200);
  const blocked = json(await login(undefined, undefined, guesser));
  assert.equal(blocked.status, 429);
  assert.match(blocked.error, /15 minutes/);
  advance(15 * 60000);
  assert.equal((await login(undefined, undefined, guesser)).statusCode, 200);
});

test('one IPv6 network cannot get more tries by changing its address', async t => {
  const { login } = await setup(t);
  for (let i = 1; i <= 10; i++) assert.equal((await login('wrong-password', undefined, '2001:db8:1:2::' + i)).statusCode, 401);
  assert.equal((await login(undefined, undefined, '2001:db8:1:2:aaaa::1')).statusCode, 429);
  assert.equal((await login(undefined, undefined, '2001:db8:1:3::1')).statusCode, 200);
});

test('the admin email and password can be changed on the computer, and old sign-ins end', async t => {
  const { app, dir, login } = await setup(t);
  const { session } = Object.fromEntries((await login()).cookies.map(c => [c.name, c.value]));
  const db = new DatabaseSync(join(dir, 'db.sqlite'));
  t.after(() => db.close());
  for (const bad of [['email', 'nope'], ['email', 'rider@pasabuy.local'], ['email'], [], ['delete']]) {
    await assert.rejects(changeAdmin(db, ...bad));
  }
  assert.equal((await login()).statusCode, 200);
  assert.deepEqual(await changeAdmin(db, 'email', ' Owner@Example.test '), { email: 'owner@example.test' });
  assert.equal((await app.inject({ url: '/api/staff', cookies: { session } })).statusCode, 401);
  assert.equal((await login()).statusCode, 401);
  assert.equal((await login(undefined, 'owner@example.test')).statusCode, 200);
  const { password } = await changeAdmin(db, 'password');
  assert.equal((await login(undefined, 'owner@example.test')).statusCode, 401);
  assert.equal((await login(password, 'owner@example.test')).statusCode, 200);
  assert.ok(!JSON.stringify(db.prepare('SELECT * FROM events').all()).includes(password));
});

test('the health check answers without sign-in, also to HEAD, and fails when the database is gone', async t => {
  const dir = temp();
  const errorLog = createErrorLog(join(dir, 'errors.log'));
  const app = await buildApp({ dbPath: join(dir, 'db.sqlite'), errorLog });
  t.after(() => app.close());
  assert.deepEqual((await app.inject('/api/health')).json(), { ok: true });
  assert.equal((await app.inject({ method: 'HEAD', url: '/api/health' })).statusCode, 200);
  const db = new DatabaseSync(join(dir, 'db.sqlite'));
  db.exec('DROP TABLE config');
  db.close();
  assert.equal((await app.inject('/api/health')).statusCode, 500);
});
