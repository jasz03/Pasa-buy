// The date in Manila, whatever the clock of the phone or server says.
export const day = time => new Date(time + 8 * 3600000).toISOString().slice(0, 10);

const sum = (rows, key) => rows.reduce((total, row) => total + row[key], 0);

// What a rider earned in the last `days` days, today included. 0 means all time.
export function earned(bookings, now, days) {
  const start = days ? day(now - (days - 1) * 86400000) : '';
  const list = bookings.filter(r => r.status === 'completed' && day(r.completedAt) >= start)
    .sort((a, b) => b.completedAt - a.completedAt);
  return { list, pay: sum(list, 'riderPay') };
}

// What one rider still has to remit. `due` below zero means PASA-BUY owes the rider.
export function balance(bookings, remittances) {
  const pending = bookings.filter(b => !b.remittanceId && !b.waiting);
  // Shortages (positive) or overpayments (negative) left from earlier remittances.
  const carried = sum(remittances, 'due') - sum(remittances, 'received') + sum(remittances, 'paid');
  return { pending, waiting: bookings.filter(b => b.waiting), carried, due: sum(pending, 'due') + carried };
}
