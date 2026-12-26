import type { Level } from '../game/logic/run.ts'
import made from './levels.json' with { type: 'json' }
import { Track } from './track.ts'

// Coast 1-1, "Harbour Steps": stone quays over the sea, a wooden pier, low floating blocks.
// Ground tops sit at y = 1; the sea is at y = 0. Every climb fits one plain jump (at most about 2.4 up);
// the wing flap is a help, never a must. Floating planks hang at least 2 above the ground, so Ruffo walks under them.
const quay = (x: number, w: number, top = 1) => ({ x, y: top - 2, w, h: 2 })
const block = (x: number, y: number, w = 1, h = 1) => ({ x, y, w, h })

// It teaches one thing at a time, and the first mistakes cost nothing: a step to jump on, a gap with a ledge in it, a crate
// for the bill, a crab on its own, a real gap with a flag right behind it, and shells that take a wing flap.
const REST = 19.9
const coast1: Level = {
  id: 'coast-1',
  gentle: true,
  solids: [
    quay(0, 16.2),
    block(9.4, 1, 2.2, 1),
    block(16.2, -0.4, 2.4, 0.7),
    quay(18.6, 13.4),
    quay(34.4, 6.6),
    ...[
      quay(23, 4.9, 2),
      quay(29.5, 3.4, 3),
      block(34.2, 3.2, 2.4, 0.5),
      quay(38, 8.4),
      block(41, 3, 3, 0.5),
      quay(48.4, 4.9, 1.5),
      quay(55, 3.6, 2.2),
      quay(60, 10.4),
      block(63, 3, 2.5, 0.5),
      block(66.5, 4.6, 2.5, 0.5),
      quay(72.2, 5.4, 1.8),
      quay(79.5, 12),
    ].map((s) => ({ ...s, x: s.x + REST })),
  ],
  shells: [
    { x: 4.4, y: 2 }, { x: 5.8, y: 2 }, { x: 10.5, y: 3.6 }, { x: 17.4, y: 3.2 }, { x: 22.5, y: 1.5 }, { x: 33.2, y: 3.2 },
    { x: 37.4, y: 5.2 }, { x: 38.6, y: 5.2 },
    ...[
      { x: 24.5, y: 3 }, { x: 31, y: 4 }, { x: 35, y: 4.4 }, { x: 42.5, y: 4.2 }, { x: 47.5, y: 4 }, { x: 56.6, y: 3.2 },
      { x: 64.2, y: 4.2 }, { x: 67.7, y: 5.8 }, { x: 71, y: 4.8 }, { x: 74.6, y: 2.8 }, { x: 84, y: 2 }, { x: 68.5, y: 1.5 },
    ].map((s) => ({ ...s, x: s.x + REST })),
  ],
  enemies: [
    { kind: 'crab', x0: 26.4, x1: 30, y: 1 },
    ...([
      { kind: 'crab', x0: 40, x1: 45, y: 1 },
      { kind: 'crab', x0: 61, x1: 66, y: 1 },
      { kind: 'crab', x0: 81, x1: 86, y: 1 },
    ] as const).map((e) => ({ ...e, x0: e.x0 + REST, x1: e.x1 + REST })),
  ],
  // Crates break under the bill; these two hide a shell.
  crates: [{ x: 22, y: 1, shell: 4 }, { x: 68 + REST, y: 1, shell: 19 }],
  start: { x: 2, y: 1 },
  checkpoints: [{ x: 35.4, y: 1 }, { x: 39 + REST, y: 1 }, { x: 61 + REST, y: 1 }],
  goal: { x: 88 + REST, y: 1 },
  hints: [
    { kind: 'go', x0: 0, x1: 3.6 }, { kind: 'jump', x0: 6.4, x1: 9.6 }, { kind: 'jump', x0: 13.6, x1: 16.6 },
    { kind: 'peck', x0: 19.2, x1: 22.4, of: 0 }, { kind: 'stomp', x0: 23, x1: 31, of: 0 }, { kind: 'flap', x0: 35, x1: 39.4, of: 6 },
  ],
  waterY: 0,
  length: 92 + REST,
}

// 2, "Sail Drums": a drum throws Ruffo where no jump reaches.
const drums = new Track('coast-2')
  .quay(9, 1, { shells: [[5, 1], [6.5, 1]], drums: [7.6] })
  .gap(2, { shells: [[0.4, 5.2]] })
  .quay(6, 4.5, { shells: [[2, 1], [3.5, 1]], crabs: [[2.5, 5]] })
  .gap(3, { shells: [[1.5, 5]] })
  .quay(8, 1, { drums: [4], shells: [[4.5, 3], [4.5, 4.4]], flag: true })
  .above(5.6, 2.8, 5, [[1.4, 1]])
  .gap(3)
  .quay(4, 2, { shells: [[2, 1]] })
  .gap(3.2, { gulls: [[-0.5, 3.6, 4.6]], shells: [[1.6, 4]] })
  .quay(9, 1, { crabs: [[2, 5]], drums: [7.4], shells: [[7.9, 3.4]] })
  .gap(2.4, { shells: [[1, 6.4]] })
  .deck(3, 5, { shells: [[1.5, 1]] })
  .gap(2.6, { shells: [[1.3, 5.4]] })
  .deck(3, 3.4)
  .gap(3)
  .finish(1, { crabs: [[2, 6]], shells: [[4, 2.4]] })

// 3, "Ferry": rafts over wide water.
const ferry = new Track('coast-3')
  .quay(8, 1, { shells: [[5, 1]], crabs: [[4.5, 7]] })
  .gap(1)
  .raft(3, 0.9, 4, 0, 5)
  .gap(1.2, { shells: [[-4, 2.6], [-1.5, 2.6]] })
  .quay(4, 1, { shells: [[2, 1]] })
  .gap(1)
  .raft(2.6, 1.2, 0, 2.6, 4.5)
  .gap(1.2, { shells: [[-2.4, 5.2]] })
  .quay(7, 3, { crabs: [[2, 5.5]], shells: [[3, 2.4]], flag: true })
  .gap(1.2)
  .raft(3, 2.4, 4.5, 0, 5.5, 0.5)
  .gap(1, { shells: [[-5.5, 4], [-3, 4]], gulls: [[-7, -1, 5.4]] })
  .quay(4, 2, { crates: [[2.4, true]] })
  .gap(1)
  .raft(2.6, 1, 3.5, 0, 4.4)
  .gap(0.8, { shells: [[-3, 2.6]] })
  .raft(2.6, 1, 3.5, 0, 4.4, 0.5)
  .gap(1.2, { shells: [[-3, 2.6]] })
  .finish(1, { crabs: [[2.5, 6.5]], shells: [[3, 1], [4.5, 1]] })

// 4, "Rotten Planks": keep moving or go swimming.
const rot = new Track('coast-4')
  .quay(8, 1, { shells: [[5, 1]] })
  .gap(1).rotten(4, 1.6, 1.2, 0.6, 0, true).gap(1)
  .quay(5, 1, { crabs: [[1.5, 3.8]] })
  .gap(1.2).rotten(4, 1.5, 1.6, 0.7, 0.8, true).gap(1.4)
  .quay(6, 3.5, { shells: [[3, 1]], crates: [[4, true]], flag: true })
  .gap(1.6).rotten(3, 1.4, 3, 1.6, -0.3, true)
  .gap(1.6, { gulls: [[-6, 0, 5.2]] })
  .quay(4, 1.5, { shells: [[2, 2.4]] })
  .gap(1).rotten(6, 1.3, 1.6, 0.8, 0, true).gap(1.2)
  .finish(1, { crabs: [[2, 6.5]] })

// 5, "Urchin Alley": look before you step.
const urchins = new Track('coast-5')
  .quay(12, 1, { urchins: [6, 9.5], shells: [[6, 2.4], [9.5, 2.4]] })
  .gap(2.6, { shells: [[1.3, 3.2]] })
  .quay(10, 1, { urchins: [3.8, 7.8], shells: [[3.8, 2.6], [5.8, 1], [7.8, 2.4]] })
  .gap(2.4)
  .deck(3, 2.4, { shells: [[1.5, 1]] })
  .gap(2.4)
  .quay(12.4, 1, { crabs: [[4.4, 8]], urchins: [10.2], shells: [[6.6, 2.6], [10.2, 2.4]], flag: true })
  .above(5.2, 3, 3.9, [[0.8, 1], [2.2, 1]])
  .gap(3, { gulls: [[-0.5, 3.4, 4.2]] })
  .quay(9.6, 1.8, { urchins: [2.6, 5.8], crates: [[7.8, true]], shells: [[5.8, 2.6]] })
  .gap(3)
  .finish(1, { urchins: [3, 5.4], shells: [[3, 2.4], [5.4, 2.4]] })

// 6, "Lifts": up the hanging decks and down again.
const lifts = new Track('coast-6')
  .quay(8, 1, { crabs: [[4.5, 7]], shells: [[5.5, 2.4]] })
  .gap(0.8)
  .raft(2.6, 1.2, 0, 4, 5)
  .gap(0.8, { shells: [[-2.1, 6.6]] })
  .quay(5, 5, { shells: [[2.5, 1]] })
  .gap(1)
  .raft(2.6, 5, 0, 3.4, 4.6)
  .gap(1, { shells: [[-2.3, 9.8]] })
  .deck(4, 8.2, { shells: [[1.2, 1], [2.8, 1]] })
  .gap(1.2)
  .raft(2.8, 7.2, 3.6, 0, 5)
  .gap(1.2, { gulls: [[-6, -0.5, 9.8]], shells: [[-3.2, 8.8]] })
  .quay(6, 6, { crabs: [[1.5, 4.5]], flag: true, shells: [[4.8, 1]] })
  .gap(2.4, { shells: [[1.2, 6.4]] })
  .deck(3, 4.2)
  .gap(2.4, { shells: [[1.2, 4.6]] })
  .deck(3, 2.4)
  .gap(2.4)
  .finish(1, { crabs: [[2.5, 6.5]], shells: [[4, 2.4]] })

// 7, "Gull Heights": high decks, gulls to step on.
const gulls = new Track('coast-7')
  .quay(9, 1, { drums: [7], shells: [[7.5, 3.2], [7.5, 4.6]] })
  .gap(2.6)
  .deck(4, 5, { shells: [[2, 1]] })
  .gap(3, { gulls: [[-0.8, 3.4, 6.9]], shells: [[1.5, 8.4]] })
  .deck(3, 5.4, { shells: [[1.5, 1]] })
  .gap(3, { gulls: [[-0.5, 3.6, 7]], shells: [[1.5, 8.4]] })
  .deck(4, 5.8, { crates: [[2.6, true]] })
  .gap(3)
  .quay(8, 4, { crabs: [[2.5, 6]], flag: true, shells: [[4, 2.5]] })
  .gap(3.2, { gulls: [[0, 3.4, 5.6]] })
  .deck(3, 4.4, { shells: [[1.5, 1]] })
  .gap(2.8, { gulls: [[-0.4, 3, 5.6]], shells: [[1.4, 6.6]] })
  .deck(3, 3)
  .gap(3)
  .finish(1, { drums: [2.6], shells: [[3.1, 4], [3.1, 5.4], [6, 1]], crabs: [[5, 8]] })

// 8, "Squall": rotten planks between rafts, in the rain.
const squall = new Track('coast-8')
  .quay(7, 1, { shells: [[5, 1]] })
  .gap(1.2).rotten(3, 1.5, 1.4, 0.8, 0.4, true).gap(1)
  .raft(2.6, 1.8, 3.4, 0, 4.4)
  .gap(1).rotten(2, 1.5, 1.6, 0.9, 0, true).gap(1)
  .quay(7, 1.5, { urchins: [2.8], crates: [[5.2, true]], shells: [[2.8, 2.4]], flag: true })
  .gap(1)
  .raft(2.6, 1.5, 0, 3, 4.4)
  .gap(1).rotten(4, 1.4, 4.4, 1, -0.5, true).gap(1.6)
  .quay(4, 2, { drums: [2.6], shells: [[3.1, 4.4]] })
  .gap(2)
  .deck(3, 5.6, { shells: [[1.5, 1]] })
  .gap(1.6).rotten(3, 1.4, 4.6, 1.2, -0.8, true).gap(2)
  .finish(1, { crabs: [[2, 6]], shells: [[4, 2.4]] })

// 9, "Lantern Night": crabs, crates and urchins by lantern light.
const night = new Track('coast-9')
  .quay(12, 1, { crabs: [[5, 7.5], [8.5, 11]], shells: [[6.2, 2.5], [9.8, 2.5]] })
  .gap(3, { shells: [[1.5, 3.3]] })
  .quay(9, 1.6, { crates: [[3, true], [6, false]], crabs: [[4.8, 5.4]], shells: [[7.8, 1]] })
  .gap(1)
  .raft(2.8, 1.4, 3.6, 0, 4.8)
  .gap(1.2, { shells: [[-3, 3]] })
  .quay(11, 1, { urchins: [3], crabs: [[5, 8]], drums: [9.4], shells: [[3, 2.4], [6.4, 2.6], [9.9, 4]], flag: true })
  .gap(1.8)
  .deck(3.4, 5, { shells: [[1, 1], [2.4, 1]] })
  .gap(2.6, { gulls: [[-0.6, 3, 6.2]] })
  .deck(3, 3.6, { shells: [[1.5, 1]] })
  .gap(2.8)
  .finish(1.4, { crabs: [[2, 6.5]], crates: [[7.2, true]], shells: [[4, 2.5]] }, 14)

// 10, "Big Beak Bay": a bit of everything.
const bay = new Track('coast-10')
  .quay(8, 1, { crabs: [[4.4, 6]], drums: [6.6], shells: [[7.1, 3.4], [7.1, 4.8]] })
  .gap(2)
  .deck(3, 5, { shells: [[1.5, 1]] })
  .gap(1.4).rotten(4, 1.4, 4.6, 1, 0, true).gap(1.2)
  .quay(6, 3.6, { urchins: [3.2], shells: [[3.2, 2.4]] })
  .gap(1)
  .raft(2.8, 3.2, 4, 0, 5)
  .gap(1.2, { gulls: [[-6.5, -1, 6]], shells: [[-3, 4.8]] })
  .quay(9, 2, { crabs: [[2.5, 4.5]], crates: [[6, true]], flag: true, shells: [[3.5, 2.5]] })
  .gap(1)
  .raft(3, 2.2, 0, 4, 5)
  .gap(0.8, { shells: [[-2.3, 7.6]] })
  .deck(3.8, 5.4, { shells: [[1.7, 1]] })
  .gap(2.8, { gulls: [[-0.4, 3.2, 7]] })
  .deck(3, 4.4)
  .gap(1).rotten(3, 1.6, 3.8, 0.8, -0.6, true).gap(1.2)
  .finish(1, { crabs: [[2.5, 6]], urchins: [7.4], shells: [[4.2, 2.5], [7.4, 2.4]] }, 15)

/** The ten above by hand, the other ninety from recipes.ts by tools/levels.ts. */
export const levels: Level[] = [coast1, drums, ferry, rot, urchins, lifts, gulls, squall, night, bay, ...(made as Level[])]
