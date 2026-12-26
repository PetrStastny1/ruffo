import {
  BoxGeometry, Color, DoubleSide, Euler, Group, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, PlaneGeometry, Quaternion,
  AdditiveBlending, BufferAttribute, BufferGeometry, CanvasTexture, PointLight, ShaderMaterial, SRGBColorSpace, Sprite, SpriteMaterial, Vector3, type Material, type Object3D,
} from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import type { Box, Level, Solid } from '../game/logic/run.ts'
import { STYLES, type Style } from '../content/styles.ts'
import { worldOf } from '../content/recipes.ts'

// The track built from the Blender kits (tools/blender/coast_kit.py and worlds_kit.py → public/models/*-kit.glb): quays laid
// block by block, wooden piers on rope-bound posts, rocks and foam at the water line, plants, arches with lanterns, barrels,
// jars and buoys. Every level is laid out from the same few pieces, the same way each time.

interface Part { geometry: BufferGeometry; matrix: Matrix4 }
export type Kit = Map<string, Part>

/** The coast's pieces, which every world uses, and those of the later worlds. */
export async function loadKit(base: string): Promise<Kit | null> {
  const [coast, worlds] = await Promise.all([loadPieces(`${base}models/coast-kit.glb`), loadPieces(`${base}models/worlds-kit.glb`)])
  return coast && new Map([...coast, ...(worlds ?? [])])
}

/** Every named mesh of a file made by tools/blender. */
export async function loadPieces(url: string): Promise<Kit | null> {
  try {
    const loader = new GLTFLoader()
    loader.setMeshoptDecoder(MeshoptDecoder)
    const gltf = await loader.loadAsync(url)
    gltf.scene.updateMatrixWorld(true)
    const kit: Kit = new Map()
    gltf.scene.traverse((o) => {
      const m = o as Mesh
      // The file stores positions as small integers; the node's matrix turns them back into metres.
      if (m.isMesh) kit.set(m.name, { geometry: m.geometry, matrix: m.matrixWorld.clone() })
    })
    return kit.size ? kit : null
  } catch {
    return null
  }
}

/** Several pieces baked into one geometry (metres, plain floats), for things that move as a whole. */
export function bake(kit: Kit, pieces: { name: string; m: Matrix4; tint?: Color }[]): BufferGeometry {
  const pos: number[] = []
  const nor: number[] = []
  const col: number[] = []
  const idx: number[] = []
  const v = new Vector3()
  for (const { name, m, tint } of pieces) {
    const part = kit.get(name)
    if (!part) continue
    const g = part.geometry
    const full = m.clone().multiply(part.matrix)
    const turn = full.clone().invert().transpose()
    const base = pos.length / 3
    const { position, normal, color } = g.attributes
    for (let i = 0; i < position.count; i++) {
      v.fromBufferAttribute(position, i).applyMatrix4(full)
      pos.push(v.x, v.y, v.z)
      v.fromBufferAttribute(normal, i).transformDirection(turn)
      nor.push(v.x, v.y, v.z)
      col.push(color.getX(i) * (tint?.r ?? 1), color.getY(i) * (tint?.g ?? 1), color.getZ(i) * (tint?.b ?? 1))
    }
    for (let i = 0; i < g.index!.count; i++) idx.push(base + g.index!.getX(i))
  }
  const out = new BufferGeometry()
  out.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3))
  out.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3))
  out.setAttribute('color', new BufferAttribute(new Float32Array(col), 3))
  out.setIndex(idx)
  return out
}

/** A piece's place: position, scale, turns. */
export function at(x: number, y: number, z: number, scale: [number, number, number] | number = 1, ry = 0, rz = 0, rx = 0): Matrix4 {
  const s = typeof scale === 'number' ? new Vector3(scale, scale, scale) : new Vector3(...scale)
  return new Matrix4().compose(new Vector3(x, y, z), new Quaternion().setFromEuler(new Euler(rx, ry, rz, 'YXZ')), s)
}

let glowMap: CanvasTexture | null = null
function glowTexture(): CanvasTexture {
  if (glowMap) return glowMap
  const c = document.createElement('canvas')
  c.width = c.height = 128
  const g = c.getContext('2d')!
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64)
  grad.addColorStop(0, 'rgba(255,226,150,1)')
  grad.addColorStop(0.25, 'rgba(255,190,90,0.45)')
  grad.addColorStop(1, 'rgba(255,150,50,0)')
  g.fillStyle = grad
  g.fillRect(0, 0, 128, 128)
  glowMap = new CanvasTexture(c)
  glowMap.colorSpace = SRGBColorSpace
  return glowMap
}

/** The quay's front face and back edge (z), shared with the props that stand on it. */
export const FRONT = 0.75
export const BACK = -1.95
/** Length of level (m) drawn as one batch. */
const STRETCH = 16

function rng(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Cut a length into pieces between min and max that add up to it exactly. */
function split(total: number, min: number, max: number, r: () => number): number[] {
  const out: number[] = []
  let left = total
  while (left > max) {
    let w = min + r() * (max - min)
    if (left - w < min) w = left - min
    out.push(w)
    left -= w
  }
  out.push(left)
  return out
}

/** Pieces that are big at their own size, for when they stand in for a small plant. */
const SMALL: Record<string, number> = { pine_b: 0.42, snow_a: 0.55, snow_b: 0.6, coral: 0.6, lavender: 0.85 }

const WALL = [['stone_c', 0.7], ['stone_a', 1.0], ['stone_d', 1.15], ['stone_b', 1.4]] as const
const CAPS = [['cap_c', 0.9], ['cap_a', 1.2], ['cap_b', 1.6]] as const
/** The piece whose own width is closest to the wanted one, so it is stretched the least. */
function closest<T extends readonly (readonly [string, number])[]>(set: T, w: number): T[number] {
  let best = set[0]
  for (const s of set) if (Math.abs(s[1] - w) < Math.abs(best[1] - w)) best = s
  return best
}

const FOAM_VERT = `varying vec2 vUv; varying vec3 vPos; void main(){ vUv = uv; vec4 w = modelMatrix * vec4(position,1.); vPos = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`
/** A band of foam against a wall (uv.y = 0 at the wall) with ripples drifting out from it. */
const FOAM_EDGE = `uniform float uTime; uniform vec3 uTint; varying vec2 vUv; varying vec3 vPos;
void main(){
  float edge = 0.26 + 0.09*sin(vPos.x*3.1 + uTime*1.3) + 0.05*sin(vPos.x*7.3 - uTime*2.0);
  float a = 1.0 - smoothstep(edge - 0.1, edge, vUv.y);
  float r = fract(vUv.y*1.6 - uTime*0.22 + 0.15*sin(vPos.x*1.7));
  float ring = smoothstep(0.0, 0.1, r) * (1.0 - smoothstep(0.1, 0.24, r)) * (1.0 - vUv.y) * 0.55;
  float ends = smoothstep(0.0, 0.06, vUv.x) * smoothstep(1.0, 0.94, vUv.x);
  gl_FragColor = vec4(uTint, max(a*0.92, ring) * ends);
}`
/** A ring of foam round a rock or an islet. */
const FOAM_RING = `uniform float uTime; uniform vec3 uTint; varying vec2 vUv; varying vec3 vPos;
void main(){
  vec2 p = vUv*2.0 - 1.0;
  float d = length(p), ang = atan(p.y, p.x);
  float rim = 0.62 + 0.05*sin(ang*5.0 + uTime*1.1 + vPos.x) + 0.03*sin(ang*11.0 - uTime*1.7);
  float a = smoothstep(rim - 0.2, rim - 0.06, d) * (1.0 - smoothstep(rim, rim + 0.07, d));
  float r = fract(d*2.2 - uTime*0.25);
  float ring = smoothstep(0.0, 0.1, r) * (1.0 - smoothstep(0.1, 0.25, r)) * smoothstep(rim, rim + 0.1, d) * (1.0 - smoothstep(0.8, 1.0, d)) * 0.5;
  gl_FragColor = vec4(uTint, max(a*0.9, ring));
}`

/** Vertex-coloured material with a hand-painted grain: soft noise in world space, stretched along the wood's length. */
/** `shades` repaints the piece from its darkest to its lightest tone, for stone of another kind. */
function grained(scale: Vector3, strength: number, shades?: [string, string]): MeshStandardMaterial {
  const mat = new MeshStandardMaterial({ vertexColors: true, roughness: 0.95, envMapIntensity: 0.55 })
  // Three.js shares a compiled shader between materials that look alike to it; this one comes in two kinds.
  mat.customProgramCacheKey = () => (shades ? 'grain-shades' : 'grain')
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uGrain = { value: scale }
    sh.uniforms.uGrainAmount = { value: strength }
    if (shades) { sh.uniforms.uDark = { value: new Color(shades[0]) }; sh.uniforms.uLight = { value: new Color(shades[1]) } }
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vGrain;')
      .replace('#include <project_vertex>', `#include <project_vertex>
        vec4 grainPos = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          grainPos = instanceMatrix * grainPos;
        #endif
        vGrain = (modelMatrix * grainPos).xyz;`)
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vGrain; uniform vec3 uGrain; uniform float uGrainAmount;${shades ? ' uniform vec3 uDark, uLight;' : ''}
        float grainHash(vec3 p){ p = fract(p*0.3183099 + 0.1); p *= 17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
        float grainNoise(vec3 x){
          vec3 i = floor(x), f = fract(x); f = f*f*(3.0-2.0*f);
          return mix(mix(mix(grainHash(i),grainHash(i+vec3(1,0,0)),f.x),mix(grainHash(i+vec3(0,1,0)),grainHash(i+vec3(1,1,0)),f.x),f.y),
                     mix(mix(grainHash(i+vec3(0,0,1)),grainHash(i+vec3(1,0,1)),f.x),mix(grainHash(i+vec3(0,1,1)),grainHash(i+vec3(1,1,1)),f.x),f.y),f.z);
        }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        ${shades ? 'diffuseColor.rgb = mix(uDark, uLight, smoothstep(0.04, 0.56, dot(diffuseColor.rgb, vec3(0.4, 0.5, 0.1))));' : ''}
        float grain = grainNoise(vGrain*uGrain)*0.6 + grainNoise(vGrain*uGrain*3.1 + 7.0)*0.4;
        float spots = smoothstep(0.68, 0.8, grainNoise(vGrain*uGrain*1.9 + 31.0));
        diffuseColor.rgb *= 1.0 + (grain - 0.5)*uGrainAmount - spots*uGrainAmount*0.28;`)
  }
  return mat
}

interface Item { m: Matrix4; c: Color }
interface Floater { g: Group; y: number; phase: number; roll: number }

export class Coast {
  private items = new Map<string, Item[]>()
  private foamEdge = new ShaderMaterial({ uniforms: { uTime: { value: 0 }, uTint: { value: new Color(1, 1, 1) } }, vertexShader: FOAM_VERT, fragmentShader: FOAM_EDGE, transparent: true, depthWrite: false })
  private foamRing = new ShaderMaterial({ uniforms: { uTime: { value: 0 }, uTint: { value: new Color(1, 1, 1) } }, vertexShader: FOAM_VERT, fragmentShader: FOAM_RING, transparent: true, depthWrite: false })
  private floaters: Floater[] = []
  private scene: Object3D
  private kit: Kit
  private level: Level
  private r: () => number
  private style: Style
  private stone: Material
  private rock: Material
  private alongX = grained(new Vector3(1.1, 13, 13), 0.55)
  private alongY = grained(new Vector3(13, 1.1, 13), 0.55)
  private alongZ = grained(new Vector3(13, 13, 1.1), 0.55)
  private plain = new MeshStandardMaterial({ vertexColors: true, roughness: 0.8, envMapIntensity: 0.6 })
  private leaf = new MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: DoubleSide, envMapIntensity: 0.45 })
  private ice = new MeshStandardMaterial({ vertexColors: true, roughness: 0.12, metalness: 0.05, envMapIntensity: 1.5 })
  /** Sails that turn, and flames that flicker. */
  private spinners: Object3D[] = []
  private flames: Sprite[] = []

  private landmarks = 0
  private lamps: Vector3[] = []
  private lampLights: PointLight[] = []
  private lit: boolean
  private clear: [number, number] | undefined

  /**
   * `foam` tints the white of the water for the time of day; `lit` puts burning lamps along the way.
   * `clear` is a stretch kept free of decoration on a stage that is not a level: there is no finish either.
   */
  constructor(scene: Object3D, kit: Kit, level: Level, foam: Color, lit: boolean, clear?: [number, number]) {
    this.scene = scene
    this.kit = kit
    this.level = level
    this.lit = lit
    this.clear = clear
    this.style = STYLES[worldOf(level.id)]
    this.stone = grained(new Vector3(3.2, 4.2, 3.2), 0.42, this.style.stone)
    this.rock = grained(new Vector3(3.2, 4.2, 3.2), 0.42, this.style.rock)
    this.foamEdge.uniforms.uTint.value = foam
    this.foamRing.uniforms.uTint.value = foam
    let seed = 7
    for (const ch of level.id) seed = (seed * 31 + ch.charCodeAt(0)) >>> 0
    this.r = rng(seed)
    for (const s of level.solids) if (s.h <= 0.6) this.pier(s); else this.quay(s)
    for (const p of level.rotten ?? []) this.stilts(p.x, p.w, p.y)
    this.water()
    if (!clear) this.finish()
    this.flush()
    this.light()
  }

  private material(name: string): Material {
    if (/^(leaves|vine|grass|blossom|palm|fern|lavender)/.test(name)) return this.leaf
    if (/^(stone|cap|arch)/.test(name)) return this.stone
    if (name.startsWith('rock')) return this.rock
    if (/^(ice|icicles)/.test(name)) return this.ice
    if (name === 'plank') return this.alongZ
    if (/^(beam|brace)/.test(name)) return this.alongX
    if (/^(post|barrel)/.test(name)) return this.alongY
    return this.plain
  }

  private put(name: string, x: number, y: number, z: number, scale: [number, number, number] | number = 1, ry = 0, tint?: Color, rz = 0, rx = 0): void {
    const part = this.kit.get(name)
    if (!part) return
    const m = at(x, y, z, scale, ry, rz, rx).multiply(part.matrix)
    let list = this.items.get(name)
    if (!list) this.items.set(name, list = [])
    list.push({ m, c: tint ?? new Color(1, 1, 1) })
  }

  /** Sun-bleached or shaded, never the same twice; wet and dark near the water. */
  private stoneTint(y: number): Color {
    const b = 0.9 + this.r() * 0.16
    const c = new Color(b, b * (0.97 + this.r() * 0.04), b * (0.93 + this.r() * 0.07))
    const wet = Math.min(1, Math.max(0, (this.level.waterY + 0.5 - y) / 0.45))
    return c.lerp(new Color(0.5, 0.55, 0.5), wet * 0.75)
  }

  private foam(mat: ShaderMaterial, x: number, z: number, w: number, d: number): void {
    const m = new Mesh(new PlaneGeometry(w, d), mat)
    m.rotation.x = -Math.PI / 2
    m.position.set(x, this.level.waterY - 0.03, z)
    m.renderOrder = 2
    this.scene.add(m)
  }

  /** A sand-stone quay: two rows of cap slabs to walk on, courses of blocks down into the sea, rocks and foam at its foot. */
  private quay(s: Solid): void {
    const r = this.r
    const { style } = this
    const top = s.y + s.h
    /** A wall stands on another quay: it needs blocks only down to there, and nothing on it. */
    const wall = this.level.solids.some((q) => q !== s && Math.abs(q.y + q.h - s.y) < 0.01 && q.x < s.x + 0.01 && q.x + q.w > s.x + s.w - 0.01)
    const x0 = s.x
    const x1 = s.x + s.w
    const water = this.level.waterY
    // Caps overhang the wall a little; their joints never line up between the two rows.
    for (const [zFront, depth] of [[FRONT + 0.08, 1.33], [FRONT + 0.08 - 1.33, BACK - (FRONT + 0.08 - 1.33)]] as const) {
      const d = Math.abs(depth)
      let x = x0 - 0.05
      for (const w of split(s.w + 0.1, 0.9, 1.65, r)) {
        const [name, own] = closest(CAPS, w)
        this.put(name, x + w / 2, top - 0.15, zFront - d / 2, [(w + 0.015) / own, 1, d / 1.4], 0, this.stoneTint(top))
        x += w
      }
    }
    // Courses of blocks on the front and round both ends.
    const course = 0.6
    for (let c = 0; ; c++) {
      const y = top - 0.3 - course / 2 - c * course
      if (y < (wall ? s.y : water - 0.75)) break
      let x = x0
      for (const w of split(s.w, 0.68, 1.45, r)) {
        const [name, own] = closest(WALL, w)
        this.put(name, x + w / 2, y, FRONT - 0.35 + (r() - 0.7) * 0.07, [(w + 0.01) / own, 1, 1], 0, this.stoneTint(y))
        x += w
      }
      for (const side of [-1, 1]) {
        let z = FRONT - 0.7
        for (const w of split(z - BACK, 0.68, 1.3, r)) {
          const [name, own] = closest(WALL, w)
          this.put(name, (side < 0 ? x0 : x1) - side * (0.35 + (r() - 0.7) * 0.06), y, z - w / 2, [(w + 0.01) / own, 1, 1], side * Math.PI / 2, this.stoneTint(y))
          z -= w
        }
      }
    }
    // What shows in the joints between the blocks.
    const coreTop = top - 0.1
    const core = new Mesh(new BoxGeometry(s.w - 0.5, coreTop - (water - 1.2), FRONT - 0.45 - BACK - 0.1), new MeshStandardMaterial({ color: style.core, roughness: 1 }))
    core.position.set(s.x + s.w / 2, (coreTop + water - 1.2) / 2, (FRONT - 0.45 + BACK + 0.1) / 2)
    core.receiveShadow = true
    this.scene.add(core)
    if (s.ice) this.glaze(s)
    if (wall) return
    // A landmark on the long quays, barrels and jars at the back; nothing stands where Ruffo walks.
    const taken: [number, number][] = []
    const free = (x: number, half: number) => taken.every(([a, b]) => x + half < a || x - half > b)
    const { goal } = this.level
    if (this.clear) taken.push(this.clear)
    if (goal.x > x0 && goal.x < x1) taken.push([goal.x - 3, goal.x + 6])
    if (style.pots && s.w >= 6) for (let x = x0 + 2.2; x < x1 - 1.5; x += 7.5) taken.push([x - 0.7, x + 0.7])
    for (const a of this.level.anchors ?? []) taken.push([a.x - 0.6, a.x + 0.6])
    // Where something is learned, only that stands there.
    for (const h of this.level.hints ?? []) if (h.of !== undefined) taken.push([h.x0, h.x1 + 0.5])
    for (const v of this.level.vents ?? []) taken.push([v.x - 0.3, v.x + 1.5])
    if (s.w >= 7.5) {
      for (let x = x0 + 4.6 + r() * 0.6; x < x1 - 2.2; x += 15) if (free(x, 1.6) && this.openSky(x, 2.4, top)) { this.landmark(x, top); taken.push([x - 2.2, x + 2.2]) }
    }
    if (s.w >= 4) for (let x = x0 + 0.7 + r() * 2.5; x < x1 - 0.6; x += 3 + r() * 4) {
      if (!free(x, 0.45)) continue
      const thing = style.clutter[Math.floor(r() * style.clutter.length)]
      if (thing === 'torch') this.torch(x, top, BACK + 0.6)
      else this.put(thing, x, top - 0.01, BACK + 0.6 + r() * 0.15, 0.85 + r() * 0.25, thing === 'chest' ? (r() - 0.5) * 0.8 : r() * 6.3, this.dye(thing))
      if (thing === 'barrel' && r() < 0.5 && free(x + 0.85, 0.4)) this.put('barrel', x + 0.82, top - 0.01, BACK + 0.45, 0.85, r() * 6.3)
      taken.push([x - 0.5, x + 1.3])
    }
    if (this.lit) for (let x = x0 + 1.2; x < x1 - 0.4; x += 4.5) if (free(x, 0.3)) { this.lamp(x, top, BACK + 0.5); taken.push([x - 0.4, x + 0.4]) }
    // Plants along the back edge, vines over the front, tufts in the joints.
    for (let x = x0 + 0.5 + r() * 1.2; x < x1 - 0.4; x += 1.1 + r() * 1.6) {
      if (this.clear && x > this.clear[0] && x < this.clear[1]) continue
      const name = style.plants[Math.floor(r() * style.plants.length)]
      this.put(name, x, top - 0.02, BACK + 0.25 + r() * 0.35, (1.2 + r() * 0.7) * (SMALL[name] ?? 1), r() * 6.3, this.dye(name))
    }
    for (let x = x0 + 0.4 + r() * 1.5; x < x1 - 0.3; x += 2.2 + r() * 2.6) {
      const name = style.vines[Math.floor(r() * style.vines.length)]
      if (name === 'icicles') { if (!s.ice) this.put(name, x, top - 0.27, FRONT + 0.05, 0.8 + r() * 0.4) }
      else this.put(name, x, top - 0.03, FRONT + 0.1, 1 + r() * 0.35, 0, this.dye(name))
    }
    for (let x = x0 + 0.3 + r() * 2; x < x1 - 0.3; x += 1.8 + r() * 2.4) {
      const name = style.tufts[Math.floor(r() * style.tufts.length)]
      this.put(name, x, top - 0.02, BACK + 0.7 + r() * 0.5, (0.9 + r() * 0.5) * (SMALL[name] ?? 1), r() * 6.3, this.dye(name))
    }
    // Rocks in the surf at the foot of the wall, with foam round them and along the wall.
    for (let x = x0 - 0.3 + r() * 2; x < x1 + 0.3; x += 2.4 + r() * 3) {
      const name = ['rock_a', 'rock_b', 'rock_c'][Math.floor(r() * 3)]
      const k = 0.8 + r() * 0.65
      const z = FRONT + 0.3 + r() * 0.75
      this.put(name, x, water - 0.02, z, k, r() * 6.3)
      this.foam(this.foamRing, x, z, 2.3 * k, 2.0 * k)
    }
    this.foam(this.foamEdge, s.x + s.w / 2, FRONT + 0.62, s.w + 0.5, 1.3)
  }

  /** Clear ice over the caps, with icicles along the front. */
  private glaze(s: Solid): void {
    const r = this.r
    const top = s.y + s.h
    const depth = FRONT + 0.16 - (BACK - 0.02)
    let x = s.x - 0.08
    for (const w of split(s.w + 0.16, 1.4, 2.7, r)) {
      const [name, own] = w > 2 ? ['ice_b', 2.4] as const : ['ice_a', 1.6] as const
      this.put(name, x + w / 2, top + 0.012, FRONT + 0.16 - depth / 2, [(w + 0.02) / own, 0.9, depth])
      x += w
    }
    for (let ix = s.x + 0.4; ix < s.x + s.w - 0.3; ix += 0.95) this.put('icicles', ix, top - 0.15, FRONT + 0.12, [1, 0.6 + r() * 0.6, 1])
  }

  /** The world's own shade on plants and wood. */
  private dye(name: string): Color | undefined {
    const { leaf, wood } = this.style
    if (/^(leaves|vine|grass|fern|palm)/.test(name)) return new Color(...leaf)
    if (/^(barrel|post|plank|beam|brace)/.test(name)) return new Color(...wood)
    return undefined
  }

  private torch(x: number, y: number, z: number): void {
    this.put('torch', x, y - 0.02, z, 1, this.r() * 6.3)
    const flame = new Sprite(new SpriteMaterial({ map: glowTexture(), depthWrite: false, transparent: true, color: '#ffb35a' }))
    flame.position.set(x, y + 1.85, z + 0.05)
    this.scene.add(flame)
    this.flames.push(flame)
    if (this.lit) this.lamps.push(new Vector3(x, y + 1.95, z))
  }

  /** The big thing on a long quay: an arch, a windmill, a palm, a fir, what is left of a ship. */
  private landmark(x: number, y: number): void {
    const { landmarks } = this.style
    const name = landmarks[this.landmarks++ % landmarks.length]
    const r = this.r
    if (name === 'arch') { this.archway(x, y); return }
    const z = BACK + 0.55
    if (name === 'mill') {
      this.put(name, x, y - 0.02, BACK + 0.35)
      const sails = this.kit.get('mill_sails')
      if (sails) {
        const g = new Group()
        const m = new Mesh(sails.geometry, this.plain)
        m.applyMatrix4(sails.matrix)
        m.castShadow = true
        g.add(m)
        g.position.set(x, y + 2.73, BACK + 1.36)
        g.rotation.z = r() * 6
        this.scene.add(g)
        this.spinners.push(g)
      }
    } else if (name === 'palm') {
      const side = r() < 0.5 ? -1 : 1
      this.put(name, x, y - 0.02, z - 0.2, 1 + r() * 0.2, side > 0 ? 0.3 : Math.PI - 0.3, this.dye(name))
      this.put(name, x - side * 0.9, y - 0.02, z - 0.35, 0.72 + r() * 0.15, side > 0 ? Math.PI - 0.5 : 0.5, this.dye(name))
      this.put('fern', x + side * 0.7, y - 0.02, z + 0.1, 1.1, r() * 6, this.dye('fern'))
    } else if (name === 'pine_a') {
      this.put(name, x, y - 0.02, z - 0.25, 1.15 + r() * 0.25, r() * 6)
      this.put('pine_b', x - 1.25, y - 0.02, z - 0.1, 1 + r() * 0.2, r() * 6)
      this.put(name, x + 1.3, y - 0.02, z - 0.3, 0.85 + r() * 0.2, r() * 6)
      this.put('snow_a', x + 0.5, y - 0.03, z + 0.3, 1.1, r())
    } else {
      this.put(name, x, y - 0.02, z - 0.15, name === 'mast' ? 0.95 : 0.9, name === 'ribs' ? (r() - 0.5) * 0.3 : (r() - 0.5) * 0.5)
      if (name === 'ribs') this.put('coral', x + 1.6, y - 0.02, z + 0.4, 1, r() * 6)
    }
    if (this.lit) this.lamp(x + 1.9, y, BACK + 0.5)
  }

  /** Thin grey posts behind a rotten plank. */
  private stilts(x: number, w: number, top: number): void {
    const bottom = this.level.waterY - 0.9
    for (const px of [x + 0.18, x + w - 0.18]) {
      this.put('post', px, bottom, -0.8, [0.55, top - 0.1 - bottom, 0.55], px, new Color(0.62, 0.66, 0.6))
      this.foam(this.foamRing, px, -0.8, 0.8, 0.8)
    }
  }

  /** A lamp on a post at the back of the walkway. */
  private lamp(x: number, y: number, z: number): void {
    this.put('post', x, y - 0.02, z, [0.5, 1.75, 0.5], x)
    this.put('lantern', x, y + 1.72 + 0.78, z)
    this.lamps.push(new Vector3(x, y + 1.95, z))
  }

  /** Glow round every burning lamp, and four real lights that follow the player from lamp to lamp. */
  private light(): void {
    if (!this.lit) return
    const mat = new SpriteMaterial({ map: glowTexture(), blending: AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.8, color: '#ffb866' })
    for (const p of this.lamps) {
      const s = new Sprite(mat)
      s.position.copy(p).setZ(p.z + 0.2)
      s.scale.setScalar(2.6)
      this.scene.add(s)
    }
    for (let i = 0; i < Math.min(4, this.lamps.length); i++) {
      const l = new PointLight('#ffb45a', 26, 9, 1.7)
      this.scene.add(l)
      this.lampLights.push(l)
    }
  }

  /** No platform hangs over this stretch of ground. */
  private openSky(x: number, half: number, top: number): boolean {
    return this.level.solids.every((s) => s.y < top || x + half < s.x || x - half > s.x + s.w)
  }

  /** The finish: two rope-bound posts for the bunting and a stepped stone pedestal for the trophy (world.ts hangs those). */
  private finish(): void {
    const { x, y } = this.level.goal
    for (const dx of [-0.8, 1.8]) {
      this.put('post', x + dx, y - 0.02, -0.1, [0.95, 3.25, 0.95], dx)
      this.put('post_rope', x + dx, y + 3.2, -0.1, 0.95, dx)
    }
    this.put('stone_b', x + 3.5, y + 0.15, -0.9, [1.35, 0.55, 1.95], 0, this.stoneTint(y + 1))
    this.put('stone_a', x + 3.5, y + 0.55, -0.9, [1.3, 0.85, 1.35], 0, this.stoneTint(y + 1))
    this.put('cap_b', x + 3.5, y + 0.92, -0.9, [1, 0.6, 0.85], 0, this.stoneTint(y + 1))
  }

  /** The highest ground under a point, or the sea bed. */
  private groundBelow(x: number, y: number): number {
    let g = this.level.waterY - 0.9
    for (const s of this.level.solids) {
      const t = s.y + s.h
      if (x > s.x && x < s.x + s.w && t < y - 0.3 && t > g) g = t
    }
    return g
  }

  /** A wooden platform: deck boards on two beams, rope-bound posts behind it down to the ground, short stubs in front. */
  private pier(s: Box): void {
    const r = this.r
    const top = s.y + s.h
    const n = Math.max(2, Math.round(s.w / 0.37))
    const bw = s.w / n
    const [wr, wg, wb] = this.style.wood
    const wood = () => { const b = 0.88 + r() * 0.2; return new Color(b * wr, b * 0.98 * wg, b * 0.95 * wb) }
    for (let i = 0; i < n; i++) {
      this.put('plank', s.x + bw * (i + 0.5), top - 0.06, -0.1 + (r() - 0.5) * 0.07, [(bw - 0.012) / 0.36, 1, 1], (r() - 0.5) * 0.03, wood())
    }
    for (const z of [0.52, -0.74]) this.put('beam', s.x + s.w / 2, top - 0.12 - 0.17, z, [s.w + 0.16, 1, 1], 0, wood())
    const inset = Math.min(0.28, s.w * 0.12)
    for (const x of [s.x + inset, s.x + s.w - inset]) {
      const ground = this.groundBelow(x, top)
      const head = top + 0.34
      this.put('post', x, ground - 0.05, -0.92, [1, head - 0.62 - ground + 0.05, 1], r() * 6.3, wood())
      this.put('post_rope', x, head - 0.62, -0.92, 1, r() * 6.3, wood())
      // In front only a stub, so nothing stands between the camera and whoever walks underneath.
      this.put('post', x, top - 0.62, 0.7, [0.85, 0.6, 0.85], r() * 6.3, wood())
      this.put('post_rope', x, top - 0.36, 0.7, 0.85, r() * 6.3, wood())
      if (ground <= this.level.waterY) this.foam(this.foamRing, x, -0.92, 1.1, 1.1)
    }
    if (this.lit) {
      const x = s.x + s.w - inset
      this.put('lantern', x, top + 0.34 + 0.78, -0.92)
      this.lamps.push(new Vector3(x, top + 0.58, -0.92))
    }
    // A cross brace between the back posts of a long platform.
    if (s.w > 2.2) {
      const len = Math.hypot(s.w - inset * 2, 0.9)
      const ang = Math.atan2(0.9, s.w - inset * 2)
      for (const k of [-1, 1]) this.put('brace', s.x + s.w / 2, top - 1.0, -0.95, [len, 1, 1], 0, wood(), k * ang)
    }
  }

  /** Out in the water behind the track: buoys and loose rocks. The painted backdrop does the rest. */
  private water(): void {
    const r = this.r
    const water = this.level.waterY
    const length = this.level.length
    for (let x = 4 + r() * 7; x < length + 10; x += 12 + r() * 10) this.float('buoy', x, -3.6 - r() * 2.5, 1.1 + r() * 0.5, r() * 6.3, 0.12)
    for (let x = -6 + r() * 6; x < length + 12; x += 7 + r() * 9) {
      const k = 0.9 + r() * 1.1
      const z = -3.4 - r() * 4
      this.put(['rock_a', 'rock_b', 'rock_c'][Math.floor(r() * 3)], x, water - 0.02, z, k, r() * 6.3)
      this.foam(this.foamRing, x, z, 2.3 * k, 2.0 * k)
    }
  }

  /** A stone arch behind the walkway with a lantern in it and bougainvillea over one shoulder. */
  private archway(x: number, y: number): void {
    const r = this.r
    const z = BACK + 0.55
    this.put('arch', x, y, z, 1, 0, this.stoneTint(y + 2))
    this.put('lantern', x, y + 1.75 + 1.2 - 0.02, z, 1.15)
    this.lamps.push(new Vector3(x, y + 2.3, z))
    const side = r() < 0.5 ? -1 : 1
    for (const [dx, dy, k] of [[1.75, 2.2, 1.05], [1.45, 2.95, 1.2], [0.75, 3.4, 1.05], [1.95, 1.45, 0.8], [0.05, 3.55, 0.75]] as const) {
      if (this.style.pots) this.put('blossom', x + side * dx, y + dy, z + 0.3 + r() * 0.15, k, r() * 6.3)
    }
    if (this.style.plants.includes('leaves_a')) this.put('leaves_a', x - side * 1.95, y - 0.02, z + 0.5, 1.4, r() * 6.3)
  }

  /** Something afloat that rides the swell. */
  private float(name: string, x: number, z: number, scale: number, ry: number, roll: number): void {
    const part = this.kit.get(name)
    if (!part) return
    const mesh = new Mesh(part.geometry, this.plain)
    mesh.applyMatrix4(part.matrix)
    mesh.castShadow = true
    const g = new Group()
    g.add(mesh)
    g.position.set(x, this.level.waterY, z)
    g.rotation.y = ry
    g.scale.setScalar(scale)
    this.scene.add(g)
    this.floaters.push({ g, y: this.level.waterY, phase: x * 0.7, roll })
  }

  /** One instanced mesh per piece and stretch of the level, so what is off screen is not drawn. */
  private flush(): void {
    for (const [name, list] of this.items) {
      const part = this.kit.get(name)!
      const mat = this.material(name)
      const stretches = new Map<number, Item[]>()
      for (const it of list) {
        const k = Math.floor(it.m.elements[12] / STRETCH)
        const at = stretches.get(k)
        if (at) at.push(it); else stretches.set(k, [it])
      }
      for (const items of stretches.values()) {
        const mesh = new InstancedMesh(part.geometry, mat, items.length)
        items.forEach((it, i) => { mesh.setMatrixAt(i, it.m); mesh.setColorAt(i, it.c) })
        mesh.computeBoundingSphere()
        // Wall blocks and small leaves throw no shadow anyone would miss.
        mesh.castShadow = name === 'blossom' || name === 'palm' || (mat !== this.leaf && !/^(stone|rock|snow|ice)/.test(name))
        mesh.receiveShadow = true
        this.scene.add(mesh)
      }
    }
    this.items.clear()
  }

  frame(time: number, x: number): void {
    if (this.lampLights.length) {
      const near = [...this.lamps].sort((a, b) => Math.abs(a.x - x) - Math.abs(b.x - x))
      this.lampLights.forEach((l, i) => l.position.copy(near[i]).setZ(near[i].z + 0.9))
    }
    this.foamEdge.uniforms.uTime.value = time
    this.foamRing.uniforms.uTime.value = time
    this.spinners.forEach((g, i) => { g.rotation.z = -time * 0.55 + i })
    this.flames.forEach((s, i) => { const k = 0.72 + 0.1 * Math.sin(time * 11 + i * 2) + 0.06 * Math.sin(time * 23 + i); s.scale.set(k, k * 1.35, 1) })
    for (const f of this.floaters) {
      f.g.position.y = f.y + Math.sin(time * 1.3 + f.phase) * 0.05
      f.g.rotation.z = Math.sin(time * 0.9 + f.phase) * f.roll
    }
  }
}
