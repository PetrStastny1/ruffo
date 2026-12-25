import { ACESFilmicToneMapping, Box3, DirectionalLight, Group, HemisphereLight, PerspectiveCamera, PMREMGenerator, Scene, Vector3, WebGLRenderer } from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { ITEMS } from '../game/logic/rewards.ts'
import { accessoryMesh, loadAccessories } from './accessories.ts'

// Pictures of the accessories for the shop and the result card, drawn once by a small renderer of their own that is
// thrown away afterwards.

let pictures: Promise<Record<string, string>> | null = null
export const thumbs = (): Promise<Record<string, string>> => (pictures ??= draw())

async function draw(): Promise<Record<string, string>> {
  const out: Record<string, string> = {}
  const kit = await loadAccessories(import.meta.env.BASE_URL)
  if (!kit) return out
  let renderer: WebGLRenderer
  try {
    renderer = new WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true })
  } catch {
    return out
  }
  renderer.setSize(192, 192, false)
  renderer.toneMapping = ACESFilmicToneMapping
  const scene = new Scene()
  const pmrem = new PMREMGenerator(renderer)
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
  scene.environmentIntensity = 0.7
  const sun = new DirectionalLight('#fff1d6', 2.6)
  sun.position.set(-2, 4, 5)
  scene.add(sun, new HemisphereLight('#e8f4ff', '#d8b890', 1.1))
  const camera = new PerspectiveCamera(24, 1, 0.01, 20)
  for (const item of ITEMS) {
    const mesh = accessoryMesh(kit, item.id)
    if (!mesh) continue
    // Neckwear is turned to the camera's side of Ruffo, so it needs less of a turn here.
    const g = new Group()
    g.add(mesh)
    g.rotation.set(item.slot === 'eyes' ? 0.05 : 0.3, item.slot === 'neck' ? 0.75 : item.id === 'monocle' ? 0.8 : -0.45, 0, 'XYZ')
    scene.add(g)
    g.updateMatrixWorld(true)
    const box = new Box3().setFromObject(g, true)
    const c = box.getCenter(new Vector3()), size = box.getSize(new Vector3())
    const dist = (Math.max(size.x, size.y) * 0.54) / Math.tan((12 * Math.PI) / 180) + size.z / 2
    camera.position.set(c.x, c.y, c.z + dist)
    camera.lookAt(c)
    renderer.render(scene, camera)
    out[item.id] = renderer.domElement.toDataURL('image/png')
    scene.remove(g)
  }
  pmrem.dispose()
  renderer.dispose()
  renderer.forceContextLoss()
  return out
}
