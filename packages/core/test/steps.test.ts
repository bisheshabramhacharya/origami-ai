import { describe, expect, it } from 'vitest'
import { SEED_MODELS, type Model, getModel } from '../src'

const crane = getModel('origami-crane')!
const dart = getModel('paper-plane-dart', SEED_MODELS)!

/** Moves that only reposition the paper or open a crease just made: they never count as a second action. */
const CONNECTIVE = new Set(['turn-over', 'rotate', 'unfold'])

function phaseRuns(model: Model): string[] {
  const runs: string[] = []
  for (const step of model.steps) if (runs.at(-1) !== step.phase) runs.push(step.phase ?? '')
  return runs
}

function learnerText(model: Model): string[] {
  return [
    model.summary,
    ...model.tips,
    ...model.steps.flatMap((s) => [s.title, s.instruction, s.tip ?? '', ...s.checkpoints, ...s.commonMistakes]),
  ].filter(Boolean)
}

describe('Steps a first-time folder can follow from one screen', () => {
  for (const model of [crane, dart]) {
    it(`${model.id}: every Step does one kind of move, at most three moves long`, () => {
      for (const foldStep of model.foldSequence!.steps) {
        const kinds = new Set(foldStep.actions.map((a) => a.kind).filter((k) => !CONNECTIVE.has(k)))
        expect(kinds.size, foldStep.step).toBeLessThanOrEqual(1)
        expect(foldStep.actions.length, foldStep.step).toBeLessThanOrEqual(3)
      }
    })

    it(`${model.id}: every Step names its phase, and each phase is one unbroken run`, () => {
      for (const step of model.steps) expect(step.phase, step.id).toBeTruthy()
      const runs = phaseRuns(model)
      expect(new Set(runs).size).toBe(runs.length)
    })

    it(`${model.id}: titles are short and instructions are a sentence or two`, () => {
      for (const step of model.steps) {
        expect(step.title.length, step.id).toBeLessThanOrEqual(32)
        expect(step.instruction.split(/[.!?](?=\s|$)/).filter((s) => s.trim()).length, step.id).toBeLessThanOrEqual(3)
      }
    })
  }

  it('the crane is taught in its four phases, in order', () => {
    expect(phaseRuns(crane)).toEqual(['Creases', 'Square base', 'Bird base', 'Shape'])
    expect(phaseRuns(dart)).toEqual(['Crease', 'Nose', 'Wings'])
  })

  it('names the petal fold in plain words; the move chip carries the term', () => {
    const petals = crane.foldSequence!.steps.filter((s) => s.actions.some((a) => a.kind === 'petal')).map((s) => s.step)
    expect(petals.length).toBe(2)
    for (const id of petals) {
      const step = crane.steps.find((s) => s.id === id)!
      expect(step.title).not.toMatch(/petal/i)
      expect(step.operations).toContain('petal-fold')
    }
  })

  for (const model of [crane, dart]) {
    it(`${model.id}: a turn-over is never a Step of its own; it opens the Step that works on the other side`, () => {
      for (const foldStep of model.foldSequence!.steps) {
        const turns = foldStep.actions.map((a, i) => (a.kind === 'turn-over' ? i : -1)).filter((i) => i >= 0)
        if (!turns.length) continue
        expect(turns, foldStep.step).toEqual([0])
        expect(foldStep.actions.length, foldStep.step).toBeGreaterThan(1)
        const step = model.steps.find((s) => s.id === foldStep.step)!
        expect(step.instruction, step.id).toMatch(/^Turn (the|it)\b/)
      }
    })
  }

  it('the crane groups its mirrored folds the same way on the front and the back', () => {
    const actions = (id: string) => crane.foldSequence!.steps.find((s) => s.step === id)!.actions.filter((a) => a.kind !== 'turn-over')
    const title = (id: string) => crane.steps.find((s) => s.id === id)!.title
    for (const [front, back] of [
      ['crane-8', 'crane-12'],
      ['crane-11', 'crane-13'],
      ['crane-14', 'crane-15'],
      ['crane-18', 'crane-19'],
    ] as const) {
      expect(actions(back).map((a) => a.kind), back).toEqual(actions(front).map((a) => a.kind))
      expect(title(back).replace('back', 'front'), back).toBe(title(front))
    }
  })

  it('no learner-facing text uses a spaced hyphen as a dash', () => {
    for (const model of SEED_MODELS) for (const text of learnerText(model)) expect(text, model.id).not.toMatch(/\s-\s/)
  })
})
