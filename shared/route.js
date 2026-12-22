// Where a rider is on a route: metres away from the line, metres left to the end and total length.
export function progress(line, p) {
  const metre = 111_320, across = metre * Math.cos(p.lat * Math.PI / 180);
  // The rider is the origin, so distances are measured from (0, 0).
  const points = line.map(q => [(q.lng - p.lng) * across, (q.lat - p.lat) * metre]);
  let off = Infinity, passed = 0, total = 0;
  for (let i = 1; i < points.length; i++) {
    const [ax, ay] = points[i - 1], dx = points[i][0] - ax, dy = points[i][1] - ay;
    const length = Math.hypot(dx, dy);
    const along = length ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / length ** 2)) : 0;
    const away = Math.hypot(ax + along * dx, ay + along * dy);
    if (away < off) { off = away; passed = total + along * length; }
    total += length;
  }
  return { off, left: total - passed, total };
}
