import type { Level } from '../game/logic/run.ts'
import { PER_WORLD, RECIPES, WORLDS, worldOf } from './recipes.ts'
import { Track, type On } from './track.ts'

// Lays out a level from its recipe. Every situation starts at the edge of the ground before it and ends on ground of its
// own. The same id and seed always give the same level; tools/levels.ts tries seeds until one passes every check and
// writes the result into levels.json. The game itself never runs this.

type Rand = () => number

function rng(seed: number): Rand {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export const levelIds = (): string[] => WORLDS.flatMap((w) => Array.from({ length: PER_WORLD }, (_, i) => `${w}-${i + 1}`))

/** 0 = gentle … 1 = as hard as it gets. Every world starts easier than the last one ended, with a breather in the middle. */
export function difficulty(id: string): number {
  const w = WORLDS.indexOf(worldOf(id))
  const k = Number(id.split('-')[1]) - 1
  const slope = 0.12 + 0.15 * w + 0.3 * (k / (PER_WORLD - 1))
  return Math.min(1, Math.max(0, slope - (k === 9 ? 0.12 : 0) - (k === 0 ? 0.06 : 0) + (k === PER_WORLD - 1 ? 0.05 : 0)))
}

class Maker {
  readonly t: Track
  readonly d: number
  /** Height of the ground Ruffo stands on. */
  h = 1
  private r: Rand

  constructor(id: string, seed: number) {
    let s = seed * 7919 + 13
    for (const ch of id) s = (s * 31 + ch.charCodeAt(0)) >>> 0
    this.r = rng(s)
    this.t = new Track(id)
    this.d = difficulty(id)
  }

  /** A number between a and b, at one decimal. */
  num(a: number, b: number): number { return Math.round((a + this.r() * (b - a)) * 10) / 10 }
  int(a: number, b: number): number { return a + Math.floor(this.r() * (b - a + 1)) }
  chance(p: number): boolean { return this.r() < p }
  /** From a (gentle) to b (hard), give or take a little. */
  ramp(a: number, b: number): number { return Math.round((a + (b - a) * this.d + (this.r() - 0.5) * 0.12 * (b - a)) * 10) / 10 }

  /** New ground height: up at most `up`, down at most `down`, always between lo and hi. */
  step(up: number, down: number, lo = 1, hi = 4.4): number {
    const a = Math.max(lo, this.h - down), b = Math.min(hi, this.h + up)
    return this.num(Math.min(a, b), Math.max(a, b))
  }

  /** The width of a plain jump to ground `dh` higher. */
  leap(dh: number, a = 2.1, b = 3.7): number {
    const reach = dh > 0 ? 1 - dh * 0.17 : 1 - dh * 0.05
    return Math.round(this.ramp(a, b) * reach * 10) / 10
  }

  /** Over open water to a quay at a new height. A shell hangs at the top of most jumps. */
  hop(up = 1.4, down = 2, hi = 4.4): number {
    const to = this.step(up, down, 1, hi)
    const w = this.leap(to - this.h)
    this.t.gap(w, { shells: this.chance(0.55) ? [[w / 2, Math.max(this.h, to) + this.num(1.8, 2.5)]] : [] })
    return (this.h = to)
  }

  /** An arc of shells over something at dx. */
  arc(dx: number, n = 3, high = 2.5): [number, number][] {
    return Array.from({ length: n }, (_, i) => {
      const k = n === 1 ? 0 : (i / (n - 1)) * 2 - 1
      return [dx + k * 0.9, high - k * k * 0.7] as [number, number]
    })
  }

  /** Shells in a row on the ground. */
  row(dx: number, n: number): [number, number][] { return Array.from({ length: n }, (_, i) => [dx + i * 1.2, 1] as [number, number]) }

  /** A small quay with a flag. */
  rest(): void {
    const h = this.hop(1.2, 2)
    this.t.quay(this.num(5, 6.5), h, { flag: true, shells: this.row(2.6, 2) })
  }
}

type Bit = (m: Maker) => void

const BITS: Record<string, Bit> = {
  /** Room to breathe: a plain quay with shells. */
  run(m) {
    const h = m.hop()
    m.t.quay(m.num(6, 8), h, { shells: m.row(1.8, 3) })
  },
  crab(m) {
    const h = m.hop()
    const w = m.num(7.6, 9.4)
    const a = m.num(2, 2.8)
    m.t.quay(w, h, { crabs: [[a, w - 1.4]], shells: m.arc(m.num(4, 5), 3, 2.6) })
  },
  /** A long quay with two or three crabs and a deck over their heads. */
  crabs(m) {
    const h = m.hop(1, 3, 2.6)
    const w = m.num(12.5, 14)
    const three = m.d > 0.55
    m.t.quay(w, h, { crabs: three ? [[2, 4.6], [5.6, 8], [9.2, w - 1.2]] : [[2.2, 5.6], [7.4, w - 1.2]], shells: [...m.arc(3.6, 1, 2.5), ...m.arc(w - 3, 1, 2.5)] })
    m.t.above(m.num(5, 6), 3.2, h + 2.9, [[0.8, 1], [2.2, 1]])
  },
  crate(m) {
    const h = m.hop()
    const w = m.num(8, 9.5)
    m.t.quay(w, h, { crates: [[m.num(2.4, 3), true], [m.num(5.2, 5.8), m.chance(0.6)]], crabs: m.d > 0.35 ? [[3.9, 5]] : [], shells: [[4.4, 2.6]] })
  },
  urchin(m) {
    const h = m.hop()
    const n = m.d < 0.3 ? 2 : 3
    const every = m.ramp(4.2, 3.3)
    const w = 3 + n * every
    const at = Array.from({ length: n }, (_, i) => Math.round((3 + i * every) * 10) / 10)
    const pair = m.d > 0.5 ? [at[1] + 0.8] : []
    m.t.quay(w, h, { urchins: [...at, ...pair], shells: at.map((x) => [x + (x === at[1] && pair.length ? 0.4 : 0), 2.5] as [number, number]) })
  },
  urchinCrab(m) {
    const h = m.hop()
    const w = m.num(11, 12)
    m.t.quay(w, h, { urchins: [3.2, w - 2.4], crabs: [[4.4, w - 3.6]], shells: [[3.2, 2.5], [w - 2.4, 2.5]] })
    m.t.above(m.num(4.8, 5.4), 2.6, h + 2.8, [[1.3, 1]])
  },
  stairs(m) {
    let h = m.h
    const n = h > 2.4 ? 2 : 3
    for (let i = 0; i < n; i++) {
      const up = m.num(1.3, 1.9)
      m.t.gap(m.leap(up, 1.9, 3.2))
      h = Math.round((h + up) * 10) / 10
      m.t.deck(m.ramp(3.6, 2.6), h, { shells: [[1.4, 1]] })
    }
    m.h = h
  },
  down(m) {
    let h = m.h
    while (h > 1.4) {
      const to = Math.max(1, Math.round((h - m.num(1.4, 2.4)) * 10) / 10)
      const w = m.leap(to - h, 2.2, 3.6)
      m.t.gap(w, { shells: [[w / 2, h + 1]] })
      h = to
      if (h > 1.4) m.t.deck(m.ramp(3.4, 2.6), h)
    }
    m.h = h
    if (m.d > 0.3) m.t.quay(m.num(7, 8), h, { crabs: [[2, 5.6]], shells: [[4, 2.5]] })
    else m.t.quay(m.num(5, 6), h, { shells: m.row(2, 2) })
  },
  /** A quay with a second way over the top. */
  roof(m) {
    const h = m.hop(1, 3, 2.4)
    const w = m.num(12, 14)
    m.t.quay(w, h, { crabs: [[6.4, w - 1.4]], shells: m.row(1.6, 2) })
    m.t.above(3, 3, h + 2.3, [[1.5, 1]])
    m.t.above(7.6, 3.4, h + 4.2, [[0.8, 1], [2.2, 1]])
  },
  drum(m) {
    const h = m.hop(0.8, 3, 2)
    const w = m.num(6.5, 7.5)
    m.t.quay(w, h, { drums: [w - 1.6], shells: [[w - 1.1, 3.2], [w - 1.1, 4.6]] })
    const top = Math.round((h + m.num(3.6, 4.2)) * 10) / 10
    m.t.gap(m.ramp(1.8, 2.6)).deck(m.num(3, 3.8), top, { shells: [[1.5, 1]] })
    m.h = top
  },
  /** A drum throws him over water no jump could clear. */
  drumGap(m) {
    const h = m.hop(0.8, 3, 2)
    const w = m.num(6, 7)
    m.t.quay(w, h, { drums: [w - 1.5], shells: [[w - 1, 3.4]] })
    const g = m.ramp(4.4, 5.6)
    const to = m.num(h, h + 1.6)
    m.t.gap(g, { shells: [[g * 0.35, h + 5.4], [g * 0.65, h + 5]], gulls: m.d > 0.45 ? [[0.5, g - 0.3, h + 3.6]] : [] })
    m.h = to
    m.t.quay(m.num(5.5, 7), to, { shells: m.row(2.2, 2) })
  },
  gull(m) {
    const n = m.d > 0.5 ? 3 : 2
    for (let i = 0; i < n; i++) {
      const to = m.step(1, 1.4, 1.6, 6)
      const w = m.leap(to - m.h, 2.6, 3.7)
      const y = Math.max(m.h, to) + 1.6
      m.t.gap(w, { gulls: [[-0.5, w + 0.4, y]], shells: [[w / 2, y + 1.3]] })
      m.h = to
      m.t.deck(m.ramp(4, 3), to, { shells: i % 2 ? [] : [[1.6, 1]] })
    }
  },
  raft(m) {
    const w = m.ramp(3.2, 2.4)
    const glide = m.ramp(3.4, 5.2)
    const y = Math.max(0.9, m.h - 0.2)
    m.t.gap(0.9).raft(w, y, glide, 0, m.ramp(5, 4.2), m.num(0, 0.9))
    const to = m.step(1.2, 1.6)
    m.t.gap(1.1, { shells: [[-glide * 0.75 - w / 2, y + 1.6], [-glide * 0.3 - w / 2, y + 1.6]], gulls: m.d > 0.6 ? [[-glide, -0.6, y + 3.4]] : [] })
    m.h = to
    m.t.quay(m.num(4, 5.5), to, { shells: [[2, 1]] })
  },
  ferry(m) {
    const y = Math.max(0.9, m.h - 0.2)
    for (let i = 0; i < 2; i++) {
      const w = m.ramp(3, 2.4), glide = m.ramp(3, 4)
      m.t.gap(i ? 0.8 : 0.9).raft(w, y, glide, 0, m.ramp(4.8, 4.2), i * 0.5)
      m.t.gap(0.05, { shells: [[-glide / 2 - w / 2, y + 1.7]] })
    }
    m.t.gap(1)
    m.h = m.step(1, 1.4)
    m.t.quay(m.num(5, 6), m.h, { shells: [[2, 1], [3.2, 1]] })
  },
  /** A hanging deck up to a higher quay. */
  lift(m) {
    const rise = m.num(3, 4)
    const y = m.h + 0.1
    m.t.gap(0.8).raft(m.ramp(3, 2.5), y, 0, rise, m.ramp(5, 4.2), m.num(0, 0.6))
    m.t.gap(0.9, { shells: [[-2.2, y + rise + 1.7]] })
    m.h = Math.round((y + rise - 0.3) * 10) / 10
    m.t.quay(m.num(6.5, 7.5), m.h, { crabs: m.d > 0.3 ? [[2, 5]] : [], shells: [[3.4, 2.5]] })
  },
  rot(m) {
    const n = m.d < 0.4 ? 4 : m.d < 0.7 ? 5 : 6
    m.t.gap(1).rotten(n, m.ramp(1.6, 1.25), m.h + 0.2, m.ramp(0.5, 1), 0, true).gap(1.2)
    m.h = m.step(1.2, 2)
    m.t.quay(m.num(4.6, 6), m.h, { shells: [[2.4, 1]] })
  },
  rotUp(m) {
    const n = 4
    const rise = m.h > 2.4 ? 0.35 : m.num(0.5, 0.8)
    m.t.gap(1.1).rotten(n, m.ramp(1.6, 1.3), m.h + 0.4, m.ramp(0.6, 1), rise, true).gap(1.4)
    m.h = Math.round((m.h + 0.4 + rise * (n - 1) - m.num(0, 1)) * 10) / 10
    m.t.quay(m.num(5, 6.5), m.h, { crates: m.chance(0.6) ? [[3, true]] : [], shells: [[2, 1]] })
  },
  rotRaft(m) {
    const y = Math.max(1, m.h)
    m.t.gap(1).rotten(3, m.ramp(1.5, 1.3), y + 0.2, 0.8, 0, true).gap(1)
    const w = m.ramp(2.8, 2.4), glide = m.ramp(3, 4)
    m.t.raft(w, y, glide, 0, m.ramp(4.8, 4.2), m.num(0, 0.9)).gap(1).rotten(2, 1.4, y + 0.2, 0.9, 0, true).gap(1.2)
    m.h = m.step(1.2, 2)
    m.t.quay(m.num(5, 6), m.h, { shells: [[2, 1]] })
  },

  // ---------- wind ----------
  /** The wind at his back: water too wide without it. */
  tail(m) {
    const to = m.step(0.8, 1.6, 1, 4)
    const w = m.ramp(4, 5.2)
    const low = Math.min(m.h, to)
    m.t.gap(w, { winds: [{ x: -1.2, y: low - 0.2, w: w + 1.6, h: 5.4, push: 2.6 }], shells: [[w * 0.3, m.h + 2.4], [w * 0.6, m.h + 2.4]] })
    m.h = to
    m.t.quay(m.num(5, 7), to, { shells: [[2.4, 1]] })
  },
  /** Against the wind, from post to post. */
  head(m) {
    const n = 2
    const x0 = m.t.x
    for (let i = 0; i < n; i++) {
      const to = m.step(0.8, 1, 1, 4)
      m.t.gap(m.leap(to - m.h, 1.3, 2.1), { shells: [[0.8, Math.max(m.h, to) + 2.2]] })
      m.h = to
      m.t.deck(m.ramp(3.2, 2.6), to)
    }
    const to = m.step(0.6, 1.4, 1, 4)
    const last = m.leap(to - m.h, 1.3, 2.1)
    const len = m.t.x + last - x0
    m.t.gap(last, { winds: [{ x: last - len - 0.4, y: 0.9, w: len + 0.6, h: 8, push: -2.1 }] })
    m.h = to
    m.t.quay(m.num(5, 6.5), to, { shells: m.row(2, 2) })
  },
  /** A rising wind up to high ground. */
  float(m) {
    const top = Math.min(6.4, m.h + m.num(3, 4))
    const w = 2.4
    m.t.gap(0.7 + w + 0.7, { winds: [{ x: 0.7, y: 0.4, w, h: top + 0.9, lift: 8 }], shells: [[0.7 + w / 2, m.h + 2.2], [0.7 + w / 2, top + 1.6]] })
    m.h = Math.round(top * 10) / 10
    m.t.quay(m.num(5, 6.5), m.h, { shells: [[2.2, 1]], crabs: m.d > 0.55 ? [[2, 4.4]] : [] })
  },
  /** From one rising wind to the next, high over the water. */
  floats(m) {
    const w = 2.2
    const n = m.d > 0.55 ? 3 : 2
    const between = m.ramp(1.8, 2.8)
    const top = m.h + 2.2
    const step = w + between
    const total = 0.8 + n * step
    m.t.gap(total, {
      winds: Array.from({ length: n }, (_, i) => ({ x: 0.8 + i * step, y: 0.4, w, h: top + 0.6 + (i % 2 ? 0.7 : 0), lift: 7.5 })),
      shells: Array.from({ length: n }, (_, i) => [0.8 + i * step + w / 2, top + 2 + (i % 2 ? 0.7 : 0)] as [number, number]),
      gulls: m.d > 0.4 ? [[0.8 + step - between - 0.2, 0.8 + step + 0.3, m.h + 0.4]] : [],
    })
    m.h = m.step(2, 0.5, 1, 5)
    m.t.quay(m.num(5, 6), m.h, { shells: m.row(2, 2) })
  },
  gustRot(m) {
    const n = 4
    const w = m.ramp(1.6, 1.4), g = m.ramp(0.6, 0.9)
    const len = n * w + (n - 1) * g + 2
    const push = m.chance(0.5) ? -1.8 : 2
    m.t.gap(0.01, { winds: [{ x: 0, y: 0.8, w: len, h: 7, push }] })
    m.t.gap(1).rotten(n, w, m.h + 0.2, g, 0, true).gap(1)
    m.h = m.step(1, 2)
    m.t.quay(m.num(5, 6), m.h, { shells: [[2.4, 1]] })
  },

  // ---------- geysers ----------
  /** A geyser is the way up to a high deck. */
  vent(m) {
    const h = m.hop(0.8, 3, 2.2)
    const w = m.num(7, 8)
    const top = Math.round((h + m.num(3.6, 4.2)) * 10) / 10
    m.t.quay(w, h, { vents: [[w - 1.1, top - h + 0.6, m.ramp(3.4, 2.8), m.num(0, 0.9)]], shells: [[w - 1.1, 3], [w - 1.1, 4.9]] })
    m.t.gap(m.ramp(0.9, 1.6)).deck(m.num(3, 4), top, { shells: [[1.6, 1]] })
    m.h = top
  },
  /** A long quay of geysers; the shells hang where they throw him. */
  vents(m) {
    const h = m.hop(0.8, 3, 2.2)
    const n = m.d > 0.45 ? 3 : 2
    const w = 3 + n * 4
    const at = Array.from({ length: n }, (_, i) => 3.4 + i * 4)
    m.t.quay(w, h, {
      vents: at.map((x, i) => [x, 3.4, m.ramp(3.6, 3), (i * 0.37) % 1] as [number, number, number, number]),
      crabs: at.slice(0, -1).map((x) => [x + 1.3, x + 2.7] as [number, number]),
      shells: at.map((x) => [x, 4.6] as [number, number]),
    })
  },
  /** A wall only the geyser clears. */
  ventWall(m) {
    const h = m.hop(0.8, 3, 2.2)
    const w = m.num(9, 10.5)
    const wall = m.num(3.5, 4)
    m.t.quay(w, h, { vents: [[w - 3, wall + 0.4, m.ramp(3.4, 2.8), m.num(0, 0.9)]], urchins: m.d > 0.5 ? [2.6] : [], shells: [[w - 3, 3], ...(m.d > 0.5 ? [[2.6, 2.5] as [number, number]] : [])] })
    m.t.wall(w - 1.8, 1.8, wall)
    const to = m.step(1.4, 1.5, 1, 3)
    const g = m.ramp(2.2, 3.4)
    m.t.gap(g, { shells: [[g / 2, h + wall + 1]] })
    m.h = to
    m.t.quay(m.num(5, 6.5), to, { shells: m.row(2, 2) })
  },
  /** Small rocks with a geyser each, over water no jump clears. */
  ventGap(m) {
    const n = m.d > 0.6 ? 2 : 1
    for (let i = 0; i < n; i++) {
      const to = m.step(0.6, 1.4, 1, 2.6)
      m.t.gap(m.leap(to - m.h, 2, 3))
      m.h = to
      m.t.quay(3.4, to, { vents: [[2.6, 3.8, m.ramp(3.4, 2.9), m.num(0, 0.9)]], shells: [[2.6, 4.4]] })
      const g = m.ramp(3.8, 4.8)
      m.t.gap(g, { shells: [[g * 0.45, to + 5]] })
      m.h = m.step(1.2, 1, 1, 3)
      m.t.quay(m.num(4.4, 5.6), m.h, { shells: [[2, 1]] })
    }
  },

  // ---------- ice ----------
  ice(m) {
    const h = m.hop(1, 1.8)
    const w = m.num(8.5, 10.5)
    m.t.quay(w, h, { ice: true, shells: m.row(2.4, 4) })
  },
  iceCrab(m) {
    const h = m.hop(1, 1.8)
    const w = m.num(9.5, 11)
    m.t.quay(w, h, { ice: true, crabs: m.d > 0.6 ? [[2.4, 5], [6.4, w - 1.4]] : [[3.4, w - 1.6]], shells: [...m.arc(5.2, 3, 2.6)] })
  },
  iceUrchin(m) {
    const h = m.hop(1, 1.8)
    const every = m.ramp(4.8, 3.8)
    const n = m.d > 0.6 ? 3 : 2
    const at = Array.from({ length: n }, (_, i) => Math.round((3.6 + i * every) * 10) / 10)
    m.t.quay(3.2 + n * every, h, { ice: true, urchins: at, shells: at.map((x) => [x, 2.5] as [number, number]) })
  },
  /** Small floes: land, slide, jump again. */
  iceSteps(m) {
    const n = m.d > 0.6 ? 4 : 3
    for (let i = 0; i < n; i++) {
      const h = m.step(1.1, 1.1, 1, 4)
      const w = m.leap(h - m.h, 1.9, 3)
      m.t.gap(w, { shells: i % 2 ? [[w / 2, Math.max(h, m.h) + 2.2]] : [] })
      m.h = h
      m.t.quay(m.ramp(4.4, 3.2), h, { ice: true, shells: i % 2 ? [] : [[2, 1]] })
    }
  },

  // ---------- anchors ----------
  anchor(m) {
    const h = m.hop(1, 2)
    const w = m.num(9, 10.5)
    m.t.quay(w, h, { anchors: [[w / 2 + 0.4, m.num(3.3, 3.8), 1.2, m.ramp(3.8, 3), m.num(0, 0.9)]], shells: [[w / 2 + 0.4, 1], ...m.row(w - 2.6, 1)] })
  },
  anchors(m) {
    const h = m.hop(1, 2)
    const n = m.d > 0.85 ? 3 : 2
    // Wide enough for a safe spot between two of them.
    const every = m.ramp(7.4, 6.8)
    const period = m.ramp(3.7, 3.1)
    const at = Array.from({ length: n }, (_, i) => Math.round((4 + i * every) * 10) / 10)
    m.t.quay(3 + n * every, h, { anchors: at.map((x, i) => [x, 3.4, 1.2, period, (i * 0.31) % 1] as [number, number, number, number, number]), shells: at.slice(1).map((x) => [x - every / 2, 1] as [number, number]) })
  },
  anchorCrab(m) {
    const h = m.hop(1, 2)
    const w = m.num(12, 13)
    m.t.quay(w, h, { anchors: [[4.4, 3.5, 1.2, m.ramp(3.7, 3), m.num(0, 0.9)]], crabs: [[7.2, w - 1.4]], shells: [[4.4, 1], ...m.arc(9, 3, 2.6)] })
  },
  /** The anchor swings over the water between two decks. */
  anchorGap(m) {
    for (let i = 0; i < (m.d > 0.75 ? 2 : 1); i++) {
      const to = m.step(0.6, 0.8, 1, 4)
      const w = m.leap(to - m.h, 2.6, 3.4)
      m.t.gap(w, { shells: [[w / 2, Math.max(m.h, to) + 1.4]] })
      m.h = to
      m.t.deck(m.num(5, 6), to, { anchors: [[-w / 2, 3.5, 1.2, m.ramp(3.7, 3), m.num(0, 0.9)]], shells: [[3, 1]] })
    }
  },
}

export function makeLevel(id: string, seed: number): Level {
  const recipe = RECIPES[id]
  if (!recipe) throw new Error(`no recipe for ${id}`)
  const m = new Maker(id, seed)
  m.t.quay(m.num(8, 9.5), 1, { shells: m.row(4.6, 2) } satisfies On)
  for (const word of recipe.split(' ')) {
    if (word === '|') { m.rest(); continue }
    const bit = BITS[word]
    if (!bit) throw new Error(`${id}: no situation called ${word}`)
    bit(m)
  }
  m.hop(1, 2.6, 2.4)
  const level = m.t.finish(m.h, m.chance(0.5 + m.d) ? { crabs: [[2.2, 6]], shells: [[4, 2.5]] } : { shells: [[3, 1], [4.2, 1]] })
  return tidy(level)
}

/** Two decimals are enough, and empty lists are left out. */
function tidy(level: Level): Level {
  const round = (v: unknown): unknown => typeof v === 'number' ? Math.round(v * 100) / 100
    : Array.isArray(v) ? v.map(round)
      : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, round(x)])) : v
  return Object.fromEntries(Object.entries(round(level) as Level).filter(([k, v]) => !Array.isArray(v) || v.length || ['solids', 'shells', 'checkpoints'].includes(k))) as unknown as Level
}
