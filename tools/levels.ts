// Makes levels 11–100: node tools/levels.ts [workers] [id …]
// For every recipe it tries seeds until a level can be finished by the bot, also without the flap, every shell can be
// reached, and a clumsy player loses about as many hearts as the difficulty asks for. Writes src/content/levels.json
// and, for the tests, the bot's inputs into src/content/proofs.json. With ids it makes only those again.
import { readFileSync, writeFileSync } from 'node:fs'
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads'
import { fileURLToPath } from 'node:url'
import { difficulty, levelIds, makeLevel } from '../src/content/generate.ts'
import { RECIPES } from '../src/content/recipes.ts'
import { solve } from '../src/game/logic/bot.ts'
import { playLikeHuman } from '../src/game/logic/human.ts'
import { pack } from '../src/game/logic/proof.ts'
import { startRun, TUNING, type Level } from '../src/game/logic/run.ts'

const HERE = fileURLToPath(new URL('.', import.meta.url))
const LEVELS = `${HERE}../src/content/levels.json`
const PROOFS = `${HERE}../src/content/proofs.json`
const SEEDS = 40
const PLAYS = 14

/** Hearts a clumsy player who never slows down should lose. */
const target = (id: string): number => 0.45 + 1.55 * difficulty(id)

export interface Made { id: string; seed: number; lost: number; want: number; seconds: number; tried: number; oneRun: number; level: Level; proof: string; proofNoFlap: string }

/** Can every shell be reached? Returns the most one run takes, or -1. */
function shells(level: Level): number {
  const missing = new Set(level.shells.map((_, i) => i))
  let most = 0
  for (let round = 0; round < 8 && missing.size; round++) {
    const got = solve(startRun(level), { wanted: missing, beam: round < 3 ? 60 : 140 })
    if (!got.done) return -1
    most = Math.max(most, got.taken!.filter(Boolean).length)
    const before = missing.size
    got.taken!.forEach((t, i) => { if (t) missing.delete(i) })
    if (missing.size === before) {
      const one = [...missing][0]
      const alone = solve(startRun(level), { wanted: new Set([one]), beam: 200 })
      if (!alone.taken?.[one]) return -1
      missing.delete(one)
    }
  }
  return missing.size ? -1 : most
}

function make(id: string): Made | null {
  let a = 11
  const rand = () => { a = (a * 16807) % 2147483647; return a / 2147483647 }
  const want = target(id)
  let best: Made | null = null
  let good = 0
  let tried = 0
  for (let seed = 1; seed <= SEEDS; seed++) {
    tried++
    const level = makeLevel(id, seed)
    const plain = solve(startRun(level), { beam: 40 })
    if (!plain.done) continue
    const flap = TUNING.flapSpeed
    TUNING.flapSpeed = 0
    const noFlap = solve(startRun(level), { beam: 40 })
    TUNING.flapSpeed = flap
    if (!noFlap.done) continue
    // A few goes first: hopeless seeds are not worth all of them.
    const plays = Array.from({ length: 6 }, () => playLikeHuman(startRun(level), rand))
    if (plays.reduce((s, p) => s + p.lost, 0) / 6 > want + 1.4) continue
    while (plays.length < PLAYS) plays.push(playLikeHuman(startRun(level), rand))
    if (plays.filter((p) => p.done).length < PLAYS - 1) continue
    const lost = plays.reduce((s, p) => s + p.lost, 0) / PLAYS
    if (best && Math.abs(lost - want) >= Math.abs(best.lost - want)) { good++; if (good >= 4) break; continue }
    const oneRun = shells(level)
    if (oneRun < 0) continue
    good++
    best = { id, seed, lost, want, seconds: plays.reduce((s, p) => s + p.seconds, 0) / PLAYS, tried, oneRun, level, proof: pack(plain.inputs), proofNoFlap: pack(noFlap.inputs) }
    if (Math.abs(lost - want) < 0.3) break
  }
  if (best) best.tried = tried
  return best
}

if (isMainThread) {
  const [workers = '2', ...only] = process.argv.slice(2)
  const ids = only.length ? only : levelIds().filter((id) => RECIPES[id])
  const old = only.length ? { levels: JSON.parse(readFileSync(LEVELS, 'utf8')) as Level[], proofs: JSON.parse(readFileSync(PROOFS, 'utf8')) as Record<string, object> } : { levels: [], proofs: {} }
  const levels = new Map(old.levels.map((l) => [l.id, l]))
  const proofs: Record<string, object> = { ...old.proofs }
  const failed: string[] = []
  const queue = [...ids]
  await Promise.all(Array.from({ length: Number(workers) }, () => new Promise<void>((done) => {
    const w = new Worker(fileURLToPath(import.meta.url), { workerData: 'make' })
    const next = () => { const id = queue.shift(); if (id) w.postMessage(id); else { void w.terminate(); done() } }
    w.on('message', ({ id, made }: { id: string; made: Made | null }) => {
      if (made) {
        levels.set(id, made.level)
        proofs[id] = { seed: made.seed, lost: Math.round(made.lost * 100) / 100, plain: made.proof, noFlap: made.proofNoFlap }
        console.log(`${id.padEnd(11)} seed ${String(made.seed).padStart(2)} of ${made.tried}  hearts ${made.lost.toFixed(2)} (want ${made.want.toFixed(2)})  ${made.seconds.toFixed(0)} s  ${made.level.length.toFixed(0)} m  shells ${made.oneRun}/${made.level.shells.length} in one go`)
        save()
      } else { failed.push(id); console.log(`${id} FAILED`) }
      next()
    })
    w.on('error', (e) => { console.error(e); done() })
    next()
  })))
  save()
  console.log(`${levels.size} levels written, ${failed.length} failed ${failed.join(' ')}`)

  function save(): void {
  const order = levelIds()
  const all = [...levels.values()].sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id))
  writeFileSync(LEVELS, `[\n${all.map((l) => JSON.stringify(l)).join(',\n')}\n]\n`)
  writeFileSync(PROOFS, `{\n${order.filter((id) => proofs[id]).map((id) => `${JSON.stringify(id)}: ${JSON.stringify(proofs[id])}`).join(',\n')}\n}\n`)
  }
} else if (workerData === 'make') {
  parentPort!.on('message', (id: string) => parentPort!.postMessage({ id, made: make(id) }))
}
