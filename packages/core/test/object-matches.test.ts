import { describe, expect, it } from 'vitest'
import { SEED_LIBRARY, explainNoOptions, findOptions, objectTagsFor, parseBriefHeuristic } from '../src'

function options(text: string) {
  return findOptions(parseBriefHeuristic(text), SEED_LIBRARY)
}

describe('matching the requested object before ranking Options', () => {
  it.each([
    ['I want to make a bird. I am a beginner and only have printer paper.', 'bird', 'folded-bird-easy'],
    ['A small box for a ring, no glue, done in 10 minutes', 'box', 'masu-box'],
    ['A pop-up birthday card with a flower, I have cardstock and a glue stick', 'card', 'popup-flower-card'],
    ['A cube I can build from six sheets of origami paper', 'cube', 'modular-cube'],
    ['a crane for a beginner', 'crane', 'origami-crane'],
    ['show me a cute little pinwheel', 'pinwheel', 'paper-pinwheel'],
    ['make me a jumping frog', 'frog', 'jumping-frog'],
    ['a boat that floats', 'boat', 'origami-boat'],
    ['fold some butterflies', 'butterfly', 'origami-butterfly'],
    ['boxes', 'box', 'masu-box'],
    ['a birthday card with a pop-up', 'card', 'popup-flower-card'],
    ['I have one sheet. Can I make a snowflake?', 'snowflake', 'kirigami-snowflake'],
  ])('keeps the matching Model for %s', (text, tag, best) => {
    const results = options(text)
    expect(results[0]?.model.id).toBe(best)
    for (const { model } of results) expect(model.objectTags, model.id).toContain(tag)
  })

  it.each(['a dragon', 'a unicorn', 'an airplane', 'car', 'my cat', 'spaceship', 'constructor', 'a robot'])(
    'does not pass off a shared category or substring as %s',
    (text) => expect(options(text)).toEqual([]),
  )

  it('does not confuse whole words with fragments', () => {
    expect(objectTagsFor('birthday card')).toContain('card')
    expect(objectTagsFor('birthday card')).not.toContain('car')
    expect(objectTagsFor('spaceship')).not.toContain('boat')
    expect(objectTagsFor('constructor')).toEqual(['constructor'])
  })

  it('keeps time and difficulty warnings on a close match', () => {
    const [result] = options('a crane for a beginner in 5 minutes')
    expect(result.model.id).toBe('origami-crane')
    expect(result.warnings.join(' ')).toMatch(/difficulty/i)
    expect(result.warnings.join(' ')).toMatch(/minutes/i)
  })

  it('never fills a hard exclusion with unrelated Models', () => {
    expect(options('a snowflake without scissors')).toEqual([])
    const brief = parseBriefHeuristic('a cube with a single sheet')
    expect(findOptions(brief, SEED_LIBRARY)).toEqual([])
    expect(explainNoOptions(brief, SEED_LIBRARY)).toContain('6 sheets')
    expect(explainNoOptions(parseBriefHeuristic('a unicorn'), SEED_LIBRARY)).toContain('no matching model')
  })

  it.each([
    'Something to keep a kid busy for 20 minutes with scissors',
    'anything without glue',
    'something easy in five minutes',
    'I have one sheet of printer paper',
    'origami',
    'paper engineering or origami',
    'I would love to try origami',
  ])('still offers choices for open requests like %s', (text) => {
    expect(options(text).length).toBeGreaterThan(1)
  })

  it('can find every validated Model by its own title', () => {
    for (const model of SEED_LIBRARY) {
      if (model.validation.status !== 'validated') continue
      const brief = parseBriefHeuristic(model.title)
      brief.constraints.difficultyMax = 5
      brief.constraints.timeMinutesMax = 180
      const results = findOptions(brief, SEED_LIBRARY)
      expect(results.map((entry) => entry.model.id), model.title).toContain(model.id)
    }
  })
})
