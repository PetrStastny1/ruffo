import { clone } from './bot.ts'
import { step, type Input, type Run } from './run.ts'

// A player with ordinary thumbs: looks a second and a bit ahead, does what looks best, but presses and lets go a little
// early or late, and now and then loses the thread. Counts what that costs. For measuring levels, not part of the game.

const CHUNK = 8
const AHEAD = 9
const ACT = 16
const WIDE = 8
const PLANS: Input[] = [
  { left: false, right: true, jump: false },
  { left: false, right: true, jump: true },
  { left: false, right: false, jump: false },
  { left: false, right: false, jump: true },
  { left: false, right: true, jump: false, peck: true },
]

interface Node { run: Run; inputs: Input[] }

function plan(start: Run): Input[] {
  let nodes: Node[] = [{ run: start, inputs: [] }]
  let best = nodes[0]
  for (let c = 0; c < AHEAD; c++) {
    const next: { n: Node; v: number }[] = []
    for (const n of nodes) {
      const { x, y } = n.run.ruffo
      const hit = n.run.crates.some((k) => !k.broken && k.x + 0.5 > x && k.x < x + 2 && Math.abs(k.y - y) < 1.2)
        || n.run.enemies.some((e) => e.alive && e.x > x && e.x < x + 2.4 && Math.abs(e.y - y) < 1.2)
      for (const p of PLANS) {
        if (p.peck && !hit) continue
        const run = clone(n.run)
        const inputs = [...n.inputs]
        let bad = false
        for (let i = 0; i < CHUNK && !bad && !run.done; i++) {
          const inp = i === CHUNK - 1 && (p.jump || p.peck) ? { ...p, jump: false, peck: false } : p
          inputs.push(inp)
          bad = step(run, inp).some((e) => e.type === 'hurt' || e.type === 'splash' || e.type === 'gameover')
        }
        if (bad) continue
        const r = run.ruffo
        next.push({ n: { run, inputs }, v: r.x + (r.onGround ? 0.6 : 0) + (run.done ? 50 : 0) - (!r.onGround && r.vy < 0 && r.y < 1 ? 4 : 0) })
      }
    }
    if (!next.length) break
    next.sort((a, b) => b.v - a.v)
    const seen = new Set<string>()
    nodes = []
    let ground = 0
    for (const { n } of next) {
      const r = n.run.ruffo
      const key = `${Math.round(r.x * 3)}:${Math.round(r.y * 3)}:${Math.round(r.vy / 2)}`
      if (seen.has(key)) continue
      if (nodes.length >= WIDE && !(r.onGround && ground < 3)) continue
      seen.add(key)
      nodes.push(n)
      if (r.onGround) ground++
    }
    best = nodes[0]
    if (best.run.done) break
  }
  return best.inputs
}

export interface Play { done: boolean; seconds: number; lost: number }

/** One go at a level with endless hearts; `lost` is how many it would have cost, `ouch` hears where. */
export function playLikeHuman(start: Run, rand: () => number, shaky = 2.4, ouch?: (x: number, what: string) => void): Play {
  const run = clone(start)
  run.ruffo.hearts = 999
  let last: Input = { left: false, right: false, jump: false }
  let lost = 0
  const limit = 60 * 150
  while (!run.done && run.ticks < limit && lost < 14) {
    const inputs = plan(run)
    const gauss = Math.sqrt(-2 * Math.log(rand() || 1e-9)) * Math.cos(rand() * Math.PI * 2)
    const late = Math.round(gauss * shaky + (rand() < 0.04 ? 7 : 0))
    for (let i = 0; i < ACT && !run.done; i++) {
      const inp = i - late < 0 ? last : inputs[Math.min(i - late, inputs.length - 1)] ?? last
      const { x } = run.ruffo
      const ev = step(run, inp)
      if (i === ACT - 1) last = inp
      if (ev.some((e) => e.type === 'hurt' || e.type === 'splash')) { lost++; ouch?.(x, ev.some((e) => e.type === 'splash') ? 'splash' : 'hurt'); run.ruffo.hearts = 999; break }
    }
  }
  return { done: run.done, seconds: run.ticks / 60, lost }
}
