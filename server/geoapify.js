// Addresses and road routes from the Geoapify free plan: 3,000 credits a day, 5 requests a second,
// 1 credit for each address or two-point route. The key stays on the server.
// Usage stops below the limit, and address lookups stop earlier so that riders keep getting routes.
const dailyCap = 2900;
const addressCap = 2000;
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const problems = {
  address: {
    limit: 'The free daily address limit is reached. Please type the address.',
    down: 'Address lookup is unavailable right now. Please type the address.',
  },
  route: {
    limit: 'The free daily route limit is reached. Use Open in Google Maps.',
    down: 'Routes are unavailable right now. Use Open in Google Maps.',
    none: 'No road route was found. Use Open in Google Maps.',
  },
};
const failure = kind => Object.assign(new Error(kind), { kind });

// The service returns the nearest known place, which can be far from a rural pin.
export function readAddress(place) {
  if (!place) return { name: '', address: '' };
  const near = !(place.distance > 100);
  const parts = [
    near && [place.housenumber, place.street].filter(Boolean).join(' '),
    place.suburb, place.village ?? place.district, place.city ?? place.town ?? place.county,
  ];
  return {
    name: place.result_type === 'amenity' && !(place.distance > 50) ? place.name ?? '' : '',
    address: [...new Set(parts.filter(Boolean))].join(', '),
  };
}

// Turn instructions with their place on the line. One broken step makes the rest untrustworthy, so then there are none.
function readSteps(legs, last) {
  if (legs?.length !== 1 || !Array.isArray(legs[0]?.steps)) return [];
  const steps = legs[0].steps.map(step => ({
    at: step?.from_index, text: step?.instruction?.text, type: step?.instruction?.type,
  }));
  const good = steps.every(({ at, text, type }, i) => Number.isInteger(at) && at >= (steps[i - 1]?.at ?? 0) && at <= last
    && typeof text === 'string' && text && typeof type === 'string');
  return good ? steps : [];
}

export function readRoute(data) {
  const route = data?.features?.[0];
  const line = (route?.geometry?.coordinates ?? []).flat().map(([lng, lat]) => ({ lat, lng }));
  const { distance, time, legs } = route?.properties ?? {};
  if (line.length < 2 || !Number.isFinite(distance) || !Number.isFinite(time)) throw failure('none');
  return { line, distance: Math.round(distance), time: Math.round(time), steps: readSteps(legs, line.length - 1) };
}

// `usage` reads and writes { day, count }, so a restart does not reset the day's count.
export function createMaps({ key, usage, now = Date.now }) {
  const cache = new Map();
  let turn = Promise.resolve();
  let blockedUntil = 0;

  async function ask(path, params, cap) {
    if (!key) throw failure('down');
    if (now() < blockedUntil) throw failure('limit');
    const day = new Date(now()).toISOString().slice(0, 10);
    const saved = usage.read();
    const count = saved?.day === day ? saved.count : 0;
    if (count >= cap) throw failure('limit');
    usage.write({ day, count: count + 1 });
    const mine = turn;
    turn = mine.then(() => pause(250));
    await mine;
    const url = new URL('https://api.geoapify.com/v1/' + path);
    url.search = new URLSearchParams({ ...params, apiKey: key });
    const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
    if (res.status === 429) {
      blockedUntil = now() + 60_000;
      throw failure('limit');
    }
    if (res.status === 400) throw failure('none');
    if (!res.ok) {
      console.warn('Geoapify returned ' + res.status + '. Check GEOAPIFY_KEY if this continues.');
      throw failure('down');
    }
    return res.json();
  }

  async function cached(id, load) {
    if (cache.has(id)) return cache.get(id);
    const found = await load();
    if (cache.size >= 1000) cache.delete(cache.keys().next().value);
    cache.set(id, found);
    return found;
  }

  // Both resolve with `problem` text for the screen instead of failing.
  return {
    address: async ({ lat, lng }) => {
      const pin = { lat: lat.toFixed(5), lon: lng.toFixed(5) };
      try {
        return await cached('address ' + Object.values(pin), async () =>
          readAddress((await ask('geocode/reverse', { ...pin, format: 'json', lang: 'en' }, addressCap)).results?.[0]));
      } catch (error) {
        const empty = { name: '', address: '' };
        return error.kind === 'none' ? empty : { ...empty, problem: problems.address[error.kind] ?? problems.address.down };
      }
    },
    route: async (from, to) => {
      // The start is rounded to about 11 m so that small GPS movements reuse a route.
      const waypoints = from.lat.toFixed(4) + ',' + from.lng.toFixed(4) + '|' + to.lat.toFixed(5) + ',' + to.lng.toFixed(5);
      try {
        return await cached('route ' + waypoints, async () =>
          readRoute(await ask('routing', { waypoints, mode: 'motorcycle', details: 'instruction_details' }, dailyCap)));
      } catch (error) {
        return { problem: problems.route[error.kind] ?? problems.route.down };
      }
    },
  };
}
