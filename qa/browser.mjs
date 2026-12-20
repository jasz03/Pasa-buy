// Exercise the real storefront against a local test database.
import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import fs from 'node:fs'
const browser = await chromium.launch({ channel: process.env.BROWSER || 'chrome' })
try {
  for (const width of [1440, 390]) {
    const page = await browser.newPage({ viewport: { width, height: 940 } })
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    await page.goto(process.env.URL || 'http://127.0.0.1:3100')
    await page.getByText('Crispy Chicken Burger', { exact: true }).first().waitFor({ timeout: 5000 })
    await page.screenshot({ path: '.superpowers/sdd/pilot/store-' + width + '.png' })
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    await page.getByRole('searchbox').fill('2 chicken burgers, 1 iced coffee')
    await page.getByRole('searchbox').press('Enter')
    await page
      .getByText(/Iced Coffee/)
      .first()
      .waitFor({ timeout: 2500 })
    await page.getByLabel('Add Crispy Chicken Burger', { exact: true }).first().click()
    await page.getByLabel('Set delivery pin').first().click()
    await page.locator('.leaflet-container').click({ position: { x: 158, y: 130 } })
    await page.getByText('Trento', { exact: true }).first().waitFor({ timeout: 5000 })
    if (process.env.LIVE_TILES) {
      await page.waitForFunction(
        () =>
          [...document.querySelectorAll('.leaflet-tile')].length > 0 &&
          [...document.querySelectorAll('.leaflet-tile')].every((i) => i.complete && i.naturalWidth > 0),
        null,
        { timeout: 18000 }
      )
      await page.waitForTimeout(400)
    }
    await page.screenshot({ path: '.superpowers/sdd/pilot/map-' + width + '.png' })
    assert.deepEqual(errors, [])
    await page.close()
  }
  console.log('Desktop and phone search, list and map passed')
} finally {
  await browser.close()
}
