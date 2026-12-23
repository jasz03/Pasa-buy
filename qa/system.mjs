// Run with node qa/system.mjs after npm run build. Backup warning, server errors and security headers.
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright'
import { buildApp } from '../server/app.js'

const dir = mkdtempSync(join(tmpdir(), 'pasa-system-'))
const drive = join(dir, 'drive')
const app = await buildApp({
  dbPath: join(dir, 'qa.sqlite'),
  backup: { dir: join(dir, 'daily'), copyDir: join(drive, 'copies'), keyFile: join(dir, 'key.txt') },
  maps: {
    address: async () => {
      throw new Error('Test failure')
    },
  },
})
let browser
try {
  const url = await app.listen({ port: 0, host: '127.0.0.1' })
  browser = await chromium.launch({ channel: process.env.BROWSER || 'chrome' })
  const page = await browser.newPage({ viewport: { width: 1340, height: 900 } })
  page.setDefaultTimeout(6000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => /Content Security Policy/.test(m.text()) && errors.push(m.text()))
  const [email, password] = readFileSync(join(dir, 'accounts.txt'), 'utf8')
    .split('\n')
    .find((line) => line.startsWith('admin@'))
    .split(' ')
  await page.request.post(url + '/api/login', { data: { email, password, role: 'admin' } })
  await page.request.post(url + '/api/address', { data: { lat: 8.04, lng: 126.06 } })
  await page.goto(url)
  await page.getByText('The second backup copy failed').waitFor()
  await page.getByText('Server errors in the last 24 hours (1)').click()
  await page.getByText('Test failure').waitFor()
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT })
  // Every screen, including the map, must load under the security headers.
  for (const tab of [
    'Bookings',
    'Money',
    'Revenue',
    'People',
    'Customers',
    'Settings',
    'Fees',
    'Zones',
    'Alerts',
    'Old orders',
    'Old menu',
  ]) {
    await page.getByRole('button', { name: tab, exact: true }).click()
    if (tab === 'Zones') await page.locator('.leaflet-tile-loaded').first().waitFor()
  }
  await page.setViewportSize({ width: 375, height: 800 })
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))

  // Another site must not be able to show the app inside a frame.
  const other = await browser.newPage()
  await other.setContent(`<iframe src="${url}"></iframe>`)
  await other.waitForTimeout(500)
  assert.equal(await other.frames()[1].locator('#root').count(), 0)
  assert.deepEqual(errors, [])
  console.log('Backup warning, server errors, every admin screen under the security headers passed')
} finally {
  await browser?.close()
  await app.close()
  rmSync(dir, { recursive: true, force: true })
}
