// Shows alerts while the app is closed. The push itself is empty, so the text is asked from PASA-BUY.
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
