import type { WorldId } from './recipes.ts'

// What lies on the sea behind the track, world by world. Everything stands at its real distance, so it slides past at its own
// pace. Names are cards of tools/backdrops.py.

export interface Place {
  card: string
  /** Where it is when the level starts: metres to the side per metre of distance (0 = the middle, about ±0.7 is the edge of the screen). */
  at: number
  /** Metres from the camera. */
  dist: number
  size?: number
  flip?: boolean
  /** Height of its foot above the sea (clouds, birds). */
  up?: number
  /** Metres per second sideways. */
  drift?: number
}

/** The same land comes round again after this much (in the units of `at`): more than a wide screen and an island. */
export const ROUND = 3.2

export const LAND: Record<WorldId, Place[]> = {
  coast: [
    { card: 'ridge', at: -0.75, dist: 1150, size: 1.5 }, { card: 'ridge', at: 0.8, dist: 1500, size: 2.4, flip: true },
    { card: 'cape', at: -0.62, dist: 330, size: 1.7, flip: true }, { card: 'cape', at: 1.75, dist: 260, size: 1.5 },
    { card: 'bay', at: 0.18, dist: 128 }, { card: 'cape', at: 1.02, dist: 104, size: 0.9 }, { card: 'cape', at: -1.2, dist: 118, flip: true },
    { card: 'boat-red', at: 0.78, dist: 190, drift: -0.7 }, { card: 'boat-blue', at: -0.42, dist: 78, size: 0.62, drift: 0.5 }, { card: 'boat-motor', at: 1.6, dist: 66, size: 0.55, drift: -0.9 },
  ],
  isles: [
    { card: 'ridge', at: -0.5, dist: 1200, size: 1.6 }, { card: 'ridge', at: 1.1, dist: 1500, size: 2.3, flip: true },
    { card: 'village', at: 1.55, dist: 330, size: 1.3, flip: true }, { card: 'chapel', at: -0.62, dist: 210, size: 1.5, flip: true },
    { card: 'village', at: 0.2, dist: 128 }, { card: 'chapel', at: 0.98, dist: 88 }, { card: 'chapel', at: -1.25, dist: 112, size: 1.1 },
    { card: 'boat-blue', at: 0.72, dist: 170, drift: 0.6 }, { card: 'boat-red', at: -0.4, dist: 82, size: 0.62, drift: -0.5 }, { card: 'boat-motor', at: 1.4, dist: 62, size: 0.55, drift: 0.8 },
  ],
  volcano: [
    { card: 'ridge', at: -0.9, dist: 1300, size: 1.9 }, { card: 'cone', at: 0.22, dist: 420, size: 2.35 }, { card: 'cone', at: 1.95, dist: 900, size: 3, flip: true },
    { card: 'huts', at: 1.15, dist: 250, size: 1.3, flip: true }, { card: 'huts', at: -0.42, dist: 122 }, { card: 'palms', at: 0.66, dist: 84 },
    { card: 'palms', at: 1.6, dist: 112, size: 1.2, flip: true }, { card: 'boat-red', at: 0.3, dist: 96, size: 0.62, drift: 0.5 }, { card: 'boat-motor', at: -1.2, dist: 70, size: 0.55, drift: 0.7 },
  ],
  fjord: [
    { card: 'range', at: -0.1, dist: 900, size: 1.6 }, { card: 'range', at: 1.5, dist: 980, size: 1.75, flip: true },
    { card: 'forest', at: -0.75, dist: 260, size: 1.5 }, { card: 'forest', at: 1.5, dist: 210, size: 1.4, flip: true },
    { card: 'cabins', at: 0.2, dist: 122 }, { card: 'forest', at: 0.95, dist: 112, flip: true }, { card: 'cabins', at: -1.35, dist: 170, flip: true },
    { card: 'bergs', at: -0.36, dist: 92, size: 0.6, drift: 0.15 }, { card: 'bergs', at: 0.62, dist: 66, size: 0.32, flip: true, drift: -0.12 }, { card: 'boat-red', at: 1.25, dist: 84, size: 0.6, drift: -0.5 },
  ],
  wreck: [
    { card: 'ridge', at: -0.6, dist: 1200, size: 1.7 }, { card: 'ridge', at: 1.0, dist: 1500, size: 2.3, flip: true },
    { card: 'stacks', at: -0.55, dist: 250, size: 1.4, flip: true }, { card: 'stacks', at: 1.7, dist: 200, size: 1.3 },
    { card: 'ship', at: 0.2, dist: 122 }, { card: 'light', at: 0.98, dist: 140 }, { card: 'stacks', at: -1.2, dist: 104, size: 0.8 },
    { card: 'boat-blue', at: 0.62, dist: 210, drift: -0.6 }, { card: 'boat-motor', at: -0.42, dist: 74, size: 0.55, drift: 0.7 },
  ],
}

/** Clouds, the same for all; each world starts further round. */
export const CLOUDS: Place[] = [
  { card: 'cloud-mid', at: 0.05, dist: 1900, size: 2.6, up: 60, drift: -2 }, { card: 'cloud-bit', at: -0.38, dist: 1900, size: 2.6, up: 95, drift: -2 }, { card: 'cloud-mid', at: 1.1, dist: 1900, size: 2.8, up: 110, drift: -2, flip: true },
  { card: 'cloud-small', at: -0.6, dist: 1500, size: 1.7, up: 120, drift: -3 }, { card: 'cloud-small', at: 1.3, dist: 1500, size: 2, up: 75, drift: -3, flip: true },
  { card: 'cloud-big', at: 2.05, dist: 1200, size: 0.85, up: 150, drift: -4, flip: true }, { card: 'cloud-big', at: 0.42, dist: 1200, size: 1.15, up: 118, drift: -4 },
]

/** Two flocks far out: where, how far, how high, and which way they go. */
export const FLOCKS = [{ at: -0.2, dist: 64, up: 14, drift: 2.4, birds: 5 }, { at: 1.3, dist: 90, up: 21, drift: -2.9, birds: 4 }]
