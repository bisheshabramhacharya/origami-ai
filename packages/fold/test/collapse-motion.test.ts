import { describe, expect, it } from 'vitest'
import { type FoldAction, FoldActionSchema, actionMotion, applyAction, checkNoStretch, foldSequence } from '../src'
import { creases, squareBase } from './fixtures'

describe('the square base collapses rigidly', () => {
  const creased = foldSequence({ paper: { widthMm: 150, heightMm: 150 }, steps: creases }).final
  const input = squareBase.steps[squareBase.steps.length - 1]!.actions.find((a) => a.kind === 'collapse')!
  const action = FoldActionSchema.parse(input) as FoldAction
  const result = applyAction(creased, action)
  const motion = actionMotion(creased, result.state, result.kind, { action })

  it('is the real motion: every face turns rigidly about its creases all the way', () => {
    expect(motion.exact).toBe(true)
    for (const t of [0.2, 0.5, 0.8]) expect(checkNoStretch(motion.stateAt(t)), `t=${t}`).toEqual([])
  })

  it('rises off the table on the way and lands on the engine state', () => {
    const mid = motion.stateAt(0.5)
    const zs = mid.folded.map((p) => p.z)
    expect(Math.max(...zs) - Math.min(...zs)).toBeGreaterThan(30)
    const end = motion.stateAt(1)
    end.folded.forEach((p, i) => expect(Math.hypot(p.x - result.state.folded[i]!.x, p.y - result.state.folded[i]!.y, p.z - result.state.folded[i]!.z)).toBeLessThan(1e-6))
  })
})
