// Films levels as the bot plays them: npx vite --port 43761, then node tools/film.ts <out dir> [level numbers].
// The game's clock is stepped by hand, so the film is smooth however slow the machine is. Writes level-NN.mp4 (picture)
// and level-NN.json (what happened when, for the sound).
import { spawn } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { chromium } from '@playwright/test'
import { levels } from '../src/content/levels.ts'
import { solve } from '../src/game/logic/bot.ts'
import { startRun } from '../src/game/logic/run.ts'

const [out = '/tmp/film', ...pick] = process.argv.slice(2)
const FPS = 30
const TAIL = 2.2
const size = { width: Number(process.env.W ?? 1280), height: Number(process.env.H ?? 720) }
mkdirSync(out, { recursive: true })
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH ?? '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--mute-audio'],
})
for (const n of pick.length ? pick.map(Number) : levels.map((_, i) => i + 1)) {
  const level = levels[n - 1]
  const plan = solve(startRun(level), { shellWorth: 2.5, beam: 90 })
  if (!plan.done) throw new Error(`the bot did not finish level ${n}`)
  const name = `${out}/level-${String(n).padStart(2, '0')}`
  const page = await browser.newPage({ viewport: size })
  page.on('pageerror', (e) => console.error(`level ${n}:`, e.message))
  await page.goto(`http://127.0.0.1:43761/?level=${n}`)
  await page.waitForTimeout(3500)
  // No pop-up cards in the film: their timers run on the real clock.
  await page.evaluate((script) => {
    (window as unknown as { setTimeout: unknown }).setTimeout = () => 0
    ;(window as unknown as { ruffo: { film(s: unknown): void } }).ruffo.film(script)
  }, plan.inputs)
  const ff = spawn('ffmpeg', ['-loglevel', 'error', '-y', '-f', 'image2pipe', '-c:v', 'mjpeg', '-r', String(FPS), '-i', '-', '-c:v', 'libx264', '-crf', '19', '-preset', 'medium', '-pix_fmt', 'yuv420p', `${name}.mp4`], { stdio: ['pipe', 'inherit', 'inherit'] })
  const events: { t: number; type: string }[] = []
  const frames = Math.round((plan.ticks / 60 + TAIL) * FPS)
  const began = Date.now()
  for (let f = 0; f < frames; f++) {
    const seen = await page.evaluate((dt) => (window as unknown as { ruffo: { advance(dt: number): string[] } }).ruffo.advance(dt), 1 / FPS)
    for (const type of seen) events.push({ t: f / FPS, type })
    const shot = await page.screenshot({ type: 'jpeg', quality: 92 })
    if (!ff.stdin.write(shot)) await new Promise((r) => ff.stdin.once('drain', r))
  }
  ff.stdin.end()
  await new Promise((r) => ff.on('close', r))
  writeFileSync(`${name}.json`, JSON.stringify({ level: n, id: level.id, seconds: frames / FPS, shells: events.filter((e) => e.type === 'shell').length, of: level.shells.length, events }))
  console.log(`level ${n}: ${(frames / FPS).toFixed(1)} s, ${((Date.now() - began) / frames).toFixed(0)} ms a frame, shells ${events.filter((e) => e.type === 'shell').length}/${level.shells.length}, ${events.at(-1)?.type}`)
  await page.close()
}
await browser.close()
