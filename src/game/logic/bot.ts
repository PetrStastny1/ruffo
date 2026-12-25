import { step, type Input, type Run } from './run.ts'

// A beam search over short input plans: proves a level can be finished without falling in the sea.
// Plans are 8-tick chunks of running right, with or without the jump held, or a peck. A hit or a splash ends a plan.
// `shellWorth` makes it go for shells and enemies too, for a run that is nice to watch.

const CHUNK = 8
/** Ticks without getting any further: longer than any raft, anchor or geyser takes. */
const PATIENCE = 60 * 9
const PLANS: Input[] = [
  { left: false, right: true, jump: false },
  { left: false, right: true, jump: true },
  { left: false, right: false, jump: false },
  { left: false, right: false, jump: true },
  { left: false, right: true, jump: false, peck: true },
]

export function clone(run: Run): Run {
  return { ...run, ruffo: { ...run.ruffo }, taken: [...run.taken], enemies: run.enemies.map((e) => ({ ...e })), crates: run.crates.map((c) => ({ ...c })), wear: [...run.wear] }
}

export interface BotResult { done: boolean; ticks: number; inputs: Input[]; furthest?: number; taken?: boolean[] }

/** The bill only for what it is for: something to hit just ahead. Its lunge must never be needed to clear a gap. */
function target(run: Run): boolean {
  const { x, y } = run.ruffo
  const ahead = (tx: number, ty: number) => tx > x && tx < x + 2.4 && Math.abs(ty - y) < 1.2
  return run.crates.some((c) => !c.broken && ahead(c.x + 0.5, c.y)) || run.enemies.some((e) => e.alive && ahead(e.x, e.y))
}

const worth = (run: Run, shellWorth: number, wanted?: ReadonlySet<number>): number => {
  if (wanted) return run.ruffo.x + 25 * run.taken.reduce((n, t, i) => n + (t && wanted.has(i) ? 1 : 0), 0)
  if (!shellWorth) return run.ruffo.x
  const downed = run.enemies.filter((e) => !e.alive).length + run.crates.filter((c) => c.broken).length
  return run.ruffo.x + shellWorth * (run.taken.filter(Boolean).length + downed * 0.7)
}

export function solve(start: Run, { maxTicks = 60 * 120, beam = 60, shellWorth = 0, wanted }: { maxTicks?: number; beam?: number; shellWorth?: number; wanted?: ReadonlySet<number> } = {}): BotResult {
  // The way here as a linked list, so a wide beam does not copy whole input logs.
  type Node = { run: Run; from: Node | null; plan: Input[] }
  let nodes: Node[] = [{ run: clone(start), from: null, plan: [] }]
  let furthest = start.ruffo.x
  /** When the search last got further; it gives up after a while of waiting in vain. */
  let moved = 0
  const inputsOf = (n: Node): Input[] => {
    const parts: Input[][] = []
    for (let at: Node | null = n; at; at = at.from) parts.push(at.plan)
    return parts.reverse().flat()
  }
  for (let t = 0; t < maxTicks; t += CHUNK) {
    const next: Node[] = []
    let finished: Node | null = null
    for (const n of nodes) {
      const hit = target(n.run)
      for (const p of PLANS) {
        if (p.peck && !hit) continue
        const node: Node = { run: clone(n.run), from: n, plan: [] }
        let failed = false
        for (let i = 0; i < CHUNK; i++) {
          // Release jump on the last tick of a chunk so the next chunk can press it again.
          const inp = i === CHUNK - 1 && (p.jump || p.peck) ? { ...p, jump: false, peck: false } : p
          node.plan.push(inp)
          const ev = step(node.run, inp)
          if (ev.some((e) => e.type === 'splash' || e.type === 'hurt' || e.type === 'gameover')) { failed = true; break }
          if (node.run.done) break
        }
        if (failed) continue
        if (node.run.done) {
          if (!finished || worth(node.run, shellWorth, wanted) > worth(finished.run, shellWorth, wanted)) finished = node
        } else next.push(node)
      }
    }
    if (finished) return { done: true, ticks: finished.run.ticks, inputs: inputsOf(finished), taken: finished.run.taken }
    const before = furthest
    for (const n of next) furthest = Math.max(furthest, n.run.ruffo.x)
    if (furthest > before + 0.05) moved = t
    if (!next.length || t - moved > PATIENCE) break
    // Keep the best, and besides them the best that stand on something (they can wait for a raft); drop near-duplicates.
    const value = new Map(next.map((n) => [n, worth(n.run, shellWorth, wanted) + (n.run.ruffo.onGround ? 0.3 : 0)]))
    next.sort((a, b) => value.get(b)! - value.get(a)!)
    const seen = new Set<string>()
    nodes = []
    let flying = 0
    let standing = 0
    for (const n of next) {
      const r = n.run.ruffo
      if (r.onGround ? standing >= beam / 2 : flying >= beam) continue
      const key = `${Math.round(r.x * 4)}:${Math.round(r.y * 4)}:${Math.round(r.vy)}:${r.flapped}:${shellWorth || wanted ? n.run.taken.filter(Boolean).length : 0}`
      if (seen.has(key)) continue
      seen.add(key)
      nodes.push(n)
      if (r.onGround) standing++
      else flying++
    }
  }
  return { done: false, ticks: 0, inputs: [], furthest }
}
