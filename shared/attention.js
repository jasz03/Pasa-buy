import { problems } from './service.js';

// When the booking entered its current step. Bookings made before this field existed use their last known time.
export const stepSince = r => r.movedAt ?? r.purchase?.at ?? r.agreed?.agreedAt ?? r.proposal?.at ?? r.claimedAt ?? r.createdAt;
export const minutesInStep = (r, now) => Math.max(0, Math.floor((now - stepSince(r)) / 60000));

const count = (n, unit) => n + ' ' + unit + (n === 1 ? '' : 's');
export const waitText = minutes => minutes < 60 ? count(minutes, 'minute')
  : minutes < 48 * 60 ? count(Math.floor(minutes / 60), 'hour') : count(Math.floor(minutes / 1440), 'day');

// Why an admin should look at a booking: the title, and what to do about it.
export const attentionKinds = {
  report: ['Customer reported a problem', 'Call the customer, then send an answer.'],
  failed: ['Delivery failed', 'Get the food from the rider, then confirm the repayment.'],
  cancel: ['Customer asked to cancel', 'Approve or decline the request.'],
  offline: ['No rider is online', 'Ask a rider to go online, or cancel the request.'],
  passed: ['All online riders rejected this', 'Ask another rider to go online, or cancel the request.'],
  unclaimed: ['No rider has accepted yet', 'Call a rider, or cancel the request.'],
  stuck: ['Booking is not moving', 'Call the rider or the customer.'],
};
// Without the waiting time: the server sends one alert for each text.
export const reasonText = ({ kind, detail }) => attentionKinds[kind][0] + (detail ? ': ' + detail : '') + '.';

// Reasons to look at this booking now, most urgent first. `limits` holds the warning times in minutes.
export function attention(r, { limits, riders = [], now }) {
  const waited = minutesInStep(r, now);
  const reasons = [];
  const report = r.reports?.find(x => !x.closedAt);
  if (report) reasons.push({ kind: 'report', detail: problems[report.kind] });
  if (r.status === 'failed') {
    if (!r.failure.settledAt) reasons.push({ kind: 'failed' });
    return reasons;
  }
  if (['completed', 'cancelled'].includes(r.status)) return reasons;
  if (r.cancelAsk) reasons.push({ kind: 'cancel', detail: r.cancelAsk.reason });
  if (r.status === 'open') {
    const online = riders.filter(x => x.online !== false);
    if (riders.length && !online.length) reasons.push({ kind: 'offline' });
    else if (riders.length && online.every(x => r.rejections?.some(y => y.id === x.id))) reasons.push({ kind: 'passed' });
    if (waited >= limits.unclaimed) reasons.push({ kind: 'unclaimed' });
  } else if (waited >= limits.stuck) reasons.push({ kind: 'stuck' });
  return reasons;
}

// Once the customer agreed to a list, the rider may have paid in the store without recording it yet.
export const mayHavePaid = r => r.status !== 'open' && !!r.approvals?.some(a => a.decision === 'approve');
