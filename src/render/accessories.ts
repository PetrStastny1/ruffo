import { Group, Mesh, MeshStandardMaterial, Quaternion, Vector3, type Object3D } from 'three'
import { SLOTS, type Slot, type Wearing } from '../game/logic/rewards.ts'
import { loadPieces, type Kit } from './coast.ts'
import { skullOf } from './face.ts'

// Ruffo's wardrobe: hats, glasses and things for the neck from the Blender script tools/blender/accessories.py, hung on
// the bones of his model. His own colours are never touched. Under a hat the crest lies back out of the way.

export const loadAccessories = (base: string): Promise<Kit | null> => loadPieces(`${base}models/accessories.glb`)

interface Mount { bone: 'Skull' | 'Neck' | 'Spine2' | 'Spine1'; at: [number, number, number]; turn?: number; size?: number }

const HAT: Mount = { bone: 'Skull', at: [0, -0.024, 0.02], turn: 0.12, size: 1.08 }
const EYES: Mount = { bone: 'Skull', at: [0, -0.118, 0.168], turn: 0.04, size: 1.08 }
const MOUNTS: Record<string, Mount> = {
  sailor: HAT, boater: HAT, captain: { ...HAT, size: 1.14 }, pirate: { ...HAT, size: 1.12 }, tophat: { ...HAT, size: 1.12 }, crown: { ...HAT, size: 1.08 },
  shades: EYES, stars: EYES, monocle: EYES,
  scarf: { bone: 'Spine2', at: [0, 0.02, 0.005] },
  bow: { bone: 'Spine2', at: [0, 0.1, 0.005] },
  ring: { bone: 'Spine1', at: [0, 0.09, 0.01], turn: 0.25 },
  medal: { bone: 'Spine2', at: [0, 0.03, 0.005] },
}
/** Things made of gold through and through. */
const METAL = new Set(['crown', 'medal', 'monocle'])

const cloth = new MeshStandardMaterial({ vertexColors: true, roughness: 0.78, envMapIntensity: 0.7 })
const metal = new MeshStandardMaterial({ vertexColors: true, roughness: 0.32, metalness: 0.55, envMapIntensity: 1.5 })

export function accessoryMesh(kit: Kit, id: string): Mesh | null {
  const part = kit.get(id)
  if (!part) return null
  const m = new Mesh(part.geometry, METAL.has(id) ? metal : cloth)
  m.applyMatrix4(part.matrix)
  return m
}

export class Wardrobe {
  private bones = new Map<string, Object3D>()
  private crest: { bone: Object3D; rest: Quaternion; tilt: Quaternion }[] = []
  private on = new Map<Slot, { id: string; holder: Object3D }>()
  private kit: Kit

  constructor(model: Object3D, kit: Kit) {
    this.kit = kit
    model.traverse((o) => {
      const bone = /mixamorig:?(Head|Neck|Spine2|Spine1)$/.exec(o.name)
      if (bone) this.bones.set(bone[1], o)
    })
    const skull = skullOf(model)
    if (skull) this.bones.set('Skull', skull)
    // The crest feathers are the extra bones that grow straight out of the head and the neck.
    for (const name of ['Head', 'Neck']) {
      for (const b of this.bones.get(name)?.children ?? []) {
        if (b.name.startsWith('Bone')) this.crest.push({ bone: b, rest: b.quaternion.clone(), tilt: new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -0.62) })
      }
    }
  }

  dress(wearing: Wearing): void {
    for (const slot of SLOTS) {
      const id = wearing[slot]
      const now = this.on.get(slot)
      if (now?.id === id) continue
      now?.holder.removeFromParent()
      this.on.delete(slot)
      const mount = id ? MOUNTS[id] : undefined
      const bone = mount && this.bones.get(mount.bone)
      const mesh = id ? accessoryMesh(this.kit, id) : null
      if (!id || !mount || !bone || !mesh) continue
      mesh.castShadow = true
      const holder = new Group()
      holder.position.set(...mount.at)
      holder.rotation.x = mount.turn ?? 0
      holder.scale.setScalar(mount.size ?? 1)
      holder.add(mesh)
      bone.add(holder)
      this.on.set(slot, { id, holder })
    }
  }

  get hatOn(): boolean { return this.on.has('hat') }

  /** After the animation mixer: the crest lies back under a hat. */
  update(): void {
    for (const c of this.crest) {
      c.bone.quaternion.copy(c.rest)
      if (this.hatOn) c.bone.quaternion.multiply(c.tilt)
    }
  }
}
