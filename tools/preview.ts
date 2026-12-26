// The animated thumbnail for Poki (square, 60 fps, 4 to 6 s, no sound): npx vite --port 43761, then node tools/preview.ts <out.mp4>.
// It starts from the cover and lets it happen, then shows two moments of the game as the bot plays them. No HUD: only the canvas.
import { spawn } from 'node:child_process'
import { chromium, type Page } from '@playwright/test'
import { levels } from '../src/content/levels.ts'
import { solve } from '../src/game/logic/bot.ts'
import { startRun } from '../src/game/logic/run.ts'
import { SHOTS } from './shots.ts'

const out = process.argv[2] ?? '/tmp/preview.mp4'
const FPS = 60, SIZE = 1080
/** Level, from which second of the bot's run, how long. */
const SCENES: [number, number, number][] = [[44, 14.0, 1.75], [75, 6.2, 1.75]]
const COVER = 1.3

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--mute-audio'] })
const ff = spawn('ffmpeg', ['-loglevel', 'error', '-y', '-f', 'image2pipe', '-c:v', 'mjpeg', '-r', String(FPS), '-i', '-', '-c:v', 'libx264', '-crf', '18', '-preset', 'medium', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-an', out], { stdio: ['pipe', 'inherit', 'inherit'] })
const add = async (url: string): Promise<void> => { if (!ff.stdin.write(Buffer.from(url.split(',')[1], 'base64'))) await new Promise((r) => ff.stdin.once('drain', r)) }
const open = async (level: number): Promise<Page> => {
  const page = await browser.newPage({ viewport: { width: SIZE, height: SIZE } })
  page.on('pageerror', (e) => console.error(level, e.message))
  await page.goto(`http://127.0.0.1:43761/?level=${level}`)
  await page.waitForFunction(() => !document.getElementById('boot'), undefined, { timeout: 60_000 })
  await page.evaluate(() => { (window as unknown as { setTimeout: unknown }).setTimeout = () => 0 })
  return page
}

// The cover comes to life: a hop back, the lunge, the crab goes flat, and up and away.
{
  const s = SHOTS['poki-attack'], page = await open(s.level)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- the scene's private parts, as in cover.ts
  await page.evaluate((s: any) => {
    const { ruffo } = window as any
    ruffo.film([])
    const w = ruffo.world, run = ruffo.run(), r = run.ruffo, cam = w.camera
    Object.assign(r, { x: s.at[0], y: s.at[1], vx: 5, vy: s.vy, onGround: false, facing: 1, hurt: 0, peck: 0 })
    w.mood(s.mood, 99)
    const at = { x: r.x, y: r.y }, mid = at.y + 1.05
    for (let i = 0; i < 50; i++) w.frame(run, 1 / 60, at, 0)
    w.flap()
    for (let t = 0; t < s.beat; t += 1 / 120) w.frame(run, 1 / 120, at, 0)
    const n = run.enemies.findIndex((e: any) => e.kind === 'crab'), crab = w.actors.enemies[n], size = crab.scale.x
    const hide = [...w.actors.enemies, ...w.actors.crates, ...w.shells]
    let hit = false
    const ease = (x: number): number => { const k = Math.max(0, Math.min(1, x)); return k * k * (3 - 2 * k) }
    ;(window as any).cover = (t: number): string => {
      const back = ease(t / 0.3) - ease((t - 0.3) / 0.12), strike = ease((t - 0.3) / 0.12), up = Math.max(0, t - 0.46)
      const x = at.x - back * 0.16 + strike * 0.42 + up * 0.35, y = at.y + back * 0.22 - strike * 0.32 + up * 4.6 - up * up * 4.6
      if (!hit && t > 0.43) { hit = true; w.mood('laugh', 99); w.flap() }
      w.frame(run, t === 0 ? 0 : 1 / 60, { x, y }, 0)
      w.ruffo.rotation.set(0, s.turn, s.tilt + back * 0.2 - strike * 0.3 * (1 - ease(up / 0.25)) + ease(up / 0.5) * 0.45)
      for (const o of hide) o.visible = false
      crab.visible = true
      crab.rotation.y = 0
      const flat = hit ? 0.42 + 0.18 * Math.exp(-(t - 0.43) * 6) * Math.sin((t - 0.43) * 40) : 1 + Math.sin(t * 14) * 0.025
      crab.position.set(at.x + s.crab[0], at.y + s.crab[1], 0.2)
      crab.scale.set(size * (hit ? 1.22 : 1), size * flat, size)
      Object.assign(cam, { aspect: 1, fov: s.eye.fov })
      cam.updateProjectionMatrix()
      // The camera pulls back so that both stay in the picture.
      const pull = ease((t - 0.42) / 0.7)
      cam.position.set(at.x + s.eye.dx + pull * 0.3, mid + s.eye.up + pull * 0.2, s.eye.dist + pull * 2.1)
      cam.lookAt(at.x + s.eye.dx + pull * 0.3, mid + s.eye.dy + pull * 0.12, 0)
      w.sunLight.position.copy(w.sunFrom).setX(at.x + w.sunFrom.x)
      w.sunLight.target.position.set(at.x, 0, 0)
      w.backdrop.frame(cam, w.time)
      w.renderer.render(w.scene, cam)
      return w.renderer.domElement.toDataURL('image/jpeg', 0.95)
    }
  }, s)
  for (let f = 0; f < Math.round(COVER * FPS); f++) await add(await page.evaluate((t) => (window as unknown as { cover(t: number): string }).cover(t), f / FPS))
  await page.close()
}
for (const [n, from, seconds] of SCENES) {
  const plan = solve(startRun(levels[n - 1]), { shellWorth: 2.5, beam: 90 }), page = await open(n)
  await page.evaluate(({ script, from }) => {
    const { ruffo } = window as unknown as { ruffo: { film(s: unknown): void; advance(dt: number): void; world: { renderer: { render: unknown } } } }
    ruffo.film(script)
    // To the moment without drawing, the last second with (the camera and the effects settle).
    const { renderer } = ruffo.world, { render } = renderer
    renderer.render = () => {}
    for (let t = 0; t < from - 1; t += 1 / 60) ruffo.advance(1 / 60)
    renderer.render = render
    for (let t = 0; t < 1; t += 1 / 60) ruffo.advance(1 / 60)
  }, { script: plan.inputs, from })
  for (let f = 0; f < Math.round(seconds * FPS); f++) await add(await page.evaluate(() => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- as above
    const { ruffo } = window as any, { world: w } = ruffo
    ruffo.advance(1 / 60)
    // A square shows less ahead, so he may stand nearer to the middle.
    w.camera.position.x -= 1.15
    w.backdrop.frame(w.camera, w.time)
    w.renderer.render(w.scene, w.camera)
    return w.renderer.domElement.toDataURL('image/jpeg', 0.95)
  }))
  await page.close()
}
ff.stdin.end()
await new Promise((r) => ff.on('close', r))
await browser.close()
console.log(`${out}: ${(COVER + SCENES.reduce((a, [, , s]) => a + s, 0)).toFixed(2)} s`)
