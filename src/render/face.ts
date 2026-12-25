import {
  type BufferGeometry, CanvasTexture, CapsuleGeometry, CircleGeometry, DoubleSide, Group, Mesh, MeshStandardMaterial, type Object3D, Quaternion, SphereGeometry, Sprite,
  SpriteMaterial, SRGBColorSpace, TorusGeometry,
} from 'three'

// Ruffo's grimaces. The Meshy model is one painted mesh with no face shapes, so a small face rig rides on his skull:
// two eyeballs with pupils, upper and lower lids in his feather blue and thick brows, where the painted eyes used to be
// (tools/ruffo-eyes.py took those out of the texture, so there is never a second pair behind these).
// Moods blend smoothly; small comic signs (a cross vein, a sweat drop, circling stars) pop above his head.

export type Mood = 'grumpy' | 'angry' | 'shock' | 'hurt' | 'smug' | 'pleased' | 'laugh' | 'focus' | 'dizzy'

/** One eye's pose. up/low: lid rotation (more = more closed); tilt: angry slant of the upper lid; brow: raise; ang: brow slant (more = angrier). */
interface EyePose { up: number; low: number; tilt: number; brow: number; ang: number; pupil: number; big: number }
const P = (up: number, low: number, tilt: number, brow: number, ang: number, pupil = 1, big = 1): EyePose => ({ up, low, tilt, brow, ang, pupil, big })

/** [eye on Ruffo's right, eye on his left]. */
const MOODS: Record<Mood, [EyePose, EyePose]> = {
  grumpy: [P(0.05, 1.1, 0.3, 0, 0.35), P(0.05, 1.1, 0.3, 0, 0.35)],
  angry: [P(0.25, 1.0, 0.5, -0.4, 0.7, 0.85), P(0.25, 1.0, 0.5, -0.4, 0.7, 0.85)],
  shock: [P(-1.2, 1.3, 0, 1.6, -0.35, 0.55, 1.35), P(-1.2, 1.3, 0, 1.6, -0.35, 0.55, 1.35)],
  hurt: [P(0.5, 0.05, -0.3, 0.6, -0.6), P(0.5, 0.05, -0.3, 0.6, -0.6)],
  smug: [P(0.5, 1.05, 0.1, -0.2, 0.2), P(0.1, 1.0, -0.1, 1.0, -0.3)],
  pleased: [P(0.3, -0.05, -0.1, 0.5, -0.2, 1, 1.12), P(0.3, -0.05, -0.1, 0.5, -0.2, 1, 1.12)],
  laugh: [P(0.2, -0.25, -0.2, 0.9, -0.3), P(0.2, -0.25, -0.2, 0.9, -0.3)],
  focus: [P(0.35, 0.95, 0.4, -0.3, 0.6, 0.8), P(0.35, 0.95, 0.4, -0.3, 0.6, 0.8)],
  dizzy: [P(0.35, 0.8, -0.2, 0.7, -0.4, 0.7), P(0.35, 0.8, -0.2, 0.7, -0.4, 0.7)],
}

/** Eye centres on the skull and how far they turn outwards, fitted to the painted eyes the Meshy model came with. */
const EYES = [{ x: 0.103, y: -0.127, z: 0.137, side: 1 }, { x: -0.103, y: -0.127, z: 0.137, side: -1 }]
const TURN = 0.88
const R = 0.066
/** The eyeball is wide and flat, like the painted one. */
const SHAPE = [1.22, 0.84, 0.56] as const

/**
 * What moves Ruffo's head. In the Meshy rig the head and the bill hang on the NECK bone; the head bone moves only the
 * crest. Whatever has to sit still on the head (eyes, hats, glasses) goes into this group: the head bone's resting place,
 * carried by the neck.
 */
export function skullOf(model: Object3D): Object3D | null {
  let head: Object3D | undefined
  model.traverse((o) => { if ((o as { isBone?: boolean }).isBone && /head$/i.test(o.name)) head = o })
  if (!head?.parent) return null
  const old = head.parent.getObjectByName('skull')
  if (old) return old
  const skull = new Group()
  skull.name = 'skull'
  skull.position.copy(head.position)
  skull.quaternion.copy(head.quaternion)
  head.parent.add(skull)
  return skull
}

/** A patch lying on the eyeball at `lift` radii, its middle at the origin so that it can be scaled there. */
function patch(a: number, b: number, lift: number): BufferGeometry {
  const g = new CircleGeometry(1, 28)
  const p = g.attributes.position
  // The circle has only a middle and a rim, which is flat enough for something this small and clears the ball.
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i) * a, y = p.getY(i) * b
    p.setXYZ(i, x * R, y * R, (Math.sqrt(lift * lift - x * x - y * y) - lift) * R)
  }
  g.computeVertexNormals()
  return g
}

interface Eye { side: number; ball: Group; up: Mesh; upPivot: Group; low: Mesh; gaze: Group; pupil: Group; brow: Mesh; pose: EyePose }

function signTexture(draw: (g: CanvasRenderingContext2D) => void): CanvasTexture {
  const c = document.createElement('canvas')
  c.width = c.height = 128
  const g = c.getContext('2d')!
  g.lineCap = g.lineJoin = 'round'
  draw(g)
  const t = new CanvasTexture(c)
  t.colorSpace = SRGBColorSpace
  return t
}

const VEIN = signTexture((g) => {
  const arcs = () => {
    for (const [x, y, a] of [[22, 22, 0], [106, 22, 1], [106, 106, 2], [22, 106, 3]] as const) {
      g.beginPath()
      g.arc(x, y, 34, (a * Math.PI) / 2 + 0.15, (a * Math.PI) / 2 + Math.PI / 2 - 0.15)
      g.stroke()
    }
  }
  g.strokeStyle = '#7a0d12'
  g.lineWidth = 24
  arcs()
  g.strokeStyle = '#ff3b3b'
  g.lineWidth = 13
  arcs()
})
const DROP = signTexture((g) => {
  g.fillStyle = '#9fe0ff'
  g.strokeStyle = '#1d6f9e'
  g.lineWidth = 8
  g.beginPath()
  g.moveTo(64, 10)
  g.bezierCurveTo(100, 60, 104, 80, 104, 88)
  g.arc(64, 88, 40, 0, Math.PI)
  g.bezierCurveTo(24, 80, 28, 60, 64, 10)
  g.fill()
  g.stroke()
  g.fillStyle = '#ffffff'
  g.beginPath()
  g.ellipse(48, 84, 9, 15, -0.3, 0, Math.PI * 2)
  g.fill()
})
const STAR = signTexture((g) => {
  g.fillStyle = '#ffd23a'
  g.strokeStyle = '#a5660a'
  g.lineWidth = 8
  g.beginPath()
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5
    const rr = i % 2 ? 22 : 54
    g.lineTo(64 + Math.cos(a) * rr, 64 + Math.sin(a) * rr)
  }
  g.closePath()
  g.fill()
  g.stroke()
})
const NOTE = signTexture((g) => {
  g.fillStyle = '#ffd23a'
  g.strokeStyle = '#a5660a'
  g.lineWidth = 6
  for (const [x, y, s] of [[40, 70, 1], [90, 40, 0.75]] as const) {
    g.beginPath(); g.arc(x, y, 20 * s, 0, Math.PI * 2); g.fill(); g.stroke()
  }
})

export class Face {
  private eyes: Eye[] = []
  private signs: Sprite[] = []
  private mood: Mood = 'grumpy'
  private base: Mood = 'grumpy'
  private left = 0
  private time = 0
  private blink = 2.5
  private shake = 0

  /** The bone that carries the head, and its place in the clip before a shake or a nod was added. */
  private neck: Object3D
  private rest0 = new Quaternion()
  private bent = false
  private chin = 0
  /** Under a hat the brows have less room. */
  hat = false

  /** `head` is the group from skullOf(). */
  constructor(head: Object3D) {
    this.neck = head.parent!
    const white = new MeshStandardMaterial({ color: '#fbf6ea', roughness: 0.35 })
    const black = new MeshStandardMaterial({ color: '#141414', roughness: 0.25 })
    const shine = new MeshStandardMaterial({ color: '#ffffff', emissive: '#ffffff', emissiveIntensity: 0.8 })
    const lid = new MeshStandardMaterial({ color: '#235d93', roughness: 0.95, side: DoubleSide })
    const browM = new MeshStandardMaterial({ color: '#173f68', roughness: 0.95 })
    const edge = new MeshStandardMaterial({ color: '#0d2540', roughness: 0.95 })
    const ball = new SphereGeometry(R, 24, 16)
    const upG = new SphereGeometry(R * 1.07, 24, 10, 0, Math.PI * 2, 0, Math.PI / 2)
    const lowG = new SphereGeometry(R * 1.06, 24, 10, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2)
    const rimG = new TorusGeometry(R * 1.07, R * 0.055, 6, 28, Math.PI)
    rimG.rotateX(Math.PI / 2)
    const browG = new CapsuleGeometry(R * 0.32, R * 1.5, 4, 8)
    for (const e of EYES) {
      const root = new Group()
      root.position.set(e.x, e.y, e.z)
      root.rotation.y = e.side * TURN
      const scaled = new Group()
      scaled.scale.set(...SHAPE)
      scaled.add(new Mesh(ball, white))
      // The pupil lies on the ball, always under the lids; the gaze turns it around the middle of the eye.
      const gaze = new Group()
      const pupil = new Group()
      pupil.position.z = R * 1.045
      const s = new Mesh(patch(0.075, 0.1, 1.045), shine)
      s.position.set(R * 0.09, R * 0.14, R * -0.009)
      pupil.add(new Mesh(patch(0.29, 0.39, 1.045), black), s)
      gaze.add(pupil)
      scaled.add(gaze)
      const upPivot = new Group()
      const up = new Mesh(upG, lid)
      // The edge of the lid, dark like the painted one was; on a shut eye it is the line that is left.
      const rim = new Mesh(rimG, edge)
      up.add(rim)
      upPivot.add(up)
      const low = new Mesh(lowG, lid)
      scaled.add(upPivot, low)
      root.add(scaled)
      const brow = new Mesh(browG, browM)
      root.add(brow)
      head.add(root)
      this.eyes.push({ side: e.side, ball: scaled, up, upPivot, low, gaze, pupil, brow, pose: { ...MOODS.grumpy[e.side > 0 ? 0 : 1] } })
    }
    for (const map of [VEIN, DROP, STAR, STAR, STAR, NOTE]) {
      const sp = new Sprite(new SpriteMaterial({ map, depthTest: false, transparent: true }))
      sp.renderOrder = 5
      sp.visible = false
      sp.scale.setScalar(0.001)
      head.add(sp)
      this.signs.push(sp)
    }
    this.apply()
  }

  /** Pull a face for a while, then fall back to the resting face. */
  set(m: Mood, seconds = 0.9): void {
    if (this.mood === 'dizzy' && this.left > 50 && m !== 'dizzy') return
    this.mood = m
    this.left = seconds
    if (m === 'hurt' || m === 'angry') this.shake = 0.5
  }

  /** The resting face: grumpy while playing, laughing at the goal. */
  rest(m: Mood): void {
    this.base = m
  }

  clear(): void {
    this.mood = this.base = 'grumpy'
    this.left = 0
  }

  get current(): Mood { return this.left > 0 ? this.mood : this.base }

  /** Before the animation mixer: take back last frame's shake, because the mixer writes only what its clip changes. */
  release(): void {
    if (this.bent) this.neck.quaternion.copy(this.rest0)
    this.bent = false
  }

  /** Runs after the animation mixer, so it can add a head shake on top of the clip. */
  update(dt: number): void {
    this.time += dt
    this.left = Math.max(0, this.left - dt)
    const m = this.current
    const k = Math.min(1, dt * 18)
    this.blink -= dt
    const blinking = this.blink < 0.11 && m !== 'shock' && m !== 'hurt' && m !== 'laugh'
    if (this.blink < 0) this.blink = 2.2 + ((this.time * 7.31) % 2.6)
    this.eyes.forEach((e, i) => {
      const t = MOODS[m][i]
      for (const key of Object.keys(t) as (keyof EyePose)[]) e.pose[key] += (t[key] - e.pose[key]) * k
      if (blinking) { e.pose.up = Math.max(e.pose.up, 1.5); e.pose.low = Math.min(e.pose.low, 0.1) }
    })
    this.apply()
    // Head shake on a hit or a temper; a smug chin-up.
    this.shake = Math.max(0, this.shake - dt)
    this.chin += ((m === 'smug' || m === 'laugh' ? 0.12 : 0) - this.chin) * Math.min(1, dt * 10)
    this.rest0.copy(this.neck.quaternion)
    this.bent = true
    if (this.shake > 0) this.neck.rotateY(Math.sin(this.time * 40) * 0.16 * (this.shake / 0.5))
    this.neck.rotateX(-this.chin)
    if (m === 'laugh') this.neck.rotateZ(Math.sin(this.time * 18) * 0.05)
    this.signsFrame(m)
  }

  private apply(): void {
    const spin = this.current === 'dizzy' ? this.time * 9 : 0
    for (const e of this.eyes) {
      const p = e.pose
      // A big eye grows mostly upwards, from a wide slit to a round one.
      const grow = p.big - 1
      e.ball.scale.set(SHAPE[0] * (1 + grow * 0.15), SHAPE[1] * (1 + grow * 1.5), SHAPE[2] * (1 + grow * 0.8))
      e.upPivot.rotation.z = e.side * p.tilt
      e.up.rotation.x = p.up
      // On a shut eye the lower lid leans with the upper one, so no white is left in the corner.
      const shut = Math.max(0, Math.min(1, (Math.sin(p.up) - Math.sin(p.low)) * 6))
      e.low.rotation.set(p.low, 0, e.side * p.tilt * shut, 'ZYX')
      e.gaze.visible = shut < 0.5
      // He looks ahead, along the bill.
      const lx = spin ? Math.cos(spin * e.side) * 0.35 : -0.25 * e.side
      // The pupil hangs from the upper lid, half asleep and unimpressed, but stays inside the open part of the eye.
      const top = -Math.sin(p.up), bottom = -Math.sin(p.low)
      const ly = spin ? Math.sin(spin * e.side) * 0.35 : Math.max(-0.75, Math.min(0, Math.max(top - 0.26, (top + bottom) / 2)))
      e.gaze.rotation.set(Math.asin(-ly), lx, 0)
      e.pupil.scale.setScalar(p.pupil)
      e.brow.position.set(-e.side * R * 0.25, R * (this.hat ? Math.min(0.85, 0.8 + p.brow * 0.2) : 1.0 + p.brow * 0.42 + grow), R * 0.36)
      e.brow.rotation.set(0, 0, Math.PI / 2 + e.side * p.ang)
    }
  }

  private signsFrame(m: Mood): void {
    const [vein, drop, s1, s2, s3, note] = this.signs
    const pop = (sp: Sprite, on: boolean, size: number) => {
      sp.visible = on
      const target = on ? size : 0.001
      sp.scale.setScalar(sp.scale.x + (target - sp.scale.x) * 0.3)
    }
    const fresh = this.left > 0 ? 1 + Math.min(0.4, Math.max(0, this.left - 0.6) * 0.8) : 1
    pop(vein, m === 'angry' || m === 'hurt', 0.2 * fresh)
    vein.position.set(0.16, 0.12, 0.05)
    pop(drop, m === 'shock', 0.2)
    drop.position.set(-0.2, 0.05 - (this.time % 1) * 0.08, 0.1)
    pop(note, m === 'laugh', 0.2)
    note.position.set(0.18, 0.22 + Math.sin(this.time * 5) * 0.04, 0)
    ;[s1, s2, s3].forEach((s, i) => {
      pop(s, m === 'dizzy', 0.11)
      const a = this.time * 4 + (i * Math.PI * 2) / 3
      s.position.set(Math.cos(a) * 0.22, 0.28, Math.sin(a) * 0.22)
    })
  }
}
