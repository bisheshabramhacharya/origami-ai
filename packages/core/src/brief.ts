import { BuildBriefSchema, type BuildBrief, type Constraints, type PaperWeight, type Technique } from './types'
import { OPEN_OBJECT, normalizeTag } from './retrieval'

const STOPWORDS = new Set([
  'a', 'an', 'the', 'some', 'my', 'me', 'i', 'want', 'wanna', 'to', 'make', 'making', 'build', 'building',
  'create', 'creating', 'fold', 'folding', 'out', 'of', 'with', 'from', 'using', 'for', 'that', 'which',
  'please', 'can', 'you', 'help', 'it', 'is', 'are', 'and', 'or', 'only', 'have', 'has', 'just', 'like',
  'paper', 'something', 'anything', 'this', 'into', 'in', 'on', 'at', 'am', 'beginner', 'beginners',
  'how', 'do', 'what', 'show', 'give', 'need', 'teach', 'us', 'project', 'thing', 'nice', 'ideas',
  'fun', 'cute', 'little', 'small', 'there', 'craft', 'would', 'love', 'try', 'done', 'engineering',
  'keep', 'busy', 'kid', 'kids', 'child', 'children', 'easy', 'simple',
  'quick', 'short', 'hard', 'expert', 'intermediate', 'advanced', 'under', 'about', 'less', 'than', 'up',
  'minutes', 'minute', 'mins', 'min', 'hours', 'hour', 'hrs', 'hr', 'sheet', 'sheets', 'piece', 'pieces',
  'single', 'no', 'not', 'without', 'but', 'glue', 'tape', 'scissors', 'tools', 'cutting', 'printing',
  'any', 'tool', 'tool-free', 'hands', 'dont', 'don', 't', 'nothing', 'cannot', 'free',
  'printer', 'copy', 'plain', 'a4', 'letter', 'cardstock', 'kami', 'origami', 'kirigami', 'folded', 'modular',
  'papercraft', 'printable', 'cut-and-fold', 'very', 'use', 'first', 'time', 'model', 'instructions',
])

const OBJECT_SYNONYMS: Record<string, string[]> = {
  bird: ['bird', 'animal', 'crane', 'avian'],
  crane: ['crane', 'bird', 'animal'],
  swan: ['swan', 'bird', 'animal'],
  duck: ['duck', 'bird', 'animal'],
  owl: ['owl', 'bird', 'animal'],
  penguin: ['penguin', 'bird', 'animal'],
  chicken: ['chicken', 'bird', 'animal'],
  butterfly: ['butterfly', 'insect', 'animal'],
  frog: ['frog', 'animal', 'amphibian'],
  rabbit: ['rabbit', 'animal'],
  bunny: ['rabbit', 'animal'],
  cat: ['cat', 'animal'],
  dog: ['dog', 'animal'],
  fox: ['fox', 'animal'],
  fish: ['fish', 'animal'],
  whale: ['whale', 'animal'],
  boat: ['boat', 'vehicle', 'ship'],
  ship: ['boat', 'vehicle', 'ship'],
  plane: ['plane', 'vehicle', 'airplane'],
  airplane: ['plane', 'vehicle'],
  car: ['car', 'vehicle'],
  rocket: ['rocket', 'vehicle', 'space'],
  star: ['star', 'geometric', 'decoration'],
  box: ['box', 'container', 'packaging'],
  envelope: ['envelope', 'container', 'packaging'],
  flower: ['flower', 'plant', 'decoration'],
  rose: ['flower', 'plant', 'decoration'],
  tulip: ['flower', 'plant', 'decoration'],
  heart: ['heart', 'decoration', 'symbol'],
  hat: ['hat', 'wearable'],
  crown: ['crown', 'wearable', 'decoration'],
  bookmark: ['bookmark', 'useful'],
  lantern: ['lantern', 'decoration', 'light'],
  house: ['house', 'building', 'architecture'],
  dragon: ['dragon', 'creature', 'animal'],
  dinosaur: ['dinosaur', 'animal'],
  pumpkin: ['pumpkin', 'plant', 'decoration'],
  snowflake: ['snowflake', 'decoration', 'geometric'],
  pinwheel: ['pinwheel', 'toy'],
  spinner: ['spinner', 'toy'],
  ball: ['ball', 'toy', 'geometric'],
  cube: ['cube', 'geometric', 'container'],
  pyramid: ['pyramid', 'geometric'],
  mask: ['mask', 'wearable'],
  puppet: ['puppet', 'toy'],
  card: ['card', 'greeting', 'pop-up'],
  popup: ['pop-up', 'card', 'greeting'],
  finger: ['puppet', 'toy'],
  wallet: ['wallet', 'useful', 'container'],
  vase: ['vase', 'decoration', 'container'],
  cup: ['cup', 'useful', 'container'],
  sword: ['sword', 'toy'],
  gun: ['toy', 'toy'],
  chair: ['chair', 'furniture', 'paper-engineering'],
  robot: ['robot', 'toy'],
  unicorn: ['unicorn', 'creature', 'animal'],
  elephant: ['elephant', 'animal'],
  turtle: ['turtle', 'animal'],
  snake: ['snake', 'animal'],
  lion: ['lion', 'animal'],
  monkey: ['monkey', 'animal'],
  bear: ['bear', 'animal'],
  pig: ['pig', 'animal'],
  cow: ['cow', 'animal'],
  bee: ['bee', 'insect', 'animal'],
  spider: ['spider', 'animal'],
  flowerpot: ['flower', 'plant'],
  tree: ['tree', 'plant'],
  leaf: ['leaf', 'plant'],
  map: ['useful', 'prototype'],
  mobile: ['mobile', 'decoration'],
  garland: ['garland', 'decoration'],
  chain: ['chain', 'decoration'],
  fan: ['fan', 'useful'],
  umbrella: ['umbrella', 'useful'],
  straw: ['useful'],
  lampshade: ['lampshade', 'useful'],
  lampshadecraft: ['lampshade', 'useful'],
}

const TECHNIQUE_HINTS: Array<{ technique: Technique; pattern: RegExp }> = [
  { technique: 'kirigami', pattern: /\bkirigami\b/i },
  { technique: 'modular-origami', pattern: /\bmodular\b/i },
  { technique: 'printable-papercraft', pattern: /\b(printable|papercraft|paper craft|template)\b/i },
  { technique: 'paper-toy', pattern: /\bpaper ?toy\b/i },
  { technique: 'pop-up', pattern: /\b(pop-?up|pop up)\b/i },
  { technique: 'paper-engineering', pattern: /\b(paper engineering|mechanism|mechanical)\b/i },
  { technique: 'geometric', pattern: /\bgeometric\b/i },
  { technique: 'packaging', pattern: /\b(packaging|gift box|giftbox)\b/i },
  { technique: 'prototype', pattern: /\b(prototype|mock-?up|model of)\b/i },
  { technique: 'cut-and-fold', pattern: /\b(cut and fold|cut-and-fold|cut out|kirigami-?style)\b/i },
  { technique: 'origami', pattern: /(?<!modular )\b(origami(?! paper\b)|folded)\b/i },
]

const PAPER_HINTS: Array<{ weight: PaperWeight; pattern: RegExp }> = [
  { weight: 'printer', pattern: /\b(printer paper|copier paper|a4|letter paper|plain paper|normal paper|regular paper)\b/i },
  { weight: 'copy', pattern: /\b(copy paper)\b/i },
  { weight: 'cardstock', pattern: /\b(card ?stock|thick paper)\b/i },
  { weight: 'kami', pattern: /\b(kami|origami paper|washi)\b/i },
  { weight: 'tissue-foil', pattern: /\b(tissue ?foil|foil paper)\b/i },
  { weight: 'kraft', pattern: /\b(kraft|brown paper)\b/i },
]

function words(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
}

function cleanPhrase(phrase: string): string {
  return words(phrase)
    .filter((word) => !STOPWORDS.has(word) && !Object.hasOwn(NUMBER_WORDS, word) && !/^\d/.test(word))
    .slice(0, 4)
    .join(' ')
}

function isNegated(text: string, matchIndex: number): boolean {
  const before = text.slice(Math.max(0, matchIndex - 60), matchIndex)
  const clause = before.split(/[.,;!?]|\b(?:but|however|instead|and i|and we|and have|and can)\b/).at(-1) ?? ''
  return /\b(?:no(?! more than)|not|without|avoid|dont|don't|can't|cannot|never|skip|lost my)\b/.test(clause)
}

export function extractObject(rawText: string): string {
  const text = rawText.toLowerCase()

  const patterns: RegExp[] = [
    /(?:make|build|create|fold)\s+(?!(?:from|with|using)\b)(?:me\s+)?(?:(?:an?|the)\s+)?([a-z][a-z\s-]{1,40}?)(?=\s+(?:out of|with|from|using|for|that|which|but|and i)\b|[.,!?]|$)/,
    /(?:want|wanna|like|need)\s+(?:to\s+)?(?:make|build|fold|create)?\s*(?:(?:an?|the)\s+)?([a-z][a-z\s-]{1,40}?)(?=\s+(?:out of|with|from|using|for|that|which|but)\b|[.,!?]|$)/,
  ]

  for (const pattern of patterns) {
    const match = pattern.exec(text)
    if (match && match[1]) {
      const cleaned = cleanPhrase(match[1])
      if (cleaned.length >= 2) return cleaned
    }
  }

  // Requests often start with the object directly ("a box for a ring").
  // Drop trailing constraints without dropping a noun after a leading one.
  const [subject] = text.split(/[.,;!?]|\s+(?:for|with|using|from|that|which|without|in|out of|i can)\b/)
  return cleanPhrase(subject) || cleanPhrase(text) || OPEN_OBJECT
}

export function objectTagsFor(label: string): string[] {
  const normalized = normalizeTag(label)
  const tags = new Set<string>([normalized])
  // Match complete words only. "car" is not a synonym for "card".
  for (const word of normalized.split(/\s+/)) {
    const key = normalizeTag(word)
    if (!Object.hasOwn(OBJECT_SYNONYMS, key)) continue
    for (const tag of OBJECT_SYNONYMS[key]) tags.add(tag)
  }
  return [...tags]
}

interface ConstraintParse {
  constraints: Constraints
  notes: string[]
  unparsed: string[]
  signals: number
}

function defaultConstraints(): Constraints {
  return {
    difficultyMax: 3,
    timeMinutesMax: 60,
    sheetsMax: 8,
    noTools: false,
    noScissors: false,
    noGlue: false,
    noPrinter: false,
    paperWeights: [],
    techniquesAllowed: [],
    techniquesExcluded: [],
  }
}

const NUMBER_WORDS: Record<string, number> = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17,
  eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60,
}
const COUNT = '\\d+|' + Object.keys(NUMBER_WORDS).join('|')
const MINUTES = new RegExp('\\b(' + COUNT + ')[ -]?(?:minutes?|mins?)\\b')
const HOURS = new RegExp('\\b(\\d+\\.\\d+|' + COUNT + '|an)[ -]?(?:hours?|hrs?)\\b')
const SHEETS = new RegExp('\\b(' + COUNT + '|single)(?: (?:a4|letter|square))?[ -]?(?:sheets?|pieces?|pages?)\\b')

function quantity(token: string): number {
  if (token === 'an' || token === 'single') return 1
  return NUMBER_WORDS[token] ?? Number(token)
}

function extractTime(text: string): number | undefined {
  if (/\bhalf (?:an )?hour\b/.test(text)) return 30
  const hours = HOURS.exec(text)
  if (hours) {
    const rest = text.slice(hours.index + hours[0].length).replace(/^(?: and)? /, '')
    const minutes = MINUTES.exec(rest)
    return Math.round(quantity(hours[1]) * 60) + (minutes?.index === 0 ? quantity(minutes[1]) : 0)
  }

  // For a range like "5 to 10 minutes", only the upper bound touches the unit.
  const minutes = MINUTES.exec(text)
  if (minutes) return quantity(minutes[1])
  if (/\b(?:quick|short)\b/.test(text)) return 15
  return undefined
}

function extractSheets(text: string): number | undefined {
  const match = SHEETS.exec(text)
  if (match) return quantity(match[1])
  return /\bonly one\b(?! (?:minute|min|hour|hr)s?\b)/.test(text) ? 1 : undefined
}

const DEFAULT_PAPER_NOTE = 'No paper type mentioned, so any paper is assumed to be available.'
const DEFAULT_SHEETS_NOTE = 'No sheet limit mentioned, so up to 8 sheets are assumed.'

function constraintText(rawText: string): string {
  return rawText.toLowerCase().replace(/’/g, "'").replace(/\s+/g, ' ')
    .replace(/\b(twenty|thirty|forty|fifty|sixty)[ -](one|two|three|four|five|six|seven|eight|nine)\b/g,
      (_, tens, units) => String(quantity(tens) + quantity(units)))
}

export function parseConstraints(rawText: string): ConstraintParse {
  const text = constraintText(rawText)
  // Keep a refusal in scope across a list, but not across a new clause.
  const tools = text.replace(/\b(scissors?|glue|tape|printer), (?=(?:(?:or|and) )?(?:a )?(?:scissors?|glue|tape|printer)\b)/g, '$1 ')
  const constraints = defaultConstraints()
  const notes: string[] = []
  const unparsed: string[] = []
  let signals = 0

  function refused(pattern: RegExp): boolean {
    for (const match of tools.matchAll(pattern)) {
      const after = tools.slice(match.index + match[0].length)
      if (isNegated(tools, match.index)) return true
      if (/^ (?:are |is )?(?:not available|not allowed|unavailable|off limits)\b/.test(after)) return true
    }
    return false
  }
  constraints.noTools =
    /\b(?:no|without|don'?t have|do not have|can'?t use|cannot use) (?:any )?tools?\b/.test(text) ||
    /\btool[- ]free\b/.test(text) ||
    /\b(?:just|only|nothing but) (?:use )?(?:paper and )?(?:my |our |your )?hands\b/.test(text)
  constraints.noScissors = refused(/\b(?:scissors?|cutting|cut|craft knife)\b/g)
  constraints.noGlue = refused(/\b(?:glue|gluing|tape|adhesives?)\b/g)
  constraints.noPrinter = refused(/\b(?:printer(?! paper\b)|printing|print)\b/g)
  signals += [constraints.noTools, constraints.noScissors, constraints.noGlue, constraints.noPrinter].filter(Boolean).length

  if (/\b(beginner|new|newbie|first time|never (done|made)|simple|easy|kid|child|children|young)\b/i.test(text)) {
    constraints.difficultyMax = 2
    signals += 1
  }
  if (/\bvery (simple|easy)\b|\babsolute beginner\b|\btoddler\b/i.test(text)) {
    constraints.difficultyMax = 1
  }
  if (/\bintermediate\b|\bsome experience\b/i.test(text)) constraints.difficultyMax = 3
  if (/\badvanced\b|\bexpert\b|\bexperienced\b|\bchallenge\b|\bhard\b|\bcomplex\b/i.test(text)) constraints.difficultyMax = 5

  const time = extractTime(text)
  if (time !== undefined) {
    if (Number.isSafeInteger(time) && time > 0) {
      constraints.timeMinutesMax = time
      signals += 1
    } else {
      unparsed.push('time budget')
    }
  }

  const paperWeights: PaperWeight[] = []
  for (const hint of PAPER_HINTS) {
    if (hint.pattern.test(text) && !paperWeights.includes(hint.weight)) paperWeights.push(hint.weight)
  }
  if (paperWeights.length > 0) {
    constraints.paperWeights = paperWeights
    signals += 1
  }

  const sheets = extractSheets(text)
  if (sheets !== undefined) {
    if (Number.isSafeInteger(sheets) && sheets > 0) {
      constraints.sheetsMax = sheets
      signals += 1
    } else {
      unparsed.push('sheet count')
    }
  }

  const techniquesAllowed: Technique[] = []
  const techniquesExcluded: Technique[] = []
  for (const hint of TECHNIQUE_HINTS) {
    const match = hint.pattern.exec(text)
    if (!match) continue
    signals += 1
    if (isNegated(text, match.index)) techniquesExcluded.push(hint.technique)
    else techniquesAllowed.push(hint.technique)
  }
  constraints.techniquesAllowed = techniquesAllowed
  constraints.techniquesExcluded = techniquesExcluded

  if (constraints.paperWeights.length === 0) {
    notes.push(DEFAULT_PAPER_NOTE)
  }
  if (sheets === undefined) {
    notes.push(DEFAULT_SHEETS_NOTE)
  }
  if (constraints.noScissors && constraints.noGlue) {
    notes.push('Models that need cutting tools or adhesives are excluded.')
  }

  const unknownRequirements = /\b(waterproof|fireproof|glow|glowing|magnetic|edible|electronic|moving|motor|battery)\b/i.exec(text)
  if (unknownRequirements) unparsed.push(unknownRequirements[0])

  return { constraints, notes, unparsed, signals }
}

export function parseBriefHeuristic(rawText: string): BuildBrief {
  const objectLabel = extractObject(rawText)
  const objectTags = objectTagsFor(objectLabel)
  const { constraints, notes, unparsed, signals } = parseConstraints(rawText)

  const confidence = Math.min(0.95, 0.35 + signals * 0.08)

  return BuildBriefSchema.parse({
    rawText,
    objectLabel,
    objectTags,
    constraints,
    notes,
    unparsed,
    confidence: Math.round(confidence * 100) / 100,
    source: 'heuristic',
  })
}

export function mergeBrief(base: BuildBrief, patch: Partial<BuildBrief>): BuildBrief {
  return BuildBriefSchema.parse({
    ...base,
    ...patch,
    constraints: { ...base.constraints, ...(patch.constraints ?? {}) },
  })
}

/** A refinement may fill gaps, but must respect the learner's stated limits. */
export function acceptRefinement(base: BuildBrief, candidate: unknown): BuildBrief | null {
  const result = BuildBriefSchema.safeParse(candidate)
  if (!result.success || result.data.source !== 'llm' || result.data.rawText !== base.rawText) return null

  const local = base.constraints
  const remote = result.data.constraints
  const text = constraintText(base.rawText)
  const defaultDifficulty = local.difficultyMax === 3 && !/\b(?:intermediate|some experience)\b/.test(text)
  const sheetsMax = extractSheets(text) === undefined ? remote.sheetsMax : Math.min(local.sheetsMax, remote.sheetsMax)
  const paperWeights = local.paperWeights.length ? local.paperWeights : remote.paperWeights
  const notes = result.data.notes.filter((note) =>
    !(note === DEFAULT_SHEETS_NOTE && sheetsMax !== 8) && !(note === DEFAULT_PAPER_NOTE && paperWeights.length > 0),
  )
  return {
    ...result.data,
    notes,
    unparsed: [...new Set([...base.unparsed, ...result.data.unparsed])],
    constraints: {
      ...local,
      difficultyMax: defaultDifficulty ? remote.difficultyMax : Math.min(local.difficultyMax, remote.difficultyMax),
      timeMinutesMax: extractTime(text) === undefined ? remote.timeMinutesMax : Math.min(local.timeMinutesMax, remote.timeMinutesMax),
      sheetsMax,
      noTools: local.noTools || remote.noTools,
      noScissors: local.noScissors || remote.noScissors,
      noGlue: local.noGlue || remote.noGlue,
      noPrinter: local.noPrinter || remote.noPrinter,
      paperWeights,
    },
  }
}
