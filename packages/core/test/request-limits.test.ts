import { describe, expect, it } from 'vitest'
import { acceptRefinement, findOptions, parseBriefHeuristic, parseConstraints, SEED_LIBRARY } from '../src'

describe('time and sheet limits in a Build Brief', () => {
  it.each([
    ['a star in 1 minute', 1],
    ['a star in three minutes', 3],
    ['a 4-minute star', 4],
    ['five minutes', 5],
    ['about 10 to 15 mins', 15],
    ['twenty-five minutes', 25],
    ['1.5 hours', 90],
    ['1 hour and 20 minutes', 80],
    ['half an hour', 30],
    ['short project', 15],
  ])('reads %s', (text, expected) => {
    expect(parseBriefHeuristic(text).constraints.timeMinutesMax).toBe(expected)
  })

  it('reports unusable budgets without throwing or promising an impossible time', () => {
    for (const text of ['0 minutes', '0 hours', '9'.repeat(400) + ' minutes']) {
      const brief = parseBriefHeuristic(text)
      expect(brief.unparsed.length).toBeGreaterThan(0)
      expect(Number.isFinite(brief.constraints.timeMinutesMax)).toBe(true)
    }
  })

  it.each([
    ['one piece', 1],
    ['a single sheet', 1],
    ['six sheets of origami paper', 6],
    ['eight pages', 8],
    ['12 sheets', 12],
    ['a two-sheet box', 2],
    ['one A4 sheet', 1],
  ])('honours %s without a contradictory default', (text, count) => {
    const brief = parseBriefHeuristic(text)
    expect(brief.constraints.sheetsMax).toBe(count)
    expect(brief.notes.join(' ')).not.toContain('No sheet limit')
  })

  it('lets the six-sheet example find the modular cube', () => {
    const brief = parseBriefHeuristic('A cube I can build from six sheets of origami paper')
    expect(brief.constraints.techniquesAllowed).toEqual([])
    expect(brief.constraints.paperWeights).toEqual(['kami'])
    expect(findOptions(brief, SEED_LIBRARY).map(({ model }) => model.id)).toContain('modular-cube')
  })
})

describe('distinguishing materials, tools and techniques', () => {
  it('keeps a refusal local to its clause', () => {
    expect(parseConstraints('I have scissors but no glue').constraints).toMatchObject({ noGlue: true, noScissors: false })
    expect(parseConstraints('no glue but I have scissors').constraints).toMatchObject({ noGlue: true, noScissors: false })
    expect(parseConstraints('I don’t have scissors or tape').constraints).toMatchObject({ noScissors: true, noGlue: true })
    expect(parseConstraints('no scissors, glue, or a printer').constraints).toMatchObject({
      noScissors: true, noGlue: true, noPrinter: true,
    })
    expect(parseConstraints("I can't work with scissors").constraints.noScissors).toBe(true)
    expect(parseConstraints('scissors are not available').constraints.noScissors).toBe(true)
    expect(parseConstraints('no more than 10 minutes with scissors').constraints.noScissors).toBe(false)
    expect(parseConstraints('no cutting or printing').constraints).toMatchObject({ noScissors: true, noPrinter: true })
  })

  it('distinguishes a printer from printer paper', () => {
    expect(parseConstraints('without a printer').constraints).toMatchObject({ noPrinter: true, paperWeights: [] })
    expect(parseConstraints('no glue and only printer paper').constraints).toMatchObject({
      noGlue: true, noPrinter: false, paperWeights: ['printer'],
    })
    expect(parseConstraints('a birthday card').constraints.paperWeights).toEqual([])
  })

  it('distinguishes modular origami and origami paper from plain origami', () => {
    expect(parseConstraints('a modular origami cube').constraints.techniquesAllowed).toEqual(['modular-origami'])
    expect(parseConstraints('origami boat with origami paper').constraints.techniquesAllowed).toEqual(['origami'])
  })
})

describe('refining a Build Brief', () => {
  const local = parseBriefHeuristic('a beginner bird, no scissors or tape, without a printer. One sheet of copy paper, 3 minutes')
  const remote = {
    ...local,
    source: 'llm',
    objectLabel: 'crane',
    constraints: { ...parseBriefHeuristic('anything').constraints, paperWeights: ['cardstock'] },
  }

  it('can clarify the object without undoing limits or replacing available paper', () => {
    const refined = acceptRefinement(local, remote)!
    expect(refined.objectLabel).toBe('crane')
    expect(refined.constraints).toMatchObject({
      noScissors: true, noPrinter: true, noGlue: true, difficultyMax: 2,
      paperWeights: ['copy'], sheetsMax: 1, timeMinutesMax: 3,
    })
    expect(acceptRefinement(local, refined)).toEqual(refined)
  })

  it('can add missing constraints and drops obsolete assumptions', () => {
    const base = parseBriefHeuristic('make me a bird')
    const refined = acceptRefinement(base, { ...base, source: 'llm', constraints: local.constraints })!
    expect(refined.constraints).toEqual(local.constraints)
    expect(refined.notes).toEqual([])
  })

  it('ignores a mismatched or malformed reply', () => {
    expect(acceptRefinement(local, { ...remote, rawText: 'another request' })).toBeNull()
    expect(acceptRefinement(local, { ...remote, constraints: { paperWeights: ['wood'] } })).toBeNull()
    expect(acceptRefinement(local, {})).toBeNull()
  })
})
