// Run with node qa/menu.mjs after npm run build. Menu photos and the customer's changed list in Chrome.
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { chromium } from 'playwright'
import { buildApp } from '../server/app.js'

const dir = mkdtempSync(join(tmpdir(), 'pasa-menu-'))
const app = await buildApp({
  dbPath: join(dir, 'qa.sqlite'),
  now: () => Date.parse('2026-06-01T12:00+08:00') + Math.round(performance.now()),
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
    const context = await browser.newContext({ viewport: { width, height: 780 }, hasTouch: width < 700 })
    const page = await context.newPage()
    page.setDefaultTimeout(9000)
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('console', (m) => /Content Security Policy/.test(m.text()) && errors.push(m.text()))
    await post(page, path, data)
    await page.goto(url)
    return page
  }
  const accounts = readFileSync(join(dir, 'accounts.txt'), 'utf8')
  const staff = (role, width) =>
    open(width, 'login', {
      role,
      email: role + '@pasabuy.local',
      password: accounts.match(new RegExp('^' + role + '\\S* (\\S+)', 'm'))[1],
    })
  const button = (page, name) => page.getByRole('button', { name, exact: true }).first()
  const click = (page, name) => button(page, name).click()
  const shown = (page, text) => page.getByText(text).filter({ visible: true }).first().waitFor()
  const shot = async (page, name) => {
    if (process.env.QA_SHOTS) await page.screenshot({ path: join(process.env.QA_SHOTS, name + '.png') })
  }
  const fits = async (page) => {
    const size = page.viewportSize()
    for (const width of [size.width, 320]) {
      await page.setViewportSize({ ...size, width })
      assert(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
        'Page overflows at ' + width
      )
    }
    await page.setViewportSize(size)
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
  await rider.request.put(url + '/api/online', { data: { online: true } })
  const quote = await post(buyer, 'request-quotes', {
    store: { name: 'Minute Burger', pin: { lat: 8.0461, lng: 126.0622 }, address: 'Highway' },
    area: 'Trento',
    address: 'Purok 3 blue gate',
    phone: '09123456789',
    pin: { lat: 8.0445, lng: 126.063 },
  })
  const { id } = await post(buyer, 'requests', { quoteId: quote.id, requestText: '2 Burgers\n1 Fries' })
  const state = async () => (await (await buyer.request.get(url + '/api/state')).json()).requests[0]
  await post(rider, 'requests/' + id + '/accept', {})
  await rider.reload()

  // A large picture is made small enough on the phone. A failed photo stays with a Retry button.
  const picture = await rider.evaluate(async () => {
    const canvas = document.createElement('canvas')
    Object.assign(canvas, { width: 3000, height: 4000 })
    const ctx = canvas.getContext('2d')
    ctx.fillStyle = '#fffbe8'
    ctx.fillRect(0, 0, 3000, 4000)
    ctx.fillStyle = '#222'
    ctx.font = '120px sans-serif'
    for (let i = 0; i < 20; i++)
      ctx.fillText('Item ' + (i + 1) + ' ........ ' + (i * 7 + 45), 250, 300 + i * 180)
    return canvas.toDataURL('image/jpeg', 0.95).split(',')[1]
  })
  const file = { name: 'menu.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(picture, 'base64') }
  await rider.route('**/menu-photo', (route) => route.abort())
  await rider.getByLabel('Photo of menu').setInputFiles(file)
  await shown(rider, 'Sending photo…')
  await shown(rider, /Not sent/)
  await rider.getByRole('button', { name: 'Retry' }).scrollIntoViewIfNeeded()
  await shot(rider, 'menu-rider-retry')
  await fits(rider)
  assert.deepEqual((await state()).menuPhotos, [])
  await rider.unroute('**/menu-photo')
  let sentSize = 0
  rider.on('request', (r) => {
    if (r.url().endsWith('/menu-photo')) sentSize = r.postData().length
  })
  await click(rider, 'Retry')
  await rider.getByRole('button', { name: 'Open menu photo 1 of 1' }).waitFor()
  assert(sentSize > 10000 && sentSize < 401000, 'Photo size ' + sentSize)
  await rider.getByLabel('From gallery').setInputFiles([file, { ...file, name: 'two.jpg' }])
  await rider.getByRole('button', { name: 'Open menu photo 3 of 3' }).waitFor()
  await click(rider, 'Chat')
  await rider
    .getByRole('log')
    .getByRole('button', { name: /Open menu photo/ })
    .nth(2)
    .waitFor()
  await shot(rider, 'menu-rider-chat')
  await fits(rider)
  await click(rider, 'Close')
  await rider.getByLabel('Line 1 price').fill('180')

  // The customer zooms in, then changes a copy of the list with the photo beside it.
  await buyer.reload()
  await buyer
    .getByRole('button', { name: /^My requests/ })
    .filter({ visible: true })
    .click()
  await shown(buyer, 'Photos of the store’s menu')
  await shot(buyer, 'menu-customer')
  await fits(buyer)
  await click(buyer, 'Open menu photo 2 of 3')
  const image = buyer.getByAltText('Menu photo 2')
  await buyer.waitForFunction(() => document.querySelector('.photoBox img')?.naturalWidth > 0)
  assert.equal(await image.evaluate((x) => Math.max(x.naturalWidth, x.naturalHeight)), 1600)
  const before = (await image.boundingBox()).width
  await click(buyer, 'Zoom in')
  await click(buyer, 'Zoom in')
  assert((await image.boundingBox()).width > before * 2, 'Photo did not zoom')
  assert(
    await buyer.locator('.photoBox').evaluate((x) => x.scrollLeft > 0 && x.scrollWidth > x.clientWidth)
  )
  await shot(buyer, 'menu-zoom')
  await fits(buyer)
  await click(buyer, 'Close')
  await click(buyer, 'Change my list')
  assert(await button(buyer, 'Send to rider').isDisabled())
  await click(buyer, 'More of item 1')
  await click(buyer, 'Remove item 2')
  await click(buyer, 'Add another item')
  await buyer.getByLabel('Item 2 name').fill('Halo-halo')
  // Looking at a photo again keeps the changes.
  await buyer
    .getByRole('dialog', { name: 'Change my list' })
    .getByRole('button', { name: /photo 1 of 3/ })
    .click()
  await buyer
    .getByRole('dialog', { name: 'Menu photo 1 of 3' })
    .getByRole('button', { name: 'Close' })
    .click()
  assert.equal(await buyer.getByLabel('Item 2 name').inputValue(), 'Halo-halo')
  await shot(buyer, 'menu-change')
  await fits(buyer)
  await click(buyer, 'Send to rider')
  await shown(buyer, /You sent a changed list/)

  // The rider sees the new list. The price of the same item was not lost.
  await shown(rider, /The customer changed the list/)
  assert.equal(await rider.getByLabel('Line 1 price').inputValue(), '180')
  await shown(rider, '3 × Burgers')
  assert.equal((await state()).request.text, '2 Burgers\n1 Fries')
  await rider.getByLabel('Line 2 price').fill('95')
  await shot(rider, 'menu-rider-list')
  await fits(rider)
  await click(rider, 'Send list for approval')
  await shown(buyer, 'Is this list correct?')
  await shown(buyer, 'Added by customer')
  assert.equal(await buyer.getByText('Not included').count(), 0)
  await click(buyer, 'Yes, buy this list')
  await shown(buyer, 'Your rider is buying')

  // Changed after the agreement: the rider is told to stop, and says that the food is paid.
  async function change(name) {
    await click(buyer, 'Change my list')
    await shown(buyer, /Your rider may be buying now/)
    await click(buyer, 'Add another item')
    await buyer.getByLabel('Item 3 name').fill(name)
    await click(buyer, 'Send to rider')
    await shown(buyer, /You asked to change the list to this/)
  }
  await change('Iced tea')
  await shown(rider, 'Do not buy yet')
  await shot(rider, 'menu-rider-stop')
  await fits(rider)
  assert.equal(await rider.getByRole('button', { name: 'Save purchase' }).count(), 0)
  await admin.reload()
  await click(admin, 'Bookings')
  await click(admin, 'In progress 1')
  await admin.locator('.bookingRow').first().click()
  await click(admin, 'List and money')
  await shown(admin, 'Customer wants to change the agreed list. The rider must answer.')
  await click(admin, 'Chat')
  await admin
    .getByRole('button', { name: /Open menu photo/ })
    .first()
    .click()
  await admin.waitForFunction(() => document.querySelector('.photoBox img')?.naturalWidth > 0)
  await shot(admin, 'menu-admin')
  await click(admin, 'Close')
  await click(rider, 'Not paid. Use the new list')
  await rider.getByRole('heading', { name: 'Agree on the list' }).waitFor()
  await rider.getByLabel('Line 3 price').fill('50')
  await click(rider, 'Send list for approval')
  await click(buyer, 'Yes, buy this list')
  await shown(buyer, 'Your rider is buying')
  await change('Pizza')
  await click(rider, 'Already paid. Keep the agreed list')
  await shown(buyer, /Your rider already paid for the food/)
  assert.equal(await buyer.getByRole('button', { name: 'Change my list' }).count(), 0)
  await rider.getByRole('heading', { name: 'Do not buy yet' }).waitFor({ state: 'detached' })
  assert.equal((await state()).agreed.items.length, 3)
  assert.deepEqual(errors, [])
  console.log('Menu photos passed: compress, retry, zoom, changed list, stop warning, paid and not paid')
} finally {
  await browser?.close()
  await app.close()
  rmSync(dir, { recursive: true, force: true })
}
