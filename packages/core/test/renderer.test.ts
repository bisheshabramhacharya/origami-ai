import { describe, expect, it } from 'vitest'
import { getModel, stepPlayback, SEED_MODELS } from '../src'

const crane = getModel('origami-crane')!
const dart = getModel('paper-plane-dart', SEED_MODELS)!
const typesOf = (model: typeof crane, stepId: string) => stepPlayback(model, stepId)!.motions.map((m) => m.foldType)

describe('what the renderer reads from a Step playback', () => {
  it('each motion carries the type of fold its action makes', () => {
    expect(typesOf(crane, 'crane-2')).toEqual(['valley', undefined])
    expect(typesOf(crane, 'crane-4')).toEqual(['turn', 'valley', undefined, 'valley', undefined])
    // The square base: the collapse's first folded crease (d2) is a valley; then the model turns.
    expect(typesOf(crane, 'crane-5')).toEqual(['valley', 'rotate'])
    expect(typesOf(crane, 'crane-9')).toEqual(['valley'])
    expect(typesOf(crane, 'crane-12')).toEqual(['valley', 'valley'])
    expect(typesOf(crane, 'crane-13')).toEqual(['valley', 'valley', 'turn', 'valley', 'turn', undefined])
    expect(typesOf(dart, 'dart-4')).toEqual(['mountain'])
  })
})
