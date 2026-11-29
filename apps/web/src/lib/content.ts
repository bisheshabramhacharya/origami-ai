// What the app says about each thing to fold: short names, blurbs and camera angles. The Models
// themselves (steps, their phases and tips, paper, time) come from the seed library in @origami/core.
import { type Model, SEED_LIBRARY, SEED_MODELS, difficultyLabel } from '@origami/core'
import { hasPaper } from '../paper/engine'

export interface Phase {
  name: string
  from: number
  to: number
}

/** A camera for one Step: turn around the table and height above it, in degrees. */
export interface StageView {
  az: number
  el: number
  /** Stand a model that the engine leaves on its side (only when the engine cannot stand it up). */
  stand?: boolean
}

interface ModelContent {
  name: string
  /** As in "Your crane is done." */
  noun: string
  blurb: string
  /** The line under "Your crane is done.": a moment to enjoy, not another instruction. */
  done?: string
  /** The Model to suggest when this one is done. */
  next?: string
  /** Camera per Step index (n Steps). Index n is the finished model. */
  view?: (i: number, n: number, model: Model) => StageView
}

const TOP: StageView = { az: -12, el: 62 }

const CONTENT: Record<string, ModelContent> = {
  'origami-crane': {
    name: 'Crane',
    noun: 'crane',
    blurb: 'The classic. A bird with open wings, from one square.',
    done: 'Folded from one square, with no cuts and no glue. The story goes that a thousand of them grant a wish.',
    view: (i, n, model) => {
      if (i >= n - 1) return { az: -52, el: 20, stand: true }
      if (i === n - 2) return { az: -28, el: 40 }
      if (model.steps[i]?.phase === 'Shape') return { az: -30, el: 36 }
      return TOP
    },
  },
  'paper-plane-dart': {
    name: 'Paper plane',
    noun: 'plane',
    blurb: 'A few sharp folds, and it flies fast and straight.',
    done: 'Hold it under the body and throw it gently forward. If it dives, bend the back of both wings up a little.',
    next: 'origami-crane',
    view: (i, n) => {
      if (i >= n - 1) return { az: -150, el: 24 }
      if (i >= 3) return { az: -18, el: 52 }
      return TOP
    },
  },
}

export interface Course {
  /** The id in the address. A Model id, or a practice course id. */
  id: string
  model: Model
  kind: 'model' | 'practice'
  name: string
  noun: string
  blurb: string
  /** Index of the last Step of this course. */
  end: number
  minutes: number
  level: string
  /** The course to suggest when this one is done. */
  next?: string
  /** The paper moves (the Model has a fold sequence). */
  moving: boolean
}

/** The first sentence of a summary, so a card never stops mid-sentence. */
function firstSentence(text: string): string {
  const m = text.match(/^.+?[.!?](?=\s|$)/)
  return (m ? m[0] : text).trim()
}

function modelFor(id: string): Model | undefined {
  return SEED_MODELS.find((m) => m.id === id)
}

function courseFromModel(model: Model): Course {
  const c = CONTENT[model.id]
  return {
    id: model.id,
    model,
    kind: 'model',
    name: c?.name ?? model.title,
    noun: c?.noun ?? model.title.toLowerCase(),
    blurb: c?.blurb ?? firstSentence(model.summary),
    end: model.steps.length - 1,
    minutes: model.timeMinutes.max,
    level: difficultyLabel(model.difficulty),
    next: c?.next,
    moving: hasPaper(model),
  }
}

/** The last Step of a phase, by its name, or -1. */
function lastOfPhase(model: Model, phase: string): number {
  return model.steps.reduce((last, s, i) => (s.phase === phase ? i : last), -1)
}

function practice(id: string, modelId: string, name: string, phase: string, blurb: string, level: string, next: string): Course | null {
  const model = modelFor(modelId)
  if (!model) return null
  const end = lastOfPhase(model, phase)
  if (end < 0) return null
  const base = courseFromModel(model)
  return {
    ...base,
    id,
    kind: 'practice',
    name,
    noun: name.toLowerCase(),
    blurb,
    end,
    minutes: Math.max(2, Math.round((model.timeMinutes.max * (end + 1)) / model.steps.length)),
    level,
    next,
  }
}

const crane = modelFor('origami-crane')
const dart = modelFor('paper-plane-dart')

/** The two bases the crane is built on, to practise on their own. */
export const PRACTICE: Course[] = [
  practice('square-base', 'origami-crane', 'Square base', 'Square base', 'Where many models start.', 'Easy', 'bird-base'),
  practice('bird-base', 'origami-crane', 'Bird base', 'Bird base', 'The base of the crane.', 'Medium', 'origami-crane'),
].filter((c): c is Course => c !== null)

/** Models with moving paper, the best first. */
export const FEATURED: Course[] = [crane, dart].filter((m): m is Model => m !== undefined).map(courseFromModel)

/** Everything else in the library, shown as pictures of each step. */
export const OTHERS: Course[] = SEED_LIBRARY.filter((m) => !FEATURED.some((f) => f.id === m.id)).map(courseFromModel)

const ALL = new Map<string, Course>([...FEATURED, ...PRACTICE, ...OTHERS].map((c) => [c.id, c]))

export function courseById(id: string): Course | undefined {
  const known = ALL.get(id)
  if (known) return known
  const model = modelFor(id)
  if (!model) return undefined
  const course = courseFromModel(model)
  ALL.set(id, course)
  return course
}

export function courseForModel(model: Model): Course {
  return courseById(model.id) ?? courseFromModel(model)
}

/** The phases of a course, read from its Steps: each run of Steps with the same phase is one. */
export function phasesFor(course: Course): Phase[] {
  const phases: Phase[] = []
  course.model.steps.forEach((step, i) => {
    if (i > course.end) return
    const name = step.phase ?? 'Steps'
    const last = phases[phases.length - 1]
    if (last && last.name === name) last.to = i
    else phases.push({ name, from: i, to: i })
  })
  return phases
}

export function phaseOf(course: Course, i: number): Phase {
  const phases = phasesFor(course)
  return phases.find((p) => i >= p.from && i <= p.to) ?? phases[phases.length - 1]!
}

export function tipFor(course: Course, i: number): string | null {
  return course.model.steps[i]?.tip ?? null
}

export function doneTextFor(course: Course): string {
  if (course.kind === 'practice') return 'Fold it two or three more times, and your hands will know it.'
  return CONTENT[course.model.id]?.done ?? 'Well done. Each one you fold comes out a little crisper.'
}

/**
 * The camera for Step i of a Model (i equal to the Step count is the finished model). Flat work is
 * seen from above, shaping lower down, the finished model as a portrait.
 */
export function viewFor(model: Model, i: number, flat: boolean): StageView {
  const n = model.steps.length
  const own = CONTENT[model.id]?.view
  if (own) return own(i, n, model)
  if (i >= n - 1) return { az: -40, el: 26 }
  return flat ? TOP : { az: -28, el: 40 }
}

/** What the paper looks like, in words, for the "Before you start" list. */
export function paperWords(model: Model): { title: string; lead: string; detail: string } {
  const { shape, sheets, size, weight } = model.paper
  const cm = size.match(/^(\d+(?:\.\d+)?)\s*cm\s*x\s*(\d+(?:\.\d+)?)\s*cm/i)
  const sizeWords = cm ? (cm[1] === cm[2] ? `${cm[1]} cm` : `${cm[1]} × ${cm[2]} cm`) : size
  const many = sheets > 1
  const kindOf: Record<string, string> = {
    square: many ? `${sheets} squares of paper` : 'one square of paper',
    rectangle: many ? `${sheets} sheets of paper` : 'one sheet of paper',
    a4: many ? `${sheets} sheets of A4 paper` : 'one sheet of A4 paper',
    letter: many ? `${sheets} sheets of Letter paper` : 'one sheet of Letter paper',
    circle: many ? `${sheets} circles of paper` : 'one circle of paper',
  }
  const title = `Get ${kindOf[shape] ?? 'your paper'}`
  let lead: string
  if (shape === 'square') lead = many ? `${sheets} squares, ${sizeWords}.` : `A ${sizeWords} square.`
  else if (shape === 'letter') lead = 'US Letter, 8.5 × 11 in.'
  else if (shape === 'a4') lead = 'A4, 21 × 29.7 cm.'
  else lead = `${sizeWords.charAt(0).toUpperCase()}${sizeWords.slice(1)}.`
  const detail =
    weight === 'kami'
      ? 'Origami paper, colour on one side and white on the other.'
      : weight === 'printer' || weight === 'copy'
        ? 'Plain printer paper is fine.'
        : weight === 'cardstock'
          ? 'Cardstock, so it holds its shape.'
          : model.paper.notes ?? ''
  return { title, lead, detail }
}
