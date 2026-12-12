import { describe, expect, it } from 'vitest'
import { SEED_LIBRARY, acceptRefinement, evaluateConstraints, findOptions, getModel, parseBriefHeuristic } from '../src'

describe('requests for no tools', () => {
  it.each([
    'a bird, no tools',
    'make a bird without any tools',
    'a tool-free bird',
    'I only have paper and no tools',
    'I want to make something with just my hands',
    'I don’t have any tools',
    'I do not have any tools',
    'I can only use my hands',
    'nothing but paper and my hands',
    'tool free',
  ])('keeps every Option tool-free for "%s"', (text) => {
    const brief = parseBriefHeuristic(text)
    expect(brief.constraints.noTools).toBe(true)
    const options = findOptions(brief, SEED_LIBRARY)
    expect(options.length).toBeGreaterThan(0)
    for (const { model } of options) expect(model.tools, model.id).toEqual([])
  })

  it('explains an exclusion and never relaxes it to supply more Options', () => {
    const brief = parseBriefHeuristic('a snowflake with no tools')
    expect(findOptions(brief, SEED_LIBRARY)).toEqual([])
    expect(evaluateConstraints(getModel('kirigami-snowflake')!, brief).hard.join(' ')).toContain('scissors')
  })

  it('applies the limit even to a Model that only needs a ruler', () => {
    const model = { ...getModel('origami-heart')!, tools: ['ruler' as const] }
    expect(findOptions(parseBriefHeuristic('a heart without tools'), [model])).toEqual([])
    for (const text of ['a heart without cutting tools', 'a heart with no glue', 'a heart with tools']) {
      expect(findOptions(parseBriefHeuristic(text), [model])).toHaveLength(1)
    }
  })

  it('keeps glue independent, including after a conflicting AI refinement', () => {
    const local = parseBriefHeuristic('a bird with one sheet of copy paper and no tools')
    expect(local.constraints.noGlue).toBe(false)
    const refined = acceptRefinement(local, {
      ...local, source: 'llm', constraints: { ...local.constraints, noTools: false, noGlue: true },
    })!
    expect(refined.constraints).toMatchObject({ noTools: true, noGlue: true, sheetsMax: 1, paperWeights: ['copy'] })
    for (const { model } of findOptions(refined, SEED_LIBRARY)) expect(model.tools).toEqual([])
  })
})
