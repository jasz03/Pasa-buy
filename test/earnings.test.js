import assert from 'node:assert/strict';
import test from 'node:test';
import { balance, day, earned } from '../shared/earnings.js';

const at = text => Date.parse(text + '+08:00');
const done = (time, riderPay = 3375) => ({ status: 'completed', completedAt: at(time), riderPay });

test('a new day starts at midnight in Manila', () => {
  assert.equal(day(at('2026-12-23T23:59')), '2026-12-23');
  assert.equal(day(at('2026-12-24T00:00')), '2026-12-24');
});

test('earnings count completed bookings of the chosen days, newest first', () => {
  const list = [done('2026-12-17T00:00', 100), done('2026-12-16T23:59', 10), done('2026-12-23T00:00'),
    done('2026-12-22T23:59', 1000), { status: 'failed', failure: { at: at('2026-12-23T09:00') }, riderPay: 3375 },
    { status: 'purchased', riderPay: 3375 }];
  const now = at('2026-12-23T12:00');
  assert.equal(earned(list, now, 1).pay, 3375);
  assert.equal(earned(list, now, 7).pay, 4475);
  assert.equal(earned(list, now, 0).pay, 4485);
  assert.deepEqual(earned(list, now, 7).list.map(r => r.riderPay), [3375, 1000, 100]);
  assert.deepEqual(earned([], now, 1), { list: [], pay: 0 });
});

test('the balance joins unremitted bookings with earlier shortages and repayments', () => {
  const open = { due: 1125, remittanceId: null }, paid = { due: 1125, remittanceId: 1 };
  assert.equal(balance([open, open, paid], [{ due: 1125, received: 1000, paid: 0 }]).due, 2375);
  assert.equal(balance([open], []).pending.length, 1);
  // PASA-BUY owes the rider the food of a failed delivery, but only after the admin has it.
  const failed = { due: -42000, remittanceId: null };
  assert.equal(balance([open, failed], []).due, -40875);
  const waiting = balance([open, { ...failed, waiting: true }], []);
  assert.deepEqual([waiting.due, waiting.waiting.length], [1125, 1]);
  assert.equal(balance([{ ...failed, remittanceId: 2 }], [{ due: -42000, received: 0, paid: 42000 }]).due, 0);
});
