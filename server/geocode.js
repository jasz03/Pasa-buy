// Address lookup for a map pin, through a Nominatim-compatible service. Off until the owner chooses a
// service and sets GEOCODER_URL and GEOCODER_USER_AGENT. The public Nominatim server requires that
// deliberate choice, an identifying user agent, caching and at most one request per second:
// https://operations.osmfoundation.org/policies/nominatim/
// shortcut: one shared queue and an in-memory cache, replace with a paid service before real traffic.
const cache = new Map();
let queue = Promise.resolve();
let waiting = 0;
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export function readAddress({ name = '', category = '', address = {} } = {}) {
  const place = !['highway', 'place', 'boundary', 'landuse', 'waterway'].includes(category);
  const parts = [
    [address.house_number, address.road].filter(Boolean).join(' '), address.neighbourhood,
    address.quarter ?? address.suburb ?? address.village, address.town ?? address.city ?? address.municipality,
  ];
  return { name: place ? name : '', address: [...new Set(parts.filter(Boolean))].join(', ') };
}

async function lookup({ lat, lng }) {
  const url = new URL(process.env.GEOCODER_URL);
  url.search = new URLSearchParams({ format: 'jsonv2', lat, lon: lng, zoom: 18, addressdetails: 1, 'accept-language': 'en' });
  const res = await fetch(url, {
    headers: { 'User-Agent': process.env.GEOCODER_USER_AGENT },
    signal: AbortSignal.timeout(6000),
  });
  if (!res.ok) throw new Error('Address service returned ' + res.status);
  return readAddress(await res.json());
}

// Resolves to { name, address }, both empty when nothing is known. Never rejects.
export function findAddress({ lat, lng }) {
  const none = { name: '', address: '' };
  if (!process.env.GEOCODER_URL || !process.env.GEOCODER_USER_AGENT) return Promise.resolve(none);
  const pin = { lat: +lat.toFixed(5), lng: +lng.toFixed(5) };
  const key = pin.lat + ',' + pin.lng;
  if (cache.has(key)) return Promise.resolve(cache.get(key));
  if (waiting >= 5) return Promise.resolve(none);
  waiting++;
  const result = queue.then(() => lookup(pin)).then(found => {
    if (cache.size >= 1000) cache.delete(cache.keys().next().value);
    cache.set(key, found);
    return found;
  }).catch(() => none).finally(() => { waiting--; });
  queue = result.then(() => pause(1100));
  return result;
}
