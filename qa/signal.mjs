// Run with node qa/signal.mjs after npm run build. Lost replies, stalled requests, kept drafts and data use in Chrome.
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { chromium } from 'playwright'
import { buildApp } from '../server/app.js'

const dir = mkdtempSync(join(tmpdir(), 'pasa-signal-'))
const app = await buildApp({ dbPath: join(dir, 'qa.sqlite') })
let browser
try {
  const url = await app.listen({ port: 0, host: '127.0.0.1' })
  browser = await chromium.launch({ channel: process.env.BROWSER || 'chrome' })
  const errors = []
  async function open(path, data) {
    const page = await (await browser.newContext({ viewport: { width: 390, height: 850 } })).newPage()
    page.setDefaultTimeout(8000)
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('console', (m) => /Content Security Policy/.test(m.text()) && errors.push(m.text()))
    await post(page, path, data)
    return page
  }
  async function post(page, path, data) {
    const res = await page.request.post(url + '/api/' + path, { data })
    assert.equal(res.status(), 200, path + ' ' + (await res.text()))
    return res.json()
  }
  const state = async (page) => (await page.request.get(url + '/api/state')).json()
  const click = (page, name) => page.getByRole('button', { name, exact: true }).first().click()
  const shown = (page, text, timeout) => page.getByText(text).first().waitFor({ timeout })
  const shot = async (page, name) => {
    if (process.env.QA_SHOTS) await page.screenshot({ path: join(process.env.QA_SHOTS, name + '.png') })
  }
  // The server receives the action, but the phone never gets the reply. Returns how often it was sent.
  async function loseReplies(page, path, times) {
    const seen = { sent: 0 }
    await page.route('**/api/' + path, async (route) => {
      seen.sent++
      if (seen.sent > times) return route.continue()
      await route.fetch()
      await route.abort()
    })
    return seen
  }

  const buyer = await open('register', {
    name: 'Ana Buyer',
    email: 'ana@example.test',
    phone: '09123456789',
    password: randomUUID(),
  })
  // An unsent request as the app itself saves it, with both pins set.
  await buyer.goto(url)
  const pin = { lat: 8.0445, lng: 126.063 }
  const { estimate } = await post(buyer, 'locate', pin)
  const place = {
    shop: { name: 'Minute Burger', pin: { lat: 8.0461, lng: 126.0622 }, address: 'Highway' },
    loc: { pin, area: 'Trento', address: 'Purok 3 blue gate', notes: '', estimate },
  }
  await buyer.getByRole('heading', { name: 'What should we buy for you?' }).waitFor()
  await buyer.evaluate((place) => {
    const draft = JSON.parse(localStorage.getItem('pasabuy-draft'))
    localStorage.setItem('pasabuy-draft', JSON.stringify({ ...draft, ...place }))
  }, place)
  await buyer.reload()
  const text = buyer.getByLabel('Your shopping request')
  await click(buyer, 'Write your list')
  await text.fill('2 Chicken Burger\n1 Fries')
  await buyer.getByLabel('Item 1 name').fill('Chicken Burger spicy')
  await buyer.reload()
  await click(buyer, 'Change your list')
  assert.equal(await text.inputValue(), '2 Chicken Burger\n1 Fries')
  assert.equal(await buyer.getByLabel('Item 1 name').inputValue(), 'Chicken Burger spicy')
  await click(buyer, 'Done')
  await shown(buyer, 'Purok 3 blue gate')
  await shown(buyer, 'Minute Burger')

  // One lost reply: sent again by itself, one booking, and an empty form.
  const first = await loseReplies(buyer, 'requests', 1)
  await click(buyer, 'Send request')
  await shown(buyer, 'Weak signal. Sending again…')
  await shot(buyer, 'weak-signal')
  await buyer.getByRole('heading', { name: 'Finding a rider' }).waitFor()
  assert.equal(first.sent, 2)
  const [booking] = (await state(buyer)).requests
  assert.equal((await state(buyer)).requests.length, 1)
  await click(buyer, 'Home')
  await buyer.getByRole('button', { name: 'Write your list' }).waitFor()
  await buyer.unroute('**/api/requests')

  // A chat message without any reply stays in the box. Tapping again does not save it twice.
  const line = readFileSync(join(dir, 'accounts.txt'), 'utf8').match(/^(rider\S*) (\S+)/m)
  const rider = await open('login', { role: 'rider', email: line[1], password: line[2] })
  await rider.request.put(url + '/api/online', { data: { online: true } })
  await rider.goto(url)
  const accept = await loseReplies(rider, 'requests/*/accept', 1)
  await click(rider, 'See request')
  await click(rider, 'Accept request')
  await shown(rider, 'Agree on the list')
  assert.equal(accept.sent, 2)
  assert.equal(await rider.getByRole('alert').count(), 0)
  let posts = 0
  await click(rider, 'Chat')
  await rider.route('**/api/requests/*/messages', async (route) => {
    if (route.request().method() === 'GET') return route.continue()
    if (++posts > 3) return route.continue()
    await route.fetch()
    await route.abort()
  })
  await rider.getByLabel('Message').fill('On my way')
  await click(rider, 'Send')
  await shown(rider, 'No reply, so this may not be sent.', 12000)
  assert.equal(await rider.getByLabel('Message').inputValue(), 'On my way')
  await shot(rider, 'not-sent')
  await click(rider, 'Send')
  await rider.getByText('No reply, so this may not be sent.').waitFor({ state: 'detached' })
  const said = async () =>
    (await (await rider.request.get(url + '/api/requests/' + booking.id + '/messages')).json()).messages
  assert.equal((await said()).length, 1)
  // The same words typed again are a new message.
  await rider.getByLabel('Message').fill('On my way')
  await click(rider, 'Send')
  await rider.waitForFunction(() => document.querySelectorAll('.chatLog .message').length === 2)
  assert.equal((await said()).length, 2)

  // Unchanged updates cost almost nothing, and built files arrive compressed and are kept.
  const reload = buyer.waitForResponse(
    (r) => r.url().endsWith('.js') && r.url().includes('/assets/index')
  )
  await buyer.reload()
  const headers = await (await reload).allHeaders()
  assert.equal(headers['content-encoding'], 'br')
  assert.match(headers['cache-control'], /immutable/)
  await buyer.waitForResponse((r) => r.url().endsWith('/api/state') && r.status() === 304, {
    timeout: 16000,
  })

  // A request that hangs is given up after 12 seconds and sent again.
  let asks = 0
  await buyer.route('**/api/requests/*/ask-cancel', (route) => (++asks > 1 ? route.continue() : null))
  await buyer
    .getByRole('button', { name: /^My requests/ })
    .filter({ visible: true })
    .click()
  await click(buyer, 'Ask to cancel')
  await buyer.getByLabel('Why do you want to cancel?').fill('Too slow')
  await click(buyer, 'Send to admin')
  await shown(buyer, 'You asked to cancel.', 20000)
  assert.equal(asks, 2)

  // Logging out removes the saved address from a shared phone.
  await click(buyer, 'Account')
  await click(buyer, 'Log out')
  await buyer.getByRole('button', { name: 'Log in', exact: true }).first().waitFor()
  assert(!(await buyer.evaluate(() => localStorage.getItem('pasabuy-draft') ?? '')).includes('Purok'))
  assert.deepEqual(errors, [])
  console.log('Weak signal passed: kept draft, lost replies, no duplicates, timeout and data use')
} finally {
  await browser?.close()
  await app.close()
  rmSync(dir, { recursive: true, force: true })
}
