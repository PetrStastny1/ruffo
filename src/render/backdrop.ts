import {
  Color, CustomBlending, DataTexture, InstancedBufferAttribute, InstancedBufferGeometry, LinearFilter, LinearMipmapLinearFilter, Mesh, OneFactor, OneMinusSrcAlphaFactor, PlaneGeometry,
  ShaderMaterial, SRGBColorSpace, TextureLoader, Vector2, Vector3, type PerspectiveCamera, type Scene, type Texture,
} from 'three'
import cards from '../content/backdrop.json'
import type { Look } from '../content/looks.ts'
import type { WorldId } from '../content/recipes.ts'
import { CLOUDS, FLOCKS, LAND, ROUND, type Place } from '../content/scenery.ts'
import { SEA_FRAG, SEA_VERT } from './sea.ts'

// Everything behind the track: the sky, the sea out to the horizon, and on it islands, boats, birds and clouds as flat cards.
// Each card stands at its real distance in the scene, so land and sea always move as one when the camera does. Three draw
// calls: sky, sea, cards (far to near). The shaders recolour it all for the time of day.

interface Card { uv: number[]; w: number; h: number; below: number; windows: number[][]; marks: Record<string, number[]> }
const SHEETS = cards.sheets as unknown as Record<WorldId | 'common', Record<string, Card>>

/** What a card is; the shader moves and paints each kind its own way. */
const KIND = { land: 0, boat: 1, lamp: 2, cloud: 3, smoke: 4, bird: 5, beam: 6 }
/** Picture units of the sky: this many per metre of height at one metre of distance. */
const SKY_PX = 608.6

const PAINT = `uniform vec3 uSky, uLand, uHazeColour, uAir; uniform float uColour, uHaze, uTime;
vec3 ofDay(vec3 c, float up){ return mix(vec3(dot(c, vec3(0.3, 0.55, 0.15))), c, uColour) * mix(uLand, uSky, up); }
float upIn(float rise){ return smoothstep(0.02, 0.42, rise); }`

const SKY_VERT = `uniform mat4 uUnproject, uTurn; varying vec3 vDir;
void main(){ vec4 p = uUnproject * vec4(position.xy, 1.0, 1.0); vDir = mat3(uTurn) * (p.xyz / p.w); gl_Position = vec4(position.xy, 0.99999, 1.0); }`
const SKY_FRAG = `${PAINT}
uniform sampler2D uRamp; uniform float uNight, uAurora; uniform vec2 uMoon; varying vec3 vDir;
float hash(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x*p.y); }
void main(){
  vec2 t = vDir.xy / max(-vDir.z, 0.001);
  vec3 c = ofDay(texture2D(uRamp, vec2(0.5, clamp(t.y*1.45, 0.02, 0.98))).rgb, upIn(t.y));
  c = mix(c, uHazeColour, uHaze * (1.0 - smoothstep(-0.05, 0.37, t.y)));
  if (uNight > 0.0) {
    vec2 px = t * ${SKY_PX};
    vec2 cell = floor(px/13.0), f = fract(px/13.0) - 0.5;
    float h = hash(cell);
    vec2 off = vec2(hash(cell + 7.0), hash(cell + 13.0)) - 0.5;
    float star = step(0.8, h) * smoothstep(0.11, 0.0, length(f - off*0.7)) * (0.55 + 0.45*sin(uTime*(1.0 + h*2.0) + h*40.0));
    c += star * smoothstep(0.01, 0.08, t.y) * vec3(0.75, 0.85, 1.0);
    if (uAurora > 0.0) {
      float h2 = t.y*0.87 - 0.13 - 0.03*sin(px.x*0.006 + uTime*0.12) - 0.025*sin(px.x*0.017 - uTime*0.2);
      float rays = 0.55 + 0.45*sin(px.x*0.09 + sin(px.x*0.021 + uTime*0.3)*4.0 + uTime*0.4);
      float curtain = smoothstep(-0.02, 0.015, h2) * exp(-max(h2, 0.0)*8.5) * rays;
      c += curtain * mix(vec3(0.10, 0.85, 0.50), vec3(0.45, 0.25, 0.85), clamp(h2*3.2, 0.0, 1.0)) * 0.95;
    }
    float d = distance(px, uMoon * ${SKY_PX});
    float crater = 0.10*smoothstep(4.0, 2.5, distance(px, uMoon * ${SKY_PX} + vec2(-5.0, 3.0))) + 0.08*smoothstep(3.2, 2.0, distance(px, uMoon * ${SKY_PX} + vec2(4.0, -5.0)));
    c = mix(c, vec3(0.95, 0.93, 0.80)*(1.0 - crater), smoothstep(17.0, 15.6, d));
    c += vec3(0.25, 0.30, 0.42) * exp(-d*0.022);
  }
  gl_FragColor = vec4(c, 1.0);
  #include <colorspace_fragment>
  // A breath of noise, or the slow gradient shows its steps.
  gl_FragColor.rgb += (hash(gl_FragCoord.xy) - 0.5) / 255.0;
}`

const CARD_VERT = `attribute vec4 aRect, aSpot, aBox, aKind; uniform float uTime, uCamX;
varying vec2 vUv, vAt; varying vec4 vKind, vRect; varying float vRise, vHigh, vAge;
void main(){
  vec2 q = position.xy + vec2(0.0, 0.5), o = aBox.xy + q * vec2(aBox.z, abs(aBox.w));
  float kind = aKind.x, phase = aKind.z;
  // The nearest of its rounds: far outside the screen it jumps to the other side.
  float x = aSpot.x + aSpot.w*uTime;
  x += aSpot.z * floor((uCamX - x)/aSpot.z + 0.5);
  vAge = 0.0;
  if (kind == ${KIND.boat}.0) {
    float a = sin(uTime*0.9 + phase)*0.035;
    o = vec2(o.x*cos(a) - o.y*sin(a), o.x*sin(a) + o.y*cos(a) + sin(uTime*1.3 + phase)*0.12);
  } else if (kind == ${KIND.smoke}.0) {
    vAge = fract(phase + uTime*0.03);
    o = aBox.xy + vec2(vAge*(0.5 + 2.6*vAge), 2.5*vAge) * aBox.w + position.xy * aBox.zw * (0.45 + 1.9*sqrt(vAge));
  } else if (kind == ${KIND.bird}.0) {
    o.y += sin(uTime*0.6 + phase*1.7)*0.7;
  } else if (kind == ${KIND.beam}.0) {
    o = aBox.xy + vec2(position.x*aBox.z*cos(uTime*0.6), position.y*aBox.w);
  }
  vec4 world = vec4(x + o.x, o.y, aSpot.y, 1.0);
  vUv = mix(aRect.xy, aRect.zw, position.xy + 0.5);
  vAt = position.xy * abs(aBox.zw);
  vRect = aRect;
  vKind = aKind;
  vHigh = o.y;
  vRise = (o.y - cameraPosition.y) / max(cameraPosition.z - aSpot.y, 1.0);
  gl_Position = projectionMatrix * viewMatrix * world;
}`
const CARD_FRAG = `${PAINT}
uniform sampler2D map, uCommon; uniform float uLamps;
varying vec2 vUv, vAt; varying vec4 vKind, vRect; varying float vRise, vHigh, vAge;
void main(){
  float kind = floor(vKind.x + 0.5), air = vKind.y, cover = 1.0;
  vec4 c = vec4(0.0);
  if (kind == ${KIND.lamp}.0) {
    // A lit window: half its size and the reach of its glow come in the rectangle.
    vec2 q = abs(vAt) - vRect.xy;
    float out_ = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0), r = vRect.z;
    c = vec4(vec3(1.0, 0.68, 0.30) * (smoothstep(0.08*r, -0.08*r, out_)*0.72 + exp(-max(out_, 0.0)/r*3.6)*0.26*smoothstep(1.0, 0.4, out_/r)) * (1.0 - air), 1.0);
    c.rgb *= uLamps * vKind.z;
    cover = 0.0;
  } else if (kind == ${KIND.beam}.0) {
    vec2 q = vAt / vRect.xy;
    float wide = 0.05 + 0.5*abs(q.x), turn = abs(sin(uTime*0.6));
    c = vec4(vec3(1.0, 0.92, 0.68) * (pow(1.0 - min(abs(q.x), 1.0), 1.6) * smoothstep(wide, 0.0, abs(q.y)) * 0.42 + turn*turn*turn*exp(-length(vAt)*0.35)*0.7) * uLamps, 1.0);
    cover = 0.0;
  } else if (kind == ${KIND.bird}.0) {
    vec2 q = vAt / vRect.xy;
    float beat = sin(uTime*7.0 + vKind.z*2.3) * smoothstep(-0.2, 0.5, sin(uTime*0.55 + vKind.z));
    float s = abs(q.x), wing = s*(1.5 + 0.7*beat) - s*s*(1.45 + 0.1*beat) - 0.1, thick = 0.13*(1.0 - s*0.85);
    float d = abs(q.y - wing), soft = fwidth(q.y) + 0.02;
    c = vec4(ofDay(mix(vec3(0.95), vec3(0.32, 0.36, 0.42), smoothstep(0.62, 0.85, s)), 0.3), smoothstep(thick + soft, thick - soft, d) * step(s, 0.98));
  } else {
    vec2 uv = vUv;
    // Below the water line it is a reflection, and that trembles.
    if (kind < 1.5 && vHigh < 0.0) uv.x += sin(vHigh*5.0 + uTime*1.9) * 0.0011 * min(1.0, -vHigh);
    c = vKind.w > 0.5 ? texture2D(uCommon, uv) : texture2D(map, uv);
    float up = kind == ${KIND.cloud}.0 ? upIn(vRise) : kind == ${KIND.smoke}.0 ? 0.3 : 0.0;
    c.rgb = ofDay(c.rgb, up);
    if (kind == ${KIND.smoke}.0) {
      c.a *= smoothstep(0.0, 0.08, vAge) * pow(1.0 - vAge, 1.3) * 0.9;
      c.rgb += vec3(1.0, 0.32, 0.08) * uLamps * smoothstep(0.22, 0.0, vAge) * 0.5;
    }
    c.rgb = mix(c.rgb, ofDay(uAir, 0.0), air * (1.0 - 0.4*smoothstep(0.0, 0.25, vRise)));
  }
  if (cover > 0.5) c.rgb = mix(c.rgb, uHazeColour, min(uHaze * (0.62 + 1.1*air), 0.94) * (1.0 - 0.85*smoothstep(-0.02, 0.32, vRise)));
  gl_FragColor = vec4(c.rgb, c.a);
  if (cover > 0.5) {
    #include <colorspace_fragment>
  }
  // Premultiplied: light adds itself, everything else covers.
  gl_FragColor = vec4(gl_FragColor.rgb * c.a, c.a * cover);
}`

/** How much air lies in front of something this far away. */
const airAt = (dist: number): number => 0.62 * (1 - Math.exp(-dist / 430))

export class Backdrop {
  readonly sea: ShaderMaterial
  private sky: ShaderMaterial
  private cards: ShaderMaterial
  private seaMesh: Mesh
  private cardMesh: Mesh<InstancedBufferGeometry, ShaderMaterial>
  private textures = new Map<WorldId | 'common', Texture>()
  private waiting = new Map<WorldId | 'common', Promise<void>>()
  private base: string

  constructor(scene: Scene, base: string) {
    this.base = base
    const paint = { uSky: { value: new Vector3(1, 1, 1) }, uLand: { value: new Vector3(1, 1, 1) }, uHazeColour: { value: new Color() }, uAir: { value: new Color() }, uColour: { value: 1 }, uHaze: { value: 0 }, uTime: { value: 0 } }
    const night = { uNight: { value: 0 }, uMoon: { value: new Vector2(0.34, 0.2) } }
    const layer = (order: number, mesh: Mesh): Mesh => { mesh.renderOrder = order; mesh.frustumCulled = false; scene.add(mesh); return mesh }
    this.sky = new ShaderMaterial({
      uniforms: { ...paint, ...night, uRamp: { value: null }, uAurora: { value: 0 }, uUnproject: { value: null }, uTurn: { value: null } },
      vertexShader: SKY_VERT, fragmentShader: SKY_FRAG, transparent: true, depthWrite: false,
    })
    layer(-3, new Mesh(new PlaneGeometry(2, 2), this.sky))
    this.sea = new ShaderMaterial({
      uniforms: { ...paint, ...night, uGlint: { value: 1 }, uWater: { value: new Color() }, uWaterAmount: { value: 0 } },
      vertexShader: SEA_VERT, fragmentShader: SEA_FRAG, transparent: true, depthWrite: false,
    })
    this.seaMesh = layer(-2, new Mesh(seaSheet(), this.sea))
    this.seaMesh.position.y = -0.05
    this.cards = new ShaderMaterial({
      uniforms: { ...paint, map: { value: null }, uCommon: { value: null }, uCamX: { value: 0 }, uLamps: { value: 0 } },
      vertexShader: CARD_VERT, fragmentShader: CARD_FRAG, transparent: true, depthWrite: false,
      blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor, blendSrcAlpha: OneFactor, blendDstAlpha: OneMinusSrcAlphaFactor,
    })
    this.cardMesh = new Mesh(new InstancedBufferGeometry(), this.cards)
    this.cardMesh.visible = false
    layer(-1, this.cardMesh)
  }

  /** The pictures of a world; resolves when it can be shown (or when they cannot be had: then there is only sky and sea). */
  load(world: WorldId): Promise<void> {
    return Promise.all([this.file('common'), this.file(world)]).then(() => {})
  }

  private file(name: WorldId | 'common'): Promise<void> {
    let file = this.waiting.get(name)
    if (!file) {
      file = new TextureLoader().loadAsync(`${this.base}backdrop-${name}.webp`).then((tex) => {
        tex.colorSpace = SRGBColorSpace
        tex.minFilter = LinearMipmapLinearFilter
        this.textures.set(name, tex)
      }, () => {
        // A lost connection: the next level tries again.
        this.waiting.delete(name)
      })
      this.waiting.set(name, file)
    }
    return file
  }

  /** The world and the time of day of a level that starts at `startX`. */
  set(look: Look, world: WorldId, startX: number): void {
    const sky = this.sky.uniforms, sea = this.sea.uniforms, u = this.cards.uniforms
    // (The three share their paint.)
    sky.uSky.value.set(...look.sky)
    sky.uLand.value.set(...look.land)
    sky.uColour.value = look.colour
    sky.uHaze.value = look.haze?.amount ?? 0
    if (look.haze) sky.uHazeColour.value.set(look.haze.colour)
    const ramp = (cards.sky as Record<WorldId, string[]>)[world]
    sky.uAir.value.set(ramp[ramp.length - 3])
    ;(sky.uRamp.value as DataTexture | null)?.dispose()
    sky.uRamp.value = rampTexture(ramp)
    sky.uNight.value = look.night && !look.flakes ? 1 : look.night ? 0.5 : 0
    sky.uAurora.value = look.aurora ? 1 : 0
    sea.uWaterAmount.value = look.water?.amount ?? 0
    if (look.water) sea.uWater.value.set(look.water.colour)
    sea.uGlint.value = look.night ? 0.45 : look.rain ? 0.5 : 1
    u.uLamps.value = look.night ? 1 : look.lamps ?? 0
    const [map, common] = [this.textures.get(world), this.textures.get('common')]
    this.cardMesh.visible = !!map && !!common
    if (!map || !common) return
    u.map.value = map
    u.uCommon.value = common
    this.cardMesh.geometry.dispose()
    this.cardMesh.geometry = layOut(look, world, startX)
  }

  frame(camera: PerspectiveCamera, time: number): void {
    camera.updateMatrixWorld()
    this.sky.uniforms.uTime.value = time
    this.sky.uniforms.uUnproject.value = camera.projectionMatrixInverse
    this.sky.uniforms.uTurn.value = camera.matrixWorld
    this.cards.uniforms.uCamX.value = camera.position.x
    this.seaMesh.position.x = camera.position.x
  }
}

/** The sea: a sheet that widens towards the horizon (x is measured from the camera). */
function seaSheet(): PlaneGeometry {
  const rows = [-25000, -5000, -1000, -250, -80, -30, -12, 0, 16]
  const g = new PlaneGeometry(2, 1, 8, rows.length - 1)
  const { position: p } = g.attributes
  for (let j = 0; j < rows.length; j++) for (let i = 0; i <= 8; i++) {
    const k = j * 9 + i
    p.setXYZ(k, (i / 4 - 1) * (60 + (16 - rows[j]) * 1.9), 0, rows[j])
  }
  return g
}

function rampTexture(colours: string[]): DataTexture {
  const data = new Uint8Array(colours.length * 4)
  colours.toReversed().forEach((hex, i) => {
    const v = parseInt(hex.slice(1), 16)
    data.set([v >> 16, (v >> 8) & 255, v & 255, 255], i * 4)
  })
  const tex = new DataTexture(data, 1, colours.length)
  tex.colorSpace = SRGBColorSpace
  tex.minFilter = tex.magFilter = LinearFilter
  tex.needsUpdate = true
  return tex
}

/** Every card of a world for one level, far to near, as instances of one quad. */
function layOut(look: Look, world: WorldId, startX: number): InstancedBufferGeometry {
  const rect: number[] = [], spot: number[] = [], box: number[] = [], kind: number[] = []
  const add = (r: number[], s: number[], b: number[], k: number[]): void => { rect.push(...r); spot.push(...s); box.push(...b); kind.push(...k) }
  const side = look.mirror ? -1 : 1
  // Which part of the scenery is behind the start.
  const turned = (look.view - 1000) * 0.0016
  const worlds = Object.keys(LAND) as WorldId[]
  const sky = CLOUDS.map((c) => ({ ...c, at: c.at + worlds.indexOf(world) * 0.83 + turned * 0.7 }))
  const places: Place[] = [...LAND[world], ...sky].toSorted((a, b) => b.dist - a.dist)
  let nth = 0
  for (const p of places) {
    const common = SHEETS.common[p.card]
    const card = common ?? SHEETS[world][p.card]
    const size = p.size ?? 1, face = (p.flip ? -1 : 1) * side, air = p.up ? 0.12 : airAt(p.dist)
    // The camera is about ten metres in front of the track.
    const at = [startX + p.dist * (p.at - turned) * side, 10.5 - p.dist, p.dist * ROUND, (p.drift ?? 0) * side]
    const [u0, v0, u1, v1] = card.uv
    const what = p.up ? KIND.cloud : p.card.startsWith('boat') || p.card === 'bergs' ? KIND.boat : KIND.land
    if (card.marks.crater) {
      // Smoke rises from the crater, behind its rim.
      const puff = SHEETS.common.puff, wide = 24 * size
      for (let i = 0; i < 9; i++) add(i % 2 ? puff.uv : [puff.uv[2], puff.uv[1], puff.uv[0], puff.uv[3]], at, [card.marks.crater[0] * size * face, (card.marks.crater[1] - 4) * size, wide, wide * 0.9], [KIND.smoke, air * 0.8, i / 9, 1])
    }
    add(face < 0 ? [u1, v0, u0, v1] : [u0, v0, u1, v1], at, [0, (p.up ?? 0) - card.below * size, card.w * size, card.h * size], [what, air, nth * 2.4, common ? 1 : 0])
    if (look.night || look.lamps) {
      for (const [i, [x, y, hw, hh]] of card.windows.entries()) {
        // In a big town some are asleep.
        if (card.windows.length > 20 && i % 5 < 2) continue
        // Lava glows wider and softer than a window.
        const lava = !!card.marks.crater, [w, h] = [hw * size, hh * size], r = lava ? w * 3 : Math.max(2.6, w * 4) * Math.sqrt(p.dist / 125)
        add([w, h, r, 0], at, [x * size * face, y * size - h - r, (w + r) * 2, (h + r) * 2], [KIND.lamp, air, lava ? 0.4 : 1, 0])
      }
      if (card.marks.lamp) add([75, 14, 0, 0], at, [card.marks.lamp[0] * size * face, card.marks.lamp[1] * size, 150, 28], [KIND.beam, air, 0, 0])
    }
    nth++
  }
  if (!look.night && !look.rain) for (const f of FLOCKS) for (let i = 0; i < f.birds; i++) {
    const dx = (i - (f.birds - 1) / 2) * 3.4, r = 0.95 + (i % 3) * 0.12
    add([r, r * 0.6, 0, 0], [startX + f.dist * (f.at - turned) * side, 10.5 - f.dist, f.dist * ROUND, f.drift * side], [dx, f.up + Math.abs(dx) * 0.35 + (i % 2) * 0.8, r * 2, r * 1.2], [KIND.bird, airAt(f.dist), i * 1.9 + f.dist, 0])
  }
  const quad = new PlaneGeometry(1, 1)
  const g = new InstancedBufferGeometry()
  g.index = quad.index
  g.setAttribute('position', quad.attributes.position)
  g.setAttribute('aRect', new InstancedBufferAttribute(new Float32Array(rect), 4))
  g.setAttribute('aSpot', new InstancedBufferAttribute(new Float32Array(spot), 4))
  g.setAttribute('aBox', new InstancedBufferAttribute(new Float32Array(box), 4))
  g.setAttribute('aKind', new InstancedBufferAttribute(new Float32Array(kind), 4))
  g.instanceCount = kind.length / 4
  return g
}
