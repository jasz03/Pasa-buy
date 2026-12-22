import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { buildApp } from '../server/app.js';
import { migrations, runMigrations } from '../server/migrations.js';
import { findAddress, readAddress } from '../server/geocode.js';
import { defaults, resolveArea } from '../server/pricing.js';
import boundaries from '../server/areas.json' with { type: 'json' };

const at = time => Date.parse('2026-01-01T' + time + '+08:00');
const trento = { lat: 8.0445, lng: 126.063 };
const store = { name: 'Minute Burger', pin: { lat: 8.0461, lng: 126.0622 }, address: 'National Highway' };
const unmapped = ['Isdaon', 'Algon', 'Algon JJM', 'Onoman', 'Maitum', 'Sarmiento', 'Simulao', 'Babadan',
  'Timberland', 'Lower / Upper Lucad'];

async function setup(t, time = '12:00') {
  const clock = { now: at(time) };
  const app = await buildApp({ dbPath: ':memory:', now: () => clock.now });
  t.after(() => app.close());
  let cookies = {};
  const post = async (path, payload, status = 200) => {
    const res = await app.inject({ method: 'POST', url: '/api/' + path, payload, cookies });
    assert.equal(res.statusCode, status, res.body);
    if (res.cookies.length) cookies = { [res.cookies[0].name]: res.cookies[0].value };
    return res.json();
  };
  return { clock, post };
}

// A point of the polygon that no other boundary touches, found by scanning its own box.
function inside(feature) {
  const ring = feature.geometry.coordinates[0], lng = ring.map(p => p[0]), lat = ring.map(p => p[1]);
  const [x0, x1, y0, y1] = [Math.min(...lng), Math.max(...lng), Math.min(...lat), Math.max(...lat)];
  for (const fy of [0.5, 0.4, 0.6, 0.3, 0.7]) for (const fx of [0.5, 0.4, 0.6, 0.3, 0.7]) {
    const pin = { lat: y0 + (y1 - y0) * fy, lng: x0 + (x1 - x0) * fx };
    if (resolveArea(pin, { features: [feature] }).length) return pin;
  }
  throw new Error('No inside point for ' + feature.properties.adm4_en);
}

test('a pin inside each mapped area gets that area and its day and night rate', async t => {
  const { clock, post } = await setup(t);
  const covered = new Set();
  for (const feature of boundaries.features) {
    const pin = inside(feature), { areas } = feature.properties;
    for (const area of areas) {
      covered.add(area);
      const rate = defaults.rates.find(r => r.area === area);
      for (const [time, band, fee] of [['12:00', 'Day', rate.day], ['22:00', 'Night', rate.night]]) {
        clock.now = at(time);
        const found = await post('locate', areas.length > 1 ? { ...pin, area } : pin);
        assert.deepEqual(found.areas, areas);
        assert.equal(found.estimate.area, area);
        assert.equal(found.estimate.band, band);
        assert.equal(found.estimate.fee, fee);
      }
    }
  }
  assert.equal(covered.size, 18);
  // These have no boundary data, so no pin may ever be priced as one of them.
  assert.deepEqual(defaults.rates.map(r => r.area).filter(a => !covered.has(a)), unmapped);
});

test('pins near, on and across a boundary never get a guessed price', async t => {
  const { post } = await setup(t);
  const locate = pin => post('locate', pin);
  // Midpoint of the edge shared by Trento and Red Soil, then about 30 m to each side.
  const rings = Object.fromEntries(boundaries.features.map(f => [f.properties.areas[0], f.geometry.coordinates[0]]));
  const key = p => p.join(',');
  const other = new Set(rings['Red Soil'].map(key));
  const ring = rings.Trento;
  const i = ring.findIndex((p, n) => n + 1 < ring.length && other.has(key(p)) && other.has(key(ring[n + 1])));
  assert.ok(i >= 0, 'Trento and Red Soil share an edge');
  const [a, b] = [ring[i], ring[i + 1]], length = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const beside = offset => ({
    lng: (a[0] + b[0]) / 2 - (b[1] - a[1]) / length * offset, lat: (a[1] + b[1]) / 2 + (b[0] - a[0]) / length * offset,
  });
  const sides = [await locate(beside(0.00027)), await locate(beside(-0.00027))];
  assert.deepEqual(sides.map(s => s.areas[0]).sort(), ['Red Soil', 'Trento']);
  assert.ok(sides.every(s => s.estimate.area === s.areas[0]));
  // A corner belongs to both areas.
  assert.deepEqual(await locate({ lng: a[0], lat: a[1] }), { areas: [], overlap: true, estimate: null });
  // The imported Patrocinio and Langkilaan boundaries overlap here.
  assert.deepEqual(await locate({ lat: 7.957, lng: 126.061 }), { areas: [], overlap: true, estimate: null });
});

test('pins outside coverage or claimed as another area cannot be quoted', async t => {
  const { post } = await setup(t);
  await post('register', { name: 'Pin', email: 'pin@test.test', password: 'test-password', phone: '09123456789' });
  const delivery = { store, address: 'Test', phone: '09123456789' };
  for (const pin of [{ lat: 14.5995, lng: 120.9842 }, { lat: 0, lng: 0 }, { lat: 8.3, lng: 126.063 }]) {
    assert.deepEqual(await post('locate', { ...pin, area: 'Trento' }), { areas: [], estimate: null });
    await post('request-quotes', { ...delivery, pin, area: 'Trento' }, 400);
  }
  for (const area of ['Red Soil', ...unmapped]) await post('request-quotes', { ...delivery, pin: trento, area }, 400);
  await post('request-quotes', { ...delivery, pin: { lat: 7.957, lng: 126.061 }, area: 'Patrocinio' }, 400);
  assert.equal((await post('request-quotes', { ...delivery, pin: trento, area: 'Trento', fee: 1 })).fee, 4500);
});

test('the pin fee and the locked quote change exactly at 06:00 and 18:00 Manila time', async t => {
  const { clock, post } = await setup(t);
  await post('register', { name: 'Pin', email: 'pin@test.test', password: 'test-password', phone: '09123456789' });
  for (const [time, band, fee] of [
    ['05:59:59', 'Night', 6000], ['06:00:00', 'Day', 4500], ['17:59:59', 'Day', 4500], ['18:00:00', 'Night', 6000],
  ]) {
    clock.now = at(time);
    const { estimate } = await post('locate', trento);
    assert.deepEqual([estimate.band, estimate.fee], [band, fee], time);
    const quote = await post('request-quotes', { store, pin: trento, area: 'Trento', address: 'Test', phone: '09123456789' });
    assert.deepEqual([quote.band, quote.fee, quote.expiresAt - clock.now], [band, fee, 300000], time);
  }
});

test('migration 5 sets a 25% share without touching earlier quotes, bookings or other settings', () => {
  const db = new DatabaseSync(':memory:');
  runMigrations(db, { definitions: migrations.slice(0, 4) });
  const old = { ...defaults, share: 0, rain: true, remote: ['Loreto'] };
  const booking = JSON.stringify({ id: 'r', customerId: 'u', status: 'completed', reference: 'PB', fee: 4500, share: 0, platform: 0, riderPay: 4500 });
  db.prepare("INSERT INTO config VALUES ('settings', ?)").run(JSON.stringify(old));
  db.exec("INSERT INTO users VALUES ('u', 'U', 'u@test.test', 'customer', '', 'x')");
  db.prepare("INSERT INTO quotes VALUES ('q', 'u', '{}', ?)").run(JSON.stringify(old));
  db.prepare("INSERT INTO requests(id, quoteId, snapshot) VALUES ('r', 'q', ?)").run(booking);
  db.exec("INSERT INTO remittances VALUES ('m', 'u', 'u', 1, 0, 0, ''); INSERT INTO remittance_items VALUES ('r', 'm')");
  const read = sql => Object.values(db.prepare(sql).get())[0];
  assert.deepEqual(runMigrations(db).applied, [5]);
  assert.deepEqual(JSON.parse(read("SELECT value FROM config WHERE key='settings'")), { ...old, share: 25 });
  assert.equal(read('SELECT settings FROM quotes'), JSON.stringify(old));
  assert.equal(read('SELECT snapshot FROM requests'), booking);
  assert.equal(read('SELECT due FROM remittances'), 0);
  // A later choice by the admin survives the next start.
  db.exec("UPDATE config SET value=json_set(value, '$.share', 30) WHERE key='settings'");
  assert.deepEqual(runMigrations(db).applied, []);
  assert.equal(read("SELECT json_extract(value, '$.share') FROM config WHERE key='settings'"), 30);
  db.close();
});

test('a request needs a store pin and keeps it for the rider', async t => {
  const { post } = await setup(t);
  await post('register', { name: 'Pin', email: 'pin@test.test', password: 'test-password', phone: '09123456789' });
  const delivery = { pin: trento, area: 'Trento', address: 'Test', phone: '09123456789' };
  for (const bad of [undefined, { pin: store.pin }, { name: 'Shop' }, { name: ' ', pin: store.pin }, { name: 'Shop', pin: { lat: 91, lng: 0 } }]) {
    await post('request-quotes', { ...delivery, store: bad }, 400);
  }
  const quote = await post('request-quotes', { ...delivery, store: { ...store, price: 5 } });
  assert.deepEqual((await post('requests', { quoteId: quote.id, requestText: '1 burger' })).store, store);
});

test('address lookup is validated, off by default, and reads service replies safely', async t => {
  const app = await buildApp({ dbPath: ':memory:', geocode: async p => ({ name: 'Shop', address: p.lat + ' Street' }) });
  t.after(() => app.close());
  const ask = payload => app.inject({ method: 'POST', url: '/api/address', payload });
  assert.deepEqual((await ask({ ...trento, extra: 1 })).json(), { name: 'Shop', address: '8.0445 Street' });
  assert.equal((await ask({ lat: 'x', lng: 1 })).statusCode, 400);
  const saved = { url: process.env.GEOCODER_URL, agent: process.env.GEOCODER_USER_AGENT, fetch: globalThis.fetch };
  t.after(() => {
    globalThis.fetch = saved.fetch;
    for (const [key, value] of [['GEOCODER_URL', saved.url], ['GEOCODER_USER_AGENT', saved.agent]]) {
      if (value === undefined) delete process.env[key]; else process.env[key] = value;
    }
  });
  let calls = 0;
  globalThis.fetch = async () => { calls++; return { ok: calls > 1, status: 500, json: async () => ({ category: 'highway', name: 'Main Road', address: { road: 'Main Road', town: 'Trento' } }) }; };
  const none = { name: '', address: '' };
  delete process.env.GEOCODER_URL;
  assert.deepEqual(await findAddress(trento), none);
  assert.equal(calls, 0);
  process.env.GEOCODER_URL = 'https://geocoder.test/reverse';
  process.env.GEOCODER_USER_AGENT = 'test';
  assert.deepEqual(await findAddress(trento), none); // service failure is not cached
  assert.deepEqual(await findAddress(trento), { name: '', address: 'Main Road, Trento' });
  await findAddress(trento);
  assert.equal(calls, 2);
  assert.deepEqual(readAddress({ category: 'office', name: 'Law Office', address: {
    road: 'Cuevas-Sampaguita Road', neighbourhood: 'Purok 7-A', quarter: 'Poblacion', village: 'Concepcion', town: 'Santa Josefa' } }),
  { name: 'Law Office', address: 'Cuevas-Sampaguita Road, Purok 7-A, Poblacion, Santa Josefa' });
  assert.deepEqual(readAddress({ error: 'Unable to geocode' }), none);
});
