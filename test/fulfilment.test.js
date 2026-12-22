import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { buildApp } from '../server/app.js';
import { parseRequestText } from '../shared/requests.js';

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
  let app = await buildApp({ dbPath, maps, now: () => ++time });
  t.after(async () => { await app.close(); rmSync(dir, { recursive: true, force: true }); });
  const client = () => {
    let cookies = {};
    return async (path, payload, status = 200, method = payload ? 'POST' : 'GET') => {
      const res = await app.inject({ method, url: '/api' + path, cookies, payload });
      assert.equal(res.statusCode, status, method + ' ' + path + ' ' + res.body);
      if (res.cookies.length) cookies = { [res.cookies[0].name]: res.cookies[0].value };
      return res.headers['content-type'].includes('json') ? res.json() : res;
    };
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
  await admin('/staff', { name: 'Second Rider', email: 'r2@test.test', password });
  const rider2 = client();
  await rider2('/login', { role: 'rider', email: 'r2@test.test', password });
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
    admin, rider, rider2, buyer: await customer('sam'), customer, send, act, dbPath, routes,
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
    collected: 46500, food: 42000, riderPay: 3375, due: 1125, remittanceId: null,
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
