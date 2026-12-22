import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { buildApp } from '../server/app.js';
import { parseRequestText } from '../shared/requests.js';

const pin = { lat: 8.0445, lng: 126.063 };
const delivery = {
  store: { name: 'Minute Burger', pin: { lat: 8.0461, lng: 126.0622 }, address: 'National Highway' },
  pin, area: 'Trento', address: 'Near the market', phone: '09123456789', notes: 'Call first',
};
const sampleText = [
  'Please buy the following:',
  '- 2 Chicken Burgers',
  '- 1 Large Pepperoni Pizza',
  '- 3 Iced Coffees',
  '- 1 Large Fries',
  '',
  'Please make sure the drinks have less sugar.',
].join('\n');
const sampleItems = [
  { name: 'Chicken Burgers', qty: 2, store: 'Bun & Co.', alternatives: 'Chicken sandwich' },
  { name: 'Iced Coffees', qty: 3, size: 'Large', instructions: 'Less sugar' },
];
const normalizeItem = item => ({
  name: item.name, qty: item.qty, store: item.store ?? '', brand: item.brand ?? '',
  size: item.size ?? '', flavor: item.flavor ?? '', instructions: item.instructions ?? '',
  alternatives: item.alternatives ?? '',
});

async function setup(t) {
  const dir = mkdtempSync(join(tmpdir(), 'pasa-requests-'));
  const dbPath = join(dir, 'db.sqlite');
  let time = Date.parse('2026-01-01T17:59:00+08:00');
  let app = await buildApp({ dbPath, now: () => time });
  t.after(async () => {
    await app.close();
    rmSync(dir, { recursive: true, force: true });
  });
  function client() {
    let cookies = {};
    return async (path, payload, status = 200, headers = {}) => {
      const method = !payload ? 'GET' : ['/menu', '/settings', '/zones', '/online'].includes(path) ? 'PUT' : 'POST';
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
  const account = { name: 'Sam', email: 'sam@buyer.test', password: randomUUID(), phone: delivery.phone };
  const { user } = await buyer('/register', account);
  const admin = await login('admin');
  const rider = await login('rider');
  await rider('/online', { online: true });
  return {
    dir, dbPath, buyer, user, account, admin, rider, client, login,
    advance: ms => { time += ms; },
    restart: async () => { await app.close(); app = await buildApp({ dbPath, now: () => time }); },
  };
}

test('free-form request text parses into structured rows and instructions', () => {
  const parsed = parseRequestText(sampleText);
  assert.deepEqual(parsed.items, [
    { name: 'Chicken Burgers', qty: 2 },
    { name: 'Large Pepperoni Pizza', qty: 1 },
    { name: 'Iced Coffees', qty: 3 },
    { name: 'Large Fries', qty: 1 },
  ]);
  assert.equal(parsed.instructions, 'Please make sure the drinks have less sugar.');
  assert.deepEqual(parseRequestText('1. 2x Chicken Burgers\nBuko Juice').items, [
    { name: 'Chicken Burgers', qty: 2 },
    { name: 'Buko Juice', qty: 1 },
  ]);
});

test('shopping requests are customer-only and use server delivery pricing', async t => {
  const { buyer, admin, rider, client } = await setup(t);
  const guest = client();
  await guest('/request-quotes', delivery, 401);
  await guest('/requests', { quoteId: 'x', requestText: '1 fries' }, 401);
  await admin('/request-quotes', delivery, 403);
  await admin('/requests', { quoteId: 'x', requestText: '1 fries' }, 403);
  await rider('/request-quotes', delivery, 403);
  await buyer('/request-quotes', { ...delivery, area: 'Algon' }, 400);
  await buyer('/request-quotes', { ...delivery, pin: { lat: 0, lng: 0 } }, 400);
  const quote = await buyer('/request-quotes', { ...delivery, fee: 1, total: 1, share: 99 });
  assert.equal(quote.kind, 'request-quote');
  assert.equal(quote.food, 0);
  assert.equal(quote.total, quote.fee);
  assert.equal(quote.base, 4500);
  assert.equal(quote.fee, 4500);
  assert.equal(quote.area, 'Trento');
  assert.equal(quote.band, 'Day');
  assert.equal(quote.expiresAt, Date.parse('2026-01-01T17:59:00+08:00') + 300000);
  await buyer('/requests', { quoteId: quote.id, requestText: '   ' }, 400);
  await buyer('/requests', { quoteId: quote.id, requestText: '1 fries', items: [] }, 400);
});

test('a request preserves the original text and structured items and locks the quoted fee', async t => {
  const { buyer, admin, rider, client, user, account, dbPath, restart } = await setup(t);
  const quote = await buyer('/request-quotes', delivery);
  // Change fees, share and the old menu after the quote is locked.
  const { settings } = await admin('/state');
  await admin('/settings', { ...settings, rain: true, share: 15 });
  await admin('/menu', { items: [] });
  const payload = {
    quoteId: quote.id,
    requestText: sampleText,
    items: sampleItems.map(item => ({ ...item, price: 1, lineTotal: 1 })),
    instructions: 'Call on arrival and keep drinks cold.',
    food: 99999,
    total: 1,
  };
  const request = await buyer('/requests', payload);
  assert.equal(request.kind, 'shopping');
  assert.match(request.reference, /^PB-20260101-[2-9A-HJ-NP-Z]{4}$/);
  assert.equal(request.createdAt, Date.parse('2026-01-01T17:59:00+08:00'));
  assert.equal(request.status, 'open');
  assert.equal(request.customerId, user.id);
  assert.equal(request.customerName, 'Sam');
  assert.equal(request.phone, delivery.phone);
  assert.equal(request.address, delivery.address);
  assert.equal(request.notes, delivery.notes);
  assert.deepEqual(request.pin, pin);
  assert.equal(request.area, 'Trento');
  assert.equal(request.band, 'Day');
  assert.equal(request.base, 4500);
  assert.deepEqual(request.extras, []);
  assert.equal(request.fee, 4500);
  assert.equal(request.share, 25);
  assert.equal(request.platform, 1125);
  assert.equal(request.riderPay, 3375);
  assert.equal(request.food, null);
  assert.equal(request.total, null);
  assert.equal(request.purchase, null);
  assert.equal(request.riderId, null);
  assert.equal(request.request.text, sampleText);
  assert.equal(request.request.instructions, 'Call on arrival and keep drinks cold.');
  assert.deepEqual(request.request.items, sampleItems.map(normalizeItem));
  assert.equal(request.request.items[0].price, undefined);

  assert.deepEqual((await buyer('/state')).requests, [request]);
  assert.deepEqual((await admin('/state')).requests, [request]);
  const guest = client();
  assert.deepEqual((await guest('/state')).requests, []);
  const other = client();
  await other('/register', { ...account, email: 'other@buyer.test' });
  assert.deepEqual((await other('/state')).requests, []);
  const offer = (await rider('/state')).requests[0];
  for (const key of ['pin', 'address', 'phone', 'notes', 'customerName', 'customerId']) {
    assert.equal(offer[key], undefined);
  }
  assert.equal(offer.request.text, sampleText);
  assert.equal(offer.reference, request.reference);

  const raw = new DatabaseSync(dbPath);
  try {
    const events = raw.prepare("SELECT actor, action, snapshot FROM events WHERE action='request.create'").all();
    assert.equal(events.length, 1);
    assert.equal(events[0].actor, user.id);
    assert.equal(JSON.parse(events[0].snapshot).id, request.id);
  } finally {
    raw.close();
  }

  await restart();
  assert.deepEqual((await buyer('/state')).requests, [request]);

  // A new quote after the changes uses the new fee and share snapshot.
  await admin('/requests/' + request.id + '/cancel', {});
  const nextQuote = await buyer('/request-quotes', delivery);
  assert.equal(nextQuote.fee, 6000);
  assert.equal(nextQuote.base, 4500);
  assert.deepEqual(nextQuote.extras, [{ code: 'rain', label: 'Rainy Day', amount: 1500 }]);
  const next = await buyer('/requests', { quoteId: nextQuote.id, requestText: '1 Large Fries' });
  assert.equal(next.fee, 6000);
  assert.equal(next.share, 15);
  assert.equal(next.platform, 900);
  assert.equal(next.riderPay, 5100);
  assert.equal(next.request.items[0].name, 'Large Fries');
});

test('quotes expire after five minutes, retries are idempotent, and cart quotes are rejected', async t => {
  const { buyer, client, account, advance } = await setup(t);
  const other = client();
  await other('/register', { ...account, email: 'other@buyer.test' });
  const cartQuote = await buyer('/quotes', { ...delivery, items: [{ id: 'item1', qty: 1 }] });
  await buyer('/requests', { quoteId: cartQuote.id, requestText: sampleText }, 409);
  const quote = await buyer('/request-quotes', delivery);
  advance(299999);
  const payload = { quoteId: quote.id, requestText: sampleText };
  const [first, retry] = await Promise.all([buyer('/requests', payload), buyer('/requests', payload)]);
  assert.equal(first.id, retry.id);
  assert.equal(first.reference, retry.reference);
  assert.equal(first.request.text, sampleText);
  assert.equal(first.request.instructions, 'Please make sure the drinks have less sugar.');
  assert.deepEqual(first.request.items, [
    normalizeItem({ name: 'Chicken Burgers', qty: 2 }),
    normalizeItem({ name: 'Large Pepperoni Pizza', qty: 1 }),
    normalizeItem({ name: 'Iced Coffees', qty: 3 }),
    normalizeItem({ name: 'Large Fries', qty: 1 }),
  ]);
  assert.equal((await buyer('/state')).requests.length, 1);

  const expiredQuote = await other('/request-quotes', delivery);
  advance(300000);
  const expired = await other('/requests', { quoteId: expiredQuote.id, requestText: '1 Large Fries' }, 409);
  assert.match(expired.error, /expired/i);
  const textOnly = await other('/request-quotes', delivery);
  await other('/requests', { quoteId: textOnly.id, requestText: 'Please make sure it is fresh.' }, 400);
  const validQuote = await other('/request-quotes', delivery);
  const placed = await other('/requests', { quoteId: validQuote.id, requestText: '1 Large Fries' });
  assert.equal(placed.request.items[0].name, 'Large Fries');
  assert.equal(placed.request.items[0].qty, 1);
});

test('one active request per customer, with role-checked cancellation and slot release', async t => {
  const { buyer, admin, rider, client, account, user } = await setup(t);
  const other = client();
  await other('/register', { ...account, email: 'other@buyer.test' });
  const firstQuote = await buyer('/request-quotes', delivery);
  const first = await buyer('/requests', { quoteId: firstQuote.id, requestText: sampleText });
  const secondQuote = await buyer('/request-quotes', delivery);
  const blocked = await buyer('/requests', { quoteId: secondQuote.id, requestText: '1 Large Fries' }, 409);
  assert.match(blocked.error, /current request/i);
  await other('/requests/' + first.id + '/cancel', {}, 403);
  await rider('/requests/' + first.id + '/cancel', {}, 403);
  await buyer('/requests/' + first.id + '/unknown', {}, 404);
  const cancelled = await admin('/requests/' + first.id + '/cancel', {});
  assert.equal(cancelled.status, 'cancelled');
  assert.equal(cancelled.cancelledByRole, 'admin');
  await buyer('/requests/' + first.id + '/cancel', {}, 409);

  // Cancelling releases the active slot; the unused quote can then be submitted.
  const next = await buyer('/requests', { quoteId: secondQuote.id, requestText: '1 Large Fries' });
  assert.notEqual(next.id, first.id);
  assert.equal(next.status, 'open');
  const ownCancelled = await buyer('/requests/' + next.id + '/cancel', {});
  assert.equal(ownCancelled.status, 'cancelled');
  assert.equal(ownCancelled.cancelledBy, user.id);
  assert.equal(ownCancelled.cancelledByRole, 'customer');
});
