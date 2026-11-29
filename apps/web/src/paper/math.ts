// Small vector, colour and view helpers for the paper renderer. Millimetres in, screen pixels out.

export type V3 = [number, number, number]
export type V2 = [number, number]

export const vec = {
  sub: (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  add: (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
  mul: (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k],
  dot: (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  cross: (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  len: (a: V3): number => Math.hypot(a[0], a[1], a[2]),
  norm: (a: V3): V3 => {
    const l = Math.hypot(a[0], a[1], a[2]) || 1
    return [a[0] / l, a[1] / l, a[2] / l]
  },
}

const clamp01 = (t: number) => Math.max(0, Math.min(1, t))

/** Timing curves. `fold` starts slowly, is fastest a little before the middle, and lands softly. */
export const Ease = {
  fold: (t: number): number => {
    t = clamp01(t)
    return t < 0.42 ? 0.5 * Math.pow(t / 0.42, 2.2) * 0.84 : 1 - 0.58 * Math.pow((1 - t) / 0.58, 2.4)
  },
  sine: (t: number): number => 0.5 - 0.5 * Math.cos(Math.PI * clamp01(t)),
  cubic: (t: number): number => {
    t = clamp01(t)
    return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2
  },
  out: (t: number): number => 1 - Math.pow(1 - clamp01(t), 3),
}

/** The time at which Ease.fold reaches y (0 to 1). */
export function invEaseFold(y: number): number {
  let lo = 0
  let hi = 1
  for (let i = 0; i < 24; i++) {
    const m = (lo + hi) / 2
    if (Ease.fold(m) < y) lo = m
    else hi = m
  }
  return lo
}

// ---------- view (orthographic, like a diagram) ----------

export interface ViewParams {
  /** Turn around the table, degrees. */
  az: number
  /** Height of the eye above the table, degrees (90 is straight down). */
  el: number
  /** The point the view looks at, mm. */
  target: V3
  scale: number
  cx: number
  cy: number
}

export interface View extends ViewParams {
  /** Unit vector toward the viewer. */
  c: V3
  right: V3
  up: V3
  /** World mm to screen [x, y, depth]; larger depth is nearer. */
  project(p: V3): V3
}

export function makeView({ az = -14, el = 60, target = [75, 75, 0], scale = 2, cx = 0, cy = 0 }: Partial<ViewParams>): View {
  const a = (az * Math.PI) / 180
  const e = (el * Math.PI) / 180
  const c: V3 = [Math.sin(a) * Math.cos(e), -Math.cos(a) * Math.cos(e), Math.sin(e)]
  const d = vec.mul(c, -1)
  const right = vec.norm(vec.cross(d, [0, 0, 1]))
  const up = vec.cross(right, d)
  function project(p: V3): V3 {
    const q = vec.sub(p, target)
    return [cx + scale * vec.dot(q, right), cy - scale * vec.dot(q, up), vec.dot(q, c)]
  }
  return { az, el, target, scale, cx, cy, c, right, up, project }
}

export interface Rect {
  x: number
  y: number
  w: number
  h: number
}

/** Fit points in a rectangle. Returns scale, cx and cy for makeView. */
export function fit(points: V3[], base: Pick<ViewParams, 'az' | 'el' | 'target'>, rect: Rect, margin = 1.2) {
  const v = makeView({ ...base, scale: 1, cx: 0, cy: 0 })
  let x0 = Infinity
  let x1 = -Infinity
  let y0 = Infinity
  let y1 = -Infinity
  for (const p of points) {
    const s = v.project(p)
    x0 = Math.min(x0, s[0])
    x1 = Math.max(x1, s[0])
    y0 = Math.min(y0, s[1])
    y1 = Math.max(y1, s[1])
  }
  if (!Number.isFinite(x0)) return { scale: 1, cx: rect.x + rect.w / 2, cy: rect.y + rect.h / 2 }
  const w = Math.max(20, x1 - x0)
  const h = Math.max(20, y1 - y0)
  const scale = Math.min(rect.w / (w * margin), rect.h / (h * margin))
  return { scale, cx: rect.x + rect.w / 2 - (scale * (x0 + x1)) / 2, cy: rect.y + rect.h / 2 - (scale * (y0 + y1)) / 2 }
}

// ---------- colour ----------

function hexRgb(h: string): V3 {
  h = h.replace('#', '')
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)]
}
const toLin = (c: number) => {
  c /= 255
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)
}
const toSrgb = (l: number) => {
  l = clamp01(l)
  return Math.round(255 * (l <= 0.0031308 ? l * 12.92 : 1.055 * Math.pow(l, 1 / 2.4) - 0.055))
}

/** Light a colour in linear space (k is the light), then mix toward a glow colour. */
export function shade(hex: string, k: number, glowHex?: string, g = 0): string {
  const c = hexRgb(hex).map(toLin)
  const gl = glowHex ? hexRgb(glowHex).map(toLin) : c
  const o = c.map((x, i) => x * k * (1 - g) + gl[i]! * g)
  return '#' + o.map((x) => toSrgb(x).toString(16).padStart(2, '0')).join('')
}

// ---------- 2D geometry (screen space, y down) ----------

export function area2(P: V2[]): number {
  let s = 0
  for (let i = 0; i < P.length; i++) {
    const a = P[i]!
    const b = P[(i + 1) % P.length]!
    s += a[0] * b[1] - b[0] * a[1]
  }
  return s / 2
}

/** The polygon with positive area in screen space. */
export function ccw(P: V2[]): V2[] {
  return area2(P) < 0 ? P.slice().reverse() : P
}

/** Sutherland-Hodgman clip. Both polygons convex with positive area. */
export function clip(subject: V2[], clipPoly: V2[]): V2[] {
  let out = subject
  for (let i = 0; i < clipPoly.length && out.length; i++) {
    const A = clipPoly[i]!
    const B = clipPoly[(i + 1) % clipPoly.length]!
    const inside = (p: V2) => (B[0] - A[0]) * (p[1] - A[1]) - (B[1] - A[1]) * (p[0] - A[0]) >= -1e-9
    const inter = (p: V2, q: V2): V2 => {
      const a1 = B[1] - A[1]
      const b1 = A[0] - B[0]
      const c1 = a1 * A[0] + b1 * A[1]
      const a2 = q[1] - p[1]
      const b2 = p[0] - q[0]
      const c2 = a2 * p[0] + b2 * p[1]
      const det = a1 * b2 - a2 * b1
      if (Math.abs(det) < 1e-12) return p
      return [(b2 * c1 - b1 * c2) / det, (a1 * c2 - a2 * c1) / det]
    }
    const inp = out
    out = []
    for (let j = 0; j < inp.length; j++) {
      const P = inp[j]!
      const Q = inp[(j + 1) % inp.length]!
      const pi = inside(P)
      const qi = inside(Q)
      if (pi) {
        out.push(P)
        if (!qi) out.push(inter(P, Q))
      } else if (qi) out.push(inter(P, Q))
    }
  }
  return out
}

/** Is (x, y) inside P (positive area), allowing `tol` pixels outside its edges? */
export function pointIn(P: V2[], x: number, y: number, tol = 0): boolean {
  for (let i = 0; i < P.length; i++) {
    const A = P[i]!
    const B = P[(i + 1) % P.length]!
    const L = Math.hypot(B[0] - A[0], B[1] - A[1]) || 1
    if (((B[0] - A[0]) * (y - A[1]) - (B[1] - A[1]) * (x - A[0])) / L < -tol) return false
  }
  return true
}
