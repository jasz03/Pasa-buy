import assert from 'node:assert/strict';
import test from 'node:test';
import { durationText, trialReport } from '../shared/report.js';

const minute = 60000;
const booking = (customerId, status, more) => ({ customerId, status, createdAt: 1000, riderId: null, ...more });
const done = (customerId, minutes, createdAt = 1000) =>
  booking(customerId, 'completed', { riderId: 'r', createdAt, completedAt: createdAt + minutes * minute });

test('the trial report counts bookings by the time they were sent', () => {
  const list = [
    done('ana', 30), done('ana', 50), done('ben', 200), done('cy', 40),
    booking('ben', 'failed', { riderId: 'r' }),
    booking('cy', 'cancelled'), // Nobody accepted it.
    booking('cy', 'cancelled', { riderId: 'r' }),
    booking('dan', 'open', { rejections: [{ kind: 'reject' }] }),
    booking('eve', 'open', { rejections: [{ kind: 'release' }] }), // Accepted once, then given back.
    booking('fay', 'open', { handovers: [{}] }),
    done('ben', 10, 5), // Sent before the period, so it does not make Ben a repeat customer.
  ];
  assert.deepEqual(trialReport(list, time => time >= 1000), {
    requests: 10, accepted: 8, completed: 4, failed: 1, cancelled: 2,
    time: 45 * minute, slowest: 200 * minute, customers: 3, repeat: 1,
  });
  assert.equal(trialReport(list.slice(0, 3), () => true).time, 50 * minute);
  const empty = trialReport(list, () => false);
  assert.deepEqual([empty.requests, empty.time, empty.slowest, empty.repeat], [0, null, null, 0]);
});

test('a duration is easy to read', () => {
  assert.deepEqual([0, 59.4, 59.6, 85, 1500].map(n => durationText(n * minute)),
    ['0 min', '59 min', '1 h 0 min', '1 h 25 min', '25 h 0 min']);
});
