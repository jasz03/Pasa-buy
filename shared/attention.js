import { problems } from './service.js';

// When the booking entered its current step. Bookings made before this field existed use their last known time.
export const stepSince = r => r.movedAt ?? r.purchase?.at ?? r.agreed?.agreedAt ?? r.proposal?.at ?? r.claimedAt ?? r.createdAt;
export const minutesInStep = (r, now) => Math.max(0, Math.floor((now - stepSince(r)) / 60000));

// Reasons why an admin should look at this booking now. `limits` holds the warning times in minutes.
export function attention(r, { limits, riders = [], now }) {
  const waited = minutesInStep(r, now);
  const reasons = [];
  const report = r.reports?.find(x => !x.closedAt);
  if (report) reasons.push('Customer reported a problem: ' + problems[report.kind] + '.');
  if (r.status === 'failed') {
    if (!r.failure.settledAt) reasons.push('Delivery failed. Get the food from the rider, then confirm the repayment.');
    return reasons;
  }
  if (['completed', 'cancelled'].includes(r.status)) return reasons;
  if (r.cancelAsk) reasons.push('Customer asked to cancel: ' + r.cancelAsk.reason);
  if (r.status === 'open') {
    const online = riders.filter(x => x.online !== false);
    if (riders.length && !online.length) reasons.push('No rider is online.');
    else if (riders.length && online.every(x => r.rejections?.some(y => y.id === x.id))) reasons.push('Every online rider passed on this request.');
    if (waited >= limits.unclaimed) reasons.push('No rider for ' + waited + ' min.');
  } else if (waited >= limits.stuck) reasons.push('No progress for ' + waited + ' min.');
  return reasons;
}
