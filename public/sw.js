// Shows alerts while the app is closed, and the support contact while the server is down.
// The push itself is empty, so the text is asked from PASA-BUY.
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()))

async function news() {
  try {
    const phone = await self.registration.pushManager.getSubscription().catch(() => null)
    const res = await fetch('/api/alerts', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ endpoint: phone?.endpoint }),
    })
    if (res.ok) return (await res.json()).alerts
  } catch {
    /* No signal. A general alert is still shown. */
  }
  return []
}

async function show() {
  const found = await news()
  // Browsers require a visible alert for every push.
  const alerts = found.length ? found : [{ topic: 'news', text: 'Open PasaBuy to see what is new.' }]
  for (const { topic, text } of alerts)
    await self.registration.showNotification('PasaBuy', {
      body: text,
      tag: topic,
      renotify: true,
      icon: '/icon-192.png',
      vibrate: [200, 100, 200],
    })
  for (const page of await self.clients.matchAll({ type: 'window' })) page.postMessage('refresh')
}
self.addEventListener('push', (e) => e.waitUntil(show()))

self.addEventListener('notificationclick', (e) => {
  e.notification.close()
  e.waitUntil(
    self.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then((pages) => (pages[0] ? pages[0].focus() : self.clients.openWindow('/')))
  )
})

const safe = (text) => text.replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';')
async function supportPage() {
  let phone, messenger
  try {
    ;({ phone, messenger } = await (await caches.match('/support')).json())
  } catch {
    /* No contact was saved on this phone yet. */
  }
  const link = (href, text) => `<p><a href="${safe(href)}">${safe(text)}</a></p>`
  return new Response(
    `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<title>PasaBuy</title><style>body{font:16px/1.5 system-ui,sans-serif;color:#1d1d20;max-width:26rem;margin:15vh auto;padding:0 20px}
a{display:block;padding:12px;border:1px solid #8a8a92;border-radius:8px;color:#c8102e;font-weight:600;text-align:center;text-decoration:none}</style>
<h1>PasaBuy cannot be reached</h1><p>Check your signal, then try again.</p>${link('/', 'Try again')}` +
      (phone ? link('tel:' + phone.replace(/[^\d+]/g, ''), 'Call ' + phone) : '') +
      (messenger ? link(messenger, 'Message us on Messenger') : ''),
    { status: 503, headers: { 'content-type': 'text/html; charset=utf-8' } }
  )
}
self.addEventListener('fetch', (e) => {
  if (e.request.mode !== 'navigate') return
  e.respondWith(fetch(e.request).then((res) => (res.status >= 500 ? supportPage() : res), supportPage))
})
