// The draw list: one scene and one view in, a list of flat drawing operations out. Both back ends
// (Canvas 2D for the app, SVG for stills and picture checks) draw the same list.
import { type V2, type V3, type View, area2, ccw, clip, pointIn, shade, vec } from './math'
import type { Scene, SceneLine } from './model'

export interface PaperTheme {
  front: string
  back: string
  mat: string
  /** "r,g,b" of the mat's grid lines. */
  matLine: string
  /** Opacity of the mat's fine (1 cm) and strong (5 cm) grid lines. */
  gridFine?: number
  gridStrong?: number
  ink: string
  halo: string
  glow: string
  /** How dark a face's outline is against its fill (default 0.8). */
  edge?: number
  /** Opacity of the shadow each layer casts on the one under it (default 0.16). */
  layerShade?: number
  light?: V3
}

export interface DrawEffects {
  mat?: boolean
  /** The shadow on the mat (default on). */
  shadow?: boolean
  matAlpha?: number
  lineAlpha?: number
  ghostAlpha?: number
  arrowAlpha?: number
  arrowReveal?: number
}

/** The light the shadow falls along: steeper than the light on the paper, so the shadow stays under it. */
export const SHADOW_LIGHT: V3 = vec.norm([-0.3, 0.24, 0.92])

export type LineKind = 'valley' | 'mountain' | 'crease'

export type Op =
  | { op: 'mat'; top: V3[]; sides: V3[][]; lines: { a: V3; b: V3; strong: boolean }[]; color: string; line: string; alpha: number; grid: [number, number] }
  | { op: 'shadow'; polys: V2[][]; alpha: number; blur: number; contact: V2[][] }
  | {
      op: 'face'
      pts: V2[]
      fill: string
      grad: { x0: number; y0: number; x1: number; y1: number; c0: string; c1: string } | null
      tex: number[] | null
      texAlpha: number
      stroke: string
      /** A strip of bent paper: its outline is drawn in its own fill, to close the seam to the next strip. */
      seam?: boolean
      under: { dx: number; dy: number; alpha: number } | null
    }
  | { op: 'line'; kind: LineKind; a: V3; b: V3; alpha: number }
  | { op: 'ghost'; polys: V2[][]; alpha: number }
  | { op: 'arrow'; p0: V2; p1: V2; p2: V2; reveal: number; alpha: number; kind: 'valley' | 'mountain' }

interface Projected {
  i: number
  f: Scene['faces'][number]
  p3: V3[]
  s: V3[]
  s2: V2[]
  facing: boolean
  ns: V3
  bb: [number, number, number, number]
  depth: number
  area: number
}

export function drawList(scene: Scene, view: View, theme: PaperTheme, fx: DrawEffects = {}): Op[] {
  const ops: Op[] = []
  const L = vec.norm(theme.light || [-0.42, 0.34, 0.84])
  const lift = -Math.min(0, scene.minZ) // keep the model on the mat
  const P3 = (p: V3): V3 => [p[0], p[1], p[2] + lift]
  const { w: sw, h: sh } = scene.sheet
  const cx = sw / 2
  const cy = sh / 2

  // The cutting mat: a slab, so it has an edge. It reaches well past the paper, so a picture is all mat.
  if (fx.mat !== false) {
    const S = Math.max(sw, sh) * 2.6
    const step = 10
    const z = -0.6
    const th = 3.2 * (Math.max(sw, sh) / 150)
    const x0 = Math.floor((cx - S) / step) * step
    const y0 = Math.floor((cy - S) / step) * step
    const x1 = Math.ceil((cx + S) / step) * step
    const y1 = Math.ceil((cy + S) / step) * step
    const top: V3[] = [
      [x0, y0, z],
      [x1, y0, z],
      [x1, y1, z],
      [x0, y1, z],
    ]
    const sides: V3[][] = []
    const edges = [
      [0, 1],
      [1, 2],
      [2, 3],
      [3, 0],
    ] as const
    for (const [i, j] of edges) {
      const a = top[i]!
      const b = top[j]!
      const out = vec.norm(vec.cross(vec.sub(b, a), [0, 0, 1]))
      if (vec.dot(out, view.c) > 0.02) sides.push([a, b, [b[0], b[1], z - th], [a[0], a[1], z - th]].map((p) => view.project(p as V3)))
    }
    const lines: { a: V3; b: V3; strong: boolean }[] = []
    for (let x = x0; x <= x1 + 1e-6; x += step) lines.push({ a: view.project([x, y0, z]), b: view.project([x, y1, z]), strong: Math.round(x) % 50 === 0 })
    for (let y = y0; y <= y1 + 1e-6; y += step) lines.push({ a: view.project([x0, y, z]), b: view.project([x1, y, z]), strong: Math.round(y) % 50 === 0 })
    ops.push({ op: 'mat', top: top.map((p) => view.project(p)), sides, lines, color: theme.mat, line: theme.matLine, alpha: fx.matAlpha ?? 1, grid: [theme.gridFine ?? 0.16, theme.gridStrong ?? 0.4] })
  }

  // Faces, projected.
  const F: Projected[] = scene.faces.map((f, i) => {
    const p3 = f.p.map(P3)
    const s = p3.map((p) => view.project(p))
    const facing = vec.dot(f.n, view.c) >= 0
    const ns = facing ? f.n : vec.mul(f.n, -1)
    const s2 = ccw(s.map((q) => [q[0], q[1]] as V2))
    let x0 = Infinity
    let x1 = -Infinity
    let y0 = Infinity
    let y1 = -Infinity
    let dz = 0
    for (const q of s) {
      x0 = Math.min(x0, q[0])
      x1 = Math.max(x1, q[0])
      y0 = Math.min(y0, q[1])
      y1 = Math.max(y1, q[1])
      dz += q[2]
    }
    return { i, f, p3, s, s2, facing, ns, bb: [x0, y0, x1, y1], depth: dz / s.length, area: Math.abs(area2(s2)) }
  })
  // Depth at a screen point, on a face's plane (larger is nearer).
  const depthAt = (F1: Projected, x: number, y: number) => {
    const p0 = F1.s[0]!
    const a = F1.s[0]!
    const b = F1.s[1]!
    const c = F1.s[2] || F1.s[0]!
    const u: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]
    const v: V3 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]]
    const nn = vec.cross(u, v)
    if (Math.abs(nn[2]) < 1e-9) return F1.depth
    return p0[2] - (nn[0] * (x - p0[0]) + nn[1] * (y - p0[1])) / nn[2]
  }
  // Painter's order: for each overlapping pair, compare depth at a point in the overlap. Two faces
  // that lie in one plane go by the engine's layer order when it gives one.
  const N = F.length
  const after: number[][] = Array.from({ length: N }, () => [])
  const indeg = new Array<number>(N).fill(0)
  const tinyArea = 0.08 * view.scale * view.scale * 0.01 + 0.02
  for (let i = 0; i < N; i++)
    for (let j = i + 1; j < N; j++) {
      const A = F[i]!
      const B = F[j]!
      if (A.bb[2] <= B.bb[0] || B.bb[2] <= A.bb[0] || A.bb[3] <= B.bb[1] || B.bb[3] <= A.bb[1]) continue
      if (A.area < 0.05 || B.area < 0.05) continue
      const I = clip(A.s2, B.s2)
      if (I.length < 3 || Math.abs(area2(I)) < tinyArea) continue
      let x = 0
      let y = 0
      for (const q of I) {
        x += q[0]
        y += q[1]
      }
      x /= I.length
      y /= I.length
      const da = depthAt(A, x, y)
      const db = depthAt(B, x, y)
      const la = A.f.layer
      const lb = B.f.layer
      let aBelow: boolean
      // Depth decides. The engine lifts each layer off the one under it along the side it was stacked
      // on, so stacked layers differ in depth too, also once a stack stands up or turns its underside
      // to the viewer (an opened wing), where a higher layer number is not nearer. The layer only
      // breaks a tie.
      const layered = la !== undefined && lb !== undefined && la !== lb
      if (Math.abs(da - db) > 1e-4) aBelow = da < db
      else if (layered) aBelow = la! < lb!
      else continue
      if (aBelow) {
        after[i]!.push(j)
        indeg[j]!++
      } else {
        after[j]!.push(i)
        indeg[i]!++
      }
    }
  const order: number[] = []
  const done = new Array<boolean>(N).fill(false)
  const ready: number[] = []
  for (let i = 0; i < N; i++) if (!indeg[i]) ready.push(i)
  while (order.length < N) {
    if (!ready.length) {
      // A cycle: take the farthest face that is left.
      let best = -1
      for (let i = 0; i < N; i++) if (!done[i] && (best < 0 || F[i]!.depth < F[best]!.depth)) best = i
      ready.push(best)
    }
    ready.sort((a, b) => F[b]!.depth - F[a]!.depth)
    const i = ready.pop()!
    if (done[i]) continue
    done[i] = true
    order.push(i)
    for (const j of after[i]!) if (--indeg[j]! === 0 && !done[j]) ready.push(j)
  }

  // Shadow of the model on the mat. It falls along a steep light, so it stays under the paper, and
  // paper held off the table casts a smaller, fainter, softer shadow the higher it is (a soft light).
  const sizeK = 150 / Math.max(sw, sh)
  let height = 0
  let low = Infinity
  for (const f of F)
    for (const p of f.p3) {
      height = Math.max(height, p[2])
      low = Math.min(low, p[2])
    }
  if (!Number.isFinite(low)) low = 0
  const fall = (p: V3): V3 => {
    const t = p[2] / SHADOW_LIGHT[2]
    return [p[0] - SHADOW_LIGHT[0] * t, p[1] - SHADOW_LIGHT[1] * t, -0.6]
  }
  let sx = 0
  let sy = 0
  let sn = 0
  for (const f of F)
    for (const p of f.p3) {
      const q = fall(p)
      sx += q[0]
      sy += q[1]
      sn++
    }
  sx /= sn || 1
  sy /= sn || 1
  const shadow = F.map((f) =>
    ccw(
      f.p3.map((p) => {
        const q = fall(p)
        const k = Math.min(0.3, Math.max(0, p[2]) * sizeK * 0.004)
        const s = view.project([q[0] + (sx - q[0]) * k, q[1] + (sy - q[1]) * k, -0.6])
        return [s[0], s[1]] as V2
      }),
    ),
  )
  const hover = Math.max(0, low) * sizeK
  if (fx.shadow !== false)
    ops.push({
      op: 'shadow',
      polys: shadow,
      alpha: 0.2 * Math.max(0.35, 1 - hover / 22),
      blur: Math.max(2, view.scale * (1.2 + height * sizeK * 0.05 + hover * 0.12)),
      contact: hover > 1.5 ? [] : F.map((f) => f.s2),
    })

  // Crease lines go with the top face that holds them.
  const lines: (SceneLine & { fade: number })[] = scene.lines.map((l) => ({ ...l, a: P3(l.a), b: P3(l.b), fade: 1 }))
  const owner = new Array<number>(lines.length).fill(-1)
  const rank = new Array<number>(N)
  order.forEach((fi, k) => {
    rank[fi] = k
  })
  lines.forEach((l, li) => {
    const mid = vec.mul(vec.add(l.a, l.b), 0.5)
    const sm = view.project(mid)
    let best = -1
    for (let i = 0; i < N; i++) {
      const f = F[i]!
      const dist = Math.abs(vec.dot(vec.sub(mid, f.p3[0]!), f.f.n))
      if (dist > 0.9) continue
      if (!pointIn(f.s2, sm[0], sm[1], 1.5)) continue
      if (best < 0 || rank[i]! > rank[best]!) best = i
    }
    owner[li] = best
  })
  const byFace: (typeof lines)[] = Array.from({ length: N }, () => [])
  const free: typeof lines = []
  lines.forEach((l, li) => (owner[li]! >= 0 ? byFace[owner[li]!]! : free).push(l))
  // A face seen on its edge hides its lines: fade them, so they do not pile up into a hatch.
  const edgeFade = (fi: number) => {
    if (fi < 0) return 0.5
    const k = Math.abs(vec.dot(F[fi]!.f.n, view.c))
    return Math.max(0, Math.min(1, (k - 0.1) / 0.25))
  }
  // Valley and mountain are said from the coloured side. A line on a face that shows its back reads
  // the other way round: a valley seen from one side is a mountain from the other.
  const back = new Array<boolean>(lines.length).fill(false)
  lines.forEach((l, li) => {
    if (owner[li]! >= 0) {
      l.fade = edgeFade(owner[li]!)
      back[li] = !F[owner[li]!]!.facing
      return
    }
    let best = -1
    let bd = 0.9
    const mid = vec.mul(vec.add(l.a, l.b), 0.5)
    for (let i = 0; i < N; i++) {
      const d = Math.abs(vec.dot(vec.sub(mid, F[i]!.p3[0]!), F[i]!.f.n))
      if (d < bd) {
        bd = d
        best = i
      }
    }
    l.fade = edgeFade(best)
    back[li] = best >= 0 && !F[best]!.facing
  })
  const lineIndex = new Map(lines.map((l, li) => [l, li]))
  const lineOp = (l: (typeof lines)[number]): Op => ({
    op: 'line',
    kind: l.t === 3 ? 'crease' : (l.t === 1) !== back[lineIndex.get(l)!]! ? 'valley' : 'mountain',
    a: view.project(l.a),
    b: view.project(l.b),
    alpha: (fx.lineAlpha ?? 1) * l.fade,
  })

  // Light direction in screen space, for the soft gradient on each face.
  const lp = view.project([cx + L[0] * 60, cy + L[1] * 60, L[2] * 60])
  const lo = view.project([cx, cy, 0])
  let ld: V2 = [lp[0] - lo[0], lp[1] - lo[1]]
  const ll = Math.hypot(ld[0], ld[1]) || 1
  ld = [ld[0] / ll, ld[1] / ll]
  // A small offset shadow under each upper layer, so stacked paper shows its edges.
  const off: V2 = [-ld[0] * Math.max(0.9, view.scale * 0.45 * sizeK), -ld[1] * Math.max(0.9, view.scale * 0.45 * sizeK)]

  const lightFor = (n: V3) => 0.62 + 0.36 * Math.max(0, vec.dot(n, L)) + 0.08 * Math.max(0, n[2])
  // Bent paper is one smooth sheet: each corner of a strip takes the mean normal of the strips of its
  // face that meet there, and each strip shades from one edge to the other, so no bands show.
  const cornerKey = (piece: number, q: V2) => `${piece}:${q[0].toFixed(3)},${q[1].toFixed(3)}`
  const corner = new Map<string, V3>()
  for (const f of F) {
    if (!f.f.strip) continue
    for (const q of f.f.uv) {
      const key = cornerKey(f.f.piece ?? -1, q)
      corner.set(key, vec.add(corner.get(key) ?? [0, 0, 0], f.f.n))
    }
  }
  const smooth = (f: Projected) => {
    if (!f.f.strip) return null
    const lights = f.f.uv.map((q) => {
      let n = vec.norm(corner.get(cornerKey(f.f.piece ?? -1, q)) ?? f.f.n)
      if (!f.facing) n = vec.mul(n, -1)
      return lightFor(n)
    })
    let a = 0
    let b = 0
    lights.forEach((l, i) => {
      if (l < lights[a]!) a = i
      if (l > lights[b]!) b = i
    })
    if (lights[b]! - lights[a]! < 1e-4) return null
    // The strip's edges along the bend have one light at both ends: shade across them.
    let dir: V2 | null = null
    let best = 0
    const n = lights.length
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n
      const ex = f.s[j]![0] - f.s[i]![0]
      const ey = f.s[j]![1] - f.s[i]![1]
      const el = Math.hypot(ex, ey)
      if (Math.abs(lights[i]! - lights[j]!) < 1e-5 && el > best) {
        best = el
        dir = [ex / el, ey / el]
      }
    }
    if (!dir) return null
    const pn: V2 = [-dir[1], dir[0]]
    const A = f.s[a]!
    const B = f.s[b]!
    const along = (B[0] - A[0]) * pn[0] + (B[1] - A[1]) * pn[1]
    if (Math.abs(along) < 0.3) return null
    return { x0: A[0], y0: A[1], x1: A[0] + pn[0] * along, y1: A[1] + pn[1] * along, l0: lights[a]!, l1: lights[b]!, mean: lights.reduce((x, y) => x + y, 0) / n }
  }

  order.forEach((fi, k) => {
    const f = F[fi]!
    const base = f.facing ? theme.front : theme.back
    const sm = smooth(f)
    const dimK = f.f.dim ? 1 - f.f.dim : 1
    const kLight = (sm ? sm.mean : lightFor(f.ns)) * dimK
    const glow = f.f.glow * 0.28
    const fill = shade(base, kLight, theme.glow, glow)
    // Gradient along the light, across the face.
    let a0 = Infinity
    let a1 = -Infinity
    for (const q of f.s) {
      const t = q[0] * ld[0] + q[1] * ld[1]
      a0 = Math.min(a0, t)
      a1 = Math.max(a1, t)
    }
    const cxm = (f.bb[0] + f.bb[2]) / 2
    const cym = (f.bb[1] + f.bb[3]) / 2
    const mid = cxm * ld[0] + cym * ld[1]
    const g1: V2 = [cxm + ld[0] * (a1 - mid), cym + ld[1] * (a1 - mid)]
    const g0: V2 = [cxm + ld[0] * (a0 - mid), cym + ld[1] * (a0 - mid)]
    const strip = f.f.strip === true
    // A bent strip shades smoothly into its neighbours (see `smooth`).
    const grad = sm
      ? { x0: sm.x0, y0: sm.y0, x1: sm.x1, y1: sm.y1, c0: shade(base, sm.l0 * dimK, theme.glow, glow), c1: shade(base, sm.l1 * dimK, theme.glow, glow) }
      : strip
        ? null
        : { x0: g0[0], y0: g0[1], x1: g1[0], y1: g1[1], c0: shade(base, kLight * 0.955, theme.glow, glow), c1: shade(base, kLight * 1.04, theme.glow, glow) }
    // Texture: map paper coordinates (mm) to the screen with the face's own affine map.
    let tex: number[] | null = null
    const u = f.f.uv
    const s = f.s
    for (let t = 2; t < u.length && !tex; t++) {
      const du1 = [u[1]![0] - u[0]![0], u[1]![1] - u[0]![1]]
      const du2 = [u[t]![0] - u[0]![0], u[t]![1] - u[0]![1]]
      const det = du1[0]! * du2[1]! - du1[1]! * du2[0]!
      if (Math.abs(det) < 1e-6) continue
      const ds1 = [s[1]![0] - s[0]![0], s[1]![1] - s[0]![1]]
      const ds2 = [s[t]![0] - s[0]![0], s[t]![1] - s[0]![1]]
      const a = (ds1[0]! * du2[1]! - ds2[0]! * du1[1]!) / det
      const c = (ds2[0]! * du1[0]! - ds1[0]! * du2[0]!) / det
      const b = (ds1[1]! * du2[1]! - ds2[1]! * du1[1]!) / det
      const dd = (ds2[1]! * du1[0]! - ds1[1]! * du2[0]!) / det
      tex = [a, b, c, dd, s[0]![0] - a * u[0]![0] - c * u[0]![1], s[0]![1] - b * u[0]![0] - dd * u[0]![1]]
    }
    ops.push({
      op: 'face',
      pts: f.s2,
      fill,
      grad,
      tex,
      texAlpha: f.facing ? 0.5 : 0.42,
      stroke: strip ? fill : shade(base, kLight * (theme.edge ?? 0.8)),
      seam: strip,
      under: k > 0 && !strip ? { dx: off[0], dy: off[1], alpha: theme.layerShade ?? 0.16 } : null,
    })
    for (const l of byFace[fi]!) if (l.fade > 0.02) ops.push(lineOp(l))
  })
  for (const l of free) if (l.fade > 0.02) ops.push(lineOp(l))

  // Landing outline.
  if (scene.ghost && (fx.ghostAlpha || 0) > 0.01) {
    // Leave out landing faces seen on their edge: their outline is only a thick dotted line.
    const gp = scene.ghost.filter((g) => {
      if (g.length < 3) return false
      const n = vec.norm(vec.cross(vec.sub(g[1]!, g[0]!), vec.sub(g[2]!, g[0]!)))
      return Math.abs(vec.dot(n, view.c)) > 0.18
    })
    if (gp.length)
      ops.push({
        op: 'ghost',
        polys: gp.map((g) =>
          g.map((p) => {
            const q = view.project(P3(p))
            return [q[0], q[1]] as V2
          }),
        ),
        alpha: fx.ghostAlpha!,
      })
  }
  // Fold arrow.
  const ar = scene.rec.arrow
  if (ar && (fx.arrowAlpha || 0) > 0.01 && (fx.arrowReveal || 0) > 0.01) {
    const a = view.project(P3(ar.a))
    const m = view.project(P3(ar.m))
    const b = view.project(P3(ar.b))
    // In screen space, bow the arc to one side, so it reads in a top view too.
    const dx = b[0] - a[0]
    const dy = b[1] - a[1]
    const len = Math.hypot(dx, dy) || 1
    const side = (m[0] - (a[0] + b[0]) / 2) * -dy + (m[1] - (a[1] + b[1]) / 2) * dx >= 0 ? 1 : -1
    // A mountain arrow bows further, so it rounds the folding edge before it goes behind.
    const bow = Math.max(len * (scene.rec.foldType === 'mountain' ? 0.5 : 0.28), Math.hypot(m[0] - (a[0] + b[0]) / 2, m[1] - (a[1] + b[1]) / 2))
    const ctrl: V2 = [(a[0] + b[0]) / 2 + (-dy / len) * bow * side, (a[1] + b[1]) / 2 + (dx / len) * bow * side]
    ops.push({ op: 'arrow', p0: [a[0], a[1]], p1: ctrl, p2: [b[0], b[1]], reveal: fx.arrowReveal!, alpha: fx.arrowAlpha!, kind: scene.rec.foldType })
  }
  return ops
}

// ---------- helpers shared by the back ends ----------

function bez(p0: V2, p1: V2, p2: V2, t: number): V2 {
  const u = 1 - t
  return [u * u * p0[0] + 2 * u * t * p1[0] + t * t * p2[0], u * u * p0[1] + 2 * u * t * p1[1] + t * t * p2[1]]
}

export function arrowPath(o: Extract<Op, { op: 'arrow' }>, scale: number, dpr = 1) {
  // Trim the ends so the head does not sit on the dot.
  const n = 36
  const pts: V2[] = []
  const t0 = 0.06
  const t1 = 0.06 + (0.9 - 0.06) * o.reveal
  for (let i = 0; i <= n; i++) pts.push(bez(o.p0, o.p1, o.p2, t0 + (t1 - t0) * (i / n)))
  const tip = pts[n]!
  const pr = pts[n - 2]!
  const d = [tip[0] - pr[0], tip[1] - pr[1]]
  const l = Math.hypot(d[0]!, d[1]!) || 1
  const ux = d[0]! / l
  const uy = d[1]! / l
  const hs = Math.max(8, Math.min(14, (4.5 * scale) / dpr)) * dpr
  // Valley: a full, filled head. Mountain: a larger, hollow half head on one side (the origami standard).
  const hm = hs * 1.45
  const head: V2[] =
    o.kind === 'mountain'
      ? [
          [tip[0] + ux * 1.5, tip[1] + uy * 1.5],
          [tip[0] - ux * hm - uy * hm * 0.62, tip[1] - uy * hm + ux * hm * 0.62],
          [tip[0] - ux * hm * 0.78, tip[1] - uy * hm * 0.78],
        ]
      : [
          [tip[0] + ux * 1.5, tip[1] + uy * 1.5],
          [tip[0] - ux * hs - uy * hs * 0.5, tip[1] - uy * hs + ux * hs * 0.5],
          [tip[0] - ux * hs * 0.62, tip[1] - uy * hs * 0.62],
          [tip[0] - ux * hs + uy * hs * 0.5, tip[1] - uy * hs - ux * hs * 0.5],
        ]
  // A mountain arrow passes the folding edge halfway (the arc's middle lies on the fold line) and
  // goes on behind the paper: drawn dashed from there.
  let behind: number | null = null
  if (o.kind === 'mountain') {
    const k = Math.round(((0.5 - t0) / (t1 - t0)) * n)
    behind = k < n ? Math.max(0, k) : null
  }
  return { pts, head, start: pts[0]!, behind }
}

/** The dashes of the part of a mountain arrow that is behind the paper. */
export const BEHIND_DASH = [5, 4]

export const DASH: Record<'valley' | 'mountain', number[]> = { valley: [5, 3.2], mountain: [7, 2.4, 1.6, 2.4, 1.6, 2.4] }
