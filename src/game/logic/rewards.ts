// What the shells are for: a wallet, accessories to buy, stars per level that build Ruffo's statue, a daily chest.
// Pure rules: no DOM, no clock (days arrive as numbers), no storage. Accessories only change how Ruffo is dressed,
// never his colours and never how the game plays.

export type Slot = 'hat' | 'eyes' | 'neck'
export const SLOTS: readonly Slot[] = ['hat', 'eyes', 'neck']

export interface Item { id: string; slot: Slot; price: number }

/** Everything in the shop, cheapest first. */
export const ITEMS: readonly Item[] = [
  { id: 'sailor', slot: 'hat', price: 30 },
  { id: 'scarf', slot: 'neck', price: 45 },
  { id: 'shades', slot: 'eyes', price: 60 },
  { id: 'boater', slot: 'hat', price: 80 },
  { id: 'bow', slot: 'neck', price: 100 },
  { id: 'captain', slot: 'hat', price: 130 },
  { id: 'monocle', slot: 'eyes', price: 160 },
  { id: 'ring', slot: 'neck', price: 190 },
  { id: 'pirate', slot: 'hat', price: 230 },
  { id: 'stars', slot: 'eyes', price: 270 },
  { id: 'tophat', slot: 'hat', price: 320 },
  { id: 'medal', slot: 'neck', price: 400 },
  { id: 'crown', slot: 'hat', price: 600 },
] as const

export const itemById = (id: string): Item | undefined => ITEMS.find((i) => i.id === id)

export type Wearing = Record<Slot, string | null>

export interface Daily {
  /** Day number of the last chest, or -1. */
  day: number
  /** How many days in a row, that one included. */
  streak: number
}

/** Stars are earned one by one, in any run: 1 = finished, 2 = every shell, 4 = never fell into the sea. */
export type StarBits = number
export const starCount = (bits: StarBits): number => (bits & 1) + ((bits >> 1) & 1) + ((bits >> 2) & 1)

export interface Progress {
  shells: number
  /** Star bits per level id. */
  stars: Record<string, StarBits>
  owned: string[]
  wearing: Wearing
  daily: Daily
}

export const freshProgress = (): Progress => ({
  shells: 0, stars: {}, owned: [], wearing: { hat: null, eyes: null, neck: null }, daily: { day: -1, streak: 0 },
})

/** A finished run: its shells go to the wallet, new stars are kept. Returns what was new. */
export function bank(p: Progress, levelId: string, shells: number, bits: StarBits): { shells: number; newStars: StarBits } {
  const before = p.stars[levelId] ?? 0
  p.shells += shells
  p.stars[levelId] = before | bits
  return { shells, newStars: bits & ~before }
}

/** The first `reached` levels are open: every finished one and the one after. */
export function openLevels(p: Progress, ids: readonly string[]): number {
  let n = 0
  while (n < ids.length && (p.stars[ids[n]] ?? 0) & 1) n++
  return Math.min(ids.length, n + 1)
}

export const totalStars = (p: Progress, ids: readonly string[]): number => ids.reduce((sum, id) => sum + starCount(p.stars[id] ?? 0), 0)

export function buy(p: Progress, id: string): boolean {
  const item = itemById(id)
  if (!item || p.owned.includes(id) || p.shells < item.price) return false
  p.shells -= item.price
  p.owned.push(id)
  p.wearing[item.slot] = id
  return true
}

/** Put an owned thing on, or take it off when it is on already. */
export function wear(p: Progress, id: string): boolean {
  const item = itemById(id)
  if (!item || !p.owned.includes(id)) return false
  p.wearing[item.slot] = p.wearing[item.slot] === id ? null : id
  return true
}

/** The cheapest thing not owned yet, and how far the wallet is towards it (0–1). */
export function nextItem(p: Progress): { item: Item; share: number } | null {
  const item = ITEMS.find((i) => !p.owned.includes(i.id))
  return item ? { item, share: Math.min(1, p.shells / item.price) } : null
}

// ---------- a second chance ----------

/** Shells to go on from the last checkpoint after the last heart, once per run. */
export const SECOND_CHANCE = 20

// ---------- the statue ----------

/** Shares of all stars at which the statue gets its next piece. */
export const STATUE_STEPS: readonly number[] = [0.1, 0.25, 0.45, 0.65, 0.85, 1]

export interface Statue {
  /** 0 = only the plinth … STATUE_STEPS.length = finished and gilded. */
  stage: number
  /** Stars needed for the next stage, or null when it is finished. */
  next: number | null
}

export function statue(stars: number, levels: number): Statue {
  const needs = STATUE_STEPS.map((s) => Math.ceil(s * levels * 3))
  const stage = needs.filter((n) => stars >= n).length
  return { stage, next: needs[stage] ?? null }
}

// ---------- the daily chest ----------

/** Shells on the 1st … 7th day in a row; then it starts again. */
export const CHEST: readonly number[] = [10, 15, 20, 25, 30, 40, 60]

/** The player's own calendar day as a number. */
export const dayNumber = (ms: number, offsetMinutes: number): number => Math.floor((ms - offsetMinutes * 60_000) / 86_400_000)

/** Which chest is next (0–6) and whether it can be opened today. A clock set back gives nothing. */
export function chest(d: Daily, day: number): { index: number; ready: boolean } {
  const streak = d.day === day || d.day === day - 1 ? d.streak : 0
  if (d.day >= day) return { index: Math.max(0, d.streak - 1) % CHEST.length, ready: false }
  return { index: streak % CHEST.length, ready: true }
}

export function openChest(p: Progress, day: number): number {
  const { index, ready } = chest(p.daily, day)
  if (!ready) return 0
  p.daily = { day, streak: p.daily.day === day - 1 ? p.daily.streak + 1 : 1 }
  p.shells += CHEST[index]
  return CHEST[index]
}
