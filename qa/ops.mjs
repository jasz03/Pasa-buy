// Run with node qa/ops.mjs on a machine with Chrome. Uses an isolated API and ephemeral Vite server.
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { chromium } from 'playwright'
import { createServer } from 'vite'
import { buildApp } from '../server/app.js'

const dir = mkdtempSync(join(tmpdir(), 'pasa-ops-'))
let time = Date.parse('2026-06-01T00:00Z')
const app = await buildApp({ dbPath: join(dir, 'ops.sqlite'), now: () => time })
let browser, vite
try {
  const base = await app.listen({ port: 0, host: '127.0.0.1' })
  vite = await createServer({
    server: { host: '127.0.0.1', port: 0, proxy: { '/api': { target: base, changeOrigin: false } } },
    cacheDir: join(dir, 'vite'),
  })
  await vite.listen()
  const url = vite.resolvedUrls.local[0]
  browser = await chromium.launch({ channel: process.env.BROWSER || 'chrome' })
  const accounts = readFileSync(join(dir, 'accounts.txt'), 'utf8').trim().split('\n')
  const errors = []
  async function login(role, width) {
    const page = await browser.newPage({ viewport: { width, height: 900 } })
    page.setDefaultTimeout(6000)
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('console', (m) => /Content Security Policy/.test(m.text()) && errors.push(m.text()))
    const [email, password] = accounts.find((line) => line.startsWith(role + '@')).split(' ')
    const response = await page.request.post(url + 'api/login', { data: { email, password, role } })
    assert.equal(response.status(), 200)
    await page.goto(url)
    return page
  }
  const click = (page, name) => page.getByRole('button', { name, exact: true }).click()
  const fill = (page, name, value) => page.getByLabel(name).fill(value)
  const shown = (page, txt) => page.getByText(txt, { exact: true }).first().waitFor()
  const capture = async (page, name) => {
    if (process.env.OPS_SHOTS)
      await page.screenshot({ path: join(process.env.OPS_SHOTS, name + '.png') })
  }
  const fits = async (page) =>
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  const admin = await login('admin', 1340)
  const rider = await login('rider', 375)
  await rider.request.put(url + 'api/online', { data: { online: true } })
  await Promise.all([
    shown(admin, 'Today'),
    rider.getByRole('heading', { name: 'Waiting for a request' }).waitFor(),
  ])
  await click(admin, 'Settings')
  await click(admin, 'Fees')
  await fill(admin, 'Platform share', '20')
  await click(admin, 'Save fees')
  await shown(admin, 'Fees saved.')
  const customer = await browser.newContext()
  async function post(path, data) {
    const res = await customer.request.post(url + 'api/' + path, { data })
    const result = await res.json()
    assert.equal(res.status(), 200, result.error)
    return result
  }
  await post('register', {
    name: 'Pilot Buyer',
    email: 'pilot@example.org',
    phone: '09000000000',
    password: randomUUID(),
  })
  const quote = await post('quotes', {
    area: 'Trento',
    address: 'Pilot landmark',
    phone: '09000000000',
    pin: { lat: 8.0445, lng: 126.063 },
    items: [{ id: 'item1', qty: 2 }],
  })
  const { id } = await post('orders', { quoteId: quote.id })
  await rider.reload()
  await shown(rider, '₱36')
  await fits(rider)
  await click(rider, 'Claim order')
  await click(rider, 'Arrive at shop')
  await fill(rider, 'Unit price', '95.50')
  await click(rider, 'Request approval')
  await shown(rider, 'Awaiting approval')
  const pending = (await (await customer.request.get(url + 'api/state')).json()).orders[0]
  assert.equal(pending.proposed[0].price, 9550)
  await post('orders/' + id + '/approve', { proposalId: pending.proposalId })
  time += 1801000
  await rider.reload()
  await click(rider, 'Request wait fee')
  await shown(rider, 'Wait fee pending')
  await admin.reload()
  await click(admin, '1 old menu order still open')
  await click(admin, 'Confirm wait fee')
  await shown(admin, 'Long Waiting Time')
  await rider.reload()
  await fill(rider, 'Receipt reference', 'Shop-142')
  await click(rider, 'Record purchase')
  await fill(rider, 'Cash received', '300')
  await shown(rider, '₱49')
  await capture(rider, 'rider-cash')
  await fits(rider)
  await click(admin, 'Money')
  await click(admin, 'Revenue')
  await shown(admin, '₱0')
  await click(rider, 'Complete delivery')
  await shown(rider, '₱48')
  await admin.reload()
  await click(admin, 'Money')
  await click(admin, 'Revenue')
  for (const amount of ['₱251', '₱191', '₱60', '₱48', '₱12']) await shown(admin, amount)
  const downloaded = admin.waitForEvent('download')
  await click(admin, 'Export CSV')
  assert(
    readFileSync(await (await downloaded).path(), 'utf8').includes(
      id + ',2026-06-01,251.00,191.00,60.00,48.00,12.00'
    )
  )
  await admin.getByLabel('Report period').selectOption('custom')
  await admin.getByLabel('From', { exact: true }).fill('')
  assert(
    await admin.getByRole('button', { name: 'Export CSV' }).isDisabled(),
    'Incomplete range exported prior orders'
  )
  await admin.getByLabel('From', { exact: true }).fill('2026-05-20')
  await admin.getByLabel('To', { exact: true }).fill('2026-05-31')
  await shown(admin, 'No matching orders.')
  await fits(admin)
  await capture(admin, 'admin-report')
  await admin.setViewportSize({ width: 360, height: 800 })
  for (const tab of ['Revenue', 'Settings', 'Fees', 'Old menu', 'People', 'Riders', 'Customers']) {
    await click(admin, tab)
    await fits(admin)
    await capture(admin, 'admin-' + tab)
  }
  await click(admin, 'Riders')
  await fill(admin, 'Rider name', 'Ana Rider')
  await admin.getByLabel('Mobile number', { exact: true }).fill('09170000003')
  await fill(admin, 'Email', 'ana@example.org')
  await fill(admin, 'Password', randomUUID())
  await click(admin, 'Create rider')
  await shown(admin, 'Ana Rider')
  await click(admin, 'Settings')
  await click(admin, 'Old menu')
  await admin.evaluate(() => Object.defineProperty(crypto, 'randomUUID', { value: undefined }))
  await click(admin, 'Add item')
  await fill(admin, 'Item name', 'Soufflé')
  await fill(admin, 'Shop name', 'Test kitchen')
  await fill(admin, 'Price (₱)', '51.95')
  await click(admin, 'Save item')
  await shown(admin, 'Soufflé')
  const readMenu = async () => (await (await customer.request.get(url + 'api/state')).json()).menu
  assert.equal((await readMenu()).find((i) => i.name === 'Soufflé').price, 5195)
  await click(admin, 'Edit Soufflé')
  await admin.getByLabel('Available for orders').uncheck()
  await click(admin, 'Save item')
  await shown(admin, 'Sold out')
  assert.equal((await readMenu()).find((i) => i.name === 'Soufflé').available, false)
  await click(admin, 'Edit Soufflé')
  admin.once('dialog', (d) => d.accept())
  await click(admin, 'Delete item')
  await admin.getByText('Soufflé', { exact: true }).waitFor({ state: 'detached' })
  assert(!(await readMenu()).some((i) => i.name === 'Soufflé'))
  const next = await post('quotes', {
    area: 'Trento',
    address: 'Second landmark',
    phone: '09000000000',
    pin: { lat: 8.0445, lng: 126.063 },
    items: [{ id: 'item1', qty: 1 }],
  })
  await post('orders', { quoteId: next.id })
  await admin.reload()
  await click(admin, 'Settings')
  await click(admin, 'Old orders')
  admin.once('dialog', (d) => d.accept())
  await click(admin, 'Add big volume')
  await shown(admin, 'Big Volume')
  await fits(admin)
  admin.once('dialog', (d) => d.accept())
  await click(admin, 'Cancel order')
  await shown(admin, 'No orders here right now.')
  await click(admin, 'Money')
  await click(admin, 'Revenue')
  await shown(admin, '₱251')
  assert.deepEqual(errors, [])
  console.log(
    'Staff dashboards passed • approvals, fees, COD, change, revenue allocation and mobile layout'
  )
} finally {
  await browser?.close()
  await vite?.close()
  await app.close()
  rmSync(dir, { recursive: true, force: true })
}
