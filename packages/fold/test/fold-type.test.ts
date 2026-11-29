import { describe, expect, it } from 'vitest'
import { type FoldAction, FoldActionSchema, type FoldState, actionMotion, applyAction, foldSequence, foldTypeOf } from '../src'
import { birdBase, neckAndTail, squareBase, thin, withSteps } from './fixtures'

const motionOf = (before: FoldState, input: unknown) => {
  const action = FoldActionSchema.parse(input) as FoldAction
  const result = applyAction(before, action)
  return actionMotion(before, result.state, result.kind, { action })
}

describe('the fold type of a motion', () => {
  const sheet = foldSequence({ paper: { widthMm: 100, heightMm: 100 }, steps: [{ step: '1', actions: [] }] }).final

  it('a valley or mountain fold has its own type; turning over is "turn" and rotating is "rotate"', () => {
    expect(motionOf(sheet, { kind: 'valley', line: { bring: 'A', to: 'C' } }).foldType).toBe('valley')
    expect(motionOf(sheet, { kind: 'mountain', line: { bring: 'A', to: 'C' } }).foldType).toBe('mountain')
    expect(motionOf(sheet, { kind: 'turn-over' }).foldType).toBe('turn')
    expect(motionOf(sheet, { kind: 'rotate', degrees: 90 }).foldType).toBe('rotate')
  })

  it('an unfold has none, and a motion made without its action has none', () => {
    const folded = applyAction(sheet, FoldActionSchema.parse({ kind: 'valley', name: 'd', line: { bring: 'A', to: 'C' } }) as FoldAction).state
    expect(motionOf(folded, { kind: 'unfold', creases: ['d'] }).foldType).toBeUndefined()
    const after = applyAction(sheet, { kind: 'turn-over', axis: 'vertical' }).state
    expect(actionMotion(sheet, after, 'turn-over').foldType).toBeUndefined()
  })

  it('a compound fold takes the type of its first folded crease: the square base collapse is a valley', () => {
    const run = foldSequence(squareBase)
    const step = run.steps.at(-1)!
    const before = run.steps.at(-2)!.state
    const collapse = squareBase.steps.at(-1)!.actions[0]!
    const motion = actionMotion(before, step.actionStates[0]!, 'collapse', { action: FoldActionSchema.parse(collapse) as FoldAction })
    expect(motion.foldType).toBe('valley')
  })

  it('an inside reverse fold is a valley and an outside reverse fold is a mountain', () => {
    const body = foldSequence(withSteps(...birdBase, thin)).final
    expect(motionOf(body, neckAndTail('inside-reverse').actions[0]!).foldType).toBe('valley')
    expect(foldTypeOf(FoldActionSchema.parse(neckAndTail('outside-reverse').actions[0]!))).toBe('mountain')
  })
})
