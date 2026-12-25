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
}

export interface Box { x: number; y: number; w: number; h: number }
export interface Shell { x: number; y: number }
export interface Level {
  id: string
  /** Solid blocks, x/y is the bottom-left corner, y up. */
  solids: Box[]
  shells: Shell[]
  start: { x: number; y: number }
  /** Checkpoints along x; falling in the water puts Ruffo back on the last one passed. */
  checkpoints: { x: number; y: number }[]
  goal: { x: number; y: number }
  /** Below this height Ruffo is in the sea. */
  waterY: number
  length: number
}

export interface Input {
  left: boolean
  right: boolean
  jump: boolean
}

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
}

export type Event = { type: 'jump' } | { type: 'flap' } | { type: 'land'; speed: number } | { type: 'shell'; index: number } | { type: 'splash' } | { type: 'goal' }

export interface Run {
  level: Level
  ruffo: Ruffo
  taken: boolean[]
  checkpoint: number
  splashes: number
  ticks: number
  done: boolean
}

export function startRun(level: Level): Run {
  return {
    level,
    ruffo: { x: level.start.x, y: level.start.y, vx: 0, vy: 0, onGround: false, facing: 1, coyote: 0, buffer: 0, flapped: false, held: false, rising: false },
    taken: level.shells.map(() => false),
    checkpoint: -1,
    splashes: 0,
    ticks: 0,
    done: false,
  }
}

const overlaps = (a: Box, b: Box) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y

function body(r: Ruffo): Box {
  return { x: r.x - TUNING.width / 2, y: r.y, w: TUNING.width, h: TUNING.height }
}

const approach = (v: number, target: number, step: number) => (v < target ? Math.min(target, v + step) : Math.max(target, v - step))

/** One tick. Returns what happened, for sound and effects. */
export function step(run: Run, input: Input): Event[] {
  const events: Event[] = []
  if (run.done) return events
  const r = run.ruffo
  const L = run.level
  run.ticks++

  // Run.
  const dir = (input.right ? 1 : 0) - (input.left ? 1 : 0)
  if (dir) r.facing = dir as 1 | -1
  const accel = r.onGround ? TUNING.groundAccel : TUNING.airAccel
  r.vx = dir ? approach(r.vx, dir * TUNING.runSpeed, accel * DT) : approach(r.vx, 0, (r.onGround ? TUNING.groundFriction : TUNING.airAccel * 0.5) * DT)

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

  // Move along x, then y, pushing out of solids.
  r.x += r.vx * DT
  for (const s of L.solids) {
    const b = body(r)
    if (!overlaps(b, s)) continue
    if (r.vx > 0) r.x = s.x - TUNING.width / 2
    else if (r.vx < 0) r.x = s.x + s.w + TUNING.width / 2
    r.vx = 0
  }
  r.x = Math.max(TUNING.width / 2, r.x)
  const falling = r.vy
  r.y += r.vy * DT
  const wasGround = r.onGround
  r.onGround = false
  for (const s of L.solids) {
    const b = body(r)
    if (!overlaps(b, s)) continue
    if (r.vy <= 0) {
      r.y = s.y + s.h
      r.onGround = true
    } else {
      r.y = s.y - TUNING.height
    }
    r.vy = 0
  }
  if (r.onGround) {
    r.flapped = false
    if (!wasGround) events.push({ type: 'land', speed: -falling })
  }

  // Checkpoints.
  for (let i = run.checkpoint + 1; i < L.checkpoints.length; i++) if (r.x >= L.checkpoints[i].x) run.checkpoint = i

  // Shells.
  const b = body(r)
  L.shells.forEach((s, i) => {
    if (run.taken[i]) return
    if (overlaps(b, { x: s.x - 0.35, y: s.y - 0.35, w: 0.7, h: 0.7 })) {
      run.taken[i] = true
      events.push({ type: 'shell', index: i })
    }
  })

  // The sea: back to the last checkpoint.
  if (r.y + TUNING.height * 0.5 < L.waterY) {
    run.splashes++
    const at = run.checkpoint >= 0 ? L.checkpoints[run.checkpoint] : L.start
    Object.assign(r, { x: at.x, y: at.y, vx: 0, vy: 0, onGround: false, flapped: false, rising: false })
    events.push({ type: 'splash' })
  }

  // The goal: the flag on the far pier.
  if (r.x >= L.goal.x && r.onGround) {
    run.done = true
    r.vx = 0
    events.push({ type: 'goal' })
  }
  return events
}

/** Shells taken, out of all. */
export function shellsTaken(run: Run): number {
  return run.taken.filter(Boolean).length
}

/** 1–3 stars: finishing gives one; all shells and no splash give the rest. */
export function stars(run: Run): number {
  if (!run.done) return 0
  return 1 + (shellsTaken(run) === run.level.shells.length ? 1 : 0) + (run.splashes === 0 ? 1 : 0)
}
