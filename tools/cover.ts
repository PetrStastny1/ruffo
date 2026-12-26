// Stills of Ruffo out of the running game, for the loading screen and the store: npx vite --port 43761, then
// node tools/cover.ts <out dir> [shot names]. Nothing is drawn that is not in the game; only the camera and the pose are set.
import { mkdirSync, writeFileSync } from 'node:fs'
import { chromium } from '@playwright/test'

interface Shot {
  /** The level whose place and light it is taken in. */
  level: number
  size: [number, number]
  /** Where Ruffo flies, how he is turned (0 = to the right, -1.57 = to the camera), tilted, and his face. */
  at: [number, number]
  turn: number
  tilt: number
  mood: string
  /** Seconds after a wing beat began (the wings are spread around 0.1). */
  beat: number
  vy: number
  /** Camera: distance, height above Ruffo's middle, how far beside him it looks (in metres), field of view. */
  eye: { dist: number; up: number; dx: number; dy: number; fov: number }
  /** Extra things: the nth crab under him, shells beside him ([dx, dy, size]). */
  crab?: [number, number, number]
  shells?: [number, number, number][]
  /** Only Ruffo on a transparent ground. */
  alone?: boolean
}

export const SHOTS: Record<string, Shot> = {
  boot: { level: 1, size: [560, 560], at: [30, 6], turn: -0.75, tilt: 0.1, mood: 'smug', beat: 0.1, vy: 3, eye: { dist: 7.5, up: 0.1, dx: 0.1, dy: 0.05, fov: 22 }, alone: true },
  // Poki wants a square without text: one clear figure in motion, simple ground, nothing like its own #83FFE7.
  'poki-attack': { level: 3, size: [1024, 1024], at: [30, 3.75], turn: -0.7, tilt: -0.35, mood: 'grumpy', beat: 0.12, vy: 4, eye: { dist: 3.05, up: -0.1, dx: 0.62, dy: -0.18, fov: 44 }, crab: [1.2, -0.62, 1] },
  'poki-portrait': { level: 10, size: [1024, 1024], at: [24.5, 3.75], turn: -0.85, tilt: 0, mood: 'smug', beat: 0.12, vy: 4, eye: { dist: 2.3, up: 0.55, dx: 0.38, dy: 0.45, fov: 44 } },
}

const [out = '/tmp/cover', ...names] = process.argv.slice(2)
mkdirSync(out, { recursive: true })
const shots: [string, Shot][] = process.env.SHOT ? [['try', JSON.parse(process.env.SHOT) as Shot]] : Object.entries(SHOTS).filter(([n]) => !names.length || names.includes(n))
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--mute-audio'] })
for (const [name, shot] of shots) {
  const page = await browser.newPage({ viewport: { width: 640, height: 640 } })
  page.on('pageerror', (e) => console.error(name, e.message))
  await page.goto(`http://127.0.0.1:43761/?level=${shot.level}`)
  await page.waitForFunction(() => !document.getElementById('boot') || document.getElementById('boot')!.classList.contains('open'), undefined, { timeout: 60_000 })
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- a look into the scene's private parts
  const url = await page.evaluate(async (s: Shot) => {
    const { ruffo } = window as any
    ruffo.film([])
    const w = ruffo.world, run = ruffo.run(), r = run.ruffo
    const [W, H] = s.size
    Object.assign(r, { x: s.at[0], y: s.at[1], vx: 5, vy: s.vy, onGround: false, facing: 1, hurt: 0, peck: 0 })
    w.mood(s.mood, 99)
    const at = { x: r.x, y: r.y }
    for (let i = 0; i < 50; i++) w.frame(run, 1 / 60, at, 0)
    w.flap()
    for (let t = 0; t < s.beat; t += 1 / 120) w.frame(run, 1 / 120, at, 0)
    // The pose and the camera of the picture.
    w.ruffo.rotation.set(0, s.turn, s.tilt)
    const mid = at.y + 1.05
    w.renderer.setPixelRatio(1)
    w.renderer.setSize(W, H, false)
    const cam = w.camera
    Object.assign(cam, { aspect: W / H, fov: s.eye.fov })
    cam.clearViewOffset()
    cam.updateProjectionMatrix()
    cam.position.set(at.x + s.eye.dx, mid + s.eye.up, s.eye.dist)
    cam.lookAt(at.x + s.eye.dx, mid + s.eye.dy, 0)
    w.sunLight.position.copy(w.sunFrom).setX(at.x + w.sunFrom.x)
    w.sunLight.target.position.set(at.x, 0, 0)
    // Nobody else in the picture.
    for (const o of [...w.actors.enemies, ...w.actors.crates, ...w.shells]) o.visible = false
    if (s.crab) {
      const crab = w.actors.enemies[run.enemies.findIndex((e: any) => e.kind === 'crab')]
      crab.visible = true
      crab.position.set(at.x + s.crab[0], at.y + s.crab[1], 0.2)
      crab.rotation.y = 0
      crab.scale.multiplyScalar(s.crab[2])
    }
    s.shells?.forEach(([dx, dy, size], i) => {
      const m = w.shells[i]
      m.visible = true
      m.position.set(at.x + dx, mid + dy, 0.3)
      m.rotation.set(0, 0.35 - i * 0.3, 0.1 * i)
      m.scale.multiplyScalar(size)
    })
    const draw = (): string => { w.backdrop.frame(cam, w.time); w.renderer.render(w.scene, cam); return w.renderer.domElement.toDataURL('image/png') }
    if (!s.alone) return draw()
    // On black and on white: what differs is the ground showing through.
    for (const o of w.scene.children) if (o !== w.ruffo && !o.isLight) o.visible = false
    w.scene.fog = null
    const pixels = async (hex: number): Promise<Uint8ClampedArray> => {
      w.scene.background = w.scene.background.clone().setHex(hex)
      const img = new Image()
      img.src = draw()
      await img.decode()
      const c = document.createElement('canvas')
      Object.assign(c, { width: W, height: H })
      const g = c.getContext('2d')!
      g.drawImage(img, 0, 0)
      return g.getImageData(0, 0, W, H).data
    }
    const [black, white] = [await pixels(0x000000), await pixels(0xffffff)]
    const c = document.createElement('canvas')
    Object.assign(c, { width: W, height: H })
    const g = c.getContext('2d')!
    const d = g.createImageData(W, H)
    for (let i = 0; i < black.length; i += 4) {
      const a = Math.max(0, Math.min(1, 1 - (white[i + 1] - black[i + 1]) / 255))
      for (let k = 0; k < 3; k++) d.data[i + k] = a > 0.004 ? Math.min(255, black[i + k] / a) : 0
      d.data[i + 3] = Math.round(a * 255)
    }
    g.putImageData(d, 0, 0)
    return c.toDataURL('image/png')
  }, shot)
  writeFileSync(`${out}/${name}.png`, Buffer.from(url.split(',')[1], 'base64'))
  console.log(`${name}: ${shot.size.join(' x ')}`)
  await page.close()
}
await browser.close()
