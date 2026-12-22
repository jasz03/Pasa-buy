import { createPrivateKey, generateKeyPairSync, sign } from 'node:crypto';
import { requireCondition } from './orders.js';

// Only the push services of the browsers. The phone sends us the address, so any other host is refused.
const services = /^(fcm\.googleapis\.com|([\w-]+\.)*push\.services\.mozilla\.com|([\w-]+\.)*push\.apple\.com|([\w-]+\.)*notify\.windows\.com)$/;
const keepFor = 7 * 86400000;
// An older alert is no longer news.
const freshFor = 3600000;
const encode = value => Buffer.from(typeof value === 'string' ? value : JSON.stringify(value)).toString('base64url');

export function checkEndpoint(endpoint) {
  const url = URL.canParse(endpoint) ? new URL(endpoint) : null;
  requireCondition(url?.protocol === 'https:' && !url.port && services.test(url.hostname), 'This browser cannot receive alerts.', 400);
  return url.href;
}

// Saves alerts and wakes the phones. The push message itself is empty: the phone then asks this server
// for the text, so no booking details pass through Google, Apple, Mozilla or Microsoft.
export function createAlerts({ db, now, post = fetch, onError }) {
  let closed = false, planned = false;
  db.prepare("INSERT OR IGNORE INTO config(key, value) VALUES ('pushKeys', ?)")
    .run(JSON.stringify(generateKeyPairSync('ec', { namedCurve: 'prime256v1' }).privateKey.export({ format: 'jwk' })));
  const jwk = JSON.parse(db.prepare("SELECT value FROM config WHERE key='pushKeys'").get().value);
  const privateKey = createPrivateKey({ key: jwk, format: 'jwk' });
  const publicKey = Buffer.concat([Buffer.from([4]), ...[jwk.x, jwk.y].map(part => Buffer.from(part, 'base64url'))]).toString('base64url');
  const newest = userId => db.prepare('SELECT max(id) AS id FROM alerts WHERE userId=?').get(userId).id ?? 0;

  // Proves to the push service that the message comes from this server (RFC 8292).
  function authorization(endpoint, origin) {
    const claims = { aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600,
      ...(origin.startsWith('https:') && { sub: origin }) };
    const content = encode({ typ: 'JWT', alg: 'ES256' }) + '.' + encode(claims);
    const signature = sign('sha256', Buffer.from(content), { key: privateKey, dsaEncoding: 'ieee-p1363' });
    return 'vapid t=' + content + '.' + signature.toString('base64url') + ', k=' + publicKey;
  }

  async function wake({ endpoint, origin }) {
    try {
      const res = await post(endpoint, { method: 'POST', redirect: 'manual', signal: AbortSignal.timeout(10000),
        headers: { Authorization: authorization(endpoint, origin), TTL: '3600', Urgency: 'high' } });
      if (closed) return;
      if ([404, 410].includes(res.status)) db.prepare('DELETE FROM push_subscriptions WHERE endpoint=?').run(endpoint);
      else if (!res.ok) throw new Error('Push service answered ' + res.status);
    } catch (error) {
      if (!closed) onError(error);
    }
  }

  async function flush() {
    planned = false;
    if (closed) return;
    const waiting = db.prepare(`SELECT p.endpoint, p.origin, max(a.id) AS top FROM push_subscriptions p
      JOIN sessions s ON s.token=p.session AND s.expires>? JOIN alerts a ON a.userId=p.userId
      GROUP BY p.endpoint HAVING top>p.pushed`).all(now());
    for (const { top, endpoint } of waiting) db.prepare('UPDATE push_subscriptions SET pushed=? WHERE endpoint=?').run(top, endpoint);
    await Promise.all(waiting.map(wake));
  }

  return {
    publicKey,
    // `topic` groups alerts: a newer one replaces the older one on the phone. `once` prevents repeats.
    // Sent after the current transaction, so a refused action alerts nobody.
    add(userId, topic, text, once = null) {
      db.prepare('DELETE FROM alerts WHERE at<?').run(now() - keepFor);
      const { changes } = db.prepare('INSERT INTO alerts(userId, at, topic, text, once) VALUES (?, ?, ?, ?, ?) ON CONFLICT DO NOTHING')
        .run(userId, now(), topic, text, once);
      if (!changes || planned) return;
      planned = true;
      setImmediate(() => flush().catch(onError));
    },
    latest: userId => db.prepare('SELECT id, text FROM alerts WHERE userId=? AND at>? ORDER BY id DESC LIMIT 1')
      .get(userId, now() - freshFor) ?? null,
    subscribe(userId, session, endpoint, origin) {
      const top = newest(userId);
      db.prepare('DELETE FROM push_subscriptions WHERE endpoint=? AND userId<>?').run(endpoint, userId);
      db.prepare(`INSERT INTO push_subscriptions VALUES (?, ?, ?, ?, ?, ?)
        ON CONFLICT(endpoint) DO UPDATE SET session=excluded.session, origin=excluded.origin`)
        .run(endpoint, userId, session, origin, top, top);
    },
    unsubscribe: (userId, endpoint) =>
      db.prepare('DELETE FROM push_subscriptions WHERE endpoint=? AND userId=?').run(endpoint, userId),
    // What this phone has not shown yet.
    unseen(userId, endpoint) {
      const phone = db.prepare('SELECT seen FROM push_subscriptions WHERE endpoint=? AND userId=?').get(endpoint ?? '', userId);
      const list = db.prepare('SELECT id, topic, text FROM alerts WHERE userId=? AND id>? AND at>? ORDER BY id DESC LIMIT ?')
        .all(userId, phone?.seen ?? 0, now() - freshFor, phone ? 5 : 1).reverse();
      if (phone && list.length) db.prepare('UPDATE push_subscriptions SET seen=? WHERE endpoint=?').run(list.at(-1).id, endpoint);
      return list;
    },
    close() { closed = true; },
  };
}
