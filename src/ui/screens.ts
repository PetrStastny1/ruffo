import { levels } from '../content/levels.ts'
import { PER_WORLD, WORLDS, worldOf } from '../content/recipes.ts'
import {
  buy, chest, CHEST, ITEMS, nextItem, openChest, openLevels, SECOND_CHANCE, starCount, statue, totalStars, wear, type Item, type Wearing,
} from '../game/logic/rewards.ts'
import { store, type Save } from '../game/storage.ts'
import { getLang, setLang, t, type Key } from '../i18n/i18n.ts'
import type { Platform } from '../platform/index.ts'
import { thumbs } from '../render/thumbs.ts'
import type { HomeView, World } from '../render/world.ts'
import * as sound from '../audio.ts'
import { button, el } from './dom.ts'
import { icon } from './icons.ts'

// Everything that is not the run itself: title, level map with the statue, shop, daily chest, settings, and the cards
// after a level. The 3D world stays visible behind all of it.

export interface Host {
  save: Save
  platform: Platform
  world: World
  play(index: number): void
  /** Back to the quay with the title on. */
  home(): void
  /** The player's calendar day. */
  today(): number
  /** The sound switches changed. */
  soundChanged(): void
  /** A rewarded ad; true when it was watched to the end. */
  reward(): Promise<boolean>
}

const ids = levels.map((l) => l.id)
export const levelName = (index: number): string => t(`name_${ids[index]}` as Key)
const itemName = (i: Item): string => t(`item_${i.id}` as Key)
const starRow = (bits: number, size: number): string =>
  [1, 2, 4].map((b) => `<span class="star${bits & b ? ' on' : ''}">${icon('star', size)}</span>`).join('')

export class Screens {
  private host: Host
  private root: HTMLElement
  private screen: HTMLElement | null = null
  private modal: HTMLElement | null = null
  private view: HomeView = 'title'
  /** What the statue showed when the player last looked at it. */
  private statueSeen: number

  constructor(root: HTMLElement, host: Host) {
    this.root = root
    this.host = host
    this.statueSeen = this.statueNow().stage
  }

  private statueNow() { return statue(totalStars(this.host.save, ids), ids.length) }
  /** The stage to build the home quay with: new pieces grow only when the player looks. */
  get statueStage(): number { return this.statueSeen }

  private put(s: HTMLElement, view: HomeView): void {
    this.clear()
    this.screen = s
    this.view = view
    this.root.appendChild(s)
    this.frame()
  }

  /** Show the world's subject in the part of the screen the menus leave free; also after a turn of the phone. */
  frame(): void {
    const s = this.screen
    if (!s) return
    const W = innerWidth, H = innerHeight, tall = W < H
    const box = (sel: string) => s.querySelector(sel)?.getBoundingClientRect()
    const room = { x0: 0, y0: 0.03, x1: 1, y1: 0.97 }
    if (this.view === 'title') {
      if (tall) { room.y0 = box('.brand')!.bottom / H; room.y1 = box('.menu')!.top / H - 0.02 }
      else room.x0 = box('.title-body')!.right / W
    } else {
      const panel = box('.panel')!, caption = box('.caption')
      if (tall) room.y1 = (caption ?? panel).top / H - 0.01
      else { room.x1 = panel.left / W; if (caption) room.y1 = caption.top / H - 0.01 }
    }
    this.host.world.lookAt(this.view, room)
  }

  clear(): void {
    this.closeModal()
    this.screen?.remove()
    this.screen = null
  }

  /** Escape: close what is on top. True when there was something to close. */
  escape(): boolean {
    if (this.modal?.dataset.sticky) return true
    if (this.modal) { this.closeModal(); return true }
    if (this.screen && !this.screen.classList.contains('title')) { this.title(); return true }
    return this.screen !== null
  }

  private wallet(): HTMLElement {
    const w = el('div', 'pill wallet', `${icon('shell', 26)}<b>${this.host.save.shells}</b>`)
    w.setAttribute('aria-label', `${t('shells')}: ${this.host.save.shells}`)
    return w
  }

  private head(title: string, back: () => void, ...right: HTMLElement[]): HTMLElement {
    const h = el('header', 'head')
    const r = el('div', 'head-right')
    r.append(...right)
    h.append(button('round quiet', icon('chevron-left', 26), () => { sound.tap(); back() }, t('back')), el('h2', '', title), r)
    return h
  }

  // ---------- title ----------

  title(): void {
    const { save, world } = this.host
    world.dress(save.wearing)
    const s = el('div', 'screen title')
    const top = el('div', 'top')
    top.append(this.wallet(), button('round quiet', icon('settings', 24), () => { sound.unlock(); sound.tap(); this.settings() }, t('settings')))
    const brand = el('div', 'brand')
    const logo = el('h1', 'logo', [...'RUFFO'].map((c, i) => `<span style="--i:${i}">${c}</span>`).join(''))
    logo.setAttribute('aria-label', 'Ruffo')
    brand.append(logo, el('p', 'tagline', t('tagline')))
    const open = openLevels(save, ids)
    const next = open - 1
    const nav = el('nav', 'menu')
    nav.append(button('big', `${icon('play', 28)}<span>${t('play')}<small>${t('level', { n: next + 1 })} · ${levelName(next)}</small></span>`, () => { sound.unlock(); sound.tap(); this.host.play(next) }))
    const row = el('div', 'row')
    const grew = this.statueNow().stage > this.statueSeen
    const can = nextItem(save)
    const small = (name: string, label: string, dot: boolean, go: () => void) => {
      const b = button('tile quiet', `${icon(name, 28)}<span>${label}</span>${dot ? '<i class="dot"></i>' : ''}`, () => { sound.unlock(); sound.tap(); go() })
      row.appendChild(b)
    }
    small('map', t('levels'), grew, () => this.map())
    small('shopping-bag', t('shop'), can?.share === 1, () => this.shop())
    // The chest comes after the first finished level, so a new player sees one thing to do: play.
    if (open > 1) small('gift', t('chest'), chest(save.daily, this.host.today()).ready, () => this.daily())
    nav.appendChild(row)
    const body = el('div', 'title-body')
    body.append(brand, nav)
    s.append(top, body)
    this.put(s, 'title')
    void thumbs()
  }

  // ---------- levels and the statue ----------

  map(): void {
    const { save, world } = this.host
    const s = el('div', 'screen side')
    const total = totalStars(save, ids)
    const now = this.statueNow()
    const caption = el('div', 'caption', `<b>${t('statue')}</b><span>${now.next === null ? t('statueDone') : now.next - total === 1 ? t('statueNext1') : t('statueNext', { n: now.next - total })}</span>`)
    const panel = el('section', 'panel')
    panel.appendChild(this.head(t('levels'), () => this.title(), el('div', 'pill', `<span class="star on">${icon('star', 24)}</span><b>${total}/${ids.length * 3}</b>`)))
    const grid = el('div', 'grid levels')
    const open = openLevels(save, ids)
    ids.forEach((id, i) => {
      if (i % PER_WORLD === 0) grid.appendChild(this.worldHead(i, i < open))
      const bits = save.stars[id] ?? 0
      const locked = i >= open
      const b = button(`level${locked ? ' locked' : ''}${i === open - 1 && !(bits & 1) ? ' now' : ''}`,
        locked ? icon('lock', 24) : `<b>${i + 1}</b><span class="stars">${starRow(bits, 16)}</span>`,
        () => { sound.tap(); this.host.play(i) }, locked ? t('locked', { n: i }) : `${t('level', { n: i + 1 })}: ${levelName(i)}, ${starCount(bits)}/3`)
      b.disabled = locked
      grid.appendChild(b)
    })
    panel.appendChild(grid)
    s.append(caption, panel)
    this.put(s, 'map')
    grid.querySelector('.now')?.scrollIntoView({ block: 'nearest' })
    if (now.stage > this.statueSeen) {
      this.statueSeen = now.stage
      setTimeout(() => { if (this.screen === s) { world.growStatue(now.stage); sound.fanfare() } }, 700)
    }
  }

  /** The banner over a world's twenty levels; a world still ahead stays in the dark. */
  private worldHead(first: number, open: boolean): HTMLElement {
    const world = worldOf(ids[first])
    const mine = ids.slice(first, first + PER_WORLD)
    const h = el('div', `world${open ? '' : ' ahead'}`,
      `<b>${t(`world_${world}` as Key)}</b><span>${open ? `<span class="star on">${icon('star', 18)}</span>${totalStars(this.host.save, mine)}/${mine.length * 3}` : `${icon('lock', 16)}${t('worldLocked', { n: first })}`}</span>`)
    h.style.backgroundImage = `url(${import.meta.env.BASE_URL}world-${world}.webp)`
    return h
  }

  // ---------- shop ----------

  shop(back: () => void = () => this.title()): void {
    const { save, world } = this.host
    const s = el('div', 'screen side')
    const panel = el('section', 'panel')
    const grid = el('div', 'grid shop')
    const foot = el('div', 'foot')
    let chosen: Item | null = null
    const leave = () => { world.dress(save.wearing); back() }
    const draw = () => {
      panel.replaceChildren(this.head(t('shop'), leave, this.wallet()), grid, foot)
      grid.replaceChildren(...ITEMS.map((item) => {
        const owned = save.owned.includes(item.id)
        const on = save.wearing[item.slot] === item.id
        const b = button(`item${chosen === item ? ' chosen' : ''}${on ? ' on' : ''}`,
          `<img alt="" data-id="${item.id}"><span class="price">${owned ? `${icon('check', 16)}${on ? t('wearing') : t('owned')}` : `${icon('shell', 18)}${item.price}`}</span>`,
          () => pick(item), itemName(item))
        b.setAttribute('aria-pressed', String(chosen === item))
        return b
      }))
      void thumbs().then((p) => grid.querySelectorAll('img').forEach((img) => { const src = p[img.dataset.id!]; if (src) img.src = src }))
      foot.replaceChildren()
      if (!chosen) { foot.appendChild(el('p', 'hint', t('pick'))); return }
      const item = chosen
      foot.appendChild(el('p', 'name', itemName(item)))
      if (save.owned.includes(item.id)) {
        foot.appendChild(button('', save.wearing[item.slot] === item.id ? t('takeOff') : t('wear'), () => { sound.tap(); wear(save, item.id); store(save); world.dress(save.wearing); world.mood('smug', 1.4); draw() }))
      } else if (save.shells >= item.price) {
        foot.appendChild(button('', t('buy', { n: `${item.price}` }) + icon('shell', 22), () => {
          if (!buy(save, item.id)) return
          store(save)
          sound.bought()
          world.dress(save.wearing)
          world.mood('laugh', 2)
          draw()
        }))
      } else foot.appendChild(el('p', 'hint', item.price - save.shells === 1 ? t('short1') : t('short', { n: item.price - save.shells })))
    }
    const pick = (item: Item) => {
      sound.tap()
      chosen = item
      // Trying on: over what he already wears.
      const trial: Wearing = { ...save.wearing, [item.slot]: item.id }
      world.dress(trial)
      world.mood('smug', 1.2)
      const top = grid.scrollTop
      draw()
      grid.scrollTop = top
    }
    draw()
    s.appendChild(panel)
    this.put(s, 'shop')
  }

  // ---------- small windows ----------

  private card(cls: string, sticky = false): HTMLElement {
    this.closeModal()
    const shade = el('div', 'shade')
    if (sticky) shade.dataset.sticky = '1'
    const card = el('div', `card ${cls}`)
    card.setAttribute('role', 'dialog')
    card.setAttribute('aria-modal', 'true')
    if (!sticky) {
      card.appendChild(button('round quiet close', icon('x', 22), () => { sound.tap(); this.closeModal() }, t('close')))
      shade.addEventListener('pointerdown', (e) => { if (e.target === shade) this.closeModal() })
    }
    shade.appendChild(card)
    this.root.appendChild(shade)
    this.modal = shade
    return card
  }

  closeModal(): void {
    this.modal?.remove()
    this.modal = null
  }

  private switches(redraw: () => void): HTMLElement {
    const { save } = this.host
    const box = el('div', 'switches')
    const flip = (key: 'sound' | 'music', on: string, off: string) => {
      const b = button(`tile quiet${save[key] ? '' : ' off'}`, `${icon(save[key] ? on : off, 26)}<span>${t(key)}</span>`, () => { save[key] = !save[key]; store(save); this.host.soundChanged(); sound.tap(); redraw() })
      b.setAttribute('aria-pressed', String(save[key]))
      box.appendChild(b)
    }
    flip('sound', 'volume-2', 'volume-x')
    flip('music', 'music', 'music')
    return box
  }

  settings(): void {
    const { save } = this.host
    const c = this.card('settings')
    c.appendChild(el('h2', '', t('settings')))
    const s = this.switches(() => this.settings())
    s.appendChild(button('tile quiet', `${icon('languages', 26)}<span>${t('langName')}</span>`, () => {
      save.lang = getLang() === 'en' ? 'cs' : 'en'
      setLang(save.lang)
      store(save)
      sound.tap()
      this.title()
      this.settings()
    }, t('language')))
    c.appendChild(s)
  }

  daily(): void {
    const { save } = this.host
    const day = this.host.today()
    const { index, ready } = chest(save.daily, day)
    const c = this.card('daily')
    c.appendChild(el('h2', '', t('chest')))
    const row = el('div', 'days')
    CHEST.forEach((n, i) => {
      const past = i < index || (i === index && !ready)
      row.appendChild(el('div', `day${past ? ' past' : ''}${i === index && ready ? ' now' : ''}`, `<small>${i + 1}</small>${past ? icon('check', 22) : icon('shell', 24)}<b>${n}</b>`))
    })
    c.appendChild(row)
    if (ready) {
      c.appendChild(el('p', 'note', t('chestNote')))
      c.appendChild(button('wide', `${icon('gift', 24)} ${t('open')} +${CHEST[index]}`, () => {
        openChest(save, day)
        store(save)
        sound.fanfare()
        this.title()
        this.daily()
      }))
    } else c.appendChild(el('p', 'note', t('tomorrow', { n: CHEST[(index + 1) % CHEST.length] })))
  }

  pause(index: number, resume: () => void, again: () => void): void {
    const draw = () => {
      const c = this.card('pause', true)
      c.append(el('h2', '', t('paused')), el('p', 'note', `${t('level', { n: index + 1 })} · ${levelName(index)}`))
      c.append(button('wide', `${icon('play', 22)} ${t('resume')}`, resume))
      const row = el('div', 'pair')
      row.append(button('quiet', `${icon('rotate-ccw', 20)} ${t('restart')}`, again), button('quiet', `${icon('house', 20)} ${t('home')}`, () => this.host.home(), t('leave')))
      c.append(row, this.switches(draw))
    }
    draw()
  }

  /**
   * A button that shows a video first. Portals want it marked with a film clapper, never green, and with the ordinary way on
   * at least as big, beside it or above it (Poki, requirements-quality). An ad that was not watched or did not come takes the
   * offer away without a word.
   */
  private offer(to: HTMLElement, label: string, reward: () => void): void {
    const ad = button('ad', `${icon('video', 32)}<span>${label}</span>`, async () => {
      ad.disabled = true
      if (await this.host.reward()) reward()
      else ad.remove()
    })
    to.appendChild(ad)
  }

  /** Out of hearts: from the beginning, or a second chance for an ad or for shells, once per run. */
  out(lost: number, chance: 'none' | 'offer', goOn: () => void, again: () => void): void {
    const { save, platform } = this.host
    const c = this.card('out', true)
    c.append(el('h2', '', t('outTitle')), el('p', 'note', lost > 1 ? t('outNote', { n: lost }) : lost ? t('outNote1') : t('outNone')))
    const choice = el('div', 'choice')
    choice.appendChild(button('again', `${icon('rotate-ccw', 22)} ${t('restart')}`, again))
    if (chance === 'offer') {
      if (platform.adsEnabled) this.offer(choice, t('chance'), goOn)
      if (save.shells >= SECOND_CHANCE) {
        choice.appendChild(button('quiet chance', `${t('chance')} <span class="cost">${icon('shell', 20)}${SECOND_CHANCE}</span>`, () => { save.shells -= SECOND_CHANCE; store(save); goOn() }))
      }
    }
    choice.appendChild(button('quiet', `${icon('house', 20)} ${t('home')}`, () => this.host.home()))
    c.appendChild(choice)
  }

  /** The level is finished and already in the bank. */
  result(r: { index: number; shells: number; of: number; bits: number; newStars: number; again: () => void }): void {
    const { save, platform } = this.host
    const grew = this.statueNow().stage > this.statueSeen
    let doubled = false
    const draw = (first: boolean) => {
      const c = this.card(`result${first ? ' first' : ''}`, true)
      c.append(el('p', 'note', `${t('level', { n: r.index + 1 })} · ${levelName(r.index)}`))
      const stars = el('div', 'big-stars')
      ;([[1, 'starFinish'], [2, 'starShells'], [4, 'starDry']] as const).forEach(([bit, key], i) => {
        const had = (save.stars[ids[r.index]] ?? 0) & bit
        stars.appendChild(el('div', `one${had ? ' on' : ''}${r.newStars & bit ? ' new' : ''}`, `<span class="star${had ? ' on' : ''}" style="--i:${i}">${icon('star', 54)}</span><small>${key === 'starShells' && !had ? `${r.shells}/${r.of} ` : ''}${t(key)}</small>`))
      })
      const gain = el('div', 'gain', `${icon('shell', 34)}<b>+${doubled ? r.shells * 2 : r.shells}</b>${doubled ? `<em>${t('doubled')}</em>` : ''}`)
      const left = el('div', 'col')
      left.append(stars, gain)
      const right = el('div', 'col')
      const goal = nextItem(save)
      if (goal) {
        const can = goal.share === 1
        const box = button(`goal quiet${can ? ' can' : ''}`, `<img alt=""><span><span class="goal-text">${can ? t('canBuy', { item: itemName(goal.item) }) : t('toNext', { n: goal.item.price - save.shells, item: itemName(goal.item) })}</span><span class="bar"><i style="width:${Math.round(goal.share * 100)}%"></i></span><span class="of">${save.shells} / ${goal.item.price}</span></span>`, () => { sound.tap(); this.toHome((s) => s.shop()) })
        void thumbs().then((p) => { const src = p[goal.item.id]; if (src) box.querySelector('img')!.src = src })
        right.appendChild(box)
      } else right.appendChild(el('p', 'note', t('allOwned')))
      if (grew) right.appendChild(button('quiet grew', `<span class="star on">${icon('star', 24)}</span><span>${t('statueGrew')}</span><b>${t('see')}</b>`, () => { sound.tap(); this.toHome((s) => s.map()) }))
      const last = r.index + 1 === ids.length
      if (last) right.appendChild(el('p', 'note', t('end')))
      else if ((r.index + 1) % PER_WORLD === 0 && r.newStars & 1) {
        const next = WORLDS[(r.index + 1) / PER_WORLD]
        const banner = el('div', 'world', `<b>${t('newWorld', { world: t(`world_${next}` as Key) })}</b>`)
        banner.style.backgroundImage = `url(${import.meta.env.BASE_URL}world-${next}.webp)`
        right.appendChild(banner)
      }
      const cols = el('div', 'cols')
      cols.append(left, right)
      const choice = el('div', 'choice')
      const home = button(last ? 'next' : 'quiet', `${icon('house', 20)} ${t('home')}`, () => this.host.home())
      choice.appendChild(last ? home : button('next', `${t('next')} ${icon('arrow-right', 24)}`, () => { sound.tap(); this.host.play(r.index + 1) }))
      if (platform.adsEnabled && !doubled && r.shells > 0) {
        this.offer(choice, `${t('double', { n: r.shells })}${icon('shell', 22)}`, () => { doubled = true; save.shells += r.shells; store(save); sound.fanfare(); draw(false) })
      }
      const row = el('div', 'pair')
      row.append(button('quiet', `${icon('rotate-ccw', 20)} ${t('again')}`, r.again))
      if (!last) row.append(home)
      c.append(cols, choice, row)
    }
    draw(true)
  }

  private toHome(then: (s: Screens) => void): void {
    this.host.home()
    then(this)
  }
}
