import { randomBytes, randomUUID } from 'node:crypto';
import { z } from 'zod';
import { price, requireCondition, subtotal } from './orders.js';
import { quote } from './pricing.js';
import { requestLimits } from '../shared/requests.js';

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
    store: quote.store,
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
    proposal: null,
    agreed: null,
  };
}

const text = max => z.string().trim().min(1).max(max);
const proposalInput = z.object({
  items: z.array(z.object({
    name: text(requestLimits.name), qty: z.int().min(1).max(requestLimits.qty), price: price.min(1),
    note: z.string().trim().max(requestLimits.note).default(''),
    // Position in the customer's original list; null when the rider added the line.
    from: z.int().min(0).nullable().default(null),
  })).min(1).max(requestLimits.items),
  volume: z.boolean().default(false),
  shops: z.int().min(1).max(10).default(1),
  note: z.string().trim().max(500).default(''),
});
const reasonInput = z.object({ reason: text(300) });

function setFee(request, fee, extras) {
  request.fee = fee;
  request.extras = extras;
  request.platform = Math.round(fee * request.share / 100);
  request.riderPay = fee - request.platform;
}

// open > claimed > approval > confirmed > purchased > completed. Buying is only
// possible from `confirmed`, so the customer always agreed to the exact list first.
export function transitionRequest(request, action, body, user, { quoted, settings }, now) {
  const { status } = request;
  const admin = user.role === 'admin';
  const owner = user.id === request.customerId;
  const assigned = user.role === 'rider' && user.id === request.riderId;
  const during = (...statuses) => requireCondition(statuses.includes(status),
    'This request has changed. Refresh to see available actions.', 409);
  const by = { id: user.id, name: user.name, at: now };
  request.rejections ??= [];
  const unassign = kind => {
    const { reason } = kind === 'reject' ? { reason: '' } : reasonInput.parse(body);
    request.rejections.push({ ...by, kind, reason });
  };
  switch (action) {
    case 'accept':
    case 'reject':
      requireCondition(user.role === 'rider');
      during('open');
      requireCondition(!request.rejections.some(r => r.id === user.id), 'You already passed on this request.', 409);
      if (action === 'reject') { unassign('reject'); break; }
      Object.assign(request, { status: 'claimed', riderId: user.id, riderName: user.name, claimedAt: now });
      break;
    case 'release':
      requireCondition(assigned);
      during('claimed', 'approval');
      unassign('release');
      Object.assign(request, {
        status: 'open', riderId: null, riderName: null, claimedAt: null, proposal: null, agreed: null,
      });
      setFee(request, quoted.fee, quoted.extras);
      break;
    case 'propose': {
      requireCondition(assigned);
      during('claimed', 'approval', 'confirmed');
      const input = proposalInput.parse(body);
      const original = request.request.items;
      requireCondition(input.items.every(i => i.from === null || i.from < original.length), 'Unknown original item.', 400);
      const kept = new Set(input.items.map(i => i.from));
      // Reuse the tariff engine for the new charges only; the quoted fee stays locked.
      const added = quote({
        area: request.area, food: 0, volume: input.volume, pickups: Array.from({ length: input.shops }, (_, i) => i),
      }, settings, now).extras.filter(e => e.code === 'volume' || e.code === 'store');
      const extras = [...quoted.extras, ...added];
      const fee = added.reduce((sum, e) => sum + e.amount, quoted.fee);
      const food = subtotal(input.items);
      request.proposal = {
        id: randomUUID(), at: now, note: input.note, items: input.items,
        missing: original.filter((_, i) => !kept.has(i)).map(i => i.name),
        food, extras, fee, total: food + fee,
      };
      request.agreed = null;
      request.status = 'approval';
      break;
    }
    case 'approve':
    case 'return': {
      requireCondition(owner);
      during('approval');
      const { proposal } = request;
      requireCondition(body?.proposalId === proposal.id, 'The rider sent a newer list. Please review it.', 409);
      const reason = action === 'return' ? reasonInput.parse(body).reason : '';
      request.approvals.push({ decision: action, at: now, by: user.id, reason, proposal });
      request.proposal = null;
      if (action === 'return') { request.status = 'claimed'; break; }
      request.agreed = { ...proposal, agreedAt: now, agreedBy: user.id };
      setFee(request, proposal.fee, proposal.extras);
      request.status = 'confirmed';
      break;
    }
    case 'purchase': {
      requireCondition(assigned);
      during('confirmed');
      const { items } = request.agreed;
      const { prices, receipt } = z.object({
        prices: z.array(price).length(items.length), receipt: text(150),
      }).parse(body);
      requireCondition(prices.every((p, i) => p <= items[i].price),
        'A price is higher than agreed. Send the customer an updated list first.', 409);
      const bought = items.map((item, i) => ({ ...item, price: prices[i] }));
      request.food = subtotal(bought);
      request.total = request.food + request.fee;
      request.purchase = { at: now, receipt, items: bought, food: request.food };
      request.status = 'purchased';
      break;
    }
    case 'deliver': {
      requireCondition(assigned);
      during('purchased');
      request.cash = z.int().min(request.total).max(2_000_000_000).parse(body?.cash);
      request.change = request.cash - request.total;
      request.completedAt = now;
      request.status = 'completed';
      break;
    }
    case 'cancel':
      requireCondition(owner || admin);
      requireCondition(status === 'open' || (admin && ['claimed', 'approval', 'confirmed'].includes(status)),
        'This request can no longer be cancelled.', 409);
      if (status !== 'open') request.cancelReason = reasonInput.parse(body).reason;
      Object.assign(request, {
        status: 'cancelled', cancelledAt: now, cancelledBy: user.id, cancelledByRole: user.role,
      });
      break;
    default:
      requireCondition(false, 'Unknown request action.', 404);
  }
  return request;
}

// What each role may see. Riders get no customer identity until they accept.
export function viewRequest(request, user) {
  if (user.role === 'admin') return request;
  const view = { ...request };
  delete view.rejections;
  if (user.role === 'rider' && view.status === 'open') {
    for (const key of ['pin', 'address', 'phone', 'notes', 'customerName', 'customerId', 'approvals']) delete view[key];
  }
  return view;
}
