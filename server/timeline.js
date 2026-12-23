import { problems } from '../shared/service.js';

const pesos = amount => '₱' + (amount / 100).toLocaleString('en-PH');
const unpaid = yes => yes ? ' (confirmed that the rider had not paid)' : '';
// A step of the rider that an admin recorded.
const byRider = (r, action, text) => {
  const recorded = r.recorded?.[action];
  return recorded ? 'recorded that ' + r.riderName + ' ' + text + because(recorded.reason) : text;
};
const because = reason => reason ? ': ' + reason : '';

// What each saved action means, read from the booking as it was right after that action.
const texts = {
  'request.create': () => 'sent the request',
  'request.accept': () => 'accepted',
  'request.reject': () => 'rejected the request',
  'request.release': r => 'gave the booking back' + because(r.rejections.at(-1)?.reason),
  'request.reassign': r => {
    const { from, to, reason, notPaid } = r.handovers.at(-1);
    return 'moved the booking from ' + from.name + ' to ' + (to?.name ?? 'any rider') + because(reason) + unpaid(notPaid);
  },
  'request.propose': r => 'sent the final list, up to ' + pesos(r.proposal.food) + ' for food',
  'request.approve': r => 'agreed to the list, up to ' + pesos(r.agreed.food) + ' for food',
  'request.return': r => 'asked for changes' + because(r.approvals.at(-1).reason),
  'request.change-list': r => r.listAsk ? 'asked to change the agreed list' : 'changed the list',
  'request.take-change': () => 'had not paid yet and took the changed list',
  'request.keep-list': () => 'had already paid, so the agreed list stays',
  'request.purchase': r => byRider(r, 'purchase', 'bought the food for ' + pesos(r.food)),
  'request.deliver': r => byRider(r, 'deliver', 'delivered and collected ' + pesos(r.total)),
  'request.fail': r => 'closed the delivery as failed' + because(r.failure.note),
  'request.settle': r => 'confirmed having the food, ' + pesos(r.food) + ' to repay',
  'request.ask-cancel': r => 'asked to cancel' + because(r.cancelAsk.reason),
  'request.decline-cancel': r => 'declined the cancellation' + because(r.cancelAsks.at(-1).reply),
  'request.cancel': r => 'cancelled the booking' + because(r.cancelReason) + unpaid(r.notPaid),
  'report.create': x => 'reported a problem: ' + problems[x.kind],
  'report.close': x => 'answered the report' + (x.refund ? ' and gave back ' + pesos(x.refund) : ''),
  remittance: () => 'recorded the remittance',
};

// Everything saved about one booking, newest first.
// shortcut: reads every event, add an index on the booking when opening a timeline gets slow.
export function timeline(db, id) {
  return db.prepare(`SELECT events.at, action, snapshot, name FROM events LEFT JOIN users ON users.id=actor WHERE
      (action LIKE 'request.%' AND json_extract(snapshot, '$.id')=:id)
      OR (action='report.create' AND json_extract(snapshot, '$.requestId')=:id)
      OR (action='report.close' AND json_extract(snapshot, '$.id') IN (SELECT id FROM reports WHERE requestId=:id))
      OR (action='remittance' AND EXISTS (SELECT 1 FROM json_each(snapshot, '$.requestIds') WHERE value=:id))
    ORDER BY events.id DESC`).all({ id })
    .filter(e => texts[e.action])
    .map(e => ({ at: e.at, text: (e.name ?? 'Someone') + ' ' + texts[e.action](JSON.parse(e.snapshot)) }));
}
