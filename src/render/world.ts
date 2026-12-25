import {
  ACESFilmicToneMapping, AmbientLight, Box3, Vector3, PMREMGenerator, MeshBasicMaterial, TextureLoader, AnimationAction, AnimationClip, AnimationMixer, BoxGeometry, CanvasTexture, Color, ConeGeometry,
  CylinderGeometry, DirectionalLight, DoubleSide, Fog, Group, HemisphereLight, LoopOnce, Mesh, MeshStandardMaterial, Object3D,
  PerspectiveCamera, PlaneGeometry, RepeatWrapping, Scene, ShaderMaterial, SphereGeometry, SRGBColorSpace, TorusGeometry, WebGLRenderer,
} from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import { TUNING, type Box, type Run } from '../game/logic/run.ts'
import { loadProps, place, type Prop } from './props.ts'
import { Actors } from './actors.ts'
import { Face, type Mood } from './face.ts'

// The coast in three.js: sand-stone quays with grass tops, wooden posts, the sea, distant islands and a lighthouse.
// Reads the run, never changes it.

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
const SEA_FRAG = `uniform float uTime; varying vec2 vUv; varying vec3 vPos;
void main(){
  float d = clamp(-vPos.z / 30.0, 0.0, 1.0);
  vec3 near = vec3(0.10,0.58,0.74), far = vec3(0.30,0.70,0.89);
  vec3 col = mix(near, far, d);
  float w = sin(vPos.x*1.3 + uTime*1.6) * sin(vPos.z*1.9 - uTime*1.1);
  float glint = smoothstep(0.9, 1.0, w) * (1.0 - d);
  col += glint * 0.18;
  // Fades out towards the painted sea of the backdrop.
  gl_FragColor = vec4(col, 1.0 - smoothstep(0.55, 1.0, d));
}`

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
  private flapT = 0
  private face: Face | null = null
  private idleT = 0
  /** Called when Ruffo has been left standing around long enough to grumble. */
  onGrumble: () => void = () => {}

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' })
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
    this.renderer.toneMapping = ACESFilmicToneMapping
    this.renderer.shadowMap.enabled = true
    this.scene.background = new Color('#5aa5e0')
    this.scene.fog = new Fog('#a9d8f0', 30, 90)
    this.renderer.toneMappingExposure = 0.95
    // Soft image-based light so the Meshy PBR textures read in their true colours.
    this.scene.environment = new PMREMGenerator(this.renderer).fromScene(new RoomEnvironment(), 0.04).texture
    this.scene.environmentIntensity = 0.65
    this.scene.add(new HemisphereLight('#dff4ff', '#e8c48a', 0.8), new AmbientLight('#ffffff', 0.2))
    const sun = new DirectionalLight('#fff1d6', 2.4)
    sun.position.set(-12, 20, 14)
    sun.castShadow = true
    sun.shadow.mapSize.set(2048, 2048)
    Object.assign(sun.shadow.camera, { left: -24, right: 24, top: 16, bottom: -10, near: 1, far: 70 })
    this.scene.add(sun, sun.target)
    this.sunLight = sun
    this.sea = new ShaderMaterial({ uniforms: { uTime: { value: 0 } }, vertexShader: SEA_VERT, fragmentShader: SEA_FRAG, transparent: true, depthWrite: false })
    const sea = new Mesh(new PlaneGeometry(600, 60), this.sea)
    sea.rotation.x = -Math.PI / 2
    sea.position.set(150, -0.05, -15)
    this.scene.add(sea)
    this.scene.add(this.ruffo)
    this.actors = new Actors(this.scene)
    this.placeholder()
  }

  private sunLight: DirectionalLight

  /** Build the level's static scenery once: Meshy props where they loaded, simple shapes otherwise. */
  async build(run: Run): Promise<void> {
    this.loadBackdrop()
    const props = await loadProps(import.meta.env.BASE_URL)
    const stone = new MeshStandardMaterial({ map: stoneTexture(), roughness: 0.9 })
    const grass = new MeshStandardMaterial({ color: '#7cc24a', roughness: 0.8 })
    const wood = new MeshStandardMaterial({ color: '#9a6a3c', roughness: 0.85 })
    for (const s of run.level.solids) {
      const thin = s.h <= 0.6
      if (!thin && props.block) this.addQuay(s, props.block, props.pot, run.level.goal.x)
      else if (thin && props.pier) this.addPier(s, props.pier)
      else this.addSolid(s, stone, grass, wood)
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
          if (mat && 'emissive' in mat) { mat.emissive.set('#a86a00'); mat.emissiveIntensity = 0.35; mat.metalness = 0.55; mat.roughness = 0.35 }
        })
        g.add(m)
      } else {
        const fan = new Mesh(new SphereGeometry(0.32, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), gold)
        fan.scale.set(1.4, 0.45, 1.5)
        fan.rotation.x = Math.PI / 2
        g.add(fan)
      }
      g.position.set(sh.x, sh.y, 0)
      this.scene.add(g)
      this.shells.push(g)
    }
    this.buildGoal(run.level.goal.x, run.level.goal.y, wood, props.shell)
    this.actors.build(run, props)
  }

  /** The finish: a bunting arch with a life ring, and behind it Ruffo's trophy, a giant golden shell on a pedestal. */
  private buildGoal(x: number, y: number, wood: MeshStandardMaterial, shell?: Prop): void {
    const g = new Group()
    for (const dx of [-1.3, 1.3]) {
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
    g.add(pedestal, trim)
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
    this.scene.add(g)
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
    for (const c of this.confetti) this.scene.remove(c.m)
    this.confetti = []
    this.celebrated = false
    this.face?.clear()
    this.idleT = 0
  }

  /** A stone quay: Meshy grass-topped blocks in a row along the top, a darker stone wall down into the sea. */
  private addQuay(s: Box, block: Prop, pot?: Prop, goalX = Infinity): void {
    const n = Math.max(1, Math.round(s.w / 2.2))
    const tw = s.w / n
    const bh = Math.min(1.5, s.h + 0.2)
    const depth = 2.6
    for (let i = 0; i < n; i++) {
      const b = place(block, tw * 1.04, bh, depth)
      b.position.set(s.x + tw * (i + 0.5), s.y + s.h - bh + 0.05, -depth / 2 + 0.75)
      this.scene.add(b)
    }
    const below = s.y + s.h - bh + 0.05
    if (below > -0.5) {
      const wall = new Mesh(new BoxGeometry(s.w * 0.98, below + 0.6, depth * 0.95), new MeshStandardMaterial({ color: '#b8925e', roughness: 1 }))
      wall.position.set(s.x + s.w / 2, (below - 0.6) / 2, -depth / 2 + 0.75)
      wall.receiveShadow = true
      this.scene.add(wall)
    }
    // A flower pot on the back of long quays.
    if (pot && s.w >= 6) {
      for (let x = s.x + 2.2; x < s.x + s.w - 1.5; x += 7.5) {
        if (x > goalX - 3 && x < goalX + 6) continue
        const p = place(pot, 1.1, 1.1 * pot.size.y / pot.size.x, 1.1 * pot.size.z / pot.size.x)
        p.position.set(x, s.y + s.h, -1.1)
        this.scene.add(p)
      }
    }
  }

  /** A floating wooden platform: the Meshy pier scaled to the box, planks on top. */
  private addPier(s: Box, pier: Prop): void {
    // Short legs, so Ruffo walking underneath does not pass through them.
    const h = 0.7
    const p = place(pier, s.w, h, 1.6)
    p.position.set(s.x + s.w / 2, s.y + s.h - h, -0.1)
    this.scene.add(p)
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
    this.scene.add(m)
    if (!thin) {
      const top = new Mesh(new BoxGeometry(s.w + 0.08, 0.16, depth + 0.08), grass)
      top.position.set(s.x + s.w / 2, s.y + s.h + 0.02, -depth / 2 + 0.7)
      top.receiveShadow = true
      this.scene.add(top)
      // Tufts along the front edge.
      for (let x = s.x + 0.4; x < s.x + s.w - 0.2; x += 1.3 + ((x * 7) % 1)) {
        const tuft = new Mesh(new ConeGeometry(0.18, 0.45, 5), grass)
        tuft.position.set(x, s.y + s.h + 0.25, 0.55)
        this.scene.add(tuft)
      }
      // Posts in the sea under the quay.
      for (const px of [s.x + 0.3, s.x + s.w - 0.3]) {
        const p = new Mesh(new CylinderGeometry(0.16, 0.18, 1.6), wood)
        p.position.set(px, s.y + s.h - 0.6, 0.9)
        p.castShadow = true
        this.scene.add(p)
      }
    }
  }

  private backdrop: Mesh | null = null
  /** Backdrop plane: distance from the camera, size, and where its horizon row sits (share of height from the top). */
  private static BACK = { dist: 80, h: 92, horizon: 0.82, parallax: 0.08 }

  private loadBackdrop(): void {
    new TextureLoader().load(`${import.meta.env.BASE_URL}backdrop-coast.webp`, (tex) => {
      tex.colorSpace = SRGBColorSpace
      const { h } = World.BACK
      const w = (h * tex.image.width) / tex.image.height
      const m = new Mesh(new PlaneGeometry(w, h), new MeshBasicMaterial({ map: tex, fog: false, depthWrite: false, toneMapped: false }))
      m.renderOrder = -1
      this.backdrop = m
      this.scene.add(m)
    })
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
      let head: Object3D | undefined
      m.traverse((o) => { if ((o as { isBone?: boolean }).isBone && /head$/i.test(o.name)) head = o })
      if (head) this.face = new Face(head)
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
    if (name === 'jump') {
      next.setLoop(LoopOnce, 1)
      next.clampWhenFinished = true
      // Start past the run-up so the take-off matches the button press.
      next.time = next.getClip().duration * 0.3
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

  flap(): void { this.flapT = 0.35 }
  /** Ruffo pulls a face (see face.ts). */
  mood(m: Mood, seconds = 0.9): void { this.face?.set(m, seconds) }
  land(speed: number): void { this.squash = Math.min(0.35, speed / 40) }

  /** Draw one frame. `at` is Ruffo's position blended between the last two rule ticks, so motion stays smooth on any screen rate. */
  frame(run: Run, dt: number, at: { x: number; y: number } = run.ruffo): void {
    this.time += dt
    this.sea.uniforms.uTime.value = this.time
    const r = run.ruffo
    this.ruffo.position.set(at.x, at.y, 0)
    if (this.model) this.model.scale.x = 1
    this.ruffo.rotation.y = r.facing > 0 ? 0 : Math.PI
    // Squash on landing, stretch while rising, a wobble for the flap (stand-in and model alike).
    this.squash = Math.max(0, this.squash - dt * 2.5)
    this.flapT = Math.max(0, this.flapT - dt)
    const stretch = r.onGround ? 1 - this.squash : 1 + Math.min(0.12, Math.abs(r.vy) / 120)
    this.ruffo.scale.set(1 / Math.sqrt(stretch), stretch, 1)
    this.ruffo.rotation.z = r.onGround ? -r.vx / TUNING.runSpeed * 0.08 * r.facing : (this.flapT > 0 ? Math.sin(this.time * 60) * 0.12 : 0)
    if (run.done) {
      this.play('idle')
      // Turn to the camera and hop: Big beak. Bigger ego.
      this.ruffo.rotation.y = -Math.PI / 2 + Math.sin(this.time * 2) * 0.3
      this.ruffo.position.y = at.y + Math.abs(Math.sin(this.time * 6)) * 0.35
    } else if (!r.onGround) this.play(r.vy > 0 ? 'jump' : 'fall')
    else if (Math.abs(r.vx) > 0.5) this.play('run')
    else this.play('idle')
    this.mixer?.update(dt)
    // Left standing around, Ruffo loses his patience: a temper, a grumble, a stamp.
    if (r.onGround && Math.abs(r.vx) < 0.1 && !run.done && !run.over && dt > 0) {
      this.idleT += dt
      if (this.idleT > 6) { this.idleT = 0; this.mood('angry', 1.8); this.onGrumble() }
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
    if (this.backdrop) {
      const B = World.BACK
      const eye = this.camY + 0.9
      this.backdrop.position.set(this.camX * (1 - B.parallax) + 18, eye + (B.horizon - 0.5) * B.h, this.camera.position.z - B.dist)
    }
    this.sunLight.position.set(this.camX - 12, 20, 14)
    this.sunLight.target.position.set(this.camX, 0, 0)
    this.renderer.render(this.scene, this.camera)
  }
}
