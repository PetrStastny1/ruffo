import type { Shot } from './shots.ts'

/**
 * The cover comes to life: a hop back, the lunge, the crab goes flat, and up and away. Runs inside the page
 * (page.evaluate); afterwards window.cover(t) draws second t (1/60 or 1/30 s apart, `dt`) and returns the picture.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- the scene's private parts, as in cover.ts
export function lunge({ s, dt }: { s: Shot; dt: number }): void {
    const { ruffo } = window as any
    ruffo.film([])
    const w = ruffo.world, run = ruffo.run(), r = run.ruffo, cam = w.camera
    run.ticks = 1 // in the air, not waiting for the first tick
    Object.assign(r, { x: s.at[0], y: s.at[1], vx: 5, vy: s.vy, onGround: false, facing: 1, hurt: 0, peck: 0 })
    w.mood(s.mood, 99)
    const at = { x: r.x, y: r.y }, mid = at.y + 1.05
    for (let i = 0; i < 50; i++) w.frame(run, 1 / 60, at, 0)
    w.flap()
    for (let t = 0; t < s.beat; t += 1 / 120) w.frame(run, 1 / 120, at, 0)
    const n = run.enemies.findIndex((e: any) => e.kind === 'crab'), crab = w.actors.enemies[n], size = crab.scale.x
    const hide = [...w.actors.enemies, ...w.actors.crates, ...w.shells]
    let hit = false
    const ease = (x: number): number => { const k = Math.max(0, Math.min(1, x)); return k * k * (3 - 2 * k) }
    ;(window as any).cover = (t: number): string => {
      const back = ease(t / 0.3) - ease((t - 0.3) / 0.12), strike = ease((t - 0.3) / 0.12), up = Math.max(0, t - 0.46)
      const x = at.x - back * 0.16 + strike * 0.42 + up * 0.35, y = at.y + back * 0.22 - strike * 0.32 + up * 4.6 - up * up * 4.6
      if (!hit && t > 0.43) { hit = true; w.mood('laugh', 99); w.flap() }
      w.frame(run, t === 0 ? 0 : dt, { x, y }, 0)
      w.ruffo.rotation.set(0, s.turn, s.tilt + back * 0.2 - strike * 0.3 * (1 - ease(up / 0.25)) + ease(up / 0.5) * 0.45)
      for (const o of hide) o.visible = false
      crab.visible = true
      crab.rotation.y = 0
      const flat = hit ? 0.42 + 0.18 * Math.exp(-(t - 0.43) * 6) * Math.sin((t - 0.43) * 40) : 1 + Math.sin(t * 14) * 0.025
      crab.position.set(at.x + s.crab[0], at.y + s.crab[1], 0.2)
      crab.scale.set(size * (hit ? 1.22 : 1), size * flat, size)
      Object.assign(cam, { aspect: innerWidth / innerHeight, fov: s.eye.fov })
      cam.updateProjectionMatrix()
      // The camera pulls back so that both stay in the picture.
      const pull = ease((t - 0.42) / 0.7)
      cam.position.set(at.x + s.eye.dx + pull * 0.3, mid + s.eye.up + pull * 0.2, s.eye.dist + pull * 2.1)
      cam.lookAt(at.x + s.eye.dx + pull * 0.3, mid + s.eye.dy + pull * 0.3, 0)
      w.sunLight.position.copy(w.sunFrom).setX(at.x + w.sunFrom.x)
      w.sunLight.target.position.set(at.x, 0, 0)
      w.backdrop.frame(cam, w.time)
      w.renderer.render(w.scene, cam)
      return w.renderer.domElement.toDataURL('image/jpeg', 0.95)
    }
}
