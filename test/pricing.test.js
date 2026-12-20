import test from 'node:test';
import assert from 'node:assert/strict';
import { defaults, isValidQuote, quote, resolveArea, validateSettings } from '../server/pricing.js';

const at = time => Date.parse(`2026-12-20T${time}+08:00`);
const trento = { area: 'Trento', food: 42000 };

test('all 28 destinations use their fixed day and night tariffs in centavos', () => {
  const tariffs = [
    ['Trento', 45, 60], ['Isdaon', 70, 85], ['Algon', 45, 65], ['Algon JJM', 60, 70],
    ['Crossing Cuevas', 50, 70], ['Centro Cuevas', 60, 80], ['Red Soil', 60, 80],
    ['Onoman', 70, 85], ['Langkilaan', 105, 125], ['Maitum', 135, 150],
    ['Salvacion', 125, 145], ['Sta. Maria', 185, 205], ['Sarmiento', 45, 65],
    ['Kapatungan', 60, 80], ['Libertad', 135, 150], ['Simulao', 160, 180],
    ['Babadan', 145, 165], ['Bunawan Brook', 195, 215], ['Bunawan', 205, 220],
    ['Sta. Josefa', 135, 150], ['Timberland', 60, 80], ['Sta. Isabel', 120, 140],
    ['Aurora', 135, 155], ['Patrocinio', 130, 150], ['Lower / Upper Lucad', 60, 80],
    ['Sampaguita', 230, 250], ['Veruela', 285, 305], ['Loreto', 465, 485],
  ];
  assert.equal(defaults.rates.length, 28);
  for (const [area, day, night] of tariffs) {
    const order = { area, food: 42000 };
    assert.equal(quote(order, defaults, at('12:00')).fee, day * 100, area);
    assert.equal(quote(order, defaults, at('00:00')).fee, night * 100, area);
  }
});

test('Manila cutoffs are inclusive and support a day band that crosses midnight', () => {
  const bands = (settings, times) => times.map(t => quote(trento, settings, at(t)).band);
  assert.deepEqual(bands(defaults, ['05:59:59', '06:00', '17:59:59', '18:00']),
    ['Night', 'Day', 'Day', 'Night']);
  const settings = { ...defaults, dayStart: '19:15', nightStart: '04:25' };
  assert.deepEqual(bands(settings, ['19:14', '19:15', '00:00', '04:24', '04:25']),
    ['Night', 'Day', 'Day', 'Day', 'Night']);
});

test('a quote locks its fee from issue until exactly 300 seconds, even across a cutoff', () => {
  const start = at('17:59');
  const settings = structuredClone(defaults);
  const locked = quote(trento, settings, start);
  settings.rain = true;
  settings.rates.find(r => r.area === 'Trento').night = 6500;
  assert.deepEqual(locked, {
    ...trento, band: 'Day', base: 4500, extras: [], fee: 4500, total: 46500, expiresAt: at('18:04'),
  });
  assert.equal(isValidQuote(locked, start - 1), false);
  assert.equal(isValidQuote(locked, start), true);
  assert.equal(isValidQuote(locked, start + 299999), true);
  assert.equal(isValidQuote(locked, start + 300000), false);
  assert.equal(quote(trento, settings, start + 300000).fee, 8000);
});

test('online threshold uses food alone, and only approved waits above 30 minutes qualify', () => {
  const fee = options => quote({ ...trento, ...options }, defaults, at('12:00')).fee;
  assert.equal(fee({ food: 200000 }), 4500);
  assert.equal(fee({ online: true, food: 100000 }), 4500);
  assert.equal(fee({ online: true, food: 100001 }), 5500);
  assert.equal(fee({ waitApproved: true, waitSeconds: 1800 }), 4500);
  assert.equal(fee({ waitSeconds: 1801 }), 4500);
  assert.equal(fee({ waitApproved: true, waitSeconds: 1801 }), 6000);
  assert.equal(fee({ waitApproved: true, waitSeconds: 5400 }), 6000);
});

test('Loreto combined charges stack once, counting only distinct additional pickups', () => {
  const settings = { ...defaults, rain: true, remote: ['Loreto', 'Loreto'] };
  const input = { area: 'Loreto', food: 120000, pickups: ['a', 'b', 'a', 'c'], online: true, volume: true };
  const checkout = quote(input, settings, at('20:00'));
  assert.equal(checkout.fee, 57000);
  assert.equal(checkout.total, 177000);
  const updated = quote({ ...input, waitApproved: true, waitSeconds: 1860 }, settings, at('20:00'));
  assert.equal(updated.total, 178500);
  assert.deepEqual(Object.fromEntries(updated.extras.map(e => [e.code, e.amount])),
    { rain: 1500, store: 3000, volume: 2000, online: 1000, remote: 1000, wait: 1500 });
  for (const { code, label, amount } of updated.extras) {
    assert.ok(label);
    const charges = structuredClone(settings.charges);
    const revised = () => quote({ ...input, waitApproved: true, waitSeconds: 1860 },
      { ...settings, charges }, at('20:00'));
    charges[code].enabled = false;
    assert.equal(revised().fee, 58500 - amount);
    charges[code] = { enabled: true, amount: 500 };
    assert.equal(revised().fee, 58500 - amount + (code === 'store' ? 1000 : 500));
  }
});

test('invalid rates, schedules, flags, shares and fractional or unsafe money fail closed', () => {
  validateSettings(defaults);
  for (const edits of [
    { rates: [] }, { rates: defaults.rates.map(r => ({ ...r, area: 'Trento' })) },
    { rates: defaults.rates.map(r => ({ ...r, day: -1 })) }, { remote: ['Unknown'] },
    { dayStart: '24:00' }, { nightStart: '06:00' }, { share: -1 }, { share: 101 },
    { share: 0.25 }, { rain: 'false' }, { charges: {} },
    { charges: { ...defaults.charges, wait: { enabled: true, amount: 0.5 } } },
  ]) assert.throws(() => validateSettings({ ...defaults, ...edits }));
  for (const edits of [{ area: 'Bun' }, { food: -1 }, { food: 0.5 }, { food: Number.MAX_SAFE_INTEGER }]) {
    assert.throws(() => quote({ ...trento, ...edits }, defaults, at('12:00')));
  }
});

test('malformed charge evidence cannot add fees through type coercion', () => {
  for (const edits of [
    { online: 'false' }, { volume: 'false' }, { waitApproved: 'false', waitSeconds: 1801 },
    { waitApproved: true, waitSeconds: '1801' }, { pickups: 'branch-a' }, { pickups: ['a', ''] },
  ]) assert.throws(() => quote({ ...trento, ...edits }, defaults, at('12:00')));
  assert.throws(() => quote(trento, defaults, String(at('12:00'))));
});

test('pins respect holes, multiple polygons, shared boundaries and ambiguous area names', () => {
  const box = (x, size) => [[x, 0], [x + size, 0], [x + size, size], [x, size], [x, 0]];
  const zones = { type: 'FeatureCollection', features: [
    { type: 'Feature', properties: { areas: ['Algon'] }, geometry: { type: 'Polygon',
      coordinates: [box(100, 4), [[101, 1], [101, 2], [102, 2], [102, 1], [101, 1]]] } },
    { type: 'Feature', properties: { areas: ['Algon JJM'] },
      geometry: { type: 'MultiPolygon', coordinates: [[box(104, 2)], [box(110, 2)]] } },
    { type: 'Feature', properties: { areas: ['Bunawan', 'Bunawan Brook'] },
      geometry: { type: 'Polygon', coordinates: [box(114, 2)] } },
  ] };
  const find = lng => resolveArea({ lng, lat: 1.5 }, zones);
  assert.deepEqual(find(100.5), ['Algon']);
  assert.deepEqual(find(101.5), []);
  assert.deepEqual(find(104), ['Algon', 'Algon JJM']);
  assert.deepEqual(find(111), ['Algon JJM']);
  assert.deepEqual(find(115), ['Bunawan', 'Bunawan Brook']);
  assert.deepEqual(find(108), []);
  assert.deepEqual(find('100.5'), []);
  assert.deepEqual(resolveArea(null, zones), []);
});
