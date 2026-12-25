// Sound: Ruffo's own sounds and music made in Suno (Pro plan, commercial use; see THIRD_PARTY_NOTICES.md), plus CC0
// Kenney wood impacts for landing and crates. Files load after the first touch; short synthesised sounds stand in
// until they arrive. One master gain with a quieter music bus; Ruffo's voice plays one line at a time. The whole
// context stops while the page is hidden.

let ctx: AudioContext | null = null
let master: GainNode | null = null
let musicBus: GainNode | null = null
let hidden = false
/** The player's switches, and the portal's own mute on top of them. */
let prefs = { sound: true, music: true, muted: false }
/** Everything but the music. */
let effects: GainNode | null = null
let musicSrc: AudioBufferSourceNode | null = null
let voice: AudioBufferSourceNode | null = null

type Name = 'thud' | 'clack0' | 'clack1' | 'music' | 'peck' | 'flap' | 'shell' | 'stomp' | 'splash'
  | 'hurt0' | 'hurt1' | 'grumble' | 'laugh'
const NAMES: Name[] = ['music', 'thud', 'clack0', 'clack1', 'peck', 'flap', 'shell', 'stomp', 'splash',
  'hurt0', 'hurt1', 'grumble', 'laugh']
const buffers = new Map<Name, AudioBuffer>()

async function load(): Promise<void> {
  const base = import.meta.env.BASE_URL
  await Promise.all(NAMES.map(async (n) => {
    try {
      const res = await fetch(`${base}audio/${n}.mp3`)
      buffers.set(n, await ctx!.decodeAudioData(await res.arrayBuffer()))
      if (n === 'music') startMusic()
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
  effects = ctx.createGain()
  effects.connect(master)
  musicBus = ctx.createGain()
  musicBus.connect(master)
  master.connect(ctx.destination)
  configure(prefs)
  void load()
}

export function configure(p: { sound: boolean; music: boolean; muted: boolean }): void {
  prefs = { ...p }
  if (master) master.gain.value = prefs.muted ? 0 : 0.8
  if (effects) effects.gain.value = prefs.sound ? 1 : 0
  if (musicBus) musicBus.gain.value = prefs.music ? 0.3 : 0
}

export function setHidden(h: boolean): void {
  hidden = h
  if (!ctx) return
  void (h ? ctx.suspend() : ctx.resume())
}

function startMusic(): void {
  const b = buffers.get('music')
  if (!ctx || !musicBus || !b || musicSrc) return
  musicSrc = ctx.createBufferSource()
  musicSrc.buffer = b
  musicSrc.loop = true
  musicSrc.connect(musicBus)
  musicSrc.start()
}

function play(n: Name, vol = 1, rate = 1): AudioBufferSourceNode | null {
  const b = buffers.get(n)
  if (!ctx || !master || !b) return null
  const s = ctx.createBufferSource()
  const g = ctx.createGain()
  s.buffer = b
  s.playbackRate.value = rate
  g.gain.value = vol
  s.connect(g).connect(effects!)
  s.start()
  return s
}
const sample = (n: Name, vol = 1, rate = 1): boolean => play(n, vol, rate) !== null

/** Ruffo's voice: a new line cuts the previous one, so he never talks over himself. */
function say(n: Name, vol: number, rate = 1): boolean {
  if (!buffers.has(n)) return false
  try { voice?.stop() } catch { /* already ended */ }
  voice = play(n, vol, rate)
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
  o.connect(g).connect(effects!)
  o.start(t)
  o.stop(t + dur)
}

let noise: AudioBuffer | null = null
/** Noise through a band that slides from one pitch to another: air, steam. */
function rush(dur: number, from: number, to: number, vol: number): void {
  if (!ctx || !master) return
  if (!noise) {
    noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate)
    const d = noise.getChannelData(0)
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
  }
  const t = ctx.currentTime
  const s = ctx.createBufferSource()
  s.buffer = noise
  s.loop = true
  const band = ctx.createBiquadFilter()
  band.type = 'bandpass'
  band.Q.value = 0.8
  band.frequency.setValueAtTime(from, t)
  band.frequency.exponentialRampToValueAtTime(to, t + dur * 0.5)
  const g = ctx.createGain()
  g.gain.setValueAtTime(0.001, t)
  g.gain.exponentialRampToValueAtTime(vol, t + 0.06)
  g.gain.exponentialRampToValueAtTime(0.001, t + dur)
  s.connect(band).connect(g).connect(effects!)
  s.start(t)
  s.stop(t + dur)
}

let hurtTurn = 0
const vary = () => 0.94 + Math.random() * 0.12

export const jump = () => tone(300, 620, 0.14, 'square', 0.08)
export const flap = () => { if (!sample('flap', 0.55, vary() * 1.1)) { tone(520, 900, 0.07, 'triangle', 0.14); setTimeout(() => tone(600, 1040, 0.07, 'triangle', 0.1), 80) } }
export const land = () => { if (!sample('thud', 0.45, 1.3)) tone(140, 60, 0.12, 'sine', 0.25) }
export const shell = () => { if (!sample('shell', 0.5, vary())) { tone(1200, 1800, 0.09, 'sine', 0.16); setTimeout(() => tone(1600, 2400, 0.12, 'sine', 0.12), 60) } }
export const splash = () => { if (!sample('splash', 0.8)) tone(500, 60, 0.5, 'sawtooth', 0.1); setTimeout(() => say('hurt1', 0.7, 0.85), 350) }
export const win = () => { if (!say('laugh', 0.9)) [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => tone(f, f, 0.22, 'triangle', 0.16), i * 110)) }
export const peck = () => { if (!sample('peck', 0.6, vary())) tone(1100, 420, 0.06, 'square', 0.1) }
export const stomp = () => { if (!sample('stomp', 0.9, vary())) tone(300, 80, 0.18, 'square', 0.18) }
export const crate = () => { if (!sample('clack0', 1, 0.7)) tone(220, 60, 0.2, 'sawtooth', 0.16); setTimeout(() => sample('clack1', 0.8, 0.9), 50) }
export const hurt = () => { hurtTurn ^= 1; if (!say(hurtTurn ? 'hurt0' : 'hurt1', 0.85, vary())) tone(520, 140, 0.3, 'sawtooth', 0.14) }
/** Ruffo grumbles when left standing around. */
export const grumble = () => { say('grumble', 0.7) }
/** A sail drum: a taut boing. */
export const drum = () => { tone(150, 420, 0.22, 'triangle', 0.3); setTimeout(() => tone(260, 520, 0.18, 'sine', 0.16), 50) }
/** A geyser: a rush of steam. */
export const vent = () => rush(0.7, 500, 2600, 0.22)
/** A rotten plank cracks, then lets go. */
export const crack = () => { if (!sample('clack1', 0.55, 1.35)) tone(900, 300, 0.05, 'square', 0.1) }
export const rot = () => { if (!sample('clack0', 0.7, 0.8)) tone(200, 70, 0.2, 'sawtooth', 0.12) }
/** Menus: a tap, something bought, a chest or a new piece of the statue. */
export const tap = () => tone(520, 700, 0.05, 'triangle', 0.12)
export const bought = () => { sample('shell', 0.6); say('laugh', 0.7) }
export const fanfare = () => [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => tone(f, f, 0.2, 'triangle', 0.14), i * 90))
