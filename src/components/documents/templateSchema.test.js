// node --test src/components/documents/templateSchema.test.js
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { normalizeColumns, normalizeSchema } from './templateSchema.js'

test('string columns get positional keys, matching how the document form reads them', () => {
  assert.deepEqual(normalizeColumns(['الصنف', 'الكمية']), [
    { key: 'col_0', label: 'الصنف' },
    { key: 'col_1', label: 'الكمية' },
  ])
})

test('object columns keep their key and fill a missing label', () => {
  assert.deepEqual(normalizeColumns([{ key: 'qty', label: 'الكمية' }, { key: 'price' }, {}]), [
    { key: 'qty', label: 'الكمية' },
    { key: 'price', label: 'price' },
    { key: 'col_2', label: 'عمود 3' },
  ])
})

test('only table fields are touched, and a missing schema is empty', () => {
  const text = { key: 'a', type: 'text', label: 'أ', required: true }
  const table = { key: 'b', type: 'table', label: 'ب', columns: ['س'] }
  assert.deepEqual(normalizeSchema([text, table]), [
    text,
    { ...table, columns: [{ key: 'col_0', label: 'س' }] },
  ])
  assert.deepEqual(normalizeSchema(undefined), [])
  assert.equal(normalizeSchema([text])[0], text)
})
