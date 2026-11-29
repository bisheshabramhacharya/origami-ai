import { describe, expect, it } from 'vitest'
import { type DisplayMesh, displayMesh, stackAt } from '@origami/fold'
import { foldedStateForStep, getModel, stepPlayback, SEED_MODELS } from '../src'

const crane = getModel('origami-crane')!
const dart = getModel('paper-plane-dart', SEED_MODELS)!
const len = (a: { x: number; y: number; z: number }) => Math.hypot(a.x, a.y, a.z)
const gap = (a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)
const area = (poly: Array<{ x: number; y: number }>) =>
  Math.abs(poly.reduce((s, p, i) => s + p.x * poly[(i + 1) % poly.length]!.y - poly[(i + 1) % poly.length]!.x * p.y, 0)) / 2
const numbers = (mesh: DisplayMesh) => [
  ...mesh.faces.flatMap((f) => [...f.points.flatMap((p) => [p.x, p.y, p.z]), ...f.flat.flatMap((p) => [p.x, p.y]), f.normal.x, f.normal.y, f.normal.z, f.layer]),
  ...mesh.edges.flatMap((e) => [e.from.x, e.from.y, e.from.z, e.to.x, e.to.y, e.to.z]),
  ...Object.values(mesh.box),
]
function expectSameMesh(a: DisplayMesh, b: DisplayMesh, what: string) {
  expect(a.faces.length, what).toBe(b.faces.length)
  expect(a.edges.length, what).toBe(b.edges.length)
  const x = numbers(a)
  const y = numbers(b)
  expect(x.length, what).toBe(y.length)
  expect(Math.max(...x.map((v, i) => Math.abs(v - y[i]!))), what).toBeLessThan(1e-6)
}
const typesOf = (model: typeof crane, stepId: string) => stepPlayback(model, stepId)!.motions.map((m) => m.foldType)

describe('what the renderer reads from a Step playback', () => {
  it('each motion carries the type of fold its action makes', () => {
    expect(typesOf(crane, 'crane-2')).toEqual(['valley', undefined])
    expect(typesOf(crane, 'crane-5')).toEqual(['turn', 'valley', undefined])
    expect(typesOf(crane, 'crane-8')).toEqual(['valley', 'valley'])
    // The square base: the collapse's first folded crease (d2) is a valley; then the model turns.
    expect(typesOf(crane, 'crane-7')).toEqual(['valley', 'rotate'])
    expect(typesOf(crane, 'crane-11')).toEqual(['valley'])
    expect(typesOf(crane, 'crane-16')).toEqual(['valley', 'valley'])
    expect(typesOf(crane, 'crane-17')).toEqual(['valley'])
    expect(typesOf(crane, 'crane-18')).toEqual(['valley'])
    expect(typesOf(crane, 'crane-19')).toEqual(['turn', 'valley'])
    expect(typesOf(crane, 'crane-20')).toEqual(['turn', undefined])
    expect(typesOf(dart, 'dart-4')).toEqual(['mountain'])
  })

  it('each face of the display mesh has its layer: in the bird base a face on top has a higher layer than the faces under it', () => {
    const birdBase = foldedStateForStep(crane, 'crane-13')!
    const mesh = displayMesh(birdBase)
    let stacks = 0
    for (const face of mesh.faces) {
      const n = face.points.length
      const at = { x: face.points.reduce((s, p) => s + p.x, 0) / n, y: face.points.reduce((s, p) => s + p.y, 0) / n }
      const stack = stackAt(birdBase, at)
      if (stack.length < 2) continue
      stacks += 1
      const layers = stack.map((f) => mesh.faces[f]!.layer)
      for (let i = 1; i < layers.length; i += 1) expect(layers[i - 1]!, `stack ${stack.join(',')}`).toBeGreaterThan(layers[i]!)
    }
    expect(stacks).toBeGreaterThan(5)
    // The lowest layer is 0.
    expect(Math.min(...mesh.faces.map((f) => f.layer))).toBe(0)
  })

  it('every crane and dart motion has a bending mesh that starts and ends at the verified states and keeps the sheet', () => {
    for (const model of [crane, dart]) {
      for (const step of model.foldSequence!.steps) {
        stepPlayback(model, step.step)!.motions.forEach((motion, i) => {
          const what = `${step.step} ${i + 1} ${motion.kind}`
          expect(motion.meshAt, what).toBeDefined()
          expectSameMesh(motion.meshAt!(0), displayMesh(motion.stateAt(0)), `${what} t=0`)
          expectSameMesh(motion.meshAt!(1), displayMesh(motion.stateAt(1)), `${what} t=1`)
          for (const t of [0.3, 0.5]) {
            const mesh = motion.meshAt!(t)
            const plain = displayMesh(motion.stateAt(t))
            expect(numbers(mesh).every(Number.isFinite), `${what} t=${t}`).toBe(true)
            expect(mesh.faces.length, `${what} t=${t}`).toBeGreaterThanOrEqual(plain.faces.length)
            // The strips of each face cover exactly that face on the sheet, at its layer.
            plain.faces.forEach((face) => {
              const parts = mesh.faces.filter((f) => f.index === face.index)
              expect(Math.abs(parts.reduce((s, f) => s + area(f.flat), 0) - area(face.flat)), `${what} face ${face.index}`).toBeLessThan(1e-6)
              for (const part of parts) {
                expect(part.layer, what).toBe(face.layer)
                // (The plain blend can squash a face to a line, which has no normal; a strip always has one.)
                if (len(face.normal) > 0.5) expect(len(part.normal), `${what} face ${face.index} t=${t}`).toBeCloseTo(1, 9)
              }
            })
          }
        })
      }
    }
  })

  it('an approximate crane fold bends and swings about its hinge instead of sliding through it', () => {
    for (const [stepId, kind] of [['crane-13', 'petal']] as const) {
      const motion = stepPlayback(crane, stepId)!.motions.find((m) => m.kind === kind)!
      expect(motion.exact).toBe(false)
      const mid = motion.meshAt!(0.5)
      const rigid = displayMesh(motion.stateAt(0.5))
      expect(mid.faces.length, stepId).toBeGreaterThan(rigid.faces.length)
      // The blend keeps the flap flat on the table halfway; the swing lifts it toward the viewer.
      expect(rigid.box.maxZ, stepId).toBeLessThan(5)
      expect(mid.box.maxZ, stepId).toBeGreaterThan(20)
      // Faces that do not move are drawn as they are.
      const moved = new Set(mid.faces.filter((f) => !rigid.faces.some((g) => g.index === f.index && g.points.length === f.points.length && g.points.every((p, k) => gap(p, f.points[k]!) < 1e-9))).map((f) => f.index))
      expect(moved.size, stepId).toBeLessThan(rigid.faces.length / 2)
    }
  })

  it('a reverse fold swings round in the plane of the model: the neck stays near the table', () => {
    const motion = stepPlayback(crane, 'crane-16')!.motions.find((m) => m.kind === 'inside-reverse')!
    expect(motion.exact).toBe(false)
    for (const t of [0.25, 0.5, 0.75]) {
      const mid = motion.meshAt!(t)
      expect(mid.faces.length).toBe(displayMesh(motion.stateAt(t)).faces.length)
      // 75 mm long, opening only a little on the way.
      expect(mid.box.maxZ - mid.box.minZ, `t=${t}`).toBeLessThan(8)
      expect(mid.box.maxX - mid.box.minX, `t=${t}`).toBeGreaterThan(60)
    }
  })
})
