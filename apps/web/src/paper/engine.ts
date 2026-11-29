// Feeds the paper renderer live from the fold engine: for each Step, each move is sampled into a
// few frames of the engine's display mesh. Nothing here works out geometry; it only samples it.
import * as core from '@origami/core'
import { type Model, stepPlayback } from '@origami/core'
import { type DisplayMesh, type FoldState, displayMesh } from '@origami/fold'
import { type FoldType, type Frame, type MotionData, type Paper, type PaperSource, type StepData, createPaper } from './model'

/** Frames sampled per move (plus the start). */
const SAMPLES = 12
const LINE_KIND: Record<string, number> = { valley: 1, mountain: 2, crease: 3 }

/**
 * What a move offers. The engine may add `foldType` and `meshAt` (paper that bends during an
 * approximate motion); both are optional here so this compiles with and without them.
 */
interface EngineMotion {
  kind: string
  exact: boolean
  stateAt(t: number): FoldState
  foldType?: unknown
  meshAt?: unknown
}

type Present = (mesh: DisplayMesh, model: Model) => DisplayMesh

/** The engine's way to stand a finished model upright, when it has one. */
export function presentFinishedFn(): Present | null {
  const fn = (core as unknown as Record<string, unknown>)['presentFinished']
  return typeof fn === 'function' ? (fn as Present) : null
}

function toFrame(mesh: DisplayMesh): Frame {
  const P: number[] = []
  const N: number[] = []
  const E: number[] = []
  let L: number[] | undefined
  for (const f of mesh.faces) {
    for (const q of f.points) P.push(q.x, q.y, q.z)
    N.push(f.normal.x, f.normal.y, f.normal.z)
    const layer = (f as { layer?: unknown }).layer
    if (typeof layer === 'number') (L ??= []).push(layer)
  }
  if (L && L.length !== mesh.faces.length) L = undefined
  for (const e of mesh.edges) E.push(LINE_KIND[e.kind] ?? 3, e.from.x, e.from.y, e.from.z, e.to.x, e.to.y, e.to.z)
  return { P, N, E, L }
}

function asFoldType(v: unknown): FoldType | undefined {
  return v === 'valley' || v === 'mountain' || v === 'turn' || v === 'rotate' ? v : undefined
}

function shapeOf(mesh: DisplayMesh) {
  return {
    s: mesh.faces.map((f) => f.points.length),
    u: mesh.faces.flatMap((f) => f.flat.flatMap((q) => [q.x, q.y])),
  }
}

function motionData(meshes: DisplayMesh[], exact: boolean, kind: string, foldType?: FoldType): MotionData {
  return { exact, kind, foldType, ...shapeOf(meshes[0]!), f: meshes.map(toFrame) }
}

/** True when every mesh has the same faces with the same number of points. */
function sameShape(meshes: DisplayMesh[]): boolean {
  const first = meshes[0]!
  return meshes.every((m) => m.faces.length === first.faces.length && m.faces.every((f, i) => f.points.length === first.faces[i]!.points.length))
}

/** Layers this far apart (mm) on still paper; the draw order comes from each face's layer. */
const STILL_GAP = { layerGapMm: 0.02 }

/** How close to the ends the bent frames start and stop (the engine gives plain paper at exactly 0 and 1). */
const EDGE = 1e-3

function sampleMotion(motion: EngineMotion, place?: (m: DisplayMesh) => DisplayMesh): MotionData {
  const kind = motion.kind
  const foldType = asFoldType(motion.foldType)
  const put = (m: DisplayMesh) => (place ? place(m) : m)
  const meshAt = typeof motion.meshAt === 'function' ? (motion.meshAt as (t: number) => DisplayMesh).bind(motion) : null
  const plainAt = (t: number) => put(displayMesh(motion.stateAt(t)))
  if (meshAt) {
    const all: DisplayMesh[] = []
    for (let i = 0; i <= SAMPLES; i++) all.push(put(meshAt(i / SAMPLES)))
    if (sameShape(all)) return motionData(all, motion.exact, kind, foldType)
    // The engine bends the paper in strips between the ends: plain paper at both ends, strips on the way.
    const bent: DisplayMesh[] = [put(meshAt(EDGE))]
    for (let i = 1; i < SAMPLES; i++) bent.push(all[i]!)
    bent.push(put(meshAt(1 - EDGE)))
    if (sameShape(bent)) {
      const ends = [all[0]!, all[SAMPLES]!]
      const out = motionData(ends, motion.exact, kind, foldType)
      // Each strip knows the face it was cut from: find that face among the plain ones.
      const at = new Map<number, number>()
      ends[0]!.faces.forEach((f, i) => at.set(f.index, i))
      out.b = { ...shapeOf(bent[0]!), f: bent.map(toFrame), parent: bent[0]!.faces.map((f) => at.get(f.index) ?? -1) }
      return out
    }
  }
  // Without bending paper: the engine's states, sampled.
  const meshes: DisplayMesh[] = []
  for (let i = 0; i <= SAMPLES; i++) meshes.push(plainAt(i / SAMPLES))
  // A move must keep its faces all the way through; if it does not, show it as a cut between two states.
  const used = sameShape(meshes) ? meshes : [meshes[meshes.length - 1]!, meshes[meshes.length - 1]!]
  return motionData(used, motion.exact, kind, foldType)
}

function stillStep(mesh: DisplayMesh): StepData {
  return { m: [motionData([mesh], true, 'still')], still: true }
}

/** The paper size of a Model's fold sequence, mm. */
function sheetOf(model: Model): { w: number; h: number } {
  const p = (model.foldSequence as { paper?: { widthMm?: number; heightMm?: number } } | undefined)?.paper
  return { w: p?.widthMm ?? 150, h: p?.heightMm ?? 150 }
}

/** True when every Step of the Model can be shown as moving paper. */
export function hasPaper(model: Model): boolean {
  if (!model.foldSequence) return false
  try {
    return model.steps.every((s) => stepPlayback(model, s.id) !== null)
  } catch {
    return false
  }
}

export interface ModelPaper extends Paper {
  model: Model
  /** The engine stood the finished model upright itself. */
  presented: boolean
  /** The finished model, upright when the engine can do that. */
  finishedIndex: number
}

const papers = new WeakMap<Model, ModelPaper | null>()

/** The paper for a Model, built lazily one Step at a time and cached. Null when it has no fold sequence. */
export function paperFor(model: Model): ModelPaper | null {
  if (papers.has(model)) return papers.get(model)!
  if (!hasPaper(model)) {
    papers.set(model, null)
    return null
  }
  const present = presentFinishedFn()
  const count = model.steps.length
  const finishedMesh = (): DisplayMesh => {
    const last = stepPlayback(model, model.steps[count - 1]!.id)!
    const mesh = displayMesh(last.after, STILL_GAP)
    return present ? present(mesh, model) : mesh
  }
  const source: PaperSource = {
    sheet: sheetOf(model),
    count,
    step(index: number): StepData {
      if (index >= count) return stillStep(finishedMesh())
      const pb = stepPlayback(model, model.steps[index]!.id)!
      const last = index === count - 1
      if (pb.motions.length === 0) {
        // The last Step shows the finished model; the engine may stand it up.
        if (last && present) return stillStep(finishedMesh())
        return stillStep(displayMesh(pb.after ?? pb.before, STILL_GAP))
      }
      // The last Step plays in the finished model's pose, so it ends as the Done screen shows it.
      const place = last && present ? (m: DisplayMesh) => present(m, model) : undefined
      return { m: pb.motions.map((m) => sampleMotion(m as EngineMotion, place)), still: false }
    },
  }
  const paper = createPaper(source)
  const out: ModelPaper = { ...paper, model, presented: present !== null, finishedIndex: count }
  papers.set(model, out)
  return out
}
