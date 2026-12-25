import { BufferAttribute, BufferGeometry, CanvasTexture, Points, PointsMaterial } from 'three'

// Snow, ash or sparks in the air round the camera. Every flake has its place in the world and is wrapped round the view,
// so the air does not move along with the player.

const COUNT = 280
const WIDE = 30
const HIGH = 17

const spread = (i: number, n: number): number => { const v = Math.sin(i * 12.9898 + n * 78.233) * 43758.5453; return v - Math.floor(v) }
const wrap = (v: number, size: number): number => v - Math.floor(v / size) * size

let dot: CanvasTexture | null = null
function round(): CanvasTexture {
  if (dot) return dot
  const c = document.createElement('canvas')
  c.width = c.height = 32
  const g = c.getContext('2d')!
  const grad = g.createRadialGradient(16, 16, 0, 16, 16, 16)
  grad.addColorStop(0, '#ffffff')
  grad.addColorStop(0.55, 'rgba(255,255,255,0.85)')
  grad.addColorStop(1, 'rgba(255,255,255,0)')
  g.fillStyle = grad
  g.fillRect(0, 0, 32, 32)
  return (dot = new CanvasTexture(c))
}

export class Flakes {
  readonly points: Points
  private fall: number
  private pos = new Float32Array(COUNT * 3)

  constructor(colour: string, fall: number) {
    this.fall = fall
    const g = new BufferGeometry()
    g.setAttribute('position', new BufferAttribute(this.pos, 3))
    this.points = new Points(g, new PointsMaterial({ color: colour, size: 0.2, map: round(), transparent: true, opacity: 0.9, depthWrite: false }))
    this.points.frustumCulled = false
    this.points.renderOrder = 4
  }

  frame(time: number, camX: number, camY: number): void {
    for (let i = 0; i < COUNT; i++) {
      const z = spread(i, 3) * 9 - 5
      const sway = Math.sin(time * (0.6 + spread(i, 5)) + i) * 0.4
      this.pos[i * 3] = wrap(spread(i, 1) * WIDE - time * 0.5 + sway - camX, WIDE) - WIDE / 2 + camX
      this.pos[i * 3 + 1] = wrap(spread(i, 2) * HIGH - time * this.fall * (0.7 + spread(i, 4) * 0.6) - camY, HIGH) - HIGH / 2 + camY
      this.pos[i * 3 + 2] = z
    }
    this.points.geometry.attributes.position.needsUpdate = true
  }
}
