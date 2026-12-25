import { test } from 'node:test'
import assert from 'node:assert/strict'
import { startRun, step, stars, TUNING, type Level } from './run.ts'
import { solve } from './bot.ts'
import { levels } from '../../content/levels.ts'

const flat: Level = {
  id: 't', solids: [{ x: 0, y: -1, w: 10, h: 2 }, { x: 14, y: -1, w: 10, h: 2 }], shells: [{ x: 5, y: 1.5 }],
  start: { x: 2, y: 1 }, checkpoints: [], goal: { x: 20, y: 1 }, waterY: 0, length: 24,
}
const idle = { left: false, right: false, jump: false }
const right = { left: false, right: true, jump: false }

test('Ruffo lands on the ground and stands', () => {
  const run = startRun(flat)
  for (let i = 0; i < 30; i++) step(run, idle)
  assert.equal(run.ruffo.onGround, true)
  assert.equal(run.ruffo.y, 1)
})

test('a held jump rises higher than a tap', () => {
  const peak = (hold: number) => {
    const run = startRun(flat)
    for (let i = 0; i < 10; i++) step(run, idle)
    let top = 0
    for (let i = 0; i < 60; i++) { step(run, { ...idle, jump: i < hold }); top = Math.max(top, run.ruffo.y) }
    return top
  }
  assert.ok(peak(30) > peak(2) + 1)
})

test('one flap in the air, renewed on landing', () => {
  const run = startRun(flat)
  for (let i = 0; i < 10; i++) step(run, idle)
  step(run, { ...idle, jump: true })
  for (let i = 0; i < 10; i++) step(run, idle)
  const ev = step(run, { ...idle, jump: true })
  assert.ok(ev.some((e) => e.type === 'flap'))
  step(run, idle)
  const again = step(run, { ...idle, jump: true })
  assert.ok(!again.some((e) => e.type === 'flap'), 'only one flap per air time')
})

test('coyote time lets a jump start just after the edge', () => {
  const run = startRun(flat)
  run.ruffo.x = 9.7
  for (let i = 0; i < 10; i++) step(run, idle)
  while (run.ruffo.onGround) step(run, right)
  step(run, right)
  const ev = step(run, { ...right, jump: true })
  assert.ok(ev.some((e) => e.type === 'jump'))
})

test('the sea puts Ruffo back and counts a splash; shells and the goal give stars', () => {
  const run = startRun(flat)
  let splashed = false
  for (let i = 0; i < 400 && !splashed; i++) splashed = step(run, right).some((e) => e.type === 'splash')
  assert.ok(splashed)
  assert.equal(run.ruffo.x, flat.start.x)
  assert.equal(run.taken[0], true, 'the shell on the way was taken')
  run.ruffo.x = 19.9; run.ruffo.y = 1
  for (let i = 0; i < 5; i++) step(run, right)
  assert.equal(run.done, true)
  assert.equal(stars(run), 2)
})

test('walls stop Ruffo', () => {
  const lvl: Level = { ...flat, solids: [...flat.solids, { x: 6, y: 1, w: 1, h: 3 }] }
  const run = startRun(lvl)
  for (let i = 0; i < 200; i++) step(run, right)
  assert.ok(run.ruffo.x <= 6 - TUNING.width / 2 + 1e-9)
})

for (const level of levels) {
  test(`${level.id} can be finished without falling in the sea`, () => {
    const result = solve(startRun(level))
    assert.equal(result.done, true)
  })
}

for (const level of levels) {
  test(`${level.id} can be finished with plain jumps only (the flap is a help, never a must)`, () => {
    const flap = TUNING.flapSpeed
    TUNING.flapSpeed = 0
    try {
      assert.equal(solve(startRun(level)).done, true)
    } finally {
      TUNING.flapSpeed = flap
    }
  })
}
