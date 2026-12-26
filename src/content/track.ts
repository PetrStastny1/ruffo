import type { EnemySpec, Level, Wind } from '../game/logic/run.ts'

// A level is written from left to right: quays, gaps, decks, rafts, rotten planks. Things on a quay are given from its
// left edge. One plain jump clears a gap of about 4 or climbs about 2.4; a sail drum throws about 5 up.

/** What stands on a piece of ground, measured from its left edge; shells are [along, above the ground]. */
export interface On {
  crabs?: [number, number][]
  shells?: [number, number][]
  drums?: number[]
  urchins?: number[]
  /** A crate; `true` hides a shell in it. */
  crates?: [number, boolean][]
  flag?: boolean
  /** Slippery all over. */
  ice?: boolean
  /** Geysers: [middle, how high they throw, period, phase]. */
  vents?: [number, number, number, number][]
  /** Anchors: [the chain's upper end along the quay, chain length, swing in radians, period, phase]; its middle is lowest at the height of Ruffo's bill, so a jump clears it there. */
  anchors?: [number, number, number, number, number][]
}

export class Track {
  x = 0
  private top = 1
  private left = 0
  private level: Required<Omit<Level, 'enemies' | 'hints' | 'gentle'>> & { enemies: EnemySpec[] }

  constructor(id: string) {
    this.level = {
      id, solids: [], shells: [], start: { x: 2, y: 1 }, checkpoints: [], goal: { x: 0, y: 0 }, enemies: [], crates: [],
      rafts: [], rotten: [], drums: [], urchins: [], winds: [], vents: [], anchors: [], waterY: 0, length: 0,
    }
  }

  private furnish(on: On): void {
    const { left, top, level } = this
    for (const [a, b] of on.crabs ?? []) level.enemies.push({ kind: 'crab', x0: left + a, x1: left + b, y: top })
    for (const [dx, dy] of on.shells ?? []) level.shells.push({ x: left + dx, y: top + dy })
    for (const dx of on.drums ?? []) level.drums.push({ x: left + dx, y: top })
    for (const dx of on.urchins ?? []) level.urchins.push({ x: left + dx, y: top })
    for (const [dx, shell] of on.crates ?? []) {
      level.crates.push({ x: left + dx, y: top, ...(shell ? { shell: level.shells.length } : {}) })
      if (shell) level.shells.push({ x: left + dx + 0.5, y: top + 0.5 })
    }
    for (const [dx, h, period, phase] of on.vents ?? []) level.vents.push({ x: left + dx - 0.6, y: top, h, period, phase })
    for (const [dx, len, arc, period, phase] of on.anchors ?? []) level.anchors.push({ x: left + dx, y: top + 1.3 + len, len, arc, period, phase })
    if (on.flag) level.checkpoints.push({ x: left + 1, y: top })
  }

  /** A stone quay of width w with its walkway at height top. */
  quay(w: number, top = 1, on: On = {}): this {
    this.left = this.x
    this.top = top
    this.level.solids.push({ x: this.x, y: top - 2, w, h: 2, ...(on.ice ? { ice: true } : {}) })
    this.furnish(on)
    this.x += w
    return this
  }

  /** A wooden deck on posts. */
  deck(w: number, top: number, on: On = {}): this {
    this.left = this.x
    this.top = top
    this.level.solids.push({ x: this.x, y: top - 0.5, w, h: 0.5 })
    this.furnish(on)
    this.x += w
    return this
  }

  /** A deck above the last quay or deck, dx from its left edge, its walkway at height top. */
  above(dx: number, w: number, top: number, shells: [number, number][] = []): this {
    this.level.solids.push({ x: this.left + dx, y: top - 0.5, w, h: 0.5 })
    for (const [sx, sy] of shells) this.level.shells.push({ x: this.left + dx + sx, y: top + sy })
    return this
  }

  /** Open water; shells hang over it at [along, height above the sea], gulls glide [from, to, height]. */
  gap(w: number, over: { shells?: [number, number][]; gulls?: [number, number, number][]; winds?: Wind[] } = {}): this {
    for (const [dx, y] of over.shells ?? []) this.level.shells.push({ x: this.x + dx, y })
    for (const [a, b, y] of over.gulls ?? []) this.level.enemies.push({ kind: 'gull', x0: this.x + a, x1: this.x + b, y })
    // Winds are given from the gap's left edge, at real heights.
    for (const wind of over.winds ?? []) this.level.winds.push({ ...wind, x: this.x + wind.x })
    this.x += w
    return this
  }

  /** A raft that glides `dx` to the right and `dy` up and back; the track goes on after its far end. */
  raft(w: number, top: number, dx: number, dy: number, period: number, phase = 0): this {
    this.level.rafts.push({ x: this.x, y: top, w, dx, dy, period, phase })
    this.x += w + dx
    return this
  }

  /** n rotten planks of width w with small gaps, each `rise` higher than the last. */
  rotten(n: number, w: number, top: number, gap = 0.5, rise = 0, shells = false): this {
    for (let i = 0; i < n; i++) {
      this.level.rotten.push({ x: this.x, y: top + rise * i, w })
      if (shells) this.level.shells.push({ x: this.x + w / 2, y: top + rise * i + 1 })
      this.x += w + (i < n - 1 ? gap : 0)
    }
    return this
  }

  /** A wall w thick and h high on the last quay, dx from its left edge. */
  wall(dx: number, w: number, h: number): this {
    this.level.solids.push({ x: this.left + dx, y: this.top, w, h })
    return this
  }

  /** The last quay with the finish on it. */
  finish(top = 1, on: On = {}, w = 13): Level {
    this.quay(w, top, on)
    this.level.goal = { x: this.x - 4, y: top }
    this.level.length = this.x
    return this.level
  }
}
