// Where a rider is on a route: metres away from the line, passed, left to the end and in total,
// and `along`, the metres from the start to each point.
export function progress(line, p) {
  const metre = 111_320, across = metre * Math.cos(p.lat * Math.PI / 180);
  // The rider is the origin, so distances are measured from (0, 0).
  const points = line.map(q => [(q.lng - p.lng) * across, (q.lat - p.lat) * metre]);
  let off = Infinity, passed = 0, total = 0;
  const along = [0];
  for (let i = 1; i < points.length; i++) {
    const [ax, ay] = points[i - 1], dx = points[i][0] - ax, dy = points[i][1] - ay;
    const length = Math.hypot(dx, dy);
    const part = length ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / length ** 2)) : 0;
    const away = Math.hypot(ax + part * dx, ay + part * dy);
    if (away < off) { off = away; passed = total + part * length; }
    total += length;
    along.push(total);
  }
  return { off, passed, left: total - passed, total, along };
}

// The middle of Trento Poblacion, where stores must be near.
export const base = { lat: 8.0445, lng: 126.063 };

// Why a store pin is too far from the base in a straight line, or ''.
export function storeTooFar(pin, km) {
  const away = progress([base, base], pin).off / 1000;
  return away <= km ? '' : 'The store must be within ' + km + ' km of Trento Poblacion. This pin is ' +
    (Math.ceil(away * 10) / 10).toLocaleString('en-PH') + ' km away.';
}

export const arriveWithin = 40;
const isArrival = step => step.type.startsWith('DestinationReached');
const lower = text => text[0].toLowerCase() + text.slice(1);

export const turnText = (step, place) => isArrival(step) ? 'Arrive at ' + place + '.' : step.text;

// The turn ahead, the metres to it and the turn after it. `now` comes from `progress`.
export function nextTurn(steps, now) {
  const turns = steps.filter(step => step.type !== 'StartAt');
  if (!turns.length) return null;
  const ahead = turns.findIndex(step => now.along[step.at] > now.passed);
  const i = ahead < 0 || now.left < arriveWithin ? turns.length - 1 : ahead;
  return { step: turns[i], distance: Math.max(0, now.along[turns[i].at] - now.passed), then: turns[i + 1] };
}

// What to say now, or ''. Each turn is announced once from 200 m and once at 40 m; `said` remembers it.
// Between 40 and 80 m there is no early call, because the second would follow at once.
export function cue({ step, distance }, said, place) {
  const near = distance <= arriveWithin;
  if (!near && (distance > 200 || distance < 80)) return '';
  const key = step.at + (near ? ' near' : ' early');
  if (said.has(key)) return '';
  said.add(key);
  if (near) return isArrival(step) ? 'You have arrived at ' + place + '.' : step.text;
  return 'In ' + Math.round(distance / 10) * 10 + ' meters, ' + (isArrival(step) ? 'you will arrive at ' + place + '.' : lower(step.text));
}
