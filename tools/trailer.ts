// The trailer (1920 x 1080, 30 fps, about half a minute), cut on the beat of the game's music: npx vite --port 43761, then
// node tools/trailer.ts <dir> writes level-00.mp4 and level-00.json, and python3 tools/film-sound.py <dir> <out> adds the sound.
// `--keys` draws two stills of every scene instead, to look at first. A scene whose file is there already is kept.
import { execFileSync, spawn } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { chromium, type Page } from '@playwright/test'
import { levels } from '../src/content/levels.ts'
import type { Wearing } from '../src/game/logic/rewards.ts'
import { solve } from '../src/game/logic/bot.ts'
import { startRun } from '../src/game/logic/run.ts'
import { lunge } from './lunge.ts'
import { SHOTS } from './shots.ts'

const out = process.argv[2] ?? '/tmp/trailer', keys = process.argv.includes('--keys')
/** `--only=cover,end`: just these scenes, nothing joined. */
const only = process.argv.find((a) => a.startsWith('--only='))?.slice(7).split(',')
const FPS = 30, W = Number(process.env.W ?? 1920), H = Number(process.env.H ?? 1080)
/** The music: 80.5 beats a minute; it begins here, two beats before it picks up. */
const BEAT = 60 / 80.5, MUSIC = 22.5

const on = (hat: Wearing['hat'], eyes: Wearing['eyes'] = null, neck: Wearing['neck'] = null): Wearing => ({ hat, eyes, neck })
type Scene = { name: string; beats: number } & (
  | { kind: 'cover' } | { kind: 'wardrobe'; outfits: Wearing[] } | { kind: 'end' }
  /** From this second of the bot's run (`end`: counted back from the finish). */
  | { kind: 'play'; level: number; from: number; end?: boolean; wearing?: Wearing })
const SCENES: Scene[] = [
  { name: 'cover', beats: 2, kind: 'cover' },
  { name: 'coast', beats: 4, kind: 'play', level: 2, from: 4.3 },
  { name: 'isles', beats: 4, kind: 'play', level: 35, from: 11.7, wearing: on('boater') },
  { name: 'volcano', beats: 4, kind: 'play', level: 44, from: 12.7, wearing: on(null, 'shades') },
  { name: 'ember', beats: 4, kind: 'play', level: 58, from: 1.7, wearing: on(null, 'shades') },
  { name: 'aurora', beats: 4, kind: 'play', level: 75, from: 13.8, wearing: on(null, null, 'scarf') },
  { name: 'wardrobe', beats: 4, kind: 'wardrobe', outfits: [on('sailor', null, 'bow'), on('tophat', 'monocle'), on(null, 'stars', 'ring'), on('crown', null, 'medal')] },
  { name: 'snow', beats: 4, kind: 'play', level: 70, from: 10.1, wearing: on(null, null, 'scarf') },
  { name: 'wreck', beats: 4, kind: 'play', level: 98, from: 4.9, wearing: on('pirate') },
  { name: 'finish', beats: 4, kind: 'play', level: 10, from: 0.75, end: true, wearing: on('captain') },
  { name: 'end', beats: 5, kind: 'end' },
]

mkdirSync(out, { recursive: true })
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--mute-audio'] })
const open = async (url: string, save?: object): Promise<Page> => {
  const page = await browser.newPage({ viewport: { width: W, height: H } })
  page.on('pageerror', (e) => console.error(url, e.message))
  if (save) await page.addInitScript((s) => localStorage.setItem('ruffo/save', s), JSON.stringify(save))
  await page.goto(`http://127.0.0.1:43761/${url}`)
  await page.waitForFunction(() => !document.getElementById('boot'), undefined, { timeout: 90_000 })
  // Cards come by real time; here only the stepped clock counts.
  await page.evaluate(() => { (window as unknown as { setTimeout: unknown }).setTimeout = () => 0 })
  return page
}
type Event = { t: number; type: string }
/** Frames of a scene; every call draws the next one. */
type Film = { next(f: number): Promise<{ picture: Buffer; events?: string[] }>; page: Page }
const picture = (url: string): Buffer => Buffer.from(url.split(',')[1], 'base64')
/* eslint-disable @typescript-eslint/no-explicit-any -- the scene's private parts, as in cover.ts */
const canvasFrame = (page: Page, dt: number): Promise<{ url: string; seen: string[] }> => page.evaluate((dt) => {
  const { ruffo } = window as any
  const seen = ruffo.advance(dt)
  return { url: document.querySelector('canvas')!.toDataURL('image/jpeg', 0.93), seen }
}, dt)

async function film(s: Scene, frames: number): Promise<Film> {
  if (s.kind === 'cover') {
    const page = await open(`?level=${SHOTS['poki-attack'].level}`)
    await page.evaluate(lunge, { s: SHOTS['poki-attack'], dt: 1 / FPS })
    const heard: Record<number, string[]> = { 0: ['flap'], [Math.round(0.3 * FPS)]: ['peck'], [Math.round(0.43 * FPS)]: ['stomp', 'flap'], [Math.round(0.55 * FPS)]: ['goal'] }
    return { page, next: async (f) => ({ picture: picture(await page.evaluate((t) => (window as any).cover(t), f / FPS)), events: heard[f] }) }
  }
  if (s.kind === 'play') {
    const plan = solve(startRun(levels[s.level - 1]), { shellWorth: 2.5, beam: 90 }), page = await open(`?level=${s.level}`)
    await page.evaluate(({ script, from, wearing }) => {
      const { ruffo } = window as any
      ruffo.world.dress(wearing)
      ruffo.film(script)
      const { renderer } = ruffo.world, { render } = renderer
      renderer.render = () => {}
      for (let t = 0; t < from - 1 / 60; t += 1 / 60) ruffo.advance(1 / 60)
      renderer.render = render
    }, { script: plan.inputs, from: s.end ? plan.ticks / 60 - s.from : s.from, wearing: s.wearing ?? on(null) })
    return { page, next: async () => { const { url, seen } = await canvasFrame(page, 1 / FPS); return { picture: picture(url), events: seen } } }
  }
  // At home: his wardrobe, a new outfit on every beat, or the title.
  const page = await open('', { v: 1, shells: 0, stars: Object.fromEntries(levels.map((l) => [l.id, 7])), owned: [], wearing: on(null), daily: { day: -1, streak: 0 }, sound: false, music: false, lang: 'en' })
  await page.addStyleTag({ content: s.kind === 'end' ? '.screen .btn, .screen .pill { display: none !important; } .screen, .screen .side, .screen .col, .screen .logo, .screen .tagline { animation: none !important; transform: none !important; } .screen .logo, .screen .tagline { position: fixed !important; left: 0 !important; right: 12% !important; margin: 0 !important; text-align: center !important; } .screen .logo { top: 4% !important; font-size: 240px !important; } .screen .tagline { top: 28% !important; font-size: 50px !important; -webkit-text-stroke-width: 11px !important; }' : '.screen { display: none !important; }' })
  await page.evaluate((shop) => {
    const { ruffo } = window as any
    ruffo.film([])
    if (shop) { ruffo.world.lookAt('shop', { x0: 0.1, y0: 0.05, x1: 0.9, y1: 0.95 }); for (let i = 0; i < 90; i++) ruffo.world.frame(ruffo.run(), 1 / 60) }
    else ruffo.world.mood('smug', 99)
  }, s.kind === 'wardrobe')
  if (s.kind === 'end') return { page, next: async (f) => { await page.evaluate((dt) => (window as any).ruffo.advance(dt), 1 / FPS); return { picture: await page.screenshot({ type: 'jpeg', quality: 92 }), events: f === 6 ? ['goal'] : [] } } }
  return {
    page, next: async (f) => {
      const n = Math.min(s.outfits.length - 1, Math.floor((f / frames) * s.outfits.length)), fresh = f === Math.ceil((n * frames) / s.outfits.length)
      if (fresh) await page.evaluate(({ wearing, n }) => { const { world } = (window as any).ruffo; world.dress(wearing); world.mood(['smug', 'pleased', 'laugh', 'smug'][n], 0.7); world.land(9) }, { wearing: s.outfits[n], n })
      return { picture: picture((await canvasFrame(page, 1 / FPS)).url), events: fresh ? ['shell'] : [] }
    },
  }
}

let beats = 0
const all: Event[] = [], files: string[] = []
for (const [i, s] of SCENES.entries()) {
  const start = Math.round(beats * BEAT * FPS), frames = Math.round((beats + s.beats) * BEAT * FPS) - start
  beats += s.beats
  const file = `${out}/scene-${String(i).padStart(2, '0')}-${s.name}.mp4`, notes = file.replace('.mp4', '.json')
  files.push(file)
  if (only && !only.includes(s.name)) continue
  if (keys || !existsSync(file)) {
    const began = Date.now(), { page, next } = await film(s, frames), events: Event[] = []
    const ff = keys ? null : spawn('ffmpeg', ['-loglevel', 'error', '-y', '-f', 'image2pipe', '-c:v', 'mjpeg', '-r', String(FPS), '-i', '-', '-c:v', 'libx264', '-crf', '18', '-preset', 'veryfast', '-pix_fmt', 'yuv420p', `${out}/part.mp4`], { stdio: ['pipe', 'inherit', 'inherit'] })
    const shown = [Math.round(frames * 0.3), Math.round(frames * 0.75)]
    for (let f = 0; f < frames; f++) {
      const { picture, events: heard = [] } = await next(f)
      if (ff) { if (!ff.stdin.write(picture)) await new Promise((r) => ff.stdin.once('drain', r)) } else if (shown.includes(f)) writeFileSync(`${out}/key-${String(i).padStart(2, '0')}-${shown.indexOf(f)}.jpg`, picture)
      for (const type of new Set(heard)) if (type !== 'vent' || !events.some((e) => e.type === 'vent' && f / FPS - e.t < 0.35)) events.push({ t: f / FPS, type })
    }
    if (ff) {
      ff.stdin.end()
      if (await new Promise((r) => ff.on('close', r))) throw new Error(`${s.name}: ffmpeg failed`)
      renameSync(`${out}/part.mp4`, file)
      writeFileSync(notes, JSON.stringify(events))
    }
    await page.close()
    console.log(`${s.name}: ${frames} frames, ${((Date.now() - began) / 1000).toFixed(0)} s`)
  }
  if (!keys) all.push(...(JSON.parse(readFileSync(notes, 'utf8')) as Event[]).map((e) => ({ ...e, t: e.t + start / FPS })))
}
await browser.close()
if (!keys && !only) {
  writeFileSync(`${out}/list.txt`, files.map((f) => `file '${f}'\n`).join(''))
  execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', `${out}/list.txt`, '-c', 'copy', `${out}/level-00.mp4`])
  writeFileSync(`${out}/level-00.json`, JSON.stringify({ level: 0, id: 'trailer', seconds: Math.round(beats * BEAT * FPS) / FPS, music: MUSIC, fade: 1.4, events: all }))
  console.log(`${(beats * BEAT).toFixed(1)} s`)
}
