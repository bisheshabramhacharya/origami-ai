// The paper as keyframes: for each Step, for each move, a few sampled frames of the fold engine's
// display mesh. `createPaper` turns them into scenes (one moment of one move) for the draw list.
import { type V2, type V3, vec } from './math'

export type FoldType = 'valley' | 'mountain' | 'turn' | 'rotate'

/** One sampled frame of a move. P: points (xyz), N: face normals (xyz), E: lines (kind, from xyz, to xyz), L: face layers. */
export interface Frame {
  P: number[]
  N: number[]
  E: number[]
  L?: number[]
}

/** One move (one engine action), sampled. All frames share the faces of the first. */
export interface MotionData {
  /** True when the engine's motion is the real one (rigid faces). */
  exact: boolean
  /** The engine's name for the action (valley, squash, turn-over, ...), or 'still'. */
  kind: string
  /** The engine's fold type, when it gives one. */
  foldType?: FoldType
  /** Points per face. */
  s: number[]
  /** Flat sheet coordinates of each point (xy, mm), for the paper texture. */
  u: number[]
  f: Frame[]
  /**
   * Bent paper on the way (the engine cuts moving faces into strips between the ends). Frames at
   * t = 0+, 1/12 ... 11/12, 1-; `parent` is the face in `f` each strip was cut from (-1 if none).
   */
  b?: { s: number[]; u: number[]; f: Frame[]; parent: number[] }
}

export interface StepData {
  m: MotionData[]
  /** Nothing moves in this Step. */
  still: boolean
}

/** Where the keyframes come from. `step(count)` is the finished model, shown on its own. */
export interface PaperSource {
  sheet: { w: number; h: number }
  count: number
  step(index: number): StepData
}

export type MoveKind = 'still' | 'turn' | 'rotate' | 'fold'

export interface MoveRecord {
  si: number
  mi: number
  m: MotionData
  offs: number[]
  F: number
  disp: Float32Array
  moving: boolean[]
  all: boolean
  kind: MoveKind
  foldType: 'valley' | 'mountain'
  arrow: { a: V3; m: V3; b: V3; len: number } | null
  foldScale: number
  exact: boolean
  isStatic: boolean
  /** Where each bent strip's points start. */
  bOffs: number[] | null
}

export interface SceneFace {
  p: V3[]
  uv: V2[]
  n: V3
  moving: boolean
  glow: number
  dim: number
  layer?: number
  /** One strip of paper the engine bent: drawn without its own outline, so the strips read as one sheet. */
  strip?: boolean
  /** For a strip: the face it was cut from (strips of one face share a number), else -1. */
  piece?: number
}

export interface SceneLine {
  t: number
  a: V3
  b: V3
  fade?: number
}

export interface Scene {
  faces: SceneFace[]
  lines: SceneLine[]
  ghost: V3[][] | null
  rec: MoveRecord
  minZ: number
  sheet: { w: number; h: number }
}

export interface PoseOptions {
  /** Anticipation lift of the moving flap (fraction of its travel). */
  pre?: number
  glow?: number
  dim?: number
  /** Stand a model that lies on its side upright, 0 to 1 (used when the engine cannot). */
  stand?: number
  standY?: number
}

export interface Paper {
  source: PaperSource
  sheet: { w: number; h: number }
  centre: V3
  count: number
  step(si: number): StepData
  rec(si: number, mi: number): MoveRecord
  pose(si: number, mi: number, e: number, o?: PoseOptions): Scene
  stepPoints(si: number): V3[]
  scenePoints(sc: Scene): V3[]
}

export function createPaper(source: PaperSource): Paper {
  const sheet = source.sheet
  const centre: V3 = [sheet.w / 2, sheet.h / 2, 0]
  const steps = new Map<number, StepData>()
  const cache = new Map<string, MoveRecord>()
  const step = (si: number): StepData => {
    let s = steps.get(si)
    if (!s) {
      s = source.step(si)
      steps.set(si, s)
    }
    return s
  }

  function rec(si: number, mi: number): MoveRecord {
    const key = si + ':' + mi
    const known = cache.get(key)
    if (known) return known
    const st = step(si)
    const m = st.m[Math.max(0, Math.min(st.m.length - 1, mi))]!
    const offs: number[] = []
    let vc = 0
    for (const n of m.s) {
      offs.push(vc)
      vc += n
    }
    const F = m.f.length - 1
    const P0 = m.f[0]!.P
    const PN = m.f[F]!.P
    const disp = new Float32Array(vc)
    for (let v = 0; v < vc; v++) disp[v] = Math.hypot(PN[v * 3]! - P0[v * 3]!, PN[v * 3 + 1]! - P0[v * 3 + 1]!, PN[v * 3 + 2]! - P0[v * 3 + 2]!)
    const moving = m.s.map((n, fi) => {
      let d = 0
      for (let i = 0; i < n; i++) d = Math.max(d, disp[offs[fi]! + i]!)
      return d > 2
    })
    const all = moving.length > 0 && moving.every(Boolean)
    const N0 = m.f[0]!.N
    const NN = m.f[F]!.N
    let flipAll = all
    let sameAll = all
    for (let fi = 0; fi < m.s.length; fi++) {
      const d = N0[fi * 3]! * NN[fi * 3]! + N0[fi * 3 + 1]! * NN[fi * 3 + 1]! + N0[fi * 3 + 2]! * NN[fi * 3 + 2]!
      if (d > -0.5) flipAll = false
      if (d < 0.99) sameAll = false
    }
    const isStatic = F === 0
    // What kind of move: the engine says so when it can; otherwise read it from the motion.
    let kind: MoveKind
    let foldType: 'valley' | 'mountain'
    let nv = 0
    let nm = 0
    const E0 = m.f[Math.min(F, 1)]!.E
    for (let j = 0; j < E0.length; j += 7) {
      if (E0[j] === 1) nv++
      else if (E0[j] === 2) nm++
    }
    foldType = nm > nv ? 'mountain' : 'valley'
    if (isStatic) kind = 'still'
    else if (m.foldType === 'turn' || m.kind === 'turn-over') kind = 'turn'
    else if (m.foldType === 'rotate' || m.kind === 'rotate') kind = 'rotate'
    else if (m.foldType === 'valley' || m.foldType === 'mountain') {
      kind = 'fold'
      foldType = m.foldType
    } else if (m.kind === 'mountain') {
      kind = 'fold'
      foldType = 'mountain'
    } else kind = flipAll ? 'turn' : sameAll && m.exact ? 'rotate' : 'fold'
    // Arrow: from the moving flap's weighted middle to where it lands, lifted in an arc.
    let arrow: MoveRecord['arrow'] = null
    if (!all && !isStatic && kind === 'fold') {
      let a: V3 = [0, 0, 0]
      let b: V3 = [0, 0, 0]
      let w = 0
      m.s.forEach((n, fi) => {
        if (!moving[fi]) return
        for (let i = 0; i < n; i++) {
          const v = offs[fi]! + i
          const d = disp[v]!
          a = vec.add(a, vec.mul([P0[v * 3]!, P0[v * 3 + 1]!, P0[v * 3 + 2]!], d))
          b = vec.add(b, vec.mul([PN[v * 3]!, PN[v * 3 + 1]!, PN[v * 3 + 2]!], d))
          w += d
        }
      })
      if (w > 0) {
        a = vec.mul(a, 1 / w)
        b = vec.mul(b, 1 / w)
        const L = vec.len(vec.sub(b, a))
        // A valley arrow arcs over the paper; a mountain arrow goes round the edge and behind it.
        const over = foldType === 'mountain' ? -1 : 1
        if (L > 12) arrow = { a: vec.add(a, [0, 0, 2]), m: vec.add(vec.mul(vec.add(a, b), 0.5), [0, 0, over * L * 0.5]), b: vec.add(b, [0, 0, 2]), len: L }
      }
    }
    let maxD = 0
    for (let v = 0; v < vc; v++) maxD = Math.max(maxD, disp[v]!)
    const size = Math.max(sheet.w, sheet.h)
    const foldScale = all ? 1.1 : Math.max(0.85, Math.min(1.25, 0.8 + (maxD / size) * 0.36))
    let bOffs: number[] | null = null
    if (m.b) {
      bOffs = []
      let c = 0
      for (const n of m.b.s) {
        bOffs.push(c)
        c += n
      }
    }
    const r: MoveRecord = { si, mi, m, offs, F, disp, moving, all, kind, foldType, arrow, foldScale, exact: m.exact, isStatic, bOffs }
    cache.set(key, r)
    return r
  }

  // One moment of a move. e is eased time (a little under 0 or over 1 is fine).
  function pose(si: number, mi: number, e: number, o: PoseOptions = {}): Scene {
    const r = rec(si, mi)
    const { m, disp } = r
    // Between the ends, the engine's bent strips when it has them; the plain faces otherwise.
    const bent = m.b && r.bOffs && e > 0 && e < 1 ? m.b : null
    const fr = bent ? bent.f : m.f
    const F = fr.length - 1
    const offs = bent ? r.bOffs! : r.offs
    const shape = bent ? bent.s : m.s
    const uvs = bent ? bent.u : m.u
    const fp = Math.max(-0.15, Math.min(1.15, e)) * F
    const i0 = Math.max(0, Math.min(F - 1 < 0 ? 0 : F - 1, Math.floor(fp)))
    const i1 = Math.min(F, i0 + 1)
    const w = F === 0 ? 0 : fp - i0
    const A = fr[i0]!.P
    const B = fr[i1]!.P
    // Old engines blend approximate moves in straight lines; lift those so they do not cut through.
    const swing = r.exact || m.b ? 0 : Math.sin(Math.PI * Math.max(0, Math.min(1, e))) * 0.3
    const lift = bent ? 0 : swing + (r.all ? 0 : o.pre || 0)
    const NA = fr[i0]!.N
    const NB = fr[i1]!.N
    const LA = fr[w < 0.5 ? i0 : i1]!.L
    // A face the engine cut into strips (it bends on the way) is drawn as one sheet.
    const pieces = new Map<number, number>()
    if (bent) for (const p of bent.parent) pieces.set(p, (pieces.get(p) ?? 0) + 1)
    const faces: SceneFace[] = shape.map((n, fi) => {
      const p: V3[] = []
      const uv: V2[] = []
      for (let i = 0; i < n; i++) {
        const v = offs[fi]! + i
        const k = v * 3
        p.push([A[k]! + (B[k]! - A[k]!) * w, A[k + 1]! + (B[k + 1]! - A[k + 1]!) * w, A[k + 2]! + (B[k + 2]! - A[k + 2]!) * w + (lift ? lift * disp[v]! : 0)])
        uv.push([uvs[v * 2]!, uvs[v * 2 + 1]!])
      }
      // The engine normal (the coloured side), then the drawn polygon's own normal on that side.
      const en: V3 = [
        NA[fi * 3]! + (NB[fi * 3]! - NA[fi * 3]!) * w,
        NA[fi * 3 + 1]! + (NB[fi * 3 + 1]! - NA[fi * 3 + 1]!) * w,
        NA[fi * 3 + 2]! + (NB[fi * 3 + 2]! - NA[fi * 3 + 2]!) * w,
      ]
      let g: V3 = [0, 0, 0]
      for (let i = 0; i < n; i++) {
        const a = p[i]!
        const b = p[(i + 1) % n]!
        g = vec.add(g, [(a[1] - b[1]) * (a[2] + b[2]), (a[2] - b[2]) * (a[0] + b[0]), (a[0] - b[0]) * (a[1] + b[1])])
      }
      // A face squashed to a line has no normal of its own: reuse the engine's, or face up.
      let nn: V3 = vec.len(g) > 1e-6 ? vec.norm(g) : vec.len(en) > 1e-6 ? vec.norm(en) : [0, 0, 1]
      if (vec.dot(nn, en) < 0) nn = vec.mul(nn, -1)
      const parent = bent ? bent.parent[fi]! : fi
      const mv = parent >= 0 && r.moving[parent]! && !r.all
      return { p, uv, n: nn, moving: mv, glow: mv ? o.glow || 0 : 0, dim: r.all || mv ? 0 : o.dim || 0, layer: LA?.[fi], strip: bent !== null && (pieces.get(bent.parent[fi]!) ?? 0) > 1, piece: bent ? bent.parent[fi]! : -1 }
    })
    const E = fr[Math.max(0, Math.min(F, Math.round(fp)))]!.E
    const lines: SceneLine[] = []
    for (let j = 0; j < E.length; j += 7) lines.push({ t: E[j]!, a: [E[j + 1]!, E[j + 2]!, E[j + 3]!], b: [E[j + 4]!, E[j + 5]!, E[j + 6]!] })
    // Landing outline of the moving faces.
    let ghost: V3[][] | null = null
    if (!r.all && !r.isStatic && r.kind === 'fold') {
      ghost = []
      const PF = m.f[r.F]!.P
      m.s.forEach((n, fi) => {
        if (!r.moving[fi]) return
        const q: V3[] = []
        for (let i = 0; i < n; i++) {
          const k = (r.offs[fi]! + i) * 3
          q.push([PF[k]!, PF[k + 1]!, PF[k + 2]! + 0.3])
        }
        ghost!.push(q)
      })
    }
    // Stand a finished model up (when the engine has no way to). o.stand goes from 0 to 1.
    if (o.stand) {
      const th = (o.stand * Math.PI) / 2
      const cs = Math.cos(th)
      const sn = Math.sin(th)
      const yc = o.standY ?? centre[1]
      const R = (q: V3): V3 => [q[0], yc + (q[1] - yc) * cs - q[2] * sn, (q[1] - yc) * sn + q[2] * cs]
      const Rn = (q: V3): V3 => [q[0], q[1] * cs - q[2] * sn, q[1] * sn + q[2] * cs]
      for (const f of faces) {
        f.p = f.p.map(R)
        f.n = Rn(f.n)
      }
      for (const l of lines) {
        l.a = R(l.a)
        l.b = R(l.b)
      }
      if (ghost) for (let g = 0; g < ghost.length; g++) ghost[g] = ghost[g]!.map(R)
    }
    let minZ = Infinity
    for (const f of faces) for (const q of f.p) minZ = Math.min(minZ, q[2])
    if (!Number.isFinite(minZ)) minZ = 0
    return { faces, lines, ghost, rec: r, minZ, sheet }
  }

  // The bounds of a whole step (all moves, start and end), for framing.
  function stepPoints(si: number): V3[] {
    const pts: V3[] = []
    for (const m of step(si).m) {
      const F = m.f.length - 1
      const mid = m.b ? m.b.f : m.f
      const G = mid.length - 1
      for (const f of [m.f[0]!, mid[Math.floor(G / 3)]!, mid[Math.floor(G / 2)]!, mid[Math.floor((G * 2) / 3)]!, m.f[F]!]) {
        let mz = Infinity
        for (let k = 2; k < f.P.length; k += 3) mz = Math.min(mz, f.P[k]!)
        const lift = -Math.min(0, mz)
        for (let k = 0; k < f.P.length; k += 3) pts.push([f.P[k]!, f.P[k + 1]!, f.P[k + 2]! + lift])
      }
    }
    return pts
  }

  function scenePoints(sc: Scene): V3[] {
    const lift = -Math.min(0, sc.minZ)
    const pts: V3[] = []
    for (const f of sc.faces) for (const q of f.p) pts.push([q[0], q[1], q[2] + lift])
    return pts
  }

  return { source, sheet, centre, count: source.count, step, rec, pose, stepPoints, scenePoints }
}
