// Results of the bookings that customers sent in a period, for the trial. `inRange` says if a time belongs to it.
// Old menu orders are not counted.
export function trialReport(requests, inRange) {
  const sent = requests.filter(r => inRange(r.createdAt));
  const count = test => sent.filter(test).length;
  const done = sent.filter(r => r.status === 'completed');
  const times = done.map(r => r.completedAt - r.createdAt).sort((a, b) => a - b);
  const middle = times.length >> 1;
  const byCustomer = new Map();
  for (const r of done) byCustomer.set(r.customerId, (byCustomer.get(r.customerId) ?? 0) + 1);
  return {
    requests: sent.length,
    // Also when that rider later gave it back, or the booking was cancelled.
    accepted: count(r => r.riderId || r.handovers?.length || r.rejections?.some(x => x.kind === 'release')),
    completed: done.length,
    failed: count(r => r.status === 'failed'),
    cancelled: count(r => r.status === 'cancelled'),
    // From sending the request to the delivery, in milliseconds. The middle value, so one very late booking does not hide the rest.
    time: !times.length ? null : times.length % 2 ? times[middle] : (times[middle - 1] + times[middle]) / 2,
    slowest: times.at(-1) ?? null,
    customers: byCustomer.size,
    repeat: [...byCustomer.values()].filter(n => n > 1).length,
  };
}

export function durationText(time) {
  const minutes = Math.round(time / 60000);
  return minutes < 60 ? minutes + ' min' : Math.floor(minutes / 60) + ' h ' + minutes % 60 + ' min';
}
