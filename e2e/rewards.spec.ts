import { expect, test, type Page } from '@playwright/test'

// The loop around the levels, as a player meets it: shells → bank → shop → wearing it, the chest, the second chance.

interface Dev { ruffo: { run(): { level: { id: string; goal: { x: number; y: number } }; taken: boolean[]; over: boolean; ruffo: { x: number; y: number; vy: number; hearts: number; onGround: boolean } }; save: { shells: number } } }

const saved = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem('ruffo/save') ?? 'null'))
/** The title screen. A new player lands in the first level instead; the way out is the one behind the pause button. */
const title = async (page: Page, url = '/') => {
  await page.goto(url)
  await loaded(page)
  if (await page.locator('.hud').isVisible()) {
    await page.click('.hud .btn')
    await page.click('.card .pair .btn:nth-child(2)')
  }
  await page.waitForSelector('.screen.title')
}
const loaded = (page: Page) => page.waitForSelector('#boot', { state: 'detached' })
/** Puts Ruffo in front of the finish with that many shells and walks him in. */
const finish = async (page: Page, shells: number) => {
  await page.evaluate((shells) => {
    const r = (window as unknown as Dev).ruffo.run()
    r.taken.forEach((_, i) => { r.taken[i] = i < shells })
    Object.assign(r.ruffo, { x: r.level.goal.x - 0.8, y: r.level.goal.y, vy: 0 })
  }, shells)
  await page.keyboard.down('ArrowRight')
  await page.waitForSelector('.card.result')
  await page.keyboard.up('ArrowRight')
}
/** Drops him into the sea with his last heart and five shells. */
const drown = async (page: Page) => {
  await page.evaluate(() => {
    const r = (window as unknown as Dev).ruffo.run()
    for (let i = 0; i < 5; i++) r.taken[i] = true
    Object.assign(r.ruffo, { hearts: 1, x: -30, y: -3, onGround: false })
  })
  await page.waitForSelector('.card.out')
}
/** A player who has finished the first level (it cannot be lost). */
const second = (page: Page) => page.addInitScript(() => {
  if (!localStorage.getItem('ruffo/save')) localStorage.setItem('ruffo/save', JSON.stringify({ v: 1, shells: 0, stars: { 'coast-1': 1 }, owned: [], wearing: {}, daily: { day: -1, streak: 0 }, sound: false, music: false, lang: 'en' }))
})
const play = async (page: Page) => {
  await page.click('.btn.big')
  await page.waitForSelector('.hud:not([hidden])')
}

const errors: string[] = []
/** Puts Ruffo at x on the ground of the first quays. */
const stand = (page: Page, x: number) => page.evaluate((x) => { Object.assign((window as unknown as Dev).ruffo.run().ruffo, { x, y: 1, vx: 0, vy: 0, onGround: true }) }, x)
test.beforeEach(({ page }) => { errors.length = 0; page.on('pageerror', (e) => errors.push(e.message)) })
test.afterEach(() => { expect(errors).toEqual([]) })

test('a new player starts in the first level and is shown one button at a time', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true })
  const page = await context.newPage()
  page.on('pageerror', (e) => errors.push(e.message))
  await page.addInitScript(() => {
    const w = window as unknown as { PokiSDK: unknown; calls: string[] }
    w.calls = []
    w.PokiSDK = { init: async () => {}, gameLoadingFinished: () => w.calls.push(document.querySelector('.hud:not([hidden])') ? 'loaded' : 'too early'), gameplayStart: () => w.calls.push('start'), gameplayStop: () => w.calls.push('stop'), commercialBreak: async () => {}, rewardedBreak: async () => false }
  })
  await page.goto('/?platform=poki')
  await loaded(page)
  await expect(page.locator('.screen.title')).toHaveCount(0)
  const calls = () => page.evaluate(() => (window as unknown as { calls: string[] }).calls)
  expect(await calls()).toEqual(['loaded'])
  await expect(page.locator('.tbtn.right')).toBeVisible()
  await expect(page.locator('.tbtn.jump')).toBeHidden()
  await expect(page.locator('.tbtn.peck')).toBeHidden()
  await expect(page.locator('.coach > div')).toBeVisible()
  await page.locator('.tbtn.left').tap()
  expect(await calls()).toEqual(['loaded', 'start'])
  // Nobody loses while learning: the first level shows no hearts.
  await expect(page.locator('.hearts')).toBeHidden()
  await stand(page, 7)
  await expect(page.locator('.tbtn.jump')).toBeVisible()
  await expect(page.locator('.tbtn.peck')).toBeHidden()
  await stand(page, 20)
  await expect(page.locator('.tbtn.peck')).toBeVisible()
  await stand(page, 24)
  await expect(page.locator('.coach-mark .ico')).toBeVisible()
  // Everything learned; elsewhere nobody interrupts.
  await stand(page, 45)
  await expect(page.locator('.coach > div')).toBeHidden()
  await context.close()
})

test('thumbs: sliding from one arrow to the other turns Ruffo, a tap within one picture still jumps, nothing overlaps', async ({ browser }) => {
  const sizes = [[320, 568], [360, 640], [390, 844], [568, 320], [844, 390]]
  const context = await browser.newContext({ viewport: { width: 360, height: 640 }, hasTouch: true, isMobile: true })
  const page = await context.newPage()
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto('/?level=2')
  await loaded(page)
  for (const [width, height] of sizes) {
    await page.setViewportSize({ width, height })
    const boxes = await page.locator('.tbtn').evaluateAll((all) => all.map((b) => b.getBoundingClientRect().toJSON() as DOMRect))
    boxes.forEach((a, i) => {
      expect(a.left, `${width}`).toBeGreaterThanOrEqual(8)
      expect(a.right, `${width}`).toBeLessThanOrEqual(width - 8)
      for (const b of boxes.slice(i + 1)) expect(Math.max(b.left - a.right, a.left - b.right, b.top - a.bottom, a.top - b.bottom), `${width}`).toBeGreaterThanOrEqual(12)
    })
  }
  const pressed = () => page.evaluate(() => { const { input } = (window as unknown as { ruffo: { input: Record<string, boolean> } }).ruffo; return [input.left, input.right] })
  const middle = async (cls: string) => { const b = (await page.locator(cls).boundingBox())!; return { x: b.x + b.width / 2, y: b.y + b.height / 2 } }
  const cdp = await context.newCDPSession(page), right = await middle('.tbtn.right'), left = await middle('.tbtn.left')
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [right] })
  await expect.poll(pressed).toEqual([false, true])
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [left] })
  await expect.poll(pressed).toEqual([true, false])
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await expect.poll(pressed).toEqual([false, false])
  // Down and up in one go, before any picture is drawn.
  const jumped = await page.evaluate(async () => {
    const { ruffo } = window as unknown as Dev, r = ruffo.run().ruffo, from = r.y
    for (const type of ['keydown', 'keyup']) dispatchEvent(new KeyboardEvent(type, { key: ' ' }))
    for (let i = 0, top = from; i < 60; i++) { await new Promise(requestAnimationFrame); top = Math.max(top, r.y); if (top > from + 0.3) return true }
    return false
  })
  expect(jumped).toBe(true)
  await context.close()
})

test('shells buy a hat, and everything survives a reload', async ({ page }) => {
  await title(page)
  await expect(page.locator('.row .btn')).toHaveCount(2)
  await play(page)
  await finish(page, 14)
  expect(await saved(page)).toMatchObject({ shells: 14, stars: { 'coast-1': 5 } })
  await page.click('.card .btn.next')
  await page.waitForFunction(() => (window as unknown as Dev).ruffo.run().level.id === 'coast-2')
  await finish(page, 99)
  expect(await saved(page)).toMatchObject({ shells: 30, stars: { 'coast-1': 5, 'coast-2': 7 } })
  await page.click('.btn.goal.can')
  await page.click('.grid.shop .btn:nth-child(1)')
  await page.click('.foot .btn')
  expect(await saved(page)).toMatchObject({ shells: 0, owned: ['sailor'], wearing: { hat: 'sailor' } })
  await page.click('.head .btn')
  await page.click('.row .btn:nth-child(3)')
  await page.click('.card .btn.wide')
  expect((await saved(page)).shells).toBe(10)
  await page.reload()
  await page.waitForSelector('.screen.title')
  expect(await saved(page)).toMatchObject({ shells: 10, wearing: { hat: 'sailor' } })
  await expect(page.locator('.pill.wallet')).toHaveText('10')
})

test('out of hearts: one second chance for shells, then from the beginning', async ({ page }) => {
  await second(page)
  await title(page)
  await page.evaluate(() => { (window as unknown as Dev).ruffo.save.shells = 30 })
  await play(page)
  await page.keyboard.press('ArrowRight')
  await drown(page)
  await page.click('.card.out .btn.chance')
  expect(await page.evaluate(() => { const r = (window as unknown as Dev).ruffo.run(); return [r.ruffo.hearts, r.taken.filter(Boolean).length, r.over] })).toEqual([3, 5, false])
  expect((await saved(page)).shells).toBe(10)
  await drown(page)
  await expect(page.locator('.card.out .btn.chance')).toHaveCount(0)
  await page.click('.card.out .btn.again')
  expect(await page.evaluate(() => (window as unknown as Dev).ruffo.run().taken.some(Boolean))).toBe(false)
})

test('on a portal with ads: doubling the shells and the second chance are offered, and only a watched ad counts', async ({ page }) => {
  // Six cards on three screen sizes, drawn without a graphics card.
  test.setTimeout(240_000)
  await page.addInitScript(() => {
    const w = window as unknown as { PokiSDK: unknown; watched: boolean; calls: string[] }
    w.watched = false
    w.calls = []
    w.PokiSDK = {
      init: async () => {}, gameLoadingFinished: () => w.calls.push('loaded'), gameplayStart: () => w.calls.push('start'), gameplayStop: () => w.calls.push('stop'),
      commercialBreak: async () => { w.calls.push('break') }, rewardedBreak: async () => w.watched,
    }
  })
  await title(page, '/?platform=poki')
  await play(page)
  await finish(page, 10)
  // Poki's rules for a rewarded button: a clapper, never green, the ordinary way on beside or above it and at least as big.
  const rules = async (ordinary: string) => {
    for (const size of [{ width: 360, height: 640 }, { width: 844, height: 390 }, { width: 1280, height: 720 }]) {
      await page.setViewportSize(size)
      const [o, ad] = [(await page.locator(ordinary).boundingBox())!, (await page.locator('.card .btn.ad').boundingBox())!]
      expect(o.width * o.height).toBeGreaterThanOrEqual(ad.width * ad.height - 1)
      expect(o.y).toBeLessThanOrEqual(ad.y + 0.5)
      expect(ad.y + ad.height).toBeLessThanOrEqual(size.height)
      await page.screenshot({ path: `test-results/${ordinary.replace(/\W+/g, '-')}-${size.width}.png` })
    }
  }
  await page.waitForTimeout(400)
  await rules('.card .btn.next')
  // Not watched to the end: nothing gained, and the offer goes without a word.
  await page.click('.card .btn.ad')
  await expect(page.locator('.card .btn.ad')).toHaveCount(0)
  expect((await saved(page)).shells).toBe(10)
  await page.evaluate(() => { (window as unknown as { watched: boolean }).watched = true })
  await page.click('.card .btn.next')
  await page.waitForFunction(() => (window as unknown as Dev).ruffo.run().level.id === 'coast-2')
  await finish(page, 10)
  await page.click('.card .btn.ad')
  await expect(page.locator('.gain em')).toBeVisible()
  await expect(page.locator('.card .btn.ad')).toHaveCount(0)
  expect((await saved(page)).shells).toBe(30)
  await page.click('.card .btn.next')
  await page.waitForFunction(() => (window as unknown as Dev).ruffo.run().level.id === 'coast-3')
  await page.keyboard.press('ArrowRight')
  await drown(page)
  await page.waitForTimeout(400)
  await rules('.card.out .btn.again')
  await page.click('.card.out .btn.ad')
  await expect(page.locator('.card')).toHaveCount(0)
  expect((await saved(page)).shells).toBe(30)
  expect(await page.evaluate(() => (window as unknown as { calls: string[] }).calls)).toEqual(['loaded', 'start', 'stop', 'break', 'start', 'stop', 'break', 'start', 'stop', 'start'])
})

test('the last level of a world shows the next one, and the map opens it', async ({ page }) => {
  await page.addInitScript(() => {
    if (localStorage.getItem('ruffo/save')) return
    const stars = Object.fromEntries(Array.from({ length: 19 }, (_, i) => [`coast-${i + 1}`, 7]))
    localStorage.setItem('ruffo/save', JSON.stringify({ v: 1, shells: 5, stars, owned: [], wearing: {}, daily: { day: -1, streak: 0 }, sound: false, music: false, lang: 'en' }))
  })
  await title(page)
  await play(page)
  await finish(page, 3)
  await expect(page.locator('.card .world')).toContainText('White Islands')
  await page.waitForTimeout(1500)
  await page.screenshot({ path: 'test-results/new-world.png' })
  await page.click('.card .btn.next')
  await page.waitForFunction(() => (window as unknown as Dev).ruffo.run().level.id === 'isles-1')
  await page.click('.hud .btn')
  await page.click('.card .pair .btn:nth-child(2)')
  await page.click('.row .btn:nth-child(1)')
  await expect(page.locator('.world')).toHaveCount(5)
  await expect(page.locator('.world.ahead')).toHaveCount(3)
  await expect(page.locator('.level')).toHaveCount(100)
  await expect(page.locator('.level:not(.locked)')).toHaveCount(21)
})
