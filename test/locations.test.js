import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { buildApp } from '../server/app.js';
import { migrations, runMigrations } from '../server/migrations.js';
import { createMaps, readAddress, readRoute } from '../server/geoapify.js';
import { cue, nextTurn, progress, turnText } from '../shared/route.js';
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
  const upTo5 = { definitions: migrations.slice(0, 5) };
  assert.deepEqual(runMigrations(db, upTo5).applied, [5]);
  assert.deepEqual(JSON.parse(read("SELECT value FROM config WHERE key='settings'")), { ...old, share: 25 });
  assert.equal(read('SELECT settings FROM quotes'), JSON.stringify(old));
  assert.equal(read('SELECT snapshot FROM requests'), booking);
  assert.equal(read('SELECT due FROM remittances'), 0);
  // A later choice by the admin survives the next start.
  db.exec("UPDATE config SET value=json_set(value, '$.share', 30) WHERE key='settings'");
  assert.deepEqual(runMigrations(db, upTo5).applied, []);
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

test('address requests are validated and never fail the form', async t => {
  const app = await buildApp({ dbPath: ':memory:', maps: { address: async p => ({ name: 'Shop', address: p.lat + ' Street' }) } });
  t.after(() => app.close());
  const ask = payload => app.inject({ method: 'POST', url: '/api/address', payload });
  assert.deepEqual((await ask({ ...trento, extra: 1 })).json(), { name: 'Shop', address: '8.0445 Street' });
  assert.equal((await ask({ lat: 'x', lng: 1 })).statusCode, 400);
});

const routeReply = { features: [{
  properties: { distance: 1234.4, time: 200.6 },
  geometry: { type: 'MultiLineString', coordinates: [[[126.06, 8.04], [126.07, 8.04]], [[126.07, 8.04], [126.07, 8.05]]] },
}] };

test('Geoapify is cached, stays below the free limit and reports problems', async t => {
  let calls = [], reply = { status: 200, body: { results: [{ street: 'Main Road', city: 'Trento', distance: 5 }] } };
  const real = globalThis.fetch;
  t.after(() => { globalThis.fetch = real; });
  globalThis.fetch = async url => {
    calls.push(url);
    if (reply.status === 0) throw new TypeError('offline');
    return { ok: reply.status === 200, status: reply.status, json: async () => reply.body };
  };
  let saved = null, time = Date.parse('2026-01-01T10:00:00Z');
  const usage = { read: () => saved, write: x => { saved = x; } };
  const off = createMaps({ usage });
  assert.match((await off.address(trento)).problem, /type the address/);
  assert.match((await off.route(trento, trento)).problem, /Google Maps/);
  assert.equal(calls.length, 0);

  const maps = createMaps({ key: 'secret', usage, now: () => time });
  assert.deepEqual(await maps.address(trento), { name: '', address: 'Main Road, Trento' });
  await maps.address(trento);
  assert.equal(calls.length, 1);
  assert.deepEqual(saved, { day: '2026-01-01', count: 1 });

  reply.body = routeReply;
  const to = { lat: 8.05, lng: 126.07 };
  const route = await maps.route(trento, to);
  assert.deepEqual([route.distance, route.time, route.line.length, route.line[0]], [1234, 201, 4, { lat: 8.04, lng: 126.06 }]);
  assert.deepEqual(route.steps, []);
  assert.equal(calls[1].searchParams.get('details'), 'instruction_details');
  assert.equal(calls[1].searchParams.get('waypoints'), '8.0445,126.0630|8.05000,126.07000');

  // Addresses stop first; routes stop below 3,000. A cached route still works. The next day starts again.
  const other = n => ({ lat: 8 + n / 100, lng: 126 });
  saved.count = 2000;
  assert.match((await maps.address(other(1))).problem, /free daily address limit/);
  assert.ok((await maps.route(other(1), to)).line);
  saved.count = 2900;
  const before = calls.length;
  assert.deepEqual(await maps.route(other(2), to), { problem: 'The free daily route limit is reached. Use Open in Google Maps.' });
  assert.equal(calls.length, before);
  assert.ok((await maps.route(trento, to)).line);
  time += 86_400_000;
  assert.ok((await maps.route(other(2), to)).line);

  // Failures are clear, not cached, and a 429 pauses requests for a minute.
  for (const [status, text] of [[0, /unavailable/], [401, /unavailable/], [400, /No road route/], [429, /limit/]]) {
    reply = { status };
    assert.match((await maps.route(other(3), to)).problem, text);
  }
  reply = { status: 200, body: routeReply };
  assert.match((await maps.route(other(3), to)).problem, /limit/);
  time += 60_000;
  assert.ok((await maps.route(other(3), to)).line);
  reply.body = { features: [] };
  assert.match((await maps.route(other(4), to)).problem, /No road route/);
});

test('service replies are read safely and far places are not used as an address', () => {
  assert.deepEqual(readAddress({ result_type: 'amenity', name: 'Minute Burger', housenumber: '5', street: 'Main', suburb: 'Poblacion', city: 'Trento', distance: 10 }),
    { name: 'Minute Burger', address: '5 Main, Poblacion, Trento' });
  assert.deepEqual(readAddress({ result_type: 'amenity', name: 'Shop', street: 'Main', city: 'Trento', distance: 900 }), { name: '', address: 'Trento' });
  assert.deepEqual(readAddress(undefined), { name: '', address: '' });
  assert.throws(() => readRoute({}));
});

test('progress measures distance off the route and distance left', () => {
  const line = [{ lat: 8, lng: 126 }, { lat: 8.01, lng: 126 }, { lat: 8.01, lng: 126.01 }];
  const near = (a, b) => assert.ok(Math.abs(a - b) < 5, a + ' is not near ' + b);
  const start = progress(line, line[0]), end = progress(line, line[2]);
  near(start.off, 0); near(start.left, start.total); near(start.total, 1113.2 + 1102.4);
  near(end.left, 0);
  const side = progress(line, { lat: 8.005, lng: 126.001 });
  near(side.off, 110.2); near(side.left, start.total - 556.6);
});

test('directions are read safely, spoken once and never early', () => {
  const step = (from_index, type, text) => ({ from_index, instruction: { type, text } });
  const reply = steps => ({ features: [{
    properties: { distance: 1100, time: 200, legs: [{ steps }] },
    geometry: { type: 'MultiLineString', coordinates: [[[126, 8], [126, 8.005], [126, 8.0052], [126, 8.01]]] },
  }] });
  const good = [step(0, 'StartAt', 'Drive north.'), step(1, 'Left', 'Turn left.'), step(2, 'Right', 'Turn right.'),
    step(3, 'DestinationReachedLeft', 'Your destination is on the left.')];
  // One bad step makes the turns untrustworthy, so none are shown.
  for (const bad of [step(9, 'Left', 'Turn left.'), step(1.5, 'Left', 'x'), step(1, 'Left', ''), step(1, 'Left'), {}, null]) {
    assert.deepEqual(readRoute(reply([good[0], bad])).steps, []);
  }
  assert.deepEqual(readRoute(reply(undefined)).steps, []);
  const { line, steps } = readRoute(reply(good));
  assert.deepEqual(steps[1], { at: 1, type: 'Left', text: 'Turn left.' });

  const said = new Set();
  const at = lat => nextTurn(steps, progress(line, { lat, lng: 126 }));
  const say = lat => cue(at(lat), said, 'the store');
  assert.equal(nextTurn([], progress(line, line[0])), null);
  assert.equal(at(8).step.type, 'Left');
  assert.equal(at(8).then.type, 'Right');
  assert.equal(say(8), '');
  assert.equal(say(8.0033), 'In 190 meters, turn left.');
  assert.equal(say(8.0035), '');
  assert.equal(say(8.0047), 'Turn left.');
  assert.equal(say(8.0048), '');
  // The next turn is 22 m later: spoken once, without a distance.
  assert.equal(say(8.00505), 'Turn right.');
  assert.equal(say(8.0051), '');
  assert.equal(say(8.0085), 'In 170 meters, you will arrive at the store.');
  assert.equal(say(8.0098), 'You have arrived at the store.');
  assert.equal(say(8.01), '');
  assert.equal(turnText(steps[3], 'the customer'), 'Arrive at the customer.');
});
