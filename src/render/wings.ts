import { Quaternion, Vector3, type Object3D } from 'three'

// Ruffo's useless little wings: a touch away from the body while he is in the air, and two unhurried beats for the
// second jump. Added on top of the animation clip, on the arm bones of the model.

/** One flap: seconds, beats, and how high the wings go (radians). */
const FLAP = { time: 0.66, beats: 2, lift: 2.0 }
const GLIDE = 0.45

interface Wing { arm: Object3D; hand: Object3D | undefined; side: number }
interface Bent { bone: Object3D; rest: Quaternion }

export class Wings {
  private model: Object3D
  private wings: Wing[] = []
  private bent: Bent[] = []
  private left = 0
  private spread = 0
  private q = new Quaternion()
  private axis = new Vector3()

  constructor(model: Object3D) {
    this.model = model
    model.traverse((o) => {
      const arm = /mixamorig:?(Left|Right)Arm$/.exec(o.name)
      if (arm) this.wings.push({ arm: o, hand: o.children.find((c) => c.name.endsWith('Hand')), side: arm[1] === 'Left' ? 1 : -1 })
    })
  }

  beat(): void { this.left = FLAP.time }

  /** Before the animation mixer: take back last frame's turn, because the mixer writes only what its clip changes. */
  release(): void {
    for (const b of this.bent) b.bone.quaternion.copy(b.rest)
    this.bent.length = 0
  }

  /** After the animation mixer. */
  update(dt: number, air: boolean): void {
    this.left = air ? Math.max(0, this.left - dt) : Math.max(0, this.left - dt * 2.5)
    this.spread += ((air ? GLIDE : 0) - this.spread) * Math.min(1, dt * 8)
    const p = 1 - this.left / FLAP.time
    // Up and down in a cosine, so every beat starts and ends at rest; the last one is smaller.
    const beat = (at: number) => (at <= 0 || at >= 1 ? 0 : (0.5 - 0.5 * Math.cos(at * FLAP.beats * Math.PI * 2)) * (1 - 0.35 * at))
    const lift = this.spread + beat(p) * FLAP.lift
    if (lift < 0.004) return
    // The tips follow a moment later, which is what makes it look like feathers and not like a board.
    const drag = (beat(p - 0.09) - beat(p)) * 0.9
    for (const w of this.wings) {
      this.turn(w.arm, w.side * lift)
      if (w.hand) this.turn(w.hand, w.side * drag)
    }
  }

  /** Turns a bone around the model's own forward axis, on top of what the clip gave it. */
  private turn(bone: Object3D, angle: number): void {
    this.bent.push({ bone, rest: bone.quaternion.clone() })
    // From the bones' own rotations: the world matrices are skewed by the squash and stretch above them.
    this.q.identity()
    for (let o = bone.parent; o && o !== this.model; o = o.parent) this.q.premultiply(o.quaternion)
    this.axis.set(0, 0, 1).applyQuaternion(this.q.invert())
    bone.quaternion.premultiply(this.q.setFromAxisAngle(this.axis, angle))
  }
}
