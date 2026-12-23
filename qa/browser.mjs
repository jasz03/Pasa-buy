// Exercise the personal shopping request homepage against a local test database.
import { chromium } from 'playwright'
import assert from 'node:assert/strict'
const browser = await chromium.launch({ channel: process.env.BROWSER || 'chrome' })
const sample = [
  'Please buy the following:',
  '- 2 Chicken Burgers',
  '- 1 Large Pepperoni Pizza',
  '- 3 Iced Coffees',
  '- 1 Large Fries',
  '',
  'Please make sure the drinks have less sugar.',
].join('\n')
try {
  for (const width of [1440, 390]) {
    const page = await browser.newPage({ viewport: { width, height: 940 } })
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('console', (m) => /Content Security Policy/.test(m.text()) && errors.push(m.text()))
    await page.goto(process.env.URL || 'http://127.0.0.1:3100')
    await page.getByRole('heading', { name: 'What should we buy for you?' }).waitFor()
    assert.equal(await page.locator('.product').count(), 0, 'Old product cards must not render')
    assert.equal(await page.getByRole('button', { name: 'Add Crispy Chicken Burger' }).count(), 0)
    // A computer shows the list beside the pins; a phone opens it as a screen.
    if (width === 390) await page.getByRole('button', { name: 'Write your list' }).click()
    await page.getByLabel('Your shopping request').fill(sample)
    assert.equal(await page.getByLabel('Item 1 name').inputValue(), 'Chicken Burgers')
    assert.equal(await page.getByLabel('Item 1 quantity').inputValue(), '2')
    assert.equal(await page.getByLabel('Item 4 name').inputValue(), 'Large Fries')
    assert.match(await page.getByLabel('Other instructions (optional)').inputValue(), /less sugar/)
    await page.screenshot({ path: '.superpowers/sdd/pilot/store-' + width + '.png' })
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    if (width === 390) await page.getByRole('button', { name: 'Done' }).click()
    await page.getByRole('button', { name: 'Set store location' }).click()
    await page.locator('.leaflet-container').click({ position: { x: 120, y: 90 } })
    await page.getByLabel('Store name').fill('Minute Burger')
    await page.getByRole('button', { name: 'Use this store' }).click()
    await page.getByRole('button', { name: 'Set delivery location' }).click()
    const map = page.locator('.leaflet-container')
    await map.click({ position: { x: 158, y: 130 } })
    await page.getByLabel('Street address or landmark').fill('Near the market')
    await page.getByRole('button', { name: 'Use this address' }).click()
    await page.getByRole('button', { name: 'Change delivery location' }).getByText('Trento').waitFor()
    await page.getByRole('button', { name: 'See both pins on the map' }).click()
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
    await page.getByRole('button', { name: 'Close' }).click()
    await page.getByRole('button', { name: 'Send request' }).click()
    await page.getByRole('dialog', { name: 'Welcome to PasaBuy' }).waitFor()
    await page.getByRole('button', { name: 'Close' }).click()
    assert.deepEqual(errors, [])
    await page.close()
  }
  console.log('Desktop and phone shopping request form, parsed items and map passed')
} finally {
  await browser.close()
}
