import { DT, shellsTaken, startRun, stars, step, TUNING, type Input, type Run } from '../game/logic/run.ts'
import { levels } from '../content/levels.ts'
import { World } from '../render/world.ts'
import type { Platform } from '../platform/index.ts'
import * as sound from '../audio.ts'

// Screens, HUD and input for the prototype: one coast level, touch buttons on phones, keys on a computer.

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', html = ''): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag)
  if (cls) e.className = cls
  if (html) e.innerHTML = html
  return e
}

export class App {
  private world: World
  private run: Run
  private input: Input = { left: false, right: false, jump: false, peck: false }
  private keys = new Set<string>()
  private touch = { left: false, right: false, jump: false, peck: false }
  private acc = 0
  private prev = { x: 0, y: 0 }
  private last = 0
  private paused = false
  private started = false
  private hud: HTMLElement
  private shellCount: HTMLElement
  private hearts: HTMLElement
  private card: HTMLElement | null = null

  private platform: Platform

  constructor(root: HTMLElement, platform: Platform) {
    this.platform = platform
    const canvas = el('canvas', 'stage')
    root.appendChild(canvas)
    this.world = new World(canvas)
    this.run = startRun(levels[0])
    void this.world.build(this.run)
    this.world.onGrumble = () => sound.grumble()
    void this.world.loadRuffo(`${import.meta.env.BASE_URL}models/ruffo.glb`)

    this.hud = el('div', 'hud')
    this.shellCount = el('div', 'pill', '')
    this.hearts = el('div', 'pill hearts', '')
    const pause = el('button', 'btn round', '❚❚')
    pause.setAttribute('aria-label', 'Pause')
    pause.addEventListener('click', () => this.togglePause())
    const left = el('div', 'hud-left')
    left.append(this.shellCount, this.hearts)
    this.hud.append(left, pause)
    root.appendChild(this.hud)
    root.appendChild(this.touchControls())
    this.updateHud()

    addEventListener('resize', () => this.resize())
    this.resize()
    addEventListener('keydown', (e) => {
      if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', ' '].includes(e.key)) e.preventDefault()
      if (e.key === 'Escape' || e.key === 'p' || e.key === 'P') { this.togglePause(); return }
      this.keys.add(e.key.toLowerCase())
      this.begin()
    })
    addEventListener('keyup', (e) => this.keys.delete(e.key.toLowerCase()))
    document.addEventListener('visibilitychange', () => {
      sound.setHidden(document.hidden)
      if (document.hidden && !this.paused && !this.run.done) this.togglePause()
    })
    ;(window as unknown as { ruffo: unknown }).ruffo = import.meta.env.DEV ? { run: () => this.run, input: this.input, world: this.world } : undefined
    requestAnimationFrame((t) => this.loop(t))
  }

  private touchControls(): HTMLElement {
    const pad = el('div', 'pad')
    const mk = (cls: string, label: string, key: keyof typeof this.touch) => {
      const b = el('button', `tbtn ${cls}`, label)
      b.setAttribute('aria-label', key)
      // Pointer capture keeps the button held while the thumb slides a little off it.
      b.addEventListener('pointerdown', (e) => {
        e.preventDefault()
        b.setPointerCapture(e.pointerId)
        this.touch[key] = true
        this.begin()
      })
      for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(ev, (e) => { e.preventDefault(); this.touch[key] = false })
      b.addEventListener('contextmenu', (e) => e.preventDefault())
      return b
    }
    const left = el('div', 'pad-left')
    left.append(mk('dir', '◀', 'left'), mk('dir', '▶', 'right'))
    const right = el('div', 'pad-right')
    right.append(mk('peck', '<svg viewBox="0 0 40 40" width="40" height="40" aria-hidden="true"><path d="M6 16 Q20 8 36 18 Q22 30 6 24 Z" fill="#ffd24a" stroke="#5a3200" stroke-width="2.5" stroke-linejoin="round"/><path d="M8 20 Q22 19 34 18" stroke="#5a3200" stroke-width="2" fill="none"/></svg>', 'peck'), mk('jump', '⤒', 'jump'))
    pad.append(left, right)
    return pad
  }

  private begin(): void {
    sound.unlock()
    if (!this.started) {
      this.started = true
      this.platform.gameplayStart()
    }
  }

  private resize(): void {
    this.world.resize(innerWidth, innerHeight)
  }

  private readInput(): void {
    const k = this.keys
    this.input.left = this.touch.left || k.has('arrowleft') || k.has('a')
    this.input.right = this.touch.right || k.has('arrowright') || k.has('d')
    this.input.jump = this.touch.jump || k.has(' ') || k.has('arrowup') || k.has('w')
    this.input.peck = this.touch.peck || k.has('x') || k.has('j') || k.has('k') || k.has('shift')
  }

  private loop(t: number): void {
    const dt = Math.min(0.1, (t - (this.last || t)) / 1000)
    this.last = t
    if (!this.paused && this.started && !this.run.done && !this.run.over) {
      this.acc += dt
      while (this.acc >= DT) {
        this.acc -= DT
        this.prev.x = this.run.ruffo.x
        this.prev.y = this.run.ruffo.y
        this.readInput()
        for (const e of step(this.run, this.input)) {
          if (e.type === 'jump') sound.jump()
          else if (e.type === 'flap') { sound.flap(); this.world.flap() }
          else if (e.type === 'land') { if (e.speed > 6) { sound.land(); this.world.land(e.speed) } }
          else if (e.type === 'shell') { sound.shell(); this.world.mood('pleased'); this.updateHud() }
          else if (e.type === 'splash') { sound.splash(); this.world.mood('shock'); this.updateHud() }
          else if (e.type === 'peck') { sound.peck(); this.world.mood('focus') }
          else if (e.type === 'stomp') { sound.stomp(); this.world.mood('smug'); this.world.actors.knockout(e.index, 'stomp', this.run.ruffo.facing) }
          else if (e.type === 'bonk') { sound.stomp(); this.world.actors.knockout(e.index, 'bonk', this.run.ruffo.facing) }
          else if (e.type === 'crate') { sound.crate(); this.world.actors.smash(e.index) }
          else if (e.type === 'hurt') { sound.hurt(); this.world.mood('hurt'); this.updateHud() }
          else if (e.type === 'gameover') { this.updateHud(); this.gameOver() }
          else if (e.type === 'goal') { this.world.celebrate(this.run); this.win() }
        }
      }
    }
    // Blend between the last two ticks; a jump of more than 2 (a splash back to a checkpoint) is not blended.
    const r = this.run.ruffo
    const a = this.started && !this.paused && !this.run.done && !this.run.over ? this.acc / DT : 1
    const far = Math.abs(r.x - this.prev.x) > 2 || Math.abs(r.y - this.prev.y) > 2
    const at = far ? r : { x: this.prev.x + (r.x - this.prev.x) * a, y: this.prev.y + (r.y - this.prev.y) * a }
    this.world.frame(this.run, this.paused ? 0 : dt, at)
    requestAnimationFrame((n) => this.loop(n))
  }

  private updateHud(): void {
    this.shellCount.innerHTML = `<span class="shell-ico">🐚</span> ${shellsTaken(this.run)} / ${this.run.level.shells.length}`
    this.hearts.innerHTML = Array.from({ length: TUNING.hearts }, (_, i) => `<span class="heart${i < this.run.ruffo.hearts ? '' : ' lost'}">♥</span>`).join('')
  }

  private togglePause(): void {
    if (this.run.done || this.run.over) return
    this.paused = !this.paused
    if (this.paused) {
      this.platform.gameplayStop()
      this.showCard('Paused', [['Resume', () => this.togglePause()], ['Restart', () => this.restart()]])
    } else {
      this.closeCard()
      if (this.started) this.platform.gameplayStart()
    }
  }

  private win(): void {
    sound.win()
    this.platform.gameplayStop()
    const s = stars(this.run)
    // Let the confetti and the trophy have their moment first.
    setTimeout(() => this.showCard(`${'★'.repeat(s)}${'☆'.repeat(3 - s)}`, [['Play again', () => this.restart()]], `Shells ${shellsTaken(this.run)} / ${this.run.level.shells.length} · falls ${this.run.splashes}`), 1800)
  }

  /** All hearts gone: Ruffo sulks, then the level starts again from the beginning. */
  private gameOver(): void {
    this.platform.gameplayStop()
    this.world.mood('dizzy', 99)
    setTimeout(() => this.showCard('Out of hearts', [['Try again', () => this.restart()]], `Shells ${shellsTaken(this.run)} / ${this.run.level.shells.length}`), 1300)
  }

  private restart(): void {
    this.closeCard()
    this.paused = false
    this.run = startRun(levels[0])
    this.prev = { x: this.run.ruffo.x, y: this.run.ruffo.y }
    this.world.reset(this.run)
    this.updateHud()
    this.platform.gameplayStart()
  }

  private showCard(title: string, buttons: [string, () => void][], note = ''): void {
    this.closeCard()
    const shade = el('div', 'shade')
    const card = el('div', 'card')
    card.appendChild(el('h2', '', title))
    if (note) card.appendChild(el('p', 'note', note))
    for (const [label, fn] of buttons) {
      const b = el('button', 'btn wide', label)
      b.addEventListener('click', fn)
      card.appendChild(b)
    }
    shade.appendChild(card)
    document.getElementById('app')!.appendChild(shade)
    this.card = shade
  }

  private closeCard(): void {
    this.card?.remove()
    this.card = null
  }
}
