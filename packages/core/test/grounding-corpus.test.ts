import { describe, expect, it } from 'vitest'
import {
  type Operation,
  type TutorProvider,
  HeuristicTutor,
  OPERATIONS,
  OPERATION_LABELS,
  checkGrounding,
  explainStep,
  extractOperations,
  getModel,
} from '../src'

const heart = getModel('origami-heart')!

// Label each sentence independently of the matcher. A different violation in the
// same sentence must not hide a missed Operation.
const unsupported: [Operation, string][] = [
  ['squash-fold', 'Squash both pockets down along the line.'],
  ['squash-fold', 'Gently squash each flap flat.'],
  ['squash-fold', 'Try squash-folding your top corner.'],
  ['petal-fold', 'Use a petal‑fold to lift the loose point.'],
  ['crimp-fold', 'Put a crimp fold near the tip.'],
  ['crimp-fold', 'Crimp each wing where it meets the body.'],
  ['pleat-fold', 'Pleat both long edges.'],
  ['mountain-fold', 'Mountain–fold this edge away from you.'],
  ['mountain-fold', 'The two mountain   folds should line up.'],
  ['rabbit-ear-fold', 'Make a rabbit‐ear fold on the left.'],
  ['rotate', 'Rotate your square a quarter turn clockwise.'],
  ['roll', 'Roll the loose end around a pencil.'],
  ['curl', 'Curl both corners towards you.'],
  ['cut', 'Start by snipping off the tip.'],
  ['punch', 'Punching a hole in each tab makes joining easier.'],
  ['print', 'Print a copy of the outline before you begin.'],
  ['glue', 'Glue the tips together.'],
  ['tape', 'Secure the seam with tape.'],

  // Second set, evaluated after the detectors were written.
  ['rotate', 'With the point away from you, rotate 90 degrees.'],
  ['cut', 'A pair of small snips will free the corners.'],
  ['crimp-fold', 'Use two crimp folds to make a step.'],
  ['rabbit-ear-fold', 'Make one rabbit‑ear just above the midpoint.'],
  ['squash-fold', 'Finish by squashing those two loose ends.'],
  ['curl', 'Start curling the tip back over your thumb.'],
  ['petal-fold', 'Try petal-folding the flap on the right.'],
  ['flip', 'Flip your square onto its other side.'],
  ['roll', 'Now roll one edge towards the centre.'],
  ['punch', 'A punched hole belongs at the top.'],
  ['print', 'Print both sheets at actual size.'],
  ['pleat-fold', 'The top half should be pleated.'],
]

const legitimate = [
  'Valley fold the top corner and press it flat.',
  'Press gently so the corners do not look curled.',
  'Each petal should look like a heart.',
  'Keep the printed side facing you.',
  'Use ordinary printer paper.',
  'The loose edge flips up as the sides meet.',
  'There is a slight curl along the edge.',
  'Your paper should hold its shape.',
  'The two points look like mountain peaks.',
  'The left point should mirror the right one.',
  'Unfold it and check the centre crease.',
  'Keep the shape of the heart symmetrical.',

  // Matching controls for the second set.
  'The left side is a mirror image of the right.',
  'Rest your hand on the paper.',
  'See how the corners meet?',
  'Continue along the valley fold.',
  'Fold each corner to the centre.',
  'The paper has a slight curl.',
  'Keep the printed pattern outside.',
  'It looks like two petals next to each other.',
  'The crease you just made is the hinge.',
  'There is no need to force the edges.',
  'Point the sharp end at your chest.',
  'The shape now looks like a kite.',
]

describe('Grounding on Tutor sentences', () => {
  it('reports missed Operations and false positives separately', () => {
    const misses = unsupported.filter(([operation, text]) =>
      !checkGrounding(text, heart).violations.some((v) => v.operation === operation),
    )
    const falsePositives = legitimate.filter((text) => !checkGrounding(text, heart).ok)
    expect({ misses, falsePositives }).toEqual({ misses: [], falsePositives: [] })
  })

  it('recognises each declared Operation in an instruction', () => {
    for (const op of OPERATIONS) {
      const text = `${OPERATION_LABELS[op]} the paper`
      expect(extractOperations(text).map((match) => match.operation), text).toContain(op)
    }
  })

  it('reports an invented Operation and replaces the offending reply', async () => {
    const provider: TutorProvider = {
      name: 'llm',
      async explain({ model, step, level }) {
        return { modelId: model.id, stepId: step.id, level, text: 'Curl each tip.', provider: 'llm' }
      },
    }
    const result = await explainStep({ model: heart, step: heart.steps[0], level: 'simpler', attemptIndex: 0 }, provider)
    expect(result.rejected?.grounding.violations.map((v) => v.operation)).toContain('curl')
    expect(result.explanation.provider).toBe('heuristic')
    expect(result.grounding.ok).toBe(true)
  })

  it('checks the hint even when the explanation itself is safe', async () => {
    const provider: TutorProvider = {
      name: 'llm',
      async explain({ model, step, level }) {
        return { modelId: model.id, stepId: step.id, level, text: 'Check the edges.', hint: 'Cut it.', provider: 'llm' }
      },
    }
    const result = await explainStep({ model: heart, step: heart.steps[0], level: 'visual', attemptIndex: 0 }, provider)
    expect(result.rejected?.grounding.violations.map((v) => v.operation)).toContain('cut')
    expect(result.explanation.hint).not.toBe('Cut it.')
    expect(result.grounding.ok).toBe(true)
  })

  it('withholds a bad offline fallback even when the original Tutor was offline', async () => {
    const step = { ...heart.steps[0], checkpoints: ['Glue both ends.'] }
    const result = await explainStep({ model: heart, step, level: 'simpler', attemptIndex: 0 }, new HeuristicTutor())
    expect(result.rejected?.grounding.ok).toBe(false)
    expect(result.explanation.hint).toBeUndefined()
    expect(checkGrounding(result.explanation.text, heart).ok).toBe(true)
  })
})
