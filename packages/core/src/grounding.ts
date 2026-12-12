import { OPERATIONS, OPERATION_LABELS, type GroundingReport, type GroundingViolation, type Model, type Operation, type Step } from './types'

// Prefer a verb with a direct object for ambiguous words ("curl each corner"
// vs "a slight curl"). Match the verb only, so reports quote the operation.
const OBJECT = String.raw`(?=\s+(?:it|the|this|that|these|those|them|your|each|both|either|one|two|all|a|an)\b)`

function action(verb: string): RegExp {
  return new RegExp('(?:\\b' + verb + ')' + OBJECT, 'i')
}

function namedFold(name: string, verb?: string, extra?: RegExp): RegExp {
  const phrase = '\\b' + name + '[ -]?fold(?:s|ed|ing)?\\b'
  return new RegExp([phrase, verb && action(verb).source, extra?.source].filter(Boolean).join('|'), 'i')
}

// Every new Operation needs a detector. See the Grounding notes in README
// for the limits of phrase detection and the held-out examples.
const PATTERNS: Record<Operation, RegExp> = {
  'rabbit-ear-fold': /\brabbit[ -]?ears?\b/i,
  'reverse-fold': namedFold('reverse', 'revers(?:e|ed|ing)'),
  'squash-fold': namedFold('squash(?:ed|ing)?', 'squash(?:ed|ing)?'),
  'petal-fold': namedFold('petal', 'petals?'),
  'crimp-fold': namedFold('crimp(?:ed)?', 'crimp(?:ed|ing)?'),
  'pleat-fold': namedFold('pleat(?:s|ed)?', 'pleat(?:s|ed|ing)?', /\bpleated\b/),
  'blintz-fold': /\bblintz(?:ed|ing)?\b/i,
  'kite-fold': namedFold('kite'),
  'mountain-fold': namedFold('mountain'),
  'valley-fold': namedFold('valley'),
  unfold: /\bunfold(s|ed|ing)?\b/i,
  crease: /\bcreas(e|es|ed|ing)\b/i,
  collapse: /\bcollaps(e|es|ed|ing)\b/i,
  flip: action('flip(?:ping)?'),
  rotate: /\brotat(?:e|es|ed|ing)\b/i,
  'turn-over': /\bturn (it )?(over|around)\b|\bturn[- ]over\b/i,
  'press-flat': /\bpress (it )?(flat|down)\b|\bflatten\b/i,
  open: /\bopen (it )?(out|up)\b/i,
  cut: /\bcut(s|ting)?\b|\bsnip(?:s|ped|ping)?\b/i,
  score: /\bscor(e|es|ed|ing)\b/i,
  punch: /\bpunch(?:es|ed|ing)?\b/i,
  roll: action('roll(?:ing)?'),
  curl: action('curl(?:ing)?'),
  inflate: /\binflat(e|es|ed|ing)\b|\bblow (it )?up\b/i,
  insert: /\binsert(s|ed|ing)?\b/i,
  tuck: /\btuck(s|ed|ing)?\b|\btuck in\b/i,
  assemble: /\bassembl(e|es|ed|ing)\b|\bglue together\b/i,
  glue: /\bglu(e|es|ed|ing)\b/i,
  tape: /\btap(e|es|ed|ing)\b/i,
  staple: /\bstapl(e|es|ed|ing)\b/i,
  print: /\bprint(?:ing)? (?:out|the|it|this|these|them|all|at|on|a|an|your|each|both)\b/i,
  stand: /\bstand (it )?up\b|\bstands? (up|on)\b/i,
  shape: /\bshape (it|the|them)\b|\bshaping\b/i,
  fold: /\bfold(s|ed|ing)?\b/i,
}

export function modelOperations(model: Model): Operation[] {
  const set = new Set<Operation>()
  for (const step of model.steps) {
    for (const operation of step.operations) set.add(operation)
  }
  return [...set].sort()
}

export function stepOperations(step: Step): Operation[] {
  return [...new Set(step.operations)].sort()
}

/**
 * A model may only be explained using operations it actually performs.
 * Unfolding and named folds imply folding, which in turn implies a crease.
 */
export function expandImplied(operations: Operation[]): Operation[] {
  const set = new Set<Operation>(operations)
  if (set.has('unfold')) set.add('fold')
  for (const operation of [...set]) {
    if (operation.endsWith('-fold')) set.add('fold')
  }
  if (set.has('fold')) set.add('crease')
  return [...set].sort()
}

export function extractOperations(text: string): Array<{ operation: Operation; term: string }> {
  const normalized = text.replace(/[\u2010-\u2015]/g, '-').replace(/\s+/g, ' ')
  const found: Array<{ operation: Operation; term: string }> = []
  for (const operation of OPERATIONS) {
    const match = PATTERNS[operation].exec(normalized)
    if (match) found.push({ operation, term: match[0].toLowerCase() })
  }
  return found
}

export function checkGrounding(text: string, model: Model): GroundingReport {
  const allowed = expandImplied(modelOperations(model))
  const allowedSet = new Set(allowed)
  const mentioned = extractOperations(text)

  const violations: GroundingViolation[] = []
  for (const { operation, term } of mentioned) {
    if (allowedSet.has(operation)) continue
    violations.push({
      operation,
      term,
      message: `"${term}" is not part of ${model.title}. No step in this model performs that operation, so the assistant must not introduce it.`,
    })
  }

  return {
    ok: violations.length === 0,
    violations,
    allowedOperations: allowed,
    mentionedOperations: mentioned.map((entry) => entry.operation).sort(),
  }
}

export function describeOperations(operations: Operation[]): string {
  return operations.map((operation) => OPERATION_LABELS[operation]).join(', ')
}
