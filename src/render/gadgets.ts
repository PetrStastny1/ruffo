import {
  Color, DoubleSide, Group, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, Quaternion, ShaderMaterial, Vector3, type Object3D,
} from 'three'
import { worldOf } from '../content/recipes.ts'
import { STYLES } from '../content/styles.ts'
import { anchorAt, plankUp, raftAt, TUNING, ventAt, type Level, type Run, type Wind } from '../game/logic/run.ts'
import { at, bake, type Kit } from './coast.ts'

// The parts of the track that do something: rafts and hanging decks, rotten planks, sail drums, sea urchins, wind and its
// fans, geysers, swinging anchors. All from the Blender kits; moving air and steam are drawn by small shaders. Reads the run, never changes it.

/** A geyser's column: uOn is how hard it blows (0–1), uStir how much it bubbles just before. */
const STEAM_FRAG = `uniform float uTime, uOn, uStir, uTall; varying vec2 vUv;
float hash(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x*p.y); }
float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y); }
void main(){
  float y = vUv.y*uTall;
  float x = (vUv.x - 0.5)*2.6;
  float speed = mix(1.2, 9.0, uOn);
  float n = noise(vec2(x*3.0, y*1.6 - uTime*speed))*0.65 + noise(vec2(x*6.5 + 9.0, y*3.6 - uTime*speed*1.4))*0.35;
  float reach = mix(0.45 + 0.75*uStir, uTall - 0.35, uOn);
  float wide = mix(0.3, 0.42 + 0.3*vUv.y, uOn) + 0.16*(n - 0.5);
  float body = smoothstep(wide, wide*0.55, abs(x)) * smoothstep(reach, reach*0.72, y + (n - 0.5)*0.9);
  float cap = smoothstep(0.62, 0.2, length(vec2(x*0.8, (y - reach*0.94)*0.9)) - (n - 0.5)*0.4) * uOn;
  float a = max(body*(0.55 + 0.45*n), cap*0.85) * mix(0.35 + 0.35*uStir, 0.95, uOn);
  vec3 c = mix(vec3(0.62, 0.84, 0.92), vec3(1.0), smoothstep(0.3, 0.75, n + cap*0.3));
  gl_FragColor = vec4(c, a * smoothstep(0.0, 0.04, vUv.y));
}`

interface Stream { wind: Wind; seeds: { x: number; y: number; z: number; v: number; len: number }[]; mesh: InstancedMesh }

interface Falling { o: Object3D; v: number; spin: number; t: number }

export class Gadgets {
  private rafts: Group[] = []
  private planks: Group[] = []
  private drums: Mesh[] = []
  private urchins: Mesh[] = []
  private hitT: number[] = []
  private streams: Stream[] = []
  private fans: Object3D[] = []
  private socks: Mesh[] = []
  private steam: ShaderMaterial[] = []
  private anchors: Group[] = []
  private air = new MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.6, depthWrite: false, side: DoubleSide })
  private falling = new Map<number, Falling>()
  private mat = new MeshStandardMaterial({ vertexColors: true, roughness: 0.9, envMapIntensity: 0.55 })

  constructor(stage: Object3D, kit: Kit, run: Run) {
    const { level } = run
    const [wr, wg, wb] = STYLES[worldOf(level.id)].wood
    const dye = (r: number, g = r, b = r) => new Color(r * wr, g * wg, b * wb)
    const mesh = (pieces: Parameters<typeof bake>[1]) => {
      const m = new Mesh(bake(kit, pieces), this.mat)
      m.castShadow = m.receiveShadow = true
      return m
    }
    for (const r of level.rafts ?? []) {
      const g = new Group()
      const n = Math.max(3, Math.round(r.w / 0.37))
      const bw = r.w / n
      const pieces: Parameters<typeof bake>[1] = []
      for (let i = 0; i < n; i++) {
        const b = 0.95 + ((i * 7) % 5) * 0.05
        pieces.push({ name: 'plank', m: at(bw * (i + 0.5), -0.06, -0.1 + ((i * 3) % 4 - 1.5) * 0.02, [(bw - 0.012) / 0.36, 1, 1]), tint: dye(b) })
      }
      for (const z of [0.5, -0.7]) pieces.push({ name: 'beam', m: at(r.w / 2, -0.24, z, [r.w + 0.1, 0.7, 1]), tint: dye(1) })
      const afloat = r.dy === 0 && r.y < 1.8
      if (afloat) {
        // Lying barrels carry it.
        for (const x of [0.5, r.w - 0.5]) pieces.push({ name: 'barrel', m: at(x, -0.62, -0.62, [0.95, 1.1, 0.95], 0, 0, Math.PI / 2) })
      } else {
        // It hangs on ropes from somewhere above.
        for (const x of [0.16, r.w - 0.16]) for (const z of [0.62, -0.82]) {
          pieces.push({ name: 'post', m: at(x, -0.1, z, [0.17, 16, 0.17]), tint: new Color(2.6, 2.9, 3.0) })
          pieces.push({ name: 'post_rope', m: at(x, -0.3, z, [0.55, 0.7, 0.55]) })
        }
      }
      g.add(mesh(pieces))
      stage.add(g)
      this.rafts.push(g)
    }
    for (const p of level.rotten ?? []) {
      const g = new Group()
      const n = Math.max(2, Math.round(p.w / 0.42))
      const bw = p.w / n
      const pieces: Parameters<typeof bake>[1] = []
      for (let i = 0; i < n; i++) {
        const b = 0.72 + ((i * 5 + Math.round(p.x)) % 4) * 0.09
        pieces.push({
          name: 'plank', tint: dye(b * 0.95, b * 1.02, b * 0.9),
          m: at(bw * (i + 0.5), -0.06, -0.1 + ((i * 7) % 5 - 2) * 0.05, [(bw - 0.07) / 0.36, 0.85, 0.88], (((i * 3) % 5) - 2) * 0.035, (((i * 11) % 5) - 2) * 0.03),
        })
      }
      pieces.push({ name: 'brace', m: at(p.w / 2, -0.17, 0.35, [p.w * 0.94, 1, 1], 0.03), tint: new Color(0.6, 0.62, 0.55) })
      const m = mesh(pieces)
      m.position.x = -p.w / 2
      g.add(m)
      g.position.set(p.x + p.w / 2, p.y, 0)
      stage.add(g)
      this.planks.push(g)
    }
    for (const d of level.drums ?? []) {
      const m = mesh([{ name: 'drum', m: at(0, 0, 0) }])
      m.position.set(d.x + 0.5, d.y, 0)
      stage.add(m)
      this.drums.push(m)
      this.hitT.push(9)
    }
    for (const u of level.urchins ?? []) {
      const m = mesh([{ name: 'urchin', m: at(0, 0, 0, 1.25) }])
      m.position.set(u.x, u.y, 0.1)
      stage.add(m)
      this.urchins.push(m)
    }
    this.weather(stage, level, mesh)
    for (const v of level.vents ?? []) {
      const ring = mesh([{ name: 'vent', m: at(0, 0, 0, [1.06, 1, 1.15]) }])
      ring.position.set(v.x + TUNING.ventWidth / 2, v.y, -0.05)
      stage.add(ring)
      const tall = v.h + 1.5
      const mat = new ShaderMaterial({
        uniforms: { uTime: { value: 0 }, uOn: { value: 0 }, uStir: { value: 0 }, uTall: { value: tall } }, transparent: true, depthWrite: false,
        vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: STEAM_FRAG,
      })
      const column = new Mesh(new PlaneGeometry(2.6, tall), mat)
      column.position.set(v.x + TUNING.ventWidth / 2, v.y + tall / 2 + 0.05, 0.42)
      column.renderOrder = 3
      stage.add(column)
      this.steam.push(mat)
    }
    for (const a of level.anchors ?? []) {
      // A crane of posts behind the way holds the chain.
      const ground = Math.max(level.waterY - 0.9, ...level.solids.filter((s) => a.x > s.x && a.x < s.x + s.w && s.y + s.h < a.y).map((s) => s.y + s.h))
      const post = mesh([
        { name: 'post', m: at(0, ground - a.y - 0.05, -1.25, [1.15, a.y - ground + 0.45, 1.15]), tint: dye(0.95) },
        { name: 'post_rope', m: at(0, -0.62, -1.25, 1.12), tint: dye(1) },
        { name: 'beam', m: at(0, 0.12, -0.55, [1.75, 0.75, 1.1], Math.PI / 2), tint: dye(0.9) },
        { name: 'brace', m: at(0, -0.42, -0.85, [1.15, 1.2, 1.2], Math.PI / 2, 0.85), tint: dye(0.85) },
      ])
      post.position.set(a.x, a.y, 0)
      stage.add(post)
      const links = Math.max(1, Math.round((a.len - 0.66) / 0.5))
      const step = (a.len - 0.66) / links
      const swing = new Group()
      swing.add(mesh([
        ...Array.from({ length: links }, (_, i) => ({ name: 'link', m: at(0, -i * step, 0, [1, step / 0.5, 1]) })),
        { name: 'anchor', m: at(0, -a.len, 0, 1.08) },
      ]))
      swing.position.set(a.x, a.y, 0)
      stage.add(swing)
      this.anchors.push(swing)
    }
  }

  /** Streaks in the moving air, a wind sock where it blows sideways, a fan on the water under a rising wind. */
  private weather(stage: Object3D, level: Level, mesh: (pieces: Parameters<typeof bake>[1]) => Mesh): void {
    const strip = new PlaneGeometry(1, 0.045)
    ;(level.winds ?? []).forEach((wind, k) => {
      const count = Math.min(46, Math.max(10, Math.round(wind.w * wind.h * (wind.lift ? 1.5 : 0.7))))
      const seeds = Array.from({ length: count }, (_, i) => {
        const h = (n: number) => { const v = Math.sin(i * 12.9898 + n * 78.233 + k * 37.7) * 43758.5453; return v - Math.floor(v) }
        return { x: h(1), y: h(2), z: h(3) * 2.6 - 1.7, v: 0.8 + h(4) * 0.5, len: 0.5 + h(5) * 0.9 }
      })
      const m = new InstancedMesh(strip, this.air, count)
      m.frustumCulled = false
      m.renderOrder = 3
      stage.add(m)
      this.streams.push({ wind, seeds, mesh: m })
      if (wind.lift) {
        const base = mesh([{ name: 'fan_base', m: at(0, 0, 0, [wind.w / 2.15, 1, wind.w / 2.15]) }])
        base.position.set(wind.x + wind.w / 2, level.waterY + 0.42, -0.2)
        const sails = mesh([{ name: 'fan_sails', m: at(0, 0, 0, [wind.w / 2.05, 1.2, wind.w / 2.05]) }])
        sails.position.copy(base.position)
        stage.add(base, sails)
        this.fans.push(sails)
      } else {
        // The sock hangs on a post at the windward end.
        const push = wind.push ?? 0
        const x = push > 0 ? wind.x + 0.5 : wind.x + wind.w - 0.5
        const ground = Math.max(level.waterY - 0.9, ...level.solids.filter((s) => x > s.x && x < s.x + s.w && s.h > 0.6).map((s) => s.y + s.h))
        const top = Math.max(ground, wind.y) + 3.1
        const pole = mesh([{ name: 'post', m: at(0, ground - top - 0.05, 0, [0.42, top - ground + 0.3, 0.42]), tint: new Color(1.5, 1.5, 1.5) }])
        pole.position.set(x, top, -1.5)
        const sock = mesh([{ name: 'windsock', m: at(0, 0, 0, 1.25, push > 0 ? 0 : Math.PI) }])
        sock.position.set(x + Math.sign(push) * 0.1, top, -1.42)
        stage.add(pole, sock)
        this.socks.push(sock)
      }
    })
  }

  private readonly m4 = new Matrix4()
  private readonly q4 = new Quaternion()
  private readonly p3 = new Vector3()
  private readonly s3 = new Vector3()

  private blow(time: number): void {
    for (const { wind, seeds, mesh } of this.streams) {
      const up = !!wind.lift
      const run = up ? wind.h : wind.w
      const speed = up ? wind.lift! * 0.8 : (wind.push ?? 0) * 2.6
      this.q4.setFromAxisAngle(this.p3.set(0, 0, 1), up ? Math.PI / 2 : 0)
      seeds.forEach((s, i) => {
        const along = (((s.x * run + time * speed * s.v) % run) + run) % run
        // Faint at both ends of the stream.
        const fade = Math.min(1, along / 0.9, (run - along) / 0.9)
        const wave = Math.sin(time * 2.2 + i) * 0.07
        if (up) this.p3.set(wind.x + 0.12 + s.y * (wind.w - 0.24) + wave, wind.y + along, s.z * 0.6)
        else this.p3.set(wind.x + along, wind.y + 0.3 + s.y * (wind.h - 0.6) + wave, s.z)
        mesh.setMatrixAt(i, this.m4.compose(this.p3, this.q4, this.s3.set(Math.max(0.001, s.len * fade), fade, 1)))
      })
      mesh.instanceMatrix.needsUpdate = true
    }
    this.fans.forEach((f, i) => { f.rotation.y = -time * 9 + i })
    this.socks.forEach((s, i) => { s.rotation.z = Math.sin(time * 5 + i) * 0.09; s.rotation.y = Math.sin(time * 3.1 + i) * 0.16 })
  }

  drum(index: number): void { this.hitT[index] = 0 }
  /** The plank lets go. */
  drop(index: number): void { this.falling.set(index, { o: this.planks[index], v: 0, spin: index % 2 ? 1.6 : -1.3, t: 0 }) }

  reset(): void { this.falling.clear() }

  /** `tick` may lie between two rule ticks, so rafts move as smoothly as Ruffo on them. */
  frame(run: Run, dt: number, time: number, tick: number): void {
    const { level } = run
    this.blow(time)
    this.steam.forEach((mat, i) => {
      const v = level.vents![i]
      const at = ventAt(v, tick)
      const u = mat.uniforms
      const left = at < TUNING.ventBlow ? 0 : (1 - at) * v.period
      const want = at < TUNING.ventBlow ? 1 : 0
      u.uOn.value += (want - u.uOn.value) * Math.min(1, dt * (want ? 16 : 7))
      u.uStir.value = left > 0 && left < 0.8 ? 1 - left / 0.8 : 0
      u.uTime.value = time
    })
    this.anchors.forEach((g, i) => { g.rotation.z = anchorAt(level.anchors![i], tick).angle })
    this.rafts.forEach((g, i) => {
      const spec = level.rafts![i]
      const p = raftAt(spec, tick)
      g.position.set(p.x, p.y, 0)
      g.rotation.z = Math.sin(time * 1.4 + i) * (spec.dy === 0 && spec.y < 1.8 ? 0.012 : 0.004)
    })
    this.planks.forEach((g, i) => {
      const p = level.rotten![i]
      const wear = run.wear[i]
      const f = this.falling.get(i)
      if (f) {
        f.t += dt
        f.v -= 26 * dt
        g.position.y += f.v * dt
        g.rotation.z += f.spin * dt
        g.rotation.x += f.spin * 0.6 * dt
        if (plankUp(run, i)) this.falling.delete(i)
        else { g.visible = g.position.y > level.waterY - 1; return }
      }
      const shake = wear > 0 && plankUp(run, i) ? wear / TUNING.rotHold : 0
      // It grows back out of nothing in its last quarter second.
      const back = plankUp(run, i) ? 1 : Math.max(0, 1 - (TUNING.rotHold + TUNING.rotBack - wear) / 0.25)
      g.visible = back > 0
      g.scale.setScalar(Math.max(0.01, back))
      g.rotation.set(0, 0, Math.sin(time * 55) * 0.035 * shake)
      g.position.set(p.x + p.w / 2, p.y - shake * 0.07 + Math.sin(time * 70) * 0.012 * shake, 0)
    })
    this.drums.forEach((m, i) => {
      this.hitT[i] += dt
      const t = this.hitT[i]
      const k = t < 0.7 ? Math.exp(-t * 6) * Math.cos(t * 28) * 0.45 : 0
      m.scale.set(1 + k * 0.35, 1 - k, 1 + k * 0.35)
    })
    this.urchins.forEach((m, i) => {
      const s = 1 + Math.sin(time * 2.6 + i * 1.9) * 0.035
      m.scale.set(s, 2 - s, s)
      m.rotation.y = Math.sin(time * 0.7 + i) * 0.35
    })
  }
}

