import type { WorldId } from './recipes.ts'

// What each world's track is built and dressed with. Piece names are those of the Blender kits (tools/blender).

export interface Style {
  /** The stone of the quays from its darkest to its lightest shade; undefined = the sand stone as modelled. */
  stone?: [string, string]
  /** The rocks in the surf. */
  rock?: [string, string]
  /** What shows between the blocks. */
  core: string
  /** Multipliers on the wood and on the leaves. */
  wood: [number, number, number]
  leaf: [number, number, number]
  /** Big things on the long quays, in turn. */
  landmarks: string[]
  /** Smaller things along the back, plants between them, tufts in the joints, things hanging over the front. */
  clutter: string[]
  plants: string[]
  tufts: string[]
  vines: string[]
  /** Clay pots with flowers. */
  pots: boolean
}

const COAST: Style = {
  core: '#a8845a', wood: [1, 1, 1], leaf: [1, 1, 1], landmarks: ['arch'], clutter: ['amphora', 'barrel', 'barrel'],
  plants: ['leaves_a', 'leaves_b', 'leaves_flower'], tufts: ['grass'], vines: ['vine_a', 'vine_b'], pots: true,
}

export const STYLES: Record<WorldId, Style> = {
  coast: COAST,
  isles: {
    ...COAST, stone: ['#8f8a90', '#fbf6ea'], rock: ['#6e5746', '#e3caa4'], core: '#c9c2b8', wood: [1.5, 1.75, 2.3], leaf: [1.25, 1.02, 1.1],
    landmarks: ['mill', 'arch'], clutter: ['amphora', 'lavender', 'amphora'], plants: ['lavender', 'leaves_flower', 'leaves_b', 'lavender'],
  },
  volcano: {
    ...COAST, stone: ['#221e29', '#7d7480'], rock: ['#201d27', '#6f6672'], core: '#2b2730', wood: [1.35, 1.35, 1.1], leaf: [0.95, 1.08, 0.9],
    landmarks: ['palm', 'basalt_a', 'palm'], clutter: ['torch', 'basalt_b', 'amphora', 'torch'], plants: ['fern', 'leaves_b', 'fern', 'leaves_flower'], pots: false,
  },
  fjord: {
    ...COAST, stone: ['#364158', '#b4c0d2'], rock: ['#2c364b', '#93a1b8'], core: '#465269', wood: [0.95, 0.95, 1.05], leaf: [0.7, 0.85, 1],
    landmarks: ['pine_a', 'pine_a'], clutter: ['snow_a', 'barrel', 'pine_b', 'snow_a'], plants: ['snow_b', 'pine_b', 'snow_a', 'snow_b'], tufts: ['snow_b'], vines: ['icicles'], pots: false,
  },
  wreck: {
    ...COAST, stone: ['#2b2723', '#8d8270'], rock: ['#2c2825', '#938779'], core: '#4e463e', wood: [0.95, 1.12, 1.45], leaf: [1.35, 1.0, 0.8],
    landmarks: ['ribs', 'mast', 'arch'], clutter: ['chest', 'barrel', 'coral', 'barrel'], plants: ['leaves_a', 'coral', 'leaves_b'], pots: false,
  },
}
