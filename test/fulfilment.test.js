import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createPublicKey, verify } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { gunzipSync } from 'node:zlib';
import { buildApp } from '../server/app.js';
import { parseRequestText } from '../shared/requests.js';
import { attention, reasonText, waitText } from '../shared/attention.js';
import { migrations, runMigrations } from '../server/migrations.js';
import { defaults } from '../server/pricing.js';
import boundaries from '../server/areas.json' with { type: 'json' };

const delivery = {
  store: { name: 'Minute Burger', pin: { lat: 8.0461, lng: 126.0622 }, address: 'National Highway' },
  pin: { lat: 8.0445, lng: 126.063 }, area: 'Trento', address: 'Near the market', phone: '09123456789', notes: 'Blue gate',
};
const photo = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]).toString('base64');
const list = { items: [{ name: 'Burger', qty: 2, price: 9000, from: 0 }, { name: 'Fries', qty: 1, price: 6000, from: 1 }] };

async function setup(t) {
  const dir = mkdtempSync(join(tmpdir(), 'pasa-fulfil-'));
  const dbPath = join(dir, 'db.sqlite');
  let time = Date.parse('2026-01-01T10:00:00+08:00');
  const routes = [];
  const maps = { route: async (from, to) => { routes.push(to); return { line: [from, to], distance: 1, time: 1 }; } };
  const pushed = [];
  const push = { status: 201 };
  const pushPost = async (url, options) => { pushed.push({ url, ...options }); return { status: push.status, ok: push.status < 300 }; };
  let app = await buildApp({ dbPath, maps, pushPost, now: () => ++time });
  t.after(async () => { await app.close(); rmSync(dir, { recursive: true, force: true }); });
  const client = () => {
    let cookies = {};
    const call = async (path, payload, status = 200, method = payload ? 'POST' : 'GET') => {
      const res = await app.inject({ method, url: '/api' + path, cookies, payload });
      assert.equal(res.statusCode, status, method + ' ' + path + ' ' + res.body);
      if (res.cookies.length) cookies = { [res.cookies[0].name]: res.cookies[0].value };
      return res.headers['content-type'].includes('json') ? res.json() : res;
    };
    call.cookies = () => cookies;
    return call;
  };
  const passwords = Object.fromEntries(readFileSync(join(dir, 'accounts.txt'), 'utf8').trim()
    .split(/\r?\n/).map(line => line.split(' ')));
  const staff = async role => {
    const call = client(), email = role + '@pasabuy.local';
    call.user = (await call('/login', { role, email, password: passwords[email] })).user;
    return call;
  };
  const admin = await staff('admin'), rider = await staff('rider');
  const password = 'test-password';
  await admin('/staff', { name: 'Second Rider', email: 'r2@test.test', password, phone: '09170000002' });
  const rider2 = client();
  await rider2('/login', { role: 'rider', email: 'r2@test.test', password });
  for (const call of [rider, rider2]) await call('/online', { online: true }, 200, 'PUT');
  const customer = async name => {
    const call = client();
    await call('/register', { name, email: name + '@test.test', password, phone: delivery.phone });
    return call;
  };
  const send = async (call, requestText = '2 Burger\n1 Fries') => {
    const quote = await call('/request-quotes', delivery);
    return call('/requests', { quoteId: quote.id, requestText });
  };
  const act = (call, r, action, body = {}, status = 200) => call('/requests/' + r.id + '/' + action, body, status);
  return {
    admin, rider, rider2, buyer: await customer('sam'), customer, send, act, dbPath, routes, client, password, adminPassword: passwords['admin@pasabuy.local'], pushed, push,
    inject: options => app.inject(options), sessionOf: call => call.cookies(),
    advance: ms => { time += ms; },
    restart: async () => { await app.close(); app = await buildApp({ dbPath, now: () => ++time }); },
  };
}

test('accept and reject are rider-only, private, exclusive and limited to one active trip', async t => {
  const { admin, rider, rider2, buyer, customer, send, act, dbPath, restart } = await setup(t);
  const other = await customer('ana');
  const first = await send(buyer), second = await send(other);
  for (const call of [admin, buyer]) for (const action of ['accept', 'reject']) await act(call, first, action, {}, 403);

  const rejected = await act(rider, first, 'reject');
  for (const key of ['pin', 'address', 'phone', 'notes', 'customerName', 'customerId', 'rejections']) assert.equal(rejected[key], undefined);
  assert.deepEqual((await rider('/state')).requests.map(r => r.id), [second.id]);
  await act(rider, first, 'accept', {}, 409);
  assert.equal((await buyer('/state')).requests[0].rejections, undefined);
  assert.equal((await admin('/state')).requests.find(r => r.id === first.id).rejections[0].kind, 'reject');

  const accepted = await act(rider2, first, 'accept');
  assert.equal(accepted.status, 'claimed');
  assert.equal(accepted.riderName, 'Second Rider');
  assert.equal(accepted.address, delivery.address);
  assert.deepEqual(accepted.store, delivery.store);
  assert.ok(accepted.claimedAt);
  await act(rider, first, 'reject', {}, 409);
  assert.match((await act(rider2, second, 'accept', {}, 409)).error, /current delivery/);
  await act(buyer, first, 'cancel', {}, 409);
  await restart();
  assert.equal((await rider2('/state')).requests.find(r => r.id === first.id).status, 'claimed');
  assert.ok(!(await rider('/state')).requests.some(r => r.id === first.id));

  // The limit also spans the legacy order workflow, in both directions.
  const buy = async call => call('/orders', { quoteId: (await call('/quotes', { ...delivery, items: [{ id: 'item1', qty: 1 }] })).id });
  const order = await buy(other);
  await rider2('/orders/' + order.id + '/claim', {}, 409);
  await rider('/orders/' + order.id + '/claim', {});
  await act(rider, second, 'accept', {}, 409);

  await act(admin, first, 'cancel', {}, 400);
  assert.equal((await act(admin, first, 'cancel', { reason: 'Fake booking' })).cancelReason, 'Fake booking');
  await act(rider2, second, 'accept');
  const db = new DatabaseSync(dbPath, { readOnly: true });
  const actions = db.prepare("SELECT action FROM events WHERE action LIKE 'request.%' ORDER BY id").all().map(e => e.action);
  db.close();
  assert.deepEqual(actions, ['request.create', 'request.create', 'request.reject', 'request.accept', 'request.cancel', 'request.accept']);
});

test('nothing can be bought until the customer agrees, and every change needs a new agreement', async t => {
  const { rider, rider2, buyer, customer, send, act } = await setup(t);
  const sent = await send(buyer);
  await act(rider, sent, 'accept');
  const buy = { prices: [9000, 6000], receipt: 'OR-1', photo };
  await act(rider, sent, 'purchase', buy, 409);
  await act(rider2, sent, 'propose', list, 403);
  await act(rider, sent, 'propose', { items: [{ name: 'Burger', qty: 2, price: 0 }] }, 400);
  let r = await act(rider, sent, 'propose', { ...list, volume: true, shops: 3 });
  assert.equal(r.status, 'approval');
  assert.deepEqual(r.proposal.extras.map(e => [e.code, e.amount]), [['store', 3000], ['volume', 2000]]);
  assert.equal(r.proposal.total, 24000 + 4500 + 5000);
  assert.equal(r.fee, 4500);
  await act(rider, sent, 'purchase', buy, 409);
  await act(rider, sent, 'approve', { proposalId: r.proposal.id }, 403);
  await act(await customer('ana'), sent, 'approve', { proposalId: r.proposal.id }, 403);
  await act(buyer, sent, 'return', { proposalId: r.proposal.id }, 400);
  await act(buyer, sent, 'return', { proposalId: r.proposal.id, reason: 'One shop only' });

  const stale = (await act(rider, sent, 'propose', list)).proposal.id;
  r = await act(rider, sent, 'propose', { items: [list.items[0], { name: 'Potato wedges', qty: 1, price: 6000 }] });
  assert.deepEqual(r.proposal.missing, ['Fries']);
  await act(buyer, sent, 'approve', { proposalId: stale }, 409);
  r = await act(buyer, sent, 'approve', { proposalId: r.proposal.id });
  assert.equal(r.status, 'confirmed');
  assert.equal(r.request.text, '2 Burger\n1 Fries');
  assert.equal(r.request.items[1].name, 'Fries');
  assert.equal(r.approvals.length, 2);

  await act(rider, sent, 'purchase', { ...buy, prices: [9001, 1] }, 409);
  await act(rider, sent, 'purchase', { ...buy, photo: Buffer.from('<svg>').toString('base64') }, 400);
  assert.equal((await buyer('/state')).requests[0].status, 'confirmed');
  r = await act(rider, sent, 'purchase', { ...buy, prices: [8500, 6000] });
  assert.equal(r.food, 23000);
  assert.equal(r.total, 27500);
  assert.equal(r.agreed.food, 24000);
  await act(rider, sent, 'propose', list, 409);
  const image = await buyer('/requests/' + sent.id + '/receipt');
  assert.equal(image.headers['content-type'], 'image/jpeg');
  assert.equal(image.rawPayload.toString('base64'), photo);
  await rider2('/requests/' + sent.id + '/receipt', undefined, 403);
});

test('an unreachable customer reopens the request without exposing the earlier chat', async t => {
  const { rider, rider2, buyer, admin, send, act } = await setup(t);
  const sent = await send(buyer), chat = '/requests/' + sent.id + '/messages';
  await buyer(chat, { body: 'Hello?' }, 409);
  await act(rider, sent, 'accept');
  await rider(chat, { body: 'Is this list right?' });
  await buyer(chat, { body: 'Yes <b>po</b>' });
  await rider2(chat, undefined, 403);
  assert.deepEqual((await rider(chat)).messages.map(m => [m.role, m.body]), [['rider', 'Is this list right?'], ['customer', 'Yes <b>po</b>']]);
  await act(rider, sent, 'propose', { ...list, volume: true });
  await act(rider, sent, 'release', {}, 400);
  const released = await act(rider, sent, 'release', { reason: 'No answer after 3 calls' });
  assert.equal(released.phone, undefined);
  await rider(chat, undefined, 403);
  await act(rider, sent, 'accept', {}, 409);
  const next = await act(rider2, sent, 'accept');
  assert.equal(next.fee, 4500);
  assert.equal(next.proposal, null);
  assert.deepEqual((await rider2(chat)).messages, []);
  assert.equal((await admin(chat)).messages.length, 2);
});

test('completed bookings reconcile once, with shortages explained and carried', async t => {
  const { admin, rider, rider2, buyer, send, act, restart } = await setup(t);
  // Owner's example: ₱420 food + ₱45 fee. Collect ₱465, keep ₱420 + ₱33.75, remit ₱11.25.
  const order = { items: [{ ...list.items[0], price: 18000 }, list.items[1]] };
  const finish = async () => {
    const r = await send(buyer);
    await act(rider, r, 'accept');
    const { proposal } = await act(rider, r, 'propose', order);
    await act(buyer, r, 'approve', { proposalId: proposal.id });
    await act(rider, r, 'purchase', { prices: [18000, 6000], receipt: 'OR-1', photo });
    await act(rider, r, 'deliver', { cash: 46499 }, 400);
    const done = await act(rider, r, 'deliver', { cash: 48000 });
    assert.equal(done.change, 1500);
    await act(rider, r, 'deliver', { cash: 48000 }, 409);
    return done;
  };
  const a = await finish(), b = await finish();
  assert.deepEqual(await admin('/revenue'), { food: 84000, fee: 9000, total: 93000, platform: 2250, riderPay: 6750, count: 2 });
  const remit = (body, status = 200, call = admin) => call('/remittances', { riderId: rider.user.id, requestIds: [], received: 0, ...body }, status);
  await remit({ requestIds: [a.id], received: 1125 }, 403, rider);
  await buyer('/remittances', undefined, 403);
  await remit({}, 400);
  await remit({ requestIds: [a.id], received: 1025 }, 400);
  const saved = await remit({ requestIds: [a.id], received: 1025, note: 'Short by 1 peso' });
  assert.equal(saved.due, 1125);
  await remit({ requestIds: [a.id, b.id], received: 2250 }, 409);
  await remit({ received: 100, note: 'Shortage paid' });
  await restart();
  const mine = await rider('/remittances');
  assert.equal(mine.bookings.find(x => x.id === a.id).remittanceId, saved.id);
  assert.equal(mine.bookings.find(x => x.id === b.id).remittanceId, null);
  assert.deepEqual(mine.bookings[0], {
    id: b.id, reference: b.reference, riderId: rider.user.id, riderName: 'Pilot Rider', completedAt: b.completedAt,
    collected: 46500, food: 42000, riderPay: 3375, due: 1125, remittanceId: null, failed: false, waiting: false,
  });
  assert.equal(mine.remittances.reduce((sum, m) => sum + m.received - m.due, 0), 0);
  assert.deepEqual(await rider2('/remittances'), { bookings: [], remittances: [] });
});

test('parsed text obeys item limits and keeps numbered product names', async t => {
  const { buyer } = await setup(t);
  for (const requestText of [Array(101).fill('egg').join('\n'), 'x'.repeat(121)]) {
    const quote = await buyer('/request-quotes', delivery);
    await buyer('/requests', { quoteId: quote.id, requestText }, 400);
  }
  assert.deepEqual(parseRequestText('7 Up\n2 7-Up\n3 in 1 coffee\n7 upsized fries').items, [
    { name: '7 Up', qty: 1 }, { name: '7-Up', qty: 2 }, { name: '3 in 1 coffee', qty: 1 }, { name: 'upsized fries', qty: 7 },
  ]);
});

test('sign-up works behind a trusted HTTPS proxy only', async t => {
  for (const [trustProxy, status] of [[false, 403], ['127.0.0.1', 200]]) {
    const app = await buildApp({ dbPath: ':memory:', trustProxy });
    t.after(() => app.close());
    const res = await app.inject({
      method: 'POST', url: '/api/register', headers: { host: 'shop.test', origin: 'https://shop.test', 'x-forwarded-proto': 'https' },
      payload: { name: 'P', email: 'p@test.test', password: 'test-password', phone: delivery.phone },
    });
    assert.equal(res.statusCode, status);
    if (status === 200) assert.ok(res.cookies[0].secure);
  }
});

test('only the assigned rider sends a location and only the customer and admin see it, until the end', async t => {
  const { admin, rider, rider2, buyer, customer, send, act, dbPath, routes } = await setup(t);
  const stranger = await customer('ana');
  const r = await send(buyer), path = '/requests/' + r.id + '/location', route = '/requests/' + r.id + '/route';
  const here = { lat: 8.04, lng: 126.06, accuracy: 12 };
  // Before accepting, a rider gets no route, location or customer pin.
  for (const url of [path, route]) await rider(url, here, 403);
  assert.deepEqual(await buyer(path), { position: null });

  await act(rider, r, 'accept');
  assert.deepEqual(await buyer(path), { position: null });
  for (const call of [admin, buyer, stranger, rider2]) for (const url of [path, route]) await call(url, here, 403);
  await rider(path, { lat: 100, lng: 0, accuracy: 1 }, 400);
  await rider(path, here);
  for (const call of [buyer, admin]) {
    const { position } = await call(path);
    assert.deepEqual([position.lat, position.lng, position.accuracy, position.seconds], [8.04, 126.06, 12, 0]);
  }
  for (const call of [stranger, rider, rider2]) await call(path, undefined, 403);
  await rider(route, here);

  // Giving the booking back removes the position; the next rider starts clean.
  await act(rider, r, 'release', { reason: 'No answer' });
  assert.deepEqual(await buyer(path), { position: null });
  await rider(path, here, 403);
  await act(rider2, r, 'accept');
  assert.deepEqual(await buyer(path), { position: null });
  const { proposal } = await act(rider2, r, 'propose', list);
  await act(buyer, r, 'approve', { proposalId: proposal.id });
  await rider2(route, here);
  await act(rider2, r, 'purchase', { prices: [9000, 6000], receipt: 'OR', photo });
  await rider2(route, here);
  assert.deepEqual(routes, [delivery.store.pin, delivery.store.pin, delivery.pin]);
  await rider2(path, here);
  await act(rider2, r, 'deliver', { cash: 1_000_000 });
  await rider2(path, here, 409);
  await rider2(route, here, 409);
  for (const call of [buyer, admin]) assert.deepEqual(await call(path), { position: null });

  // The position is never written to the database.
  const db = new DatabaseSync(dbPath);
  const stored = db.prepare('SELECT group_concat(snapshot) s FROM requests').get().s + db.prepare('SELECT group_concat(snapshot) s FROM events').get().s;
  db.close();
  assert.ok(!stored.includes('accuracy'));
});

// Takes a new request to the point where the rider has bought ₱240 of food.
async function buy(box, buyer = box.buyer, rider = box.rider) {
  const { send, act } = box;
  const r = await send(buyer);
  await act(rider, r, 'accept');
  const { proposal } = await act(rider, r, 'propose', list);
  await act(buyer, r, 'approve', { proposalId: proposal.id });
  return act(rider, r, 'purchase', { prices: [9000, 6000], receipt: 'OR-1', photo });
}

test('a failed delivery frees everyone and PASA-BUY repays the food once the admin has it', async t => {
  const box = await setup(t);
  const { admin, rider, rider2, buyer, act, send } = box;
  const r = await buy(box);
  const failure = { reason: 'refused', note: 'Said it was too late', photo };
  await act(rider2, r, 'fail', failure, 403);
  await act(buyer, r, 'fail', failure, 403);
  await act(rider, r, 'fail', { ...failure, photo: undefined }, 400);
  await act(rider, r, 'fail', { ...failure, reason: 'bored' }, 400);
  assert.equal((await rider('/state')).requests[0].status, 'purchased');
  const failed = await act(rider, r, 'fail', failure);
  assert.equal(failed.status, 'failed');
  assert.equal(failed.total, null);
  const seen = (await buyer('/state')).requests[0];
  assert.deepEqual(Object.keys(seen.failure).sort(), ['at', 'reason']);
  await buyer('/requests/' + r.id + '/failure-photo', undefined, 403);
  assert.equal((await admin('/requests/' + r.id + '/failure-photo')).headers['content-type'], 'image/jpeg');
  await act(rider, r, 'deliver', { cash: 28500 }, 409);

  // Both may continue at once. Nothing counts as revenue, and nothing is repaid before the admin confirms.
  const next = await send(buyer);
  await act(rider, next, 'accept');
  assert.equal((await admin('/revenue')).count, 0);
  const remit = (body, status = 200) => admin('/remittances', { riderId: rider.user.id, requestIds: [r.id], received: 0, ...body }, status);
  const [waiting] = (await rider('/remittances')).bookings;
  assert.deepEqual([waiting.failed, waiting.waiting, waiting.due, waiting.collected, waiting.riderPay], [true, true, -24000, 0, 0]);
  await remit({ paid: 24000 }, 409);
  await act(rider, r, 'settle', {}, 403);
  await act(admin, r, 'settle');
  await act(admin, r, 'settle', {}, 409);
  assert.equal((await rider('/remittances')).bookings[0].waiting, false);
  await remit({ paid: 20000 }, 400);
  await remit({ paid: 24000, received: 1 }, 400);
  assert.equal((await remit({ paid: 24000 })).due, -24000);
  await remit({ paid: 24000 }, 409);
});

test('a repaid failed delivery is taken off what the rider remits', async t => {
  const box = await setup(t);
  const { admin, rider, act } = box;
  const failed = await buy(box);
  // The admin may close it without a photo when the rider cannot.
  await act(admin, failed, 'fail', { reason: 'other', note: 'Rider phone is dead' });
  await act(admin, failed, 'settle');
  const done = await buy(box);
  await act(rider, done, 'deliver', { cash: 28500 });
  const saved = await admin('/remittances', { riderId: rider.user.id, requestIds: [failed.id, done.id], received: 0, paid: 22875 });
  assert.equal(saved.due, 1125 - 24000);
});

test('an admin moves a booking to another rider before or after purchase', async t => {
  const box = await setup(t);
  const { admin, rider, rider2, buyer, customer, send, act, routes } = box;
  const second = (await admin('/state')).riders.find(x => x.name === 'Second Rider');
  const move = (r, body, status) => act(admin, r, 'reassign', { reason: 'Flat tire', ...body }, status);
  const r = await send(buyer);
  await move(r, { riderId: second.id }, 409);
  await act(rider, r, 'accept');
  await act(rider, r, 'reassign', { riderId: second.id, reason: 'x' }, 403);
  await move(r, { riderId: second.id, reason: ' ' }, 400);
  await move(r, { riderId: rider.user.id }, 400);
  await move(r, { riderId: (await buyer('/state')).user.id }, 404);
  await rider('/requests/' + r.id + '/messages', { body: 'Private to the first rider' });
  await rider('/requests/' + r.id + '/location', { ...delivery.pin, accuracy: 5 });
  const { proposal } = await act(rider, r, 'propose', list);
  await act(buyer, r, 'approve', { proposalId: proposal.id });
  // The first rider may have paid already, so the admin must rule that out.
  for (const riderId of [second.id, undefined]) assert.match((await move(r, { riderId }, 409)).error, /not paid for the food/);
  let moved = await move(r, { riderId: second.id, notPaid: true });
  assert.match((await admin('/requests/' + r.id + '/timeline')).events[0].text, /Flat tire \(confirmed that the rider had not paid\)/);
  assert.equal(moved.status, 'confirmed');
  assert.equal(moved.agreed.id, proposal.id);
  // The first rider loses all access, and the new one does not read the old chat or location.
  assert.deepEqual((await rider('/state')).requests, []);
  await rider('/requests/' + r.id + '/messages', undefined, 403);
  assert.deepEqual((await rider2('/requests/' + r.id + '/messages')).messages, []);
  assert.equal((await admin('/requests/' + r.id + '/location')).position, null);
  assert.equal((await rider2('/state')).requests[0].handovers, undefined);

  // A busy rider cannot be given a second trip.
  const other = await customer('ana');
  const busy = await buy(box, other, rider);
  await move(busy, { riderId: second.id, repaid: true }, 409);
  await act(rider2, r, 'purchase', { prices: [9000, 6000], receipt: 'OR-2', photo });
  await act(rider2, r, 'deliver', { cash: 28500 });

  // After purchase: a rider is required and must have repaid the first rider.
  await move(busy, {}, 400);
  await move(busy, { riderId: second.id }, 400);
  moved = await move(busy, { riderId: second.id, repaid: true });
  assert.equal(moved.handovers[0].repaid, 24000);
  assert.equal(moved.status, 'purchased');
  await act(rider, busy, 'deliver', { cash: 28500 }, 403);
  await act(rider2, busy, 'deliver', { cash: 28500 });
  assert.equal((await rider2('/remittances')).bookings.length, 2);
  assert.deepEqual((await rider('/remittances')).bookings, []);

  // Without a new rider it opens again, but not for the rider who was removed.
  const open = await send(buyer);
  await act(rider, open, 'accept');
  assert.equal((await move(open, {})).status, 'open');
  await act(rider, open, 'accept', {}, 409);
  await act(rider2, open, 'accept');
});

test('a customer asks to cancel until purchase and the admin answers', async t => {
  const box = await setup(t);
  const { admin, rider, buyer, send, act } = box;
  const r = await send(buyer);
  await act(buyer, r, 'ask-cancel', { reason: 'Too slow' }, 409);
  await act(rider, r, 'accept');
  await act(rider, r, 'ask-cancel', { reason: 'x' }, 403);
  await act(buyer, r, 'ask-cancel', {}, 400);
  await act(buyer, r, 'ask-cancel', { reason: 'Too slow' });
  await act(buyer, r, 'ask-cancel', { reason: 'Again' }, 409);
  assert.equal((await rider('/state')).requests[0].cancelAsk.reason, 'Too slow');
  await act(rider, r, 'decline-cancel', { reason: 'x' }, 403);
  let now = await act(admin, r, 'decline-cancel', { reason: 'Rider is at the store' });
  assert.equal(now.cancelAsk, null);
  assert.equal(now.cancelAsks[0].reply, 'Rider is at the store');
  // Never shown to other riders after the booking opens again.
  await act(buyer, r, 'ask-cancel', { reason: 'Secret reason' });
  await act(rider, r, 'release', { reason: 'No answer' });
  assert.ok(!JSON.stringify(await box.rider2('/state')).includes('Secret reason'));
  await act(box.rider2, r, 'accept');
  now = await act(admin, r, 'cancel', { reason: 'Customer asked' });
  assert.deepEqual([now.status, now.fee, now.cancelAsks.at(-1).decision], ['cancelled', 4500, 'approved']);

  const late = await send(buyer);
  await act(rider, late, 'accept');
  const { proposal } = await act(rider, late, 'propose', list);
  await act(buyer, late, 'approve', { proposalId: proposal.id });
  await act(buyer, late, 'ask-cancel', { reason: 'Changed my mind' });
  now = await act(rider, late, 'purchase', { prices: [9000, 6000], receipt: 'OR-1', photo });
  assert.equal(now.cancelAsks[0].decision, 'late');
  await act(buyer, late, 'ask-cancel', { reason: 'Please' }, 409);
});

test('after the customer agreed, a booking is cancelled only when the rider has not paid', async t => {
  const { admin, rider, buyer, send, act } = await setup(t);
  const agree = async () => {
    const r = await send(buyer);
    await act(rider, r, 'accept');
    const { proposal } = await act(rider, r, 'propose', list);
    await act(buyer, r, 'approve', { proposalId: proposal.id });
    return r;
  };
  // The audit's case: the rider paid but did not record it yet.
  const paid = await agree();
  await act(buyer, paid, 'ask-cancel', { reason: 'Too slow' });
  for (const notPaid of [undefined, false, 'yes']) {
    assert.match((await act(admin, paid, 'cancel', { reason: 'Customer asked', notPaid }, 409)).error, /not paid for the food/);
  }
  let now = await act(admin, paid, 'decline-cancel', { reason: 'The rider already paid for the food.' });
  assert.deepEqual([now.status, now.cancelAsk], ['confirmed', null]);
  now = await act(rider, paid, 'purchase', { prices: [9000, 6000], receipt: 'OR-1', photo });
  await act(admin, paid, 'cancel', { reason: 'x', notPaid: true }, 409);
  await act(rider, paid, 'fail', { reason: 'refused', note: 'No longer wants it', photo });
  await act(admin, paid, 'settle');
  // The rider gets the food money back.
  const owed = (await rider('/remittances')).bookings.find(b => b.id === paid.id);
  assert.deepEqual([owed.due, owed.waiting], [-24000, false]);

  // Still asked for when the agreed list went back for changes.
  const unpaid = await agree();
  await act(rider, unpaid, 'propose', list);
  await act(admin, unpaid, 'cancel', { reason: 'Store closed' }, 409);
  now = await act(admin, unpaid, 'cancel', { reason: 'Store closed', notPaid: true });
  assert.deepEqual([now.status, now.notPaid], ['cancelled', true]);
  const { events } = await admin('/requests/' + unpaid.id + '/timeline');
  assert.match(events[0].text, /Store closed \(confirmed that the rider had not paid\)/);

  // Before any agreement nothing can be paid, so nothing is asked.
  const early = await send(buyer);
  await act(rider, early, 'accept');
  assert.equal((await act(admin, early, 'cancel', { reason: 'Fake booking' })).notPaid, undefined);
});

test('food above the limit cannot be proposed, and a new limit is for new bookings only', async t => {
  const { admin, rider, buyer, send, act } = await setup(t);
  const { settings } = await admin('/state');
  assert.deepEqual(settings.limits, { food: 100000, unclaimed: 10, stuck: 30, storeKm: 10 });
  const cost = price => ({ items: [{ name: 'Burger', qty: 2, price, from: 0 }] });
  const first = await send(buyer);
  await act(rider, first, 'accept');
  assert.match((await act(rider, first, 'propose', cost(50001), 409)).error, /₱1,000 per booking/);
  for (const limits of [undefined, { ...settings.limits, food: 0 }, { ...settings.limits, stuck: 0 },
    ...[0, 101, 2.5, '10', undefined].map(storeKm => ({ ...settings.limits, storeKm }))]) {
    await admin('/settings', { ...settings, limits }, 400, 'PUT');
  }
  await admin('/settings', { ...settings, limits: { ...settings.limits, food: 50000 } }, 200, 'PUT');
  await act(rider, first, 'propose', cost(50000));
  await act(admin, first, 'cancel', { reason: 'Test' });
  const next = await send(buyer);
  await act(rider, next, 'accept');
  await act(rider, next, 'propose', cost(25001), 409);
  await act(rider, next, 'propose', cost(25000));
});

test('the store must be near Trento Poblacion, and the admin can change how near', async t => {
  const { admin, buyer } = await setup(t);
  const quote = (km, status, change = {}) => {
    const lat = 8.0445 + km / 111.32;
    return buyer('/request-quotes', { ...delivery, store: { ...delivery.store, pin: { lat, lng: 126.063 } }, ...change }, status);
  };
  await quote(9.99, 200);
  assert.equal((await quote(10.01, 400)).error,
    'The store must be within 10 km of Trento Poblacion. This pin is 10.1 km away.');
  // The two stores of the audit: Davao City and Manila.
  for (const pin of [{ lat: 7.0731, lng: 125.6128 }, { lat: 14.5995, lng: 120.9842 }]) {
    await buyer('/request-quotes', { ...delivery, store: { ...delivery.store, pin } }, 400);
  }
  // The delivery area has no such limit: Sampaguita is farther than 10 km.
  const far = boundaries.features.find(f => f.properties.areas.includes('Sampaguita')).geometry.coordinates.flat(1);
  const middle = i => far.reduce((sum, p) => sum + p[i], 0) / far.length;
  await quote(0, 200, { pin: { lat: middle(1), lng: middle(0) }, area: 'Sampaguita' });
  const { settings } = await admin('/state');
  await admin('/settings', { ...settings, limits: { ...settings.limits, storeKm: 5 } }, 200, 'PUT');
  assert.match((await quote(9.99, 400)).error, /within 5 km/);
  await quote(4.99, 200);
});

test('migration 11 adds the store distance and keeps every other setting', () => {
  const db = new DatabaseSync(':memory:');
  runMigrations(db, { definitions: migrations.slice(0, 10) });
  const { storeKm, ...limits } = { ...defaults.limits, food: 50000 };
  db.prepare("INSERT INTO config VALUES ('settings', ?)").run(JSON.stringify({ ...defaults, share: 30, limits }));
  assert.deepEqual(runMigrations(db, { definitions: migrations.slice(0, 11) }).applied, [11]);
  const settings = JSON.parse(db.prepare("SELECT value FROM config WHERE key='settings'").get().value);
  assert.deepEqual(settings, { ...defaults, share: 30, limits: { ...limits, storeKm: 10 } });
  db.close();
});

test('the admin is warned about unclaimed, refused, stuck, failed and cancelling bookings', () => {
  const limits = { food: 1, unclaimed: 10, stuck: 30 }, riders = [{ id: 'a' }, { id: 'b' }];
  const warn = (r, minutes) => attention(r, { limits, riders, now: minutes * 60000 }).map(reasonText);
  const open = { status: 'open', createdAt: 0, rejections: [] };
  assert.deepEqual(warn(open, 9.9), []);
  assert.deepEqual(warn(open, 10), ['No rider has accepted yet.']);
  assert.deepEqual(warn({ ...open, rejections: [{ id: 'a' }] }, 1), []);
  assert.deepEqual(warn({ ...open, rejections: [{ id: 'a' }, { id: 'b' }] }, 1), ['All online riders rejected this.']);
  assert.deepEqual(warn({ status: 'confirmed', createdAt: 0, movedAt: 5 * 60000 }, 34), []);
  assert.deepEqual(warn({ status: 'confirmed', createdAt: 0, movedAt: 5 * 60000 }, 35), ['Booking is not moving.']);
  assert.deepEqual(warn({ status: 'purchased', createdAt: 0, purchase: { at: 0 } }, 40), ['Booking is not moving.']);
  assert.deepEqual(warn({ status: 'claimed', createdAt: 0, cancelAsk: { reason: 'Late' } }, 1), ['Customer asked to cancel: Late.']);
  assert.equal(warn({ status: 'failed', failure: { settledAt: null } }, 1).length, 1);
  assert.deepEqual(warn({ status: 'failed', failure: { settledAt: 1 } }, 99), []);
  for (const status of ['completed', 'cancelled']) assert.deepEqual(warn({ status, createdAt: 0 }, 999), []);
  assert.deepEqual([0, 1, 59, 60, 119, 1198, 2879, 2880].map(waitText),
    ['0 minutes', '1 minute', '59 minutes', '1 hour', '1 hour', '19 hours', '47 hours', '2 days']);
});

test('migration 6 keeps bookings, remittances and settings, and still limits active trips', () => {
  const db = new DatabaseSync(':memory:');
  runMigrations(db, { definitions: migrations.slice(0, 5) });
  const { limits, ...old } = { ...defaults, rain: true, share: 30 };
  db.prepare("INSERT INTO config VALUES ('settings', ?)").run(JSON.stringify(old));
  db.exec("INSERT INTO users VALUES ('u', 'U', 'u@test.test', 'customer', '', 'x')");
  const add = (id, status) => {
    db.prepare("INSERT INTO quotes VALUES (?, 'u', '{}', '{}')").run('q' + id);
    db.prepare('INSERT INTO requests(id, quoteId, snapshot) VALUES (?, ?, ?)')
      .run(id, 'q' + id, JSON.stringify({ id, customerId: 'u', riderId: 'x', reference: id, status }));
  };
  add('1', 'completed');
  add('2', 'claimed');
  db.exec("INSERT INTO remittances VALUES ('m', 'u', 'u', 1, 1125, 1125, 'n')");
  assert.deepEqual(runMigrations(db, { definitions: migrations.slice(0, 6) }).applied, [6]);
  const { storeKm, ...firstLimits } = limits;
  const settings = JSON.parse(db.prepare("SELECT value FROM config WHERE key='settings'").get().value);
  assert.deepEqual(settings, { ...old, limits: firstLimits });
  assert.deepEqual({ ...db.prepare('SELECT due, received, paid, note FROM remittances').get() }, { due: 1125, received: 1125, paid: 0, note: 'n' });
  assert.throws(() => add('3', 'open'), /UNIQUE/);
  db.exec(`UPDATE requests SET snapshot=json_set(snapshot, '$.status', 'failed') WHERE id='2'`);
  add('4', 'claimed');
  db.close();
});

const hour = 3600000;

test('two failed deliveries caused by the customer block new requests until an admin unblocks', async t => {
  const box = await setup(t);
  const { admin, rider, buyer, act, send } = box;
  const fail = async reason => act(rider, await buy(box), 'fail', { reason, note: 'Note', photo });
  await fail('refused');
  await fail('other');
  assert.equal((await buyer('/state')).user.blocked, false);
  await fail('not-found');
  assert.equal((await buyer('/state')).user.blocked, true);
  await buyer('/request-quotes', delivery, 403);
  const [saved] = (await admin('/customers')).customers;
  assert.match(saved.blockReason, /^Blocked automatically after 2 failed deliveries/);
  assert.equal(saved.hash, undefined);
  await buyer('/users/' + saved.id + '/unblock', {}, 403);
  await admin('/users/' + saved.id + '/unblock', {});
  // Unblocked, but the next failure blocks again.
  await fail('cannot-pay');
  await buyer('/request-quotes', delivery, 403);
  await admin('/users/' + saved.id + '/unblock', {});

  // A block by hand keeps the booking in progress working.
  const active = await send(buyer);
  await admin('/users/' + saved.id + '/block', {}, 400);
  await admin('/users/' + saved.id + '/block', { reason: 'Rude' });
  await act(rider, active, 'accept');
  assert.equal((await buyer('/state')).user.blocked, true);
  assert.ok(!JSON.stringify(await buyer('/state')).includes('Rude'));
  await buyer('/requests/' + active.id + '/messages', { body: 'Hello' });
});

test('the phone number of a blocked account cannot register again until it is unblocked', async t => {
  const { admin, client, password } = await setup(t);
  let count = 0;
  const register = (phone, status = 200) => client()('/register',
    { name: 'Ben', email: 'ben' + ++count + '@test.test', password, phone }, status);
  const { user } = await register('0917 555 0001');
  // A family may share a number, as long as nobody with it is blocked.
  await register('09175550001');
  await admin('/users/' + user.id + '/block', { reason: 'Fake orders' });
  for (const phone of ['09175550001', '0917-555-0001', '+63 917 555 0001', '639175550001']) {
    assert.match((await register(phone, 403)).error, /phone number cannot be used/);
  }
  await register('09175550002');
  const { riders } = await admin('/staff');
  const suspended = riders.find(r => r.phone === '09170000002');
  await admin('/users/' + suspended.id + '/block', { reason: 'Left' });
  await register('09170000002', 403);
  await admin('/users/' + user.id + '/unblock', {});
  await register('09175550001');
});

test('blocking a customer stops every account with the same number', async t => {
  const { admin, client, password } = await setup(t);
  const person = async (name, phone) => {
    const call = client();
    call.id = (await call('/register', { name, email: name + '@test.test', password, phone })).user.id;
    return call;
  };
  const can = (call, status) => call('/request-quotes', delivery, status);
  const ben = await person('ben', '0917 555 0001'), same = await person('same', '+63 917 555 0001'), ana = await person('ana', '09175550002');
  const quote = await can(same, 200);
  await admin('/users/' + ben.id + '/block', { reason: 'Fake orders' });
  await can(ben, 403);
  await can(same, 403);
  // Also with a price from before the block.
  await same('/requests', { quoteId: quote.id, requestText: '1 Burger' }, 403);
  await can(ana, 200);
  const flags = async () => Object.fromEntries((await admin('/customers')).customers.map(c => [c.name, [!!c.blockedAt, c.sameNumber]]));
  let now = await flags();
  assert.deepEqual([now.ben, now.same, now.ana], [[true, false], [false, true], [false, false]]);
  assert.equal((await same('/state')).user.blocked, true);
  await admin('/users/' + ben.id + '/unblock', {});
  await can(same, 200);
  // Deleting the blocked account does not free the other one.
  await admin('/users/' + ben.id + '/block', { reason: 'Fake orders' });
  await admin('/users/' + ben.id + '/delete', {});
  await can(same, 403);
  now = await flags();
  assert.deepEqual([now.same, now.ana], [[true, false], [false, false]]);
  await admin('/users/' + same.id + '/unblock', {});
  await can(same, 200);
});

test('a suspended rider is logged out, cannot return and gets no bookings', async t => {
  const { admin, rider, rider2, buyer, send, act, client, password } = await setup(t);
  const second = (await admin('/state')).riders.find(x => x.name === 'Second Rider');
  const path = '/users/' + second.id;
  const r = await send(buyer);
  await act(rider2, r, 'accept');
  assert.match((await admin(path + '/block', { reason: 'Left' }, 409)).error, /active booking/);
  await act(rider2, r, 'release', { reason: 'No answer' });
  await rider(path + '/block', { reason: 'x' }, 403);
  await admin(path + '/block', { reason: 'Left' });
  await rider2('/remittances', undefined, 401);
  const login = { role: 'rider', email: 'r2@test.test', password };
  assert.match((await client()('/login', login, 403)).error, /suspended/);
  await client()('/login', { ...login, password: 'wrong-password' }, 401);
  assert.deepEqual((await admin('/state')).riders.map(x => x.name), ['Pilot Rider']);
  await act(rider, r, 'accept');
  await act(admin, r, 'reassign', { riderId: second.id, reason: 'x' }, 409);
  await admin(path + '/unblock', {});
  await client()('/login', login);
  // Admin accounts cannot be blocked or reset here.
  for (const action of ['block', 'reset-code']) await admin('/users/' + admin.user.id + '/' + action, { reason: 'x' }, 404);
});

test('a reset code works once, expires, ends old sessions and is never stored in plain text', async t => {
  const { admin, rider, buyer, client, password, advance, dbPath } = await setup(t);
  const { id } = (await buyer('/state')).user;
  const guest = client(), next = 'brand-new-password';
  const issue = async () => (await admin('/users/' + id + '/reset-code', {})).code;
  const use = (code, status = 200, email = 'sam@test.test') => guest('/reset-password', { email, code, password: next }, status);
  await rider('/users/' + id + '/reset-code', {}, 403);
  const old = await issue(), code = await issue();
  assert.match(code, /^[A-Z2-9]{4}-[A-Z2-9]{4}$/);
  const wrong = await use('AAAA-AAAA', 400);
  assert.deepEqual(await use('AAAA-AAAA', 400, 'nobody@test.test'), wrong);
  await use(old, 400);
  await use(code, 400, 'r2@test.test');
  const db = new DatabaseSync(dbPath);
  const saved = JSON.stringify([db.prepare('SELECT * FROM password_resets').all(), db.prepare('SELECT * FROM events').all()]);
  db.close();
  assert.ok(!saved.includes(code) && !saved.includes(code.replace('-', '')));
  await use(code.toLowerCase().replace('-', ' '));
  await use(code, 400);
  await buyer('/remittances', undefined, 401);
  await guest('/login', { role: 'customer', email: 'sam@test.test', password }, 401);
  await guest('/login', { role: 'customer', email: 'sam@test.test', password: next });

  const late = await issue();
  advance(31 * 60000);
  await use(late, 400);
  // Guessing is limited, and a new code from the admin starts again.
  for (let i = 0; i < 9; i++) await use('AAAA-AAAA', 400);
  await use('AAAA-AAAA', 429);
  await use(await issue());
});

test('use keeps people signed in: 30 days, and 24 hours for admins', async t => {
  const { admin, rider, buyer, client, password, advance } = await setup(t);
  for (let i = 0; i < 3; i++) {
    advance(20 * hour);
    assert.equal((await admin('/state')).user.role, 'admin');
  }
  advance(25 * hour);
  assert.equal((await admin('/state')).user, null);
  advance(25 * 24 * hour);
  assert.equal((await rider('/state')).user.role, 'rider');
  advance(20 * 24 * hour);
  assert.equal((await rider('/state')).user.role, 'rider');
  assert.equal((await buyer('/state')).user, null);

  const phone = client(), laptop = client(), login = { role: 'customer', email: 'sam@test.test', password };
  await phone('/login', login);
  await laptop('/login', login);
  await phone('/logout-all', {});
  assert.equal((await laptop('/state')).user, null);
  assert.equal((await rider('/state')).user.role, 'rider');
});

test('customer and rider can call each other, and details close 24 hours after the booking', async t => {
  const box = await setup(t);
  const { admin, rider, rider2, buyer, act, send, advance } = box;
  const riderId = rider.user.id;
  await rider('/staff/' + riderId, { phone: '09171112222' }, 403, 'PUT');
  await admin('/staff/' + riderId, { phone: 'none' }, 400, 'PUT');
  await admin('/staff/' + riderId, { phone: '09171112222' }, 200, 'PUT');
  await admin('/staff/' + (await buyer('/state')).user.id, { phone: '09171112222' }, 404, 'PUT');
  await admin('/staff', { name: 'No Phone', email: 'x@test.test', password: 'test-password' }, 400);
  const waiting = await send(buyer);
  assert.equal((await buyer('/state')).requests[0].riderPhone, undefined);
  await act(buyer, waiting, 'cancel');

  const r = await buy(box);
  assert.equal((await buyer('/state')).requests[0].riderPhone, '09171112222');
  assert.ok(!JSON.stringify(await rider2('/state')).includes('09171112222'));
  await rider('/requests/' + r.id + '/messages', { body: 'Outside' });
  await act(rider, r, 'deliver', { cash: 28500 });
  advance(23 * hour);
  await admin('/state');
  assert.equal((await rider('/state')).requests[0].phone, delivery.phone);
  await buyer('/requests/' + r.id + '/messages', { body: 'I left my bag' });

  advance(2 * hour);
  const [hidden] = (await rider('/state')).requests;
  for (const key of ['pin', 'address', 'phone', 'notes', 'customerName', 'customerId']) assert.equal(hidden[key], undefined);
  assert.equal(hidden.total, r.food + r.fee);
  await rider('/requests/' + r.id + '/messages', undefined, 403);
  await rider('/requests/' + r.id + '/messages', { body: 'Hi' }, 409);
  await buyer('/requests/' + r.id + '/messages', { body: 'Hi' }, 409);
  const [own] = (await buyer('/state')).requests;
  assert.deepEqual([own.address, own.riderPhone], [delivery.address, undefined]);
  assert.equal((await buyer('/requests/' + r.id + '/messages')).messages.length, 2);
  const kept = (await admin('/state')).requests.find(x => x.id === r.id);
  assert.deepEqual([kept.phone, kept.riderPhone], [delivery.phone, '09171112222']);
});

test('an action repeated with the same one-time number counts once', async t => {
  const { admin, rider, buyer, send, act, restart, advance, ...box } = await setup(t);
  const raw = (cookie, path, payload, key) => box.inject({
    method: 'POST', url: '/api' + path, payload, cookies: cookie, headers: { 'idempotency-key': key },
  });
  const cookieOf = async (role, email, password) => {
    const res = await raw({}, '/login', { role, email, password }, 'login-key-1');
    return { session: res.cookies[0].value };
  };
  const sam = await cookieOf('customer', 'sam@test.test', box.password);
  const kai = await cookieOf('rider', 'r2@test.test', box.password);
  const r = await send(buyer), path = '/requests/' + r.id;

  assert.equal((await raw(kai, path + '/accept', {}, 'number-0001')).statusCode, 200);
  const again = await raw(kai, path + '/accept', {}, 'number-0001');
  assert.deepEqual([again.statusCode, again.json()], [200, { repeated: true }]);
  assert.equal((await raw(kai, path + '/accept', {}, 'number-0002')).statusCode, 409);
  assert.equal((await raw(kai, path + '/accept', {}, 'short')).statusCode, 400);

  const say = key => raw(sam, path + '/messages', { body: 'ok' }, key);
  // The same number from another person is a different action.
  for (const key of ['number-0001', 'number-0001', 'number-0003', 'number-0003']) assert.equal((await say(key)).statusCode, 200);
  assert.equal((await buyer(path + '/messages')).messages.length, 2);
  await restart();
  await say('number-0003');
  assert.equal((await buyer(path + '/messages')).messages.length, 2);

  // A refused action is not remembered, so it can be sent again.
  assert.equal((await raw(kai, path + '/propose', { items: [] }, 'number-0004')).statusCode, 400);
  const sent = await raw(kai, path + '/propose', list, 'number-0004');
  assert.equal(sent.json().status, 'approval');
  // Remembered for a day.
  advance(25 * hour);
  await say('number-0003');
  assert.equal((await buyer(path + '/messages')).messages.length, 3);
});

test('a remittance repeated after a lost reply is recorded once', async t => {
  const box = await setup(t);
  const { admin, rider, inject, sessionOf } = box;
  const pay = () => inject({
    method: 'POST', url: '/api/remittances', cookies: sessionOf(admin), headers: { 'idempotency-key': 'payment-0001' },
    payload: { riderId: rider.user.id, requestIds: [], received: 5000, note: 'Advance' },
  });
  await pay();
  assert.deepEqual((await pay()).json(), { repeated: true });
  assert.equal((await admin('/remittances')).remittances.length, 1);
});

test('an unchanged state is not sent again, and large replies are compressed', async t => {
  const { buyer, send, inject, sessionOf, advance } = await setup(t);
  const get = headers => inject({ url: '/api/state', cookies: sessionOf(buyer), headers });
  const first = await get({});
  const tag = { 'if-none-match': first.headers.etag };
  advance(5000);
  const same = await get(tag);
  assert.deepEqual([same.statusCode, same.body], [304, '']);
  assert.ok(Number(same.headers['x-server-time']) >= first.json().serverTime + 5000);
  // Another person's state never matches.
  assert.equal((await inject({ url: '/api/state', headers: tag })).statusCode, 200);
  await send(buyer);
  const changed = await get({ ...tag, 'accept-encoding': 'gzip, br' });
  assert.deepEqual([changed.statusCode, changed.headers['content-encoding']], [200, 'gzip']);
  assert.equal(JSON.parse(gunzipSync(changed.rawPayload)).requests.length, 1);
});

const alertsOf = async call => (await call('/alerts', {})).alerts.at(-1)?.text;

test('only online riders see, get alerts for and accept new requests', async t => {
  const { admin, rider, rider2, buyer, client, password, send, act, advance } = await setup(t);
  await rider2('/online', { online: false }, 200, 'PUT');
  await buyer('/online', { online: true }, 403, 'PUT');
  const r = await send(buyer);
  assert.deepEqual((await rider2('/state')).requests, []);
  await act(rider2, r, 'accept', {}, 409);
  assert.equal(await alertsOf(rider2), undefined);
  const job = await alertsOf(rider);
  assert.equal(job, 'New request in Trento: Minute Burger. Delivery fee ₱45.');
  for (const secret of [delivery.phone, delivery.address, delivery.notes, 'sam']) assert.ok(!job.includes(secret));
  assert.equal((await buyer('/state')).availability, 'free');
  await act(rider, r, 'accept');
  assert.equal((await client()('/state')).availability, 'busy');

  // Offline after 12 hours, but the booking in progress continues.
  advance(12 * hour);
  assert.equal((await rider('/state')).online, null);
  assert.equal((await buyer('/state')).availability, 'none');
  await act(rider, r, 'propose', list);
  // Logging out goes offline and does not come back online by itself.
  await rider2('/online', { online: true }, 200, 'PUT');
  await rider2('/logout', {});
  await rider2('/login', { role: 'rider', email: 'r2@test.test', password });
  assert.equal((await rider2('/state')).online, null);
  assert.ok((await admin('/state')).riders.every(x => !x.online));
});

test('people on a booking are told about each step, and nobody else', async t => {
  const box = await setup(t);
  const { admin, rider, rider2, buyer, send, act } = box;
  const r = await send(buyer);
  await act(rider, r, 'accept');
  assert.match(await alertsOf(buyer), /accepted your request/);
  const { proposal } = await act(rider, r, 'propose', list);
  assert.match(await alertsOf(buyer), /review it/);
  await act(buyer, r, 'approve', { proposalId: proposal.id });
  assert.match(await alertsOf(rider), /agreed to the list/);
  await act(buyer, r, 'ask-cancel', { reason: 'Too slow' });
  assert.match(await alertsOf(rider), /Do not buy yet/);
  assert.match(await alertsOf(admin), /Customer asked to cancel: Too slow/);
  await act(admin, r, 'decline-cancel', { reason: 'Already at the store' });
  await act(rider, r, 'purchase', { prices: [9000, 6000], receipt: 'OR-1', photo });
  assert.match(await alertsOf(buyer), /prepare ₱285 in cash/);

  // Near: once, only after the purchase and within 500 metres.
  const at = lat => rider('/requests/' + r.id + '/location', { lat, lng: delivery.pin.lng, accuracy: 5 });
  await at(delivery.pin.lat + 0.006);
  assert.match(await alertsOf(buyer), /is bought/);
  await at(delivery.pin.lat + 0.004);
  assert.match(await alertsOf(buyer), /is near/);
  await rider('/requests/' + r.id + '/messages', { body: 'Secret gate code 1234' });
  const chat = await alertsOf(buyer);
  assert.match(chat, /^New message from Pilot Rider/);
  assert.ok(!chat.includes('1234'));
  await at(delivery.pin.lat);
  assert.equal(await alertsOf(buyer), chat);
  assert.match(await alertsOf(rider2), /^New request/);
  // A refused action alerts nobody.
  await act(rider, r, 'deliver', { cash: 1 }, 400);
  assert.equal(await alertsOf(buyer), chat);
});

test('alerts wake only signed-in phones, with an empty message and a valid signature', async t => {
  const { rider, buyer, send, act, pushed, push, client, password, inject } = await setup(t);
  const endpoint = 'https://fcm.googleapis.com/fcm/send/phone-1', other = 'https://web.push.apple.com/phone-2';
  for (const bad of ['http://fcm.googleapis.com/x', 'https://127.0.0.1/x', 'https://fcm.googleapis.com.evil.test/x',
    'https://fcm.googleapis.com:8443/x', 'https://user@evil.test/fcm.googleapis.com', 'nonsense']) await rider('/push', { endpoint: bad }, 400);
  await client()('/push', { endpoint }, 401);
  await rider('/push', { endpoint });
  const later = client();
  await later('/login', { role: 'rider', email: 'rider@pasabuy.local', password }, 401);
  const settle = () => new Promise(done => setTimeout(done, 20));
  const r = await send(buyer);
  await settle();
  assert.equal(pushed.length, 1);
  const [{ url, body, headers }] = pushed;
  assert.deepEqual([url, body], [endpoint, undefined]);
  const [, token, key] = headers.Authorization.match(/^vapid t=(\S+), k=(\S+)$/);
  assert.equal(key, (await rider('/push')).key);
  const [head, claims, signature] = token.split('.');
  const raw = Buffer.from(key, 'base64url');
  const publicKey = createPublicKey({ format: 'jwk', key: { kty: 'EC', crv: 'P-256',
    x: raw.subarray(1, 33).toString('base64url'), y: raw.subarray(33).toString('base64url') } });
  assert.ok(verify('sha256', Buffer.from(head + '.' + claims), { key: publicKey, dsaEncoding: 'ieee-p1363' }, Buffer.from(signature, 'base64url')));
  assert.equal(JSON.parse(Buffer.from(claims, 'base64url')).aud, 'https://fcm.googleapis.com');
  assert.ok(!JSON.stringify(await rider('/state')).includes('"d"'));

  // Each phone reads an alert once. Another person's phone address gives nothing extra.
  assert.equal((await rider('/alerts', { endpoint })).alerts.length, 1);
  assert.equal((await rider('/alerts', { endpoint })).alerts.length, 0);
  assert.deepEqual((await buyer('/alerts', { endpoint })).alerts, []);
  // A phone that is gone is forgotten.
  await buyer('/push', { endpoint: other });
  push.status = 410;
  await act(rider, r, 'accept');
  await settle();
  await rider('/requests/' + r.id + '/messages', { body: 'Hi' });
  await settle();
  assert.equal(pushed.filter(x => x.url === other).length, 1);
  // Logging out stops the alerts of that phone.
  await buyer('/push', { endpoint: other });
  await buyer('/logout', {});
  await rider('/requests/' + r.id + '/messages', { body: 'Hello' });
  await settle();
  assert.equal(pushed.filter(x => x.url === other).length, 1);
});

test('unread messages are counted until read, and never from an earlier rider', async t => {
  const { admin, rider, rider2, buyer, send, act } = await setup(t);
  const second = (await admin('/state')).riders.find(x => x.name === 'Second Rider');
  const r = await send(buyer), path = '/requests/' + r.id;
  const unread = async call => (await call('/state')).requests.find(x => x.id === r.id).unread;
  await act(rider, r, 'accept');
  await rider(path + '/messages', { body: 'One' });
  await rider(path + '/messages', { body: 'Two' });
  assert.deepEqual([await unread(buyer), await unread(rider)], [2, 0]);
  const { messages } = await buyer(path + '/messages');
  await buyer(path + '/read', { lastId: messages[0].id });
  assert.equal(await unread(buyer), 1);
  await buyer(path + '/read', { lastId: messages[1].id });
  await buyer(path + '/read', { lastId: messages[0].id });
  assert.equal(await unread(buyer), 0);
  await rider2(path + '/read', { lastId: 1 }, 403);
  await buyer(path + '/messages', { body: 'For the first rider' });
  await act(admin, r, 'reassign', { riderId: second.id, reason: 'Flat tire' });
  assert.equal(await unread(rider2), 0);
  await buyer(path + '/messages', { body: 'Hello' });
  assert.equal(await unread(rider2), 1);
});

test('the admin is told at once when no rider is online, and once per problem', async t => {
  const { admin, rider, rider2, buyer, send, act } = await setup(t);
  for (const call of [rider, rider2]) await call('/online', { online: false }, 200, 'PUT');
  const r = await send(buyer);
  assert.match(await alertsOf(admin), /No rider is online/);
  const { alert } = await admin('/state');
  await rider('/online', { online: true }, 200, 'PUT');
  await act(rider, r, 'accept');
  await rider('/online', { online: false }, 200, 'PUT');
  assert.equal((await admin('/state')).alert.id, alert.id);
});

test('a problem report is seen by the customer and admin only, and is answered once', async t => {
  const { admin, rider, rider2, buyer, customer, send, act, advance } = await setup(t);
  const r = await send(buyer), path = '/requests/' + r.id + '/report';
  const problem = { kind: 'missing', text: 'The fries were not in the bag' };
  await buyer(path, problem, 409);
  await act(rider, r, 'accept');
  const { proposal } = await act(rider, r, 'propose', list);
  await act(buyer, r, 'approve', { proposalId: proposal.id });
  await act(rider, r, 'purchase', { prices: [9000, 6000], receipt: 'OR-1', photo });
  await buyer(path, problem);
  await buyer(path, problem, 409);
  for (const call of [rider, admin, await customer('eve')]) await call(path, problem, 403);
  await buyer(path, { kind: 'menu', text: 'x' }, 400);

  const seen = async call => (await call('/state')).requests.find(x => x.id === r.id);
  const alert = await alertsOf(admin);
  assert.match(alert, /reported a problem: Missing item\.$/);
  assert.ok(!alert.includes('fries'));
  const [report] = (await seen(admin)).reports;
  assert.deepEqual([report.kind, report.text, report.closedAt], ['missing', problem.text, null]);
  assert.match(attention(await seen(admin), { limits: defaults.limits, now: Date.now() })[0].detail, /Missing item/);
  assert.ok(!JSON.stringify(await rider('/state')).includes('fries were not'));

  const close = '/reports/' + report.id + '/close', notes = '/reports/' + report.id + '/notes';
  await admin(notes, { notes: 'Store forgot it' });
  for (const call of [buyer, rider, rider2]) {
    await call(notes, { notes: 'x' }, 403);
    await call(close, { answer: 'x' }, 403);
  }
  assert.equal((await seen(admin)).reports[0].notes, 'Store forgot it');
  assert.ok(!JSON.stringify(await buyer('/state')).includes('Store forgot it'));
  // Nothing is paid yet, so nothing can be given back.
  await admin(close, { answer: 'Sorry', refund: 100 }, 400);
  const before = await act(rider, r, 'deliver', { cash: 30000 });
  await admin(close, { answer: 'Sorry', refund: before.total + 1 }, 400);
  await admin(close, { answer: 'Sorry', refund: -1 }, 400);
  await admin(close, { answer: 'Sorry, we gave back the fries.', refund: 6000 });
  await admin(close, { answer: 'Again', refund: 6000 }, 409);
  await admin(notes, { notes: 'late' }, 409);
  const [answered] = (await seen(buyer)).reports;
  assert.deepEqual([answered.answer, answered.refund], ['Sorry, we gave back the fries.', 6000]);
  assert.match(await alertsOf(buyer), /answered your problem report/);
  const after = await seen(rider);
  assert.deepEqual([after.riderPay, after.platform, after.total], [before.riderPay, before.platform, before.total]);

  // A second report shares the same limit, and reporting ends after 24 hours.
  await buyer(path, { kind: 'other', text: 'Spilled drink' });
  const second = (await seen(admin)).reports[1];
  await admin('/reports/' + second.id + '/close', { answer: 'No', refund: before.total - 5999 }, 400);
  await admin('/reports/' + second.id + '/close', { answer: 'Noted' });
  advance(24 * hour);
  await buyer(path, problem, 409);
});

test('pausing and opening hours stop new requests only', async t => {
  const { admin, rider, buyer, customer, send, act, advance, client } = await setup(t);
  const base = { paused: false, message: '', opens: null, closes: null, phone: '', messenger: '' };
  const save = (change, status = 200) => admin('/service', { ...base, ...change }, status, 'PUT');
  const closed = async () => (await client()('/state')).service.closed;
  assert.equal(await closed(), null);
  await buyer('/service', base, 403, 'PUT');
  for (const bad of [{ opens: '08:00' }, { opens: '08:00', closes: '08:00' }, { opens: '25:00', closes: '08:00' }, { phone: 'abc' },
    { messenger: 'javascript:alert(1)' }, { messenger: 'https://m.me.evil.test/x' }, { messenger: 'http://m.me/pasabuy' }]) await save(bad, 400);

  const r = await send(buyer);
  const eve = await customer('eve');
  const quote = await eve('/request-quotes', delivery);
  await save({ paused: true, message: 'Heavy rain.', phone: '09170000009', messenger: 'https://m.me/pasabuy' });
  assert.equal(await closed(), 'Heavy rain.');
  assert.equal((await eve('/request-quotes', delivery, 409)).error, 'Heavy rain.');
  await eve('/requests', { quoteId: quote.id, requestText: '1 Burger' }, 409);
  // A repeat of a request that did arrive still answers, and a booking in progress continues.
  assert.equal((await buyer('/requests', { quoteId: r.quoteId, requestText: '2 Burger\n1 Fries' })).id, r.id);
  await act(rider, r, 'accept');
  await act(rider, r, 'propose', list);

  // It is 10:00 in Manila.
  await save({ opens: '10:30', closes: '20:00' });
  assert.equal(await closed(), 'PASA-BUY is closed now. Open daily from 10:30 AM to 8:00 PM.');
  advance(hour / 2);
  assert.equal(await closed(), null);
  await eve('/request-quotes', delivery);
  advance(9.5 * hour);
  assert.match(await closed(), /closed now/);
  // Hours past midnight.
  await save({ opens: '18:00', closes: '02:00' });
  assert.equal(await closed(), null);
  advance(6 * hour);
  assert.match(await closed(), /6:00 PM to 2:00 AM/);
});

test('admins read what happened to a booking, with the person who did it', async t => {
  const box = await setup(t);
  const { admin, rider, rider2, buyer, act } = box;
  const r = await buy(box);
  const second = (await admin('/state')).riders.find(x => x.name === 'Second Rider');
  assert.equal(second.phone, '09170000002');
  await act(admin, r, 'reassign', { riderId: second.id, reason: 'Flat tire', repaid: true });
  await act(rider2, r, 'deliver', { cash: 28500 });
  await buyer('/requests/' + r.id + '/report', { kind: 'missing', text: 'No fries' });
  const [report] = (await admin('/state')).requests[0].reports;
  await admin('/reports/' + report.id + '/notes', { notes: 'Private' });
  await admin('/reports/' + report.id + '/close', { answer: 'Sorry', refund: 6000 });
  const { due } = (await admin('/remittances')).bookings[0];
  await admin('/remittances', { riderId: second.id, requestIds: [r.id], received: due });
  // Another booking of the same people stays out of it.
  await box.send(buyer);

  const { events } = await admin('/requests/' + r.id + '/timeline');
  const name = r.customerName, by = rider.user.name, boss = admin.user.name;
  assert.deepEqual(events.map(e => e.text).reverse(), [
    name + ' sent the request',
    by + ' accepted',
    by + ' sent the final list, up to ₱240 for food',
    name + ' agreed to the list, up to ₱240 for food',
    by + ' bought the food for ₱240',
    boss + ' moved the booking from ' + by + ' to Second Rider: Flat tire',
    'Second Rider delivered and collected ₱' + 285,
    name + ' reported a problem: Missing item',
    boss + ' answered the report and gave back ₱60',
    boss + ' recorded the remittance',
  ]);
  assert.ok(events.every((e, i) => !i || e.at <= events[i - 1].at));
  for (const call of [rider, rider2, buyer]) await call('/requests/' + r.id + '/timeline', undefined, 403);
  await admin('/requests/none/timeline', undefined, 404);
});

const days = n => n * 86400000;
// Finishes a booking full of personal words. `end` is deliver, fail or cancel.
async function personalBooking({ admin, rider, send, act }, buyer, end = 'deliver') {
  const r = await send(buyer, '2 Burger\n1 Fries\nsecret-list for Lola');
  await act(rider, r, 'accept');
  await buyer('/requests/' + r.id + '/messages', { body: 'secret-chat' });
  await rider('/requests/' + r.id + '/menu-photo', { photo: jpeg(10) });
  const { wanted } = await act(buyer, r, 'change-list', { items: [{ name: 'secret-wish', qty: 1 }, { name: 'Burger', qty: 2, from: 0 }], listId: null });
  await act(rider, r, 'propose', { ...list, wantedId: wanted.id, items: list.items.map(i => ({ ...i, note: 'secret-note' })), note: 'secret-note' });
  let { proposal } = (await buyer('/state')).requests[0];
  await act(buyer, r, 'return', { proposalId: proposal.id, reason: 'secret-reason' });
  ({ proposal } = await act(rider, r, 'propose', { ...list, wantedId: wanted.id }));
  await act(buyer, r, 'ask-cancel', { reason: 'secret-reason' });
  if (end === 'cancel') return act(admin, r, 'cancel', { reason: 'secret-reason' });
  await act(admin, r, 'decline-cancel', { reason: 'secret-reason' });
  await act(buyer, r, 'approve', { proposalId: proposal.id });
  await act(end === 'fail' ? admin : rider, r, 'purchase', { reason: 'secret-reason', prices: [9000, 6000], receipt: 'OR-7', photo });
  if (end === 'deliver') return act(rider, r, 'deliver', { cash: 30000 });
  await act(rider, r, 'fail', { reason: 'refused', note: 'secret-reason', photo });
  return act(admin, r, 'settle');
}
const secrets = ['secret-', 'Near the market', 'Blue gate', 'menu-bytes'];
// Looks at the raw files, so text left in the history, in free space or in the log is found too.
function leftIn(dbPath, words = secrets) {
  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA wal_checkpoint(TRUNCATE)');
  db.close();
  const file = readFileSync(dbPath);
  return words.filter(word => file.includes(word));
}

test('90 days after a booking the personal details are gone everywhere, and the money stays', async t => {
  const s = await setup(t);
  const { admin, rider, buyer, customer, send, act, advance, restart, dbPath } = s;
  const done = await personalBooking(s, buyer), failed = await personalBooking(s, buyer, 'fail');
  const cancelled = await personalBooking(s, buyer, 'cancel');
  await buyer('/requests/' + done.id + '/report', { kind: 'missing', text: 'secret-report' });
  const report = (await admin('/state')).requests.find(r => r.id === done.id).reports[0];
  await admin('/reports/' + report.id + '/notes', { notes: 'secret-notes' });
  await admin('/reports/' + report.id + '/close', { answer: 'secret-answer', refund: 500 });
  await admin('/remittances', { riderId: rider.user.id, requestIds: [done.id, failed.id], received: 0, paid: 24000 - done.platform });
  await buyer('/request-quotes', delivery);
  const find = async (call, r) => (await call('/state')).requests.find(x => x.id === r.id);
  const before = await find(admin, done), revenue = await admin('/revenue'), money = await admin('/remittances');
  assert.deepEqual(leftIn(dbPath), secrets);

  advance(days(89));
  await restart();
  await admin('/login', { role: 'admin', email: 'admin@pasabuy.local', password: s.adminPassword });
  assert.equal((await find(admin, done)).address, delivery.address);
  advance(days(1) + 600000); // The unused price expired 5 minutes later.
  await restart();
  await admin('/login', { role: 'admin', email: 'admin@pasabuy.local', password: s.adminPassword });
  assert.deepEqual(leftIn(dbPath), []);
  for (const r of [done, failed, cancelled]) {
    const now = await find(admin, r);
    assert.deepEqual([now.customerName, now.phone, now.address, now.notes, now.pin], ['Details removed', '', '', '', null]);
    assert.deepEqual(now.request, { text: '', items: [], instructions: '' });
    assert.deepEqual((await admin('/requests/' + r.id + '/messages')).messages, []);
    await admin('/requests/' + r.id + '/receipt', undefined, 404);
    await admin('/requests/' + r.id + '/failure-photo', undefined, 404);
    assert.equal(now.wanted, null);
    assert.ok((await admin('/requests/' + r.id + '/timeline')).events.length > 5);
  }
  const after = await find(admin, done);
  for (const key of ['reference', 'store', 'area', 'fee', 'platform', 'riderPay', 'food', 'total', 'cash', 'change', 'riderName', 'purchase']) {
    assert.deepEqual(after[key], before[key], key);
  }
  assert.deepEqual([after.reports[0].kind, after.reports[0].refund, after.reports[0].text], ['missing', 500, '']);
  assert.equal((await find(admin, failed)).failure.reason, 'refused');
  assert.deepEqual(await admin('/revenue'), revenue);
  assert.deepEqual(await admin('/remittances'), money);
  // The customer keeps the account and can order again.
  await buyer('/login', { role: 'customer', email: 'sam@test.test', password: s.password });
  assert.equal((await buyer('/state')).requests.length, 3);
  assert.equal((await send(buyer)).status, 'open');
});

test('details wait for an open report, a remittance and an even rider balance', async t => {
  const s = await setup(t);
  const { admin, rider, buyer, dbPath, advance, restart } = s;
  const login = () => admin('/login', { role: 'admin', email: 'admin@pasabuy.local', password: s.adminPassword });
  const r = await personalBooking(s, buyer);
  await buyer('/requests/' + r.id + '/report', { kind: 'missing', text: 'secret-report' });
  const removed = async () => {
    await restart();
    await login();
    return !!(await admin('/state')).requests[0].erasedAt;
  };
  advance(days(91));
  assert.equal(await removed(), false);
  const [report] = (await admin('/state')).requests[0].reports;
  await admin('/reports/' + report.id + '/close', { answer: 'Sorry' });
  assert.equal(await removed(), false);
  const remit = body => admin('/remittances', { riderId: rider.user.id, requestIds: [], received: 0, ...body });
  await remit({ requestIds: [r.id], received: r.platform - 100, note: 'Short' });
  assert.equal(await removed(), false);
  await remit({ received: 100, note: 'Shortage paid' });
  assert.equal(await removed(), true);
  assert.deepEqual(leftIn(dbPath), []);
});

test('an admin deletes a customer: sign-in ends, details go, and a blocked number stays out', async t => {
  const s = await setup(t);
  const { admin, rider, client, password, send, act, dbPath, advance, restart } = s;
  const buyer = client();
  const { user } = await buyer('/register', { name: 'Secretname', email: 'secretmail@test.test', password, phone: '0917 555 0001' });
  const remove = (id, status = 200, call = admin) => call('/users/' + id + '/delete', {}, status);
  await remove(user.id, 403, rider);
  await remove(admin.user.id, 404);
  const open = await send(buyer);
  assert.match((await remove(user.id, 409)).error, /active booking/);
  await act(buyer, open, 'cancel');
  const paid = await personalBooking(s, buyer), unpaid = await personalBooking(s, buyer);
  await buyer('/requests/' + paid.id + '/report', { kind: 'missing', text: 'secret-report' });
  assert.match((await remove(user.id, 409)).error, /problem report/);
  const report = (await admin('/state')).requests.find(r => r.id === paid.id).reports[0];
  await admin('/reports/' + report.id + '/close', { answer: 'Sorry' });
  const remit = r => admin('/remittances', { riderId: rider.user.id, requestIds: [r.id], received: r.platform });
  await remit(paid);
  await admin('/users/' + user.id + '/block', { reason: 'secret-block' });
  await remove(user.id);

  await remove(user.id, 404);
  assert.equal((await buyer('/state')).user, null);
  await client()('/login', { role: 'customer', email: 'secretmail@test.test', password }, 401);
  assert.deepEqual((await admin('/customers')).customers.filter(c => c.id === user.id), []);
  const seen = async r => (await admin('/state')).requests.find(x => x.id === r.id);
  assert.deepEqual([(await seen(paid)).customerName, (await seen(paid)).address], ['Deleted customer', '']);
  assert.equal((await seen(open)).customerName, 'Deleted customer');
  // This one waits for its remittance, then goes too, without waiting 90 days.
  assert.equal((await seen(unpaid)).address, delivery.address);
  await remit(unpaid);
  advance(days(1));
  await restart();
  await admin('/login', { role: 'admin', email: 'admin@pasabuy.local', password: s.adminPassword });
  assert.equal((await seen(unpaid)).customerName, 'Deleted customer');
  assert.deepEqual(leftIn(dbPath, [...secrets, 'Secretname', 'secretmail', '555 0001', '9175550001']), []);

  const register = (phone, email, status) => client()('/register', { name: 'New', email, password, phone }, status);
  await register('+63 917 555 0001', 'secretmail@test.test', 403);
  await register('0917 555 0002', 'secretmail@test.test', 200);
});

test('an admin deletes a rider only when nothing is owed, and the name stays on the money', async t => {
  const s = await setup(t);
  const { admin, rider2, buyer, send, act, client, password, dbPath } = s;
  const id = (await admin('/staff')).riders.find(r => r.name === 'Second Rider').id;
  const remove = (status = 200) => admin('/users/' + id + '/delete', {}, status);
  const r = await send(buyer);
  await act(rider2, r, 'accept');
  assert.match((await remove(409)).error, /active booking/);
  const { proposal } = await act(rider2, r, 'propose', list);
  await act(buyer, r, 'approve', { proposalId: proposal.id });
  await act(rider2, r, 'purchase', { prices: [9000, 6000], receipt: 'OR-1', photo });
  const done = await act(rider2, r, 'deliver', { cash: 30000 });
  assert.match((await remove(409)).error, /unpaid balance/);
  const remit = body => admin('/remittances', { riderId: id, requestIds: [], received: 0, ...body });
  await remit({ requestIds: [r.id], received: done.platform - 100, note: 'Short' });
  assert.match((await remove(409)).error, /unpaid balance/);
  await remit({ received: 100, note: 'Shortage paid' });
  await remove();
  assert.equal((await rider2('/state')).user, null);
  await client()('/login', { role: 'rider', email: 'r2@test.test', password }, 401);
  assert.ok(!(await admin('/staff')).riders.some(x => x.id === id));
  assert.equal((await admin('/remittances')).bookings[0].riderName, 'Second Rider');
  assert.equal((await admin('/remittances')).remittances[0].riderName, 'Second Rider');
  assert.deepEqual(leftIn(dbPath, ['r2@test.test', '09170000002']), []);
  // Not suspended, so the number is free again.
  await client()('/register', { name: 'Ana', email: 'ana@test.test', password, phone: '09170000002' });
});

const jpeg = size => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.from('menu-bytes'), Buffer.alloc(size)]).toString('base64');

test('menu photos are JPEG only, limited, sent once and seen by the booking people only', async t => {
  const { admin, rider, rider2, buyer, customer, send, act, inject, sessionOf, advance } = await setup(t);
  const other = await customer('ana');
  const r = await send(buyer), path = '/requests/' + r.id;
  await rider(path + '/menu-photo', { photo }, 403);
  await act(rider, r, 'accept');
  for (const call of [buyer, admin, rider2]) await call(path + '/menu-photo', { photo }, 403);
  await rider(path + '/menu-photo', { photo: Buffer.from('<svg/>').toString('base64') }, 400);
  assert.match((await rider(path + '/menu-photo', { photo: jpeg(310000) }, 400)).error, /too large/);
  // A repeat after a lost reply is one photo.
  const again = () => inject({ method: 'POST', url: '/api' + path + '/menu-photo', payload: { photo: jpeg(290000) },
    cookies: sessionOf(rider), headers: { 'idempotency-key': 'menu-photo-1' } });
  const { id } = (await again()).json();
  assert.deepEqual((await again()).json(), { repeated: true });
  const file = path + '/photos/' + id;
  for (const call of [buyer, rider, admin]) {
    const res = await call(file);
    assert.equal(res.headers['content-type'], 'image/jpeg');
    assert.ok(res.rawPayload.includes('menu-bytes'));
  }
  for (const [call, status] of [[other, 403], [rider2, 403], [() => inject({ url: '/api' + file }).then(x => assert.equal(x.statusCode, 401)), 401]]) {
    await call(file, undefined, status);
  }
  // The number of a photo of another booking opens nothing here.
  const second = await send(other);
  await act(rider2, second, 'accept');
  await rider2('/requests/' + second.id + '/photos/' + id, undefined, 404);
  const [message] = (await buyer(path + '/messages')).messages;
  assert.deepEqual([message.photo, message.role], [1, 'rider']);
  const mine = (await buyer('/state')).requests[0];
  assert.deepEqual([mine.menuPhotos, mine.unread], [[id], 1]);
  for (let i = 0; i < 9; i++) await rider(path + '/menu-photo', { photo });
  assert.match((await rider(path + '/menu-photo', { photo }, 409)).error, /up to 10/);

  // A replacement rider gets none of them.
  await act(rider2, second, 'release', { reason: 'No answer' });
  await act(admin, r, 'reassign', { reason: 'Flat tire', riderId: (await rider2('/state')).user.id });
  await rider(file, undefined, 403);
  await rider2(file, undefined, 404);
  assert.deepEqual((await rider2('/state')).requests.find(x => x.id === r.id).menuPhotos, []);
  const { proposal } = await act(rider2, r, 'propose', list);
  await act(buyer, r, 'approve', { proposalId: proposal.id });
  await rider2(path + '/menu-photo', { photo });
  const [own] = (await rider2('/state')).requests.find(x => x.id === r.id).menuPhotos;
  await act(rider2, r, 'purchase', { prices: [9000, 6000], receipt: 'OR-1', photo });
  await rider2(path + '/menu-photo', { photo }, 409);
  await act(rider2, r, 'deliver', { cash: 30000 });
  advance(24 * 3600000);
  await rider2(path + '/photos/' + own, undefined, 403);
  await buyer(path + '/photos/' + own);
});

test('the customer changes a copy of the list, and nothing is bought before a new agreement', async t => {
  const { admin, rider, rider2, buyer, send, act } = await setup(t);
  const r = await send(buyer);
  const wish = { items: [{ name: 'Burger', qty: 3, from: 0, note: 'No onions' }, { name: 'Halo-halo', qty: 1 }], listId: null };
  await act(buyer, r, 'change-list', wish, 409);
  await act(rider, r, 'accept');
  for (const call of [rider, rider2, admin]) await act(call, r, 'change-list', wish, 403);
  await act(buyer, r, 'change-list', { ...wish, items: [] }, 400);
  await act(buyer, r, 'change-list', { ...wish, items: [{ name: 'X', qty: 1, from: 9 }] }, 400);
  let now = await act(buyer, r, 'change-list', wish);
  assert.equal(now.status, 'claimed');
  assert.deepEqual(now.request, r.request);

  // The rider must have seen the newest list. Names left out are shown to the customer.
  const priced = { items: [{ name: 'Burger', qty: 3, price: 9000, from: 0 }] };
  assert.match((await act(rider, r, 'propose', priced, 409)).error, /changed the list/);
  now = await act(rider, r, 'propose', { ...priced, wantedId: now.wanted.id });
  assert.deepEqual(now.proposal.missing, ['Halo-halo']);

  // Instead of agreeing, the customer changes the list again. An older copy is refused.
  await act(buyer, r, 'change-list', { ...wish, listId: 'old' }, 409);
  now = await act(buyer, r, 'change-list', { ...wish, listId: now.proposal.id });
  assert.deepEqual([now.status, now.proposal, now.approvals.at(-1).decision], ['claimed', null, 'return']);
  await act(rider, r, 'purchase', { prices: [9000], receipt: 'OR-1', photo }, 409);
  // The food limit counts for changed lists too.
  const { id: wantedId } = now.wanted;
  assert.equal(now.foodLimit, 100000);
  await act(rider, r, 'propose', { wantedId, items: [{ name: 'Burger', qty: 3, price: 40000, from: 0 }] }, 409);
  now = await act(rider, r, 'propose', { wantedId, items: [...priced.items, { name: 'Halo-halo', qty: 1, price: 5000 }] });
  assert.deepEqual(now.proposal.missing, []);
  now = await act(buyer, r, 'approve', { proposalId: now.proposal.id });
  assert.equal(now.status, 'confirmed');
  assert.deepEqual(now.request, r.request);
  await act(rider, r, 'purchase', { prices: [9000, 5000], receipt: 'OR-1', photo });
  await act(buyer, r, 'change-list', { ...wish, listId: now.agreed.id }, 409);
});

test('a change of an agreed list waits until the rider says if the food is paid', async t => {
  const { admin, rider, rider2, buyer, send, act } = await setup(t);
  const agree = async () => {
    const r = await send(buyer);
    await act(rider, r, 'accept');
    const { proposal } = await act(rider, r, 'propose', list);
    return act(buyer, r, 'approve', { proposalId: proposal.id });
  };
  const wish = r => ({ items: [{ name: 'Burger', qty: 1, from: 0 }], listId: r.agreed.id });
  const buy = { prices: [9000, 6000], receipt: 'OR-1', photo };

  // Already paid: the agreed list was never touched and can be recorded.
  const paid = await agree();
  let now = await act(buyer, paid, 'change-list', wish(paid));
  assert.deepEqual([now.status, now.agreed, now.wanted], ['confirmed', paid.agreed, undefined]);
  assert.match((await rider('/state')).alert.text, /Do not buy yet/);
  for (const [action, body] of [['purchase', buy], ['propose', list]]) {
    assert.match((await act(rider, paid, action, body, 409)).error, /Do not buy yet/);
  }
  await act(rider2, paid, 'keep-list', {}, 403);
  await act(buyer, paid, 'take-change', { notPaid: true, changeId: now.listAsk.id }, 403);
  now = await act(rider, paid, 'keep-list');
  assert.deepEqual([now.status, now.agreed, now.listAsk], ['confirmed', paid.agreed, null]);
  assert.match((await act(buyer, paid, 'change-list', wish(paid), 409)).error, /already paid/);
  // The rider's answer counts more than a tick by the admin.
  for (const action of ['cancel', 'reassign']) {
    assert.match((await act(admin, paid, action, { reason: 'Mistake', notPaid: true }, 409)).error, /rider already paid/i);
  }
  assert.equal((await act(rider, paid, 'purchase', buy)).food, 24000);
  await act(rider, paid, 'deliver', { cash: 30000 });

  // Not paid: the agreement ends, and the new list needs its own agreement.
  const unpaid = await agree();
  now = await act(buyer, unpaid, 'change-list', wish(unpaid));
  const first = now.listAsk.id;
  now = await act(buyer, unpaid, 'change-list', wish(unpaid));
  await act(rider, unpaid, 'take-change', { notPaid: true, changeId: first }, 409);
  await act(rider, unpaid, 'take-change', { changeId: now.listAsk.id }, 400);
  now = await act(rider, unpaid, 'take-change', { notPaid: true, changeId: now.listAsk.id });
  assert.deepEqual([now.status, now.agreed, now.wanted.items[0].qty], ['claimed', null, 1]);
  await act(rider, unpaid, 'purchase', buy, 409);
  now = await act(rider, unpaid, 'propose', { wantedId: now.wanted.id, items: [{ name: 'Burger', qty: 1, price: 9000, from: 0 }] });
  now = await act(buyer, unpaid, 'approve', { proposalId: now.proposal.id });
  // Opened again for other riders, the newest wish of the customer is kept.
  await act(buyer, unpaid, 'change-list', { items: [{ name: 'Pizza', qty: 1 }], listId: now.agreed.id });
  // Moved to another rider, the change still stops the purchase.
  await act(admin, unpaid, 'reassign', { reason: 'Flat tire', notPaid: true, riderId: (await rider2('/state')).user.id });
  await act(rider2, unpaid, 'purchase', { ...buy, prices: [9000] }, 409);
  now = await act(admin, unpaid, 'reassign', { reason: 'Flat tire', notPaid: true });
  assert.deepEqual([now.status, now.listAsk, now.wanted.items[0].name], ['open', null, 'Pizza']);
  const offer = (await rider('/state')).requests.find(x => x.status === 'open');
  assert.deepEqual([offer.listAsks, offer.phone, offer.menuPhotos], [undefined, undefined, undefined]);
  const { events } = await admin('/requests/' + unpaid.id + '/timeline');
  for (const text of ['asked to change the agreed list', 'had not paid yet and took the changed list']) {
    assert.ok(events.some(e => e.text.endsWith(text)), text);
  }
});

test('an admin records the purchase and delivery when the rider cannot, always with a reason', async t => {
  const box = await setup(t);
  const { admin, rider, rider2, buyer, send, act } = box;
  const bought = { prices: [9000, 5000], receipt: 'OR-9', reason: 'Phone is dead' };
  const r = await send(buyer);
  await act(rider, r, 'accept');
  const { proposal } = await act(rider, r, 'propose', list);
  // Never before the customer agreed, never above the agreed price, and never without a reason.
  await act(admin, r, 'purchase', bought, 409);
  const { agreed } = await act(buyer, r, 'approve', { proposalId: proposal.id });
  await act(admin, r, 'purchase', { ...bought, prices: [9001, 5000] }, 409);
  await act(admin, r, 'purchase', { ...bought, reason: ' ' }, 400);
  for (const call of [buyer, rider2]) await act(call, r, 'purchase', { ...bought, photo }, 403);
  // Only the admin may leave out the photo. A waiting change or cancellation is answered by the purchase.
  await act(rider, r, 'purchase', bought, 400);
  await act(buyer, r, 'change-list', { items: [{ name: 'Pizza', qty: 1 }], listId: agreed.id });
  await act(buyer, r, 'ask-cancel', { reason: 'Too slow' });
  let now = await act(admin, r, 'purchase', bought);
  assert.deepEqual([now.status, now.food, now.total, now.riderId], ['purchased', 23000, 27500, rider.user.id]);
  assert.deepEqual([now.listAsk, now.listAsks[0].decision, now.cancelAsk, now.purchase.photo], [null, 'paid', null, false]);
  await admin('/requests/' + r.id + '/receipt', undefined, 404);
  await act(rider, r, 'purchase', { ...bought, photo }, 409);

  await act(admin, r, 'deliver', { cash: 30000 }, 400);
  await act(admin, r, 'deliver', { cash: 27499, reason: 'Phone is dead' }, 400);
  for (const call of [buyer, rider2]) await act(call, r, 'deliver', { cash: 30000, reason: 'x' }, 403);
  now = await act(admin, r, 'deliver', { cash: 30000, reason: 'Came to the office' });
  assert.deepEqual([now.status, now.change, now.platform], ['completed', 2500, 1125]);
  // The money belongs to the rider as usual, and both people are free again.
  assert.equal((await rider('/remittances')).bookings.find(b => b.id === r.id).due, 1125);
  assert.deepEqual((await admin('/requests/' + r.id + '/timeline')).events.slice(0, 2).map(e => e.text), [
    'Administrator recorded that Pilot Rider delivered and collected ₱275: Came to the office',
    'Administrator recorded that Pilot Rider bought the food for ₱230: Phone is dead',
  ]);
  for (const call of [buyer, rider]) assert.ok(!JSON.stringify((await call('/state')).requests).includes('Phone is dead'));
  assert.match((await rider('/alerts', {})).alerts.map(a => a.text).join(), /an admin recorded the delivery/);
  const second = await buy(box);
  // A rider's own delivery after that is written as the rider's.
  await act(rider, second, 'deliver', { cash: 28500 });
  assert.match((await admin('/requests/' + second.id + '/timeline')).events[0].text, /^Pilot Rider delivered and collected/);
});
