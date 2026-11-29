import { describe, expect, it } from 'vitest'
import { type DisplayMesh, type FoldAction, FoldActionSchema, actionMotion, applyAction, displayMesh, foldSequence } from '../src'
import { foldedPositionOf } from '../src/state'
import { birdBase, neckAndTail, thin, withSteps } from './fixtures'

/** Where a point of the flat sheet is drawn in a mesh. */
function drawnAt(mesh: DisplayMesh, p: { x: number; y: number }) {
  for (const f of mesh.faces) {
    const i = f.flat.findIndex((q) => Math.hypot(q.x - p.x, q.y - p.y) < 1e-6)
    if (i >= 0) return f.points[i]!
  }
  throw new Error('not drawn')
}

describe('a reverse fold moves in the plane of the model (display only)', () => {
  const step11 = foldSequence(withSteps(...birdBase, thin)).final
  const action = FoldActionSchema.parse(neckAndTail().actions[0]) as FoldAction
  const result = applyAction(step11, action)
  const motion = actionMotion(step11, result.state, result.kind, { action })
  const D = step11.points['D']!
  const pivot = foldedPositionOf(step11, step11.points['DA']!)!
  const length = Math.hypot(foldedPositionOf(step11, D)!.x - pivot.x, foldedPositionOf(step11, D)!.y - pivot.y)

  it('starts and ends on the engine states', () => {
    for (const t of [0, 1]) {
      const a = motion.meshAt!(t)
      const b = displayMesh(motion.stateAt(t))
      expect(a.faces.length).toBe(b.faces.length)
      a.faces.forEach((f, i) => f.points.forEach((p, k) => expect(Math.hypot(p.x - b.faces[i]!.points[k]!.x, p.y - b.faces[i]!.points[k]!.y, p.z - b.faces[i]!.points[k]!.z)).toBeLessThan(1e-6)))
    }
  })

  it('the point stays near the table and swings round the pivot: it does not stand up like a hinge or pass through the pivot', () => {
    let last = -Infinity
    const start = Math.atan2(foldedPositionOf(step11, D)!.y - pivot.y, foldedPositionOf(step11, D)!.x - pivot.x)
    for (const t of [0.2, 0.35, 0.5, 0.65, 0.8]) {
      const mesh = motion.meshAt!(t)
      const zs = mesh.faces.flatMap((f) => f.points.map((p) => Math.abs(p.z)))
      expect(Math.max(...zs), `t=${t}`).toBeLessThan(0.12 * length)
      const tip = drawnAt(mesh, D)
      const r = Math.hypot(tip.x - pivot.x, tip.y - pivot.y)
      expect(r, `t=${t}`).toBeGreaterThan(0.85 * length)
      // The angle turned so far grows all the way (the neck goes up the short way, outside the body).
      let turned = Math.atan2(tip.y - pivot.y, tip.x - pivot.x) - start
      turned = Math.abs(Math.atan2(Math.sin(turned), Math.cos(turned)))
      expect(turned, `t=${t}`).toBeGreaterThan(last)
      last = turned
    }
  })
})
