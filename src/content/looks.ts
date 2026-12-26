import { worldOf, WORLDS, type WorldId } from './recipes.ts'

// The time of day and the weather of each level. Colours multiply the painted backdrop and the sea (linear, 1 = as painted).

export interface Look {
  /** Multipliers for the top of the sky and for the horizon, the land and the sea. */
  sky: [number, number, number]
  land: [number, number, number]
  /** 1 = as painted, 0 = grey. */
  colour: number
  /** Haze laid over the land and the horizon, 0–1, in its own colour. */
  haze?: { amount: number; colour: string }
  /** The sea leans towards this colour, 0–1. */
  water?: { amount: number; colour: string }
  sun: { colour: string; power: number; from: [number, number, number] }
  /** Light from the sky and the ground. */
  ambient: { sky: string; ground: string; power: number; env: number }
  night?: boolean
  /** Lights in the windows before it is night, 0–1. */
  lamps?: number
  rain?: boolean
  /** Snow, ash or sparks: their colour and how fast they come down (m/s; below 0 they rise). */
  flakes?: { colour: string; fall: number }
  /** Northern lights in the night sky. */
  aurora?: boolean
  /** Which part of the scenery is behind the start (1000 = its middle, 1400 one screen-half to the right), and whether it is mirrored. */
  view: number
  mirror?: boolean
}

const DAY: Look = {
  sky: [1, 1, 1], land: [1, 1, 1], colour: 1,
  sun: { colour: '#fff1d6', power: 2.4, from: [-12, 20, 14] },
  ambient: { sky: '#dff4ff', ground: '#e8c48a', power: 0.8, env: 0.65 },
  view: 822,
}
const MORNING: Look = {
  ...DAY, sky: [1.0, 0.9, 0.95], land: [1.12, 0.93, 0.84], colour: 0.85, haze: { amount: 0.42, colour: '#ffdcc2' },
  water: { amount: 0.2, colour: '#a8c4cc' },
  sun: { colour: '#ffd9b0', power: 2.2, from: [16, 12, 13] },
  ambient: { sky: '#ffe9e0', ground: '#eab98c', power: 0.85, env: 0.6 },
}
const SUNSET: Look = {
  ...DAY, sky: [0.92, 0.5, 0.5], land: [1.2, 0.62, 0.38], colour: 0.95, haze: { amount: 0.34, colour: '#ff9a4a' },
  water: { amount: 0.72, colour: '#5f5690' },
  sun: { colour: '#ff9c4a', power: 3.0, from: [-17, 9, 11] },
  ambient: { sky: '#ffc9a8', ground: '#c9774f', power: 0.7, env: 0.42 },
}
const DUSK: Look = {
  ...DAY, sky: [0.4, 0.3, 0.62], land: [0.72, 0.42, 0.62], colour: 0.9, haze: { amount: 0.3, colour: '#f08a9a' },
  water: { amount: 0.4, colour: '#5b4a8c' },
  sun: { colour: '#ff9fae', power: 1.9, from: [14, 10, 12] },
  ambient: { sky: '#c9b4ff', ground: '#8a5a7a', power: 0.8, env: 0.38 }, lamps: 0.55,
}
const SQUALL: Look = {
  ...DAY, sky: [0.42, 0.46, 0.5], land: [0.5, 0.56, 0.6], colour: 0.35, haze: { amount: 0.4, colour: '#8b9aa3' },
  sun: { colour: '#dbe8f0', power: 1.1, from: [-8, 22, 12] },
  ambient: { sky: '#c8d8e2', ground: '#8d8a80', power: 0.9, env: 0.45 }, rain: true, lamps: 0.45,
}
const NIGHT: Look = {
  ...DAY, sky: [0.05, 0.075, 0.2], land: [0.1, 0.15, 0.3], colour: 0.75,
  sun: { colour: '#9fc0ff', power: 0.95, from: [10, 20, 12] },
  ambient: { sky: '#7f9be0', ground: '#3b3d5c', power: 0.55, env: 0.16 }, night: true,
}

const DAWN: Look = {
  ...DAY, sky: [0.72, 0.62, 1.0], land: [1.08, 0.88, 0.92], colour: 1, haze: { amount: 0.36, colour: '#ffb9b0' },
  water: { amount: 0.3, colour: '#6fa3d0' },
  sun: { colour: '#ffe0b8', power: 2.6, from: [17, 11, 13] },
  ambient: { sky: '#e6dcff', ground: '#f0b8a0', power: 0.8, env: 0.55 },
}

/** Fog on the water: pale and close. */
const FOG: Look = {
  ...DAY, sky: [0.86, 0.9, 0.94], land: [0.86, 0.9, 0.94], colour: 0.45, haze: { amount: 0.66, colour: '#d5e0e6' }, water: { amount: 0.45, colour: '#9db7c2' },
  sun: { colour: '#f2f4ee', power: 1.5, from: [-10, 20, 13] },
  ambient: { sky: '#e6eef2', ground: '#b9b4a6', power: 1.0, env: 0.6 },
}
/** Ash in the air, the light of a fire somewhere behind it. */
const ASH: Look = {
  ...SQUALL, sky: [0.62, 0.42, 0.4], land: [0.72, 0.5, 0.44], colour: 0.55, haze: { amount: 0.42, colour: '#c77b5c' }, water: { amount: 0.5, colour: '#5d4f5c' },
  sun: { colour: '#ffb488', power: 1.7, from: [12, 14, 12] },
  ambient: { sky: '#e8c2b0', ground: '#6b4a42', power: 0.8, env: 0.42 }, rain: false, flakes: { colour: '#4a4244', fall: 1.1 },
}
const EMBER: Look = {
  ...NIGHT, sky: [0.3, 0.07, 0.09], land: [0.36, 0.14, 0.15], colour: 0.9, haze: { amount: 0.3, colour: '#8c2c1c' },
  sun: { colour: '#ff9a6a', power: 1.2, from: [10, 18, 12] },
  ambient: { sky: '#d98a7a', ground: '#4a2a2c', power: 0.6, env: 0.2 }, flakes: { colour: '#ff8a3a', fall: -1.6 },
}
const SNOWFALL: Look = {
  ...DAY, sky: [0.74, 0.8, 0.88], land: [0.8, 0.86, 0.94], colour: 0.5, haze: { amount: 0.45, colour: '#dfe9f2' }, water: { amount: 0.4, colour: '#6f97ad' },
  sun: { colour: '#eef5ff', power: 1.6, from: [-9, 20, 13] },
  ambient: { sky: '#e6f0fa', ground: '#c3cfdd', power: 1.0, env: 0.6 }, flakes: { colour: '#ffffff', fall: 1.5 },
}
const AURORA: Look = { ...NIGHT, sky: [0.05, 0.1, 0.2], ambient: { sky: '#86d8c8', ground: '#34485c', power: 0.62, env: 0.18 }, aurora: true }

/** What each world adds to every look of its own: the light thrown back by its ground, colder or darker water. */
const AIR: Record<WorldId, (l: Look) => Look> = {
  coast: (l) => l,
  isles: (l) => ({ ...l, ambient: { ...l.ambient, power: l.ambient.power * 0.92 }, sun: { ...l.sun, power: l.sun.power * 0.9 } }),
  volcano: (l) => ({ ...l, sun: { ...l.sun, power: l.sun.power * 1.12 } }),
  fjord: (l) => ({ ...l, water: l.water ?? { amount: 0.3, colour: '#3f86b4' }, ambient: { ...l.ambient, ground: l.night ? l.ambient.ground : '#cddcec' } }),
  wreck: (l) => ({ ...l, water: l.water ?? { amount: 0.28, colour: '#3b8094' }, sun: { ...l.sun, power: l.sun.power * 1.05 } }),
}

/** Twenty looks per world, in the order of its levels. The first ten of the coast have their own below. */
const DAYS: Record<WorldId, Look[]> = {
  coast: [DAY, DAY, MORNING, DAY, DAY, SUNSET, DUSK, SQUALL, NIGHT, DAWN, DAY, MORNING, DAY, DAY, SUNSET, FOG, DAY, DAY, NIGHT, DAWN],
  isles: [DAY, DAY, MORNING, DAY, DAY, DAY, SUNSET, DAY, MORNING, DAY, DUSK, DAY, DAY, DAWN, DAY, FOG, SUNSET, NIGHT, SQUALL, DAY],
  volcano: [DAY, DAY, ASH, DAY, MORNING, DAY, FOG, ASH, DAY, DAWN, DAY, SUNSET, DAY, ASH, DUSK, DAY, MORNING, EMBER, SQUALL, EMBER],
  fjord: [DAY, DAY, MORNING, DAY, SNOWFALL, DAY, DAY, SNOWFALL, DAWN, SUNSET, NIGHT, DAY, FOG, DAY, AURORA, DAY, DUSK, AURORA, SNOWFALL, DAWN],
  wreck: [DAY, DAY, SUNSET, DAY, MORNING, SQUALL, DAY, FOG, DAY, DAWN, DAY, DUSK, DAY, NIGHT, SQUALL, SUNSET, SQUALL, NIGHT, FOG, SUNSET],
}
/** Where the start looks in the painted strip, spread so that neighbours never share a view. */
const VIEWS = [1120, 760, 1360, 980, 560, 1240, 860, 1420, 1040, 660]

const OWN: Record<string, Look> = {
  home: { ...DAY, view: 1180 },
  'coast-1': DAY,
  'coast-2': { ...DAY, view: 1120 },
  'coast-3': { ...MORNING, view: 480 },
  'coast-4': { ...DAY, view: 1000, mirror: true },
  'coast-5': { ...DAY, view: 1400 },
  'coast-6': { ...SUNSET, view: 640 },
  'coast-7': { ...DUSK, view: 1300, mirror: true },
  'coast-8': { ...SQUALL, view: 760 },
  'coast-9': { ...NIGHT, view: 1010 },
  'coast-10': { ...DAWN, view: 1130, mirror: true },
}

export function lookOf(id: string): Look {
  if (OWN[id]) return OWN[id]
  const world = worldOf(id)
  const k = Number(id.split('-')[1]) - 1
  const look = DAYS[world][k]
  if (!look) return DAY
  return { ...AIR[world](look), view: VIEWS[(k * 3 + WORLDS.indexOf(world)) % VIEWS.length], mirror: k % 4 === 1 || k % 4 === 2 }
}
