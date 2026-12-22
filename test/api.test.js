import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { buildApp } from '../server/app.js';

const pin = { lat: 8.0445, lng: 126.063 };
const basket = {
  pin, area: 'Trento', address: 'Near the market', phone: '09123456789', notes: 'Call first',
  items: [{ id: 'item1', qty: 2 }, { id: 'item4', qty: 1 }],
};

async function setup(t) {
  const dir = mkdtempSync(join(tmpdir(), 'pasa-'));
  let time = Date.parse('2026-01-01T17:59:00+08:00');
  const start = () => buildApp({ dbPath: join(dir, 'db.sqlite'), now: () => time });
  let app = await start();
  t.after(async () => {
    await app.close();
    rmSync(dir, { recursive: true });
  });
  function client() {
    let cookies = {};
    return async (path, payload, status = 200, headers = {}) => {
      const method = !payload ? 'GET' : ['/menu', '/settings', '/zones'].includes(path) ? 'PUT' : 'POST';
      const res = await app.inject({ method, url: '/api' + path, cookies, headers, payload });
      assert.equal(res.statusCode, status, method + ' ' + path + ' ' + res.body);
      if (res.cookies.length) {
        const c = res.cookies[0];
        assert.ok(c.httpOnly && c.sameSite);
        cookies = { [c.name]: c.value };
      }
      const data = res.json();
      if (status >= 400) assert.equal(typeof data.error, 'string');
      return data;
    };
  }
  const credentials = Object.fromEntries(readFileSync(join(dir, 'accounts.txt'), 'utf8').trim()
    .split(/\r?\n/).map(line => line.split(' ')));
  async function login(role) {
    const call = client();
    const email = role + '@pasabuy.local';
    await call('/login', { role, email, password: credentials[email] });
    return call;
  }
  const buyer = client();
  const account = { name: 'Sam', email: 'sam@buyer.test', password: randomUUID(), phone: basket.phone };
  const { user } = await buyer('/register', { ...account, role: 'admin' });
  const admin = await login('admin');
  return { buyer, user, account, admin, client, login,
    advance: ms => { time += ms; },
    restart: async () => { await app.close(); app = await start(); },
  };
}

test('registration cannot grant staff privileges and session cookies are revocable', async t => {
  const { buyer, account, user, client } = await setup(t);
  assert.equal(user.role, 'customer');
  assert.equal(user.password, undefined);
  const guest = client();
  assert.equal((await guest('/state')).user, null);
  await guest('/quotes', basket, 401);
  await buyer('/settings', {}, 403);
  await buyer('/staff', undefined, 403);
  await buyer('/zones', undefined, 403);
  await buyer('/revenue', undefined, 403);
  await buyer('/menu', {}, 403);
  await buyer('/logout', {}, 403, { origin: 'https://other.test' });
  assert.equal((await buyer('/state')).user.id, user.id);
  await buyer('/logout', {}, 200, { host: '127.0.0.1:3000', origin: 'http://127.0.0.1:3000' });
  assert.equal((await buyer('/state')).user, null);
  await guest('/login', { ...account, role: 'admin' }, 401);
  await guest('/login', { ...account, role: 'customer' });
  assert.equal((await guest('/state')).user.id, user.id);
});

test('invalid custom polygons cannot replace a valid service area', async t => {
  const { admin } = await setup(t);
  const points = [{ lat: 8, lng: 126 }, { lat: 9, lng: 127 }, { lat: 8, lng: 127 }, { lat: 9, lng: 126 }];
  for (const bad of [[pin, pin, pin], points, [points[0], points[1], { lat: 10, lng: 128 }]]) {
    await admin('/zones', { zones: [{ area: 'Trento', points: bad }] }, 400);
  }
  assert.deepEqual((await admin('/zones')).zones, []);
});

test('locked charges use original amounts and eligibility after a settings change', async t => {
  const { buyer, admin, restart, login } = await setup(t);
  const { settings } = await admin('/state');
  settings.rain = true;
  settings.share = 25;
  settings.charges.volume.amount = 2002;
  await admin('/settings', settings);
  const q = await buyer('/quotes', basket);
  settings.rain = false;
  settings.charges.volume.enabled = false;
  await admin('/settings', settings);
  await restart();
  const order = await buyer('/orders', { quoteId: q.id });
  const path = '/orders/' + order.id + '/';
  assert.equal(order.fee, 6000);
  const adjusted = await admin(path + 'volume', {});
  assert.equal(adjusted.fee, 8002);
  assert.equal(adjusted.platform, 2001);
  const rider = await login('rider');
  await rider(path + 'claim', {});
  await admin(path + 'cancel', {});
  const next = await buyer('/quotes', basket);
  const placed = await buyer('/orders', { quoteId: next.id });
  assert.equal(placed.fee, 4500);
  await admin('/orders/' + placed.id + '/volume', {}, 409);
});

test('pin controls tariff, with explicit Cuevas selection and priority for unique custom polygons', async t => {
  const { buyer, admin, client, restart } = await setup(t);
  const guest = client();
  assert.equal((await guest('/locate', pin)).estimate.fee, 4500);
  assert.deepEqual(await guest('/locate', { lat: 0, lng: 0 }), { areas: [], estimate: null });
  await buyer('/quotes', { ...basket, area: 'Algon' }, 400);
  const cuevas = { lat: 8.015, lng: 126.1 };
  assert.deepEqual(await guest('/locate', cuevas), { areas: ['Crossing Cuevas', 'Centro Cuevas'], estimate: null });
  assert.equal((await guest('/locate', { ...cuevas, area: 'Centro Cuevas' })).estimate.base, 6000);
  assert.equal((await buyer('/quotes', { ...basket, pin: cuevas, area: 'Crossing Cuevas' })).base, 5000);
  const points = [{ lat: 8.04, lng: 126.05 }, { lat: 8.04, lng: 126.09 }, { lat: 8.06, lng: 126.06 }];
  const zones = [{ area: 'Isdaon', points }];
  await admin('/zones', { zones });
  await restart();
  assert.deepEqual(await admin('/zones'), { zones });
  assert.equal((await guest('/locate', pin)).estimate.base, 7000);
  await buyer('/quotes', basket, 400);
  await admin('/zones', { zones: [...zones, { area: 'Algon', points }] });
  assert.deepEqual(await guest('/locate', pin), { areas: [], overlap: true, estimate: null });
  await buyer('/quotes', { ...basket, area: 'Algon' }, 400);
  const overlap = points.map(p => ({ ...p, lat: p.lat + 0.001 }));
  await admin('/zones', { zones: [...zones, { area: 'Isdaon', points: overlap }] });
  assert.deepEqual(await guest('/locate', pin), { areas: [], overlap: true, estimate: null });
  await buyer('/quotes', { ...basket, area: 'Isdaon' }, 400);
});

test('checkout rejects mixed shops and stale or unavailable menu items', async t => {
  const { buyer, admin } = await setup(t);
  await buyer('/quotes', { ...basket, items: [...basket.items, { id: 'item2', qty: 1 }] }, 400);
  const { id } = await buyer('/quotes', basket);
  const { menu } = await admin('/state');
  menu[0].price++;
  await admin('/menu', { items: menu });
  await buyer('/orders', { quoteId: id }, 409);
  menu[0].available = false;
  await admin('/menu', { items: menu });
  await buyer('/quotes', basket, 409);
});

test('quotes expire at five minutes and retries after a cutoff consume only one COD slot', async t => {
  const { buyer, admin, advance, client, account } = await setup(t);
  const other = client();
  await other('/register', { ...account, email: 'other@buyer.test' });
  const first = await buyer('/quotes', basket);
  const second = await buyer('/quotes', basket);
  const submit = () => buyer('/orders', { quoteId: first.id });
  await other('/orders', { quoteId: first.id }, 404);
  advance(299999);
  const [order, retry] = await Promise.all([submit(), submit()]);
  assert.equal(order.id, retry.id);
  assert.equal(order.base, 4500);
  assert.equal((await other('/state')).orders.length, 0);
  assert.equal((await admin('/state')).orders.length, 1);
  await buyer('/orders', { quoteId: second.id }, 409);
  await other('/orders/' + order.id + '/cancel', {}, 403);
  await buyer('/orders/' + order.id + '/cancel', {});
  advance(1);
  await buyer('/orders', { quoteId: second.id }, 409);
  assert.equal((await submit()).status, 'cancelled');
  const q = await buyer('/quotes', basket);
  assert.equal((await buyer('/orders', { quoteId: q.id })).base, 6000);
});

test('a rider can hold only one active delivery at a time', async t => {
  const { buyer, admin, login, client, account, restart } = await setup(t);
  const other = client();
  await other('/register', { ...account, email: 'other@buyer.test' });
  const third = client();
  await third('/register', { ...account, email: 'third@buyer.test' });
  const rider = await login('rider');
  const secondRider = { name: 'Kai', email: 'kai@riders.test', password: randomUUID(), phone: basket.phone };
  await admin('/staff', secondRider);
  const rival = client();
  await rival('/login', { ...secondRider, role: 'rider' });
  const place = async who => who('/orders', { quoteId: (await who('/quotes', basket)).id });
  const path = order => '/orders/' + order.id + '/';
  const first = await place(buyer);
  const second = await place(other);

  await rider(path(first) + 'claim', {});
  const blocked = await rider(path(second) + 'claim', {}, 409);
  assert.match(blocked.error, /current delivery/i);
  await rival(path(second) + 'claim', {});
  await restart();
  const thirdOrder = await place(third);
  const blockedAfterRestart = await rival(path(thirdOrder) + 'claim', {}, 409);
  assert.match(blockedAfterRestart.error, /current delivery/i);

  // Admin cancelling a claimed order releases that rider's active-trip slot.
  await admin(path(second) + 'cancel', {});
  await rival(path(thirdOrder) + 'claim', {});
  await admin(path(first) + 'cancel', {});
  const fourth = await place(buyer);
  await rider(path(fourth) + 'claim', {});
  await rider(path(fourth) + 'arrive', {});
  await rider(path(fourth) + 'purchase', { prices: [9000, 5000], receipt: 'R-1' });
  const delivered = await rider(path(fourth) + 'deliver', { cash: 30000 });
  assert.equal(delivered.status, 'completed');

  // Completing a delivery frees the rider to claim another open order.
  const fifth = await place(buyer);
  await rider(path(fifth) + 'claim', {});
  // A cancelled order itself stays closed.
  await rider(path(second) + 'claim', {}, 409);
});

test('only the assigned rider can purchase and settle, with verified adjustments and food approvals', async t => {
  const { buyer, admin, login, client, advance, restart } = await setup(t);
  const rider = await login('rider');
  const second = { name: 'Kai', email: 'kai@riders.test', password: randomUUID(), phone: basket.phone };
  await admin('/staff', second);
  assert.equal((await admin('/staff')).riders.length, 2);
  const rival = client();
  await rival('/login', { ...second, role: 'rider' });
  const { settings } = await admin('/state');
  await admin('/settings', { ...settings, share: 15 });
  const q = await buyer('/quotes', basket);
  await admin('/settings', settings);
  const order = await buyer('/orders', { quoteId: q.id });
  const path = '/orders/' + order.id + '/';
  const offer = (await rider('/state')).orders[0];
  for (const key of ['pin', 'address', 'phone', 'notes', 'customerName', 'customerId']) {
    assert.equal(offer[key], undefined);
  }
  await buyer(path + 'claim', {}, 403);
  await rider(path + 'claim', {});
  await rival(path + 'claim', {}, 409);
  await rival(path + 'arrive', {}, 403);
  await buyer(path + 'cancel', {}, 409);
  await rider(path + 'arrive', {});
  await rider(path + 'volume', {});
  await admin(path + 'volume', {}, 409);
  advance(1800000);
  await rider(path + 'wait', {}, 409);
  advance(1);
  await rider(path + 'wait', {});
  await rider(path + 'confirm-wait', {}, 403);
  const adjusted = await admin(path + 'confirm-wait', {});
  assert.equal(adjusted.fee, 8000);
  assert.equal(adjusted.band, 'Day');
  await admin(path + 'confirm-wait', {}, 409);
  const bill = { prices: [9500, 3000], receipt: 'R-22' };
  const pending = await rider(path + 'purchase', bill);
  assert.equal(pending.status, 'approval'); // one line rose even though the subtotal fell
  assert.equal(pending.food, 23000);
  await rider(path + 'approve', {}, 403);
  await buyer(path + 'reject', {}, 409);
  const first = { proposalId: pending.proposalId };
  assert.ok(first.proposalId);
  const rejected = await buyer(path + 'reject', first);
  assert.equal(rejected.proposed, null);
  assert.equal(rejected.proposalId, null);
  const revised = await rider(path + 'purchase', { ...bill, prices: [9600, 3000] });
  assert.notEqual(revised.proposalId, first.proposalId);
  await buyer(path + 'approve', {}, 409);
  await buyer(path + 'approve', first, 409);
  await buyer(path + 'reject', first, 409);
  const approved = await buyer(path + 'approve', { proposalId: revised.proposalId });
  assert.equal(approved.status, 'arrived');
  assert.equal(approved.proposalId, null);
  assert.equal(approved.items[0].price, 9600);
  await rider(path + 'purchase', { ...bill, receipt: '' }, 400);
  const purchased = await rider(path + 'purchase', { ...bill, prices: [9500, 2900] });
  assert.equal(purchased.status, 'purchased');
  assert.equal(purchased.food, 21900);
  assert.equal(purchased.originalFood, 23000);
  assert.equal(purchased.receipt, 'R-22');
  assert.equal((await admin('/revenue')).total, 0);
  await admin(path + 'cancel', {}, 409);
  await rider(path + 'deliver', { cash: 29899 }, 400);
  const paid = await rider(path + 'deliver', { cash: 30000 });
  assert.equal(paid.change, 100);
  await rider(path + 'deliver', { cash: 30000 }, 409);
  await restart();
  assert.deepEqual((await buyer('/state')).orders, [paid]);
  assert.deepEqual(await admin('/revenue'), {
    count: 1, food: 21900, fee: 8000, total: 29900, platform: 1200, riderPay: 6800,
  });
});
