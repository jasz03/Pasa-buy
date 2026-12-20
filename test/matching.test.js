import { test } from 'node:test'
import assert from 'node:assert/strict'
import menu from '../server/menu.json' with { type: 'json' }
import { match } from '../src/match.js'
test('one request with quantities returns complete shops first and records misses', () => {
  const { groups, missing } = match('2 chicken burgers, 1 iced coffee\n3 fries, tacos', menu)
  assert.equal(groups[0].shop, 'Bun & Co.')
  assert.equal(groups[0].coverage, 3)
  assert.equal(groups[0].items.find((i) => i.id === 'item1').qty, 2)
  assert.equal(groups[0].items.find((i) => i.id === 'item5').qty, 3)
  assert.deepEqual(missing, ['tacos'])
})
test('size and multiple options do not overstate coverage', () => {
  const { groups } = match('1 large pepperoni pizza', menu)
  assert.deepEqual(
    groups.map((g) => g.shop),
    ['Bun & Co.']
  )
  assert.equal(match('burger', menu).groups[0].coverage, 1)
})
