// Poses and cameras of the stills (tools/cover.ts); the animated thumbnail (tools/preview.ts) starts from the first cover.

export interface Shot {
  /** The level whose place and light it is taken in. */
  level: number
  size: [number, number]
  /** Where Ruffo flies, how he is turned (0 = to the right, -1.57 = to the camera), tilted, and his face. */
  at: [number, number]
  turn: number
  tilt: number
  mood: string
  /** Seconds after a wing beat began (the wings are spread around 0.1). */
  beat: number
  vy: number
  /** Camera: distance, height above Ruffo's middle, how far beside him it looks (in metres), field of view. */
  eye: { dist: number; up: number; dx: number; dy: number; fov: number }
  /** Extra things: the nth crab under him, shells beside him ([dx, dy, size]). */
  crab?: [number, number, number]
  shells?: [number, number, number][]
  /** Only Ruffo on a transparent ground. */
  alone?: boolean
}

export const SHOTS: Record<string, Shot> = {
  boot: { level: 1, size: [560, 560], at: [30, 6], turn: -0.75, tilt: 0.1, mood: 'smug', beat: 0.1, vy: 3, eye: { dist: 7.5, up: 0.1, dx: 0.1, dy: 0.05, fov: 22 }, alone: true },
  // Poki wants a square without text: one clear figure in motion, simple ground, nothing like its own #83FFE7.
  'poki-attack': { level: 3, size: [1024, 1024], at: [30, 3.75], turn: -0.7, tilt: -0.35, mood: 'grumpy', beat: 0.12, vy: 4, eye: { dist: 3.05, up: -0.1, dx: 0.62, dy: -0.18, fov: 44 }, crab: [1.2, -0.62, 1] },
  'poki-portrait': { level: 10, size: [1024, 1024], at: [24.5, 3.75], turn: -0.85, tilt: 0, mood: 'smug', beat: 0.12, vy: 4, eye: { dist: 2.3, up: 0.55, dx: 0.38, dy: 0.45, fov: 44 } },
}
