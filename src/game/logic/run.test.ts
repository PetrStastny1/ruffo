import { test } from 'node:test'
import assert from 'node:assert/strict'
import { revive, startRun, starBits, step, shellHidden, TUNING, type Level } from './run.ts'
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

test('the sea costs a heart and puts Ruffo back; shells and the goal give stars', () => {
  const run = startRun(flat)
  let splashed = false
  for (let i = 0; i < 400 && !splashed; i++) splashed = step(run, right).some((e) => e.type === 'splash')
  assert.ok(splashed)
  assert.equal(run.ruffo.x, flat.start.x)
  assert.equal(run.ruffo.hearts, TUNING.hearts - 1, 'the sea took a heart')
  assert.equal(run.taken[0], true, 'the shell on the way was taken')
  run.ruffo.x = 19.9; run.ruffo.y = 1
  for (let i = 0; i < 5; i++) step(run, right)
  assert.equal(run.done, true)
  assert.equal(starBits(run), 1 | 2, 'finished with every shell, but wet')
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

const arena = (extra: Partial<Level>): Level => ({ ...flat, solids: [{ x: 0, y: -1, w: 30, h: 2 }], goal: { x: 28, y: 1 }, length: 30, shells: [], ...extra })

test('landing on a crab knocks it out and bounces Ruffo', () => {
  const run = startRun(arena({ enemies: [{ kind: 'crab', x0: 6, x1: 6, y: 1 }] }))
  run.ruffo.x = 6; run.ruffo.y = 4
  let stomp = false
  for (let i = 0; i < 60 && !stomp; i++) stomp = step(run, idle).some((e) => e.type === 'stomp')
  assert.ok(stomp)
  assert.equal(run.enemies[0].alive, false)
  assert.ok(run.ruffo.vy > 0)
})

test('walking into a crab costs a heart and knocks Ruffo back; the last heart ends the level', () => {
  const run = startRun(arena({ enemies: [{ kind: 'crab', x0: 6, x1: 6, y: 1 }] }))
  let hurt = false
  for (let i = 0; i < 200 && !hurt; i++) hurt = step(run, right).some((e) => e.type === 'hurt')
  assert.ok(hurt)
  assert.equal(run.ruffo.hearts, 2)
  assert.ok(run.ruffo.vx < 0)
  run.ruffo.hearts = 1; run.ruffo.hurt = 0
  let out = false
  for (let i = 0; i < 400 && !out; i++) out = step(run, right).some((e) => e.type === 'gameover')
  assert.ok(out)
  assert.equal(run.over, true)
  assert.equal(run.ruffo.hearts, 0)
  const x = run.ruffo.x
  for (let i = 0; i < 120; i++) assert.deepEqual(step(run, right), [], 'no events after the level is over')
  assert.ok(Math.abs(run.ruffo.x - x) < 1.5 && run.ruffo.onGround, 'Ruffo only drops to the ground')
})

test('falling into the sea with the last heart ends the level too; hearts never refill', () => {
  const run = startRun(flat)
  run.ruffo.hearts = 1
  let ev: ReturnType<typeof step> = []
  for (let i = 0; i < 400 && !run.over; i++) ev = step(run, right)
  assert.equal(run.over, true)
  assert.ok(ev.some((e) => e.type === 'splash') && ev.some((e) => e.type === 'gameover'))
  assert.equal(run.ruffo.hearts, 0)
})

test('a second chance goes on from the last checkpoint with full hearts and keeps the shells', () => {
  const run = startRun({ ...flat, checkpoints: [{ x: 6, y: 1 }] })
  assert.equal((revive(run), run.over), false)
  run.ruffo.hearts = 1
  for (let i = 0; i < 400 && !run.over; i++) step(run, right)
  assert.equal(run.over, true)
  revive(run)
  assert.equal(run.over, false)
  assert.equal(run.ruffo.hearts, TUNING.hearts)
  assert.equal(run.ruffo.x, 6)
  assert.equal(run.taken[0], true)
  assert.ok(!step(run, idle).some((e) => e.type === 'gameover'))
})

test('the bill knocks out a crab ahead and breaks a crate, freeing its shell', () => {
  const run = startRun(arena({ enemies: [{ kind: 'crab', x0: 4.2, x1: 4.2, y: 1 }], crates: [{ x: 9, y: 1, shell: 0 }], shells: [{ x: 9.5, y: 1.5 }] }))
  for (let i = 0; i < 20; i++) step(run, idle)
  run.ruffo.x = 3
  const ev = step(run, { ...idle, peck: true })
  for (let i = 0; i < 10; i++) ev.push(...step(run, idle))
  assert.ok(ev.some((e) => e.type === 'bonk'))
  assert.equal(shellHidden(run, 0), true)
  run.ruffo.x = 7.6
  for (let i = 0; i < 40; i++) step(run, idle)
  step(run, { ...idle, peck: true })
  for (let i = 0; i < 12; i++) step(run, idle)
  assert.equal(run.crates[0].broken, true)
  assert.equal(shellHidden(run, 0), false)
})

test('a raft carries Ruffo along and holds him only from above', () => {
  const run = startRun(arena({ solids: [], rafts: [{ x: 1, y: 1, w: 3, dx: 6, dy: 2, period: 4 }], start: { x: 2, y: 1 } }))
  for (let i = 0; i < 120; i++) assert.ok(!step(run, idle).some((e) => e.type === 'splash'))
  assert.ok(Math.abs(run.ruffo.x - 8) < 0.1, 'half a period later he is at the far end')
  assert.ok(Math.abs(run.ruffo.y - 3) < 1e-6)
  run.ruffo.y = 0.9; run.ruffo.vy = 12
  for (let i = 0; i < 6; i++) step(run, idle)
  assert.ok(run.ruffo.y > 1.5 && !run.ruffo.onGround, 'jumping up through it is free')
})

test('a rotten plank cracks, falls and comes back', () => {
  const run = startRun(arena({ solids: [], rotten: [{ x: 1, y: 1, w: 3 }], start: { x: 2, y: 1 }, waterY: -50 }))
  const seen: string[] = []
  for (let i = 0; i < 60; i++) seen.push(...step(run, idle).map((e) => e.type))
  assert.ok(seen.indexOf('crack') >= 0 && seen.indexOf('rot') > seen.indexOf('crack'))
  assert.ok(run.ruffo.y < 0, 'Ruffo fell with it')
  for (let i = 0; i < 60 * TUNING.rotBack; i++) step(run, idle)
  assert.equal(run.wear[0], 0)
})

test('a sail drum throws Ruffo about twice as high as a jump', () => {
  const run = startRun(arena({ drums: [{ x: 4, y: 1 }] }))
  let top = 0
  let hits = 0
  for (let i = 0; i < 90; i++) { hits += step(run, right).filter((e) => e.type === 'drum').length; top = Math.max(top, run.ruffo.y) }
  assert.equal(hits, 1)
  assert.ok(top > 5.5 && top < 7.5)
})

test('an urchin hurts from every side and does not mind the bill', () => {
  for (const above of [false, true]) {
    const run = startRun(arena({ urchins: [{ x: 6, y: 1 }] }))
    run.ruffo.x = above ? 6 : 4.6
    run.ruffo.y = above ? 4 : 1
    const seen: string[] = []
    for (let i = 0; i < 60; i++) seen.push(...step(run, above ? idle : { ...right, peck: i % 2 === 0 }).map((e) => e.type))
    assert.ok(seen.includes('hurt'))
    assert.ok(!seen.includes('stomp') && !seen.includes('bonk'))
  }
})

test('levels: ids are unique, every shell and checkpoint sits inside the level, starts and goals stand on ground', () => {
  assert.equal(new Set(levels.map((l) => l.id)).size, levels.length)
  for (const l of levels) {
    for (const s of l.shells) assert.ok(s.x > 0 && s.x < l.length && s.y > l.waterY, l.id)
    const grounded = (p: { x: number; y: number }) => l.solids.some((s) => p.x > s.x && p.x < s.x + s.w && Math.abs(s.y + s.h - p.y) < 1e-6)
    for (const p of [l.start, l.goal, ...l.checkpoints]) assert.ok(grounded(p), `${l.id} ${JSON.stringify(p)}`)
  }
})
