// Run with node qa/people.mjs after npm run build. Riders, customers, password reset and calling in Chrome.
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { chromium } from 'playwright'
import { buildApp } from '../server/app.js'

const dir = mkdtempSync(join(tmpdir(), 'pasa-people-'))
let time = Date.parse('2026-06-01T10:00+08:00')
const app = await buildApp({ dbPath: join(dir, 'qa.sqlite'), now: () => time })
let browser
try {
  const url = await app.listen({ port: 0, host: '127.0.0.1' })
  browser = await chromium.launch({ channel: process.env.BROWSER || 'chrome' })
  const errors = []
  async function open(width) {
    const page = await (await browser.newContext({ viewport: { width, height: 850 } })).newPage()
    page.setDefaultTimeout(6000)
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('console', (m) => /Content Security Policy/.test(m.text()) && errors.push(m.text()))
    await page.goto(url)
    return page
  }
  async function post(page, path, data) {
    const res = await page.request.post(url + '/api/' + path, { data })
    assert.equal(res.status(), 200, path + ' ' + (await res.text()))
    return res.json()
  }
  const click = (page, name) => page.getByRole('button', { name, exact: true }).first().click()
  const shown = (page, text) => page.getByText(text).first().waitFor()
  const fits = async (page) =>
    assert(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      'Page overflows'
    )
  const shot = async (page, name) => {
    if (process.env.QA_SHOTS) await page.screenshot({ path: join(process.env.QA_SHOTS, name + '.png') })
  }
  const adminPassword = readFileSync(join(dir, 'accounts.txt'), 'utf8').match(/^admin\S* (\S+)/m)[1]
  const admin = await open(1300)
  await post(admin, 'login', { role: 'admin', email: 'admin@pasabuy.local', password: adminPassword })
  await admin.reload()

  // Add a rider with a number, then change it.
  const kai = { role: 'rider', email: 'kai@example.test', password: randomUUID() }
  await click(admin, 'People')
  await admin.getByLabel('Rider name').fill('Kai Rider')
  await admin.getByLabel('Mobile number', { exact: true }).fill('09170000001')
  await admin.getByLabel('Email address').fill(kai.email)
  await admin.getByLabel('Password').fill(kai.password)
  await click(admin, 'Create rider')
  const card = admin.getByRole('article', { name: 'Kai Rider' })
  await card.getByText('Change number').click()
  await card.getByLabel('New mobile number').fill('09170000002')
  await card.getByRole('button', { name: 'Save number' }).click()
  await card.getByRole('link', { name: '09170000002' }).waitFor()

  // The customer can call the rider once the request is accepted.
  const ana = { email: 'ana@example.test', password: randomUUID() }
  const buyer = await open(390)
  await post(buyer, 'register', { ...ana, name: 'Ana Buyer', phone: '09123456789' })
  const quote = await post(buyer, 'request-quotes', {
    store: { name: 'Minute Burger', pin: { lat: 8.0461, lng: 126.0622 }, address: 'Highway' },
    area: 'Trento',
    address: 'Purok 3 blue gate',
    phone: '09123456789',
    pin: { lat: 8.0445, lng: 126.063 },
  })
  const { id } = await post(buyer, 'requests', { quoteId: quote.id, requestText: '2 Burgers' })
  const rider = await open(390)
  await post(rider, 'login', kai)
  await rider.request.put(url + '/api/online', { data: { online: true } })
  await post(rider, 'requests/' + id + '/accept', {})
  await buyer.reload()
  await buyer
    .getByRole('button', { name: /^My requests/ })
    .filter({ visible: true })
    .click()
  const call = buyer.getByRole('link', { name: /Call Kai Rider/ })
  assert.equal(await call.getAttribute('href'), 'tel:09170000002')
  await shot(buyer, 'customer-call')
  await fits(buyer)

  // A rider with an active booking cannot be suspended; afterwards the rider is logged out.
  const suspend = async () => {
    await card.getByRole('button', { name: 'Suspend', exact: true }).click()
    await card.getByLabel('Reason, for admins only').fill('Lost phone')
    await card.getByRole('button', { name: 'Suspend Kai Rider' }).click()
  }
  await suspend()
  await card.getByText('This rider has an active booking.').waitFor()
  await post(admin, 'requests/' + id + '/cancel', { reason: 'Test' })
  await card.getByRole('button', { name: 'Suspend Kai Rider' }).click()
  await card.getByText('Suspended').waitFor()
  await shot(admin, 'admin-riders')
  await rider.reload()
  await click(rider, 'Log in')
  await click(rider, 'rider')
  await rider.getByLabel('Email address').fill(kai.email)
  await rider.getByLabel('Password').fill(kai.password)
  await click(rider, 'Log in as rider')
  await shown(rider, 'This rider account is suspended.')
  await card.getByRole('button', { name: 'Reactivate' }).click()
  await card.getByText('Suspended').waitFor({ state: 'detached' })
  await click(rider, 'Log in as rider')
  await rider.getByRole('heading', { name: /You are (on|off)line/ }).waitFor()

  // Rider history hides the customer a day later.
  time += 25 * 3600000
  await rider.reload()
  await click(rider, 'History')
  await rider.locator('summary', { hasText: 'Cancelled' }).click()
  await shown(rider, 'Customer details are hidden')
  assert(!(await rider.content()).includes('Purok 3 blue gate'))
  await click(rider, 'Account')
  await shot(rider, 'rider-account')
  await fits(rider)
  await click(rider, 'Log out on all devices')
  await rider.getByRole('button', { name: 'Log in', exact: true }).first().waitFor()

  // Find, block and unblock a customer, then help them with a forgotten password.
  await post(admin, 'login', { role: 'admin', email: 'admin@pasabuy.local', password: adminPassword })
  await admin.reload()
  await click(admin, 'People')
  await click(admin, 'Customers')
  await admin.getByLabel('Search name').fill('nobody')
  await shown(admin, 'No matching customers.')
  await admin.getByLabel('Search name').fill('0912 345')
  const person = admin.getByRole('article', { name: 'Ana Buyer' })
  await person.getByText('Bookings: 1').waitFor()
  const twin = await open(390)
  await post(twin, 'register', {
    name: 'Same Number',
    email: 'same@example.test',
    phone: '0912-345-6789',
    password: randomUUID(),
  })
  await person.getByRole('button', { name: 'Block', exact: true }).click()
  await person.getByLabel('Reason, for admins only').fill('Fake orders')
  await person.getByRole('button', { name: 'Block Ana Buyer' }).click()
  await person.getByText('Blocked', { exact: true }).waitFor()
  await buyer.reload()
  await shown(buyer, 'Your account cannot send new requests.')
  assert(await buyer.getByRole('button', { name: 'Send request' }).isDisabled())
  // Another account with the same number is stopped too, and the admin sees why.
  await admin
    .getByRole('article', { name: 'Same Number' })
    .getByText(/a blocked account has the same number/)
    .waitFor()
  await twin.reload()
  await shown(twin, 'Your account cannot send new requests.')
  await shot(admin, 'admin-same-number')
  await person.getByRole('button', { name: 'Unblock' }).click()
  await person.getByText('Blocked', { exact: true }).waitFor({ state: 'detached' })
  await person.getByRole('button', { name: 'Reset password' }).click()
  await person.getByRole('button', { name: 'I called. Create code' }).click()
  const code = await person.locator('.notice strong').innerText()
  await shot(admin, 'admin-customers')
  await admin.setViewportSize({ width: 360, height: 800 })
  await fits(admin)

  // The code ends the old session, and the new password works.
  const phone = await open(390)
  const next = randomUUID()
  await click(phone, 'Log in')
  await click(phone, 'Forgot password?')
  await phone.getByLabel('Email address').fill(ana.email)
  await phone.getByLabel('Code').fill(code.toLowerCase())
  await phone.getByLabel('New password').fill(next)
  await shot(phone, 'customer-reset')
  await click(phone, 'Change password')
  await shown(phone, 'Password changed.')
  await phone.getByLabel('Email address').fill(ana.email)
  await phone.getByLabel('Password').fill(next)
  await click(phone, 'Log in as customer')
  await phone.getByRole('dialog').waitFor({ state: 'detached' })
  assert.equal((await (await buyer.request.get(url + '/api/state')).json()).user, null)

  // The privacy notice is under Account and at sign-up.
  await click(phone, 'Account')
  await phone.getByText('Your privacy').click()
  await shown(phone, /We remove booking details and photos 90 days after/)
  await phone.keyboard.press('Escape')

  // Delete the customer for good. It needs the tick, and the number of a blocked account stays out.
  await admin.setViewportSize({ width: 1300, height: 900 })
  await post(
    admin,
    'users/' + (await (await phone.request.get(url + '/api/state')).json()).user.id + '/block',
    {
      reason: 'Fake orders',
    }
  )
  await person.getByRole('button', { name: 'Delete', exact: true }).click()
  await person.getByRole('button', { name: 'Delete account' }).click()
  await shot(admin, 'admin-delete')
  await person.getByLabel('Delete the account of Ana Buyer permanently').check()
  await person.getByRole('button', { name: 'Delete account' }).click()
  await person.waitFor({ state: 'detached' })
  await phone.reload()
  await click(phone, 'Log in')
  await click(phone, 'New to PasaBuy? Create an account')
  await phone.getByLabel('Full name').fill('Ana Again')
  await phone.getByLabel('Mobile number').fill('+63 912 345 6789')
  await phone.getByLabel('Email address').fill(ana.email)
  await phone.getByLabel('Password').fill(next)
  await shown(phone, 'We use them only to buy and deliver your orders and to solve problems.')
  await phone.getByRole('region', { name: 'Your privacy' }).scrollIntoViewIfNeeded()
  await shot(phone, 'customer-signup')
  await fits(phone)
  await click(phone, 'Create customer account')
  await shown(phone, /This phone number cannot be used/)
  await admin.reload()
  await click(admin, 'Bookings')
  await click(admin, 'Cancelled or failed')
  await admin.locator('.bookingRow').first().click()
  await shown(admin, 'Deleted customer')
  await shown(admin, 'Personal details and photos were removed.')
  assert.deepEqual(errors, [])
  console.log('People passed: rider number, call, suspend, hidden details, block and password reset')
} finally {
  await browser?.close()
  await app.close()
  rmSync(dir, { recursive: true, force: true })
}
