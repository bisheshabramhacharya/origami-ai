import { describe, expect, it } from 'vitest'
import { type ExplanationLevel, acceptTutorReply, getModel, nextLevel } from '../src'

const model = getModel('origami-heart')!
const step = model.steps[0]
const input = { model, step, level: 'simpler' as const, attemptIndex: 0 }
const explanation = { modelId: model.id, stepId: step.id, level: input.level, provider: 'llm', text: 'Check the edges.' }

describe('Tutor replies for the current Step', () => {
  it.each([
    { modelId: 'another-model' },
    { stepId: model.steps[1].id },
    { level: 'detail' },
    { provider: 'other' },
    { text: '   ' },
  ])('discards an unrelated or invalid reply %o', async (patch) => {
    expect(await acceptTutorReply(input, { explanation: { ...explanation, ...patch } })).toBeNull()
  })

  it('rejects malformed responses before they can reach the player', async () => {
    for (const value of [null, {}, { explanation, rejected: {} }]) {
      expect(await acceptTutorReply(input, value)).toBeNull()
    }
  })

  it('rechecks the actual text instead of trusting a remote Grounding report', async () => {
    const reply = await acceptTutorReply(input, {
      explanation: { ...explanation, text: 'Glue both corners down.' },
      grounding: { ok: true },
    })
    expect(reply?.rejected?.grounding.violations.map((v) => v.operation)).toContain('glue')
    expect(reply?.explanation.provider).toBe('heuristic')
    expect(reply?.grounding.ok).toBe(true)
    expect((await acceptTutorReply(input, reply))?.rejected).toEqual(reply?.rejected)
  })

  it('preserves a valid explanation for the requested Step', async () => {
    expect((await acceptTutorReply(input, { explanation, rejected: null }))?.explanation).toEqual(explanation)
  })

  it('cycles from any manually chosen level before repeating', () => {
    const levels: ExplanationLevel[] = ['simpler', 'visual', 'analogy', 'troubleshoot', 'detail']
    for (const start of levels) {
      const seen = new Set<ExplanationLevel>()
      let level = start
      for (let i = 0; i < levels.length; i++) {
        seen.add(level)
        level = nextLevel(level)
      }
      expect(seen.size).toBe(levels.length)
      expect(level).toBe(start)
    }
  })
})
