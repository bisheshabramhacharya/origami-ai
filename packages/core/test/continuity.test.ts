import { describe, expect, it } from 'vitest'
import { type ActionMotion, type DisplayMesh, displayMesh } from '@origami/fold'
import { SEED_MODELS, getModel, stepPlayback } from '../src'

/**
 * Picture check without pictures: the paper a person sees when a move starts must be the paper
 * they saw when the move before it ended. Seen from straight above, each sample point shows the
 * top face there, and that face shows its coloured side (+1) or its white side (-1).
 */

type Seen = number[]

const meshAt = (m: ActionMotion, t: number): DisplayMesh => (m.meshAt ? m.meshAt(t) : displayMesh(m.stateAt(t)))

/** Signed distance from (x, y) to the edges of a polygon (positive inside, for either winding). */
function inside(poly: Array<{ x: number; y: number }>, x: number, y: number): number {
  let area = 0
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i]!
    const b = poly[(i + 1) % poly.length]!
    area += a.x * b.y - b.x * a.y
  }
  const s = area >= 0 ? 1 : -1
  let worst = Infinity
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i]!
    const b = poly[(i + 1) % poly.length]!
    const l = Math.hypot(b.x - a.x, b.y - a.y)
    if (l < 1e-9) continue
    worst = Math.min(worst, (s * ((b.x - a.x) * (y - a.y) - (b.y - a.y) * (x - a.x))) / l)
  }
  return worst
}

/** What the viewer sees from above at each sample point: 0 for no paper, NaN where it is too close to an edge to tell. */
function seen(mesh: DisplayMesh, points: Array<[number, number]>): Seen {
  return points.map(([x, y]) => {
    let best = -Infinity
    let side = 0
    let margin = Infinity
    for (const f of mesh.faces) {
      if (Math.abs(f.normal.z) < 0.2) continue
      const d = inside(f.points, x, y)
      if (d < -0.4) continue
      const p = f.points[0]!
      const z = p.z - (f.normal.x * (x - p.x) + f.normal.y * (y - p.y)) / f.normal.z
      if (z > best) {
        best = z
        side = f.normal.z >= 0 ? 1 : -1
        margin = d
      }
    }
    return Math.abs(margin) < 0.4 ? NaN : side
  })
}

function grid(a: DisplayMesh, b: DisplayMesh, n = 48): Array<[number, number]> {
  const minX = Math.min(a.box.minX, b.box.minX)
  const maxX = Math.max(a.box.maxX, b.box.maxX)
  const minY = Math.min(a.box.minY, b.box.minY)
  const maxY = Math.max(a.box.maxY, b.box.maxY)
  const out: Array<[number, number]> = []
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) out.push([minX + ((i + 0.5) * (maxX - minX)) / n, minY + ((j + 0.5) * (maxY - minY)) / n])
  return out
}

/** The share of sample points that look different in the two meshes. */
function difference(a: DisplayMesh, b: DisplayMesh): number {
  const points = grid(a, b)
  const sa = seen(a, points)
  const sb = seen(b, points)
  let counted = 0
  let differ = 0
  sa.forEach((v, i) => {
    const w = sb[i]!
    if (Number.isNaN(v) || Number.isNaN(w)) return
    counted++
    if (v !== w) differ++
  })
  return differ / Math.max(1, counted)
}

/** Every boundary between two moves of a Model: the end of one and the start of the next. */
function boundaries(modelId: string) {
  const model = getModel(modelId, SEED_MODELS)!
  const out: Array<{ name: string; end: DisplayMesh; start: DisplayMesh }> = []
  let previous: { name: string; mesh: DisplayMesh } | null = null
  for (const step of model.steps) {
    const pb = stepPlayback(model, step.id)!
    if (pb.motions.length === 0) {
      const mesh = displayMesh(pb.after)
      if (previous) out.push({ name: `${previous.name} -> ${step.id}`, end: previous.mesh, start: mesh })
      previous = { name: step.id, mesh }
      continue
    }
    pb.motions.forEach((m, i) => {
      const name = `${step.id} move ${i + 1} (${m.kind})`
      if (previous) out.push({ name: `${previous.name} -> ${name}`, end: previous.mesh, start: meshAt(m, 0) })
      previous = { name, mesh: meshAt(m, 1) }
    })
  }
  return out
}

describe('the first frame of every move is the last frame of the move before', () => {
  for (const id of ['origami-crane', 'paper-plane-dart']) {
    it(`${id}: the same side of the paper shows at every point`, () => {
      const bad = boundaries(id)
        .map((b) => ({ name: b.name, diff: difference(b.end, b.start) }))
        .filter((b) => b.diff > 0.004)
      expect(bad).toEqual([])
    })
  }

  it('the check sees a real difference: a turned-over sheet is not the sheet', () => {
    const crane = getModel('origami-crane')!
    const turn = stepPlayback(crane, 'crane-5')!.motions.find((m) => m.kind === 'turn-over')!
    expect(difference(meshAt(turn, 0), meshAt(turn, 1))).toBeGreaterThan(0.5)
  })
})
