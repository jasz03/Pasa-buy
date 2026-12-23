import { endedAt } from './requests.js';

export const keepDays = 90;
// Words people typed. The kind of failure is a fixed choice, so it stays.
const typed = new Set(['text', 'notes', 'note', 'reason', 'reply', 'answer', 'cancelReason']);

function erase(snapshot, customerName, at) {
  const clean = JSON.parse(snapshot, (key, value) => typed.has(key) ? '' : value);
  if (clean.customerId) {
    Object.assign(clean, { customerName, phone: '', address: '', pin: null, erasedAt: at });
    // Kept as true or false, because the timeline tells the two kinds of change apart.
    Object.assign(clean, { wanted: null, listAsk: !!clean.listAsk, listAsks: [] });
    if (clean.request) clean.request = { text: '', items: [], instructions: '' };
    for (const list of [clean.proposal, clean.agreed, ...(clean.approvals ?? []).map(a => a.proposal)]) if (list) list.missing = [];
    if (clean.failure) Object.assign(clean.failure, { reason: JSON.parse(snapshot).failure.reason, photo: false });
  }
  return JSON.stringify(clean);
}

// A shortage or excess left from earlier remittances. Zero when the rider and PASA-BUY are even.
export const carried = (db, riderId) =>
  db.prepare('SELECT coalesce(sum(due - received + paid), 0) AS sum FROM remittances WHERE riderId=?').get(riderId).sum;
export const hasOpenReport = (db, column, id) => !!db.prepare(`SELECT 1 FROM reports JOIN requests ON requests.id=requestId
  WHERE closedAt IS NULL AND ${column}=? LIMIT 1`).get(id);
export const notRemitted = (db, column, id) => !!db.prepare(`SELECT 1 FROM requests WHERE ${column}=?
  AND status IN ('completed', 'failed') AND id NOT IN (SELECT requestId FROM remittance_items) LIMIT 1`).get(id);

// Removes customer details, words and photos of bookings that ended 90 days ago, or at once when the customer's
// account is deleted. Items, prices and all money stay. Call it inside a transaction.
export function removeDetails(db, now) {
  const limit = now - keepDays * 86400000;
  const waits = r => r.kind === 'shopping' && (hasOpenReport(db, 'requests.id', r.id) ||
    notRemitted(db, 'id', r.id) || (r.status !== 'cancelled' && carried(db, r.riderId) !== 0));
  const found = ['orders', 'requests'].flatMap(table => db.prepare(`SELECT snapshot, role FROM ${table}
      JOIN users ON users.id=customerId WHERE status IN ('completed', 'cancelled', 'failed')
      AND json_extract(snapshot, '$.erasedAt') IS NULL`).all()
    .map(row => ({ table, snapshot: row.snapshot, deleted: row.role === 'deleted', booking: JSON.parse(row.snapshot) })))
    .filter(({ booking, deleted }) => (deleted || endedAt(booking) <= limit) && !waits(booking));
  const names = new Map();
  for (const { table, snapshot, deleted, booking: { id, quoteId } } of found) {
    const name = deleted ? 'Deleted customer' : 'Details removed';
    names.set(id, name);
    db.prepare(`UPDATE ${table} SET snapshot=? WHERE id=?`).run(erase(snapshot, name, now), id);
    // The booking points to its quote, so that row stays without its details.
    db.prepare(`UPDATE quotes SET snapshot=json_set(snapshot, '$.phone', '', '$.address', '', '$.notes', '', '$.pin', NULL)
      WHERE id=?`).run(quoteId);
    for (const place of ['request_messages', 'request_receipts', 'request_failure_photos', 'chat_reads']) {
      db.prepare(`DELETE FROM ${place} WHERE requestId=?`).run(id);
    }
    for (const report of db.prepare('SELECT id FROM reports WHERE requestId=?').all(id)) names.set(report.id, name);
    db.prepare("UPDATE reports SET text='', notes='', answer='' WHERE requestId=?").run(id);
    db.prepare("DELETE FROM alerts WHERE topic LIKE '%:' || ?").run(id);
  }
  // The history holds a copy of the booking for every step. Read once for all bookings.
  if (names.size) {
    const save = db.prepare('UPDATE events SET snapshot=? WHERE id=?');
    for (const event of db.prepare(`SELECT id, snapshot, json_extract(snapshot, '$.id') AS about FROM events
      WHERE json_extract(snapshot, '$.id') IN (SELECT value FROM json_each(?))`).all(JSON.stringify([...names.keys()]))) {
      save.run(erase(event.snapshot, names.get(event.about), now), event.id);
    }
  }
  // Prices that never became a booking also hold an address and a pin.
  db.prepare(`DELETE FROM quotes WHERE id NOT IN (SELECT quoteId FROM requests UNION ALL SELECT quoteId FROM orders)
    AND (json_extract(snapshot, '$.expiresAt')<=? OR customerId IN (SELECT id FROM users WHERE role='deleted'))`).run(limit);
  return found.length;
}

// Keeps the row, because bookings and remittances point to it, but nothing that can sign in or reach the person.
export function deleteAccount(db, { id, role }, now) {
  for (const table of ['user_blocks', 'password_resets', 'push_subscriptions', 'rider_online', 'sessions', 'alerts', 'sent_actions']) {
    db.prepare(`DELETE FROM ${table} WHERE userId=?`).run(id);
  }
  db.prepare(`UPDATE users SET role='deleted', phone='', hash='', email='deleted ' || id,
    name=CASE role WHEN 'customer' THEN 'Deleted customer' ELSE name END WHERE id=?`).run(id);
  db.prepare(`UPDATE events SET snapshot=json_object('id', :id) WHERE (action='staff' OR action LIKE 'user.%')
    AND json_extract(snapshot, '$.id')=:id`).run({ id });
  if (role === 'customer') removeDetails(db, now);
}
