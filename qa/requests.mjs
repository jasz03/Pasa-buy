// Full request journey in Chrome: list, accept, agree, buy, deliver, remit. Isolated database; needs a build.
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { chromium } from 'playwright'
import { DatabaseSync } from 'node:sqlite'
import { buildApp } from '../server/app.js'
import { removeDetails } from '../server/privacy.js'

const dir = mkdtempSync(join(tmpdir(), 'pasa-requests-qa-'))
// Fixed at noon so the day rate applies: ₱420 food + ₱45 fee, 25% share.
const app = await buildApp({
  dbPath: join(dir, 'qa.sqlite'),
  now: () => Date.parse('2026-06-01T12:00+08:00'),
})
let browser
try {
  const url = await app.listen({ port: 0, host: '127.0.0.1' })
  browser = await chromium.launch({ channel: process.env.BROWSER || 'chrome' })
  const errors = []
  async function open(width, path, data) {
    const page = await (await browser.newContext({ viewport: { width, height: 850 } })).newPage()
    page.setDefaultTimeout(5000)
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('console', (m) => /Content Security Policy/.test(m.text()) && errors.push(m.text()))
    await post(page, path, data)
    await page.goto(url)
    return page
  }
  async function post(page, path, data, method = 'post') {
    const res = await page.request[method](url + '/api/' + path, { data })
    assert.equal(res.status(), 200, await res.text())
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
  const shown = (page, text) => page.getByText(text, { exact: true }).first().waitFor()
  const fitsSmall = async (page) => {
    for (const width of [320, 390]) {
      await page.setViewportSize({ width, height: 850 })
      await fits(page)
    }
  }
  const fits = async (page) =>
    assert(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      'Page overflows'
    )
  const shot = async (page, name) => {
    if (process.env.QA_SHOTS)
      await page.screenshot({ path: join(process.env.QA_SHOTS, name + '.png'), fullPage: true })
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
    store: {
      name: 'Minute Burger <i>Trento</i>',
      pin: { lat: 8.0461, lng: 126.0622 },
      address: 'National Highway',
    },
    area: 'Trento',
    address: 'Purok 3 blue gate',
    phone: '09123456789',
    pin: { lat: 8.0445, lng: 126.063 },
  })
  const sent = await post(buyer, 'requests', {
    quoteId: quote.id,
    requestText: '2 Burgers\n1 <b>Fries</b>',
  })
  const review = async () => {
    await buyer.reload()
    await buyer
      .getByRole('button', { name: /^My requests/ })
      .filter({ visible: true })
      .click()
  }

  // Another rider can take a request while it is open on this screen.
  const id = (await (await rider.request.get(url + '/api/state')).json()).requests[0].id
  await rider.reload()
  await shot(rider, 'rider-home-request')
  await fits(rider)
  let taken = false
  await rider.route('**/api/state', async (route) => {
    if (!taken) return route.continue()
    const { 'if-none-match': _, ...headers } = route.request().headers()
    const state = await (await route.fetch({ headers })).json()
    await route.fulfill({ json: { ...state, requests: state.requests.filter((r) => r.id !== id) } })
  })
  await click(rider, 'See request')
  taken = true
  await rider.getByText('That request is no longer available.').waitFor({ timeout: 12000 })
  await rider.unroute('**/api/state')
  await rider.reload()
  await click(rider, 'See request')
  await shown(rider, '2 Burgers, 1 <b>Fries</b>')
  await shown(rider, 'Minute Burger <i>Trento</i>')
  await shown(rider, '₱33.75')
  await shown(rider, 'Up to ₱1,000')
  await shot(rider, 'rider-offer')
  await fitsSmall(rider)
  assert.equal(await rider.getByText('Purok 3 blue gate').count(), 0)
  await click(rider, 'Accept request')
  await rider.getByText('Purok 3 blue gate').waitFor()
  await click(rider, 'Chat')
  await rider.getByLabel('Message').fill('Regular fries po?')
  await click(rider, 'Send')
  await rider.getByRole('log').getByText('Regular fries po?').waitFor()
  await click(rider, 'Close')
  await rider.getByLabel('Line 1 price').fill('180')
  await rider.getByLabel('Line 2 price').fill('60')
  await shot(rider, 'rider-list')
  await fitsSmall(rider)
  // Typed prices survive a look at the map.
  await click(rider, 'Directions')
  await rider.getByRole('heading', { name: /^Go to the store/ }).waitFor()
  await click(rider, 'Back to the list')
  assert.equal(await rider.getByLabel('Line 1 price').inputValue(), '180')
  await click(rider, 'Send list for approval')
  await shown(rider, 'Waiting for the customer')
  await shot(rider, 'rider-waiting')

  await review()
  await shown(buyer, 'Is this list correct?')
  await shot(buyer, 'customer-approve')
  await fitsSmall(buyer)
  await buyer.getByRole('button', { name: /^Chat/ }).click()
  await buyer.getByText('Regular fries po?').waitFor()
  await shot(buyer, 'customer-chat')
  await fitsSmall(buyer)
  await click(buyer, 'Close')
  await click(buyer, 'Ask for changes')
  await buyer.getByLabel('What should the rider change?').fill('Large fries please')
  await click(buyer, 'Send back to rider')
  await rider.reload()
  await rider.getByText('Large fries please').waitFor()
  assert.equal(await rider.getByLabel('Line 1 price').inputValue(), '180')
  // A wrong amount inside a folded line opens that line instead of doing nothing.
  await rider.getByText('2 × Burgers').click()
  await rider.getByLabel('Line 1 quantity').fill('')
  await rider.getByText('× Burgers').click()
  await click(rider, 'Send list for approval')
  await rider.getByLabel('Line 1 quantity').fill('2')
  await rider.getByText('1 × <b>Fries</b>').click()
  await rider.getByLabel('Line 2 note').fill('Large')
  await click(rider, 'Send list for approval')
  await shown(rider, 'Waiting for the customer')
  await review()
  await click(buyer, 'Yes, buy this list')
  await shown(buyer, 'Your rider is buying')

  await rider.reload()
  await shot(rider, 'rider-go')
  await fitsSmall(rider)
  await click(rider, 'I am at the store')
  await rider.reload()
  await rider.getByLabel('Paid for Burgers').fill('200')
  await shown(rider, 'A price is higher than agreed.')
  await shot(rider, 'rider-higher')
  assert.equal(await rider.getByRole('button', { name: 'Save purchase' }).count(), 0)
  await click(rider, 'Change the list')
  await rider.getByRole('heading', { name: 'Change the list' }).waitFor()
  await click(rider, 'Keep the agreed list')
  await rider.getByLabel('Paid for Burgers').fill('180')
  await rider.getByLabel('Receipt number').fill('OR-77')
  await rider.getByLabel('Photo of the receipt').setInputFiles('public/food/9.jpg')
  await shot(rider, 'rider-buy')
  await fitsSmall(rider)
  await click(rider, 'Save purchase')
  await click(rider, 'I am at the customer')
  await shown(rider, 'Collect from Ana Buyer')
  const total = 46500
  await rider.getByLabel('Cash from customer').fill(String(total / 100 + 5))
  await shown(rider, '₱5')
  await shot(rider, 'rider-collect')
  await fitsSmall(rider)
  // The trip stays available from Home.
  await click(rider, 'Home')
  await shown(rider, 'Trip in progress')
  await fits(rider)
  await click(rider, 'Continue trip')
  assert.equal(await rider.getByLabel('Cash from customer').inputValue(), '470')
  await review()
  await shown(buyer, 'Pay in cash')
  await shot(buyer, 'customer-delivery')
  await buyer.getByText('List, receipt and fees').click()
  const photo = buyer.getByAltText('Receipt photo for ' + sent.reference)
  await photo.scrollIntoViewIfNeeded()
  await buyer.waitForFunction(() => document.querySelector('.receiptPhoto')?.naturalWidth > 0)
  await click(rider, 'Delivered and paid')
  await rider.getByRole('region', { name: 'Today' }).getByText('₱33.75').waitFor()
  await shown(rider, '1 delivery')
  // The open booking stays on screen when it ends.
  await buyer.getByRole('heading', { name: 'Delivered' }).waitFor({ timeout: 12000 })
  await shot(buyer, 'customer-delivered')
  await fitsSmall(buyer)
  assert.equal(await rider.getByText('That request is no longer available.').count(), 0)
  await click(rider, 'History')
  await rider.locator('summary', { hasText: sent.reference }).waitFor()
  await fits(rider)
  await click(rider, 'Money')
  await rider.getByRole('region', { name: 'Earnings' }).getByText('₱33.75').waitFor()
  await rider
    .getByRole('region', { name: 'Remittance for Pilot Rider' })
    .getByText('₱11.25')
    .first()
    .waitFor()
  await shot(rider, 'rider-money')
  await fitsSmall(rider)

  await admin.reload()
  await shown(admin, 'From 1 rider')
  await shown(admin, 'Oldest: today')
  await shot(admin, 'admin-home')
  await fitsSmall(admin)
  await admin.setViewportSize({ width: 1300, height: 900 })
  await click(admin, 'Bookings')
  await admin.getByLabel('Search all bookings').fill('nobody')
  await shown(admin, 'No matching bookings.')
  await admin.getByLabel('Search all bookings').fill('ana buy')
  await admin.locator('.bookingRow', { hasText: sent.reference }).click()
  await admin.getByText(/delivered and collected ₱465/).waitFor()
  await shot(admin, 'admin-booking')
  await fitsSmall(admin)
  await shot(admin, 'admin-booking-phone')
  await click(admin, 'All bookings')
  await admin.setViewportSize({ width: 1300, height: 900 })
  await click(admin, 'Money')
  await shown(admin, sent.reference)
  await admin.getByText(/Collected ₱465 − food ₱420 − rider pay ₱33.75/).waitFor()
  await shown(admin, '₱11.25')
  await admin.getByLabel('Cash received').fill('11.25')
  await shot(admin, 'admin-remit')
  await click(admin, 'Record remittance')
  await shown(admin, 'All completed bookings are remitted.')
  await click(admin, 'Revenue')
  for (const amount of ['₱465', '₱420', '₱33.75', '₱11.25']) await shown(admin, amount)
  for (const width of [1300, 360]) {
    await admin.setViewportSize({ width, height: 800 })
    for (const tab of ['Home', 'Bookings', 'Money', 'Revenue']) {
      await click(admin, tab)
      await fits(admin)
    }
  }
  // 90 days later the personal details are gone, and items and money are still shown.
  const db = new DatabaseSync(join(dir, 'qa.sqlite'))
  assert.equal(removeDetails(db, Date.parse('2026-08-30T12:01+08:00')), 1)
  db.close()
  for (const page of [buyer, rider, admin]) await page.reload()
  await click(buyer, 'My requests')
  await buyer.locator('.lineRow', { hasText: sent.reference }).click()
  await click(rider, 'History')
  await rider.locator('summary', { hasText: sent.reference }).click()
  await admin.setViewportSize({ width: 1300, height: 900 })
  await click(admin, 'Bookings')
  await admin.getByLabel('Search all bookings').fill(sent.reference)
  await admin.locator('.bookingRow', { hasText: sent.reference }).click()
  await click(admin, 'List and money')
  for (const [page, name] of [
    [buyer, 'customer'],
    [rider, 'rider'],
    [admin, 'admin'],
  ]) {
    await shown(page, 'Personal details and photos were removed.')
    await shown(page, '₱465')
    await shown(page, /^Receipt /)
    assert.equal(await page.locator('.receiptPhoto').count(), 0)
    assert.equal(await page.getByText('Your original request').isVisible(), false)
    assert.equal(await page.getByText('Customer’s original request').isVisible(), false)
    await shot(page, name + '-removed')
    await fits(page)
  }
  await click(admin, 'Map')
  await shown(admin, 'Directions to store')
  assert.equal(await admin.getByText('Directions to customer').count(), 0)
  assert.deepEqual(errors, [])
  console.log(
    'Request journey passed: accept, chat, changes, agreement, purchase, receipt, cash and remittance'
  )
} finally {
  await browser?.close()
  await app.close()
  rmSync(dir, { recursive: true, force: true })
}
