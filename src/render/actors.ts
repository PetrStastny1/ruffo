import {
  BoxGeometry, CanvasTexture, Color, ConeGeometry, Group, Mesh, MeshStandardMaterial, SphereGeometry, SRGBColorSpace, Vector3, type Object3D,
} from 'three'
import { enemyBox, shellHidden, type Run } from '../game/logic/run.ts'
import { place, type Prop } from './props.ts'

// Crabs, gulls and crates: the Meshy models where they loaded, simple shapes otherwise.
// Reads the run, never changes it; knock-outs and broken crates get a short show of their own here.

function plankTexture(): CanvasTexture {
  const c = document.createElement('canvas')
  c.width = c.height = 128
  const g = c.getContext('2d')!
  g.fillStyle = '#b5773d'
  g.fillRect(0, 0, 128, 128)
  for (let i = 0; i < 4; i++) {
    g.fillStyle = i % 2 ? '#c58646' : '#a96c35'
    g.fillRect(4, 4 + i * 30, 120, 26)
    g.strokeStyle = 'rgba(80,40,10,0.35)'
    g.lineWidth = 2
    for (let k = 0; k < 3; k++) {
      g.beginPath()
      g.moveTo(8, 10 + i * 30 + k * 7)
      g.bezierCurveTo(40, 6 + i * 30 + k * 7, 80, 14 + i * 30 + k * 7, 120, 9 + i * 30 + k * 7)
      g.stroke()
    }
  }
  // Frame and a cross brace, with nail heads.
  g.strokeStyle = '#6e4220'
  g.lineWidth = 10
  g.strokeRect(5, 5, 118, 118)
  g.beginPath(); g.moveTo(10, 118); g.lineTo(118, 10); g.stroke()
  g.fillStyle = '#4a4a4a'
  for (const [x, y] of [[10, 10], [118, 10], [10, 118], [118, 118]]) { g.beginPath(); g.arc(x, y, 3, 0, Math.PI * 2); g.fill() }
  const t = new CanvasTexture(c)
  t.colorSpace = SRGBColorSpace
  return t
}

interface Show { obj: Object3D; v: Vector3; spin: Vector3; t: number; squash?: boolean }

export class Actors {
  private enemies: Object3D[] = []
  private crates: Object3D[] = []
  private shows: Show[] = []
  private time = 0
  private scene: Object3D = new Group()

  /** Everyone in a new level; the last level's crew went away with its stage. */
  build(stage: Object3D, run: Run, props: Partial<Record<'crab' | 'gull', Prop>>): void {
    this.scene = stage
    this.enemies = []
    this.crates = []
    this.shows = []
    const red = new MeshStandardMaterial({ color: '#e2552f', roughness: 0.6 })
    const white = new MeshStandardMaterial({ color: '#f4f1ea', roughness: 0.7 })
    const yellow = new MeshStandardMaterial({ color: '#ffc23a', roughness: 0.5 })
    run.enemies.forEach((e) => {
      const g = new Group()
      const p = props[e.kind]
      if (p) {
        const w = e.kind === 'crab' ? 1.25 : 1.6
        const m = place(p, w, (w * p.size.y) / p.size.x, (w * p.size.z) / p.size.x)
        m.position.y = e.kind === 'crab' ? 0 : -0.35
        g.add(m)
      } else if (e.kind === 'crab') {
        const body = new Mesh(new SphereGeometry(0.45, 16, 10), red)
        body.scale.set(1.2, 0.6, 0.8)
        body.position.y = 0.35
        g.add(body)
        for (const s of [-1, 1]) {
          const claw = new Mesh(new SphereGeometry(0.18, 10, 8), red)
          claw.position.set(s * 0.6, 0.6, 0.1)
          g.add(claw)
        }
      } else {
        const body = new Mesh(new SphereGeometry(0.3, 14, 10), white)
        body.scale.set(1.5, 0.8, 0.8)
        const wing = new Mesh(new BoxGeometry(0.5, 0.05, 1.6), white)
        wing.position.y = 0.1
        const beak = new Mesh(new ConeGeometry(0.08, 0.3, 8), yellow)
        beak.rotation.z = -Math.PI / 2
        beak.position.x = 0.55
        g.add(body, wing, beak)
      }
      g.traverse((o) => { if ((o as Mesh).isMesh) o.castShadow = true })
      this.scene.add(g)
      this.enemies.push(g)
    })
    const wood = new MeshStandardMaterial({ map: plankTexture(), roughness: 0.8 })
    run.crates.forEach((c) => {
      const m = new Mesh(new BoxGeometry(1, 1, 1), wood)
      m.position.set(c.x + 0.5, c.y + 0.5, 0)
      m.castShadow = m.receiveShadow = true
      this.scene.add(m)
      this.crates.push(m)
    })
  }

  /** A fresh run after a restart: everyone back in place. */
  reset(run: Run): void {
    for (const s of this.shows) if (s.obj.userData.chip) this.scene.remove(s.obj)
    this.shows = []
    this.enemies.forEach((o) => { o.visible = true; o.scale.set(1, 1, 1); o.rotation.set(0, 0, 0) })
    this.crates.forEach((o, i) => { o.visible = !run.crates[i]?.broken })
    run.enemies.forEach((e, i) => { if (!e.alive && this.enemies[i]) this.enemies[i].visible = false })
  }

  /** A stomped enemy is squashed flat; a pecked one flies off spinning. */
  knockout(index: number, how: 'stomp' | 'bonk', facing: number): void {
    const o = this.enemies[index]
    if (!o) return
    this.shows.push(how === 'stomp'
      ? { obj: o, v: new Vector3(0, 0, 0), spin: new Vector3(), t: 0, squash: true }
      : { obj: o, v: new Vector3(facing * 6, 7, 3), spin: new Vector3(4, 6, 10), t: 0 })
  }

  /** A broken crate bursts into wood chips. */
  smash(index: number): void {
    const o = this.crates[index]
    if (!o) return
    o.visible = false
    const mat = new MeshStandardMaterial({ color: new Color('#b5773d'), roughness: 0.8 })
    for (let i = 0; i < 8; i++) {
      const chip = new Mesh(new BoxGeometry(0.35, 0.12, 0.25), mat)
      chip.position.copy(o.position)
      chip.userData.chip = true
      this.scene.add(chip)
      this.shows.push({ obj: chip, v: new Vector3(Math.cos(i * 0.8) * 4, 4 + (i % 3) * 2, Math.sin(i * 1.3) * 2), spin: new Vector3(i, 5, 3), t: 0 })
    }
  }

  frame(run: Run, dt: number): void {
    this.time += dt
    run.enemies.forEach((e, i) => {
      const o = this.enemies[i]
      if (!o || !e.alive) return
      const box = enemyBox(e)
      if (e.kind === 'crab') {
        // Crabs scuttle sideways: a quick waddle and a little hop in each step.
        o.position.set(e.x, e.y + Math.abs(Math.sin(this.time * 14 + i)) * 0.06, 0.1)
        o.rotation.z = Math.sin(this.time * 14 + i) * 0.08
      } else {
        o.position.set(e.x, box.y + box.h / 2, 0.1)
        // The gull model faces the camera; it turns its head the way it glides.
        o.rotation.y = e.dir * 0.7
        o.rotation.z = Math.sin(this.time * 2.2 + i) * 0.15
      }
    })
    // Shows: squash flat, or fly off and fall into the sea.
    this.shows = this.shows.filter((s) => {
      s.t += dt
      if (s.squash) {
        s.obj.scale.set(1 + s.t * 2, Math.max(0.08, 1 - s.t * 6), 1)
        if (s.t > 0.5) { s.obj.visible = false; return false }
        return true
      }
      s.v.y -= 22 * dt
      s.obj.position.addScaledVector(s.v, dt)
      s.obj.rotation.x += s.spin.x * dt
      s.obj.rotation.y += s.spin.y * dt
      s.obj.rotation.z += s.spin.z * dt
      if (s.obj.position.y < -3) {
        s.obj.visible = false
        if (s.obj.userData.chip) this.scene.remove(s.obj)
        return false
      }
      return true
    })
  }

  /** Shells inside unbroken crates stay hidden. */
  shellVisible(run: Run, index: number): boolean {
    return !shellHidden(run, index)
  }
}
