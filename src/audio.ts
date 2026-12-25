// Sound: CC0 samples (Kenney wood impacts, an OpenGameArt bell, MintoDog's cozy tune and jingles) loaded after the
// first touch, with short synthesised sounds for the cartoon bits (jump, flap, peck) and as stand-ins until the files
// arrive. One master gain with a quieter music bus; the whole context stops while the page is hidden.

let ctx: AudioContext | null = null
let master: GainNode | null = null
let musicBus: GainNode | null = null
let hidden = false
let musicSrc: AudioBufferSourceNode | null = null

type Name = 'thud' | 'clack0' | 'clack1' | 'star' | 'win' | 'fail' | 'play'
const NAMES: Name[] = ['thud', 'clack0', 'clack1', 'star', 'win', 'fail', 'play']
const buffers = new Map<Name, AudioBuffer>()

async function load(): Promise<void> {
  const base = import.meta.env.BASE_URL
  await Promise.all(NAMES.map(async (n) => {
    try {
      const res = await fetch(`${base}audio/${n}.mp3`)
      buffers.set(n, await ctx!.decodeAudioData(await res.arrayBuffer()))
      if (n === 'play') startMusic()
    } catch {
      // A missing file keeps the synthesised stand-in.
    }
  }))
}

/** Must run from a user gesture: browsers only start audio then. */
export function unlock(): void {
  if (ctx) { if (!hidden) void ctx.resume(); return }
  ctx = new AudioContext()
  master = ctx.createGain()
  master.gain.value = 0.8
  musicBus = ctx.createGain()
  musicBus.gain.value = 0.32
  musicBus.connect(master)
  master.connect(ctx.destination)
  void load()
}

export function setHidden(h: boolean): void {
  hidden = h
  if (!ctx) return
  void (h ? ctx.suspend() : ctx.resume())
}

function startMusic(): void {
  const b = buffers.get('play')
  if (!ctx || !musicBus || !b || musicSrc) return
  musicSrc = ctx.createBufferSource()
  musicSrc.buffer = b
  musicSrc.loop = true
  musicSrc.connect(musicBus)
  musicSrc.start()
}

function sample(n: Name, vol = 1, rate = 1): boolean {
  const b = buffers.get(n)
  if (!ctx || !master || !b) return false
  const s = ctx.createBufferSource()
  const g = ctx.createGain()
  s.buffer = b
  s.playbackRate.value = rate
  g.gain.value = vol
  s.connect(g).connect(master)
  s.start()
  return true
}

function tone(freq: number, to: number, dur: number, type: OscillatorType = 'square', vol = 0.18): void {
  if (!ctx || !master) return
  const t = ctx.currentTime
  const o = ctx.createOscillator()
  const g = ctx.createGain()
  o.type = type
  o.frequency.setValueAtTime(freq, t)
  o.frequency.exponentialRampToValueAtTime(to, t + dur)
  g.gain.setValueAtTime(vol, t)
  g.gain.exponentialRampToValueAtTime(0.001, t + dur)
  o.connect(g).connect(master)
  o.start(t)
  o.stop(t + dur)
}

export const jump = () => tone(300, 620, 0.14, 'square', 0.1)
export const flap = () => { tone(520, 900, 0.07, 'triangle', 0.14); setTimeout(() => tone(560, 980, 0.07, 'triangle', 0.12), 60); setTimeout(() => tone(600, 1040, 0.07, 'triangle', 0.1), 120) }
export const land = () => { if (!sample('thud', 0.5, 1.3)) tone(140, 60, 0.12, 'sine', 0.25) }
export const shell = () => { if (!sample('star', 0.45, 1.25)) { tone(1200, 1800, 0.09, 'sine', 0.16); setTimeout(() => tone(1600, 2400, 0.12, 'sine', 0.12), 60) } }
export const splash = () => { tone(500, 60, 0.5, 'sawtooth', 0.1); sample('fail', 0.6) }
export const win = () => { if (!sample('win', 0.9)) [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => tone(f, f, 0.22, 'triangle', 0.16), i * 110)) }
export const peck = () => { tone(1100, 420, 0.06, 'square', 0.1); sample('clack1', 0.5, 1.6) }
export const stomp = () => { if (!sample('thud', 0.9, 0.9)) tone(300, 80, 0.18, 'square', 0.18); setTimeout(() => tone(700, 1200, 0.1, 'triangle', 0.12), 70) }
export const crate = () => { if (!sample('clack0', 1, 0.7)) tone(220, 60, 0.2, 'sawtooth', 0.16); setTimeout(() => sample('clack1', 0.8, 0.9), 50) }
export const hurt = () => tone(520, 140, 0.3, 'sawtooth', 0.14)
