// Synthesised stand-in sounds for the prototype (no samples yet). Silent until the first touch; stops while hidden.

let ctx: AudioContext | null = null
let master: GainNode | null = null

export function unlock(): void {
  if (ctx) { void ctx.resume(); return }
  ctx = new AudioContext()
  master = ctx.createGain()
  master.gain.value = 0.5
  master.connect(ctx.destination)
}

export function setHidden(hidden: boolean): void {
  if (!ctx) return
  void (hidden ? ctx.suspend() : ctx.resume())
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

export const jump = () => tone(320, 640, 0.14, 'square', 0.12)
export const flap = () => { tone(500, 900, 0.08, 'triangle', 0.14); setTimeout(() => tone(520, 950, 0.08, 'triangle', 0.12), 70) }
export const land = () => tone(140, 60, 0.12, 'sine', 0.25)
export const shell = () => { tone(1200, 1800, 0.09, 'sine', 0.16); setTimeout(() => tone(1600, 2400, 0.12, 'sine', 0.12), 60) }
export const splash = () => tone(400, 60, 0.45, 'sawtooth', 0.12)
export const win = () => [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => tone(f, f, 0.22, 'triangle', 0.16), i * 110))
