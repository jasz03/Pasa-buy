import { randomBytes, randomUUID } from 'node:crypto';

const manilaDate = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Manila', year: 'numeric', month: '2-digit', day: '2-digit',
});
const alphabet = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

export function referenceFor(now = Date.now()) {
  const date = manilaDate.format(now).replace(/-/g, '');
  const bytes = randomBytes(4);
  const code = Array.from(bytes, byte => alphabet[byte % alphabet.length]).join('');
  return `PB-${date}-${code}`;
}

export function uniqueReference(db, now = Date.now()) {
  for (let attempt = 0; attempt < 20; attempt++) {
    const reference = referenceFor(now);
    if (!db.prepare('SELECT 1 FROM requests WHERE reference=?').get(reference)) return reference;
  }
  throw new Error('Could not allocate a request reference.');
}

// The delivery fee is locked at quote time. Food is unknown at request time:
// it comes only from the rider's later actual purchase record.
export function createRequest({ quote, settings, user, requestText, items, instructions, reference, now }) {
  const platform = Math.round(quote.fee * settings.share / 100);
  return {
    id: randomUUID(),
    kind: 'shopping',
    reference,
    quoteId: quote.id,
    createdAt: now,
    status: 'open',
    completedAt: null,
    cancelledAt: null,
    customerId: user.id,
    customerName: user.name,
    phone: quote.phone,
    pin: quote.pin,
    area: quote.area,
    address: quote.address,
    notes: quote.notes ?? '',
    band: quote.band,
    base: quote.base,
    extras: quote.extras,
    fee: quote.fee,
    share: settings.share,
    platform,
    riderPay: quote.fee - platform,
    food: null,
    total: null,
    request: {
      // Verbatim customer input. It is never replaced by the parsed rows.
      text: requestText,
      items,
      instructions: instructions ?? '',
    },
    riderId: null,
    riderName: null,
    claimedAt: null,
    purchase: null,
    approvals: [],
  };
}
