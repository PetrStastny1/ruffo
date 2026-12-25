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
  rain?: boolean
  /** Which part of the painted coast is behind the start (pixel column of the 1888 px strip), and whether it is mirrored. */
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
  ambient: { sky: '#c9b4ff', ground: '#8a5a7a', power: 0.8, env: 0.38 },
}
const SQUALL: Look = {
  ...DAY, sky: [0.42, 0.46, 0.5], land: [0.5, 0.56, 0.6], colour: 0.35, haze: { amount: 0.4, colour: '#8b9aa3' },
  sun: { colour: '#dbe8f0', power: 1.1, from: [-8, 22, 12] },
  ambient: { sky: '#c8d8e2', ground: '#8d8a80', power: 0.9, env: 0.45 }, rain: true,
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

export const LOOKS: Record<string, Look> = {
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
export const lookOf = (id: string): Look => LOOKS[id] ?? DAY

export const NAMES: Record<string, string> = {
  'coast-1': 'Harbour Steps', 'coast-2': 'Sail Drums', 'coast-3': 'Ferry', 'coast-4': 'Rotten Planks', 'coast-5': 'Urchin Alley',
  'coast-6': 'Lifts', 'coast-7': 'Gull Heights', 'coast-8': 'Squall', 'coast-9': 'Lantern Night', 'coast-10': 'Big Beak Bay',
}
