// Pure platformer rules for one level: Ruffo's movement, solid ground, shells, water and the goal.
// No DOM, no clock, no randomness: one call to step() is one fixed 1/60 s tick.

export const DT = 1 / 60

export const TUNING = {
  runSpeed: 6.2,
  groundAccel: 60,
  airAccel: 34,
  groundFriction: 48,
  gravity: 42,
  fallMax: 22,
  jumpSpeed: 15.6,
  /** Letting go of jump early cuts the rise to this share: short taps make short hops. */
  jumpCut: 0.45,
  /** A second jump in the air: the useless wings flap madly once. */
  flapSpeed: 12.8,
  coyote: 0.1,
  buffer: 0.12,
  width: 0.8,
  height: 1.7,
  /** The bill: a short lunge forward that knocks out crabs and gulls and breaks crates. */
  peckTime: 0.22,
  peckSpeed: 11,
  peckCooldown: 0.45,
  peckReach: 1.0,
  /** Landing on an enemy's head bounces Ruffo up. */
  stompBounce: 11,
  hearts: 3,
  hurtTime: 1.2,
  knockback: 7,
  crabSpeed: 1.6,
  gullSpeed: 2.6,
  /** A sail drum throws Ruffo this fast: about twice as high as a jump. */
  drumSpeed: 21.5,
  /** A rotten plank holds this long once stepped on, then is gone for a while. */
  rotHold: 0.55,
  rotBack: 3,
  /** Ice: hard to get going, harder to stop. */
  iceAccel: 17,
  iceFriction: 6,
  /** Wind carries whoever is in the air; on the ground Ruffo leans against it and moves this share. */
  windGround: 0.35,
  /** How fast a rising wind or a geyser takes hold (m/s²), and how fast a geyser throws. */
  windGrip: 100,
  ventSpeed: 12.5,
  ventWidth: 1.2,
  /** The share of its period in which a geyser blows. */
  ventBlow: 0.42,
  anchorSize: 0.9,
}

export interface Box { x: number; y: number; w: number; h: number }
/** A solid block; `ice` makes its top slippery. */
export interface Solid extends Box { ice?: boolean }
export interface Shell { x: number; y: number }
/** A raft or a hanging deck that glides between (x, y) and (x + dx, y + dy) and back; y is its top. Solid from above only. */
export interface Raft { x: number; y: number; w: number; dx: number; dy: number; period: number; phase?: number }
/** A rotten plank with its top at y: it cracks under Ruffo, falls, and is back later. Solid from above only. */
export interface Rotten { x: number; y: number; w: number }
/** A stream of air: `push` carries sideways (m/s), `lift` upwards to that speed. */
export interface Wind extends Box { push?: number; lift?: number }
/** A geyser with its mouth at the left edge x and height y: it blows h high for part of every period. */
export interface Vent { x: number; y: number; h: number; period: number; phase?: number }
/** An anchor swinging on a chain from (x, y), `arc` radians to either side. */
export interface Anchor { x: number; y: number; len: number; arc: number; period: number; phase?: number }
export interface Level {
  id: string
  /** Solid blocks, x/y is the bottom-left corner, y up. */
  solids: Solid[]
  shells: Shell[]
  start: { x: number; y: number }
  /** Checkpoints along x; falling in the water puts Ruffo back on the last one passed. */
  checkpoints: { x: number; y: number }[]
  goal: { x: number; y: number }
  /** Crabs scuttle along the ground between x0 and x1; gulls glide between x0 and x1 at height y. */
  enemies?: EnemySpec[]
  /** Wooden crates: solid until pecked; a crate may hold a shell (index into shells, hidden until it breaks). */
  crates?: { x: number; y: number; shell?: number }[]
  rafts?: Raft[]
  rotten?: Rotten[]
  /** Sail drums (1 wide, 0.5 high, x is the left edge): whoever comes down on one is thrown high up. */
  drums?: { x: number; y: number }[]
  /** Sea urchins standing at x: touching one hurts, and neither feet nor bill can do anything about it. */
  urchins?: { x: number; y: number }[]
  winds?: Wind[]
  vents?: Vent[]
  anchors?: Anchor[]
  /** Hits and splashes cost no heart here: whoever is still learning the buttons cannot lose. */
  gentle?: boolean
  /** What the first level teaches, and where. Read by the screen (src/ui/coach.ts), never by the rules. */
  hints?: Hint[]
  /** Below this height Ruffo is in the sea. */
  waterY: number
  length: number
}

/** Between x0 and x1 the player learns `kind`; `of` is the crate, enemy or shell it is about (then it ends when that is done). */
export interface Hint { kind: 'go' | 'jump' | 'flap' | 'peck' | 'stomp'; x0: number; x1: number; of?: number }

export interface EnemySpec { kind: 'crab' | 'gull'; x0: number; x1: number; y: number }

export interface Input {
  left: boolean
  right: boolean
  jump: boolean
  /** The bill. */
  peck?: boolean
}

export interface Enemy { kind: 'crab' | 'gull'; x: number; y: number; dir: 1 | -1; alive: boolean; x0: number; x1: number; baseY: number; phase: number }
export interface Crate { x: number; y: number; broken: boolean; shell?: number }

export interface Ruffo {
  x: number
  y: number
  vx: number
  vy: number
  onGround: boolean
  facing: 1 | -1
  coyote: number
  buffer: number
  flapped: boolean
  /** The jump button was down last tick (for edges). */
  held: boolean
  rising: boolean
  /** Seconds left of the current peck, and until the next one. */
  peck: number
  peckCool: number
  peckHeld: boolean
  hearts: number
  /** Seconds of blinking after a hit, when nothing can hurt Ruffo. */
  hurt: number
  /** Index of the raft Ruffo stands on, or -1. */
  riding: number
  /** Standing on ice. */
  slip: boolean
}

export type Event = { type: 'jump' } | { type: 'flap' } | { type: 'land'; speed: number } | { type: 'shell'; index: number } | { type: 'splash' } | { type: 'goal' }
  | { type: 'peck' } | { type: 'stomp'; index: number } | { type: 'bonk'; index: number } | { type: 'crate'; index: number } | { type: 'hurt' } | { type: 'gameover' }
  | { type: 'vent'; index: number } | { type: 'drum'; index: number } | { type: 'crack'; index: number } | { type: 'rot'; index: number }

export interface Run {
  level: Level
  ruffo: Ruffo
  taken: boolean[]
  checkpoint: number
  splashes: number
  ticks: number
  done: boolean
  /** All hearts gone: the level is over and starts again from the beginning. */
  over: boolean
  enemies: Enemy[]
  crates: Crate[]
  /** Per rotten plank: 0 intact, then seconds since it was stepped on. */
  wear: number[]
}

export function startRun(level: Level): Run {
  return {
    level,
    ruffo: {
      x: level.start.x, y: level.start.y, vx: 0, vy: 0, onGround: false, facing: 1, coyote: 0, buffer: 0, flapped: false, held: false, rising: false,
      peck: 0, peckCool: 0, peckHeld: false, hearts: TUNING.hearts, hurt: 0, riding: -1, slip: false,
    },
    taken: level.shells.map(() => false),
    checkpoint: -1,
    splashes: 0,
    ticks: 0,
    done: false,
    over: false,
    enemies: (level.enemies ?? []).map((e, i) => ({ kind: e.kind, x: (e.x0 + e.x1) / 2, y: e.y, dir: i % 2 ? -1 : 1, alive: true, x0: e.x0, x1: e.x1, baseY: e.y, phase: i * 1.7 })),
    crates: (level.crates ?? []).map((c) => ({ x: c.x, y: c.y, broken: false, shell: c.shell })),
    wear: (level.rotten ?? []).map(() => 0),
  }
}

const overlaps = (a: Box, b: Box) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y

/** A crate is a 1 × 1 box with its bottom-left corner at x, y. */
const crateBox = (c: Crate): Box => ({ x: c.x, y: c.y, w: 1, h: 1 })
/** Enemy hit boxes: a low wide crab, a gull with its body at y. */
export const enemyBox = (e: Enemy): Box => (e.kind === 'crab' ? { x: e.x - 0.5, y: e.y, w: 1, h: 0.7 } : { x: e.x - 0.55, y: e.y - 0.3, w: 1.1, h: 0.6 })

/** Where a raft is at a given tick: it eases out of both ends. */
export function raftAt(p: Raft, tick: number): { x: number; y: number } {
  const k = 0.5 - 0.5 * Math.cos((tick * DT / p.period + (p.phase ?? 0)) * Math.PI * 2)
  return { x: p.x + p.dx * k, y: p.y + p.dy * k }
}

/** How far a geyser is in its period, 0–1: it blows below TUNING.ventBlow. */
export const ventAt = (v: Vent, tick: number): number => { const k = tick * DT / v.period + (v.phase ?? 0); return k - Math.floor(k) }
export const ventBox = (v: Vent): Box => ({ x: v.x, y: v.y, w: TUNING.ventWidth, h: v.h })
/** The middle of an anchor at a given tick, and its angle. */
export function anchorAt(a: Anchor, tick: number): { x: number; y: number; angle: number } {
  const angle = a.arc * Math.sin((tick * DT / a.period + (a.phase ?? 0)) * Math.PI * 2)
  return { x: a.x + Math.sin(angle) * a.len, y: a.y - Math.cos(angle) * a.len, angle }
}

/** Is a rotten plank still up? */
export const plankUp = (run: Run, index: number): boolean => run.wear[index] < TUNING.rotHold
export const drumBox = (d: { x: number; y: number }): Box => ({ x: d.x, y: d.y, w: 1, h: 0.5 })
export const urchinBox = (u: { x: number; y: number }): Box => ({ x: u.x - 0.36, y: u.y, w: 0.72, h: 0.5 })

/** Is the shell at this index hidden inside an unbroken crate? */
export function shellHidden(run: Run, index: number): boolean {
  return run.crates.some((c) => !c.broken && c.shell === index)
}

function body(r: Ruffo): Box {
  return { x: r.x - TUNING.width / 2, y: r.y, w: TUNING.width, h: TUNING.height }
}

/** Could the thing from x to x + w touch Ruffo this tick? Most of a level is far away, and this is asked very often. */
const near = (r: Ruffo, x: number, w: number): boolean => x < r.x + 2.6 && x + w > r.x - 2.6
const NONE: never[] = []

const approach = (v: number, target: number, step: number) => (v < target ? Math.min(target, v + step) : Math.max(target, v - step))

/** A hit takes a heart and throws Ruffo away from what hurt him. */
function hit(run: Run, fromX: number, events: Event[]): void {
  const r = run.ruffo
  if (!run.level.gentle) r.hearts--
  r.hurt = TUNING.hurtTime
  r.slip = false
  r.vx = (r.x < fromX ? -1 : 1) * TUNING.knockback
  r.vy = 7
  r.onGround = false
  r.riding = -1
  events.push({ type: 'hurt' })
}

function toCheckpoint(run: Run): void {
  const at = run.checkpoint >= 0 ? run.level.checkpoints[run.checkpoint] : run.level.start
  Object.assign(run.ruffo, { x: at.x, y: at.y, vx: 0, vy: 0, onGround: false, flapped: false, rising: false, peck: 0, hurt: TUNING.hurtTime, riding: -1, slip: false })
}

/** One tick. Returns what happened, for sound and effects. */
export function step(run: Run, input: Input): Event[] {
  const events: Event[] = []
  if (run.done) return events
  const r = run.ruffo
  const L = run.level
  if (run.over) { settle(run); return events }
  run.ticks++

  // Rafts move first and carry Ruffo along, unless a wall is in the way.
  const rafts = L.rafts ?? NONE
  if (r.riding >= 0) {
    const p = rafts[r.riding]
    const was = raftAt(p, run.ticks - 1), now = raftAt(p, run.ticks)
    r.y = now.y
    const x = r.x
    r.x += now.x - was.x
    const b = body(r)
    if (L.solids.some((s) => overlaps(b, s))) r.x = x
  }
  // Rotten planks go on falling and growing back.
  for (let i = 0; i < run.wear.length; i++) {
    const w = run.wear[i]
    if (w === 0) continue
    const next = w + DT
    if (w < TUNING.rotHold && next >= TUNING.rotHold) events.push({ type: 'rot', index: i })
    run.wear[i] = next >= TUNING.rotHold + TUNING.rotBack ? 0 : next
  }

  // Run.
  const dir = (input.right ? 1 : 0) - (input.left ? 1 : 0)
  if (dir) r.facing = dir as 1 | -1
  const ice = r.onGround && r.slip
  const accel = ice ? TUNING.iceAccel : r.onGround ? TUNING.groundAccel : TUNING.airAccel
  r.vx = dir ? approach(r.vx, dir * TUNING.runSpeed, accel * DT) : approach(r.vx, 0, (ice ? TUNING.iceFriction : r.onGround ? TUNING.groundFriction : TUNING.airAccel * 0.5) * DT)

  // Jump: buffered press, coyote time after leaving a ledge, one flap in the air.
  const pressed = input.jump && !r.held
  r.held = input.jump
  r.buffer = pressed ? TUNING.buffer : Math.max(0, r.buffer - DT)
  r.coyote = r.onGround ? TUNING.coyote : Math.max(0, r.coyote - DT)
  if (r.buffer > 0 && r.coyote > 0) {
    r.vy = TUNING.jumpSpeed
    r.buffer = 0
    r.coyote = 0
    r.onGround = false
    r.rising = true
    events.push({ type: 'jump' })
  } else if (pressed && !r.onGround && !r.flapped && TUNING.flapSpeed > 0) {
    r.vy = TUNING.flapSpeed
    r.flapped = true
    r.buffer = 0
    r.rising = true
    events.push({ type: 'flap' })
  }
  if (r.rising && !input.jump && r.vy > 0) {
    r.vy *= TUNING.jumpCut
    r.rising = false
  }
  if (r.vy <= 0) r.rising = false

  r.vy = Math.max(-TUNING.fallMax, r.vy - TUNING.gravity * DT)

  // Wind and geysers: sideways a drift on top of his own speed, upwards a push up to the speed of the stream.
  let drift = 0
  const rise = (to: number) => {
    if (r.vy < to) r.vy = Math.min(to, r.vy + (TUNING.windGrip + TUNING.gravity) * DT)
    r.flapped = false
    r.rising = false
  }
  for (const w of L.winds ?? NONE) {
    if (!near(r, w.x, w.w) || !overlaps(body(r), w)) continue
    drift += (w.push ?? 0) * (r.onGround ? TUNING.windGround : 1)
    if (w.lift) rise(w.lift)
  }
  const vents = L.vents ?? NONE
  for (let i = 0; i < vents.length; i++) {
    const v = vents[i]
    if (!near(r, v.x, TUNING.ventWidth) || ventAt(v, run.ticks) >= TUNING.ventBlow) continue
    if (overlaps(body(r), ventBox(v))) { if (r.vy < 1) events.push({ type: 'vent', index: i }); rise(TUNING.ventSpeed) }
  }

  // The bill: a press starts a lunge in the facing direction.
  const peckPressed = !!input.peck && !r.peckHeld
  r.peckHeld = !!input.peck
  r.peckCool = Math.max(0, r.peckCool - DT)
  if (peckPressed && r.peckCool === 0) {
    r.peck = TUNING.peckTime
    r.peckCool = TUNING.peckCooldown
    events.push({ type: 'peck' })
  }
  if (r.peck > 0) {
    r.peck = Math.max(0, r.peck - DT)
    r.vx = r.facing * TUNING.peckSpeed
    if (!r.onGround && r.vy < 0) r.vy *= 0.6
  }

  // Move along x, then y, pushing out of solids (and crates still standing).
  const solids: Solid[] = []
  for (const s of L.solids) if (near(r, s.x, s.w)) solids.push(s)
  for (const c of run.crates) if (!c.broken && near(r, c.x, 1)) solids.push(crateBox(c))
  const move = r.vx + drift
  r.x += move * DT
  for (const s of solids) {
    const b = body(r)
    if (!overlaps(b, s)) continue
    if (move > 0) r.x = s.x - TUNING.width / 2
    else if (move < 0) r.x = s.x + s.w + TUNING.width / 2
    r.vx = 0
  }
  r.x = Math.max(TUNING.width / 2, r.x)
  const falling = r.vy
  const feet = r.y
  r.y += r.vy * DT
  const wasGround = r.onGround
  r.onGround = false
  r.slip = false
  for (const s of solids) {
    const b = body(r)
    if (!overlaps(b, s)) continue
    if (r.vy <= 0) {
      r.y = s.y + s.h
      r.onGround = true
      r.slip = !!s.ice
    } else {
      r.y = s.y - TUNING.height
    }
    r.vy = 0
  }
  // Rafts and rotten planks hold only what comes down on them from above.
  r.riding = -1
  if (r.vy <= 0 && !r.onGround) {
    const over = (x: number, w: number) => r.x + TUNING.width / 2 > x && r.x - TUNING.width / 2 < x + w
    const land = (top: number) => { r.y = top; r.vy = 0; r.onGround = true }
    for (let i = 0; i < rafts.length && !r.onGround; i++) {
      const p = rafts[i]
      if (!near(r, p.x, p.w + p.dx)) continue
      const now = raftAt(p, run.ticks)
      if (!over(now.x, p.w)) continue
      if (feet >= Math.min(raftAt(p, run.ticks - 1).y, now.y) - 0.02 && r.y <= now.y) { land(now.y); r.riding = i }
    }
    const rotten = L.rotten ?? NONE
    for (let i = 0; i < rotten.length && !r.onGround; i++) {
      const p = rotten[i]
      if (!over(p.x, p.w) || !plankUp(run, i)) continue
      if (feet >= p.y - 0.02 && r.y <= p.y) {
        land(p.y)
        if (run.wear[i] === 0) { run.wear[i] = DT; events.push({ type: 'crack', index: i }) }
      }
    }
  }
  // A sail drum throws up whoever steps or falls on it.
  const drums = L.drums ?? NONE
  for (let i = 0; i < drums.length; i++) {
    const d = drums[i]
    if (falling > 0 || !near(r, d.x, 1) || !overlaps(body(r), drumBox(d))) continue
    r.y = d.y + 0.5
    r.vy = TUNING.drumSpeed
    r.onGround = false
    r.riding = -1
    r.flapped = false
    r.rising = false
    r.coyote = 0
    r.buffer = 0
    events.push({ type: 'drum', index: i })
  }
  if (r.onGround) {
    r.flapped = false
    if (!wasGround) events.push({ type: 'land', speed: -falling })
  }

  // Peck hits: the bill reaches ahead of Ruffo's face.
  if (r.peck > 0) {
    const reach: Box = { x: r.facing > 0 ? r.x : r.x - TUNING.peckReach - TUNING.width / 2, y: r.y + 0.5, w: TUNING.peckReach + TUNING.width / 2, h: 1.1 }
    run.crates.forEach((c, i) => {
      if (!c.broken && overlaps(reach, crateBox(c))) { c.broken = true; events.push({ type: 'crate', index: i }) }
    })
    run.enemies.forEach((e, i) => {
      if (e.alive && overlaps(reach, enemyBox(e))) { e.alive = false; events.push({ type: 'bonk', index: i }) }
    })
  }

  // Enemies move, then meet Ruffo: from above is a stomp, anything else hurts (unless blinking).
  r.hurt = Math.max(0, r.hurt - DT)
  const me = body(r)
  for (let i = 0; i < run.enemies.length; i++) {
    const e = run.enemies[i]
    if (!e.alive) continue
    const speed = e.kind === 'crab' ? TUNING.crabSpeed : TUNING.gullSpeed
    e.x += e.dir * speed * DT
    if (e.x > e.x1) { e.x = e.x1; e.dir = -1 } else if (e.x < e.x0) { e.x = e.x0; e.dir = 1 }
    if (e.kind === 'gull') { e.phase += DT; e.y = e.baseY + Math.sin(e.phase * 2.2) * 0.45 }
    if (!near(r, e.x - 0.6, 1.2)) continue
    const box = enemyBox(e)
    if (!overlaps(me, box)) continue
    const fromAbove = r.vy < 0 && r.y > box.y + box.h * 0.45
    if (fromAbove) {
      e.alive = false
      r.vy = TUNING.stompBounce
      r.flapped = false
      events.push({ type: 'stomp', index: i })
    } else if (r.hurt === 0) {
      hit(run, e.x, events)
    }
  }
  for (const u of L.urchins ?? NONE) if (r.hurt === 0 && near(r, u.x - 0.4, 0.8) && overlaps(me, urchinBox(u))) hit(run, u.x, events)
  for (const a of L.anchors ?? NONE) {
    if (!near(r, a.x - a.len, a.len * 2)) continue
    const at = anchorAt(a, run.ticks)
    const s = TUNING.anchorSize
    if (r.hurt === 0 && overlaps(me, { x: at.x - s / 2, y: at.y - s / 2, w: s, h: s })) hit(run, at.x, events)
  }

  // Checkpoints.
  for (let i = run.checkpoint + 1; i < L.checkpoints.length; i++) if (r.x >= L.checkpoints[i].x) run.checkpoint = i

  // Shells.
  const b = body(r)
  for (let i = 0; i < L.shells.length; i++) {
    const s = L.shells[i]
    if (run.taken[i] || !near(r, s.x - 0.35, 0.7) || shellHidden(run, i)) continue
    if (overlaps(b, { x: s.x - 0.35, y: s.y - 0.35, w: 0.7, h: 0.7 })) {
      run.taken[i] = true
      events.push({ type: 'shell', index: i })
    }
  }

  // The sea costs a heart and sends Ruffo back to the last checkpoint; the last heart lost ends the level.
  const inSea = r.y + TUNING.height * 0.5 < L.waterY
  if (inSea) {
    run.splashes++
    if (!L.gentle) r.hearts--
    events.push({ type: 'splash' })
    if (r.hearts > 0) toCheckpoint(run)
  }
  if (r.hearts <= 0) {
    r.hearts = 0
    run.over = true
    events.push({ type: 'gameover' })
    return events
  }

  // The goal: the flag on the far pier.
  if (r.x >= L.goal.x && r.onGround) {
    run.done = true
    r.vx = 0
    events.push({ type: 'goal' })
  }
  return events
}

/** After the last heart: Ruffo only drops to the ground (or sinks), no input, no enemies. */
function settle(run: Run): void {
  const r = run.ruffo
  r.vx = approach(r.vx, 0, TUNING.groundFriction * DT)
  r.vy = Math.max(-TUNING.fallMax, r.vy - TUNING.gravity * DT)
  if (r.y < run.level.waterY - 3) { r.vx = r.vy = 0; return }
  r.x += r.vx * DT
  r.y += r.vy * DT
  r.onGround = false
  for (const s of run.level.solids) {
    if (!overlaps(body(r), s)) continue
    if (r.vy <= 0 && r.y > s.y + s.h - 0.6) { r.y = s.y + s.h; r.onGround = true; r.vy = 0 } else { r.x -= r.vx * DT; r.vx = 0 }
  }
  r.hurt = 0
}

/** Shells taken, out of all. */
export function shellsTaken(run: Run): number {
  return run.taken.filter(Boolean).length
}

/** The stars this run earned, as bits: 1 = finished, 2 = every shell, 4 = never fell into the sea. */
export function starBits(run: Run): number {
  if (!run.done) return 0
  return 1 | (shellsTaken(run) === run.level.shells.length ? 2 : 0) | (run.splashes === 0 ? 4 : 0)
}

/** A second chance after the last heart: back on the last checkpoint with full hearts. */
export function revive(run: Run): void {
  if (!run.over) return
  run.over = false
  run.ruffo.hearts = TUNING.hearts
  toCheckpoint(run)
}
