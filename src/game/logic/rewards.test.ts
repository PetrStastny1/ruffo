import { test } from 'node:test'
import assert from 'node:assert/strict'
import { bank, buy, chest, CHEST, dayNumber, freshProgress, ITEMS, nextItem, openChest, openLevels, SLOTS, starCount, statue, STATUE_STEPS, totalStars, wear } from './rewards.ts'
import { levels } from '../../content/levels.ts'

const ids = ['a', 'b', 'c']

test('a finished level pays its shells, keeps every star once earned and opens the next level', () => {
  const p = freshProgress()
  assert.equal(openLevels(p, ids), 1)
  assert.deepEqual(bank(p, 'a', 12, 1 | 4), { shells: 12, newStars: 5 })
  assert.equal(openLevels(p, ids), 2)
  assert.deepEqual(bank(p, 'a', 16, 1 | 2), { shells: 16, newStars: 2 })
  assert.equal(starCount(p.stars.a), 3, 'stars from different runs add up')
  assert.equal(p.shells, 28)
  assert.equal(totalStars(p, ids), 3)
  bank(p, 'b', 0, 1); bank(p, 'c', 0, 1)
  assert.equal(openLevels(p, ids), 3, 'never more than there are')
})

test('buying takes shells once, dresses Ruffo and never goes below zero', () => {
  const p = freshProgress()
  assert.equal(buy(p, 'sailor'), false)
  p.shells = 35
  assert.equal(buy(p, 'sailor'), true)
  assert.equal(p.shells, 5)
  assert.equal(p.wearing.hat, 'sailor')
  p.shells = 100
  assert.equal(buy(p, 'sailor'), false, 'not twice')
  assert.equal(buy(p, 'nonsense'), false)
  assert.equal(p.shells, 100)
})

test('one thing per slot; wearing it again takes it off; what is not owned stays in the shop', () => {
  const p = freshProgress()
  p.shells = 1000
  buy(p, 'sailor'); buy(p, 'captain'); buy(p, 'shades')
  assert.deepEqual(p.wearing, { hat: 'captain', eyes: 'shades', neck: null })
  assert.equal(wear(p, 'captain'), true)
  assert.equal(p.wearing.hat, null)
  assert.equal(wear(p, 'crown'), false)
})

test('the shop: sorted by price, unique ids, something in every slot, the first thing within two levels', () => {
  assert.deepEqual([...ITEMS].sort((a, b) => a.price - b.price), [...ITEMS])
  assert.equal(new Set(ITEMS.map((i) => i.id)).size, ITEMS.length)
  for (const s of SLOTS) assert.ok(ITEMS.some((i) => i.slot === s))
  assert.ok(levels[0].shells.length + levels[1].shells.length >= ITEMS[0].price)
  const p = freshProgress()
  p.shells = 15
  assert.deepEqual(nextItem(p), { item: ITEMS[0], share: 0.5 })
  p.owned = ITEMS.map((i) => i.id)
  assert.equal(nextItem(p), null)
})

test('the statue grows with the stars and is finished only with all of them', () => {
  assert.deepEqual(statue(0, 100), { stage: 0, next: 6 }, 'the first piece comes after two or three levels')
  assert.equal(statue(6, 100).stage, 1)
  assert.equal(statue(29, 10).stage, STATUE_STEPS.length - 1)
  assert.deepEqual(statue(30, 10), { stage: STATUE_STEPS.length, next: null })
  let last = 0
  for (let s = 0; s <= 300; s++) { const { stage } = statue(s, 100); assert.ok(stage >= last); last = stage }
})

test('the daily chest: once a day, richer day by day, a gap starts again, a clock set back pays nothing', () => {
  const p = freshProgress()
  assert.equal(openChest(p, 100), CHEST[0])
  assert.equal(openChest(p, 100), 0)
  assert.equal(chest(p.daily, 100).ready, false)
  assert.equal(openChest(p, 101), CHEST[1])
  assert.equal(openChest(p, 99), 0)
  for (let d = 102; d <= 106; d++) openChest(p, d)
  assert.equal(p.shells, CHEST.reduce((a, b) => a + b))
  assert.equal(openChest(p, 107), CHEST[0], 'the second week')
  assert.equal(openChest(p, 110), CHEST[0], 'after a gap')
  assert.equal(p.daily.streak, 1)
})

test('the day changes at the player\'s midnight', () => {
  const beforeMidnight = Date.UTC(2026, 11, 25, 22, 59)
  assert.equal(dayNumber(beforeMidnight + 60_000, -60), dayNumber(beforeMidnight, -60) + 1)
})
