// Screenshots of real play for the store (1280 x 720, with the HUD): npx vite --port 43761, then node tools/screens.ts <out dir>.
import { mkdirSync } from 'node:fs'
import { chromium } from '@playwright/test'
import { levels } from '../src/content/levels.ts'
import { solve } from '../src/game/logic/bot.ts'
import { startRun } from '../src/game/logic/run.ts'

const [out = '/tmp/screens'] = process.argv.slice(2)
/** Level and second of the bot's run. */
const MOMENTS: [number, number][] = [[24, 5.75], [44, 14.72], [98, 6.75]]
mkdirSync(out, { recursive: true })
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--mute-audio'] })
for (const [i, [n, at]] of MOMENTS.entries()) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
  await page.goto(`http://127.0.0.1:43761/?level=${n}`)
  await page.waitForFunction(() => !document.getElementById('boot'), undefined, { timeout: 60_000 })
  await page.evaluate(({ script, at }) => {
    const { ruffo } = window as unknown as { ruffo: { film(s: unknown): void; advance(dt: number): void; world: { renderer: { render: unknown } } } }
    ruffo.film(script)
    const { renderer } = ruffo.world, { render } = renderer
    renderer.render = () => {}
    for (let t = 0; t < at - 0.5; t += 1 / 60) ruffo.advance(1 / 60)
    renderer.render = render
    for (let t = 0; t < 0.5; t += 1 / 60) ruffo.advance(1 / 60)
  }, { script: solve(startRun(levels[n - 1]), { shellWorth: 2.5, beam: 90 }).inputs, at })
  await page.screenshot({ path: `${out}/screen-${i + 1}.png` })
  console.log(`screen-${i + 1}: level ${n}`)
  await page.close()
}
await browser.close()
