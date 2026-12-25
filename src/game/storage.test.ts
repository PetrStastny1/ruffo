import { test } from 'node:test'
import assert from 'node:assert/strict'
import { freshSave, parseSave } from './storage.ts'

test('a save survives the round trip', () => {
  const s = { ...freshSave(), shells: 42, stars: { 'coast-1': 7 }, owned: ['sailor', 'bow'], wearing: { hat: 'sailor', eyes: null, neck: null }, daily: { day: 20000, streak: 3 }, music: false, lang: 'cs' as const }
  assert.deepEqual(parseSave(JSON.stringify(s)), s)
})

test('damaged or foreign saves give a clean start or are cleaned', () => {
  for (const raw of [null, '', '{', 'null', '[]', '{"v":2,"shells":9}']) assert.deepEqual(parseSave(raw), freshSave())
  const s = parseSave(JSON.stringify({ v: 1, shells: -5, stars: { a: 'x', b: 9 }, owned: ['crown', 'gone', 3], wearing: { hat: 'sailor', eyes: 'crown' }, daily: 4, sound: 'yes' }))
  assert.equal(s.shells, 0)
  assert.deepEqual(s.stars, { b: 1 })
  assert.deepEqual(s.owned, ['crown'])
  assert.deepEqual(s.wearing, { hat: null, eyes: null, neck: null })
  assert.deepEqual(s.daily, { day: -1, streak: 0 })
  assert.equal(s.sound, true)
})
