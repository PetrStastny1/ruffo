import { step, type Input, type Run } from './run.ts'

// A beam search over short input plans: proves a level can be finished without falling in the sea.
// Plans are 8-tick chunks of running right, with or without the jump held, or a peck. A hit or a splash ends a plan.

const CHUNK = 8
const PLANS: Input[] = [
  { left: false, right: true, jump: false },
  { left: false, right: true, jump: true },
  { left: false, right: false, jump: false },
  { left: false, right: false, jump: true },
  { left: false, right: true, jump: false, peck: true },
]

function clone(run: Run): Run {
  return { ...run, ruffo: { ...run.ruffo }, taken: [...run.taken], enemies: run.enemies.map((e) => ({ ...e })), crates: run.crates.map((c) => ({ ...c })) }
}

export interface BotResult { done: boolean; ticks: number; inputs: Input[]; furthest?: number }

export function solve(start: Run, maxTicks = 60 * 120, beam = 40): BotResult {
  type Node = { run: Run; inputs: Input[] }
  let nodes: Node[] = [{ run: clone(start), inputs: [] }]
  let furthest = start.ruffo.x
  for (let t = 0; t < maxTicks; t += CHUNK) {
    const next: Node[] = []
    for (const n of nodes) {
      for (const p of PLANS) {
        const run = clone(n.run)
        const inputs = n.inputs.slice()
        let failed = false
        for (let i = 0; i < CHUNK; i++) {
          // Release jump on the last tick of a chunk so the next chunk can press it again.
          const inp = i === CHUNK - 1 && (p.jump || p.peck) ? { ...p, jump: false, peck: false } : p
          inputs.push(inp)
          const ev = step(run, inp)
          if (ev.some((e) => e.type === 'splash' || e.type === 'hurt' || e.type === 'knockout')) { failed = true; break }
          if (run.done) return { done: true, ticks: run.ticks, inputs }
        }
        if (!failed) next.push({ run, inputs })
      }
    }
    for (const n of next) furthest = Math.max(furthest, n.run.ruffo.x)
    if (!next.length) break
    // Keep the furthest, preferring standing on ground; drop near-duplicates.
    next.sort((a, b) => b.run.ruffo.x - a.run.ruffo.x + (b.run.ruffo.onGround ? 0.3 : 0) - (a.run.ruffo.onGround ? 0.3 : 0))
    const seen = new Set<string>()
    nodes = []
    for (const n of next) {
      const r = n.run.ruffo
      const key = `${Math.round(r.x * 4)}:${Math.round(r.y * 4)}:${Math.round(r.vy)}:${r.flapped}`
      if (seen.has(key)) continue
      seen.add(key)
      nodes.push(n)
      if (nodes.length >= beam) break
    }
  }
  return { done: false, ticks: 0, inputs: [], furthest }
}
