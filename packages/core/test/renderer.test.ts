import { describe, expect, it } from 'vitest'
import { displayMesh, stackAt } from '@origami/fold'
import { foldedStateForStep, getModel, stepPlayback, SEED_MODELS } from '../src'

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

  it('each face of the display mesh has its layer: in the bird base a face on top has a higher layer than the faces under it', () => {
    const birdBase = foldedStateForStep(crane, 'crane-10')!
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
})
