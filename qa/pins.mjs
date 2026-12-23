// Delivery pin and fee display in Chrome, with a controlled clock. Isolated database; needs a build.
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { chromium } from 'playwright'
import { buildApp } from '../server/app.js'

const dir = mkdtempSync(join(tmpdir(), 'pasa-pins-qa-'))
let time = Date.parse('2026-06-01T17:59+08:00')
// Stand-in address service: no outside requests. South of 8.03 it knows nothing.
const geocode = async ({ lat, lng }) =>
  lat < 8.03
    ? {
        name: '',
        address: '',
        problem: 'The free daily address limit is reached. Please type the address.',
      }
    : lng > 126.0625
      ? { name: '', address: 'Purok 3, Trento' }
      : { name: 'Minute Burger', address: 'National Highway, Trento' }
const app = await buildApp({
  dbPath: join(dir, 'qa.sqlite'),
  now: () => time,
  maps: { address: geocode },
})
let browser
try {
  const url = await app.listen({ port: 0, host: '127.0.0.1' })
  browser = await chromium.launch({ channel: process.env.BROWSER || 'chrome' })
  const page = await browser.newPage({ viewport: { width: 390, height: 850 } })
  page.setDefaultTimeout(5000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => /Content Security Policy/.test(m.text()) && errors.push(m.text()))
  await page.request.post(url + '/api/register', {
    data: {
      name: 'Pin Tester',
      email: 'pin@example.test',
      phone: '09123456789',
      password: randomUUID(),
    },
  })
  await page.goto(url)
  const click = (name) => page.getByRole('button', { name, exact: true }).first().click()
  const dialog = page.getByRole('dialog', { name: 'Deliver to' })
  const confirm = dialog.getByRole('button', { name: 'Use this address' })
  const place = async (coordinates) => {
    await dialog.getByLabel('Coordinates').fill(coordinates)
    await dialog.getByRole('button', { name: 'Locate', exact: true }).click()
  }
  const breakdown = (scope, text) => scope.locator('.breakdown').getByText(text).first().waitFor()

  // Reported bug: text, then an edit and a blank row, then a second line.
  await click('Write your list')
  const text = page.getByLabel('Your shopping request')
  await text.pressSequentially('Minute burger black perper 2pcs')
  const value = (label) => page.getByLabel(label).inputValue()
  assert.deepEqual(
    [await value('Item 1 quantity'), await value('Item 1 name')],
    ['2', 'Minute burger black perper']
  )
  await page.getByLabel('Item 1 quantity').fill('3')
  await click('Add another item')
  await text.press('End')
  await text.pressSequentially('\n1 drink')
  assert.deepEqual(
    [await value('Item 1 quantity'), await value('Item 2 quantity'), await value('Item 2 name')],
    ['3', '1', 'drink']
  )
  assert.equal(await page.locator('.itemRow').count(), 2)
  await click('Done')

  await click('Set store location')
  const shop = page.getByRole('dialog', { name: 'Buy from' })
  await shop.locator('summary').click()
  // A store in Davao City is refused before anything is sent.
  await shop.getByLabel('Coordinates').fill('7.0731, 125.6128')
  await shop.getByRole('button', { name: 'Locate', exact: true }).click()
  await shop
    .getByText(/The store must be within 10 km of Trento Poblacion/)
    .filter({ visible: true })
    .first()
    .waitFor()
  assert(await shop.getByRole('button', { name: 'Use this store' }).isDisabled(), 'Far store accepted')
  if (process.env.QA_SHOTS)
    await page.screenshot({ path: join(process.env.QA_SHOTS, 'store-too-far.png') })
  await shop.getByLabel('Coordinates').fill('8.0461, 126.0622')
  await shop.getByRole('button', { name: 'Locate', exact: true }).click()
  const filled = async (scope, label, expected) => {
    for (let i = 0; i < 30 && (await scope.getByLabel(label).inputValue()) !== expected; i++)
      await page.waitForTimeout(100)
    assert.equal(await scope.getByLabel(label).inputValue(), expected)
  }
  await filled(shop, 'Store name', 'Minute Burger')
  await shop.getByLabel('Store name').fill('Minute Burger <b>Highway</b>')

  // Full-screen map: fills the window, moves the pin, and Escape closes only the map.
  const coordinates = await shop.locator('summary').innerText()
  const big = shop.locator('.mapBox.expanded')
  await shop.getByRole('button', { name: 'Expand map' }).click()
  const box = await big.boundingBox()
  assert.deepEqual([box.x, box.y, box.width, box.height], [0, 0, 390, 850])
  await big.getByText('Minute Burger <b>Highway</b>').waitFor()
  await big.locator('.leaflet-container').click({ position: { x: 200, y: 500 } })
  if (process.env.QA_SHOTS)
    await page.screenshot({ path: join(process.env.QA_SHOTS, 'map-expanded.png') })
  await page.keyboard.press('Escape')
  await big.waitFor({ state: 'detached' })
  assert(await shop.isVisible(), 'Escape closed the dialog with the map')
  assert.notEqual(await shop.locator('summary').innerText(), coordinates, 'Pin did not move')
  assert.equal(await value('Store name'), 'Minute Burger <b>Highway</b>')
  await shop.getByRole('button', { name: 'Expand map' }).click()
  await big.getByRole('button', { name: 'Done' }).click()
  await big.waitFor({ state: 'detached' })
  await shop.getByLabel('Coordinates').fill('8.0461, 126.0622')
  await shop.getByRole('button', { name: 'Locate', exact: true }).click()
  await shop.getByRole('button', { name: 'Use this store' }).click()

  await click('Set delivery location')
  await dialog.locator('summary').click()
  await place('8.0445, 126.063')
  await breakdown(dialog, 'Trento delivery · Day')
  await breakdown(dialog, '₱45')
  const address = 'Street address or landmark'
  await filled(dialog, address, 'Purok 3, Trento')

  await place('14.5995, 120.9842')
  await dialog.getByText(/outside the delivery areas/).waitFor()
  assert(await confirm.isDisabled(), 'Outside pin accepted')
  assert.equal(await dialog.locator('.breakdown').count(), 0, 'Outside pin kept the earlier fee')
  await place('7.957, 126.061')
  await dialog.getByText(/two delivery areas overlap/).waitFor()
  assert(await confirm.isDisabled(), 'Overlap pin accepted')

  await place('8.015, 126.1')
  await dialog.getByLabel('Service area').waitFor()
  assert(await confirm.isDisabled(), 'Cuevas accepted without choosing the subarea')
  await dialog.getByText('The free daily address limit is reached. Please type the address.').waitFor()
  assert.equal(await dialog.getByLabel(address).inputValue(), '', 'Old address kept for a new pin')
  await dialog.getByLabel(address).fill('My own words')
  await dialog.getByLabel('Service area').selectOption('Centro Cuevas')
  await breakdown(dialog, 'Centro Cuevas delivery · Day')

  await place('8.0445, 126.063')
  await breakdown(dialog, 'Trento delivery · Day')
  // Typed text stays; the found address is only offered.
  await dialog.getByText('Use the address at this pin: “Purok 3, Trento”').waitFor()
  assert.equal(await dialog.getByLabel(address).inputValue(), 'My own words')
  await dialog.getByText('Use the address at this pin: “Purok 3, Trento”').click()
  assert.equal(await dialog.getByLabel(address).inputValue(), 'Purok 3, Trento')
  await dialog.getByLabel(address).fill('Near the market')
  if (process.env.QA_SHOTS) await page.screenshot({ path: join(process.env.QA_SHOTS, 'pin.png') })
  await confirm.click()
  const fee = page.locator('.feeNow')
  await fee.getByText('Day rate').waitFor()
  await fee.getByText('₱45').waitFor()

  await click('See both pins on the map')
  await page
    .locator('.leaflet-tooltip')
    .getByText('Store: Minute Burger <b>Highway</b>', { exact: true })
    .waitFor()
  await page.locator('.leaflet-tooltip').getByText('Deliver: Near the market', { exact: true }).waitFor()
  if (process.env.QA_SHOTS) await page.screenshot({ path: join(process.env.QA_SHOTS, 'both-pins.png') })
  await click('Close')

  // The night rate starts while the page still shows the day rate.
  time += 60000
  await click('Send request')
  await page.getByText('The delivery fee is now ₱60 (Night rate). Check it, then send again.').waitFor()
  await fee.getByText('Night rate').waitFor()
  const requests = async () => (await (await page.request.get(url + '/api/state')).json()).requests
  assert.equal((await requests()).length, 0, 'Sent without showing the new fee')
  await click('Send request')
  await page.getByRole('heading', { name: 'Finding a rider' }).waitFor()
  const [sent] = await requests()
  assert.deepEqual([sent.fee, sent.platform, sent.riderPay], [6000, 1500, 4500])
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Page overflows')
  assert.deepEqual(errors, [])
  console.log(
    'Items, store pin and address fill passed. Pins passed: inside, outside, overlap, Cuevas choice, breakdown and the 6 PM rate change'
  )
} finally {
  await browser?.close()
  await app.close()
  rmSync(dir, { recursive: true, force: true })
}
