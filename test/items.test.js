import test from 'node:test';
import assert from 'node:assert/strict';
import { blankItem, mergeItems, parseRequestText } from '../shared/requests.js';

const type = (rows, text) => mergeItems(rows, parseRequestText(text).items);
// Applies the text one character at a time, as a customer types it.
const typed = (rows, text, from = '') => {
  for (let i = from.length + 1; i <= text.length; i++) rows = type(rows, text.slice(0, i));
  return rows;
};
const brief = rows => rows.filter(r => !r.hidden).map(r => [Number(r.qty), r.name]);
const change = (rows, i, edits) => rows.map((r, j) => j === i
  ? { ...r, ...edits, touched: Object.keys(edits).filter(k => ['name', 'qty'].includes(k)) } : r);

test('quantities are read before or after the item name', () => {
  const read = text => parseRequestText(text).items.map(i => [i.qty, i.name]);
  assert.deepEqual(read('Minute burger black perper 2pcs\n1 drink'), [[2, 'Minute burger black perper'], [1, 'drink']]);
  assert.deepEqual(read('2pcs burger\nburger 3 pcs.\nburger x4\nburger 5x\nburger (6pcs)\n2x fries\n3 pieces of pie'),
    [[2, 'burger'], [3, 'burger'], [4, 'burger'], [5, 'burger'], [6, 'burger'], [2, 'fries'], [3, 'pie']]);
  assert.deepEqual(read('1 bucket 8pcs\neggs 100pcs\n7 Up x2\nCoke 1.5L\n0 sugar coke\nCoke 0pcs'),
    [[1, 'bucket 8pcs'], [1, 'eggs 100pcs'], [2, '7 Up'], [1, 'Coke 1.5L'], [1, '0 sugar coke'], [1, 'Coke 0pcs']]);
});

test('the reported bug: a second line fills the blank item, even after an edit', () => {
  let rows = typed([], 'Minute burger black perper 2pcs');
  rows = [...change(rows, 0, { qty: 2 }), blankItem()];
  rows = typed(rows, 'Minute burger black perper 2pcs\n1 drink', 'Minute burger black perper 2pcs');
  assert.deepEqual(brief(rows), [[2, 'Minute burger black perper'], [1, 'drink']]);
});

test('typing keeps manual edits, optional details, added rows and removed rows', () => {
  const start = '2 burgers\n1 fries\n1 coke';
  let rows = typed([], start);
  rows = change(rows, 0, { qty: 5, brand: 'Angus' });
  rows = change(rows, 1, { name: 'Curly fries' });
  rows = [...rows, { ...blankItem(), name: 'Napkins', touched: ['name'] }];
  rows[2] = { ...rows[2], hidden: true };
  rows = typed(rows, start + '\n3 pies', start);
  assert.deepEqual(brief(rows), [[5, 'burgers'], [1, 'Curly fries'], [3, 'pies'], [1, 'Napkins']]);
  // Correcting a line keeps its details; inserting above does not shift them.
  rows = type(rows, '1 rice\n2 cheese burgers\n1 fries\n1 coke\n3 pies');
  assert.deepEqual(brief(rows), [[1, 'rice'], [5, 'cheese burgers'], [1, 'Curly fries'], [3, 'pies'], [1, 'Napkins']]);
  assert.equal(rows.find(r => r.name === 'cheese burgers').brand, 'Angus');
  // Deleting text removes untouched rows and keeps the ones worked on.
  rows = type(rows, '');
  assert.deepEqual(brief(rows), [[5, 'cheese burgers'], [1, 'Curly fries'], [1, 'Napkins']]);
});

test('details never move to a different product when the text is replaced', () => {
  const rows = type([{ ...typed([], '1 burger')[0], brand: 'Angus' }], '1 toothpaste');
  assert.deepEqual(brief(rows).sort(), [[1, 'burger'], [1, 'toothpaste']]);
  assert.equal(rows.find(r => r.name === 'toothpaste').brand, '');
});
