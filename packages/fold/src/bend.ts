import { type DisplayEdge, type DisplayFace, type DisplayMesh, type DisplayOptions, boxOfFaces, displayMesh, displayParts } from './display'
import { type Vec2, type Vec3, add3, cross3, dist3, dot3, len3, lerp2, lerp3, norm3, scale3, signedArea, sub3, v3 } from './geometry'
import { type FoldState, edgeFaces } from './state'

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
