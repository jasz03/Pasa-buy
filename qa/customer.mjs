import { chromium } from 'playwright'
import assert from 'node:assert/strict'
const baseURL = process.env.URL || 'http://127.0.0.1:3100'
const browser = await chromium.launch({ channel: process.env.BROWSER || 'chrome' })
const page = await browser.newPage({ baseURL, viewport: { width: 390, height: 844 } })
page.setDefaultTimeout(12000)
const click = (name, scope = page) => scope.getByRole('button', { name, exact: true }).first().click()
const sample = [
  'Please buy the following:',
  '- 2 Chicken Burgers',
  '- 3 Iced Coffees',
  '',
  'Please make sure the drinks have less sugar.',
].join('\n')
async function pinStore() {
  await click('Set store location')
  await page.locator('dialog .leaflet-container').click({ position: { x: 120, y: 90 } })
  await page.getByLabel('Store name').fill('Bun & Co.')
  await click('Use this store')
  await page.locator('.lineRow').getByText('Bun & Co.', { exact: true }).waitFor()
}
try {
  await page.goto('/')
  await click('Log in')
  await click('New to PasaBuy? Create an account')
  await page.getByLabel('Full name').fill('Sample Customer')
  await page.getByLabel('Mobile number').fill('09123456789')
  await page.getByLabel('Email address').fill('qa-' + Date.now() + '@example.com')
  await page.getByLabel('Password').fill('OnlyForTesting2026')
  await click('Create customer account')
  // On phones, Log out is under Account in the bottom navigation.
  await click('Account')
  await page
    .getByRole('dialog', { name: 'Account' })
    .getByRole('button', { name: 'Log out', exact: true })
    .waitFor()
  await click('Close')

  // The main button names the next missing step.
  const main = page.locator('.sendBar button')
  assert.equal(await main.innerText(), 'Choose the store')
  await click('Write your list')
  await page.getByLabel('Your shopping request').fill(sample)
  assert.equal(await page.getByLabel('Item 1 name').inputValue(), 'Chicken Burgers')
  assert.equal(await page.getByLabel('Item 1 quantity').inputValue(), '2')
  assert.equal(await page.getByLabel('Item 2 name').inputValue(), 'Iced Coffees')
  assert.equal(await page.getByLabel('Item 2 quantity').inputValue(), '3')
  await page.locator('.itemRow summary').first().click()
  await page.getByLabel('Item 1 preferred store').fill('Bun & Co.')
  await page.getByLabel('Item 1 alternative').fill('Chicken sandwich')
  await page.getByLabel('Item 1 size').fill('Regular')
  assert.match(await page.getByLabel('Other instructions (optional)').inputValue(), /less sugar/)
  // The buttons change the amount in the list, never the typed text.
  await click('More of item 1')
  assert.equal(await page.getByLabel('Item 1 quantity').inputValue(), '3')
  await click('Fewer of item 1')
  await click('Done')
  await page.getByText('2 Chicken Burgers, 3 Iced Coffees').waitFor()

  await pinStore()
  assert.equal(await main.innerText(), 'Set your address')
  await click('Set delivery location')
  const map = page.locator('.leaflet-container')
  await map.click({ position: { x: 148, y: 133 } })
  await page.getByLabel('Street address or landmark').fill('Test address near the market')
  assert.equal(await page.getByLabel('Contact number').inputValue(), '09123456789')
  await click('Use this address')
  await page.locator('.lineRow').getByText('Test address near the market').waitFor()
  for (const width of [320, 768, 1300, 390]) {
    await page.setViewportSize({ width, height: 844 })
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'At ' + width)
  }

  await click('Send request')
  await page.getByRole('heading', { name: 'Finding a rider' }).waitFor()
  const state = await (await page.request.get('/api/state')).json()
  assert.equal(state.requests.length, 1)
  const [request] = state.requests
  assert.equal(request.status, 'open')
  assert.match(request.reference, /^PB-\d{8}-[2-9A-HJ-NP-Z]{4}$/)
  assert.equal(request.request.text, sample)
  assert.equal(request.request.instructions, 'Please make sure the drinks have less sugar.')
  assert.equal(request.request.items.length, 2)
  assert.equal(request.request.items[0].name, 'Chicken Burgers')
  assert.equal(request.request.items[0].qty, 2)
  assert.equal(request.request.items[0].store, 'Bun & Co.')
  assert.equal(request.request.items[0].alternatives, 'Chicken sandwich')
  assert.equal(request.request.items[0].size, 'Regular')
  assert.equal(request.request.items[1].name, 'Iced Coffees')
  assert.equal(request.request.items[1].qty, 3)
  assert.equal(request.area, 'Trento')
  assert.equal(request.store.name, 'Bun & Co.')
  assert.equal(request.phone, '09123456789')
  assert.equal(request.address, 'Test address near the market')
  assert.equal(request.food, null)
  assert.equal(request.purchase, null)
  assert.equal(request.fee, request.base + request.extras.reduce((sum, x) => sum + x.amount, 0))
  assert.ok([4500, 6000].includes(request.fee), 'Trento delivery fee should be day or night rate')
  await page.getByRole('article', { name: 'Request ' + request.reference }).waitFor()
  await page.screenshot({ path: '.superpowers/sdd/pilot/requests.png' })

  await click('Cancel request')
  await page.getByRole('heading', { name: 'Cancelled' }).waitFor()
  const cancelled = (await (await page.request.get('/api/state')).json()).requests[0]
  assert.equal(cancelled.status, 'cancelled')

  await click('Home')
  await pinStore()
  await click('Write your list')
  await page.getByLabel('Your shopping request').fill('1 Large Fries')
  assert.equal(await page.getByLabel('Item 1 name').inputValue(), 'Large Fries')
  await click('Done')
  await click('Send request')
  await page.getByRole('heading', { name: 'Finding a rider' }).waitFor()
  const after = (await (await page.request.get('/api/state')).json()).requests
  assert.equal(after.length, 2)
  assert.equal(after[0].status, 'open')
  assert.notEqual(after[0].reference, after[1].reference)
  assert.equal(after[0].request.text, '1 Large Fries')
  console.log(
    'Customer mobile signup, free-form request, structured items, map, request history and cancellation passed.'
  )
} catch (e) {
  console.error((await page.locator('body').innerText()).slice(-800))
  throw e
} finally {
  await browser.close()
}
