// What the app says about each thing to fold: short names, phases, tips and camera angles. The
// Models themselves (steps, paper, time) come from the seed library in @origami/core.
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
  phases?: Phase[]
  tips?: Record<number, string>
  done?: string
  /** Camera per Step index (n Steps). Index n is the finished model. */
  view?: (i: number, n: number) => StageView
}

const TOP: StageView = { az: -12, el: 62 }

const CONTENT: Record<string, ModelContent> = {
  'origami-crane': {
    name: 'Crane',
    noun: 'crane',
    blurb: 'The classic. A bird with open wings, from one square.',
    phases: [
      { name: 'Creases', from: 0, to: 3 },
      { name: 'Square base', from: 4, to: 4 },
      { name: 'Bird base', from: 5, to: 9 },
      { name: 'Shape', from: 10, to: 13 },
    ],
    tips: {
      4: 'Use the creases you made. When you push the sides in, the paper wants to collapse by itself.',
      8: 'This is the hardest move. Lift the flap slowly and let the creases from the last step guide it.',
      9: 'Turn the model over first. Then do the kite folds, the top fold and the squash again.',
      11: 'Open the layers a little, push the point up between them, then press it flat.',
      12: 'Keep the head small. Pinch near the tip and fold it down inside the neck.',
    },
    done: 'Pull the wings apart a little and press the base flat, so it stands. Then give it to someone.',
    view: (i, n) => {
      if (i >= n - 1) return { az: -52, el: 20, stand: true }
      if (i === n - 2) return { az: -28, el: 40 }
      if (i >= 10) return { az: -30, el: 36 }
      return TOP
    },
  },
  'paper-plane-dart': {
    name: 'Paper plane',
    noun: 'plane',
    blurb: 'A few sharp folds, and it flies fast and straight.',
    phases: [
      { name: 'Crease', from: 0, to: 0 },
      { name: 'Nose', from: 1, to: 2 },
      { name: 'Wings', from: 3, to: 5 },
    ],
    tips: {
      1: 'Line each top edge up with the centre crease exactly. A gap makes the plane turn.',
      3: 'Keep the folded flaps on the outside.',
      4: 'Make both wings the same size, or the plane rolls.',
    },
    done: 'Hold it under the body and throw it gently forward. If it dives, bend the back of both wings up a little.',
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
    moving: hasPaper(model),
  }
}

function practice(id: string, modelId: string, name: string, end: number, blurb: string, level: string, next: string): Course | null {
  const model = modelFor(modelId)
  if (!model) return null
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
  practice('square-base', 'origami-crane', 'Square base', 4, 'The first five steps. Many models start here.', 'Easy', 'bird-base'),
  practice('bird-base', 'origami-crane', 'Bird base', 9, 'The base for the crane and many birds.', 'Medium', 'origami-crane'),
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

export function phasesFor(course: Course): Phase[] {
  const own = CONTENT[course.model.id]?.phases
  const phases = own ?? [{ name: 'Steps', from: 0, to: course.model.steps.length - 1 }]
  return phases.filter((p) => p.from <= course.end).map((p) => ({ ...p, to: Math.min(p.to, course.end) }))
}

export function phaseOf(course: Course, i: number): Phase {
  const phases = phasesFor(course)
  return phases.find((p) => i >= p.from && i <= p.to) ?? phases[phases.length - 1]!
}

export function tipFor(course: Course, i: number): string | null {
  return CONTENT[course.model.id]?.tips?.[i] ?? null
}

export function doneTextFor(course: Course): string {
  if (course.kind === 'practice') return 'Fold it two or three more times. Soon your hands will know it.'
  return CONTENT[course.model.id]?.done ?? course.model.tips[0] ?? 'Well done. Fold another one, and it gets easier every time.'
}

/**
 * The camera for Step i of a Model (i equal to the Step count is the finished model). Flat work is
 * seen from above, shaping lower down, the finished model as a portrait.
 */
export function viewFor(model: Model, i: number, flat: boolean): StageView {
  const n = model.steps.length
  const own = CONTENT[model.id]?.view
  if (own) return own(i, n)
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
