import { Box3, Group, Mesh, Vector3, type Object3D } from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'

// Meshy props (public/models/props/*.glb), each normalised: centred on x/z, standing on y = 0, size 1 × h × d.
// Missing files resolve to null so the scene can fall back to simple shapes.

export interface Prop { object: Object3D; size: Vector3 }
export type PropName = 'block' | 'pier' | 'pot' | 'shell' | 'crab' | 'gull'

export async function loadProps(base: string): Promise<Partial<Record<PropName, Prop>>> {
  const loader = new GLTFLoader()
  loader.setMeshoptDecoder(MeshoptDecoder)
  const names: PropName[] = ['block', 'pier', 'pot', 'shell', 'crab', 'gull']
  const out: Partial<Record<PropName, Prop>> = {}
  await Promise.all(names.map(async (name) => {
    try {
      const gltf = await loader.loadAsync(`${base}models/props/${name}.glb`)
      const m = gltf.scene
      m.traverse((o) => { if ((o as Mesh).isMesh) { o.castShadow = true; o.receiveShadow = true } })
      const box = new Box3().setFromObject(m)
      const size = box.getSize(new Vector3())
      const centre = box.getCenter(new Vector3())
      const wrap = new Group()
      m.position.set(-centre.x, -box.min.y, -centre.z)
      wrap.add(m)
      out[name] = { object: wrap, size }
    } catch {
      // Keep the fallback shapes.
    }
  }))
  return out
}

/** A copy of a prop scaled to w × h × d (world units), standing on its base. */
export function place(p: Prop, w: number, h: number, d: number): Object3D {
  const o = p.object.clone(true)
  o.scale.set(w / p.size.x, h / p.size.y, d / p.size.z)
  return o
}
