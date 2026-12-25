import { Color, DoubleSide, Mesh, PlaneGeometry, ShaderMaterial, SRGBColorSpace, TextureLoader, Vector3, Vector4, type Scene } from 'three'
import type { Look } from '../content/looks.ts'

// The painted coast far behind the track. The same strip serves every time of day: the shader recolours it, adds haze,
// and at night stars, a moon and light in the village windows.

/** Distance from the camera, size, where the horizon row sits (share of height from the top), and how much it slides by. */
const BACK = { dist: 80, h: 92, horizon: 0.82, slide: 0.2, below: 50 }
const STRIP = { w: 1888, h: 700 }

/** Windows and lamps in the picture: centre and half size in pixels of the strip. */
const WINDOWS = [
  [1082.7, 335, 4, 8], [1116, 336, 4, 8], [1023.3, 447.3, 4, 4.5], [1044, 449.3, 4, 6], [965, 444, 2, 3], [982.7, 445, 2, 3],
  [1182.7, 490, 4.5, 8], [1217.7, 489.3, 4.5, 8], [1200, 531, 6, 11], [1199.3, 419.3, 2.5, 5], [1215.7, 419.3, 2.5, 5],
  [1275.3, 478.7, 2.5, 7], [1289.3, 479.3, 2.5, 7], [1300, 529.3, 8, 8], [1324.3, 531, 6, 9], [1154, 595, 9, 7],
  [1834, 485, 5, 4], [532, 547, 3, 3],
]

const FRAG = `uniform sampler2D map; uniform vec3 uSky, uLand, uHazeColour; uniform float uColour, uHaze, uNight, uTime, uWaterAmount; uniform vec3 uWater; uniform vec2 uMoon;
uniform vec4 uWindows[${WINDOWS.length}]; varying vec2 vUv;
float hash(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x*p.y); }
void main(){
  vec3 tex = texture2D(map, vUv).rgb, c = tex;
  float isSky = smoothstep(0.12, 0.3, c.b - c.r) * smoothstep(-0.05, 0.1, c.b - c.g) * smoothstep(0.2, 0.26, vUv.y);
  float up = smoothstep(0.2, 0.55, vUv.y);
  float grey = dot(c, vec3(0.3, 0.55, 0.15));
  c = mix(vec3(grey), c, uColour) * mix(uLand, uSky, up);
  float isSea = (1.0 - smoothstep(0.15, 0.25, vUv.y)) * smoothstep(0.1, 0.25, tex.b - tex.r);
  c = mix(c, uWater, uWaterAmount * isSea);
  c = mix(c, uHazeColour, uHaze * (1.0 - smoothstep(0.12, 0.5, vUv.y)) * (1.0 - 0.45*isSea*uWaterAmount));
  if (uNight > 0.0) {
    vec2 px = vec2(vUv.x*${STRIP.w}.0, (1.0 - vUv.y)*${STRIP.h}.0);
    vec2 cell = floor(px/13.0), f = fract(px/13.0) - 0.5;
    float h = hash(cell);
    vec2 off = vec2(hash(cell + 7.0), hash(cell + 13.0)) - 0.5;
    float star = step(0.8, h) * smoothstep(0.11, 0.0, length(f - off*0.7)) * (0.55 + 0.45*sin(uTime*(1.0 + h*2.0) + h*40.0));
    c += star * isSky * vec3(0.75, 0.85, 1.0);
    float d = distance(px, uMoon);
    float disc = smoothstep(17.0, 15.6, d);
    float crater = 0.10*smoothstep(4.0, 2.5, distance(px, uMoon + vec2(-5.0, -3.0))) + 0.08*smoothstep(3.2, 2.0, distance(px, uMoon + vec2(4.0, 5.0)));
    c = mix(c, vec3(0.95, 0.93, 0.80)*(1.0 - crater), disc * isSky);
    c += vec3(0.25, 0.30, 0.42) * exp(-d*0.022) * (0.35 + 0.65*isSky);
    for (int i = 0; i < ${WINDOWS.length}; i++) {
      vec2 q = abs(px - uWindows[i].xy) - uWindows[i].zw;
      float out_ = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0);
      c += vec3(1.0, 0.62, 0.22) * (smoothstep(1.0, -1.0, out_)*0.95 + exp(-max(out_, 0.0)*0.12)*0.16);
    }
  }
  gl_FragColor = vec4(c, 1.0);
  #include <colorspace_fragment>
}`

export class Backdrop {
  private mesh: Mesh
  private mat: ShaderMaterial
  private look: Look | null = null
  private from = 0

  constructor(scene: Scene, base: string) {
    this.mat = new ShaderMaterial({
      depthWrite: false, side: DoubleSide, visible: false,
      uniforms: {
        map: { value: null }, uSky: { value: new Vector3(1, 1, 1) }, uLand: { value: new Vector3(1, 1, 1) }, uHazeColour: { value: new Color() },
        uColour: { value: 1 }, uHaze: { value: 0 }, uWaterAmount: { value: 0 }, uWater: { value: new Color() }, uNight: { value: 0 }, uTime: { value: 0 }, uMoon: { value: { x: 0, y: 0 } },
        uWindows: { value: WINDOWS.map((w) => new Vector4(...w)) },
      },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: FRAG,
    })
    // The sheet hangs lower than the picture (whose last row of sea just runs on), for when the camera is high up.
    const sheet = new PlaneGeometry((BACK.h * STRIP.w) / STRIP.h, BACK.h + BACK.below)
    sheet.translate(0, -BACK.below / 2, 0)
    const { uv } = sheet.attributes
    for (let i = 0; i < uv.count; i++) uv.setY(i, uv.getY(i) * (1 + BACK.below / BACK.h) - BACK.below / BACK.h)
    this.mesh = new Mesh(sheet, this.mat)
    this.mesh.renderOrder = -1
    this.mesh.frustumCulled = false
    scene.add(this.mesh)
    new TextureLoader().load(`${base}backdrop-coast.webp`, (tex) => {
      tex.colorSpace = SRGBColorSpace
      this.mat.uniforms.map.value = tex
      this.mat.visible = true
    })
  }

  set(look: Look, startX: number): void {
    this.look = look
    this.from = startX
    const u = this.mat.uniforms
    u.uSky.value.set(...look.sky)
    u.uLand.value.set(...look.land)
    u.uColour.value = look.colour
    u.uHaze.value = look.haze?.amount ?? 0
    if (look.haze) u.uHazeColour.value.set(look.haze.colour)
    u.uWaterAmount.value = look.water?.amount ?? 0
    if (look.water) u.uWater.value.set(look.water.colour)
    u.uNight.value = look.night ? 1 : 0
    u.uMoon.value = { x: look.view + 150, y: 372 }
    this.mesh.scale.x = look.mirror ? -1 : 1
  }

  frame(camX: number, eyeY: number, camZ: number, time: number): void {
    if (!this.look) return
    const flip = this.look.mirror ? -1 : 1
    const local = ((this.look.view - STRIP.w / 2) / STRIP.w) * ((BACK.h * STRIP.w) / STRIP.h) * flip
    this.mesh.position.set(camX - local - (camX - this.from) * BACK.slide, eyeY + (BACK.horizon - 0.5) * BACK.h, camZ - BACK.dist)
    this.mat.uniforms.uTime.value = time
  }
}
