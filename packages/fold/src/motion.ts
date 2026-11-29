import { type Affine3, affineFromFaceMap, apply3, compose3, rotation3 } from './affine'
import { type Vec3, centroid, dist3, lerp3, pointOnSegment, signedArea, sub3, v3 } from './geometry'
import { bentMeshes, slideMeshes, turnMeshes } from './bend'
import type { DisplayMesh } from './display'
import { geometryFromAngles } from './geometry-solve'
import type { FoldAction, FoldKind } from './language'
import { type FoldState, cloneState, faceCentroidFlat, faceMap, facesAtFlatPoint, flatPolygon, foldedPositionOf } from './state'

/** The kind of fold a motion shows, for drawing it: which way the paper turns, or the whole model moving. */
export type FoldType = 'valley' | 'mountain' | 'turn' | 'rotate'

/**
 * The fold type of an action, from its authoring data:
 * - valley and mountain folds: their own kind (as the viewer sees it);
 * - collapse, squash, petal: the first crease in `set` that folds (V or M), as authored on the coloured side;
 * - inside reverse: valley, since the flap's spine is pushed in and reads as a valley from outside;
 *   outside reverse: mountain, since the spine stays outside;
 * - turn-over: 'turn'; rotate: 'rotate';
 * - unfold and open: none, as they turn creases back rather than make them (read `kind`).
 */
export function foldTypeOf(action: FoldAction): FoldType | undefined {
  switch (action.kind) {
    case 'valley':
    case 'mountain':
      return action.kind
    case 'collapse':
    case 'squash':
    case 'petal': {
      const main = action.set.find((c) => c.assignment === 'V' || c.assignment === 'M')
      return main ? (main.assignment === 'V' ? 'valley' : 'mountain') : undefined
    }
    case 'inside-reverse':
      return 'valley'
    case 'outside-reverse':
      return 'mountain'
    case 'turn-over':
      return 'turn'
    case 'rotate':
      return 'rotate'
    case 'unfold':
    case 'open':
      return undefined
  }
}

/** How the paper moves during one action, from the state before it to the state after it. */
export interface ActionMotion {
  kind: FoldKind
  /** The fold type of the action that made the motion (see `foldTypeOf`). Absent when no action was given. */
  foldType?: FoldType
  /**
   * True when the motion is the real one: every face turns rigidly about its creases, so no face
   * changes shape on the way (simple folds, unfolds, opening, turning over, rotating). False for
   * compound folds, where the motion is a blend of positions between the two states.
   */
  exact: boolean
  /** The paper at time t, from 0 (before the action) to 1 (after it), on the faces of the state after. */
  stateAt(t: number): FoldState
  /**
   * Display only, not verified: the mesh at time t with the moving paper gently bent. Equal to
   * `displayMesh(stateAt(t))` at t = 0 and t = 1, and wherever the moving paper has no single straight
   * hinge. In between, moving faces are cut into strips along the hinge (each keeps its face's `index`,
   * `layer` and sheet coordinates) and curved, the far edge lagging behind. An approximate flap swings
   * about its hinge rather than through it. A reverse fold swings round in the plane of the model
   * instead, its layers opening a little on the way (`slideMeshes`). See bend.ts.
   */
  meshAt?(t: number): DisplayMesh
}

/** The times at which a motion is checked for exactness, and at which a view's frame is measured. */
export const MOTION_SAMPLES = [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9]
const TOLERANCE = 1e-3

/** The rotation part of an affine map as a unit quaternion [w, x, y, z] with w >= 0. */
function quaternion(m: number[]): [number, number, number, number] {
  const [m00, m01, m02, m10, m11, m12, m20, m21, m22] = m as [number, number, number, number, number, number, number, number, number]
  const tr = m00 + m11 + m22
  let q: [number, number, number, number]
  if (tr > 0) {
    const s = Math.sqrt(tr + 1) * 2
    q = [s / 4, (m21 - m12) / s, (m02 - m20) / s, (m10 - m01) / s]
  } else if (m00 > m11 && m00 > m22) {
    const s = Math.sqrt(1 + m00 - m11 - m22) * 2
    q = [(m21 - m12) / s, s / 4, (m01 + m10) / s, (m02 + m20) / s]
  } else if (m11 > m22) {
    const s = Math.sqrt(1 + m11 - m00 - m22) * 2
    q = [(m02 - m20) / s, (m01 + m10) / s, s / 4, (m12 + m21) / s]
  } else {
    const s = Math.sqrt(1 + m22 - m00 - m11) * 2
    q = [(m10 - m01) / s, (m02 + m20) / s, (m12 + m21) / s, s / 4]
  }
  return q[0] < 0 ? [-q[0], -q[1], -q[2], -q[3]] : q
}

const transpose = (m: number[]) => [m[0]!, m[3]!, m[6]!, m[1]!, m[4]!, m[7]!, m[2]!, m[5]!, m[8]!]

/**
 * The rigid path of one face from map `a` to map `b`: it turns about one axis through its centre
 * while the centre moves in a straight line.
 */
function rigidPath(a: Affine3, b: Affine3, centreFlat: Vec3, turnDegrees?: number): (t: number) => Affine3 {
  let half: number
  let axis: Vec3
  if (turnDegrees !== undefined) {
    // A rotation on the table: turn about the viewer's axis the way and the amount the action says,
    // which can be more than half a turn.
    half = (turnDegrees * Math.PI) / 360
    axis = v3(0, 0, 1)
  } else {
    // Otherwise the shortest turn from one map to the other.
    const r = compose3({ m: b.m, t: v3(0, 0, 0) }, { m: transpose(a.m), t: v3(0, 0, 0) }).m
    const [w, x, y, z] = quaternion(r)
    half = Math.acos(Math.min(1, w))
    const s = Math.sin(half)
    axis = s < 1e-12 ? v3(0, 0, 1) : v3(x / s, y / s, z / s)
  }
  const c0 = apply3(a, centreFlat)
  const c1 = apply3(b, centreFlat)
  return (t) => {
    const turn = rotation3(v3(0, 0, 0), axis, 2 * half * t)
    const c = lerp3(c0, c1, t)
    const shift = sub3(c, apply3(turn, c0))
    return compose3({ m: turn.m, t: shift }, a)
  }
}

/** The fold angle each edge of `after` had in `before`: the angle of the edge it lay on, or 0 inside a face. */
function anglesBefore(before: FoldState, after: FoldState): number[] {
  return after.edges.map((edge) => {
    const p = after.vertices[edge.vertices[0]]!
    const q = after.vertices[edge.vertices[1]]!
    for (const old of before.edges) {
      const a = before.vertices[old.vertices[0]]!
      const b = before.vertices[old.vertices[1]]!
      if (pointOnSegment(p, a, b) && pointOnSegment(q, a, b)) return old.foldAngle
    }
    return 0
  })
}

/**
 * The layer order and sides of the faces of `after` as they were in `before`. Every face of `after`
 * lies inside one face of `before` (actions only add creases); two faces keep the order of the faces
 * they lie in, and a face keeps the side its old face showed.
 */
export function layersBefore(before: FoldState, after: FoldState): { above: Array<[number, number]>; faceSides: Array<1 | -1> } {
  const parent = after.faces.map((_, f) => facesAtFlatPoint(before, faceCentroidFlat(after, f))[0] ?? -1)
  const children = new Map<number, number[]>()
  parent.forEach((p, f) => children.set(p, [...(children.get(p) ?? []), f]))
  const above: Array<[number, number]> = []
  for (const [u, l] of before.above) {
    for (const a of children.get(u) ?? []) for (const b of children.get(l) ?? []) above.push([a, b])
  }
  const faceSides = parent.map((p, f) => (p >= 0 ? before.faceSides[p]! : after.faceSides[f]!))
  return { above, faceSides }
}

/**
 * A collapse whose creases cannot all turn at one rate may still fold rigidly with its mountains
 * at one rate and its valleys at another (the square base: the book folds and the diagonal). For
 * each time t the mountains are at t, and the valleys at the rate where the faces agree, found by
 * search. Null when no such rate makes the faces agree.
 */
function collapseRates(
  after: FoldState,
  startAngles: number[],
  endAngles: number[],
  mismatchFor: (angles: number[]) => (t: number) => number,
): ((t: number) => number[]) | null {
  const group = after.edges.map((e, i) => (startAngles[i] === endAngles[i] ? -1 : e.assignment === 'V' ? 0 : e.assignment === 'M' ? 1 : -1))
  if (!group.includes(0) || !group.includes(1)) return null
  const ratesFor = (t: number, u: number) => group.map((g) => (g === 0 ? u : t))
  const mismatch = (t: number, u: number) => {
    const rate = ratesFor(t, u)
    return mismatchFor(startAngles.map((a, i) => a + (endAngles[i]! - a) * rate[i]!))(t)
  }
  const refine = (t: number, lo: number, hi: number) => {
    for (let i = 0; i < 50; i += 1) {
      const m1 = lo + (hi - lo) / 3
      const m2 = hi - (hi - lo) / 3
      if (mismatch(t, m1) < mismatch(t, m2)) hi = m2
      else lo = m1
    }
    return (lo + hi) / 2
  }
  // Follow the valleys' rate from 0 to 1 in small steps, each search starting where the last ended.
  const N = 40
  const table = [0]
  for (let k = 1; k < N; k += 1) {
    const t = k / N
    const prev = table[k - 1]!
    let best = prev
    let bestMis = Infinity
    for (let j = 0; j <= 20; j += 1) {
      const u = Math.min(1, prev + (j / 20) * 0.25)
      const m = mismatch(t, u)
      if (m < bestMis) {
        bestMis = m
        best = u
      }
    }
    const u = refine(t, Math.max(prev, best - 0.0125), Math.min(1, best + 0.0125))
    if (mismatch(t, u) > TOLERANCE) return null
    table.push(u)
  }
  table.push(1)
  return (t) => {
    const x = Math.min(1, Math.max(0, t)) * N
    const k = Math.min(N - 1, Math.floor(x))
    const guess = table[k]! + (table[k + 1]! - table[k]!) * (x - k)
    if (t <= 0 || t >= 1) return ratesFor(t, Math.min(1, Math.max(0, t)))
    const span = Math.max(1e-3, Math.abs(table[k + 1]! - table[k]!))
    return ratesFor(t, refine(t, Math.max(0, guess - span), Math.min(1, guess + span)))
  }
}

const maxDistance = (a: Vec3[], b: Vec3[]) => a.reduce((m, p, i) => Math.max(m, dist3(p, b[i]!)), 0)

/**
 * The motion of one action. Both states come from the engine: `after` is `before` with the action
 * applied. The motion runs on the faces of `after`, so a crease the action makes is there from the start.
 */
export function actionMotion(
  before: FoldState,
  after: FoldState,
  kind: FoldKind,
  options: {
    /** For a `rotate` action: its degrees, counter-clockwise as the viewer sees it, so a turn of more than 180° plays the long way. */
    turnDegrees?: number
    /** The action itself, for its fold type. */
    action?: FoldAction
  } = {},
): ActionMotion {
  const startPositions = after.vertices.map((p, vi) => foldedPositionOf(before, p) ?? after.folded[vi]!)
  const startAngles = anglesBefore(before, after)
  const endAngles = after.edges.map((e) => e.foldAngle)
  const start = cloneState(after)
  start.folded = startPositions
  start.edges.forEach((e, i) => (e.foldAngle = startAngles[i]!))
  // The paper before the action keeps the layer order and the sides it had then: the order after
  // the action holds for where the faces end up, not for where they start.
  const order = layersBefore(before, after)
  start.above = order.above
  start.faceSides = order.faceSides

  // The root face: the largest face that does not move, else the largest face.
  const area = (f: number) => Math.abs(signedArea(flatPolygon(after, f)))
  const faces = after.faces.map((_, f) => f)
  const still = faces.filter((f) => after.faces[f]!.every((vi) => dist3(startPositions[vi]!, after.folded[vi]!) < 1e-6))
  const pool = still.length > 0 ? still : faces
  const root = pool.reduce((best, f) => (area(f) > area(best) ? f : best), pool[0]!)
  const c = centroid(flatPolygon(after, root))
  const rootPath = rigidPath(
    affineFromFaceMap(faceMap(start, root).toFolded),
    affineFromFaceMap(faceMap(after, root).toFolded),
    v3(c.x, c.y, 0),
    options.turnDegrees,
  )

  // How far along each crease is at time t. Most motions turn every crease at the same rate; a
  // collapse may need its valleys and mountains at different rates (see `collapseRates`).
  let rateAt = (t: number) => startAngles.map(() => t)
  const anglesAt = (t: number) => {
    const rate = rateAt(t)
    return startAngles.map((a, i) => a + (endAngles[i]! - a) * rate[i]!)
  }
  const rigidAt = (t: number) => {
    const trial = cloneState(after)
    const angles = anglesAt(t)
    trial.edges.forEach((e, i) => (e.foldAngle = angles[i]!))
    return { state: trial, result: geometryFromAngles(trial, root, rootPath(t)) }
  }
  // The rigid motion is the real one when it starts and ends at the engine's states and the creases
  // agree with each other all the way.
  const isExact = () =>
    maxDistance(rigidAt(0).result.folded, startPositions) < TOLERANCE &&
    maxDistance(rigidAt(1).result.folded, after.folded) < TOLERANCE &&
    MOTION_SAMPLES.every((t) => rigidAt(t).result.mismatch < TOLERANCE)
  let exact = isExact()
  if (!exact && kind === 'collapse') {
    const rates = collapseRates(after, startAngles, endAngles, (angles) => {
      const trial = cloneState(after)
      trial.edges.forEach((e, i) => (e.foldAngle = angles[i]!))
      return (t: number) => geometryFromAngles(trial, root, rootPath(t)).mismatch
    })
    if (rates) {
      rateAt = rates
      exact = isExact()
      if (!exact) rateAt = (t: number) => startAngles.map(() => t)
    }
  }

  const foldType = options.action ? foldTypeOf(options.action) : undefined
  const stateAt = (t: number): FoldState => {
    const u = Math.min(1, Math.max(0, t))
    if (u === 1) return cloneState(after)
    if (u === 0) return cloneState(start)
    // On the way, the layer order of the nearer end. Paper that moves together keeps its own order
    // (both ends agree on it); only how it sits against paper that stays changes, in mid-air.
    const near = u < 0.5 ? start : after
    if (exact) {
      const { state, result } = rigidAt(u)
      state.folded = result.folded
      state.above = near.above.map((p) => [...p] as [number, number])
      state.faceSides = [...near.faceSides]
      return state
    }
    const state = cloneState(near)
    const angles = anglesAt(u)
    state.edges.forEach((e, i) => (e.foldAngle = angles[i]!))
    state.folded = startPositions.map((p, vi) => lerp3(p, after.folded[vi]!, u))
    return state
  }
  return {
    kind,
    ...(foldType ? { foldType } : {}),
    exact,
    stateAt,
    meshAt:
      ((kind === 'inside-reverse' || kind === 'outside-reverse') && slideMeshes(stateAt)) ||
      (kind === 'turn-over' && turnMeshes(stateAt)) ||
      bentMeshes(stateAt, exact, foldType === 'mountain' ? -1 : 1),
  }
}
