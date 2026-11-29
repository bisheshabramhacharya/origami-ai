import { describe, expect, it } from 'vitest'
import { DISPLAY_VIEWER, type DisplayMesh, type FoldAction, FoldActionSchema, type FoldState, actionMotion, applyAction, displayMesh, foldSequence } from '../src'

// Turning the model over, as a person does it: the paper lifts a little, turns about its own middle
// and lies down again, showing the viewer a face (not its edge) halfway. Display only.

const sheet = foldSequence({ paper: { widthMm: 100, heightMm: 100 }, steps: [{ step: '1', actions: [] }] }).final
const apply = (before: FoldState, input: unknown) => {
  const action = FoldActionSchema.parse(input) as FoldAction
  const result = applyAction(before, action)
  return { state: result.state, motion: actionMotion(before, result.state, result.kind, { action }) }
}
// A folded model that is not centred on the sheet: the right half folded over to the left.
const half = apply(sheet, { kind: 'valley', line: { through: ['AB', 'CD'] }, moving: 'B' }).state
const turns = {
  'a sheet, turned left to right': apply(sheet, { kind: 'turn-over' }).motion,
  'a sheet, turned top to bottom': apply(sheet, { kind: 'turn-over', axis: 'horizontal' }).motion,
  'a folded model, turned left to right': apply(half, { kind: 'turn-over' }).motion,
  'a folded model, turned top to bottom': apply(half, { kind: 'turn-over', axis: 'horizontal' }).motion,
}

type P = { x: number; y: number; z: number }
const sub = (a: P, b: P) => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z })
const len = (a: P) => Math.hypot(a.x, a.y, a.z)
const dot = (a: P, b: P) => a.x * b.x + a.y * b.y + a.z * b.z
const points = (m: DisplayMesh) => m.faces.flatMap((f) => f.points)
const centreXY = (m: DisplayMesh) => ({ x: (m.box.minX + m.box.maxX) / 2, y: (m.box.minY + m.box.maxY) / 2 })
const times = Array.from({ length: 41 }, (_, i) => i / 40)

function expectSameMesh(a: DisplayMesh, b: DisplayMesh, what: string) {
  expect(a.faces.length, what).toBe(b.faces.length)
  a.faces.forEach((f, i) => f.points.forEach((p, k) => expect(len(sub(p, b.faces[i]!.points[k]!)), what).toBeLessThan(1e-6)))
}

describe('turning over (display only)', () => {
  for (const [name, turn] of Object.entries(turns)) {
    describe(name, () => {
      it('starts and ends exactly at the verified states', () => {
        expectSameMesh(turn.meshAt!(0), displayMesh(turn.stateAt(0)), 't=0')
        expectSameMesh(turn.meshAt!(1), displayMesh(turn.stateAt(1)), 't=1')
      })

      it('turns the paper rigidly: every edge keeps its length on the sheet', () => {
        for (const t of [0.2, 0.5, 0.8]) {
          for (const f of turn.meshAt!(t).faces) {
            for (let k = 0; k < f.flat.length; k += 1) {
              const j = (k + 1) % f.flat.length
              const onSheet = Math.hypot(f.flat[k]!.x - f.flat[j]!.x, f.flat[k]!.y - f.flat[j]!.y)
              expect(Math.abs(len(sub(f.points[k]!, f.points[j]!)) - onSheet), `t=${t}`).toBeLessThan(0.05)
            }
          }
        }
      })

      it('turns about its own middle: the model stays over where it lay', () => {
        const start = centreXY(turn.meshAt!(0))
        for (const t of times) {
          const c = centreXY(turn.meshAt!(t))
          expect(Math.hypot(c.x - start.x, c.y - start.y), `t=${t}`).toBeLessThan(6)
        }
      })

      it('lifts a little and never goes through the table', () => {
        const floor = Math.min(...points(turn.meshAt!(0)).map((p) => p.z))
        let highest = 0
        for (const t of times) {
          const low = Math.min(...points(turn.meshAt!(t)).map((p) => p.z))
          expect(low, `t=${t}`).toBeGreaterThan(floor - 1e-6)
          highest = Math.max(highest, low - floor)
        }
        expect(highest).toBeGreaterThan(1)
        expect(highest).toBeLessThan(10)
      })

      it('halfway, shows the viewer a face of the model, not its edge', () => {
        const mid = turn.meshAt!(0.5)
        // The largest face's normal, against the direction to the viewer.
        const big = mid.faces.reduce((a, b) => (len(sub(b.points[0]!, b.points[2]!)) > len(sub(a.points[0]!, a.points[2]!)) ? b : a))
        expect(Math.abs(dot(big.normal, DISPLAY_VIEWER))).toBeGreaterThan(0.4)
      })

      it('passes its edge quickly', () => {
        const edgeOn = times.filter((t) => {
          const f = turn.meshAt!(t).faces[0]!
          return Math.abs(dot(f.normal, DISPLAY_VIEWER)) < 0.2
        })
        expect(edgeOn.length / times.length).toBeLessThan(0.15)
      })
    })
  }
})
