import { randomBytes, randomUUID } from 'node:crypto';
import { z } from 'zod';
import { price, requireCondition, subtotal } from './orders.js';
import { quote } from './pricing.js';
import { requestLimits } from '../shared/requests.js';
import { mayHavePaid } from '../shared/attention.js';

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
    foodLimit: settings.limits?.food ?? null,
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
const listItem = z.object({
  name: text(requestLimits.name), qty: z.int().min(1).max(requestLimits.qty),
  note: z.string().trim().max(requestLimits.note).default(''),
  // Position in the customer's original list; null when the line was added later.
  from: z.int().min(0).nullable().default(null),
});
const listOf = item => z.array(item).min(1).max(requestLimits.items);
const sameName = (a, b) => a.name.toLowerCase() === b.name.toLowerCase();
const proposalInput = z.object({
  items: listOf(listItem.extend({ price: price.min(1) })),
  volume: z.boolean().default(false),
  shops: z.int().min(1).max(10).default(1),
  note: z.string().trim().max(500).default(''),
});
const reasonInput = z.object({ reason: text(300) });
const failureInput = z.object({ reason: z.enum(['refused', 'cannot-pay', 'not-found', 'other']), note: text(300) });

function setFee(request, fee, extras) {
  request.fee = fee;
  request.extras = extras;
  request.platform = Math.round(fee * request.share / 100);
  request.riderPay = fee - request.platform;
}

// open > claimed > approval > confirmed > purchased > completed (or failed). Buying is only
// possible from `confirmed`, so the customer always agreed to the exact list first.
export function transitionRequest(request, action, body, user, { quoted, settings, rider }, now) {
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
  // The customer's own changed list. `listAsk` waits for the rider while the agreed list still counts.
  const takeChange = () => {
    const { id, at, items } = request.listAsk;
    request.wanted = { id, at, items };
    closeListAsk('taken');
  };
  const closeListAsk = decision => {
    (request.listAsks ??= []).push({ ...request.listAsk, decision, decidedAt: now });
    request.listAsk = null;
  };
  const checkOriginal = items => requireCondition(items.every(i => i.from === null || i.from < request.request.items.length),
    'Unknown original item.', 400);
  // An admin records a step when the rider cannot, for example when the rider's phone is dead.
  const riderStep = () => {
    requireCondition(assigned || admin);
    if (admin) (request.recorded ??= {})[action] = { ...by, reason: reasonInput.parse(body).reason };
  };
  const noListAsk = () => requireCondition(!request.listAsk,
    'The customer wants to change the list. Do not buy yet. Answer that first.', 409);
  const reopen = () => {
    if (request.listAsk) takeChange();
    Object.assign(request, {
      status: 'open', riderId: null, riderName: null, claimedAt: null, proposal: null, agreed: null,
    });
    setFee(request, quoted.fee, quoted.extras);
  };
  // The rider answered the customer's change with "already paid", but the purchase is not recorded yet.
  const lastAsk = request.listAsks?.at(-1);
  const saidPaid = status === 'confirmed' && lastAsk?.decision === 'paid' && lastAsk.agreedId === request.agreed.id;
  const notSaidPaid = () => requireCondition(!saidPaid,
    'The rider already paid for the food. The purchase must be recorded first.', 409);
  const closeCancelAsk = (decision, reply) => {
    (request.cancelAsks ??= []).push({ ...request.cancelAsk, decision, reply, decidedAt: now });
    request.cancelAsk = null;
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
      reopen();
      break;
    // An admin moves the booking when a rider cannot continue. Without `rider` it opens for everyone again.
    case 'reassign': {
      requireCondition(admin);
      during('claimed', 'approval', 'confirmed', 'purchased');
      const { reason } = reasonInput.parse(body);
      requireCondition(rider?.id !== request.riderId, 'Choose a different rider.', 400);
      if (status === 'purchased') {
        requireCondition(rider, 'The food is already bought. Choose the rider who takes it.', 400);
        requireCondition(body.repaid === true,
          'Confirm that the new rider paid the first rider for the food.', 400);
      } else if (mayHavePaid(request)) {
        notSaidPaid();
        requireCondition(body.notPaid === true, 'Call the first rider and confirm that they have not paid for the food. ' +
          'If they paid, the purchase must be recorded before you move the booking.', 409);
      }
      (request.handovers ??= []).push({
        ...by, reason, notPaid: status !== 'purchased' && mayHavePaid(request), from: { id: request.riderId, name: request.riderName }, to: rider ?? null,
        repaid: status === 'purchased' ? request.food : 0,
      });
      if (!rider) {
        request.rejections.push({ id: request.riderId, name: request.riderName, at: now, kind: 'release', reason });
        reopen();
        break;
      }
      // The customer's agreement is about the list, so it stays valid with a new rider.
      Object.assign(request, { riderId: rider.id, riderName: rider.name, claimedAt: now });
      break;
    }
    case 'propose': {
      requireCondition(assigned);
      during('claimed', 'approval', 'confirmed');
      noListAsk();
      const input = proposalInput.parse(body);
      requireCondition(!request.wanted || body.wantedId === request.wanted.id,
        'The customer changed the list. Check the new list, then send it again.', 409);
      checkOriginal(input.items);
      const asked = request.wanted?.items ?? request.request.items.map(({ name }, from) => ({ name, from }));
      const kept = new Set(input.items.map(i => i.from));
      // Reuse the tariff engine for the new charges only; the quoted fee stays locked.
      const added = quote({
        area: request.area, food: 0, volume: input.volume, pickups: Array.from({ length: input.shops }, (_, i) => i),
      }, settings, now).extras.filter(e => e.code === 'volume' || e.code === 'store');
      const extras = [...quoted.extras, ...added];
      const fee = added.reduce((sum, e) => sum + e.amount, quoted.fee);
      const food = subtotal(input.items);
      // Bookings quoted before the limit existed keep working without one.
      const limit = settings.limits?.food ?? Infinity;
      requireCondition(food <= limit, 'Food is limited to ₱' + (limit / 100).toLocaleString('en-PH') +
        ' per booking. Agree on a shorter list with the customer.', 409);
      request.proposal = {
        id: randomUUID(), at: now, note: input.note, items: input.items,
        missing: asked.filter(i => i.from === null ? !input.items.some(x => sameName(x, i)) : !kept.has(i.from))
          .map(i => i.name),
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
    // The customer edits a copy of the list, for example after seeing a photo of the menu.
    case 'change-list': {
      requireCondition(owner);
      during('claimed', 'approval', 'confirmed');
      const { items, listId } = z.object({ items: listOf(listItem), listId: z.string().nullable() }).parse(body);
      checkOriginal(items);
      requireCondition(listId === (request.proposal ?? request.agreed)?.id || (!listId && status === 'claimed'),
        'The rider sent a newer list. Go back and check it first.', 409);
      const change = { id: randomUUID(), at: now, items };
      if (status === 'confirmed') {
        // The rider may be paying right now, so the agreed list stays until they answer.
        requireCondition(!saidPaid,
          'Your rider already paid for the food, so the list can no longer change.', 409);
        request.listAsk = { ...change, agreedId: listId };
        break;
      }
      if (request.proposal) {
        request.approvals.push({ decision: 'return', at: now, by: user.id, reason: 'Changed the list', proposal: request.proposal });
        request.proposal = null;
      }
      request.wanted = change;
      request.status = 'claimed';
      break;
    }
    case 'take-change':
      requireCondition(assigned);
      during('confirmed');
      requireCondition(request.listAsk && body?.changeId === request.listAsk.id,
        'The customer sent a newer change. Please check it.', 409);
      requireCondition(body.notPaid === true, 'Confirm that you have not paid for the food.', 400);
      takeChange();
      request.agreed = null;
      request.status = 'claimed';
      break;
    case 'keep-list':
      requireCondition(assigned);
      during('confirmed');
      requireCondition(request.listAsk, 'There is no change to answer.', 409);
      closeListAsk('paid');
      break;
    case 'purchase': {
      riderStep();
      during('confirmed');
      // The rider already paid, so the agreed list stays.
      if (admin && request.listAsk) closeListAsk('paid');
      noListAsk();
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
      if (request.cancelAsk) closeCancelAsk('late', 'The food was already bought.');
      break;
    }
    case 'deliver': {
      riderStep();
      during('purchased');
      request.cash = z.int().min(request.total).max(2_000_000_000).parse(body?.cash);
      request.change = request.cash - request.total;
      request.completedAt = now;
      request.status = 'completed';
      break;
    }
    // The food is bought but cannot be handed over. This frees the rider and the customer.
    case 'fail': {
      requireCondition(assigned || admin);
      during('purchased');
      request.failure = { ...by, role: user.role, ...failureInput.parse(body), settledAt: null };
      request.total = null;
      request.status = 'failed';
      break;
    }
    // PASA-BUY takes the food and owes the rider what it cost.
    case 'settle':
      requireCondition(admin);
      during('failed');
      requireCondition(!request.failure.settledAt, 'This repayment is already confirmed.', 409);
      Object.assign(request.failure, { settledAt: now, settledBy: user.id });
      break;
    case 'ask-cancel':
      requireCondition(owner);
      during('claimed', 'approval', 'confirmed');
      requireCondition(!request.cancelAsk, 'You already asked to cancel. Please wait for a reply.', 409);
      request.cancelAsk = { at: now, reason: reasonInput.parse(body).reason };
      break;
    case 'decline-cancel':
      requireCondition(admin);
      requireCondition(request.cancelAsk, 'There is no cancellation to answer.', 409);
      closeCancelAsk('declined', reasonInput.parse(body).reason);
      break;
    case 'cancel':
      requireCondition(owner || admin);
      requireCondition(status === 'open' || (admin && ['claimed', 'approval', 'confirmed'].includes(status)),
        'This request can no longer be cancelled.', 409);
      if (status !== 'open') request.cancelReason = reasonInput.parse(body).reason;
      if (mayHavePaid(request)) {
        notSaidPaid();
        requireCondition(body.notPaid === true, 'Call the rider first and confirm that they have not paid for the food. ' +
          'If they paid, do not cancel: the purchase must be recorded.', 409);
        request.notPaid = true;
      }
      if (request.cancelAsk) closeCancelAsk('approved', '');
      Object.assign(request, {
        status: 'cancelled', cancelledAt: now, cancelledBy: user.id, cancelledByRole: user.role,
      });
      break;
    default:
      requireCondition(false, 'Unknown request action.', 404);
  }
  if (request.status !== status || ['propose', 'reassign'].includes(action)) request.movedAt = now;
  return request;
}

// What each role may see. Riders get no customer identity until they accept.
// Riders see customer details, and everyone can chat, until this long after a booking ends.
const detailsTime = 24 * 3600000;
export const endedAt = booking => booking.completedAt ?? booking.cancelledAt ?? booking.failure?.at
  // Old menu orders do not record when they were cancelled.
  ?? (booking.status === 'cancelled' ? booking.createdAt : null);
export function detailsOver(booking, now) {
  const ended = endedAt(booking);
  return !!booking.erasedAt || (ended != null && now - ended >= detailsTime);
}

const customerDetails = ['pin', 'address', 'phone', 'notes', 'customerName', 'customerId', 'approvals', 'cancelAsk', 'cancelAsks',
  'listAsk', 'listAsks'];
export function hideCustomer(booking) {
  for (const key of customerDetails) delete booking[key];
}

export function viewRequest(request, user, now) {
  const view = { ...request };
  if (detailsOver(request, now)) view.chatClosed = true;
  if (user.role === 'admin') return view;
  delete view.rejections;
  delete view.handovers;
  delete view.recorded;
  // The rider's note is about the customer, for the admin only.
  if (user.role === 'customer' && view.failure) view.failure = { reason: view.failure.reason, at: view.failure.at };
  if (user.role === 'rider' && (view.status === 'open' || view.chatClosed)) hideCustomer(view);
  return view;
}
