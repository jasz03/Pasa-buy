// Run with node qa/reports.mjs after npm run build. Problem reports, pausing, support contact and the offline page in Chrome.
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { chromium } from 'playwright'
import { buildApp } from '../server/app.js'

const dir = mkdtempSync(join(tmpdir(), 'pasa-reports-'))
const app = await buildApp({
  dbPath: join(dir, 'qa.sqlite'),
  now: () => Date.parse('2026-06-01T12:00+08:00'),
})
let browser
try {
  const url = await app.listen({ port: 0, host: '127.0.0.1' })
  browser = await chromium.launch({ channel: process.env.BROWSER || 'chrome' })
  const errors = []
  async function post(page, path, data, method = 'post') {
    const res = await page.request[method](url + '/api/' + path, { data })
    assert.equal(res.status(), 200, path + ' ' + (await res.text()))
    return res.json()
  }
  async function open(width, path, data) {
    const page = await (await browser.newContext({ viewport: { width, height: 850 } })).newPage()
    page.setDefaultTimeout(9000)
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
  const shown = (page, text) => page.getByText(text).filter({ visible: true }).first().waitFor()
  const fits = async (page) =>
    assert(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      'Page overflows'
    )
  const shot = async (page, name) => {
    if (process.env.QA_SHOTS)
      await page.screenshot({ path: join(process.env.QA_SHOTS, name + '.png'), fullPage: true })
  }

  const [admin, rider, buyer] = await Promise.all([
    staff('admin', 1300),
    staff('rider', 390),
    open(390, 'register', {
      name: 'Ana Buyer',
      email: 'ana@example.test',
      phone: '09123456789',
      password: randomUUID(),
    }),
  ])
  await post(rider, 'online', { online: true }, 'put')

  // Pause with a message and a support contact.
  await click(admin, 'Settings')
  await admin.getByLabel('Pause new requests now').check()
  await admin.getByLabel('Message to customers (optional)').fill('Heavy rain. We open again later.')
  await admin.getByLabel('Phone number').fill('0917 000 0009')
  await admin.getByLabel('Messenger link').fill('https://m.me/pasabuy.test')
  await click(admin, 'Save service')
  await shown(admin, 'Customers cannot send requests now: Heavy rain. We open again later. Saved.')
  await shot(admin, 'reports-service')
  await buyer.reload()
  await shown(buyer, 'Heavy rain. We open again later.')
  assert(await buyer.getByRole('button', { name: 'Closed for new requests' }).isDisabled())
  assert.equal(
    await buyer.getByRole('link', { name: 'Call 0917 000 0009' }).first().getAttribute('href'),
    'tel:09170000009'
  )
  await shot(buyer, 'reports-paused')
  await fits(buyer)
  await admin.getByLabel('Pause new requests now').uncheck()
  await click(admin, 'Save service')
  await shown(admin, 'Open for new requests. Saved.')

  // A delivered booking with a missing item.
  const quote = await post(buyer, 'request-quotes', {
    store: { name: 'Minute Burger', pin: { lat: 8.0461, lng: 126.0622 }, address: 'Highway' },
    area: 'Trento',
    address: 'Purok 3 blue gate',
    phone: '09123456789',
    pin: { lat: 8.0445, lng: 126.063 },
  })
  const { id } = await post(buyer, 'requests', { quoteId: quote.id, requestText: '2 Burgers' })
  const step = (page, action, data = {}) => post(page, 'requests/' + id + '/' + action, data)
  await step(rider, 'accept')
  const { proposal } = await step(rider, 'propose', {
    items: [{ name: 'Burgers', qty: 2, price: 10000, from: 0 }],
  })
  await step(buyer, 'approve', { proposalId: proposal.id })
  await step(rider, 'purchase', {
    prices: [10000],
    receipt: 'OR-1',
    photo: Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1]).toString('base64'),
  })
  await step(rider, 'deliver', { cash: 50000 })
  await buyer.reload()
  const requests = () =>
    buyer
      .locator('.bottomNav')
      .getByRole('button', { name: /My requests/ })
      .click()
  await requests()
  await buyer.locator('.requestRecord > summary').click()
  await buyer.getByText('Report a problem', { exact: true }).click()
  await buyer.getByLabel('What is the problem?').selectOption('missing')
  await buyer.getByLabel('What happened?').fill('Only one <b>burger</b> in the bag')
  await click(buyer, 'Send report')
  await shown(buyer, 'Missing item · Waiting for an answer')
  await shot(buyer, 'reports-customer')
  await fits(buyer)

  await admin.reload()
  await shown(admin, 'Customer reported a problem')
  await admin.getByRole('button', { name: /^Open PB-/ }).click()
  await admin.locator('article:focus').getByText('Missing item').first().waitFor()
  await admin.getByText(/reported a problem: Missing item/).waitFor()
  await shown(admin, 'Only one <b>burger</b> in the bag')
  await admin.getByLabel('Private notes').fill('Store confirmed it')
  await click(admin, 'Save notes')
  await shown(admin, 'Notes saved.')
  await click(admin, 'List and money')
  await admin.getByAltText(/^Receipt photo/).waitFor()
  await admin.getByLabel('Answer to the customer').fill('Sorry. We gave back one burger.')
  await admin.getByLabel(/Money given back/).fill('100')
  await shot(admin, 'reports-admin')
  await click(admin, 'Send answer and close')
  await admin.getByText(/Given back ₱100/).waitFor()
  await click(admin, 'Problems 0')
  await admin.getByText(/Money given back, all time: ₱100/).waitFor()
  await rider.reload()
  await shown(rider, 'Rider dashboard')
  assert.doesNotMatch(await rider.content(), /burger<\/b> in the bag|gave back/)

  await buyer.reload()
  await requests()
  await buyer.getByText('Problem answered').waitFor()
  await buyer.locator('.requestRecord > summary').click()
  await shown(buyer, 'Sorry. We gave back one burger.')
  await shown(buyer, 'Money given back: ₱100')
  await admin.setViewportSize({ width: 320, height: 700 })
  await fits(admin)
  await click(admin, 'Settings')
  await fits(admin)

  // Pause in the header keeps the opening hours and the contact.
  const service = async () => (await (await admin.request.get(url + '/api/state')).json()).service
  const before = await service()
  await click(admin, 'Pause')
  await admin.getByLabel('Message to customers (optional)').fill('Flood on the highway.')
  await click(admin, 'Pause new requests')
  await shown(admin, 'Paused')
  // The open form follows, so saving it does not open the service again.
  assert(await admin.getByLabel('Pause new requests now').isChecked())
  await shot(admin, 'admin-paused')
  await fits(admin)
  assert.deepEqual(await service(), {
    ...before,
    paused: true,
    message: 'Flood on the highway.',
    closed: 'Flood on the highway.',
  })
  await click(admin, 'Open again')
  await click(admin, 'Accept new requests')
  await admin.getByRole('button', { name: 'Pause', exact: true }).waitFor()
  assert.equal((await service()).paused, false)

  // The server stops: an open page and a page opened later both show the contact.
  await buyer.reload()
  await buyer.waitForFunction(() => navigator.serviceWorker.controller)
  await buyer.waitForFunction(() => caches.match('/support'))
  await app.close()
  // An idle page checks every 30 seconds, or at once when the signal returns.
  await buyer.evaluate(() => dispatchEvent(new Event('online')))
  await shown(buyer, 'Connection lost. Retrying…')
  await buyer.locator('.warning').getByRole('link', { name: 'Call 0917 000 0009' }).waitFor()
  await buyer.reload()
  await shown(buyer, 'PasaBuy cannot be reached')
  await buyer.getByRole('link', { name: 'Call 0917 000 0009' }).waitFor()
  assert.equal(
    await buyer.getByRole('link', { name: 'Message us on Messenger' }).getAttribute('href'),
    'https://m.me/pasabuy.test'
  )
  await shot(buyer, 'reports-server-down')
  assert.deepEqual(errors, [])
  console.log('Reports, pause, support contact and the offline page passed')
} finally {
  await browser?.close()
  await app.close()
  rmSync(dir, { recursive: true, force: true })
}
