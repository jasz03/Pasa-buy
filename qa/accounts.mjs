import { chromium } from 'playwright'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
const baseURL = process.env.URL || 'http://127.0.0.1:3100'
const root = '.superpowers/sdd/pilot/'
const accounts = Object.fromEntries(
  readFileSync(root + 'qa-db/accounts.txt', 'utf8')
    .trim()
    .split(/\r?\n/)
    .map((x) => x.split(' '))
)
const browser = await chromium.launch({ channel: process.env.BROWSER || 'chrome' })
try {
  for (const role of ['admin', 'rider']) {
    const page = await browser.newPage({
      baseURL,
      viewport: { width: role === 'admin' ? 1400 : 390, height: 900 },
    })
    page.setDefaultTimeout(6000)
    const click = (name) => page.getByRole('button', { name, exact: true }).first().click()
    await page.goto('/')
    await click('Log in')
    await click(new RegExp('^' + role + '$', 'i'))
    const email = role + '@pasabuy.local'
    await page.getByLabel('Email address').fill(email)
    await page.getByLabel('Password').fill(accounts[email])
    await click('Log in as ' + role)
    await page
      .getByRole('heading', { name: role === 'admin' ? 'Today' : /You are (on|off)line/ })
      .waitFor()
    await page.screenshot({ path: root + role + '.png' })
    if (role === 'admin') {
      await click('Settings')
      await click('Zones')
      const map = page.locator('.leaflet-container')
      await map.waitFor()
      await page.locator('select').selectOption({ label: 'Isdaon' })
      for (const [x, y] of [
        [70, 50],
        [150, 50],
        [150, 120],
        [70, 120],
      ])
        await map.click({ position: { x, y } })
      await click('Save boundary')
      await page.getByText('Saved Isdaon boundary settings.').waitFor()
      const { zones } = await (await page.request.get('/api/zones')).json()
      assert.equal(zones.find((z) => z.area === 'Isdaon').points.length, 4)
      await click('Clear')
      await click('Remove custom boundary')
      await page
        .waitForResponse((r) => r.url().endsWith('/api/zones') && r.request().method() === 'PUT', {
          timeout: 1000,
        })
        .catch(() => {})
      assert(!(await (await page.request.get('/api/zones')).json()).zones.length)
    }
    if (role !== 'customer') await click('Account')
    await click('Log out')
    await page.getByRole('button', { name: 'Log in', exact: true }).waitFor()
    assert.equal((await (await page.request.get('/api/state')).json()).user, null)
    await page.close()
  }
  console.log('Both staff login screens, logout and drawing a custom area passed')
} finally {
  await browser.close()
}
