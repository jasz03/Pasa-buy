// Run with node qa/incidents.mjs after npm run build. Unclaimed, cancelled, moved and failed bookings in Chrome.
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { chromium } from 'playwright'
import { buildApp } from '../server/app.js'

const dir = mkdtempSync(join(tmpdir(), 'pasa-incidents-'))
let time = Date.parse('2026-06-01T10:00+08:00')
const app = await buildApp({ dbPath: join(dir, 'qa.sqlite'), now: () => time })
const minutes = (n) => (time += n * 60000)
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
    const page = await (await browser.newContext({ viewport: { width, height: 850 } })).newPage()
    page.setDefaultTimeout(6000)
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('console', (m) => /Content Security Policy/.test(m.text()) && errors.push(m.text()))
    await post(page, path, data)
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
  const click = (page, name) => page.getByRole('button', { name, exact: true }).first().click()
  const shown = (page, text) => page.getByText(text).first().waitFor()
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
  const second = { role: 'rider', email: 'r2@example.test', password: randomUUID() }
  await post(admin, 'staff', {
    name: 'Second Rider',
    email: second.email,
    password: second.password,
    phone: '09170000002',
  })
  const rider2 = await open(390, 'login', second)
  await rider2.request.put(url + '/api/online', { data: { online: true } })
  const buyer = await open(390, 'register', {
    name: 'Ana Buyer',
    email: 'ana@example.test',
    phone: '09123456789',
    password: randomUUID(),
  })
  const send = async () => {
    const quote = await post(buyer, 'request-quotes', {
      store: { name: 'Minute Burger', pin: { lat: 8.0461, lng: 126.0622 }, address: 'Highway' },
      area: 'Trento',
      address: 'Purok 3 blue gate',
      phone: '09123456789',
      pin: { lat: 8.0445, lng: 126.063 },
    })
    return post(buyer, 'requests', { quoteId: quote.id, requestText: '2 Burgers' })
  }
  const review = async () => {
    await buyer.reload()
    await buyer
      .getByRole('button', { name: /^My requests/ })
      .filter({ visible: true })
      .click()
  }

  // Nobody accepts: the customer and the admin are both told.
  await click(buyer, 'Write your list')
  await shown(buyer, 'Food can cost up to ₱1,000 per booking.')
  const first = await send()
  minutes(11)
  await review()
  await shown(buyer, 'No rider yet')
  await shot(buyer, 'customer-no-rider')
  await fits(buyer)
  await click(buyer, 'Keep waiting')
  await buyer.getByText('No rider yet').waitFor({ state: 'detached' })
  await admin.reload()
  await shown(admin, 'No rider has accepted yet')
  await shown(admin, /Waiting 11 minutes/)
  assert.match(await admin.title(), /^\(1\)/)
  await shot(admin, 'admin-attention')
  await admin.setViewportSize({ width: 390, height: 850 })
  await shot(admin, 'admin-home-phone')
  await fits(admin)
  await admin.setViewportSize({ width: 1300, height: 900 })
  await click(admin, 'Open ' + first.reference)
  await admin.locator('article:focus').getByText(first.reference).waitFor()
  await shown(admin, 'Call a rider, or cancel the request.')
  await shot(admin, 'admin-unclaimed')

  // The customer asks to cancel; the admin declines once, then approves.
  await post(rider, 'requests/' + first.id + '/accept', {})
  await review()
  const ask = async (reason) => {
    await click(buyer, 'Ask to cancel')
    await buyer.getByLabel('Why do you want to cancel?').fill(reason)
    await click(buyer, 'Send to admin')
    await shown(buyer, 'You asked to cancel.')
  }
  await ask('Too slow')
  await rider.reload()
  await shown(rider, 'Do not buy yet.')
  await fits(rider)
  await admin.reload()
  await click(admin, 'Open ' + first.reference)
  await shot(admin, 'admin-cancel')
  await click(admin, 'Decline')
  await admin.getByLabel('Reason for the customer').fill('Rider is at the store')
  await click(admin, 'Send answer')
  await admin.getByText('The customer asked to cancel').waitFor({ state: 'detached' })
  await review()
  await shown(buyer, 'Your booking was not cancelled: Rider is at the store')
  await ask('Please')
  await admin.reload()
  await click(admin, 'Open ' + first.reference)
  await click(admin, 'Approve cancellation')
  // The booking leaves the list but stays open with the result.
  await shown(admin, 'No bookings here right now.')
  await admin
    .getByRole('list', { name: 'Timeline' })
    .getByText(/cancelled the booking/)
    .waitFor()
  await click(admin, 'Home')
  await shown(admin, 'Nothing needs action now.')

  // The food is bought, the first rider cannot continue, and the second rider takes over.
  const next = await send()
  const step = (page, action, data = {}) => post(page, 'requests/' + next.id + '/' + action, data)
  await step(rider, 'accept')
  const { proposal } = await step(rider, 'propose', {
    items: [{ name: 'Burgers', qty: 2, price: 21000, from: 0 }],
  })
  await step(buyer, 'approve', { proposalId: proposal.id })
  // After the agreement the rider may have paid, so the admin must confirm it before cancelling.
  await review()
  await ask('Changed my mind')
  await rider.reload()
  await shown(rider, /If you already paid, record the purchase now/)
  await admin.reload()
  await click(admin, 'Open ' + next.reference)
  await shown(admin, /may already have paid/)
  await shot(admin, 'admin-cancel-agreed')
  await click(admin, 'Approve cancellation')
  await click(admin, 'Rider already paid')
  await admin.getByText('The customer asked to cancel').waitFor({ state: 'detached' })
  await click(admin, 'Cancel request')
  const unpaid = admin
    .getByLabel(/I called Pilot Rider. They have not paid for the food/)
    .filter({ visible: true })
  assert(!(await unpaid.isChecked()), 'Confirmed without the admin')
  await click(admin, 'Back')
  // Moving the booking asks the same, and does nothing without the tick.
  await admin.getByText('Change rider').click()
  await admin.getByRole('combobox', { name: 'New rider' }).selectOption({ label: 'Second Rider' })
  await admin.getByLabel('Reason', { exact: true }).fill('Flat tire')
  await shown(admin, /If Pilot Rider already paid, do not move it yet/)
  await shot(admin, 'admin-change-agreed')
  await click(admin, 'Move booking')
  assert(!(await unpaid.isChecked()), 'Confirmed without the admin')
  await review()
  await shown(buyer, 'Your booking was not cancelled: The rider already paid for the food.')
  await step(rider, 'purchase', {
    prices: [21000],
    receipt: 'OR-1',
    photo: readFileSync('public/food/9.jpg').toString('base64'),
  })
  minutes(31)
  await admin.reload()
  await shown(admin, 'Booking is not moving')
  await shown(admin, /Waiting 31 minutes/)
  await click(admin, 'Open ' + next.reference)
  const warning = admin.locator('.warning', { hasText: 'Booking is not moving' })
  // This rider has no number, so the warning offers the customer.
  assert.match(await warning.getByRole('link', { name: 'Call customer' }).getAttribute('href'), /^tel:/)
  await warning.getByText('Change rider').click()
  await admin.getByRole('combobox', { name: 'New rider' }).selectOption({ label: 'Second Rider' })
  await admin.getByLabel('Reason', { exact: true }).fill('Flat tire')
  await admin.getByLabel(/The new rider has the food and paid Pilot Rider ₱420/).check()
  await shot(admin, 'admin-change-rider')
  await click(admin, 'Move booking')
  await admin.getByText(/moved the booking from Pilot Rider to Second Rider: Flat tire/).waitFor()

  // The customer refuses: the booking closes, the admin takes the food and repays the rider.
  await rider2.reload()
  await click(rider2, 'I am at the customer')
  await rider2.locator('summary', { hasText: 'Could not deliver' }).click()
  await rider2.getByRole('combobox', { name: 'What happened?' }).selectOption('refused')
  await rider2.getByLabel('Details for the admin').fill('Said it took too long')
  await rider2.getByLabel(/Photo of the food/).setInputFiles('public/food/9.jpg')
  await fits(rider2)
  await shot(rider2, 'rider-failed')
  await click(rider2, 'Close as failed')
  await click(rider2, 'Money')
  await rider2.getByText(/₱420 is repaid after the admin has the food/).waitFor()
  await review()
  await buyer.locator('.lineRow', { hasText: next.reference }).click()
  await shown(buyer, 'You were not charged.')
  await admin.reload()
  await shown(admin, 'Delivery failed')
  await click(admin, 'Open ' + next.reference)
  await shown(admin, 'Customer refused the order')
  await shot(admin, 'admin-failed')
  await click(admin, 'I have the food · Repay ₱420')
  await admin.getByText(/PASA-BUY has the food and repays/).waitFor()
  // Money owed to a rider is shown, but does not lower the total to remit.
  await click(admin, 'Home')
  await shown(admin, 'PASA-BUY owes this rider')
  await shown(admin, 'From 0 riders')
  await shot(admin, 'admin-owes')
  await click(admin, 'Record cash for Second Rider')
  await admin.locator('.bookingRow[aria-current="true"]', { hasText: 'Second Rider' }).waitFor()
  await shown(admin, 'PASA-BUY owes rider')
  await shot(admin, 'admin-repay')
  await admin.getByLabel('Cash paid to rider').fill('420')
  await click(admin, 'Record remittance')
  await shown(admin, 'All completed bookings are remitted.')
  await click(admin, 'Revenue')
  await shown(admin, 'Food repaid to riders for failed deliveries')
  // The rider's phone is dead after buying: the admin records the purchase and the delivery.
  const last = await send()
  const go = (page, action, data = {}) => post(page, 'requests/' + last.id + '/' + action, data)
  await go(rider, 'accept')
  const { proposal: list } = await go(rider, 'propose', {
    items: [{ name: 'Burgers', qty: 2, price: 21000, from: 0 }],
  })
  await go(buyer, 'approve', { proposalId: list.id })
  await admin.reload()
  await click(admin, 'Bookings')
  await click(admin, 'In progress 1')
  await admin.locator('.bookingRow').first().click()
  const record = async (step) => {
    await admin.getByText('Record the ' + step + ' for Pilot Rider').click()
    await admin.getByLabel('Why can the rider not record it?').fill('Phone is dead')
  }
  await record('purchase')
  const paid = admin.getByLabel(/Paid for each Burgers/)
  await admin.getByLabel('Receipt number').fill('no receipt')
  await paid.fill('211')
  await admin.getByLabel(/told me that they bought/).check()
  await click(admin, 'Save purchase')
  assert(!(await paid.evaluate((x) => x.validity.valid)), 'Accepted a price above the agreed one')
  await paid.fill('200')
  await shot(admin, 'admin-record-purchase')
  await admin.setViewportSize({ width: 320, height: 800 })
  await fits(admin)
  await shot(admin, 'admin-record-purchase-320')
  await click(admin, 'Save purchase')
  await record('delivery')
  await fits(admin)
  await admin.setViewportSize({ width: 1300, height: 900 })
  await admin.getByLabel(/Cash from customer/).fill('500')
  // Nothing is sent without the tick.
  await click(admin, 'Save delivery')
  await admin.getByLabel(/customer has the food and paid/).check()
  await shot(admin, 'admin-record-delivery')
  await click(admin, 'Save delivery')
  await admin
    .getByText(/recorded that Pilot Rider delivered and collected ₱445: Phone is dead/)
    .waitFor()
  await click(admin, 'List and money')
  await shown(admin, 'No photo of the receipt.')
  await shot(admin, 'admin-recorded')
  await rider.reload()
  await shown(rider, 'You are online')
  // The trial report agrees with the bookings of this check.
  await click(admin, 'Money')
  await click(admin, 'Trial report')
  const { requests: all } = await (await admin.request.get(url + '/api/state')).json()
  const having = (status) => String(all.filter((r) => r.status === status).length)
  const tile = (name) => admin.locator('.stats > div', { hasText: name }).locator('strong').innerText()
  assert.equal(await tile('Requests'), String(all.length))
  assert.equal(await tile('Completed'), having('completed'))
  assert.equal(await tile('Failed'), having('failed'))
  await shown(admin, 'Usual time from request to delivery')
  await shot(admin, 'admin-trial-report')
  await admin.getByLabel('Report period').selectOption('custom')
  await admin.getByLabel('From', { exact: true }).fill('2020-01-01')
  await admin.getByLabel('To', { exact: true }).fill('2020-01-02')
  await shown(admin, 'No deliveries yet')
  assert.equal(await tile('Requests'), '0')
  await admin.setViewportSize({ width: 320, height: 800 })
  await fits(admin)
  await shot(admin, 'admin-trial-report-320')
  for (const tab of [
    'Home',
    'Bookings',
    'Cancelled or failed',
    'Money',
    'Revenue',
    'Trial report',
    'Settings',
    'Fees',
  ]) {
    await click(admin, tab)
    await fits(admin)
  }
  assert.deepEqual(errors, [])
  console.log(
    'Incidents passed: no rider, cancel request, rider change, failed delivery, repayment and a dead phone'
  )
} finally {
  await browser?.close()
  await app.close()
  rmSync(dir, { recursive: true, force: true })
}
