import { describe, expect, it } from 'vitest'
import { type DisplayMesh, type FoldAction, FoldActionSchema, type FoldState, actionMotion, applyAction, displayMesh, foldSequence } from '../src'

const sheet = foldSequence({ paper: { widthMm: 100, heightMm: 100 }, steps: [{ step: '1', actions: [] }] }).final
const motionOf = (before: FoldState, input: unknown) => {
  const action = FoldActionSchema.parse(input) as FoldAction
  const result = applyAction(before, action)
  return actionMotion(before, result.state, result.kind, { action })
}
const sub = (a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }) => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z })
const len = (a: { x: number; y: number; z: number }) => Math.hypot(a.x, a.y, a.z)
const angleDeg = (a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }) =>
  (Math.acos(Math.min(1, Math.max(-1, (a.x * b.x + a.y * b.y + a.z * b.z) / (len(a) * len(b))))) * 180) / Math.PI

function expectSameMesh(a: DisplayMesh, b: DisplayMesh, what = '') {
  expect(a.faces.length, what).toBe(b.faces.length)
  a.faces.forEach((f, i) => {
    const g = b.faces[i]!
    expect(f.index, what).toBe(g.index)
    expect(f.layer, what).toBe(g.layer)
    expect(len(sub(f.normal, g.normal)), what).toBeLessThan(1e-6)
    f.points.forEach((p, k) => expect(len(sub(p, g.points[k]!)), what).toBeLessThan(1e-6))
    f.flat.forEach((p, k) => expect(Math.hypot(p.x - g.flat[k]!.x, p.y - g.flat[k]!.y), what).toBeLessThan(1e-6))
  })
  expect(a.edges.length, what).toBe(b.edges.length)
  a.edges.forEach((e, i) => {
    expect(e.kind, what).toBe(b.edges[i]!.kind)
    expect(len(sub(e.from, b.edges[i]!.from)) + len(sub(e.to, b.edges[i]!.to)), what).toBeLessThan(1e-6)
  })
}

describe('bending paper on the way (display only)', () => {
  // Fold the right half over to the left: the hinge is the line x = 50.
  const fold = motionOf(sheet, { kind: 'valley', line: { through: ['AB', 'CD'] }, moving: 'B' })

  it('starts and ends at the display mesh of the verified states', () => {
    expectSameMesh(fold.meshAt!(0), displayMesh(fold.stateAt(0)), 't=0')
    expectSameMesh(fold.meshAt!(1), displayMesh(fold.stateAt(1)), 't=1')
  })

  it('cuts the moving half into strips along the hinge and leaves the half that stays as it is', () => {
    const mesh = fold.meshAt!(0.5)
    const rigid = displayMesh(fold.stateAt(0.5))
    expect(mesh.faces.length).toBeGreaterThan(rigid.faces.length + 4)
    const still = rigid.faces.find((f) => f.flat.every((p) => p.x <= 50 + 1e-9))!
    const kept = mesh.faces.filter((f) => f.index === still.index)
    expect(kept).toHaveLength(1)
    kept[0]!.points.forEach((p, k) => expect(len(sub(p, still.points[k]!))).toBeLessThan(1e-9))
    // Every strip edge runs along the hinge (constant x on the sheet) or along an edge of the sheet.
    for (const f of mesh.faces.filter((g) => g.index !== still.index)) {
      for (let k = 0; k < f.flat.length; k += 1) {
        const p = f.flat[k]!
        const q = f.flat[(k + 1) % f.flat.length]!
        const alongHinge = Math.abs(p.x - q.x) < 1e-9
        const alongSheet = Math.abs(p.y - q.y) < 1e-9 && (Math.abs(p.y) < 1e-9 || Math.abs(p.y - 100) < 1e-9)
        expect(alongHinge || alongSheet).toBe(true)
      }
    }
  })

  it('bends without stretching: every strip keeps the lengths it has on the sheet', () => {
    for (const t of [0.25, 0.5, 0.75]) {
      for (const f of fold.meshAt!(t).faces) {
        for (let k = 0; k < f.flat.length; k += 1) {
          const j = (k + 1) % f.flat.length
          const onSheet = Math.hypot(f.flat[k]!.x - f.flat[j]!.x, f.flat[k]!.y - f.flat[j]!.y)
          expect(Math.abs(len(sub(f.points[k]!, f.points[j]!)) - onSheet), `${t}`).toBeLessThan(1e-2)
        }
      }
    }
  })

  it('halfway, the far edge lags about 15° behind the near edge, and the lag is gone at the ends', () => {
    const tilt = (t: number) => {
      const strips = fold.meshAt!(t).faces.filter((f) => f.flat.some((p) => p.x > 50 + 1e-9))
      const near = strips.find((f) => f.flat.some((p) => Math.abs(p.x - 50) < 1e-9))!
      const far = strips.find((f) => f.flat.some((p) => Math.abs(p.x - 100) < 1e-9))!
      return angleDeg(near.normal, far.normal)
    }
    expect(tilt(0.5)).toBeGreaterThan(10)
    expect(tilt(0.5)).toBeLessThan(16)
    expect(tilt(0.05)).toBeLessThan(tilt(0.5) / 3)
    // The far edge is behind: halfway the near strip stands at 90°, the far one leans back toward the table it left.
    const far = fold.meshAt!(0.5).faces.filter((f) => f.flat.some((p) => Math.abs(p.x - 100) < 1e-9))[0]!
    const tip = far.points[far.flat.findIndex((p) => Math.abs(p.x - 100) < 1e-9)]!
    expect(tip.x).toBeGreaterThan(50 + 1)
  })

  it('turning over has no hinge: the paper is not cut into strips (see turn-over-motion.test.ts)', () => {
    const turn = motionOf(sheet, { kind: 'turn-over' })
    expect(turn.meshAt!(0.4).faces).toHaveLength(displayMesh(turn.stateAt(0.4)).faces.length)
  })
})
