import { describe, expect, it } from 'vitest'
import { type DisplayMesh, displayMesh } from '@origami/fold'
import { ModelSchema, SEED_MODELS, foldModel, getModel, presentFinished } from '../src'

const crane = getModel('origami-crane')!
const dart = getModel('paper-plane-dart', SEED_MODELS)!
const finalOf = (model: typeof crane) => {
  const result = foldModel(model)!
  if (!result.ok) throw new Error(result.issue.message)
  return result.final
}
type P = { x: number; y: number; z: number }
const dist = (a: P, b: P) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)
/** Where a point of the sheet is in a mesh. */
const at = (mesh: DisplayMesh, x: number, y: number) => {
  for (const f of mesh.faces) {
    const k = f.flat.findIndex((p) => Math.hypot(p.x - x, p.y - y) < 1e-6)
    if (k >= 0) return f.points[k]!
  }
  throw new Error(`No point at (${x}, ${y})`)
}
const lengths = (mesh: DisplayMesh) => [
  ...mesh.faces.flatMap((f) => f.points.flatMap((p, k) => f.points.slice(k + 1).map((q) => dist(p, q)))),
  ...mesh.edges.map((e) => dist(e.from, e.to)),
]

describe('the finished model, shown upright', () => {
  for (const model of [crane, dart]) {
    it(`${model.id}: the turn is rigid, and the box is the new one`, () => {
      const mesh = displayMesh(finalOf(model))
      const shown = presentFinished(mesh, model)
      const before = lengths(mesh)
      const after = lengths(shown)
      expect(after.length).toBe(before.length)
      expect(Math.max(...after.map((l, i) => Math.abs(l - before[i]!)))).toBeLessThan(1e-9)
      shown.faces.forEach((f, i) => {
        expect(f.index).toBe(mesh.faces[i]!.index)
        expect(f.layer).toBe(mesh.faces[i]!.layer)
        expect(f.flat).toEqual(mesh.faces[i]!.flat)
        // The normal turns with the face.
        expect(Math.abs((f.normal.x * (f.points[1]!.x - f.points[0]!.x) + f.normal.y * (f.points[1]!.y - f.points[0]!.y) + f.normal.z * (f.points[1]!.z - f.points[0]!.z)))).toBeLessThan(1e-9)
      })
      const all = shown.faces.flatMap((f) => f.points)
      expect(shown.box.minZ).toBeCloseTo(0, 9)
      expect(shown.box.maxZ).toBeCloseTo(Math.max(...all.map((p) => p.z)), 9)
      expect(shown.box.minX).toBeCloseTo(Math.min(...all.map((p) => p.x)), 9)
      // Front to back is x, side to side is y, and height is z: the Model's finished size.
      const bare = presentFinished(displayMesh(finalOf(model), { layerGapMm: 0 }), model).box
      expect(bare.maxX - bare.minX).toBeCloseTo(model.finishedSize!.lengthMm, 2)
      expect(bare.maxY - bare.minY).toBeCloseTo(model.finishedSize!.widthMm, 2)
      expect(bare.maxZ - bare.minZ).toBeCloseTo(model.finishedSize!.heightMm, 2)
    })
  }

  // Without the layer gap, so points are where the paper is.
  const bare = (model: typeof crane) => presentFinished(displayMesh(finalOf(model), { layerGapMm: 0 }), model)

  it('the crane stands on its body: neck and tail up, head forward, wings level', () => {
    const shown = bare(crane)
    const neck = at(shown, 0, 0) // D, the head
    const tail = at(shown, 150, 150) // B
    const body = at(shown, 75, 75) // O, top of the body between the wings
    const bottom = at(shown, 75, 150) // AB, the bottom of the body
    const centre = { x: (body.x + bottom.x) / 2, y: (body.y + bottom.y) / 2, z: (body.z + bottom.z) / 2 }
    expect(neck.z).toBeGreaterThan(centre.z + 5)
    expect(tail.z).toBeGreaterThan(centre.z + 5)
    expect(neck.x).toBeGreaterThan(tail.x)
    const left = at(shown, 0, 150) // A
    const right = at(shown, 150, 0) // C
    expect(Math.abs(left.z - right.z)).toBeLessThan(1)
    expect(Math.abs(left.y - right.y)).toBeGreaterThan(80)
  })

  it('the dart flies: nose forward, wings level and above the keel', () => {
    const shown = bare(dart)
    const nose = at(shown, 107.95, 279.4) // AB
    expect(nose.x).toBeCloseTo(shown.box.maxX, 3)
    const left = at(shown, 0, 0) // D
    const right = at(shown, 215.9, 0) // C
    expect(Math.abs(left.z - right.z)).toBeLessThan(1)
    const keel = at(shown, 107.95, 0) // CD, the tail end of the centre fold
    expect(left.z).toBeGreaterThan(keel.z + 20)
  })

  it('without display data the mesh is shown as it is; the data must give two directions that are not parallel', () => {
    const mesh = displayMesh(finalOf(crane))
    const { display: _, ...rest } = crane
    expect(presentFinished(mesh, rest as typeof crane)).toEqual(mesh)
    expect(crane.display?.finished).toBeDefined()
    expect(dart.display?.finished).toBeDefined()
    const bad = { ...crane, display: { finished: { up: [0, 1, 0], forward: [0, 2, 0] } } }
    expect(ModelSchema.safeParse(bad).success).toBe(false)
    expect(ModelSchema.safeParse({ ...crane, display: { finished: { up: [0, 0, 0], forward: [1, 0, 0] } } }).success).toBe(false)
  })
})
