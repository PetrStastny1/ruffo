import {
  ACESFilmicToneMapping, AmbientLight, Box3, BufferGeometry, Float32BufferAttribute, LineBasicMaterial, LineSegments, Vector3, PMREMGenerator, MeshBasicMaterial, type InstancedMesh, AnimationAction, AnimationClip, AnimationMixer, BoxGeometry, CanvasTexture, Color, ConeGeometry,
  CylinderGeometry, DirectionalLight, DoubleSide, Fog, Group, HemisphereLight, Mesh, MeshStandardMaterial, Object3D,
  PerspectiveCamera, PlaneGeometry, RepeatWrapping, Scene, ShaderMaterial, SphereGeometry, SRGBColorSpace, TorusGeometry, WebGLRenderer,
} from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js'
import { startRun, TUNING, type Box, type Level, type Run } from '../game/logic/run.ts'
import { Statue } from './statue.ts'
import { loadProps, place, type Prop, type PropName } from './props.ts'
import { Actors } from './actors.ts'
import { Face, skullOf, type Mood } from './face.ts'
import { Wings } from './wings.ts'
import { Coast, loadKit, type Kit } from './coast.ts'
import { Gadgets } from './gadgets.ts'
import { loadAccessories, Wardrobe } from './accessories.ts'
import type { Wearing } from '../game/logic/rewards.ts'
import { Backdrop } from './backdrop.ts'
import { worldOf } from '../content/recipes.ts'
import { lookOf, type Look } from '../content/looks.ts'
import { STYLES } from '../content/styles.ts'
import { Flakes } from './flakes.ts'

// The coast in three.js: the quays, piers and middle distance come from the Blender kit (coast.ts), the far distance is a
// painted backdrop, the sea is a shader. Reads the run, never changes it.

function stoneTexture(): CanvasTexture {
  const c = document.createElement('canvas')
  c.width = c.height = 256
  const g = c.getContext('2d')!
  g.fillStyle = '#e8c48a'
  g.fillRect(0, 0, 256, 256)
  const rows = 4
  for (let r = 0; r < rows; r++) {
    const off = r % 2 ? 32 : 0
    for (let x = -off; x < 256; x += 64) {
      const shade = 200 + ((r * 7 + x) % 5) * 9
      g.fillStyle = `rgb(${shade + 32},${shade - 4},${shade - 70})`
      g.beginPath()
      g.roundRect(x + 3, r * 64 + 3, 58, 58, 10)
      g.fill()
    }
  }
  const t = new CanvasTexture(c)
  t.wrapS = t.wrapT = RepeatWrapping
  t.colorSpace = SRGBColorSpace
  return t
}

const SEA_VERT = `varying vec2 vUv; varying vec3 vPos; void main(){ vUv = uv; vec4 w = modelMatrix * vec4(position,1.); vPos = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`
const SEA_FRAG = `uniform float uTime; uniform vec3 uTint, uHazeColour; uniform vec3 uWater; uniform float uHaze, uColour, uGlint, uWaterAmount; varying vec2 vUv; varying vec3 vPos;
void main(){
  float d = clamp(-vPos.z / 30.0, 0.0, 1.0);
  // Turquoise shallows by the quays, deeper blue further out, then the painted sea of the backdrop.
  vec3 shallow = vec3(0.07,0.66,0.72), deep = vec3(0.05,0.50,0.72), far = vec3(0.30,0.70,0.89);
  vec3 col = mix(shallow, deep, smoothstep(-1.0, -9.0, vPos.z));
  col = mix(col, far, smoothstep(0.3, 1.0, d));
  // Long lazy streaks of light, and small glints on top.
  float bend = sin(vPos.x*0.35 + uTime*0.25) * 1.4;
  float s1 = sin(vPos.z*2.3 + bend + sin(vPos.x*0.8 - uTime*0.4)*0.9);
  float streak = smoothstep(0.86, 1.0, s1) * (0.5 + 0.5*sin(vPos.x*1.1 + vPos.z*0.6 + uTime*0.7));
  float w = sin(vPos.x*1.3 + uTime*1.6) * sin(vPos.z*1.9 - uTime*1.1);
  float glint = smoothstep(0.9, 1.0, w);
  // Recoloured the way the backdrop is (its colours are linear), then the light on the waves.
  col = pow(col, vec3(2.2));
  col = mix(vec3(dot(col, vec3(0.3, 0.55, 0.15))), col, uColour) * uTint;
  col = mix(col, uWater*(1.0 - 0.45*(1.0 - d)), uWaterAmount);
  col = mix(col, uHazeColour, uHaze * smoothstep(0.1, 0.9, d) * (1.0 - 0.45*uWaterAmount));
  col = pow(col, vec3(1.0/2.2));
  col += (streak*0.10 + glint*0.14) * (1.0 - d) * uGlint;
  // Fades out towards the painted sea of the backdrop.
  gl_FragColor = vec4(col, 1.0 - smoothstep(0.55, 1.0, d));
}`

/** Where Ruffo lives between levels: a quay with room for his statue. */
const HOME: Level = {
  id: 'home', solids: [{ x: 0, y: -1, w: 22, h: 2 }], shells: [], start: { x: 7, y: 1 }, checkpoints: [], goal: { x: -99, y: 0 }, waterY: 0, length: 22,
}
const STATUE_X = 10.6

/** Moments of Meshy's jump clip (seconds): a long stride for going up, legs together and the bill down for landing. */
const AIR = { up: 0.63, down: 0.47 }

/** What each home view shows: the middle and the size of the subject in the world. The free part of the screen is measured by screens.ts. */
interface Subject { x: number; y: number; w: number; h: number; turn: number }
export type HomeView = 'title' | 'map' | 'shop'
/** The part of the screen the menus leave free, in fractions from the top left corner. */
export interface Room { x0: number; y0: number; x1: number; y1: number }
const SUBJECTS: Record<HomeView, Subject> = {
  title: { x: 9.1, y: 3.1, w: 6.4, h: 4.9, turn: 0.05 },
  map: { x: STATUE_X, y: 3.4, w: 3.6, h: 5.4, turn: 0.1 },
  shop: { x: 7.05, y: 2.4, w: 2.4, h: 3.1, turn: -0.1 },
}
/** On a tall screen the title has room for Ruffo alone. */
const TITLE_TALL: Subject = { x: 7, y: 2.4, w: 2.6, h: 3.2, turn: 0.05 }

export class World {
  readonly renderer: WebGLRenderer
  readonly scene = new Scene()
  readonly camera = new PerspectiveCamera(38, 1, 0.1, 400)
  private sea: ShaderMaterial
  private ruffo = new Group()
  private model: Object3D | null = null
  private mixer: AnimationMixer | null = null
  private actions = new Map<string, AnimationAction>()
  private current = ''
  private shells: Object3D[] = []
  readonly actors: Actors
  private time = 0
  private camX = 0
  private camY = 3
  private lead = 0
  private squash = 0
  /** 1 = his own height; squashed on landing, stretched in the jump, always on the way there and never at once. */
  private stretch = 1
  private lean = 0
  private yaw = 0
  /** The moment of the jump clip that is held in the air. */
  private airPose = AIR.up
  private wings: Wings | null = null
  private face: Face | null = null
  private wardrobe: Wardrobe | null = null
  private wearing: Wearing = { hat: null, eyes: null, neck: null }
  private idleT = 0
  private coast: Coast | null = null
  private gadgets: Gadgets | null = null
  private backdrop: Backdrop
  private hemi: HemisphereLight
  private look: Look
  private sunFrom = new Vector3()
  /** Everything that belongs to the current level; thrown away when the next one is built. */
  private stage = new Group()
  private files: Promise<[Partial<Record<PropName, Prop>>, Kit | null]>
  private rain: LineSegments | null = null
  private flakes: Flakes | null = null
  /** The bare model and its idle clip, for the statue. */
  private figure: { model: Object3D; idle?: AnimationClip } | null = null
  private statue: Statue | null = null
  private statueStage = 0
  private view: HomeView | null = null
  private room: Room = { x0: 0, y0: 0, x1: 1, y1: 1 }
  private homeTurn = -0.5
  private eye = { x: 0, y: 0, dist: 0, turn: 0, cx: 0.5, cy: 0.5 }
  readonly homeRun: Run = startRun(HOME)
  /** Called when Ruffo has been left standing around long enough to grumble. */
  onGrumble: () => void = () => {}

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' })
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
    this.renderer.toneMapping = ACESFilmicToneMapping
    this.renderer.shadowMap.enabled = true
    this.renderer.localClippingEnabled = true
    this.scene.background = new Color('#5aa5e0')
    this.scene.fog = new Fog('#a9d8f0', 30, 90)
    this.renderer.toneMappingExposure = 0.95
    // Soft image-based light so the Meshy PBR textures read in their true colours.
    this.scene.environment = new PMREMGenerator(this.renderer).fromScene(new RoomEnvironment(), 0.04).texture
    this.scene.environmentIntensity = 0.65
    this.hemi = new HemisphereLight('#dff4ff', '#e8c48a', 0.8)
    this.scene.add(this.hemi, new AmbientLight('#ffffff', 0.2), this.stage)
    const sun = new DirectionalLight('#fff1d6', 2.4)
    sun.position.set(-12, 20, 14)
    sun.castShadow = true
    sun.shadow.mapSize.set(2048, 2048)
    Object.assign(sun.shadow.camera, { left: -24, right: 24, top: 16, bottom: -10, near: 1, far: 70 })
    this.scene.add(sun, sun.target)
    this.sunLight = sun
    this.sea = new ShaderMaterial({ uniforms: {
      uTime: { value: 0 }, uTint: { value: new Vector3(1, 1, 1) }, uHazeColour: { value: new Color() }, uHaze: { value: 0 }, uColour: { value: 1 }, uGlint: { value: 1 },
      uWater: { value: new Color() }, uWaterAmount: { value: 0 },
    }, vertexShader: SEA_VERT, fragmentShader: SEA_FRAG, transparent: true, depthWrite: false })
    const sea = new Mesh(new PlaneGeometry(600, 60), this.sea)
    sea.rotation.x = -Math.PI / 2
    sea.position.set(150, -0.05, -15)
    this.scene.add(sea)
    this.scene.add(this.ruffo)
    this.actors = new Actors()
    this.backdrop = new Backdrop(this.scene, import.meta.env.BASE_URL)
    this.look = lookOf('')
    this.files = Promise.all([loadProps(import.meta.env.BASE_URL), loadKit(import.meta.env.BASE_URL)])
    this.placeholder()
  }

  private sunLight: DirectionalLight

  /** Light, sea and sky for the level's time of day. */
  private setLook(look: Look, startX: number): void {
    this.look = look
    this.backdrop.set(look, startX)
    const land = new Vector3(...look.land)
    const u = this.sea.uniforms
    u.uTint.value.copy(land)
    u.uColour.value = look.colour
    u.uHaze.value = look.haze?.amount ?? 0
    if (look.haze) u.uHazeColour.value.set(look.haze.colour)
    u.uWaterAmount.value = look.water?.amount ?? 0
    if (look.water) u.uWater.value.set(look.water.colour)
    u.uGlint.value = look.night ? 0.45 : look.rain ? 0.5 : 1
    this.scene.background = new Color('#5aa5e0').multiply(new Color(...look.sky))
    this.scene.fog = new Fog(new Color('#a9d8f0').multiply(new Color(...look.land)), 30, 90)
    this.scene.environmentIntensity = look.ambient.env
    this.hemi.color.set(look.ambient.sky)
    this.hemi.groundColor.set(look.ambient.ground)
    this.hemi.intensity = look.ambient.power
    this.sunLight.color.set(look.sun.colour)
    this.sunLight.intensity = look.sun.power
    this.sunFrom.set(...look.sun.from)
    this.rain?.removeFromParent()
    this.rain = null
    this.flakes?.points.removeFromParent()
    this.flakes = look.flakes ? new Flakes(look.flakes.colour, look.flakes.fall) : null
    if (this.flakes) this.scene.add(this.flakes.points)
    if (look.rain) {
      const pos: number[] = []
      for (let i = 0; i < 380; i++) {
        const x = ((i * 7.13) % 26) - 13, y = (i * 3.77) % 15, z = ((i * 1.91) % 9) - 6
        pos.push(x, y, z, x - 0.12, y - 0.75, z)
      }
      const g = new BufferGeometry()
      g.setAttribute('position', new Float32BufferAttribute(pos, 3))
      this.rain = new LineSegments(g, new LineBasicMaterial({ color: '#dcebf5', transparent: true, opacity: 0.42 }))
      this.rain.frustumCulled = false
      this.scene.add(this.rain)
    }
  }

  /** Build a level: the Blender kit and the Meshy props where they loaded, simple shapes otherwise. */
  async build(run: Run): Promise<void> {
    const [[props, kit]] = await Promise.all([this.files, this.backdrop.load(worldOf(run.level.id))])
    this.stage.traverse((o) => { if ((o as InstancedMesh).isInstancedMesh) (o as InstancedMesh).dispose() })
    this.stage.clear()
    this.shells = []
    this.trophy = null
    this.reset(run)
    this.setLook(lookOf(run.level.id), run.level.start.x)
    if (run !== this.homeRun) this.view = null
    this.statue = null
    this.camera.clearViewOffset()
    this.camX = run.level.start.x
    this.camY = 3
    this.lead = 0
    const stone = new MeshStandardMaterial({ map: stoneTexture(), roughness: 0.9 })
    const grass = new MeshStandardMaterial({ color: '#7cc24a', roughness: 0.8 })
    const wood = new MeshStandardMaterial({ color: '#9a6a3c', roughness: 0.85 })
    const home = run === this.homeRun
    const foam = new Color(1, 1, 1).lerp(new Color(...this.look.land), 0.8)
    this.coast = kit ? new Coast(this.stage, kit, run.level, foam, !!this.look.night, home ? [STATUE_X - 2.6, STATUE_X + 2.6] : undefined) : null
    this.gadgets = kit ? new Gadgets(this.stage, kit, run) : null
    for (const s of run.level.solids) {
      if (!kit) this.addSolid(s, stone, grass, wood)
      if (s.h > 0.6 && props.pot && STYLES[worldOf(run.level.id)].pots) this.addPots(s, props.pot, run.level.goal.x)
    }
    // Shells: golden scallops.
    const gold = new MeshStandardMaterial({ color: '#ffc63a', metalness: 0.6, roughness: 0.3, emissive: '#7a4a00', emissiveIntensity: 0.25 })
    for (const sh of run.level.shells) {
      const g = new Group()
      if (props.shell) {
        const m = place(props.shell, 0.72, 0.72 * props.shell.size.y / props.shell.size.x, 0.72 * props.shell.size.z / props.shell.size.x)
        m.position.y = -0.36
        // A warmer, shinier gold than the baked texture, so shells pop against the sand stone.
        m.traverse((o) => {
          const mat = (o as Mesh).material as MeshStandardMaterial | undefined
          if (mat && 'emissive' in mat) { mat.color.set('#ffb52e'); mat.emissive.set('#c97a00'); mat.emissiveIntensity = 0.5; mat.metalness = 0.35; mat.roughness = 0.3 }
        })
        g.add(m)
      } else {
        const fan = new Mesh(new SphereGeometry(0.32, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), gold)
        fan.scale.set(1.4, 0.45, 1.5)
        fan.rotation.x = Math.PI / 2
        g.add(fan)
      }
      g.position.set(sh.x, sh.y, 0)
      this.stage.add(g)
      this.shells.push(g)
    }
    if (home) {
      this.statue = new Statue(STATUE_X, 1, -0.75, this.figure?.model ?? null, this.figure?.idle, kit)
      this.statue.set(this.statueStage, true)
      this.stage.add(this.statue.group)
    } else this.buildGoal(run.level.goal.x, run.level.goal.y, wood, props.shell)
    this.actors.build(this.stage, run, props)
  }

  /** Back to the quay at home; what the camera looks at comes from lookAt(). */
  async goHome(statueStage: number): Promise<void> {
    this.statueStage = statueStage
    this.homeRun.ruffo.onGround = true
    await this.build(this.homeRun)
    if (this.view) this.placeEye(1)
  }

  lookAt(view: HomeView, room: Room): void { this.view = view; this.room = room }
  /** Let the statue grow to a new stage while the camera watches. */
  growStatue(stage: number): void { this.statueStage = stage; this.statue?.set(stage) }

  /** Glide towards the current home shot; k = 1 jumps there. */
  private placeEye(k: number): void {
    const s = this.view === 'title' && this.camera.aspect < 1 ? TITLE_TALL : SUBJECTS[this.view!]
    const { x0, y0, x1, y1 } = this.room
    // As close as the subject fits into the free part of the screen, and no closer than a portrait.
    const half = Math.tan((this.camera.fov * Math.PI) / 360) * 2
    const dist = Math.max(4, s.h / (half * (y1 - y0)), s.w / (half * this.camera.aspect * (x1 - x0)))
    const want = { x: s.x, y: s.y, dist, turn: s.turn, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2 }
    for (const key of Object.keys(want) as (keyof typeof want)[]) this.eye[key] += (want[key] - this.eye[key]) * k
    const e = this.eye
    this.camera.position.set(e.x + Math.sin(e.turn) * e.dist, e.y + 0.35, Math.cos(e.turn) * e.dist)
    this.camera.lookAt(e.x, e.y, 0)
    // (setViewOffset also takes the aspect from these numbers, so they have to be the real size.)
    const w = this.renderer.domElement.width, h = this.renderer.domElement.height
    this.camera.setViewOffset(w, h, (0.5 - e.cx) * w, (0.5 - e.cy) * h, w, h)
  }

  /** The finish: a bunting arch with a life ring, and behind it Ruffo's trophy, a giant golden shell on a pedestal. */
  private buildGoal(x: number, y: number, wood: MeshStandardMaterial, shell?: Prop): void {
    const g = new Group()
    // The posts and the pedestal come from the kit (coast.ts) when it loaded.
    if (!this.coast) for (const dx of [-1.3, 1.3]) {
      const post = new Mesh(new CylinderGeometry(0.13, 0.16, 3.8, 10), wood)
      post.position.set(dx, 1.9, 0.2)
      post.castShadow = true
      g.add(post)
    }
    // Bunting: a sagging rope with little triangle flags.
    const colours = ['#ff6b4a', '#ffd23f', '#3ec1c9', '#ffffff']
    for (let i = 0; i <= 10; i++) {
      const t = i / 10
      const fx = -1.3 + 2.6 * t
      const fy = 3.6 - Math.sin(Math.PI * t) * 0.45
      const flag = new Mesh(new ConeGeometry(0.14, 0.32, 3), new MeshStandardMaterial({ color: colours[i % 4], side: DoubleSide }))
      flag.rotation.z = Math.PI
      flag.position.set(fx, fy - 0.16, 0.2)
      g.add(flag)
    }
    // A red and white life ring hanging in the middle.
    for (let k = 0; k < 4; k++) {
      const seg = new Mesh(new TorusGeometry(0.42, 0.13, 10, 16, Math.PI / 2), new MeshStandardMaterial({ color: k % 2 ? '#ffffff' : '#e8402a', roughness: 0.5 }))
      seg.rotation.z = (k * Math.PI) / 2
      seg.position.set(0, 2.75, 0.25)
      g.add(seg)
    }
    // The trophy.
    const pedestal = new Mesh(new CylinderGeometry(0.75, 0.9, 1.0, 20), new MeshStandardMaterial({ color: '#d4ae74', roughness: 0.85 }))
    pedestal.position.set(3, 0.5, -0.6)
    pedestal.castShadow = pedestal.receiveShadow = true
    const trim = new Mesh(new TorusGeometry(0.77, 0.06, 8, 32), new MeshStandardMaterial({ color: '#f2b84b', metalness: 0.7, roughness: 0.3 }))
    trim.rotation.x = Math.PI / 2
    trim.position.set(3, 1.0, -0.6)
    if (!this.coast) g.add(pedestal, trim)
    const trophy = new Group()
    if (shell) {
      const m = place(shell, 1.5, 1.5 * shell.size.y / shell.size.x, 1.5 * shell.size.z / shell.size.x)
      m.traverse((o) => {
        const mat = (o as Mesh).material as MeshStandardMaterial | undefined
        if (mat && 'emissive' in mat) { mat.emissive.set('#c07800'); mat.emissiveIntensity = 0.5; mat.metalness = 0.6; mat.roughness = 0.3 }
      })
      trophy.add(m)
    }
    trophy.position.set(3, 1.1, -0.6)
    g.add(trophy)
    this.trophy = trophy
    g.position.set(x + 0.5, y, -0.3)
    this.stage.add(g)
  }

  private trophy: Group | null = null
  private confetti: { m: Mesh; v: Vector3; spin: Vector3 }[] = []
  private celebrated = false

  /** Confetti over the finish and a happy hop. */
  celebrate(run: Run): void {
    if (this.celebrated) return
    this.celebrated = true
    const colours = ['#ff6b4a', '#ffd23f', '#3ec1c9', '#ffffff', '#b06cff']
    const geo = new PlaneGeometry(0.14, 0.22)
    for (let i = 0; i < 140; i++) {
      const m = new Mesh(geo, new MeshBasicMaterial({ color: colours[i % colours.length], side: DoubleSide }))
      m.position.set(run.ruffo.x + (Math.sin(i * 12.9) * 3), run.ruffo.y + 4 + (i % 7) * 0.3, Math.cos(i * 7.3) * 1.5)
      this.scene.add(m)
      this.confetti.push({ m, v: new Vector3(Math.sin(i * 3.1) * 2, 2 + (i % 5), Math.cos(i * 5.7)), spin: new Vector3(i % 3, (i * 7) % 5, 1) })
    }
  }

  /** Back to the start after a win: confetti cleared. */
  reset(run: Run): void {
    this.actors.reset(run)
    this.gadgets?.reset()
    for (const c of this.confetti) this.scene.remove(c.m)
    this.confetti = []
    this.celebrated = false
    this.face?.clear()
    this.idleT = 0
  }

  /** Flower pots along the back of the long quays. */
  private addPots(s: Box, pot: Prop, goalX: number): void {
    if (s.w < 6) return
    for (let x = s.x + 2.2; x < s.x + s.w - 1.5; x += 7.5) {
      if (x > goalX - 3 && x < goalX + 6) continue
      const p = place(pot, 1.1, 1.1 * pot.size.y / pot.size.x, 1.1 * pot.size.z / pot.size.x)
      p.position.set(x, s.y + s.h, -1.2)
      this.stage.add(p)
    }
  }

  private addSolid(s: Box, stone: MeshStandardMaterial, grass: MeshStandardMaterial, wood: MeshStandardMaterial): void {
    const depth = s.h <= 0.6 ? 1.4 : 3
    const thin = s.h <= 0.6
    const geo = new BoxGeometry(s.w, s.h, depth)
    const mat = thin ? wood : stone.clone()
    if (!thin) {
      const map = (mat as MeshStandardMaterial).map!.clone()
      map.repeat.set(s.w / 2, (s.h + 1) / 2)
      map.needsUpdate = true
      ;(mat as MeshStandardMaterial).map = map
    }
    const m = new Mesh(geo, mat)
    m.position.set(s.x + s.w / 2, s.y + s.h / 2, -depth / 2 + 0.7)
    m.castShadow = m.receiveShadow = true
    this.stage.add(m)
    if (!thin) {
      const top = new Mesh(new BoxGeometry(s.w + 0.08, 0.16, depth + 0.08), grass)
      top.position.set(s.x + s.w / 2, s.y + s.h + 0.02, -depth / 2 + 0.7)
      top.receiveShadow = true
      this.stage.add(top)
      // Tufts along the front edge.
      for (let x = s.x + 0.4; x < s.x + s.w - 0.2; x += 1.3 + ((x * 7) % 1)) {
        const tuft = new Mesh(new ConeGeometry(0.18, 0.45, 5), grass)
        tuft.position.set(x, s.y + s.h + 0.25, 0.55)
        this.stage.add(tuft)
      }
      // Posts in the sea under the quay.
      for (const px of [s.x + 0.3, s.x + s.w - 0.3]) {
        const p = new Mesh(new CylinderGeometry(0.16, 0.18, 1.6), wood)
        p.position.set(px, s.y + s.h - 0.6, 0.9)
        p.castShadow = true
        this.stage.add(p)
      }
    }
  }

  /** A stand-in Ruffo until the Meshy model is in public/models/ruffo.glb. */
  private placeholder(): void {
    const blue = new MeshStandardMaterial({ color: '#2f5f9c', roughness: 0.9 })
    const orange = new MeshStandardMaterial({ color: '#ff9a2e', roughness: 0.6 })
    const g = new Group()
    const bodyM = new Mesh(new SphereGeometry(0.42, 16, 12), blue)
    bodyM.scale.set(1, 1.15, 0.9)
    bodyM.position.y = 0.85
    const neck = new Mesh(new CylinderGeometry(0.09, 0.11, 0.6), blue)
    neck.position.y = 1.35
    const head = new Mesh(new SphereGeometry(0.24, 16, 12), blue)
    head.position.y = 1.7
    const beak = new Mesh(new BoxGeometry(0.75, 0.1, 0.32), orange)
    beak.position.set(0.45, 1.66, 0)
    for (const z of [-0.12, 0.12]) {
      const leg = new Mesh(new CylinderGeometry(0.04, 0.04, 0.5), orange)
      leg.position.set(0, 0.25, z)
      const foot = new Mesh(new BoxGeometry(0.4, 0.05, 0.2), orange)
      foot.position.set(0.1, 0.03, z)
      g.add(leg, foot)
    }
    const crest = new Mesh(new TorusGeometry(0.16, 0.04, 6, 12, Math.PI), blue)
    crest.position.set(-0.1, 1.92, 0)
    g.add(bodyM, neck, head, beak, crest)
    g.traverse((o) => { if ((o as Mesh).isMesh) o.castShadow = true })
    this.model = g
    this.ruffo.add(g)
  }

  /** Swap in the rigged Meshy model when it exists. */
  async loadRuffo(url: string): Promise<void> {
    try {
      const loader = new GLTFLoader()
      loader.setMeshoptDecoder(MeshoptDecoder)
      const gltf = await loader.loadAsync(url)
      const m = gltf.scene
      m.traverse((o) => { if ((o as Mesh).isMesh) { o.castShadow = true; (o as Mesh).frustumCulled = false } })
      // Fit to Ruffo's height in the rules, feet at 0, facing +x.
      m.updateMatrixWorld(true)
      this.figure = { model: cloneSkinned(m), idle: gltf.animations.find((c) => c.name.toLowerCase() === 'idle') }
      const box = new Box3().setFromObject(m)
      const h = box.max.y - box.min.y
      const s = (TUNING.height * 1.15) / h
      m.scale.setScalar(s)
      m.position.y = -box.min.y * s
      if (this.model) this.ruffo.remove(this.model)
      const turn = new Group()
      turn.add(m)
      turn.rotation.y = Math.PI / 2
      this.model = turn
      this.ruffo.add(turn)
      const skull = skullOf(m)
      if (skull) this.face = new Face(skull)
      this.wings = new Wings(m)
      const things = await loadAccessories(import.meta.env.BASE_URL)
      if (things) {
        this.wardrobe = new Wardrobe(m, things)
        this.wardrobe.dress(this.wearing)
      }
      if (gltf.animations.length) {
        this.mixer = new AnimationMixer(m)
        for (const clip of gltf.animations) this.actions.set(clip.name.toLowerCase(), this.mixer.clipAction(clip as AnimationClip))
      }
    } catch {
      // Keep the stand-in.
    }
  }

  /** Meshy clip names: Running, Walking, Idle, Jump_Run. */
  private static CLIPS: Record<string, string> = { run: 'running', idle: 'idle', jump: 'jump_run', fall: 'jump_run', walk: 'walking' }

  private play(name: string): void {
    if (!this.mixer || this.current === name) return
    const next = this.actions.get(World.CLIPS[name])
    if (!next) return
    const prev = this.current ? this.actions.get(World.CLIPS[this.current]) : undefined
    if (prev === next) { this.current = name; return }
    next.reset()
    if (name === 'jump' || name === 'fall') {
      // Meshy's jump is a crouch and then a run, so in the air it would pedal. frame() holds single poses of it instead.
      next.timeScale = 0
      next.time = this.airPose = AIR.up
    }
    next.fadeIn(0.12).play()
    prev?.fadeOut(0.12)
    this.current = name
  }

  resize(w: number, h: number): void {
    this.renderer.setSize(w, h, false)
    this.camera.aspect = w / h
    this.camera.fov = w < h ? 55 : 38
    this.camera.updateProjectionMatrix()
  }

  flap(): void { this.wings?.beat() }
  drum(index: number): void { this.gadgets?.drum(index); this.squash = 0.3 }
  drop(index: number): void { this.gadgets?.drop(index) }
  /** What Ruffo has on. */
  dress(wearing: Wearing): void {
    this.wearing = { ...wearing }
    this.wardrobe?.dress(this.wearing)
  }
  /** Back to his usual face after a second chance. */
  calm(): void { this.face?.clear() }
  /** Ruffo pulls a face (see face.ts). */
  mood(m: Mood, seconds = 0.9): void { this.face?.set(m, seconds) }
  land(speed: number): void { this.squash = Math.min(0.35, speed / 40) }

  /** Draw one frame. `at` is Ruffo's position blended between the last two rule ticks (`tick`, a fraction), so motion stays smooth on any screen rate. */
  frame(run: Run, dt: number, at: { x: number; y: number } = run.ruffo, tick = run.ticks): void {
    this.time += dt
    this.sea.uniforms.uTime.value = this.time
    this.coast?.frame(this.time, at.x)
    this.gadgets?.frame(run, dt, this.time, tick)
    const r = run.ruffo
    this.ruffo.position.set(at.x, at.y, 0)
    if (this.model) this.model.scale.x = 1
    // He turns through the camera's side, quickly but not in a single frame.
    this.yaw += ((run.done ? -Math.PI / 2 : r.facing > 0 ? 0 : -Math.PI) - this.yaw) * Math.min(1, dt * (run.done ? 8 : 22))
    this.ruffo.rotation.y = this.yaw
    // Squash on landing, stretch while rising; he leans into the run, lifts his bill going up and drops it coming down.
    this.squash = Math.max(0, this.squash - dt * 2.5)
    const stretch = r.onGround ? 1 - this.squash : 1 + Math.min(0.08, Math.abs(r.vy) / 160)
    this.stretch += (stretch - this.stretch) * Math.min(1, dt * 20)
    this.ruffo.scale.set(1 / Math.sqrt(this.stretch), this.stretch, 1)
    const lean = r.onGround ? -Math.abs(r.vx) / TUNING.runSpeed * 0.08 : Math.max(-0.14, Math.min(0.1, r.vy * 0.009))
    this.lean += (lean - this.lean) * Math.min(1, dt * 9)
    this.ruffo.rotation.z = this.lean
    if (run.done) {
      this.play('idle')
      // Turn to the camera and hop: Big beak. Bigger ego.
      this.ruffo.rotation.y = this.yaw + Math.sin(this.time * 2) * 0.3
      this.ruffo.position.y = at.y + Math.abs(Math.sin(this.time * 6)) * 0.35
    } else if (!r.onGround) this.play(r.vy > 0 ? 'jump' : 'fall')
    else if (Math.abs(r.vx) > 0.5) this.play('run')
    else this.play('idle')
    if (!r.onGround) {
      const a = this.actions.get(World.CLIPS.jump)
      const want = AIR.down + (AIR.up - AIR.down) * Math.max(0, Math.min(1, (r.vy + 9) / 12))
      this.airPose += (want - this.airPose) * Math.min(1, dt * 7)
      if (a) a.time = this.airPose
    }
    this.face?.release()
    this.wings?.release()
    this.mixer?.update(dt)
    this.wings?.update(dt, !r.onGround && !run.done)
    this.wardrobe?.update()
    if (this.face) this.face.hat = this.wardrobe?.hatOn ?? false
    // Left standing around, Ruffo loses his patience: a temper, a grumble, a stamp.
    if (r.onGround && Math.abs(r.vx) < 0.1 && !run.done && !run.over && dt > 0) {
      this.idleT += dt
      if (this.idleT > 6) {
        this.idleT = 0
        // At home he only admires himself.
        if (this.view) this.mood('smug', 1.6)
        else { this.mood('angry', 1.8); this.onGrumble() }
      }
    } else this.idleT = 0
    this.face?.rest(run.done ? 'laugh' : run.over ? 'dizzy' : 'grumpy')
    this.face?.update(dt)
    // Shells spin; taken ones vanish.
    this.actors.frame(run, dt)
    // Blink while hurt; lean into the peck.
    this.ruffo.visible = r.hurt <= 0 || Math.floor(this.time * 14) % 2 === 0
    if (r.peck > 0) this.ruffo.rotation.z = -0.35
    this.shells.forEach((s, i) => {
      s.visible = !run.taken[i] && this.actors.shellVisible(run, i)
      s.rotation.y = Math.sin(this.time * 2.4 + i) * 0.6
      s.position.y = run.level.shells[i].y + Math.sin(this.time * 3 + i) * 0.08
    })
    if (this.trophy) { this.trophy.rotation.y = this.time * 1.2; this.trophy.position.y = 1.15 + Math.sin(this.time * 2) * 0.08 }
    for (const c of this.confetti) {
      c.v.y = Math.max(-1.6, c.v.y - 6 * dt)
      c.v.x *= 1 - dt * 0.8
      c.m.position.addScaledVector(c.v, dt)
      c.m.rotation.x += c.spin.x * dt * 3
      c.m.rotation.y += c.spin.y * dt * 3
      c.m.position.x += Math.sin(this.time * 3 + c.spin.y) * dt * 0.5
    }
    this.statue?.frame(dt)
    if (this.view) {
      // At home Ruffo stands half turned to the player and shows himself off.
      const turn = this.view === 'shop' ? -0.75 + Math.sin(this.time * 0.6) * 0.55 : this.view === 'map' ? 0.25 : -0.5
      this.homeTurn += (turn - this.homeTurn) * Math.min(1, dt * 4)
      this.ruffo.rotation.y = this.homeTurn
      this.placeEye(Math.min(1, dt * 4.5))
      this.camX = this.eye.x
      this.backdrop.frame(this.camera.position.x, this.camera.position.y, this.camera.position.z, this.time)
      this.sunLight.position.copy(this.sunFrom).setX(this.eye.x + this.sunFrom.x)
      this.sunLight.target.position.set(this.eye.x, 0, 0)
      this.renderer.render(this.scene, this.camera)
      return
    }
    // Camera: follows with a lead in the running direction; rises only when Ruffo climbs.
    const portrait = this.camera.aspect < 1
    const lead = portrait ? 0.8 : 2.4
    this.lead += (r.facing * lead - this.lead) * Math.min(1, dt * 2)
    this.camX += (at.x + this.lead + r.vx * 0.15 - this.camX) * Math.min(1, dt * 7)
    // Falling: the camera drops ahead of Ruffo so the landing (or the sea) is in view.
    const falling = !r.onGround && r.vy < 0
    const targetY = Math.max(2.2, at.y + 1.8 + (falling ? r.vy * 0.2 : 0))
    this.camY += (targetY - this.camY) * Math.min(1, dt * (falling ? 9 : 4))
    const dist = portrait ? 14 : 10.5
    this.camera.position.set(this.camX, this.camY + 0.9, dist)
    this.camera.lookAt(this.camX, this.camY + 0.4, 0)
    this.backdrop.frame(this.camX, this.camY + 0.9, this.camera.position.z, this.time)
    this.flakes?.frame(this.time, this.camX, this.camY)
    if (this.rain) this.rain.position.set(this.camX, this.camY - 5 - ((this.time * 17) % 3.77) + 3, 0)
    this.sunLight.position.copy(this.sunFrom).setX(this.camX + this.sunFrom.x)
    this.sunLight.target.position.set(this.camX, 0, 0)
    this.renderer.render(this.scene, this.camera)
  }
}
