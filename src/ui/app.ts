import { DT, revive, shellsTaken, starBits, startRun, step, TUNING, type Input, type Run } from '../game/logic/run.ts'
import { bank, dayNumber, openLevels, starCount } from '../game/logic/rewards.ts'
import { load, store } from '../game/storage.ts'
import { levels } from '../content/levels.ts'
import { World } from '../render/world.ts'
import { detectLang, setLang, t } from '../i18n/i18n.ts'
import type { AdHooks, Platform } from '../platform/index.ts'
import * as sound from '../audio.ts'
import { button, el } from './dom.ts'
import { icon } from './icons.ts'
import { Coach } from './coach.ts'
import { boot } from './boot.ts'
import { Screens } from './screens.ts'

// The run: clock, input, HUD, and what happens before and after it. Menus and cards live in screens.ts.

const JUMP = [' ', 'arrowup', 'w'], PECK = ['x', 'j', 'k', 'shift']

export class App {
  private world: World
  private run: Run
  private input: Input = { left: false, right: false, jump: false, peck: false }
  private keys = new Set<string>()
  private touch = { left: false, right: false, jump: false, peck: false }
  /** Pressed since the last rule tick: a tap shorter than one picture still counts. */
  private tapped = { jump: false, peck: false }
  private acc = 0
  private prev = { x: 0, y: 0 }
  private last = 0
  private paused = false
  /** Inside a level (not on the home quay). */
  private playing = false
  /** The first key or touch has come; before that the level waits. */
  private started = false
  private chanceUsed = false
  private index = 0
  private save = load()
  private hud: HTMLElement
  private pad: HTMLElement
  private coach: Coach
  private levelPill = el('div', 'pill')
  private shellCount = el('div', 'pill')
  private hearts = el('div', 'pill hearts')
  private screens: Screens
  private platform: Platform

  constructor(root: HTMLElement, platform: Platform) {
    this.platform = platform
    setLang(this.save.lang ?? (platform.locale() ? (platform.locale()!.toLowerCase().startsWith('cs') ? 'cs' : 'en') : detectLang()))
    const canvas = el('canvas', 'stage')
    root.appendChild(canvas)
    this.world = new World(canvas)
    this.run = this.world.homeRun
    this.world.onGrumble = () => sound.grumble()

    this.hud = el('div', 'hud')
    const left = el('div', 'hud-left')
    left.append(this.levelPill, this.shellCount, this.hearts)
    this.hud.append(left, button('round quiet', icon('pause', 22), () => this.togglePause(), t('pause')))
    this.pad = this.touchControls()
    root.append(this.hud, this.pad)
    this.coach = new Coach(root, this.pad)
    this.screens = new Screens(root, {
      save: this.save, platform, world: this.world,
      play: (i) => void this.play(i),
      home: () => void this.home(),
      today: () => dayNumber(Date.now(), new Date().getTimezoneOffset()),
      soundChanged: () => this.applySound(),
      reward: () => this.platform.rewarded(this.adHooks),
    })
    this.applySound()
    platform.onForcedMuteChange(() => this.applySound())
    this.showHud(false)

    addEventListener('resize', () => this.resize())
    this.resize()
    addEventListener('keydown', (e) => {
      if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', ' '].includes(e.key)) e.preventDefault()
      if (e.key === 'Escape' || (this.playing && (e.key === 'p' || e.key === 'P'))) {
        if (this.playing) this.togglePause()
        else this.screens.escape()
        return
      }
      if (e.key === 'Enter' && !(document.activeElement instanceof HTMLButtonElement)) document.querySelector<HTMLButtonElement>('.card .btn.wide, .card .choice .btn, .screen.title .btn.big')?.click()
      // The pause button keeps the focus after a click; the space bar has to jump, not press it again.
      if (this.playing && !this.paused && !this.run.done && !this.run.over) (document.activeElement as HTMLElement | null)?.blur()
      const key = e.key.toLowerCase()
      if (!e.repeat) { if (JUMP.includes(key)) this.tap('jump'); if (PECK.includes(key)) this.tap('peck') }
      this.keys.add(key)
      this.begin()
    })
    addEventListener('keyup', (e) => this.keys.delete(e.key.toLowerCase()))
    addEventListener('blur', () => this.keys.clear())
    document.addEventListener('visibilitychange', () => {
      sound.setHidden(document.hidden)
      if (document.hidden && this.playing && !this.paused) this.togglePause()
    })
    // For tools/film.ts and other development scripts: the run, the scene, and a clock that only moves when told.
    if (import.meta.env.DEV) {
      (window as unknown as { ruffo: unknown }).ruffo = {
        run: () => this.run, input: this.input, world: this.world, save: this.save,
        film: (script: Input[]) => { this.script = script; this.started = true; this.byHand = true },
        advance: (dt: number) => { this.seen = []; this.advance(dt); return this.seen },
      }
    }
    void this.open()
    requestAnimationFrame((n) => this.loop(n))
  }

  private async open(): Promise<void> {
    const first = this.beginner
    await Promise.all([this.world.loadRuffo(`${import.meta.env.BASE_URL}models/ruffo.glb`), this.world.ready('coast')])
    this.world.dress(this.save.wearing)
    // ?level=3 opens a level directly, in development and in shared links to the preview; the portals' builds do not have it.
    const asked = this.anyLevel ? Math.floor(Number(new URLSearchParams(location.search).get('level'))) : 0
    if (asked >= 1 && asked <= levels.length) await this.play(asked - 1)
    // Who has not finished anything yet starts playing at once; the title waits behind the pause button.
    else if (first) await this.play(0)
    else await this.home()
    // One picture first: compiling the shaders is a part of the waiting, too.
    this.advance(0)
    this.platform.loadingStop()
    boot.done()
  }

  private get anyLevel(): boolean { return !import.meta.env.VITE_PLATFORM && new URLSearchParams(location.search).has('level') }

  /** Has not finished a single level. */
  private get beginner(): boolean { return Object.keys(this.save.stars).length === 0 }

  private get adHooks(): AdHooks {
    return { started: () => sound.setHidden(true), ended: () => sound.setHidden(document.hidden) }
  }

  private applySound(): void {
    sound.configure({ sound: this.save.sound, music: this.save.music, muted: this.platform.forcedMute() })
  }

  private showHud(on: boolean): void {
    this.hud.hidden = !on
    this.pad.hidden = !on
  }

  private touchControls(): HTMLElement {
    const pad = el('div', 'pad')
    const mk = (cls: string, html: string, key: keyof typeof this.touch) => {
      const b = el('button', `tbtn ${cls}`, html)
      b.setAttribute('aria-label', t(key))
      b.addEventListener('contextmenu', (e) => e.preventDefault())
      return b
    }
    /** Held as long as the thumb is down, also when it slides off (pointer capture). */
    const hold = (b: HTMLElement, key: 'jump' | 'peck') => {
      const set = (on: boolean) => { this.touch[key] = on; b.classList.toggle('held', on) }
      b.addEventListener('pointerdown', (e) => { e.preventDefault(); b.setPointerCapture(e.pointerId); set(true); this.tap(key); this.begin() })
      for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(ev, (e) => { e.preventDefault(); set(false) })
      return b
    }
    const left = el('div', 'pad-left'), back = mk('dir left', icon('back', 34), 'left'), forth = mk('dir right', icon('forth', 34), 'right')
    left.append(back, forth)
    // The two arrows are one zone: the thumb slides from one to the other without letting go.
    let thumb = -1
    const steer = (x: number | null) => {
      const middle = (back.getBoundingClientRect().right + forth.getBoundingClientRect().left) / 2
      this.touch.left = x !== null && x < middle
      this.touch.right = x !== null && x >= middle
      back.classList.toggle('held', this.touch.left)
      forth.classList.toggle('held', this.touch.right)
    }
    left.addEventListener('pointerdown', (e) => { e.preventDefault(); left.setPointerCapture(e.pointerId); thumb = e.pointerId; steer(e.clientX); this.begin() })
    left.addEventListener('pointermove', (e) => { if (e.pointerId === thumb) steer(e.clientX) })
    for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) left.addEventListener(ev, (e) => { if (e.pointerId === thumb) { thumb = -1; steer(null) } })
    const right = el('div', 'pad-right')
    right.append(hold(mk('peck', icon('peck', 42), 'peck'), 'peck'), hold(mk('jump', icon('jump', 42), 'jump'), 'jump'))
    pad.append(left, right)
    return pad
  }

  private tap(key: 'jump' | 'peck'): void { if (this.playing && !this.paused) this.tapped[key] = true }

  private begin(): void {
    sound.unlock()
    if (this.playing && !this.started && !this.paused) {
      this.started = true
      this.platform.gameplayStart()
    }
  }

  private resize(): void {
    this.world.resize(innerWidth, innerHeight)
    this.screens?.frame()
  }

  private script: Input[] | null = null
  private byHand = false
  private seen: string[] = []

  private readInput(): void {
    if (this.script) { Object.assign(this.input, { peck: false }, this.script[this.run.ticks] ?? { left: false, right: false, jump: false }); return }
    const k = this.keys
    this.input.left = this.touch.left || k.has('arrowleft') || k.has('a')
    this.input.right = this.touch.right || k.has('arrowright') || k.has('d')
    this.input.jump = this.touch.jump || this.tapped.jump || JUMP.some((c) => k.has(c))
    this.input.peck = this.touch.peck || this.tapped.peck || PECK.some((c) => k.has(c))
    this.tapped.jump = this.tapped.peck = false
  }

  private loop(now: number): void {
    const dt = Math.min(0.1, (now - (this.last || now)) / 1000)
    this.last = now
    if (!this.byHand) this.advance(dt)
    requestAnimationFrame((n) => this.loop(n))
  }

  /** Let time pass: whole rule ticks, then one picture. */
  private advance(dt: number): void {
    const moving = this.playing && !this.paused && this.started && !this.run.done
    if (moving) {
      this.acc += dt
      while (this.acc >= DT) {
        this.acc -= DT
        this.prev.x = this.run.ruffo.x
        this.prev.y = this.run.ruffo.y
        this.readInput()
        for (const e of step(this.run, this.input)) {
          if (this.byHand) this.seen.push(e.type)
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
          else if (e.type === 'drum') { sound.drum(); this.world.drum(e.index); this.world.mood('shock', 0.5) }
          else if (e.type === 'vent') { sound.vent(); this.world.mood('shock', 0.6) }
          else if (e.type === 'crack') { sound.crack(); this.world.mood('focus', 0.5) }
          else if (e.type === 'rot') { sound.rot(); this.world.drop(e.index) }
          else if (e.type === 'gameover') { this.updateHud(); this.gameOver() }
          else if (e.type === 'goal') { this.world.celebrate(this.run); this.win() }
        }
      }
    }
    // Blend between the last two ticks; a jump of more than 2 (a splash back to a checkpoint) is not blended.
    const r = this.run.ruffo
    const a = moving && !this.run.done ? this.acc / DT : 1
    const far = Math.abs(r.x - this.prev.x) > 2 || Math.abs(r.y - this.prev.y) > 2
    const at = far || !this.playing ? r : { x: this.prev.x + (r.x - this.prev.x) * a, y: this.prev.y + (r.y - this.prev.y) * a }
    this.world.frame(this.run, this.paused ? 0 : dt, at, this.run.ticks - 1 + a)
    this.coach.frame(this.run, this.playing && !this.paused && !this.run.done && !this.run.over, at, (x, y) => this.world.onScreen(x, y))
  }

  private updateHud(): void {
    this.hearts.hidden = !!this.run.level.gentle
    this.levelPill.textContent = String(this.index + 1)
    this.shellCount.innerHTML = `${icon('shell', 24)}<b>${shellsTaken(this.run)}/${this.run.level.shells.length}</b>`
    this.hearts.innerHTML = Array.from({ length: TUNING.hearts }, (_, i) => `<span class="heart${i < this.run.ruffo.hearts ? '' : ' lost'}">${icon('heart', 22)}</span>`).join('')
  }

  private togglePause(): void {
    if (!this.playing || this.run.done || this.run.over) return
    this.paused = !this.paused
    this.tapped.jump = this.tapped.peck = false
    if (this.paused) {
      if (this.started) this.platform.gameplayStop()
      this.screens.pause(this.index, () => this.togglePause(), () => this.again())
    } else {
      this.screens.closeModal()
      if (this.started) this.platform.gameplayStart()
    }
  }

  /** Later, unless the player has left this run in the meantime. */
  private after(ms: number, then: () => void): void {
    const { run } = this
    setTimeout(() => { if (this.run === run && this.playing) then() }, ms)
  }

  private win(): void {
    sound.win()
    this.platform.gameplayStop()
    const { run, index } = this
    const bits = starBits(run)
    const { newStars } = bank(this.save, run.level.id, shellsTaken(run), bits)
    store(this.save)
    if (starCount(bits) === 3) this.platform.happytime()
    // Let the confetti and the trophy have their moment first.
    this.after(1800, () => this.screens.result({ index, shells: shellsTaken(run), of: run.level.shells.length, bits, newStars, again: () => void this.withBreak(() => this.again()) }))
  }

  /** All hearts gone: Ruffo sulks; a second chance once per run, or the level from the beginning. */
  private gameOver(): void {
    this.platform.gameplayStop()
    this.world.mood('dizzy', 99)
    this.after(1300, () => this.screens.out(shellsTaken(this.run), this.chanceUsed ? 'none' : 'offer', () => {
      this.chanceUsed = true
      this.screens.closeModal()
      revive(this.run)
      this.prev = { x: this.run.ruffo.x, y: this.run.ruffo.y }
      this.world.calm()
      this.updateHud()
      this.platform.gameplayStart()
    }, () => void this.withBreak(() => this.again())))
  }

  /** A portal may put an ad between two runs. */
  private async withBreak(then: () => void): Promise<void> {
    if (this.platform.adsEnabled) await this.platform.midgame(this.adHooks)
    then()
  }

  private async play(index: number): Promise<void> {
    if (index >= openLevels(this.save, levels.map((l) => l.id)) && !this.anyLevel) return
    // Straight from one level into the next is the natural break.
    if (this.playing && this.platform.adsEnabled) await this.platform.midgame(this.adHooks)
    const run = startRun(levels[index])
    // The old level stays on the screen, with its own run, until the new one stands (its backdrop may have to load first).
    await this.world.build(run)
    this.index = index
    this.run = run
    this.screens.clear()
    this.playing = true
    this.showHud(true)
    this.fresh()
  }

  private again(): void {
    this.screens.closeModal()
    this.run = startRun(levels[this.index])
    this.world.reset(this.run)
    this.fresh()
  }

  private fresh(): void {
    this.paused = false
    this.started = false
    this.tapped.jump = this.tapped.peck = false
    this.chanceUsed = false
    this.acc = 0
    this.prev = { x: this.run.ruffo.x, y: this.run.ruffo.y }
    this.coach.begin(this.run, this.beginner)
    this.updateHud()
  }

  private async home(): Promise<void> {
    this.playing = false
    this.paused = false
    this.showHud(false)
    this.screens.title()
    await this.world.goHome(this.screens.statueStage)
    this.run = this.world.homeRun
  }
}
