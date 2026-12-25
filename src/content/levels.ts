import type { Level } from '../game/logic/run.ts'

// Coast 1-1, "Harbour Steps": stone quays over the sea, a wooden pier, low floating blocks.
// Ground tops sit at y = 1; the sea is at y = 0. Every climb fits one plain jump (at most about 2.4 up);
// the wing flap is a help, never a must. Floating planks hang at least 2 above the ground, so Ruffo walks under them.
const quay = (x: number, w: number, top = 1) => ({ x, y: top - 2, w, h: 2 })
const block = (x: number, y: number, w = 1, h = 1) => ({ x, y, w, h })

export const coast1: Level = {
  id: 'coast-1',
  solids: [
    quay(0, 12),
    quay(14.5, 6),
    quay(23, 4, 2),
    quay(29.5, 3, 3),
    block(34, 3.2, 2, 0.5),
    quay(38, 8),
    block(41, 3, 3, 0.5),
    quay(49, 3, 1.5),
    quay(54.5, 2, 2.5),
    quay(60, 10),
    block(63, 3, 2.5, 0.5),
    block(66.5, 4.6, 2.5, 0.5),
    quay(73, 3, 2),
    quay(79.5, 12),
  ],
  shells: [
    { x: 7, y: 2 }, { x: 8.5, y: 2 }, { x: 13.2, y: 3 },
    { x: 18.5, y: 1.5 }, { x: 24.5, y: 3 }, { x: 31, y: 4 },
    { x: 35, y: 4.4 }, { x: 42.5, y: 4.2 }, { x: 47.5, y: 4 },
    { x: 55.5, y: 3.5 }, { x: 64.2, y: 4.2 }, { x: 67.7, y: 5.8 },
    { x: 71, y: 4.8 }, { x: 74.5, y: 3 }, { x: 84, y: 2 }, { x: 68.5, y: 1.5 },
  ],
  // Crabs on the long quays, gulls gliding over three gaps.
  enemies: [
    { kind: 'crab', x0: 8, x1: 11, y: 1 },
    { kind: 'crab', x0: 15.5, x1: 17, y: 1 },
    { kind: 'crab', x0: 40, x1: 45, y: 1 },
    { kind: 'gull', x0: 45.5, x1: 50, y: 4.6 },
    { kind: 'crab', x0: 61, x1: 66, y: 1 },
    { kind: 'gull', x0: 70, x1: 74, y: 5 },
    { kind: 'crab', x0: 81, x1: 86, y: 1 },
  ],
  // Crates break under the bill; two hide a shell.
  crates: [{ x: 18, y: 1, shell: 3 }, { x: 68, y: 1, shell: 15 }],
  start: { x: 2, y: 1 },
  checkpoints: [{ x: 39, y: 1 }, { x: 61, y: 1 }],
  goal: { x: 88, y: 1 },
  waterY: 0,
  length: 92,
}

export const levels: Level[] = [coast1]
