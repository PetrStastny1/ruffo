// The animated thumbnail for Poki (square, 60 fps, 4 to 6 s, no sound): npx vite --port 43761, then node tools/preview.ts <out.mp4>.
// It starts from the cover and lets it happen, then shows two moments of the game as the bot plays them. No HUD: only the canvas.
import { spawn } from 'node:child_process'
import { chromium, type Page } from '@playwright/test'
import { levels } from '../src/content/levels.ts'
import { solve } from '../src/game/logic/bot.ts'
import { startRun } from '../src/game/logic/run.ts'
import { lunge } from './lunge.ts'
import { SHOTS } from './shots.ts'

const out = process.argv[2] ?? '/tmp/preview.mp4'
const FPS = 60, SIZE = 1080
/** Level, from which second of the bot's run, how long. */
const SCENES: [number, number, number][] = [[44, 14.0, 1.75], [70, 11.5, 1.75]]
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

{
  const s = SHOTS['poki-attack'], page = await open(s.level)
  await page.evaluate(lunge, { s, dt: 1 / FPS })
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
