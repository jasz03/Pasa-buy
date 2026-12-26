import Fastify from 'fastify';
import cookie from '@fastify/cookie';
import rateLimit from '@fastify/rate-limit';
import serve from '@fastify/static';
import { createHash, randomBytes, randomInt, randomUUID, timingSafeEqual } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { existsSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { dirname, join } from 'node:path';
import { z } from 'zod';
import { defaults, resolveArea, quote, isValidQuote, validateSettings, validateLimits } from './pricing.js';
import { openDatabase, passwordHash, transaction } from './db.js';
import { createOrder, transition, subtotal, price, requireCondition as check } from './orders.js';
import { createRequest, detailsOver, hideCustomer, transitionRequest, uniqueReference, viewRequest } from './requests.js';
import { menuPhotos, parseRequestText, requestLimits } from '../shared/requests.js';
import { createMaps } from './geoapify.js';
import { createBackups } from './backup.js';
import { createErrorLog } from './errors.js';
import { checkEndpoint, createAlerts } from './alerts.js';
import { attention, reasonText, stepSince } from '../shared/attention.js';
import { closedText, problems } from '../shared/service.js';
import { progress, storeTooFar } from '../shared/route.js';
import { timeline } from './timeline.js';
import { carried, deleteAccount, hasOpenReport, notRemitted, removeDetails } from './privacy.js';
import { day } from '../shared/earnings.js';
import boundaries from './areas.json' with { type: 'json' };

const local = file => fileURLToPath(new URL('../' + file, import.meta.url));
const string = max => z.string().trim().min(1).max(max);
const email = z.string().trim().toLowerCase().pipe(z.email().max(254));
const credentials = z.object({ email, password: z.string().min(8).max(256) });
const phone = string(24).regex(/^\+?[\d ()-]{7,24}$/).refine(s => s.replace(/\D/g, '').length >= 7);
// The same number typed as 0917 123 4567 or +63 917 123 4567.
const phoneKey = text => text.replace(/\D/g, '').slice(-10);
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).nullable();
const service = z.object({
  paused: z.boolean(), message: z.string().trim().max(200),
  opens: time, closes: time,
  phone: z.union([z.literal(''), phone]),
  messenger: z.string().trim().max(200)
    .regex(/^(https:\/\/(m\.me|(www\.)?messenger\.com|(www\.|m\.|web\.)?facebook\.com)\/[\w.\-/?=&%]+)?$/),
});
const area = z.enum(defaults.rates.map(r => r.area));
const pin = z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) });
const zones = z.array(z.object({
  area, points: z.array(pin).min(3).max(500).refine(simpleRing, 'Draw a boundary without repeated corners or crossing edges.'),
})).max(100);
const menu = z.array(z.object({
  id: string(80), name: string(100), shop: string(100), price, category: string(60),
  image: z.int().min(0), minutes: z.int().min(1).max(1440), available: z.boolean(),
})).max(1000);
const basket = z.object({
  items: z.array(z.object({ id: string(80), qty: z.int().min(1).max(99) })).min(1).max(100),
  area, pin, phone, address: string(300), notes: z.string().trim().max(500).default(''),
});
const requestItem = z.object({
  name: string(requestLimits.name),
  qty: z.int().min(1).max(requestLimits.qty),
  store: z.string().trim().max(requestLimits.store).default(''),
  brand: z.string().trim().max(requestLimits.detail).default(''),
  size: z.string().trim().max(requestLimits.detail).default(''),
  flavor: z.string().trim().max(requestLimits.detail).default(''),
  instructions: z.string().trim().max(requestLimits.note).default(''),
  alternatives: z.string().trim().max(requestLimits.note).default(''),
});
const store = z.object({ name: string(100), pin, address: z.string().trim().max(300).default('') });
const requestQuote = z.object({
  store, pin, area, phone, address: string(300), notes: z.string().trim().max(500).default(''),
});
const requestItems = z.array(requestItem).min(1).max(requestLimits.items);
const jpeg = max => z.string().max(max, 'This photo is too large.').transform(s => Buffer.from(s, 'base64'))
  .refine(b => b.length > 3 && b.readUIntBE(0, 3) === 0xffd8ff, 'Attach a JPEG photo.');
const receiptPhoto = jpeg(940_000), menuPhoto = jpeg(menuPhotos.size);
const remittance = z.object({
  riderId: string(80), requestIds: z.array(string(80)).max(1000), received: price, paid: price.default(0),
  note: z.string().trim().max(300).default(''),
});
const shoppingRequest = z.object({
  quoteId: string(80),
  requestText: z.string().max(requestLimits.text).default(''),
  items: requestItems.optional(),
  instructions: z.string().trim().max(requestLimits.instructions).optional(),
}).refine(input => input.requestText.trim().length > 0 || input.items?.length, {
  message: 'Describe what you would like us to buy.', path: ['requestText'],
});

// Map pictures are the only thing the browser loads from another site. OpenStreetMap needs the referrer.
const pageHeaders = {
  'Content-Security-Policy': "default-src 'self'; img-src 'self' data: https://tile.openstreetmap.org; " +
    "font-src 'self' data:; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
  'X-Frame-Options': 'DENY',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'geolocation=(self), camera=(), microphone=(), payment=()',
};
const loginLimit = { tries: 10, window: 15 * 60000 };
// One home or phone owns a whole IPv6 /64, so its first four groups count as one address.
const network = ip => ip.includes(':') && !ip.includes('.')
  ? [...ip.split('::')[0].split(':'), 0, 0, 0, 0].slice(0, 4).join(':') : ip;
// How long a sign-in lasts without use, in seconds. Admins control money, so theirs is shorter.
const signInTime = role => (role === 'admin' ? 1 : 30) * 86400;
// Failed deliveries caused by the customer before the account is blocked.
const failuresToBlock = 2;
const resetTime = 30 * 60000;
// How long a repeated action is recognised.
const repeatTime = 86400000;
// A rider who forgets to go offline is switched off after this time.
const onlineTime = 12 * 3600000;
// Metres from the delivery pin at which the customer is told the rider is near.
const nearDistance = 500;
const pesos = amount => '₱' + (amount / 100).toLocaleString('en-PH');
// No letters or digits that look or sound alike, because the admin reads the code out on the phone.
const codeLetters = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const cleanCode = code => code.toUpperCase().replace(/[^A-Z0-9]/g, '');
const codeHash = code => createHash('sha256').update(cleanCode(code)).digest('hex');

function simpleRing(points) {
  const n = points.length;
  if (n < 3 || n > 500 || new Set(points.map(p => [p.lat, p.lng].join(','))).size !== n) return false;
  const side = (a, b, p) => (b.lng - a.lng) * (p.lat - a.lat) - (b.lat - a.lat) * (p.lng - a.lng);
  const separate = (a, b, c, d) => Math.max(a, b) < Math.min(c, d) || Math.max(c, d) < Math.min(a, b);
  for (let i = 0; i < n; i++) {
    const a = points[i], b = points[(i + 1) % n];
    if (!side(a, b, points[(i + 2) % n])) return false;
    for (let j = i + 2; j < n; j++) {
      const c = points[j], d = points[(j + 1) % n];
      if (a === d || separate(a.lng, b.lng, c.lng, d.lng) || separate(a.lat, b.lat, c.lat, d.lat)) continue;
      if (side(a, b, c) * side(a, b, d) <= 0 && side(c, d, a) * side(c, d, b) <= 0) return false;
    }
  }
  return true;
}

// Areas the pin may be priced as. Overlapping boundaries never get a price.
function locate(point, custom) {
  const features = custom.map(({ area, points }) => {
    const ring = points.map(({ lat, lng }) => [lng, lat]);
    return { type: 'Feature', properties: { areas: [area] },
      geometry: { type: 'Polygon', coordinates: [[...ring, ring[0]]] } };
  });
  // resolveArea deduplicates tariffs. Count individual custom boundaries first.
  const matches = features.flatMap(feature => resolveArea(point, { features: [feature] }));
  if (matches.length) return matches.length === 1 ? { areas: matches } : { areas: [], overlap: true };
  const areas = resolveArea(point, boundaries);
  if (areas.length === 2 && areas.includes('Crossing Cuevas') && areas.includes('Centro Cuevas')) return { areas };
  return areas.length > 1 ? { areas: [], overlap: true } : { areas };
}

const candidates = (point, custom) => locate(point, custom).areas;

function unique(items) {
  check(new Set(items.map(i => i.id)).size === items.length, 'Duplicate menu entries.', 400);
  return items;
}

function catalogItems(items, catalog) {
  const result = unique(items).map(item => {
    const current = catalog.find(i => i.id === item.id);
    check(current?.available && (item.price === undefined ||
      (current.price === item.price && current.shop === item.shop && current.name === item.name)),
    'The menu changed. Please check your basket and request a fresh quote.', 409);
    return { ...current, qty: item.qty };
  });
  check(result.every(i => i.shop === result[0].shop), 'Choose items from one shop.', 400);
  return result;
}

export async function buildApp({ dbPath = local('data/pasa-buy.sqlite'), now = Date.now, trustProxy = false, maps,
  errorLog = createErrorLog(join(dirname(dbPath), 'errors.log'), { now }), backup, pushPost } = {}) {
  const db = await openDatabase(dbPath);
  const app = Fastify({ trustProxy });
  const backups = backup && createBackups({ db, now, ...backup, onError: error => errorLog.write(error, { route: 'backup' }) });
  const alerts = createAlerts({ db, now, post: pushPost, onError: error => errorLog.write(error, { route: 'alerts' }) });
  app.addHook('onClose', async () => {
    clearInterval(watch);
    alerts.close();
    backups?.stop();
    db.close();
  });
  app.addHook('onRequest', async (req, reply) => {
    reply.headers(pageHeaders);
    if (req.protocol === 'https') reply.header('Strict-Transport-Security', 'max-age=15552000');
  });
  await app.register(cookie);
  await app.register(rateLimit, { global: false });
  const sensitive = { config: { rateLimit: { max: 20, timeWindow: '1 minute' } } };
  const config = key => JSON.parse(db.prepare('SELECT value FROM config WHERE key=?').get(key).value);
  maps ??= createMaps({ key: process.env.GEOAPIFY_KEY, now, usage: {
    read: () => JSON.parse(db.prepare("SELECT value FROM config WHERE key='mapUsage'").get()?.value ?? 'null'),
    write: value => db.prepare(`INSERT INTO config(key, value) VALUES ('mapUsage', ?)
      ON CONFLICT(key) DO UPDATE SET value=excluded.value`).run(JSON.stringify(value)),
  } });
  // Latest rider position of each active booking. Kept in memory only: no history is stored.
  const riderPositions = new Map();
  const record = (user, action, data) => db.prepare('INSERT INTO events(actor, at, action, snapshot) VALUES (?, ?, ?, ?)')
    .run(user.id, now(), action, JSON.stringify(data));
  const persist = (key, value, user) => transaction(db, () => {
    db.prepare('UPDATE config SET value=? WHERE key=?').run(JSON.stringify(value), key);
    record(user, key, value);
    return { [key]: value };
  });
  // Runs an action once for each one-time number, so a repeat after a lost reply changes nothing.
  // The number is saved together with the action: both succeed or neither does.
  const once = ({ user, headers }, work) => transaction(db, () => {
    const key = z.string().min(8).max(80).optional().parse(headers['idempotency-key']);
    if (key) {
      const at = now();
      db.prepare('DELETE FROM sent_actions WHERE at<?').run(at - repeatTime);
      const { changes } = db.prepare('INSERT INTO sent_actions VALUES (?, ?, ?) ON CONFLICT DO NOTHING').run(user.id, key, at);
      if (!changes) return { repeated: true };
    }
    return work();
  });
  app.addHook('onSend', async (req, reply, payload) => {
    if (typeof payload !== 'string' || payload.length < 1024 || !/\bgzip\b/.test(req.headers['accept-encoding'])) return payload;
    reply.headers({ 'content-encoding': 'gzip', vary: 'accept-encoding' });
    return gzipSync(payload);
  });
  app.setErrorHandler((error, req, reply) => {
    if (error instanceof z.ZodError) {
      const { path, message } = error.issues[0];
      return reply.code(400).send({ error: [path.join('.'), message].filter(Boolean).join(' · ') });
    }
    const code = error.statusCode || 500;
    if (code >= 500) {
      errorLog.write(error, { route: req.method + ' ' + (req.routeOptions.url ?? 'unknown'), booking: req.params?.id });
    }
    return reply.code(code).send({ error: code >= 500 ? 'Could not complete this request.' : error.message });
  });
  app.decorateRequest('user', null);
  app.addHook('onRequest', async (req, reply) => {
    if (!req.url.startsWith('/api/')) return;
    reply.header('Cache-Control', 'no-store');
    if (req.method !== 'GET' && req.headers.origin) {
      check(req.headers.origin === req.protocol + '://' + req.host, 'Invalid request origin.');
    }
    if (req.cookies.session) {
      const row = db.prepare(`SELECT u.id, name, email, role, phone, expires,
        EXISTS(SELECT 1 FROM user_blocks WHERE userId=u.id) AS blocked
        FROM sessions s JOIN users u ON u.id=s.userId WHERE token=? AND expires>?`).get(req.cookies.session, now());
      if (!row) return;
      const { expires, blocked, ...user } = row;
      req.user = { ...user, blocked: !!blocked || (user.role === 'customer' && blockedNumbers().has(phoneKey(user.phone))) };
      // Every use extends the sign-in. Saved at most once an hour, because screens refresh every few seconds.
      const until = now() + signInTime(user.role) * 1000;
      if (until - expires >= 3600000) {
        db.prepare('UPDATE sessions SET expires=? WHERE token=?').run(until, req.cookies.session);
        setSession(req, reply, req.cookies.session, user.role);
      }
    }
  });
  // Numbers of blocked and suspended accounts. Another account with the same number is stopped too.
  const blockedNumbers = () => new Set(db.prepare("SELECT phone FROM users JOIN user_blocks ON userId=id WHERE phone<>''")
    .all().map(u => phoneKey(u.phone)));
  const auth = role => ({ preHandler: async req => {
    check(req.user, 'Please sign in.', 401);
    check(!role || req.user.role === role);
  } });
  const admin = auth('admin');
  const customer = auth('customer');
  const buyer = { preHandler: [customer.preHandler, async ({ user }) =>
    check(!user.blocked, 'Your account cannot send new requests. Please contact PASA-BUY.')] };
  const setSession = (req, reply, token, role) => reply.setCookie('session', token, {
    httpOnly: true, sameSite: 'strict', secure: req.protocol === 'https', path: '/', maxAge: signInTime(role),
  });
  const signOut = req => db.prepare('DELETE FROM sessions WHERE token=? OR expires<=?').run(req.cookies.session || '', now());
  function signIn(req, reply, user) {
    signOut(req);
    const token = randomBytes(32).toString('hex');
    db.prepare('INSERT INTO sessions VALUES (?, ?, ?)').run(token, user.id, now() + signInTime(user.role) * 1000);
    setSession(req, reply, token, user.role);
    return { user };
  }
  // Numbers of deleted accounts that were blocked. Slow to calculate, so they cannot be found by trying every number.
  db.prepare("INSERT OR IGNORE INTO config VALUES ('blockedPhones', ?)")
    .run(JSON.stringify({ salt: randomBytes(16).toString('hex'), hashes: [] }));
  const phoneHash = phone => passwordHash(phoneKey(phone), config('blockedPhones').salt);
  async function createUser(body, role) {
    const schema = credentials.extend({ name: string(80), phone });
    const { password, ...input } = schema.parse(body);
    // An admin may still make a rider account with such a number.
    check(role !== 'customer' || (!blockedNumbers().has(phoneKey(input.phone)) &&
      !config('blockedPhones').hashes.includes(await phoneHash(input.phone))),
    'This phone number cannot be used for a new account. Please contact PASA-BUY.');
    const user = { id: randomUUID(), role, ...input };
    const hash = await passwordHash(password);
    const result = db.prepare('INSERT INTO users VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(email) DO NOTHING')
      .run(user.id, user.name, user.email, role, user.phone, hash);
    check(result.changes, 'This email is already registered.' + (role === 'customer' ? ' Try logging in.' : ''), 409);
    return user;
  }
  // Failed sign-ins and reset codes per email and network address, whether or not the account exists, so that
  // wrong guesses from one place cannot lock the owner out elsewhere. Kept in memory only.
  const loginTries = new Map();
  const tryKey = (kind, email, ip) => kind + ' ' + network(ip) + ' ' + email;
  function countTry(key) {
    const at = now();
    if (loginTries.size > 1000) for (const [old, { until }] of loginTries) if (until <= at) loginTries.delete(old);
    const saved = loginTries.get(key);
    const entry = saved?.until > at ? saved : { count: 0, until: at + loginLimit.window };
    check(entry.count < loginLimit.tries, 'Too many attempts for this account. Try again in ' +
      Math.ceil((entry.until - at) / 60000) + ' minutes.', 429);
    // Counted before the slow password check, so parallel guesses cannot slip through.
    entry.count++;
    loginTries.set(key, entry);
  }
  // After a new code from the admin, tries from every address start again.
  const clearTries = email => {
    for (const key of loginTries.keys()) if (key.endsWith(' ' + email)) loginTries.delete(key);
  };
  const signOutEverywhere = id => db.prepare('DELETE FROM sessions WHERE userId=?').run(id);
  const isBlocked = id => !!db.prepare('SELECT 1 FROM user_blocks WHERE userId=?').get(id);
  app.post('/api/register', sensitive, async (req, reply) =>
    signIn(req, reply, await createUser(req.body, 'customer')));
  app.post('/api/login', sensitive, async (req, reply) => {
    const { email, password, role } = credentials.extend({ role: string(30) }).parse(req.body);
    const key = tryKey('login', email, req.ip);
    countTry(key);
    const row = db.prepare('SELECT * FROM users WHERE email=?').get(email);
    const hash = await passwordHash(password, row?.hash.split(':')[0]);
    check(row && timingSafeEqual(Buffer.from(row.hash), Buffer.from(hash)) && row.role === role,
      'Check your role, email and password.', 401);
    check(row.role !== 'rider' || !isBlocked(row.id), 'This rider account is suspended. Please contact the admin.');
    loginTries.delete(key);
    const { hash: hidden, ...user } = row;
    return signIn(req, reply, user);
  });
  app.post('/api/logout', async (req, reply) => {
    signOut(req);
    reply.clearCookie('session', { path: '/', httpOnly: true, sameSite: 'strict' });
    return { user: null };
  });
  app.post('/api/logout-all', auth(), async ({ user }, reply) => {
    signOutEverywhere(user.id);
    reply.clearCookie('session', { path: '/', httpOnly: true, sameSite: 'strict' });
    return { user: null };
  });
  // Uses a one-time code the admin gave by phone. One message for every mistake, so emails cannot be checked here.
  app.post('/api/reset-password', sensitive, async req => {
    const { email, code, password } = credentials.extend({ code: string(20) }).parse(req.body);
    countTry(tryKey('reset', email, req.ip));
    const hash = await passwordHash(password);
    transaction(db, () => {
      const row = db.prepare(`DELETE FROM password_resets WHERE hash=? AND expires>?
        AND userId=(SELECT id FROM users WHERE email=?) RETURNING userId`).get(codeHash(code), now(), email);
      check(row, 'This email and code do not match, or the code has expired. Ask PASA-BUY for a new code.', 400);
      db.prepare('UPDATE users SET hash=? WHERE id=?').run(hash, row.userId);
      signOutEverywhere(row.userId);
      record({ id: row.userId }, 'user.reset-password', { id: row.userId });
    });
    clearTries(email);
    return { changed: true };
  });
  // For an outside monitor: answers only when the database can be read.
  app.get('/api/health', async () => {
    db.prepare('SELECT 1 FROM config LIMIT 1').get();
    return { ok: true };
  });
  app.get('/api/system', admin, async () => ({
    backup: await backups?.status() ?? null,
    // Backup failures have their own message in the backup status.
    errors: errorLog.recent(now() - 86400000).filter(e => e.route !== 'backup'),
  }));
  const accounts = role => db.prepare(`SELECT id, name, email, phone, b.at AS blockedAt, b.reason AS blockReason
    FROM users LEFT JOIN user_blocks b ON b.userId=id WHERE role=? ORDER BY name`).all(role);
  app.get('/api/staff', admin, async () => ({
    riders: accounts('rider'),
  }));
  app.get('/api/customers', admin, async () => {
    const numbers = blockedNumbers();
    return { customers: accounts('customer').map(c => ({ ...c, sameNumber: !c.blockedAt && numbers.has(phoneKey(c.phone)) })) };
  });
  app.put('/api/staff/:id', admin, async ({ user, params, body }) => {
    const input = z.object({ phone }).parse(body);
    const { changes } = db.prepare("UPDATE users SET phone=? WHERE id=? AND role='rider'").run(input.phone, params.id);
    check(changes, 'Rider not found.', 404);
    record(user, 'user.phone', { id: params.id, ...input });
    return input;
  });
  // For customers and riders only, never for another admin.
  function findAccount(id) {
    const target = db.prepare("SELECT id, email, phone, role FROM users WHERE id=? AND role IN ('customer', 'rider')").get(id);
    check(target, 'Account not found.', 404);
    return target;
  }
  const accountAction = (action, run) => app.post('/api/users/:id/' + action, admin,
    async ({ user, params, body }) => transaction(db, () => run(findAccount(params.id), user, body)));
  function block(actor, id, reason) {
    const { changes } = db.prepare('INSERT INTO user_blocks VALUES (?, ?, ?) ON CONFLICT DO NOTHING').run(id, now(), reason);
    if (changes) record(actor, 'user.block', { id, reason });
  }
  accountAction('block', (target, user, body) => {
    const { reason } = z.object({ reason: string(300) }).parse(body);
    if (target.role === 'rider') {
      check(isFree(target.id), 'This rider has an active booking. Move or close it first.', 409);
      signOutEverywhere(target.id);
    }
    block(user, target.id, reason);
    return { blocked: true };
  });
  accountAction('unblock', (target, user) => {
    db.prepare('DELETE FROM user_blocks WHERE userId=?').run(target.id);
    record(user, 'user.unblock', { id: target.id });
    return { blocked: false };
  });
  accountAction('reset-code', (target, user) => {
    const code = Array.from({ length: 8 }, () => codeLetters[randomInt(codeLetters.length)]).join('');
    const expires = now() + resetTime;
    db.prepare('INSERT OR REPLACE INTO password_resets VALUES (?, ?, ?)').run(target.id, codeHash(code), expires);
    clearTries(target.email);
    record(user, 'user.reset-code', { id: target.id });
    return { code: code.slice(0, 4) + '-' + code.slice(4), expires };
  });
  app.post('/api/users/:id/delete', admin, async ({ user, params }) => {
    const hash = await phoneHash(findAccount(params.id).phone);
    return transaction(db, () => {
      const target = findAccount(params.id);
      const { id, role, phone } = target;
      const column = role + 'Id';
      check(role === 'rider' ? isFree(id) : !db.prepare(`
        SELECT 1 FROM orders WHERE customerId=:id AND status NOT IN ('completed', 'cancelled')
        UNION ALL SELECT 1 FROM requests WHERE customerId=:id AND status NOT IN ('completed', 'cancelled', 'failed') LIMIT 1
      `).get({ id }), 'This account has an active booking. Finish or close it first.', 409);
      check(!hasOpenReport(db, column, id), 'Answer the open problem report of this account first.', 409);
      check(role === 'customer' || (!notRemitted(db, column, id) && !carried(db, id)),
        'This rider has an unpaid balance. Settle it under Money first.', 409);
      if (phone && isBlocked(id)) {
        const saved = config('blockedPhones');
        saved.hashes = [...new Set([...saved.hashes, hash])];
        db.prepare("UPDATE config SET value=? WHERE key='blockedPhones'").run(JSON.stringify(saved));
        // The number is gone after this, so its other accounts are blocked by themselves.
        for (const other of accounts('customer')) {
          if (other.id !== id && phoneKey(other.phone) === phoneKey(phone)) block(user, other.id, 'Same number as a deleted blocked account.');
        }
      }
      deleteAccount(db, target, now());
      record(user, 'user.delete', { id, role });
      return { deleted: true };
    });
  });
  app.post('/api/staff', { ...admin, ...sensitive }, async req => {
    const user = await createUser(req.body, 'rider');
    record(req.user, 'staff', user);
    return { user };
  });
  app.put('/api/settings', admin, async req => {
    try { validateSettings(req.body); validateLimits(req.body.limits); }
    catch (error) { check(false, error instanceof TypeError ? 'Invalid settings.' : error.message, 400); }
    const amounts = [
      ...req.body.rates.flatMap(r => [r.day, r.night]),
      ...Object.values(req.body.charges).map(c => c?.amount),
    ];
    check(amounts.every(a => price.safeParse(a).success), 'Invalid tariff amount.', 400);
    return persist('settings', req.body, req.user);
  });
  app.put('/api/menu', admin, async req => persist('menu', unique(menu.parse(req.body?.items)), req.user));
  app.get('/api/zones', admin, async () => ({ zones: config('zones') }));
  app.put('/api/zones', admin, async req => persist('zones', zones.parse(req.body?.zones), req.user));
  app.put('/api/service', admin, async ({ user, body }) => {
    const input = service.safeParse(body);
    const wrong = input.error?.issues[0].path[0];
    check(input.success, wrong === 'messenger' ? 'Use a link that starts with https://m.me/ or https://www.facebook.com/.'
      : wrong === 'phone' ? 'Enter a valid support phone number.' : 'Check the message and hours.', 400);
    const { opens, closes } = input.data;
    check(!opens === !closes && (!opens || opens !== closes), 'Set two different times, or turn off opening hours.', 400);
    return persist('service', input.data, user);
  });
  const checkOpen = () => {
    const closed = closedText(config('service'), now());
    check(!closed, closed, 409);
  };
  app.post('/api/request-quotes', buyer, async ({ user, body }) => {
    checkOpen();
    const input = requestQuote.parse(body);
    check(candidates(input.pin, config('zones')).includes(input.area), 'Confirm a supported destination.', 400);
    const settings = config('settings');
    const far = storeTooFar(input.store.pin, settings.limits.storeKm);
    check(!far, far, 400);
    const amounts = quote({ area: input.area, food: 0 }, settings, now());
    const q = { ...input, ...amounts, id: randomUUID(), kind: 'request-quote' };
    db.prepare('INSERT INTO quotes VALUES (?, ?, ?, ?)').run(q.id, user.id, JSON.stringify(q), JSON.stringify(settings));
    return q;
  });
  app.post('/api/requests', buyer, async ({ user, body }) => transaction(db, () => {
    const input = shoppingRequest.parse(body);
    const row = db.prepare('SELECT * FROM quotes WHERE id=? AND customerId=?').get(input.quoteId, user.id);
    check(row, 'Delivery quote not found.', 404);
    const retry = db.prepare('SELECT snapshot FROM requests WHERE quoteId=?').get(input.quoteId);
    if (retry) return JSON.parse(retry.snapshot);
    checkOpen();
    const q = JSON.parse(row.snapshot);
    const at = now();
    check(q.kind === 'request-quote' && q.store, 'Request a fresh delivery quote.', 409);
    check(isValidQuote(q, at), 'Quote expired. Request a new quote.', 409);
    check(candidates(q.pin, config('zones')).includes(q.area), 'Delivery zone changed. Check your pin.', 409);
    const parsed = parseRequestText(input.requestText);
    check(input.items?.length || parsed.items.length, 'List at least one item you want us to buy.', 400);
    const items = input.items?.length ? input.items : requestItems.parse(parsed.items);
    const request = createRequest({
      quote: q, settings: JSON.parse(row.settings), user,
      requestText: input.requestText, items,
      instructions: input.instructions ?? parsed.instructions,
      reference: uniqueReference(db, at), now: at,
    });
    const result = db.prepare('INSERT INTO requests(id, quoteId, snapshot) VALUES (?, ?, ?) ON CONFLICT DO NOTHING')
      .run(request.id, input.quoteId, JSON.stringify(request));
    check(result.changes, 'Finish or cancel your current request first.', 409);
    record(user, 'request.create', request);
    offerJob(request);
    warnAdmins(request);
    return request;
  }));
  const onlineUntil = id => {
    const row = db.prepare(`SELECT since FROM rider_online JOIN sessions ON token=session
      WHERE rider_online.userId=? AND expires>? AND since>?`).get(id, now(), now() - onlineTime);
    return row ? row.since + onlineTime : null;
  };
  app.put('/api/online', auth('rider'), async ({ user, body, cookies }) => {
    const { online } = z.object({ online: z.boolean() }).parse(body);
    db.prepare('DELETE FROM rider_online WHERE userId=?').run(user.id);
    if (online) db.prepare('INSERT INTO rider_online VALUES (?, ?, ?)').run(user.id, cookies.session, now());
    return { online: onlineUntil(user.id) };
  });
  app.get('/api/push', auth(), async () => ({ key: alerts.publicKey }));
  const endpointInput = z.object({ endpoint: string(2000) });
  app.post('/api/push', auth(), async req => {
    const endpoint = checkEndpoint(endpointInput.parse(req.body).endpoint);
    transaction(db, () => alerts.subscribe(req.user.id, req.cookies.session, endpoint, req.protocol + '://' + req.host));
    return { on: true };
  });
  app.post('/api/push/off', auth(), async ({ user, body }) => {
    alerts.unsubscribe(user.id, endpointInput.parse(body).endpoint);
    return { on: false };
  });
  app.post('/api/alerts', auth(), async ({ user, body }) =>
    ({ alerts: alerts.unseen(user.id, endpointInput.partial().parse(body).endpoint) }));

  const activeRiders = () => accounts('rider').filter(r => !r.blockedAt)
    .map(({ id, name, phone }) => ({ id, name, phone, free: isFree(id), online: !!onlineUntil(id) }));
  // Area, store and fee only. Riders never get customer details before accepting.
  function offerJob(r) {
    for (const rider of activeRiders()) {
      if (!rider.online || !rider.free || r.rejections?.some(x => x.id === rider.id)) continue;
      alerts.add(rider.id, 'job:' + r.id, 'New request in ' + r.area + (r.store ? ': ' + r.store.name : '') +
        '. Delivery fee ' + pesos(r.fee) + '.');
    }
  }
  function warnAdmins(r, riders = activeRiders()) {
    for (const reason of attention(r, { limits: config('settings').limits, riders, now: now() })) {
      // Once for each problem and step.
      const text = reasonText(reason);
      const once = [r.id, stepSince(r), text].join(':');
      for (const { id } of accounts('admin')) alerts.add(id, 'admin:' + r.id, r.reference + ': ' + text, once);
    }
  }
  // Once a day in Manila time, and at every start.
  let cleaned;
  function removeOldDetails() {
    if (cleaned === day(now())) return;
    try {
      transaction(db, () => removeDetails(db, now()));
      cleaned = day(now());
    } catch (error) { errorLog.write(error, { route: 'privacy' }); }
  }
  removeOldDetails();
  const watch = setInterval(() => {
    removeOldDetails();
    try {
      const riders = activeRiders();
      transaction(db, () => {
        for (const row of db.prepare("SELECT snapshot FROM requests WHERE status NOT IN ('completed', 'cancelled')").all()) {
          warnAdmins(JSON.parse(row.snapshot), riders);
        }
      });
    } catch (error) { errorLog.write(error, { route: 'alerts' }); }
  }, 60000).unref();
  // Tells the other people on a booking what just happened.
  function announce(action, r, user, previousRider) {
    const tell = (id, text) => id && id !== user.id && alerts.add(id, 'booking:' + r.id, text);
    const customer = text => tell(r.customerId, text);
    const rider = text => tell(r.riderId, r.reference + ': ' + text);
    const searching = 'Your rider could not continue. We are finding another rider.';
    switch (action) {
      case 'accept': customer(r.riderName + ' accepted your request.'); break;
      case 'release': customer(searching); offerJob(r); break;
      case 'reassign':
        tell(previousRider, r.reference + ': an admin moved this booking to another rider.');
        rider('an admin gave you this booking.');
        customer(r.riderId ? r.riderName + ' is your new rider.' : searching);
        if (!r.riderId) offerJob(r);
        break;
      case 'propose': customer('Your rider checked the list. Please review it so the rider can buy.'); break;
      case 'approve': rider('the customer agreed to the list. You can buy now.'); break;
      case 'return': rider('the customer asked for changes to the list.'); break;
      case 'change-list': rider('the customer ' + (r.listAsk ? 'wants to change' : 'changed') + ' the list. Do not buy yet.'); break;
      case 'take-change': customer('Your rider is checking your changed list.'); break;
      case 'keep-list': customer('Your rider already paid for the food, so your list was not changed.'); break;
      case 'purchase': customer('Your order is bought. Please prepare ' + pesos(r.total) + ' in cash.');
        rider('an admin recorded the purchase for you: ' + pesos(r.food) + ' for food.');
        break;
      case 'deliver': rider('an admin recorded the delivery for you: ' + pesos(r.total) + ' collected.'); break;
      case 'fail': customer('Your delivery could not be finished.'); rider('an admin closed this delivery as failed.'); break;
      case 'settle': rider('the admin has the food. ' + pesos(r.food) + ' is repaid to you.'); break;
      case 'ask-cancel': rider('the customer asked to cancel. Do not buy yet.'); break;
      case 'decline-cancel': customer('Your booking was not cancelled. Open the app to see why.'); rider('not cancelled. You can continue.'); break;
      case 'cancel': customer('Your booking was cancelled.'); rider('this booking was cancelled. Do not buy.'); break;
    }
    warnAdmins(r);
  }
  const trackable = ['claimed', 'approval', 'confirmed', 'purchased'];
  // One active trip per rider across shopping requests and legacy orders.
  const isFree = id => !db.prepare(`
    SELECT 1 FROM orders WHERE riderId=:id AND status NOT IN ('completed', 'cancelled')
    UNION ALL SELECT 1 FROM requests WHERE riderId=:id AND status NOT IN ('completed', 'cancelled', 'failed') LIMIT 1
  `).get({ id });
  const checkFree = user => check(isFree(user.id), 'Finish your current delivery before claiming another order.', 409);
  app.post('/api/requests/:id/:action', auth(), async ({ user, params, body, headers }) => once({ user, headers }, () => {
    const row = db.prepare(`SELECT r.snapshot, q.snapshot AS quoted, q.settings
      FROM requests r JOIN quotes q ON r.quoteId=q.id WHERE r.id=?`).get(params.id);
    check(row, 'Shopping request not found.', 404);
    let rider;
    if (params.action === 'reassign' && body?.riderId) {
      rider = db.prepare("SELECT id, name FROM users WHERE id=? AND role='rider'").get(string(80).parse(body.riderId));
      check(rider, 'Rider not found.', 404);
      check(!isBlocked(rider.id), rider.name + ' is suspended.', 409);
    }
    const before = JSON.parse(row.snapshot);
    const { riderId } = before;
    const request = transitionRequest(before, params.action, body, user,
      { quoted: JSON.parse(row.quoted), settings: JSON.parse(row.settings), rider }, now());
    if (rider) check(isFree(rider.id), rider.name + ' has another active delivery.', 409);
    if (params.action === 'accept') {
      check(onlineUntil(user.id), 'Go online first to accept requests.', 409);
      checkFree(user);
    }
    // An admin may leave out a photo, for example when the rider's phone is dead.
    if (params.action === 'purchase') {
      if (user.role === 'rider' || body.photo) {
        db.prepare('INSERT INTO request_receipts VALUES (?, ?)').run(request.id, receiptPhoto.parse(body.photo));
      } else request.purchase.photo = false;
    }
    if (params.action === 'fail' && (user.role === 'rider' || body.photo)) {
      db.prepare('INSERT INTO request_failure_photos VALUES (?, ?)').run(request.id, receiptPhoto.parse(body.photo));
      request.failure.photo = true;
    }
    db.prepare('UPDATE requests SET snapshot=? WHERE id=?').run(JSON.stringify(request), request.id);
    record(user, 'request.' + params.action, request);
    announce(params.action, request, user, riderId);
    if (params.action === 'fail') {
      // "Other" is not the customer's fault, for example an accident on the way.
      const { failures } = db.prepare(`SELECT count(*) AS failures FROM requests WHERE customerId=? AND status='failed'
        AND json_extract(snapshot, '$.failure.reason')<>'other'`).get(request.customerId);
      if (request.failure.reason !== 'other' && failures >= failuresToBlock) {
        block(user, request.customerId, 'Blocked automatically after ' + failures + ' failed deliveries.');
      }
    }
    if (!trackable.includes(request.status) || request.riderId !== riderId) riderPositions.delete(request.id);
    return viewRequest(request, user, now());
  }));
  // Only the customer, the assigned rider and admins may open a request's chat or receipt.
  function participant(user, id) {
    const row = db.prepare('SELECT snapshot FROM requests WHERE id=?').get(id);
    check(row, 'Shopping request not found.', 404);
    const request = JSON.parse(row.snapshot);
    check(user.role === 'admin' || user.id === request.customerId || user.id === request.riderId);
    return request;
  }
  const perUser = max => ({ ...auth(), config: { rateLimit: {
    max, timeWindow: '1 minute', keyGenerator: req => req.user?.id ?? req.ip,
  } } });
  function riderTrip(user, id) {
    const request = participant(user, id);
    check(user.id === request.riderId);
    check(trackable.includes(request.status), 'This booking has ended.', 409);
    return request;
  }
  app.post('/api/requests/:id/location', perUser(60), async ({ user, params, body }) => {
    const position = pin.extend({ accuracy: z.number().min(0).max(1e6) }).parse(body);
    const request = riderTrip(user, params.id);
    riderPositions.set(request.id, { ...position, at: now() });
    if (request.status === 'purchased' && progress([request.pin, request.pin], position).off <= nearDistance) {
      alerts.add(request.customerId, 'booking:' + request.id, 'Your rider is near. Please prepare ' + pesos(request.total) + ' in cash.',
        'near:' + request.id + ':' + user.id);
    }
    return { saved: true };
  });
  // Only the booking's customer and admins may follow the rider.
  app.get('/api/requests/:id/location', auth(), async ({ user, params }) => {
    const request = participant(user, params.id);
    check(user.role !== 'rider');
    const position = trackable.includes(request.status) && riderPositions.get(request.id);
    if (!position) return { position: null };
    const { at, ...rest } = position;
    return { position: { ...rest, seconds: Math.round((now() - at) / 1000) } };
  });
  // To the store first, then to the customer once the purchase is recorded.
  app.post('/api/requests/:id/route', perUser(12), async ({ user, params, body }) => {
    const from = pin.parse(body);
    const request = riderTrip(user, params.id);
    const to = request.status === 'purchased' ? request.pin : request.store?.pin;
    check(to, 'This booking has no store pin.', 409);
    return maps.route(from, to);
  });
  app.get('/api/requests/:id/timeline', admin, async ({ user, params }) => {
    participant(user, params.id);
    return { events: timeline(db, params.id) };
  });
  app.get('/api/requests/:id/messages', auth(), async ({ user, params }) => {
    const request = participant(user, params.id);
    check(user.role !== 'rider' || !detailsOver(request, now()), 'Chat is hidden 24 hours after a booking ends.');
    // A replacement rider must not read the previous rider's conversation.
    const since = user.role === 'rider' ? request.claimedAt : 0;
    return { messages: db.prepare(`SELECT m.id, m.at, m.body, u.name, u.role,
      EXISTS (SELECT 1 FROM message_photos WHERE messageId=m.id) AS photo FROM request_messages m
      JOIN users u ON u.id=m.senderId WHERE requestId=? AND at>=? ORDER BY m.id`).all(params.id, since) };
  });
  app.post('/api/requests/:id/messages', { ...auth(), config: { rateLimit: { max: 60, timeWindow: '1 minute' } } },
    async ({ user, params, body, headers }) => once({ user, headers }, () => {
      const message = string(1000).parse(body?.body);
      const request = participant(user, params.id);
      check(request.riderId && request.status !== 'cancelled', 'Chat opens when a rider accepts the request.', 409);
      check(!detailsOver(request, now()), 'Chat closes 24 hours after a booking ends.', 409);
      db.prepare('INSERT INTO request_messages(requestId, senderId, at, body) VALUES (?, ?, ?, ?)')
        .run(params.id, user.id, now(), message);
      const from = user.role === 'customer' ? 'the customer' : user.name;
      for (const id of [request.customerId, request.riderId]) {
        if (id !== user.id) alerts.add(id, 'chat:' + request.id, 'New message from ' + from + '. ' + request.reference);
      }
      return { sent: true };
    }));
  // A photo of the store's menu is a chat message with a picture. It is never read or turned into items or prices.
  const photosOf = (id, since) => db.prepare(`SELECT id FROM request_messages JOIN message_photos ON messageId=id
    WHERE requestId=? AND at>=? ORDER BY id`).all(id, since).map(m => m.id);
  app.post('/api/requests/:id/menu-photo', perUser(30), async ({ user, params, body, headers }) => once({ user, headers }, () => {
    const image = menuPhoto.parse(body?.photo);
    const request = riderTrip(user, params.id);
    check(request.status !== 'purchased', 'The food is already bought, so menu photos are closed.', 409);
    check(photosOf(request.id, request.claimedAt).length < menuPhotos.count,
      'You can send up to ' + menuPhotos.count + ' menu photos for one booking.', 409);
    const { lastInsertRowid: id } = db.prepare('INSERT INTO request_messages(requestId, senderId, at, body) VALUES (?, ?, ?, ?)')
      .run(request.id, user.id, now(), 'Menu photo');
    db.prepare('INSERT INTO message_photos VALUES (?, ?)').run(id, image);
    alerts.add(request.customerId, 'chat:' + request.id, 'Your rider sent a photo of the menu. ' + request.reference);
    return { id: Number(id) };
  }));
  app.get('/api/requests/:id/photos/:message', auth(), async ({ user, params }, reply) => {
    const request = participant(user, params.id);
    // The same limits as the chat: not after 24 hours, and nothing from an earlier rider.
    check(user.role !== 'rider' || !detailsOver(request, now()), 'Chat is hidden 24 hours after a booking ends.');
    const row = db.prepare(`SELECT image FROM message_photos JOIN request_messages ON id=messageId
      WHERE id=? AND requestId=? AND at>=?`).get(params.message, params.id, user.role === 'rider' ? request.claimedAt : 0);
    // Not loaded again on every screen, which matters on slow data. Another sign-in never gets the saved copy.
    if (row) reply.headers({ 'Cache-Control': 'private, max-age=3600', vary: 'cookie' });
    return sendPhoto(reply, row);
  });
  app.post('/api/requests/:id/read', auth(), async ({ user, params, body }) => {
    const { lastId } = z.object({ lastId: z.int().min(1) }).parse(body);
    participant(user, params.id);
    db.prepare(`INSERT INTO chat_reads VALUES (?, ?, ?)
      ON CONFLICT DO UPDATE SET lastId=max(lastId, excluded.lastId)`).run(params.id, user.id, lastId);
    return { read: true };
  });
  function unreadMessages(user, r) {
    return db.prepare(`SELECT count(*) AS n FROM request_messages WHERE requestId=:id AND senderId<>:user AND at>=:since
      AND id>coalesce((SELECT lastId FROM chat_reads WHERE requestId=:id AND userId=:user), 0)`)
      .get({ id: r.id, user: user.id, since: user.role === 'rider' ? r.claimedAt : 0 }).n;
  }
  // Only the customer and admins see reports. Riders are never told about them.
  app.post('/api/requests/:id/report', auth('customer'), async ({ user, params, body, headers }) => once({ user, headers }, () => {
    const input = z.object({ kind: z.enum(Object.keys(problems)), text: string(1000) }).parse(body);
    const request = participant(user, params.id);
    check(request.riderId, 'No rider has this request yet. Contact support instead.', 409);
    check(!detailsOver(request, now()), 'Problems can be reported until 24 hours after a booking ends. Contact support instead.', 409);
    const report = { id: randomUUID(), requestId: request.id, at: now(), ...input };
    const { changes } = db.prepare('INSERT INTO reports(id, requestId, at, kind, text) VALUES (?, ?, ?, ?, ?) ON CONFLICT DO NOTHING')
      .run(report.id, report.requestId, report.at, report.kind, report.text);
    check(changes, 'You already reported a problem with this booking. Please wait for the answer.', 409);
    record(user, 'report.create', report);
    for (const { id } of accounts('admin')) {
      alerts.add(id, 'report:' + report.id, request.reference + ': Customer reported a problem: ' + problems[report.kind] + '.');
    }
    return { id: report.id };
  }));
  const openReport = id => {
    const report = db.prepare('SELECT * FROM reports WHERE id=?').get(id);
    check(report, 'Report not found.', 404);
    check(!report.closedAt, 'This report is already closed.', 409);
    return report;
  };
  app.post('/api/reports/:id/notes', admin, async ({ user, params, body, headers }) => once({ user, headers }, () => {
    const { notes } = z.object({ notes: z.string().trim().max(2000) }).parse(body);
    const { id } = openReport(params.id);
    db.prepare('UPDATE reports SET notes=? WHERE id=?').run(notes, id);
    record(user, 'report.notes', { id, notes });
    return { id };
  }));
  // `refund` is what PASA-BUY gave back outside the app. It is a record only: earnings and remittance stay the same.
  app.post('/api/reports/:id/close', admin, async ({ user, params, body, headers }) => once({ user, headers }, () => {
    const { answer, refund } = z.object({ answer: string(1000), refund: price.default(0) }).parse(body);
    const report = openReport(params.id);
    const request = participant(user, report.requestId);
    const paid = request.status === 'completed' ? request.total : 0;
    const { given } = db.prepare('SELECT coalesce(sum(refund), 0) AS given FROM reports WHERE requestId=?').get(request.id);
    check(given + refund <= paid, 'The customer paid ' + pesos(paid) + ' for this booking. You cannot give back more than that.', 400);
    db.prepare('UPDATE reports SET answer=?, refund=?, closedAt=?, closedBy=? WHERE id=?')
      .run(answer, refund, now(), user.id, report.id);
    record(user, 'report.close', { id: report.id, answer, refund });
    alerts.add(request.customerId, 'report:' + report.id, 'PASA-BUY answered your problem report. Open My requests to read it.');
    return { id: report.id };
  }));
  function visibleReports(user) {
    const found = new Map();
    if (user.role === 'rider') return found;
    for (const { requestId, notes, closedBy, ...report } of db.prepare(`SELECT reports.* FROM reports JOIN requests ON requests.id=requestId
      WHERE :user IS NULL OR customerId=:user ORDER BY at`).all({ user: user.role === 'admin' ? null : user.id })) {
      if (!found.has(requestId)) found.set(requestId, []);
      found.get(requestId).push(user.role === 'admin' ? { ...report, notes } : report);
    }
    return found;
  }
  const sendPhoto = (reply, row) => {
    check(row, 'No photo yet.', 404);
    return reply.type('image/jpeg').send(Buffer.from(row.image));
  };
  app.get('/api/requests/:id/receipt', auth(), async ({ user, params }, reply) => {
    participant(user, params.id);
    return sendPhoto(reply, db.prepare('SELECT image FROM request_receipts WHERE requestId=?').get(params.id));
  });
  app.get('/api/requests/:id/failure-photo', auth(), async ({ user, params }, reply) => {
    participant(user, params.id);
    check(user.role !== 'customer');
    return sendPhoto(reply, db.prepare('SELECT image FROM request_failure_photos WHERE requestId=?').get(params.id));
  });
  // What the rider must remit. Negative for a failed delivery: PASA-BUY owes the rider the food cost.
  const remitDue = r => r.status === 'failed' ? -r.food : r.platform;
  app.get('/api/remittances', auth(), async ({ user }) => {
    check(user.role !== 'customer');
    const scope = user.role === 'admin' ? null : user.id;
    const bookings = db.prepare(`SELECT r.snapshot, i.remittanceId FROM requests r
      LEFT JOIN remittance_items i ON i.requestId=r.id
      WHERE status IN ('completed', 'failed') AND (:scope IS NULL OR riderId=:scope) ORDER BY r.rowid DESC`).all({ scope });
    return {
      bookings: bookings.map(row => {
        const r = JSON.parse(row.snapshot);
        const failed = r.status === 'failed';
        return { id: r.id, reference: r.reference, riderId: r.riderId, riderName: r.riderName, failed,
          waiting: failed && !r.failure.settledAt, completedAt: failed ? r.failure.at : r.completedAt,
          collected: failed ? 0 : r.total, food: r.food, riderPay: failed ? 0 : r.riderPay, due: remitDue(r),
          remittanceId: row.remittanceId };
      }),
      remittances: db.prepare(`SELECT m.*, u.name AS riderName, a.name AS adminName FROM remittances m
        JOIN users u ON u.id=m.riderId JOIN users a ON a.id=m.adminId
        WHERE :scope IS NULL OR m.riderId=:scope ORDER BY m.rowid DESC`).all({ scope }),
    };
  });
  app.post('/api/remittances', admin, async ({ user, body, headers }) => once({ user, headers }, () => {
    const input = remittance.parse(body);
    const ids = new Set(input.requestIds);
    check(ids.size || input.received || input.paid, 'Choose bookings or enter the cash amount.', 400);
    check(!input.received || !input.paid, 'Enter cash received or cash paid, not both.', 400);
    check(db.prepare("SELECT 1 FROM users WHERE id=? AND role='rider'").get(input.riderId), 'Rider not found.', 404);
    let due = 0;
    for (const id of ids) {
      const row = db.prepare(`SELECT snapshot FROM requests WHERE id=? AND riderId=? AND status IN ('completed', 'failed')
        AND id NOT IN (SELECT requestId FROM remittance_items)`).get(id, input.riderId);
      const request = row && JSON.parse(row.snapshot);
      check(row && (request.status === 'completed' || request.failure.settledAt),
        'A booking was already remitted or is not completed. Refresh and try again.', 409);
      due += remitDue(request);
    }
    check(input.received - input.paid === due || input.note, 'Explain why the cash differs from the amount due.', 400);
    const saved = { id: randomUUID(), riderId: input.riderId, adminId: user.id, at: now(), due,
      received: input.received, paid: input.paid, note: input.note };
    db.prepare(`INSERT INTO remittances(id, riderId, adminId, at, due, received, paid, note)
      VALUES (:id, :riderId, :adminId, :at, :due, :received, :paid, :note)`).run(saved);
    for (const id of ids) db.prepare('INSERT INTO remittance_items VALUES (?, ?)').run(id, saved.id);
    record(user, 'remittance', { ...saved, requestIds: [...ids] });
    return saved;
  }));

  function visibleOrders(user) {
    if (!user) return [];
    const where = user.role === 'admin' ? '' : user.role === 'rider'
      ? "WHERE status='open' OR riderId=?" : 'WHERE customerId=?';
    const rows = db.prepare('SELECT snapshot FROM orders ' + where + ' ORDER BY rowid DESC')
      .all(...(where ? [user.id] : []));
    return rows.map(row => {
      const order = JSON.parse(row.snapshot);
      if (user.role === 'rider' && (order.status === 'open' || detailsOver(order, now()))) hideCustomer(order);
      return order;
    });
  }
  function visibleRequests(user) {
    if (!user) return [];
    const where = user.role === 'admin' ? '' : user.role === 'rider'
      ? "WHERE status='open' OR riderId=?" : 'WHERE customerId=?';
    const online = user.role === 'rider' && onlineUntil(user.id);
    const reports = visibleReports(user);
    const phones = new Map(user.role === 'rider' ? [] :
      db.prepare("SELECT id, phone FROM users WHERE role='rider'").all().map(r => [r.id, r.phone]));
    return db.prepare('SELECT snapshot FROM requests ' + where + ' ORDER BY rowid DESC')
      .all(...(where ? [user.id] : []))
      .map(row => JSON.parse(row.snapshot))
      .filter(r => !(user.role === 'rider' && r.status === 'open' && (!online || r.rejections?.some(x => x.id === user.id))))
      .map(r => {
        const view = viewRequest(r, user, now());
        if (reports.has(r.id)) view.reports = reports.get(r.id);
        if (user.role !== 'admin' && r.riderId && !view.chatClosed) view.unread = unreadMessages(user, r);
        if (user.role !== 'admin' && trackable.includes(r.status)) view.menuPhotos = photosOf(r.id, user.role === 'rider' ? r.claimedAt : 0);
        // The customer may call the rider from acceptance until the chat closes.
        const phone = (user.role === 'admin' || !view.chatClosed) && phones.get(r.riderId);
        return phone ? { ...view, riderPhone: phone } : view;
      });
  }
  app.get('/api/state', async ({ user, headers }, reply) => {
    const state = readState(user);
    // Screens ask every few seconds. When nothing changed, only the time is sent.
    const tag = '"' + createHash('sha256').update(JSON.stringify(state)).digest('base64url') + '"';
    const serverTime = now();
    reply.headers({ etag: tag, 'x-server-time': serverTime });
    if (headers['if-none-match']?.replace(/^W\//, '') === tag) return reply.code(304).send();
    return { ...state, serverTime };
  });
  const availability = () => {
    const online = activeRiders().filter(r => r.online);
    return !online.length ? 'none' : online.some(r => r.free) ? 'free' : 'busy';
  };
  const readState = user => ({
    user, menu: config('menu'), settings: config('settings'), orders: visibleOrders(user),
    requests: visibleRequests(user),
    ...(user?.role === 'admin' && {
      riders: activeRiders(),
    }),
    service: { ...config('service'), closed: closedText(config('service'), now()) },
    ...(user?.role === 'rider' && { online: onlineUntil(user.id) }),
    ...((!user || user.role === 'customer') && { availability: availability() }),
    alert: user && alerts.latest(user.id),
  });
  app.get('/api/revenue', admin, async () => {
    const totals = { food: 0, fee: 0, total: 0, platform: 0, riderPay: 0 };
    const rows = db.prepare(`SELECT snapshot FROM orders WHERE status='completed'
      UNION ALL SELECT snapshot FROM requests WHERE status='completed'`).all();
    for (const row of rows) {
      const order = JSON.parse(row.snapshot);
      for (const key of Object.keys(totals)) totals[key] += order[key];
    }
    return { ...totals, count: rows.length };
  });
  app.post('/api/locate', async ({ body }) => {
    const found = locate(body, config('zones'));
    const { areas } = found;
    const area = areas.includes(body?.area) ? body.area : areas.length === 1 ? areas[0] : null;
    return { ...found, estimate: area ? quote({ area, food: 0 }, config('settings'), now()) : null };
  });
  app.post('/api/address', { config: { rateLimit: { max: 30, timeWindow: '1 minute' } } },
    async ({ body }) => maps.address(pin.parse(body)));
  app.post('/api/quotes', buyer, async ({ user, body }) => {
    const input = basket.parse(body);
    check(candidates(input.pin, config('zones')).includes(input.area), 'Confirm a supported destination.', 400);
    const items = catalogItems(input.items, config('menu'));
    const settings = config('settings');
    const amounts = quote({ area: input.area, food: subtotal(items) }, settings, now());
    const q = { ...input, ...amounts, id: randomUUID(), items };
    db.prepare('INSERT INTO quotes VALUES (?, ?, ?, ?)').run(q.id, user.id, JSON.stringify(q), JSON.stringify(settings));
    return q;
  });
  app.post('/api/orders', buyer, async ({ user, body }) => transaction(db, () => {
    const quoteId = string(80).parse(body?.quoteId);
    const row = db.prepare('SELECT * FROM quotes WHERE id=? AND customerId=?').get(quoteId, user.id);
    check(row, 'Quote not found.', 404);
    const retry = db.prepare('SELECT snapshot FROM orders WHERE quoteId=?').get(quoteId);
    if (retry) return JSON.parse(retry.snapshot);
    const q = JSON.parse(row.snapshot);
    const at = now();
    check(isValidQuote(q, at), 'Quote expired. Request a new quote.', 409);
    catalogItems(q.items, config('menu'));
    check(candidates(q.pin, config('zones')).includes(q.area), 'Delivery zone changed. Check your pin.', 409);
    const order = createOrder(q, user, JSON.parse(row.settings), at);
    const result = db.prepare('INSERT INTO orders(id, quoteId, snapshot) VALUES (?, ?, ?) ON CONFLICT DO NOTHING')
      .run(order.id, quoteId, JSON.stringify(order));
    check(result.changes, 'Complete or cancel your current COD order first.', 409);
    record(user, 'place', order);
    return order;
  }));
  app.post('/api/orders/:id/:action', auth(), async ({ user, params, body }) => transaction(db, () => {
    const row = db.prepare('SELECT o.snapshot, q.settings FROM orders o JOIN quotes q ON o.quoteId=q.id WHERE o.id=?')
      .get(params.id);
    check(row, 'Order not found.', 404);
    if (params.action === 'claim') checkFree(user);
    const order = transition(JSON.parse(row.snapshot), params.action, body, user, JSON.parse(row.settings), now());
    db.prepare('UPDATE orders SET snapshot=? WHERE id=?').run(JSON.stringify(order), order.id);
    record(user, params.action, order);
    return order;
  }));
  if (existsSync(local('dist'))) {
    await app.register(serve, {
      root: local('dist'),
      // The build writes a compressed copy next to each text file.
      preCompressed: true,
      // Built files have a new name after every change, so phones may keep them.
      setHeaders: (reply, path) => {
        if (/[\\/]assets[\\/]/.test(path)) reply.header('Cache-Control', 'public, max-age=31536000, immutable');
      },
    });
  }
  backups?.start();
  return app;
}
