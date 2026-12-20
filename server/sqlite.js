export function transaction(db, work) {
  // Keep all reads and writes synchronous while holding the SQLite write lock.
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = work();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    try { db.exec('ROLLBACK'); } catch { /* SQLite may already have rolled back. */ }
    throw error;
  }
}
