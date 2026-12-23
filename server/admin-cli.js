// npm run admin -- email <new address>    change the admin's sign-in email
// npm run admin -- password               make a new admin password and show it once
import { DatabaseSync } from 'node:sqlite';
import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import { passwordHash, transaction } from './db.js';

// Works while the server runs. Both changes sign the admin out everywhere.
export async function changeAdmin(db, command, value, now = Date.now()) {
  const admins = db.prepare("SELECT id, email FROM users WHERE role='admin'").all();
  if (admins.length !== 1) throw new Error('Expected one admin account, found ' + admins.length + '.');
  const [{ id, email }] = admins;
  let column = 'email', saved, result;
  if (command === 'email') {
    const input = z.string().trim().toLowerCase().pipe(z.email().max(254)).safeParse(value);
    if (!input.success) throw new Error('Give a valid email address.');
    if (db.prepare('SELECT 1 FROM users WHERE email=? AND id<>?').get(input.data, id)) throw new Error('This email is already used.');
    saved = result = input.data;
  } else if (command === 'password') {
    result = randomBytes(18).toString('base64url');
    saved = await passwordHash(result);
    column = 'hash';
  } else throw new Error('Use: npm run admin -- email <new address>, or: npm run admin -- password');
  transaction(db, () => {
    db.prepare('UPDATE users SET ' + column + '=? WHERE id=?').run(saved, id);
    db.prepare('DELETE FROM sessions WHERE userId=?').run(id);
    db.prepare('INSERT INTO events(actor, at, action, snapshot) VALUES (?, ?, ?, ?)')
      .run(id, now, 'admin.' + command, JSON.stringify({ id }));
  });
  return { email: command === 'email' ? result : email, ...(command === 'password' && { password: result }) };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    const path = fileURLToPath(new URL('../data/pasa-buy.sqlite', import.meta.url));
    if (!existsSync(path)) throw new Error('There is no database yet. Start the server once first.');
    const db = new DatabaseSync(path);
    db.exec('PRAGMA busy_timeout = 5000');
    const { email, password } = await changeAdmin(db, ...process.argv.slice(2));
    db.close();
    console.log('Admin email: ' + email);
    if (password) console.log('New admin password, shown only now: ' + password);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
