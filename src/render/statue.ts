import { AnimationMixer, DoubleSide, Group, Mesh, MeshStandardMaterial, Plane, Vector3, type AnimationClip, type Material, type Object3D } from 'three'
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js'
import { at, bake, type Kit } from './coast.ts'

// Ruffo's monument to himself: his own model cut in stone, growing from the feet up behind scaffolding as stars come in,
// and gilded at the end. What is still missing shows as a pale ghost.

const HEIGHT = 3.5
const PLINTH = 1.05
/** How much of the figure stands at each stage of rewards.ts (0–6); the sixth is the gold. */
const GROWN = [0, 0.24, 0.42, 0.6, 0.8, 1, 1]

export class Statue {
  readonly group = new Group()
  private cut = new Plane(new Vector3(0, -1, 0), 0)
  /** The other side of the same cut, for the part still missing. */
  private rest = new Plane(new Vector3(0, 1, 0), 0)
  private stone = new MeshStandardMaterial({ color: '#bfae8a', roughness: 0.92, envMapIntensity: 0.6, side: DoubleSide, clippingPlanes: [this.cut], clipShadows: true })
  private gold = new MeshStandardMaterial({ color: '#f0b330', roughness: 0.3, metalness: 0.75, envMapIntensity: 1.8, clippingPlanes: [this.cut], clipShadows: true })
  private ghost = new MeshStandardMaterial({ color: '#f4f8ff', transparent: true, opacity: 0.5, roughness: 1, clippingPlanes: [this.rest] })
  private figure: Object3D | null = null
  private pale: Object3D | null = null
  private scaffold: Mesh | null = null
  private grown = 0
  private stage = 0

  constructor(x: number, y: number, z: number, model: Object3D | null, idle: AnimationClip | undefined, kit: Kit | null) {
    this.group.position.set(x, y, z)
    if (kit) this.masonry(kit)
    if (!model) return
    const figure = (mat: Material, shadow: boolean): Object3D => {
      const o = clone(model)
      const mixer = new AnimationMixer(o)
      if (idle) { mixer.clipAction(idle).play(); mixer.update(0.01) }
      o.traverse((n) => {
        if ((n as Mesh).isMesh) { (n as Mesh).material = mat; n.castShadow = shadow; n.receiveShadow = shadow; n.frustumCulled = false }
        // Chin up: this is how he sees himself.
        if (/mixamorig:?Neck$/.test(n.name)) n.rotateX(-0.2)
        if (/mixamorig:?Head$/.test(n.name)) n.rotateX(-0.16)
      })
      const holder = new Group()
      holder.add(o)
      holder.position.y = PLINTH
      holder.rotation.y = 0.5
      holder.scale.setScalar(HEIGHT / 1.9)
      this.group.add(holder)
      return holder
    }
    this.figure = figure(this.stone, true)
    this.pale = figure(this.ghost, false)
    this.set(0, true)
  }

  private masonry(kit: Kit): void {
    const mat = new MeshStandardMaterial({ vertexColors: true, roughness: 0.95, envMapIntensity: 0.55 })
    const plinth = new Mesh(bake(kit, [
      { name: 'stone_b', m: at(0, 0.16, 0, [1.5, 0.52, 2.4]) },
      { name: 'stone_a', m: at(0, 0.56, 0, [1.75, 0.86, 2.0]) },
      { name: 'cap_b', m: at(0, 0.93, 0, [1.18, 0.8, 1.1]) },
    ]), mat)
    const pole = (px: number, pz: number) => ({ name: 'post', m: at(px, 0, pz, [0.42, 4.7, 0.42]) })
    const rail = (py: number, pz: number) => ({ name: 'beam', m: at(0, py, pz, [2.7, 0.34, 0.5]) })
    const floor = (py: number) => Array.from({ length: 7 }, (_, i) => ({ name: 'plank', m: at(-1.14 + i * 0.38, py, -0.86, [0.98, 0.7, 0.32]) }))
    this.scaffold = new Mesh(bake(kit, [
      pole(-1.28, 0.72), pole(1.28, 0.72), pole(-1.28, -0.95), pole(1.28, -0.95),
      rail(1.5, -0.95), rail(2.9, -0.95), rail(4.3, -0.95), rail(4.3, 0.72),
      ...floor(1.62), ...floor(3.02),
      { name: 'brace', m: at(0, 2.2, -1.0, [2.9, 0.8, 0.8], 0, 0.5) }, { name: 'brace', m: at(0, 3.6, -1.0, [2.9, 0.8, 0.8], 0, -0.5) },
      { name: 'barrel', m: at(1.75, 0, 0.35, 0.85, 1) },
    ]), mat)
    for (const m of [plinth, this.scaffold]) { m.castShadow = m.receiveShadow = true; this.group.add(m) }
  }

  /** The stage reached; it grows there before your eyes unless `now`. */
  set(stage: number, now = false): void {
    this.stage = stage
    if (now) this.grown = GROWN[stage]
  }

  get growing(): boolean { return Math.abs(GROWN[this.stage] - this.grown) > 0.002 }

  frame(dt: number): void {
    this.grown += Math.sign(GROWN[this.stage] - this.grown) * Math.min(Math.abs(GROWN[this.stage] - this.grown), dt * 0.16)
    this.cut.constant = this.group.position.y + PLINTH + this.grown * HEIGHT + 0.02
    this.rest.constant = -this.cut.constant
    const done = this.stage >= GROWN.length - 1 && !this.growing
    this.figure?.traverse((n) => { if ((n as Mesh).isMesh) (n as Mesh).material = done ? this.gold : this.stone })
    if (this.figure) this.figure.visible = this.grown > 0.01
    if (this.pale) this.pale.visible = this.grown < 0.99
    if (this.scaffold) this.scaffold.visible = !done
  }
}
