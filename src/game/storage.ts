import { ITEMS, SLOTS, freshProgress, itemById, type Progress } from './logic/rewards.ts'

// The versioned save in localStorage. Whatever comes back is checked field by field, so an old, foreign or damaged
// save never breaks the game.

export interface Save extends Progress {
  v: 1
  sound: boolean
  music: boolean
  lang: 'en' | 'cs' | null
}

const KEY = 'ruffo/save'

export const freshSave = (): Save => ({ v: 1, ...freshProgress(), sound: true, music: true, lang: null })

const whole = (x: unknown, fallback: number): number => (typeof x === 'number' && Number.isFinite(x) ? Math.floor(x) : fallback)

export function parseSave(raw: string | null): Save {
  const save = freshSave()
  if (!raw) return save
  let s: Record<string, unknown>
  try {
    s = JSON.parse(raw) as Record<string, unknown>
  } catch {
    return save
  }
  if (!s || typeof s !== 'object' || s.v !== 1) return save
  save.shells = Math.max(0, whole(s.shells, 0))
  if (s.stars && typeof s.stars === 'object') {
    for (const [id, bits] of Object.entries(s.stars)) if (whole(bits, 0) > 0) save.stars[id] = whole(bits, 0) & 7
  }
  if (Array.isArray(s.owned)) save.owned = ITEMS.map((i) => i.id).filter((id) => (s.owned as unknown[]).includes(id))
  const wearing = (s.wearing ?? {}) as Record<string, unknown>
  for (const slot of SLOTS) {
    const id = wearing[slot]
    if (typeof id === 'string' && save.owned.includes(id) && itemById(id)?.slot === slot) save.wearing[slot] = id
  }
  const daily = (s.daily ?? {}) as Record<string, unknown>
  save.daily = { day: whole(daily.day, -1), streak: Math.max(0, whole(daily.streak, 0)) }
  if (typeof s.sound === 'boolean') save.sound = s.sound
  if (typeof s.music === 'boolean') save.music = s.music
  if (s.lang === 'en' || s.lang === 'cs') save.lang = s.lang
  return save
}

export function load(): Save {
  try {
    return parseSave(localStorage.getItem(KEY))
  } catch {
    return freshSave()
  }
}

export function store(s: Save): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(s))
  } catch {
    // Private mode or full storage: play on without saving.
  }
}
