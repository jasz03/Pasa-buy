import { booleanPointInPolygon } from '@turf/boolean-point-in-polygon';

const rates = [
  ['Trento', 4500, 6000], ['Isdaon', 7000, 8500], ['Algon', 4500, 6500],
  ['Algon JJM', 6000, 7000], ['Crossing Cuevas', 5000, 7000], ['Centro Cuevas', 6000, 8000],
  ['Red Soil', 6000, 8000], ['Onoman', 7000, 8500], ['Langkilaan', 10500, 12500],
  ['Maitum', 13500, 15000], ['Salvacion', 12500, 14500], ['Sta. Maria', 18500, 20500],
  ['Sarmiento', 4500, 6500], ['Kapatungan', 6000, 8000], ['Libertad', 13500, 15000],
  ['Simulao', 16000, 18000], ['Babadan', 14500, 16500], ['Bunawan Brook', 19500, 21500],
  ['Bunawan', 20500, 22000], ['Sta. Josefa', 13500, 15000], ['Timberland', 6000, 8000],
  ['Sta. Isabel', 12000, 14000], ['Aurora', 13500, 15500], ['Patrocinio', 13000, 15000],
  ['Lower / Upper Lucad', 6000, 8000], ['Sampaguita', 23000, 25000],
  ['Veruela', 28500, 30500], ['Loreto', 46500, 48500],
].map(([area, day, night]) => ({ area, day, night }));

const areas = new Set(rates.map(r => r.area));
const labels = {
  rain: 'Rainy Day', store: 'Separate Store/Shop', volume: 'Big Volume',
  wait: 'Long Waiting Time', online: 'Online Payment Above ₱1,000', remote: 'Remote Areas / Rough Roads',
};

export const defaults = {
  rates, dayStart: '06:00', nightStart: '18:00', rain: false, remote: [], share: 25,
  // Highest food cost per booking in centavos; minutes before a booking is reported as unclaimed or stuck;
  // how far the store may be from Trento Poblacion.
  limits: { food: 100000, unclaimed: 10, stuck: 30, storeKm: 10 },
  charges: {
    rain: { enabled: true, amount: 1500 }, store: { enabled: true, amount: 1500 },
    volume: { enabled: true, amount: 2000 }, wait: { enabled: true, amount: 1500 },
    online: { enabled: true, amount: 1000 }, remote: { enabled: true, amount: 1000 },
  },
};

export function resolveArea(pin, zones) {
  const { lat, lng } = pin ?? {};
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return [];
  const candidates = new Set();
  for (const feature of zones?.features ?? []) {
    if (!['Polygon', 'MultiPolygon'].includes(feature.geometry?.type)) continue;
    if (!booleanPointInPolygon([lng, lat], feature)) continue;
    for (const area of feature.properties.areas) {
      if (!areas.has(area)) return [];
      candidates.add(area);
    }
  }
  return [...candidates];
}

const nonnegativeInteger = n => Number.isSafeInteger(n) && n >= 0;
const validTime = t => typeof t === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(t);

export function validateSettings({ rates, dayStart, nightStart, rain, remote, charges, share }) {
  if (!validTime(dayStart) || !validTime(nightStart) || dayStart === nightStart) {
    throw new Error('Choose two different Manila start times in HH:mm format.');
  }
  if (!Array.isArray(rates) || rates.length !== areas.size ||
      new Set(rates.map(r => r.area)).size !== areas.size ||
      rates.some(r => !areas.has(r.area) || !nonnegativeInteger(r.day) || !nonnegativeInteger(r.night))) {
    throw new Error('Set both tariffs in whole centavos for each destination.');
  }
  if (typeof rain !== 'boolean' || !Array.isArray(remote) || remote.some(area => !areas.has(area))) {
    throw new Error('Invalid rain flag or remote area.');
  }
  if (!Number.isInteger(share) || share < 0 || share > 100) {
    throw new Error('Use a whole platform percentage from 0 to 100.');
  }
  for (const code of Object.keys(labels)) {
    const rule = charges?.[code];
    if (typeof rule?.enabled !== 'boolean' || !nonnegativeInteger(rule.amount)) {
      throw new Error(`Invalid charge for ${labels[code]}.`);
    }
  }
}

// Separate from validateSettings because settings saved with older quotes have no limits.
export function validateLimits(limits) {
  if (!Number.isSafeInteger(limits?.food) || limits.food < 1 || limits.food > 100_000_000) {
    throw new Error('Enter the highest food cost per booking.');
  }
  if (![limits.unclaimed, limits.stuck].every(n => Number.isInteger(n) && n >= 1 && n <= 1440)) {
    throw new Error('Enter warning times from 1 to 1440 minutes.');
  }
  if (!Number.isInteger(limits.storeKm) || limits.storeKm < 1 || limits.storeKm > 100) {
    throw new Error('Enter a store distance from 1 to 100 whole kilometers.');
  }
}

const manila = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Manila', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});
const lockMs = 300_000;

export function isValidQuote(q, now = Date.now()) {
  return Number.isSafeInteger(now) && Number.isSafeInteger(q?.expiresAt) &&
    now >= q.expiresAt - lockMs && now < q.expiresAt;
}

// Call with server-verified inputs. Approved waits are for adjustments only.
export function quote({
  area, food, online = false, pickups = [], volume = false, waitSeconds = 0, waitApproved = false,
}, settings = defaults, now = Date.now()) {
  validateSettings(settings);
  const { dayStart, nightStart, charges } = settings;
  const rate = settings.rates.find(r => r.area === area);
  if (!rate) throw new Error('Choose a supported delivery area.');
  if (!nonnegativeInteger(food)) throw new Error('Invalid food subtotal.');
  if (!Number.isSafeInteger(now)) throw new Error('Invalid quote time.');
  if (![online, volume, waitApproved].every(flag => typeof flag === 'boolean') ||
      !nonnegativeInteger(waitSeconds)) throw new Error('Invalid charge evidence.');
  if (!Array.isArray(pickups) || pickups.some(id =>
    !Number.isSafeInteger(id) && !(typeof id === 'string' && id.trim()))) {
    throw new Error('Invalid pickup locations.');
  }
  const time = manila.format(now);
  const day = dayStart < nightStart
    ? time >= dayStart && time < nightStart
    : time >= dayStart || time < nightStart;
  const base = day ? rate.day : rate.night;
  const extras = [];
  function add(code, units = 1) {
    const { enabled, amount } = charges[code];
    if (enabled && units > 0) extras.push({ code, label: labels[code], amount: amount * units });
  }
  if (settings.rain) add('rain');
  add('store', new Set(pickups).size - 1);
  if (volume) add('volume');
  if (waitApproved && waitSeconds > 1800) add('wait');
  if (online && food > 100000) add('online');
  if (settings.remote.includes(area)) add('remote');
  const fee = extras.reduce((sum, extra) => sum + extra.amount, base);
  const total = food + fee;
  if (!nonnegativeInteger(total)) throw new Error('Order total exceeds the allowed range.');
  return { area, food, band: day ? 'Day' : 'Night', base, extras, fee, total, expiresAt: now + lockMs };
}
