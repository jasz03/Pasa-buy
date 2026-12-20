import { chromium } from 'playwright'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
const baseURL = 'http://127.0.0.1:3100'
const staff = Object.fromEntries(
  readFileSync('.superpowers/sdd/pilot/qa-db/accounts.txt', 'utf8')
    .trim()
    .split(/\r?\n/)
    .map((x) => x.split(' '))
)
const browser = await chromium.launch({ channel: process.env.BROWSER || 'chrome' })
const page = await browser.newPage({ baseURL, viewport: { width: 390, height: 844 } })
page.setDefaultTimeout(12000)
const login = async (role) => {
  const context = await browser.newContext({ baseURL })
  const email = role + '@pasabuy.local'
  const call = async (path, data) => {
    const r = await context.request.fetch('/api/' + path, { method: data ? 'POST' : 'GET', data })
    assert(r.ok(), path + ' ' + r.status())
    return r.json()
  }
  await call('login', { role, email, password: staff[email] })
  return call
}
const click = (name, scope = page) => scope.getByRole('button', { name, exact: true }).first().click()
try {
  const rider = await login('rider'),
    admin = await login('admin')
  const before = await admin('revenue')
  await page.goto('/')
  await click('Log in')
  await click('New to PasaBuy? Create an account')
  await page.getByLabel('Full name').fill('Sample Customer')
  await page.getByLabel('Mobile number').fill('09123456789')
  await page.getByLabel('Email address').fill('qa-' + Date.now() + '@example.com')
  await page.getByLabel('Password').fill('OnlyForTesting2026')
  await click('Create customer account')
  await page.getByLabel('Log out').waitFor()
  await click('Add Crispy Chicken Burger')
  await click('Set delivery pin')
  const map = page.locator('.leaflet-container')
  await map.click({ position: { x: 148, y: 133 } })
  await page.getByLabel('Street address or landmark').fill('Test address near the market')
  await click('Confirm location')
  await click('Checkout', page.getByRole('dialog'))
  await click('Get delivery quote')
  await page.getByRole('button', { name: /Place order/ }).click()
  await page.getByText('Finding a rider').waitFor()
  const {
    orders: [order],
  } = await (await page.request.get('/api/state')).json()
  assert.equal(order.food, 9000)
  const act = (a, b = {}) => rider('orders/' + order.id + '/' + a, b)
  await act('claim')
  await act('arrive')
  await act('purchase', { prices: [9600], receipt: 'Proposed' })
  await click('Approve prices')
  await page.getByText(/Rider at the restaurant/).waitFor()
  const bought = await act('purchase', { prices: [9600], receipt: 'TEST-001' })
  const paid = await act('deliver', { cash: 20000 })
  assert.equal(paid.change, 20000 - bought.total)
  await page.getByText(/Delivered ·/).waitFor()
  await page.screenshot({ path: '.superpowers/sdd/pilot/receipt.png' })
  const [receipt] = await Promise.all([
    page.waitForEvent('download', { timeout: 3500 }),
    click('Save receipt'),
  ])
  const text = readFileSync(await receipt.path(), 'utf8')
  assert(text.includes('Crispy Chicken Burger') && text.includes('TEST-001') && text.includes('Trento'))
  await click('Close')
  await click('Set delivery pin')
  await click('Use last delivery address')
  await page.getByText('Trento', { exact: true }).first().waitFor()
  assert.equal(
    await page.getByLabel('Street address or landmark').inputValue(),
    'Test address near the market'
  )
  const after = await admin('revenue')
  assert.equal(after.count, before.count + 1)
  assert.equal(after.food - before.food, 9600)
  assert.equal(after.total - before.total, 9600 + order.fee)
  assert.equal(after.platform - before.platform, paid.platform)
  console.log(
    'Customer mobile signup, order, price approval, completed receipt and dashboard reconciliation passed.'
  )
} catch (e) {
  console.error((await page.locator('body').innerText()).slice(-650))
  throw e
} finally {
  await browser.close()
}
