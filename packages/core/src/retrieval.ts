import type { BuildBrief, Model, PaperWeight, RankedOption, Technique } from './types'

export interface FindOptionsConfig {
  limit?: number
  minResults?: number
}

const WEIGHTS = {
  object: 0.38,
  difficulty: 0.2,
  time: 0.14,
  material: 0.14,
  audience: 0.09,
  simplicity: 0.05,
} as const

const PAPER_CAPABILITY: Record<PaperWeight, PaperWeight[]> = {
  printer: ['printer'],
  copy: ['copy', 'printer'],
  cardstock: ['cardstock'],
  kami: ['kami', 'printer', 'copy'],
  'tissue-foil': ['tissue-foil', 'kami', 'printer', 'copy'],
  kraft: ['kraft', 'cardstock', 'printer', 'copy'],
  any: ['printer', 'copy', 'cardstock', 'kami', 'tissue-foil', 'kraft'],
}

const MEDIUM_TOOLS = new Set(['scissors', 'craft-knife'])

/** A constraints-only request has no object to filter on. */
export const OPEN_OBJECT = 'paper object'

export function normalizeTag(value: string): string {
  const trimmed = value.trim().toLowerCase()
  if (trimmed.endsWith('xes')) return trimmed.slice(0, -2)
  if (trimmed.endsWith('ies') && trimmed.length > 4) return `${trimmed.slice(0, -3)}y`
  if (trimmed.endsWith('s') && !trimmed.endsWith('ss') && trimmed.length > 3) return trimmed.slice(0, -1)
  return trimmed
}

export function paperCompatible(modelWeight: PaperWeight, available: PaperWeight[]): boolean {
  if (available.length === 0) return true
  if (modelWeight === 'any') return true
  return available.some((weight) => PAPER_CAPABILITY[weight].includes(modelWeight))
}

export function isRetrievable(model: Model): boolean {
  return model.validation.status === 'validated' && model.validation.foldableByHand
}

export interface ExclusionResult {
  excluded: boolean
  hard: string[]
  soft: string[]
}

export function evaluateConstraints(model: Model, brief: BuildBrief): ExclusionResult {
  const c = brief.constraints
  const hard: string[] = []
  const soft: string[] = []

  if (!isRetrievable(model)) {
    hard.push(`Not a validated, hand-foldable model yet (${model.validation.status}).`)
  }
  if (c.techniquesExcluded.includes(model.technique)) {
    hard.push(`You ruled out ${model.technique}.`)
  }
  if (c.techniquesAllowed.length > 0 && !c.techniquesAllowed.includes(model.technique)) {
    hard.push(`Outside the techniques you asked for.`)
  }
  if (c.noTools && model.tools.length > 0) {
    hard.push('Needs ' + model.tools.map((tool) => tool.replaceAll('-', ' ')).join(', ') + '.')
  } else if (c.noScissors && model.tools.some((tool) => MEDIUM_TOOLS.has(tool))) {
    hard.push('Needs scissors or a craft knife.')
  }
  if (c.noGlue && model.adhesives.length > 0) {
    hard.push('Needs glue or tape.')
  }
  if (!c.noTools && c.noPrinter && model.tools.includes('printer')) {
    hard.push('Needs a printer.')
  }
  if (model.paper.sheets > c.sheetsMax) {
    hard.push(`Needs ${model.paper.sheets} sheets, you allowed ${c.sheetsMax}.`)
  }

  if (!paperCompatible(model.paper.weight, c.paperWeights)) {
    soft.push(`Wants ${model.paper.weight} paper, you have ${c.paperWeights.join(', ')}.`)
  }
  if (model.difficulty > c.difficultyMax) {
    soft.push(`Difficulty ${model.difficulty} is above your limit of ${c.difficultyMax}.`)
  }
  if (model.timeMinutes.max > c.timeMinutesMax) {
    soft.push(`Can take up to ${model.timeMinutes.max} minutes.`)
  }

  return { excluded: hard.length > 0, hard, soft }
}

// Only a requested object can admit a Model. Broader tags like "animal"
// may describe a crane, but they do not make a frog a crane.
export function scoreObjectRelevance(model: Model, brief: BuildBrief): number {
  if (brief.objectLabel === OPEN_OBJECT) return 0
  const label = normalizeTag(brief.objectLabel)
  const title = normalizeTag(model.title)
  const objects = model.objectTags.map(normalizeTag)
  if (title === label || objects.includes(label)) return 1

  const words = label.split(/\s+/).map(normalizeTag)
  if (!objects.some((object) => words.includes(object))) return 0
  return title.includes(label) ? 1 : 0.8
}

function scoreDifficulty(model: Model, brief: BuildBrief): number {
  const ceiling = Math.min(brief.constraints.difficultyMax, 5)
  const ideal = Math.max(1, ceiling - 1)
  const distance = Math.abs(model.difficulty - ideal)
  return Math.max(0, 1 - distance / 4)
}

function scoreTime(model: Model, brief: BuildBrief): number {
  const budget = brief.constraints.timeMinutesMax
  if (model.timeMinutes.max <= budget) return 1
  const overrun = model.timeMinutes.max - budget
  return Math.max(0, 1 - overrun / budget)
}

function scoreMaterial(model: Model, brief: BuildBrief): number {
  const c = brief.constraints
  let score = 1
  if (!paperCompatible(model.paper.weight, c.paperWeights)) score -= 0.5
  if (model.paper.sheets > c.sheetsMax) score -= 0.3
  if (c.noScissors && model.tools.some((tool) => MEDIUM_TOOLS.has(tool))) score -= 0.5
  if (c.noGlue && model.adhesives.length > 0) score -= 0.4
  return Math.max(0, score)
}

function scoreAudience(model: Model, brief: BuildBrief): number {
  const beginnerish = brief.constraints.difficultyMax <= 2
  if (!beginnerish) return 0.7
  if (model.audience.includes('child') || model.audience.includes('beginner')) return 1
  if (model.audience.includes('intermediate')) return 0.45
  return 0.15
}

function scoreSimplicity(model: Model): number {
  const steps = model.steps.length
  return Math.max(0, 1 - Math.max(0, steps - 8) / 40)
}

function matchLabel(score: number, softIssues: string[]): RankedOption['match'] {
  if (score >= 0.72 && softIssues.length === 0) return 'great'
  if (score >= 0.5) return 'good'
  return 'stretch'
}

function buildReasons(model: Model, brief: BuildBrief, parts: Record<string, number>): string[] {
  const reasons: string[] = []
  if (parts.object >= 0.85) reasons.push(`Directly matches "${brief.objectLabel}".`)
  else if (parts.object >= 0.4) reasons.push(`Related to "${brief.objectLabel}".`)

  if (model.difficulty <= brief.constraints.difficultyMax) {
    reasons.push(`Difficulty ${model.difficulty} fits your ceiling of ${brief.constraints.difficultyMax}.`)
  }
  if (model.timeMinutes.max <= brief.constraints.timeMinutesMax) {
    reasons.push(`Finishes inside ${brief.constraints.timeMinutesMax} minutes (${model.timeMinutes.min}-${model.timeMinutes.max} min).`)
  }
  if (brief.constraints.noTools && model.tools.length === 0) reasons.push('No tools needed.')
  if (brief.constraints.noGlue && model.adhesives.length === 0) reasons.push('No glue or tape needed.')
  if (brief.constraints.noScissors && !model.tools.some((tool) => MEDIUM_TOOLS.has(tool))) reasons.push('No cutting needed.')
  if (model.paper.sheets === 1 && brief.constraints.sheetsMax === 1) reasons.push('Uses a single sheet.')
  if (model.audience.includes('beginner') && brief.constraints.difficultyMax <= 2) reasons.push('Written for beginners.')
  return reasons.slice(0, 4)
}

function scoreModel(model: Model, brief: BuildBrief, object: number, warnings: string[]): RankedOption {
  const parts = {
    object,
    difficulty: scoreDifficulty(model, brief),
    time: scoreTime(model, brief),
    material: scoreMaterial(model, brief),
    audience: scoreAudience(model, brief),
    simplicity: scoreSimplicity(model),
  }
  const raw =
    parts.object * WEIGHTS.object +
    parts.difficulty * WEIGHTS.difficulty +
    parts.time * WEIGHTS.time +
    parts.material * WEIGHTS.material +
    parts.audience * WEIGHTS.audience +
    parts.simplicity * WEIGHTS.simplicity
  const score = Math.round(raw * 1000) / 10

  return {
    model,
    score,
    match: matchLabel(raw, warnings),
    reasons: buildReasons(model, brief, parts),
    warnings,
  }
}

export function findOptions(brief: BuildBrief, library: Model[], config: FindOptionsConfig = {}): RankedOption[] {
  const limit = config.limit ?? 8
  const minResults = config.minResults ?? 3
  const ceiling = brief.constraints.difficultyMax
  const budget = brief.constraints.timeMinutesMax

  const scored: RankedOption[] = []
  for (const model of library) {
    const relevance = scoreObjectRelevance(model, brief)
    if (brief.objectLabel !== OPEN_OBJECT && relevance === 0) continue
    const evaluation = evaluateConstraints(model, brief)
    if (evaluation.excluded) continue
    scored.push(scoreModel(model, brief, relevance, evaluation.soft))
  }

  const tiers: RankedOption[][] = [
    scored.filter((option) => option.model.difficulty <= ceiling && option.model.timeMinutes.max <= budget),
    scored.filter((option) => option.model.difficulty <= ceiling),
    scored.filter((option) => option.model.difficulty <= ceiling + 1),
  ]

  const chosen = tiers.find((tier) => tier.length >= minResults) ?? tiers[tiers.length - 1] ?? []
  return chosen.sort(byScoreDesc).slice(0, limit)
}

/** Explain a failed search without implying that relaxing limits creates a missing Model. */
export function explainNoOptions(brief: BuildBrief, library: Model[]): string {
  const candidates = library
    .filter((model) => isRetrievable(model) && (brief.objectLabel === OPEN_OBJECT || scoreObjectRelevance(model, brief) > 0))
    .map((model) => ({ model, ...evaluateConstraints(model, brief) }))
    .sort((a, b) => a.hard.length - b.hard.length || a.model.difficulty - b.model.difficulty)
  const closest = candidates[0]
  if (!closest) return 'The library has no matching model yet. Try another object or browse the Library.'
  const reasons = closest.excluded ? closest.hard : closest.soft
  return [closest.model.title + ' is outside your limits.', ...reasons].join(' ')
}

function byScoreDesc(a: RankedOption, b: RankedOption): number {
  if (b.score !== a.score) return b.score - a.score
  const difficultyDelta = a.model.difficulty - b.model.difficulty
  if (difficultyDelta !== 0) return difficultyDelta
  return a.model.id.localeCompare(b.model.id)
}

export function techniqueCoverage(options: RankedOption[]): Technique[] {
  const seen: Technique[] = []
  for (const option of options) {
    if (!seen.includes(option.model.technique)) seen.push(option.model.technique)
  }
  return seen
}

export function topPick(options: RankedOption[]): RankedOption | undefined {
  return options[0]
}
