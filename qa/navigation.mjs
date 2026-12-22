// Rider navigation and live location in Chrome, with a simulated GPS and a stand-in route service.
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { chromium } from 'playwright'
import { buildApp } from '../server/app.js'

const dir = mkdtempSync(join(tmpdir(), 'pasa-navigation-qa-'))
const store = { lat: 8.05, lng: 126.063 }
const home = { lat: 8.0445, lng: 126.063 }
let routes = 0
let limited = false
const maps = {
  route: async (from, to) => {
    if (limited) return { problem: 'The free daily route limit is reached. Use Open in Google Maps.' }
    routes++
    return { line: [from, to], distance: 1000, time: 180 }
  },
}
const app = await buildApp({ dbPath: join(dir, 'qa.sqlite'), maps })
let browser
try {
  const url = await app.listen({ port: 0, host: '127.0.0.1' })
  browser = await chromium.launch({ channel: process.env.BROWSER || 'chrome' })
  const errors = []
  async function open(width, path, data) {
    const context = await browser.newContext({ viewport: { width, height: 850 } })
    const page = await context.newPage()
    page.setDefaultTimeout(6000)
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('console', (m) => /Content Security Policy/.test(m.text()) && errors.push(m.text()))
    await post(page, path, data)
    return page
  }
  async function post(page, path, data, status = 200) {
    const res = await page.request.post(url + '/api/' + path, { data })
    assert.equal(res.status(), status, await res.text())
    return res.json()
  }
  const staff = (role, width) => {
    const line = readFileSync(join(dir, 'accounts.txt'), 'utf8')
      .split('\n')
      .find((x) => x.startsWith(role))
    const [email, password] = line.trim().split(' ')
    return open(width, 'login', { email, password, role })
  }
  const click = (page, name) => page.getByRole('button', { name, exact: true }).first().click()
  const shot = async (page, name) => {
    if (process.env.QA_SHOTS) await page.screenshot({ path: join(process.env.QA_SHOTS, name + '.png') })
  }
  const until = async (test, message) => {
    for (let i = 0; i < 50 && !test(); i++) await new Promise((r) => setTimeout(r, 100))
    assert(test(), message)
  }

  const admin = await staff('admin', 1300)
  const rider = await staff('rider', 390)
  await rider.request.put(url + '/api/online', { data: { online: true } })
  const buyer = await open(390, 'register', {
    name: 'Ana Buyer',
    email: 'ana@example.test',
    phone: '09123456789',
    password: randomUUID(),
  })
  const quote = await post(buyer, 'request-quotes', {
    store: { name: 'Minute Burger', pin: store },
    area: 'Trento',
    address: 'Blue gate',
    phone: '09123456789',
    pin: home,
  })
  const r = await post(buyer, 'requests', { quoteId: quote.id, requestText: '1 Burger' })

  await rider.clock.install()
  await rider.goto(url)
  assert.equal(await rider.getByRole('region', { name: 'Navigation' }).count(), 0)
  await click(rider, 'Accept request')
  const nav = rider.getByRole('region', { name: 'Navigation' })

  // Location denied: clear message, Google Maps still offered.
  await click(rider, 'Start navigation')
  await nav.getByText(/Location is blocked/).waitFor()
  const link = nav.getByRole('link', { name: 'Open in Google Maps' })
  assert.match(await link.getAttribute('href'), /destination=8\.05,126\.063$/)

  const gps = rider.context()
  const move = (latitude, longitude, accuracy = 10) =>
    gps.setGeolocation({ latitude, longitude, accuracy })
  await move(8.06, 126.063)
  await gps.grantPermissions(['geolocation'])
  await click(rider, 'Try again')
  await nav.getByText('Go to the store: Minute Burger').waitFor()
  await nav.getByText('1.1 km').waitFor()
  await nav.getByText('About 3 min').waitFor()
  assert.equal(routes, 1)
  await nav.scrollIntoViewIfNeeded()
  await nav.locator('.leaflet-tooltip').getByText('Store: Minute Burger').first().waitFor()
  await rider.waitForTimeout(1200)
  await shot(rider, 'navigation')

  // On the route: distance falls without a new request.
  await move(8.055, 126.063)
  await nav.getByText('560 m').waitFor()
  await rider.clock.fastForward(31000)
  await move(8.0549, 126.063, 300)
  await nav.getByText('Weak GPS signal. Your position may be wrong.').waitFor()
  assert.equal(routes, 1)
  // Two fixes off the route: one new route.
  await move(8.055, 126.066)
  await rider.waitForTimeout(300)
  assert.equal(routes, 1)
  await move(8.055, 126.0661)
  await until(() => routes === 2, 'No new route after leaving it')
  await move(8.055, 126.0662)
  await rider.waitForTimeout(300)
  assert.equal(routes, 2)

  // The customer and admin see the rider.
  await buyer.goto(url)
  await buyer
    .getByRole('button', { name: /^My requests/ })
    .filter({ visible: true })
    .click()
  await buyer.getByText('Updated just now.').waitFor()
  assert.equal(await buyer.locator('path.leaflet-interactive').count(), 1)
  await buyer.getByRole('region', { name: 'Rider location' }).scrollIntoViewIfNeeded()
  await buyer.waitForTimeout(1200)
  await shot(buyer, 'customer-tracking')
  await admin.goto(url)
  await admin.getByRole('region', { name: 'Rider location' }).first().waitFor()

  // After the purchase the destination changes; the free limit is reached.
  const { proposal } = await post(rider, `requests/${r.id}/propose`, {
    items: [{ name: 'Burger', qty: 1, price: 5000, from: 0 }],
  })
  await post(buyer, `requests/${r.id}/approve`, { proposalId: proposal.id })
  limited = true
  await post(rider, `requests/${r.id}/purchase`, { prices: [5000], receipt: 'OR', photo: '/9j/4AAQ' })
  await rider.clock.fastForward(8000)
  await nav.getByText('Go to the customer: Ana Buyer').waitFor()
  await nav.getByText('The free daily route limit is reached. Use Open in Google Maps.').waitFor()
  assert.match(await link.getAttribute('href'), /destination=8\.0445,126\.063$/)
  limited = false
  await rider.clock.fastForward(31000)
  await move(8.0446, 126.063)
  await nav.getByText('You have arrived.').waitFor()

  await post(rider, `requests/${r.id}/deliver`, { cash: 100000 })
  await rider.clock.fastForward(8000)
  await nav.waitFor({ state: 'detached' })
  const after = await buyer.request.get(`${url}/api/requests/${r.id}/location`)
  assert.deepEqual(await after.json(), { position: null })
  for (const page of [rider, buyer])
    assert(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      'Page overflows'
    )
  assert.deepEqual(errors, [])
  console.log(
    'Navigation passed: denied GPS, route, reroute, weak signal, tracking, limit and end of trip'
  )
} finally {
  await browser?.close()
  await app.close()
  rmSync(dir, { recursive: true, force: true })
}
