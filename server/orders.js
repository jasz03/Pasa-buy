import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { quote } from './pricing.js';

export function requireCondition(ok, message = 'Access denied.', statusCode = 403) {
  if (!ok) throw Object.assign(new Error(message), { statusCode });
}
const conflict = ok => requireCondition(ok, 'This order has changed. Refresh to see available actions.', 409);
export const price = z.int().min(0).max(100_000_000);
export const subtotal = items => items.reduce((sum, item) => sum + item.price * item.qty, 0);

function allocate(order) {
  order.food = subtotal(order.items);
  order.total = order.fee + order.food;
  order.platform = Math.round(order.fee * order.share / 100);
  order.riderPay = order.fee - order.platform;
  return order;
}

export function createOrder(q, user, settings, now) {
  return allocate({
    ...q, id: randomUUID(), createdAt: now, status: 'open', completedAt: null,
    customerId: user.id, customerName: user.name, riderId: null, riderName: null,
    share: settings.share, originalFood: q.food, proposed: null, proposalId: null, arrivedAt: null,
    waitRequested: false, receipt: null, cash: null, change: null,
  });
}

export function transition(order, action, body, user, settings, now) {
  const admin = user.role === 'admin';
  const owner = user.id === order.customerId;
  const rider = user.id === order.riderId;
  const { status, items } = order;
  const atShop = status === 'arrived' || status === 'approval';
  const charged = code => order.extras.some(e => e.code === code);
  switch (action) {
    case 'claim':
      requireCondition(user.role === 'rider');
      conflict(status === 'open');
      order.riderId = user.id;
      order.riderName = user.name;
      order.status = 'claimed';
      break;
    case 'arrive':
      requireCondition(rider);
      conflict(status === 'claimed');
      order.arrivedAt = now;
      order.status = 'arrived';
      break;
    case 'cancel':
      requireCondition(owner || admin);
      conflict(status === 'open' || (admin && (atShop || status === 'claimed')));
      order.status = 'cancelled';
      break;
    case 'purchase': {
      requireCondition(rider);
      conflict(status === 'arrived');
      const { prices, receipt } = z.object({
        prices: z.array(price).length(items.length), receipt: z.string().trim().min(1).max(150),
      }).parse(body);
      const actual = items.map((item, i) => ({ ...item, price: prices[i] }));
      if (actual.some((item, i) => item.price > items[i].price)) {
        order.proposed = actual;
        order.proposalId = randomUUID();
        order.status = 'approval';
      } else {
        order.items = actual;
        order.receipt = receipt;
        order.purchasedAt = now;
        order.status = 'purchased';
      }
      break;
    }
    case 'approve':
    case 'reject':
      requireCondition(owner);
      conflict(status === 'approval' && order.proposalId && body?.proposalId === order.proposalId);
      if (action === 'approve') order.items = order.proposed;
      order.proposed = null;
      order.proposalId = null;
      order.status = 'arrived';
      break;
    case 'deliver': {
      requireCondition(rider);
      conflict(status === 'purchased');
      const cash = z.int().min(order.total).parse(body?.cash);
      order.cash = cash;
      order.change = cash - order.total;
      order.status = 'completed';
      order.completedAt = now;
      break;
    }
    case 'wait':
      requireCondition(rider);
      conflict(atShop && settings.charges.wait.enabled && !order.waitRequested && !charged('wait'));
      requireCondition(now - order.arrivedAt > 1800000, 'Waiting time must exceed 30 minutes.', 409);
      order.waitRequested = true;
      order.waitRequestedAt = now;
      break;
    case 'volume':
    case 'confirm-wait': {
      const wait = action === 'confirm-wait';
      requireCondition(admin || (!wait && rider));
      conflict(atShop || status === 'purchased' || status === 'claimed' || status === 'open');
      const code = wait ? 'wait' : 'volume';
      conflict(!charged(code) && settings.charges[code].enabled && (!wait || order.waitRequested));
      // Use only the new line. The accepted band, base and existing adjustments stay locked.
      const calculated = quote({
        area: order.area, food: order.food, volume: !wait, waitApproved: wait,
        waitSeconds: wait ? Math.ceil((order.waitRequestedAt - order.arrivedAt) / 1000) : 0,
      }, settings, now);
      const extra = calculated.extras.find(e => e.code === code);
      conflict(extra);
      order.extras.push(extra);
      order.fee += extra.amount;
      if (wait) order.waitRequested = false;
      break;
    }
    default:
      requireCondition(false, 'Unknown order action.', 404);
  }
  return allocate(order);
}
