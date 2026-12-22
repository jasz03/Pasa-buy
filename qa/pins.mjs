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
const app = await buildApp({ dbPath: join(dir, 'qa.sqlite'), now: () => time })
let browser
try {
  const url = await app.listen({ port: 0, host: '127.0.0.1' })
  browser = await chromium.launch({ channel: process.env.BROWSER || 'chrome' })
  const page = await browser.newPage({ viewport: { width: 390, height: 850 } })
  page.setDefaultTimeout(5000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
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
  const dialog = page.getByRole('dialog', { name: 'Set delivery location' })
  const confirm = dialog.getByRole('button', { name: 'Confirm location' })
  const place = async (coordinates) => {
    await dialog.getByLabel('Coordinates').fill(coordinates)
    await dialog.getByRole('button', { name: 'Locate', exact: true }).click()
  }
  const breakdown = (scope, text) => scope.locator('.breakdown').getByText(text).first().waitFor()

  await page.getByLabel('Your shopping request').fill('2 Burgers')
  await click('Set delivery location')
  await dialog.locator('summary').click()
  await place('8.0445, 126.063')
  await breakdown(dialog, 'Trento delivery · Day')
  await breakdown(dialog, '₱45')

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
  await dialog.getByLabel('Service area').selectOption('Centro Cuevas')
  await breakdown(dialog, 'Centro Cuevas delivery · Day')

  await place('8.0445, 126.063')
  await breakdown(dialog, 'Trento delivery · Day')
  await dialog.getByLabel('Street address or landmark').fill('Near the market')
  if (process.env.QA_SHOTS) await page.screenshot({ path: join(process.env.QA_SHOTS, 'pin.png') })
  await confirm.click()
  const summary = page.locator('.locationSummary')
  await breakdown(summary, 'Trento delivery · Day')
  await breakdown(summary, '₱45')

  // The night rate starts while the page still shows the day rate.
  time += 60000
  await click('Send Shopping Request')
  await page.getByText('The delivery fee is now ₱60 (Night rate). Check it, then send again.').waitFor()
  await breakdown(summary, 'Trento delivery · Night')
  const requests = async () => (await (await page.request.get(url + '/api/state')).json()).requests
  assert.equal((await requests()).length, 0, 'Sent without showing the new fee')
  await click('Send Shopping Request')
  await page.getByRole('dialog', { name: 'My requests' }).waitFor()
  const [sent] = await requests()
  assert.deepEqual([sent.fee, sent.platform, sent.riderPay], [6000, 1500, 4500])
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Page overflows')
  assert.deepEqual(errors, [])
  console.log('Pins passed: inside, outside, overlap, Cuevas choice, breakdown and the 6 PM rate change')
} finally {
  await browser?.close()
  await app.close()
  rmSync(dir, { recursive: true, force: true })
}
