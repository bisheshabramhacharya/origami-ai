import { describe, expect, it } from 'vitest'
import { type FoldAction, FoldActionSchema, type FoldState, actionMotion, applyAction, faceLevels, foldSequence } from '../src'

const sheet = foldSequence({ paper: { widthMm: 100, heightMm: 100 }, steps: [{ step: '1', actions: [] }] }).final
const apply = (before: FoldState, input: unknown) => {
  const action = FoldActionSchema.parse(input) as FoldAction
  const result = applyAction(before, action)
  return { after: result.state, motion: actionMotion(before, result.state, result.kind, { action }) }
}

describe('a move starts with the layer order and sides of the paper before it', () => {
  // Fold in half (right over left), then fold the top layer back out: it starts on top, white side up.
  const half = apply(sheet, { kind: 'valley', line: { through: ['AB', 'CD'] }, moving: 'B' }).after

  it('a turn-over starts with the coloured side up, as the sheet was', () => {
    const { motion } = apply(sheet, { kind: 'turn-over' })
    expect(motion.stateAt(0).faceSides.every((s) => s === 1)).toBe(true)
    expect(motion.stateAt(1).faceSides.every((s) => s === -1)).toBe(true)
  })

  it('a turn-over of a folded sheet starts with the layer that was on top still on top', () => {
    const { motion } = apply(half, { kind: 'turn-over' })
    const start = motion.stateAt(0)
    const levels = faceLevels(start)
    // The flap folded over lies on top before the turn: its faces show white (-1) and sit highest.
    const top = levels.indexOf(Math.max(...levels))
    expect(start.faceSides[top]).toBe(-1)
    // That is the flap's face, which ends at the bottom: the sheet folded in half is white outside.
    const end = motion.stateAt(1)
    const endLevels = faceLevels(end)
    expect(endLevels[top]).toBe(0)
    expect(end.faceSides[endLevels.indexOf(Math.max(...endLevels))]).toBe(-1)
  })

  it('an unfold starts with the folded flap on top, as it lay', () => {
    const { motion } = apply(half, { kind: 'unfold', last: 1 })
    const start = motion.stateAt(0)
    const levels = faceLevels(start)
    const top = levels.indexOf(Math.max(...levels))
    expect(levels[top]).toBeGreaterThan(0)
    expect(start.faceSides[top]).toBe(-1)
  })
})
