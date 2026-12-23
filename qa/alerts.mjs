// Run with node qa/alerts.mjs after npm run build. Online switch, alerts, unread chat and one-tap replies in Chrome.
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { chromium } from 'playwright'
import { buildApp } from '../server/app.js'

const dir = mkdtempSync(join(tmpdir(), 'pasa-alerts-'))
// Nothing is sent to Google here: wake-up calls are only counted.
const woken = []
const app = await buildApp({
  dbPath: join(dir, 'qa.sqlite'),
  pushPost: async (endpoint) => {
    woken.push(endpoint)
    return { ok: true, status: 201 }
  },
})
let browser
try {
  const url = await app.listen({ port: 0, host: '127.0.0.1' })
  browser = await chromium.launch({ channel: process.env.BROWSER || 'chrome' })
  const errors = []
  async function post(page, path, data) {
    const res = await page.request.post(url + '/api/' + path, { data })
    assert.equal(res.status(), 200, path + ' ' + (await res.text()))
    return res.json()
  }
  async function open(width, path, data) {
    const context = await browser.newContext({ viewport: { width, height: 850 } })
    await context.grantPermissions(['notifications'], { origin: url })
    const page = await context.newPage()
    page.setDefaultTimeout(9000)
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('console', (m) => /Content Security Policy/.test(m.text()) && errors.push(m.text()))
    // A test browser has no push service, so the phone's address is a made-up one.
    await page.addInitScript((endpoint) => {
      let sub = null
      PushManager.prototype.getSubscription = async () => sub
      PushManager.prototype.subscribe = async () =>
        (sub = { endpoint, unsubscribe: async () => !(sub = null) })
    }, 'https://fcm.googleapis.com/fcm/send/' + randomUUID())
    if (path) await post(page, path, data)
    await page.goto(url)
    return page
  }
  const staff = (role, width) => {
    const line = readFileSync(join(dir, 'accounts.txt'), 'utf8')
      .split('\n')
      .find((x) => x.startsWith(role))
    const [email, password] = line.trim().split(' ')
    return open(width, 'login', { email, password, role })
  }
  const button = (page, name) => page.getByRole('button', { name, exact: true }).first()
  const click = (page, name) => button(page, name).click()
  const shown = (page, text) => page.getByText(text).first().waitFor()
  const toast = (page, text) => page.getByRole('status').filter({ hasText: text }).waitFor()
  const fits = async (page) =>
    assert(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      'Page overflows'
    )
  const shot = async (page, name) => {
    if (process.env.QA_SHOTS) await page.screenshot({ path: join(process.env.QA_SHOTS, name + '.png') })
  }

  const [rider, buyer, admin] = await Promise.all([
    staff('rider', 390),
    open(390, 'register', {
      name: 'Ana Buyer',
      email: 'ana@example.test',
      phone: '09123456789',
      password: randomUUID(),
    }),
    staff('admin', 1300),
  ])
  await shown(buyer, 'No rider is online now')
  await shot(buyer, 'alerts-no-rider')
  await shown(rider, 'You are offline')
  await shown(rider, 'Go online to see new requests and get alerts for them.')
  await click(rider, 'Go online')
  await shown(rider, 'You are online')
  await click(rider, 'Turn on alerts')
  await button(rider, 'Turn on alerts').waitFor({ state: 'detached' })
  await shot(rider, 'alerts-rider-online')
  await fits(rider)
  await buyer.reload()
  await shown(buyer, 'A rider is available now.')

  // The rider's open app and closed app both learn about a new request, without customer details.
  const quote = await post(buyer, 'request-quotes', {
    store: { name: 'Minute Burger', pin: { lat: 8.0461, lng: 126.0622 }, address: 'Highway' },
    area: 'Trento',
    address: 'Purok 3 blue gate',
    phone: '09123456789',
    pin: { lat: 8.0445, lng: 126.063 },
  })
  await post(buyer, 'requests', { quoteId: quote.id, requestText: '2 Burgers' })
  await buyer.reload()
  await toast(rider, 'New request in Trento: Minute Burger')
  await shot(rider, 'alerts-job')
  assert.equal(woken.length, 1)
  await click(rider, 'Close alert')
  const cdp = await rider.context().newCDPSession(rider)
  const registration = new Promise((found) =>
    cdp.on('ServiceWorker.workerRegistrationUpdated', ({ registrations }) => {
      if (registrations[0]) found(registrations[0].registrationId)
    })
  )
  await cdp.send('ServiceWorker.enable')
  await cdp.send('ServiceWorker.deliverPushMessage', {
    origin: url,
    registrationId: await registration,
    data: '',
  })
  const notes = () =>
    rider.evaluate(async () =>
      (await (await navigator.serviceWorker.ready).getNotifications()).map((n) => n.body)
    )
  let notice = []
  for (let i = 0; i < 50 && !notice.length; i++) {
    await rider.waitForTimeout(100)
    notice = await notes()
  }
  assert.equal(notice.length, 1)
  assert.match(notice[0], /^New request in Trento: Minute Burger\. Delivery fee ₱\d+/)
  assert.doesNotMatch(notice[0], /Ana|0912|Purok/)

  // One-tap replies and the unread mark.
  await click(rider, 'See request')
  await click(rider, 'Accept request')
  await click(rider, 'Chat')
  await toast(buyer, 'accepted your request')
  await click(rider, 'I am at the store.')
  await rider.getByRole('log').getByText('I am at the store.').waitFor()
  const mark = buyer.locator('.bottomNav').getByLabel('Unread messages: 1')
  await mark.waitFor()
  await shot(buyer, 'alerts-unread')
  await buyer
    .locator('.bottomNav')
    .getByRole('button', { name: /My requests/ })
    .click()
  const chat = buyer.getByRole('button', { name: /^Chat/ })
  await chat.getByLabel('Unread messages: 1').waitFor()
  await buyer.waitForTimeout(400)
  await shot(buyer, 'alerts-booking')
  await chat.click()
  await buyer.getByRole('log').getByText('I am at the store.').waitFor()
  await mark.waitFor({ state: 'detached' })
  await click(rider, 'Close')
  await click(buyer, 'Okay.')
  await rider.locator('.riderTools:visible').getByLabel('Unread messages: 1').waitFor({ timeout: 10000 })
  await shot(rider, 'rider-unread')
  await rider.locator('.riderTools:visible').getByRole('button', { name: /^Chat/ }).click()
  // The alert must be visible above the open dialog.
  await click(rider, 'I am outside.')
  await toast(buyer, 'New message from')
  const top = await buyer.evaluate(() => {
    const box = document.querySelector('.alertToast').getBoundingClientRect()
    const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2)
    return !!hit?.closest('.alertToast')
  })
  assert(top, 'Alert is hidden behind the dialog')
  await click(buyer, 'Close alert')
  await shot(buyer, 'alerts-chat')
  await buyer.setViewportSize({ width: 320, height: 700 })
  await fits(buyer)

  // The admin sees who is online.
  // An alert covers the top of the full-screen chat for a few seconds or until it is closed.
  await rider.locator('.alertToast').waitFor({ state: 'hidden', timeout: 15000 })
  await click(rider, 'Close')
  await click(rider, 'Home')
  await click(rider, 'Go offline')
  await shown(rider, 'You are offline')
  await shown(rider, 'Trip in progress')
  await admin
    .getByRole('region', { name: 'Riders' })
    .getByText(/^Checking the list · PB-/)
    .waitFor()
  await fits(admin)

  const manifest = await (await buyer.request.get(url + '/manifest.webmanifest')).json()
  for (const { src } of manifest.icons)
    assert.equal((await buyer.request.get(url + src)).status(), 200, src)
  assert.deepEqual(errors, [])
  console.log('Online switch, alerts, unread chat and one-tap replies passed')
} finally {
  await browser?.close()
  await app.close()
  rmSync(dir, { recursive: true, force: true })
}
