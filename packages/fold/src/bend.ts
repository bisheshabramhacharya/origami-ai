import { type DisplayEdge, type DisplayFace, type DisplayMesh, type DisplayOptions, boxOfFaces, displayMesh, displayParts } from './display'
import { type Vec2, type Vec3, add3, cross3, dist3, dot3, len3, lerp2, lerp3, norm3, scale3, signedArea, sub3, v3 } from './geometry'
import { type FoldState, edgeFaces, faceLevels } from './state'

/**
 * Bending paper on the way, for display only. The verified states and `stateAt` are not changed:
 * this only redraws the paper between them.
 *
 * Each group of moving faces that turns about one straight hinge is cut into strips parallel to the
 * hinge and curved with a constant curvature, so the far edge lags behind the near edge by up to
 * MAX_LAG at the middle of the motion (scaled by sin(pi t), so none at the ends). The curve keeps
 * lengths, so a flat flap bends without stretching.
 *
 * For an approximate motion the engine blends positions in straight lines, which takes a flap that
 * turns over through its own hinge line. Here such a flap swings about the hinge instead (radius,
 * position along the hinge and angle are blended), toward the viewer unless the fold is a mountain.
 */

const MAX_LAG = (15 * Math.PI) / 180
const STRIPS = 8
const EPS = 1e-6
const LINE_TOLERANCE = 1e-3

interface Hinged {
  faces: number[]
  vertices: number[]
  origin: Vec3
  dir: Vec3
}

/** Moving faces joined by edges, each group with its hinge when that is one straight line. */
function hingedGroups(state: FoldState, start: Vec3[], end: Vec3[]): Hinged[] {
  const moves = state.faces.map((face) => face.some((vi) => dist3(start[vi]!, end[vi]!) > EPS))
  if (moves.every(Boolean) || !moves.some(Boolean)) return []
  const owners = edgeFaces(state)
  // Union the moving faces that share an edge.
  const parent = state.faces.map((_, f) => f)
  const find = (f: number): number => (parent[f] === f ? f : (parent[f] = find(parent[f]!)))
  for (const fs of owners.values()) {
    if (fs.length === 2 && moves[fs[0]!] && moves[fs[1]!]) parent[find(fs[0]!)] = find(fs[1]!)
  }
  const groups = new Map<number, number[]>()
  state.faces.forEach((_, f) => {
    if (!moves[f]) return
    const root = find(f)
    groups.set(root, [...(groups.get(root) ?? []), f])
  })
  const stillVertices = new Set(state.faces.flatMap((face, f) => (moves[f] ? [] : face)))
  const out: Hinged[] = []
  for (const faces of groups.values()) {
    const inGroup = new Set(faces)
    const vertices = [...new Set(faces.flatMap((f) => state.faces[f]!))]
    // Hinge points: vertices the group shares with paper that stays.
    const hinge = vertices.filter((vi) => stillVertices.has(vi)).map((vi) => start[vi]!)
    const hasHingeEdge = [...owners.values()].some((fs) => fs.length === 2 && inGroup.has(fs[0]!) !== inGroup.has(fs[1]!))
    if (!hasHingeEdge || hinge.length < 2) continue
    let a = hinge[0]!
    let b = hinge[0]!
    for (const p of hinge) for (const q of hinge) if (dist3(p, q) > dist3(a, b)) [a, b] = [p, q]
    if (dist3(a, b) < EPS) continue
    const dir = norm3(sub3(b, a))
    const off = (p: Vec3) => {
      const w = sub3(p, a)
      return len3(sub3(w, scale3(dir, dot3(w, dir))))
    }
    // Every point it shares with still paper must be on the line, or bending would tear it off.
    if (hinge.some((p) => off(p) > LINE_TOLERANCE)) continue
    out.push({ faces, vertices, origin: a, dir })
  }
  return out
}

/** Position along the hinge, distance from it, and angle about it in a fixed frame. */
function cylinder(g: Hinged, frame: [Vec3, Vec3], p: Vec3) {
  const w = sub3(p, g.origin)
  const u = dot3(w, g.dir)
  const radial = sub3(w, scale3(g.dir, u))
  return { u, r: len3(radial), a: Math.atan2(dot3(radial, frame[1]), dot3(radial, frame[0])) }
}

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))

function frameOf(dir: Vec3): [Vec3, Vec3] {
  const helper = Math.abs(dir.z) < 0.9 ? v3(0, 0, 1) : v3(1, 0, 0)
  const e1 = norm3(cross3(dir, helper))
  return [e1, cross3(dir, e1)]
}

/** A swing of the group's vertices about its hinge, from their start to their end positions. */
function swingOf(g: Hinged, start: Vec3[], end: Vec3[], viewerSide: 1 | -1) {
  const frame = frameOf(g.dir)
  const ends = g.vertices.map((vi) => {
    const s = cylinder(g, frame, start[vi]!)
    const e = cylinder(g, frame, end[vi]!)
    if (s.r < EPS) s.a = e.a
    if (e.r < EPS) e.a = s.a
    return { vi, s, e, turn: wrap(e.a - s.a), weight: s.r + e.r }
  })
  const total = ends.reduce((sum, x) => sum + x.weight, 0) || 1
  const mean = ends.reduce((sum, x) => sum + x.weight * Math.abs(x.turn), 0) / total
  let sign = Math.sign(ends.reduce((sum, x) => sum + x.weight * x.turn, 0)) || 1
  if (mean > Math.PI - 0.2) {
    // A half turn either way: go the way the fold goes, toward the viewer (+z) for a valley.
    const towardZ = ends.reduce((sum, x) => {
      if (x.s.r < EPS) return sum
      const radial = add3(scale3(frame[0], Math.cos(x.s.a)), scale3(frame[1], Math.sin(x.s.a)))
      return sum + x.weight * cross3(g.dir, radial).z
    }, 0)
    if (Math.abs(towardZ) > EPS) sign = Math.sign(towardZ) * viewerSide
  }
  const paths = new Map<number, (t: number) => Vec3>()
  for (const x of ends) {
    let turn = x.turn
    if (Math.abs(turn) > Math.PI - 0.2) turn = sign * Math.abs(turn)
    else if (Math.sign(turn) !== sign && Math.abs(turn) > Math.PI / 2) turn += sign * 2 * Math.PI
    paths.set(x.vi, (t) => {
      const a = x.s.a + turn * t
      const r = x.s.r + (x.e.r - x.s.r) * t
      const radial = add3(scale3(frame[0], Math.cos(a) * r), scale3(frame[1], Math.sin(a) * r))
      return add3(g.origin, add3(scale3(g.dir, x.s.u + (x.e.u - x.s.u) * t), radial))
    })
  }
  return paths
}

/** Which way the group turns at time t about its hinge (+1 with the right hand about `dir`), or 0. */
function turnSign(g: Hinged, at: (t: number) => Vec3[], t: number): number {
  const h = 1e-3
  const t0 = Math.max(0, t - h)
  const t1 = Math.min(1, t + h)
  const frame = frameOf(g.dir)
  const p0 = at(t0)
  const p1 = at(t1)
  let sum = 0
  for (const vi of g.vertices) {
    const a = cylinder(g, frame, p0[vi]!)
    const b = cylinder(g, frame, p1[vi]!)
    if (a.r < EPS || b.r < EPS) continue
    sum += (a.r + b.r) * wrap(b.a - a.a)
  }
  return Math.abs(sum) < 1e-12 ? 0 : Math.sign(sum)
}

/** Curve a point about the hinge: arc length r from the hinge, tangent turning by `curvature` per mm against `sign`. */
function bendPoint(g: Hinged, p: Vec3, curvature: number, sign: number): Vec3 {
  if (curvature === 0 || sign === 0) return p
  const w = sub3(p, g.origin)
  const u = dot3(w, g.dir)
  const radial = sub3(w, scale3(g.dir, u))
  const r = len3(radial)
  if (r < 1e-9) return p
  const out = scale3(radial, 1 / r)
  const ahead = cross3(g.dir, out)
  const along = Math.sin(curvature * r) / curvature
  const back = (1 - Math.cos(curvature * r)) / curvature
  return add3(add3(g.origin, scale3(g.dir, u)), add3(scale3(out, along), scale3(ahead, -sign * back)))
}

interface Corner {
  flat: Vec2
  pos: Vec3
  r: number
}

/** Cut a polygon where the distance from the hinge crosses `level`: the part nearer the hinge and the rest. */
function cut(poly: Corner[], level: number): [Corner[], Corner[]] {
  const near: Corner[] = []
  const far: Corner[] = []
  for (let i = 0; i < poly.length; i += 1) {
    const p = poly[i]!
    const q = poly[(i + 1) % poly.length]!
    if (p.r <= level) near.push(p)
    if (p.r >= level) far.push(p)
    if ((p.r - level) * (q.r - level) < 0) {
      const k = (level - p.r) / (q.r - p.r)
      const x = { flat: lerp2(p.flat, q.flat, k), pos: lerp3(p.pos, q.pos, k), r: level }
      near.push(x)
      far.push(x)
    }
  }
  return [near, far]
}

const usable = (poly: Corner[]) => poly.length >= 3 && Math.abs(signedArea(poly.map((c) => c.flat))) > 1e-9

function newell(points: Vec3[]): Vec3 {
  let n = v3(0, 0, 0)
  for (let i = 0; i < points.length; i += 1) {
    const a = points[i]!
    const b = points[(i + 1) % points.length]!
    n = add3(n, v3((a.y - b.y) * (a.z + b.z), (a.z - b.z) * (a.x + b.x), (a.x - b.x) * (a.y + b.y)))
  }
  return norm3(n)
}

/**
 * The display mesh of a motion at time t with bending paper. At t = 0 and t = 1 (and wherever no
 * hinge is found) it is exactly `displayMesh(stateAt(t))`. Strips keep their face's `index` and `layer`.
 */
export function bentMeshes(
  stateAt: (t: number) => FoldState,
  exact: boolean,
  viewerSide: 1 | -1,
  options: DisplayOptions = {},
): (t: number) => DisplayMesh {
  let groups: Hinged[] | null = null
  let swings: Array<Map<number, (t: number) => Vec3>> = []
  const setup = () => {
    if (groups) return
    const start = stateAt(0)
    const end = stateAt(1).folded
    groups = hingedGroups(start, start.folded, end)
    swings = exact ? [] : groups.map((g) => swingOf(g, start.folded, end, viewerSide))
  }
  const positionsAt = (t: number) => {
    const state = stateAt(t)
    const folded = state.folded.map((p) => ({ ...p }))
    swings.forEach((paths) => paths.forEach((path, vi) => (folded[vi] = path(t))))
    return { state, folded }
  }

  return (t) => {
    const u = Math.min(1, Math.max(0, t))
    if (u === 0 || u === 1) return displayMesh(stateAt(u), options)
    setup()
    if (groups!.length === 0) return displayMesh(stateAt(u), options)
    const { state, folded } = positionsAt(u)
    const plain = displayMesh(state, options)
    const parts = displayParts(state, options)
    const groupOf = new Map<number, number>()
    groups!.forEach((g, gi) => g.faces.forEach((f) => groupOf.set(f, gi)))

    const faces: DisplayFace[] = []
    const edges: DisplayEdge[] = []
    const lag = MAX_LAG * Math.sin(Math.PI * u)
    const bends = groups!.map((g) => {
      const radius = (p: Vec3) => {
        const w = sub3(p, g.origin)
        return len3(sub3(w, scale3(g.dir, dot3(w, g.dir))))
      }
      const reach = Math.max(...g.vertices.map((vi) => radius(folded[vi]!)))
      const sign = turnSign(g, (s) => positionsAt(s).folded, u)
      const curvature = reach > EPS ? lag / reach : 0
      const levels = [...Array(STRIPS - 1).keys()].map((k) => (reach * (k + 1)) / STRIPS)
      return { g, radius, sign, curvature, levels }
    })

    for (const shown of plain.faces) {
      const f = shown.index
      const gi = groupOf.get(f)
      if (gi === undefined) {
        faces.push(shown)
        continue
      }
      const b = bends[gi]!
      let rest: Corner[] = state.faces[f]!.map((vi) => ({ flat: state.vertices[vi]!, pos: folded[vi]!, r: b.radius(folded[vi]!) }))
      const pieces: Corner[][] = []
      for (const level of b.levels) {
        const [near, far] = cut(rest, level)
        if (usable(near)) pieces.push(near)
        rest = far
      }
      if (usable(rest)) pieces.push(rest)
      for (const piece of pieces) {
        const points = piece.map((c) => bendPoint(b.g, c.pos, b.curvature, b.sign))
        const normal = newell(points)
        const lift = scale3(normal, (state.faceSides[f] ?? 1) * parts.levels[f]! * parts.gap)
        faces.push({
          index: f,
          points: points.map((p) => add3(p, lift)),
          flat: piece.map((c) => ({ ...c.flat })),
          normal,
          layer: parts.levels[f]!,
        })
      }
    }

    for (const e of parts.edges) {
      const gi = e.face === undefined ? undefined : groupOf.get(e.face)
      if (gi === undefined) {
        edges.push({ kind: e.kind, from: add3(folded[e.a]!, e.lift), to: add3(folded[e.b]!, e.lift) })
        continue
      }
      // Split the crease where it crosses the strips, so it follows the curve.
      const b = bends[gi]!
      const p = folded[e.a]!
      const q = folded[e.b]!
      const rp = b.radius(p)
      const rq = b.radius(q)
      const ks = [0, 1, ...b.levels.filter((l) => (l - rp) * (l - rq) < 0).map((l) => (l - rp) / (rq - rp))].sort((x, y) => x - y)
      for (let i = 1; i < ks.length; i += 1) {
        edges.push({
          kind: e.kind,
          from: bendPoint(b.g, lerp3(p, q, ks[i - 1]!), b.curvature, b.sign),
          to: bendPoint(b.g, lerp3(p, q, ks[i]!), b.curvature, b.sign),
        })
      }
    }
    return { faces, edges, box: boxOfFaces(faces) }
  }
}

/**
 * Display only, not verified: a reverse fold, drawn as the person sees it done. The flap does not
 * stand up off the table like a hinge: it swings round in the plane of the model, the short way,
 * while its layers open a little and close again. Each moving point turns about the middle of the
 * fold line, blended from its start (turned forward) to its end (turned back), so the flap keeps its
 * length all the way. Null when the paper is not flat at both ends, or nothing moves.
 */
export function slideMeshes(
  stateAt: (t: number) => FoldState,
  options: DisplayOptions = {},
): ((t: number) => DisplayMesh) | null {
  const start = stateAt(0)
  const end = stateAt(1)
  const flatAt = (s: FoldState) => s.folded.every((p) => Math.abs(p.z) < 1e-3)
  if (!flatAt(start) || !flatAt(end)) return null
  const moves = start.folded.map((p, vi) => dist3(p, end.folded[vi]!) > EPS)
  if (!moves.some(Boolean)) return null
  const movingFaces = start.faces.map((face) => face.some((vi) => moves[vi]))
  // The fold line: points of moving faces that stay. The flap turns about their middle.
  const hinge = [...new Set(start.faces.flatMap((face, f) => (movingFaces[f] ? face.filter((vi) => !moves[vi]) : [])))]
  if (hinge.length === 0) return null
  const c = hinge.reduce((sum, vi) => add3(sum, scale3(start.folded[vi]!, 1 / hinge.length)), v3(0, 0, 0))
  const movingVertices = moves.map((m, vi) => (m ? vi : -1)).filter((vi) => vi >= 0)
  const mean = (ps: Vec3[]) => ps.reduce((sum, p) => add3(sum, scale3(p, 1 / ps.length)), v3(0, 0, 0))
  const cs = sub3(mean(movingVertices.map((vi) => start.folded[vi]!)), c)
  const ce = sub3(mean(movingVertices.map((vi) => end.folded[vi]!)), c)
  const turn = Math.atan2(cs.x * ce.y - cs.y * ce.x, cs.x * ce.x + cs.y * ce.y)
  const spin = (p: Vec3, a: number): Vec3 => {
    const q = sub3(p, c)
    return v3(c.x + q.x * Math.cos(a) - q.y * Math.sin(a), c.y + q.x * Math.sin(a) + q.y * Math.cos(a), 0)
  }
  // The layers open a little on the way: the upper half of the flap's layers lifts, the lower half drops.
  const levels = faceLevels(start)
  const flapLevels = levels.filter((_, f) => movingFaces[f]).sort((a, b) => a - b)
  const middle = flapLevels[Math.floor(flapLevels.length / 2)] ?? 0
  const side = new Map<number, number>()
  start.faces.forEach((face, f) => {
    if (!movingFaces[f]) return
    for (const vi of face) if (!side.has(vi)) side.set(vi, levels[f]! >= middle ? 1 : -1)
  })
  return (t) => {
    const u = Math.min(1, Math.max(0, t))
    if (u === 0 || u === 1) return displayMesh(stateAt(u), options)
    const state = stateAt(u)
    const w = u * u * (3 - 2 * u)
    const open = 0.04 * Math.sin(Math.PI * u)
    state.folded = state.folded.map((p, vi) => {
      if (!moves[vi]) return start.folded[vi]!
      const a = spin(start.folded[vi]!, turn * u)
      const b = spin(end.folded[vi]!, turn * (u - 1))
      const q = lerp3(a, b, w)
      const r = len3(sub3(start.folded[vi]!, c))
      return v3(q.x, q.y, (side.get(vi) ?? 1) * open * r)
    })
    return displayMesh(state, options)
  }
}

/**
 * Where the person sits, for display: a unit vector from the paper toward their eyes. They sit at
 * the bottom edge (-y) and look down at about 64°, as the app's stage shows flat work.
 */
export const DISPLAY_VIEWER: Vec3 = norm3(v3(0, -0.44, 0.9))

/** How long a turn-over lingers with its face toward the viewer before it goes over its edge. */
const TURN_LINGER = 0.1
/** How far a turn-over may swing round to show the viewer its face halfway (radians). */
const TURN_YAW = (40 * Math.PI) / 180
/** How high the paper hovers over the table at the middle of a turn-over (mm). */
const TURN_HOVER = 4

const boxCentre = (ps: Vec3[]) => {
  let x0 = Infinity
  let x1 = -Infinity
  let y0 = Infinity
  let y1 = -Infinity
  let z0 = Infinity
  let z1 = -Infinity
  for (const p of ps) {
    x0 = Math.min(x0, p.x)
    x1 = Math.max(x1, p.x)
    y0 = Math.min(y0, p.y)
    y1 = Math.max(y1, p.y)
    z0 = Math.min(z0, p.z)
    z1 = Math.max(z1, p.z)
  }
  return v3((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2)
}

/** Rotation matrix (row-major) by `angle` about the unit axis `k`. */
function turnMatrix(k: Vec3, angle: number): number[] {
  const c = Math.cos(angle)
  const s = Math.sin(angle)
  const C = 1 - c
  return [
    c + k.x * k.x * C,
    k.x * k.y * C - k.z * s,
    k.x * k.z * C + k.y * s,
    k.y * k.x * C + k.z * s,
    c + k.y * k.y * C,
    k.y * k.z * C - k.x * s,
    k.z * k.x * C - k.y * s,
    k.z * k.y * C + k.x * s,
    c + k.z * k.z * C,
  ]
}
const mul = (m: number[], p: Vec3) => v3(m[0]! * p.x + m[1]! * p.y + m[2]! * p.z, m[3]! * p.x + m[4]! * p.y + m[5]! * p.z, m[6]! * p.x + m[7]! * p.y + m[8]! * p.z)
const matmul = (a: number[], b: number[]) => {
  const m = new Array<number>(9).fill(0)
  for (let r = 0; r < 3; r += 1) for (let c = 0; c < 3; c += 1) for (let k = 0; k < 3; k += 1) m[r * 3 + c]! += a[r * 3 + k]! * b[k * 3 + c]!
  return m
}

/**
 * Display only, not verified: turning the model over as a person does it. The engine's states are
 * a half turn of the whole model about a line on the table; on the way the paper turns about its
 * own middle (so it stays over where it lay), hovers a few mm above the table, and goes over the
 * way that shows the viewer its face: it tips toward them first, swings round a little so its face
 * looks their way halfway, and lingers there before it goes over its edge quickly and lies down.
 * Equal to `displayMesh(stateAt(t))` at t = 0 and t = 1. Null when the motion is not a half turn of
 * the whole model.
 */
export function turnMeshes(
  stateAt: (t: number) => FoldState,
  options: DisplayOptions & { viewer?: Vec3 } = {},
): ((t: number) => DisplayMesh) | null {
  const start = stateAt(0)
  const end = stateAt(1)
  const P = start.folded
  const Q = end.folded
  if (P.length === 0) return null
  const c0 = boxCentre(P)
  const c1 = boxCentre(Q)
  // A half turn about h: q - c1 = 2h(h·v) - v with v = p - c0, so (q - c1) + v = 2h(h·v).
  let best = v3(0, 0, 0)
  P.forEach((p, i) => {
    const s = add3(sub3(Q[i]!, c1), sub3(p, c0))
    if (len3(s) > len3(best)) best = s
  })
  if (len3(best) < 1e-6) return null
  const h = norm3(best)
  const halfTurn = (v: Vec3) => sub3(scale3(h, 2 * dot3(h, v)), v)
  if (P.some((p, i) => dist3(halfTurn(sub3(p, c0)), sub3(Q[i]!, c1)) > 1e-3)) return null
  // The way over that tips the face toward the viewer, and the swing that turns it their way.
  const viewer = norm3(options.viewer ?? DISPLAY_VIEWER)
  const flatViewer = v3(viewer.x, viewer.y, 0)
  const toward = len3(flatViewer) > 1e-6 ? norm3(flatViewer) : v3(0, -1, 0)
  const up = v3(0, 0, 1)
  const tip = cross3(h, up)
  const sense = len3(tip) < 1e-6 ? 1 : dot3(tip, toward) < -1e-9 ? -1 : 1
  const mid = scale3(tip, sense)
  const swing =
    len3(mid) < 1e-6
      ? 0
      : Math.max(-TURN_YAW, Math.min(TURN_YAW, Math.atan2(cross3(mid, toward).z, dot3(mid, toward))))
  const base = displayMesh(start, options)
  const floorStart = Math.min(...base.faces.flatMap((f) => f.points.map((p) => p.z)))
  const floorEnd = Math.min(...displayMesh(end, options).faces.flatMap((f) => f.points.map((p) => p.z)))

  return (t) => {
    const u = Math.min(1, Math.max(0, t))
    if (u === 0 || u === 1) return displayMesh(stateAt(u), options)
    const angle = sense * Math.PI * (u - TURN_LINGER * Math.sin(Math.PI * u))
    const m = matmul(turnMatrix(up, swing * Math.sin(Math.PI * u)), turnMatrix(h, angle))
    const centre = lerp3(c0, c1, u)
    const place = (p: Vec3) => add3(centre, mul(m, sub3(p, c0)))
    // The layer order of the nearer end, as `stateAt` gives it (the stack is upside down after halfway).
    const plain = displayMesh(stateAt(u), options)
    const faces: DisplayFace[] = base.faces.map((f, i) => ({
      ...f,
      points: f.points.map(place),
      flat: f.flat.map((q) => ({ ...q })),
      normal: mul(m, f.normal),
      layer: plain.faces[i]?.layer ?? f.layer,
    }))
    const edges: DisplayEdge[] = base.edges.map((e) => ({ kind: e.kind, from: place(e.from), to: place(e.to) }))
    // Hold it just off the table: its lowest point a few mm up halfway.
    const low = Math.min(...faces.flatMap((f) => f.points.map((p) => p.z)))
    const floor = floorStart + (floorEnd - floorStart) * u
    const lift = Math.max(0, floor - low) + TURN_HOVER * Math.sin(Math.PI * u)
    const raise = (p: Vec3) => v3(p.x, p.y, p.z + lift)
    for (const f of faces) f.points = f.points.map(raise)
    for (const e of edges) {
      e.from = raise(e.from)
      e.to = raise(e.to)
    }
    return { faces, edges, box: boxOfFaces(faces) }
  }
}
