import { Color, Group, Mesh, MeshStandardMaterial, type Object3D } from 'three'
import { plankUp, raftAt, TUNING, type Run } from '../game/logic/run.ts'
import { at, bake, type Kit } from './coast.ts'

// The parts of the track that do something: rafts and hanging decks, rotten planks, sail drums, sea urchins.
// All from the Blender kit. Reads the run, never changes it.

interface Falling { o: Object3D; v: number; spin: number; t: number }

export class Gadgets {
  private rafts: Group[] = []
  private planks: Group[] = []
  private drums: Mesh[] = []
  private urchins: Mesh[] = []
  private hitT: number[] = []
  private falling = new Map<number, Falling>()
  private mat = new MeshStandardMaterial({ vertexColors: true, roughness: 0.9, envMapIntensity: 0.55 })

  constructor(stage: Object3D, kit: Kit, run: Run) {
    const { level } = run
    const mesh = (pieces: Parameters<typeof bake>[1]) => {
      const m = new Mesh(bake(kit, pieces), this.mat)
      m.castShadow = m.receiveShadow = true
      return m
    }
    for (const r of level.rafts ?? []) {
      const g = new Group()
      const n = Math.max(3, Math.round(r.w / 0.37))
      const bw = r.w / n
      const pieces: Parameters<typeof bake>[1] = []
      for (let i = 0; i < n; i++) {
        const b = 0.95 + ((i * 7) % 5) * 0.05
        pieces.push({ name: 'plank', m: at(bw * (i + 0.5), -0.06, -0.1 + ((i * 3) % 4 - 1.5) * 0.02, [(bw - 0.012) / 0.36, 1, 1]), tint: new Color(b, b, b) })
      }
      for (const z of [0.5, -0.7]) pieces.push({ name: 'beam', m: at(r.w / 2, -0.24, z, [r.w + 0.1, 0.7, 1]) })
      const afloat = r.dy === 0 && r.y < 1.8
      if (afloat) {
        // Lying barrels carry it.
        for (const x of [0.5, r.w - 0.5]) pieces.push({ name: 'barrel', m: at(x, -0.62, -0.62, [0.95, 1.1, 0.95], 0, 0, Math.PI / 2) })
      } else {
        // It hangs on ropes from somewhere above.
        for (const x of [0.16, r.w - 0.16]) for (const z of [0.62, -0.82]) {
          pieces.push({ name: 'post', m: at(x, -0.1, z, [0.17, 16, 0.17]), tint: new Color(2.6, 2.9, 3.0) })
          pieces.push({ name: 'post_rope', m: at(x, -0.3, z, [0.55, 0.7, 0.55]) })
        }
      }
      g.add(mesh(pieces))
      stage.add(g)
      this.rafts.push(g)
    }
    for (const p of level.rotten ?? []) {
      const g = new Group()
      const n = Math.max(2, Math.round(p.w / 0.42))
      const bw = p.w / n
      const pieces: Parameters<typeof bake>[1] = []
      for (let i = 0; i < n; i++) {
        const b = 0.72 + ((i * 5 + Math.round(p.x)) % 4) * 0.09
        pieces.push({
          name: 'plank', tint: new Color(b * 0.95, b * 1.02, b * 0.9),
          m: at(bw * (i + 0.5), -0.06, -0.1 + ((i * 7) % 5 - 2) * 0.05, [(bw - 0.07) / 0.36, 0.85, 0.88], (((i * 3) % 5) - 2) * 0.035, (((i * 11) % 5) - 2) * 0.03),
        })
      }
      pieces.push({ name: 'brace', m: at(p.w / 2, -0.17, 0.35, [p.w * 0.94, 1, 1], 0.03), tint: new Color(0.6, 0.62, 0.55) })
      const m = mesh(pieces)
      m.position.x = -p.w / 2
      g.add(m)
      g.position.set(p.x + p.w / 2, p.y, 0)
      stage.add(g)
      this.planks.push(g)
    }
    for (const d of level.drums ?? []) {
      const m = mesh([{ name: 'drum', m: at(0, 0, 0) }])
      m.position.set(d.x + 0.5, d.y, 0)
      stage.add(m)
      this.drums.push(m)
      this.hitT.push(9)
    }
    for (const u of level.urchins ?? []) {
      const m = mesh([{ name: 'urchin', m: at(0, 0, 0, 1.25) }])
      m.position.set(u.x, u.y, 0.1)
      stage.add(m)
      this.urchins.push(m)
    }
  }

  drum(index: number): void { this.hitT[index] = 0 }
  /** The plank lets go. */
  drop(index: number): void { this.falling.set(index, { o: this.planks[index], v: 0, spin: index % 2 ? 1.6 : -1.3, t: 0 }) }

  reset(): void { this.falling.clear() }

  /** `tick` may lie between two rule ticks, so rafts move as smoothly as Ruffo on them. */
  frame(run: Run, dt: number, time: number, tick: number): void {
    const { level } = run
    this.rafts.forEach((g, i) => {
      const spec = level.rafts![i]
      const p = raftAt(spec, tick)
      g.position.set(p.x, p.y, 0)
      g.rotation.z = Math.sin(time * 1.4 + i) * (spec.dy === 0 && spec.y < 1.8 ? 0.012 : 0.004)
    })
    this.planks.forEach((g, i) => {
      const p = level.rotten![i]
      const wear = run.wear[i]
      const f = this.falling.get(i)
      if (f) {
        f.t += dt
        f.v -= 26 * dt
        g.position.y += f.v * dt
        g.rotation.z += f.spin * dt
        g.rotation.x += f.spin * 0.6 * dt
        if (plankUp(run, i)) this.falling.delete(i)
        else { g.visible = g.position.y > level.waterY - 1; return }
      }
      const shake = wear > 0 && plankUp(run, i) ? wear / TUNING.rotHold : 0
      // It grows back out of nothing in its last quarter second.
      const back = plankUp(run, i) ? 1 : Math.max(0, 1 - (TUNING.rotHold + TUNING.rotBack - wear) / 0.25)
      g.visible = back > 0
      g.scale.setScalar(Math.max(0.01, back))
      g.rotation.set(0, 0, Math.sin(time * 55) * 0.035 * shake)
      g.position.set(p.x + p.w / 2, p.y - shake * 0.07 + Math.sin(time * 70) * 0.012 * shake, 0)
    })
    this.drums.forEach((m, i) => {
      this.hitT[i] += dt
      const t = this.hitT[i]
      const k = t < 0.7 ? Math.exp(-t * 6) * Math.cos(t * 28) * 0.45 : 0
      m.scale.set(1 + k * 0.35, 1 - k, 1 + k * 0.35)
    })
    this.urchins.forEach((m, i) => {
      const s = 1 + Math.sin(time * 2.6 + i * 1.9) * 0.035
      m.scale.set(s, 2 - s, s)
      m.rotation.y = Math.sin(time * 0.7 + i) * 0.35
    })
  }
}

