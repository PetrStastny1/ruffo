import type { Hint, Run } from '../game/logic/run.ts'
import { el } from './dom.ts'
import { icon } from './icons.ts'

// Teaches the controls without a word: a bubble over Ruffo with the button (or the key) that helps here, the same button
// glowing on the screen, and an arrow over the crab he should land on. What to teach where is in the level (Level.hints).

const TOUCH: Record<Hint['kind'], string> = {
  go: `<span class="cap right">${icon('forth', 26)}</span>`,
  jump: `<span class="cap jump">${icon('jump', 28)}</span>`,
  flap: `<span class="cap jump one">${icon('jump', 28)}</span><span class="cap jump two">${icon('jump', 28)}</span>`,
  peck: `<span class="cap peck">${icon('peck', 30)}</span>`,
  stomp: `<span class="cap jump">${icon('jump', 28)}</span>`,
}
const UP = `<kbd class="up">${icon('forth', 24)}</kbd>`
const KEYS: Record<Hint['kind'], string> = {
  go: `<kbd>${icon('forth', 24)}</kbd>`,
  jump: UP,
  flap: UP.replace('up', 'up one') + UP.replace('up', 'up two'),
  peck: '<kbd>X</kbd>',
  stomp: UP,
}
const BUTTON: Record<Hint['kind'], 'right' | 'jump' | 'peck'> = { go: 'right', jump: 'jump', flap: 'jump', peck: 'peck', stomp: 'jump' }

export type OnScreen = (x: number, y: number) => { x: number; y: number }

export class Coach {
  private bubble = el('div', 'coach')
  private mark = el('div', 'coach-mark', icon('down', 40))
  private pad: HTMLElement
  private now: Hint | null = null
  private keys = matchMedia('(hover: hover) and (pointer: fine)')

  constructor(root: HTMLElement, pad: HTMLElement) {
    this.pad = pad
    this.bubble.hidden = this.mark.hidden = true
    root.append(this.mark, this.bubble)
  }

  /** A new run. A beginner gets each button only when it is needed for the first time. */
  begin(run: Run, beginner: boolean): void {
    this.show(null)
    this.pad.classList.toggle('learning', beginner && !!run.level.hints)
  }

  /** The buttons learned so far stay. */
  frame(run: Run, on: boolean, at: { x: number; y: number }, onScreen: OnScreen): void {
    const hint = on ? run.level.hints?.find((h) => at.x >= h.x0 && at.x <= h.x1 && !done(h, run)) ?? null : null
    if (hint !== this.now) this.show(hint)
    if (!hint) return
    const head = onScreen(at.x, at.y + 2.35)
    this.bubble.style.transform = `translate(${head.x.toFixed(1)}px, ${head.y.toFixed(1)}px)`
    if (hint.kind === 'stomp') {
      const crab = run.enemies[hint.of!], top = onScreen(crab.x, crab.y + 1.25)
      this.mark.style.transform = `translate(${top.x.toFixed(1)}px, ${top.y.toFixed(1)}px)`
    }
  }

  private show(hint: Hint | null): void {
    this.now = hint
    this.bubble.hidden = !hint
    this.mark.hidden = hint?.kind !== 'stomp'
    this.pad.dataset.hint = hint ? BUTTON[hint.kind] : ''
    if (!hint) return
    this.bubble.innerHTML = `<div>${(this.keys.matches ? KEYS : TOUCH)[hint.kind]}</div>`
    this.pad.querySelector(`.${BUTTON[hint.kind]}`)?.classList.add('known')
  }
}

function done(h: Hint, run: Run): boolean {
  if (h.of === undefined) return false
  if (h.kind === 'peck') return run.crates[h.of].broken
  if (h.kind === 'stomp') return !run.enemies[h.of].alive
  return run.taken[h.of]
}
