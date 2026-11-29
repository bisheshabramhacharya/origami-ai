// The camera for the stage and the still pictures, worked out from the paper itself, so it does not
// depend on how many Steps a Model has or where they start:
// - flat work is seen from above, nearly square on, so "top", "lower edges" and "point down" in the
//   words match the screen;
// - a move that ends with paper standing up (wings opened) is seen lower, from three quarters;
// - the finished model is a portrait, three quarters from the front and a little above;
// - the scale comes from the paper at rest at both ends of the move, so it holds while the model
//   keeps its size, and only gives way when a moving flap would leave the stage; a move much
//   smaller than the model (the head) is shown close up;
// - the shadow on the mat counts as part of the picture, so it is never cut off.
import { SHADOW_LIGHT } from './draw'
import type { ModelPaper } from './engine'
import { type Rect, type V3, type ViewParams, makeView } from './math'
import type { Frame, MotionData, Scene } from './model'

export interface Shot {
  az: number
  el: number
  /** Points the picture must hold (mm, lifted onto the mat as drawn). */
  rest: V3[]
  /** Points that may only push the frame out when they would leave the picture: a flap on its way. */
  travel: V3[]
  /** A close-up on a small move: the points to fill the picture with. */
  focus: V3[] | null
  margin: number
  /** Stand a model that lies on its side upright (0 or 1), only when the engine could not. */
  stand: number
  standY: number
  /** The model turns this far to each side (degrees) while shown: the frame holds it at every angle. */
  sweep: number
}

/** Flat work: from above, turned a little so the paper shows its thickness. */
export const TOP = { az: -10, el: 64 }
/** Paper that stands up: lower, from three quarters. */
export const RAISED = { az: -26, el: 40 }
/** The finished model, by Model id: three quarters from the front and a little above, unless it reads better another way. */
const FINISHED: Record<string, { az: number; el: number }> = {
  // The crane looks to +x: three quarters from the front and a little above, so both wings make a V
  // with the neck and the tail rising either side of it.
  'origami-crane': { az: 106, el: 24 },
  // The plane flies to +x: three quarters from behind and above, so the folded dart shows its side
  // before the wings open, and the open wings show their tops.
  'paper-plane-dart': { az: -50, el: 30 },
}
const FINISHED_DEFAULT = { az: 40, el: 28 }

/** How far the stage turns the finished model to each side, and the slow sway while a Step plays (player.ts). */
export const ORBIT = 24
const SWAY = 3

/** A move whose moving paper spans less than this share of the model is shown close up. */
const SMALL_MOVE = 0.34
/** How much closer than the whole Step a close-up may come (it also keeps the whole model in the picture). */
const MAX_ZOOM = 1.5

function pointsOf(f: Frame, out: V3[], only?: (pointIndex: number) => boolean) {
  let mz = Infinity
  for (let k = 2; k < f.P.length; k += 3) mz = Math.min(mz, f.P[k]!)
  const lift = -Math.min(0, mz)
  for (let k = 0, i = 0; k < f.P.length; k += 3, i++) {
    if (only && !only(i)) continue
    const p: V3 = [f.P[k]!, f.P[k + 1]!, f.P[k + 2]! + lift]
    out.push(p)
    // Where its shadow falls on the mat.
    if (p[2] > 0.5) {
      const t = p[2] / SHADOW_LIGHT[2]
      out.push([p[0] - SHADOW_LIGHT[0] * t, p[1] - SHADOW_LIGHT[1] * t, 0])
    }
  }
}

/** True when a frame lies flat on the table: no thicker than its stacked layers, however many. */
function flatFrame(f: Frame): boolean {
  let z0 = Infinity
  let z1 = -Infinity
  let x0 = Infinity
  let x1 = -Infinity
  let y0 = Infinity
  let y1 = -Infinity
  for (let k = 0; k < f.P.length; k += 3) {
    x0 = Math.min(x0, f.P[k]!)
    x1 = Math.max(x1, f.P[k]!)
    y0 = Math.min(y0, f.P[k + 1]!)
    y1 = Math.max(y1, f.P[k + 1]!)
    z0 = Math.min(z0, f.P[k + 2]!)
    z1 = Math.max(z1, f.P[k + 2]!)
  }
  return z1 - z0 < Math.max(6, 0.12 * Math.max(x1 - x0, y1 - y0))
}

const ends = (m: MotionData) => [m.f[0]!, m.f[m.f.length - 1]!]
const middles = (m: MotionData) => {
  const fr = m.b ? m.b.f : m.f
  return fr.slice(1, -1)
}

/** The camera for move `mi` of Step `si`. */
export function shotFor(paper: ModelPaper, si: number, mi: number): Shot {
  const count = paper.count
  const st = paper.step(si)
  const last = si >= count - 1
  const finishedView = FINISHED[paper.model.id] ?? FINISHED_DEFAULT
  const standY = paper.centre[1]
  const rest: V3[] = []
  const travel: V3[] = []
  // The paper at rest at both ends of every move of the Step, so the frame holds still from one move
  // to the next.
  const mIndex = Math.max(0, Math.min(st.m.length - 1, mi))
  for (const m of st.m) for (const f of ends(m)) pointsOf(f, rest)

  // The finished model, and the last Step (which plays in the finished pose).
  if (last && paper.presented) {
    for (const m of st.m) for (const f of middles(m)) pointsOf(f, travel)
    return { ...finishedView, rest, travel, focus: null, margin: 1.4, stand: 0, standY, sweep: ORBIT + SWAY }
  }
  if (last) {
    // An engine that cannot stand the model up: stand it here, seen as a portrait.
    let y0 = Infinity
    let y1 = -Infinity
    for (const p of rest) {
      y0 = Math.min(y0, p[1])
      y1 = Math.max(y1, p[1])
    }
    return { ...finishedView, rest, travel, focus: null, margin: 1.4, stand: 1, standY: (y0 + y1) / 2, sweep: ORBIT + SWAY }
  }

  const move = st.m[mIndex]!
  for (const m of st.m) for (const f of middles(m)) pointsOf(f, travel)
  // Seen from above while the paper lies flat at both ends of the move; lower once it stands up.
  const flat = st.still ? flatFrame(move.f[0]!) : ends(move).every(flatFrame)
  const angle = flat ? TOP : RAISED

  // A small move: frame the moving paper.
  let focus: V3[] | null = null
  if (!st.still) {
    const rec = paper.rec(si, mIndex)
    if (!rec.all && !rec.isStatic && rec.moving.some(Boolean)) {
      const movingPoint = (i: number) => {
        let fi = 0
        while (fi + 1 < rec.offs.length && rec.offs[fi + 1]! <= i) fi++
        return rec.moving[fi]!
      }
      const pts: V3[] = []
      for (const f of ends(move)) pointsOf(f, pts, movingPoint)
      // The bent frames have other faces; the plain frames on the way have these.
      for (const f of move.f.slice(1, -1)) pointsOf(f, pts, movingPoint)
      const size = (ps: V3[]) => {
        const v = makeView({ ...angle, target: paper.centre, scale: 1, cx: 0, cy: 0 })
        let x0 = Infinity
        let x1 = -Infinity
        let y0 = Infinity
        let y1 = -Infinity
        for (const p of ps) {
          const s = v.project(p)
          x0 = Math.min(x0, s[0])
          x1 = Math.max(x1, s[0])
          y0 = Math.min(y0, s[1])
          y1 = Math.max(y1, s[1])
        }
        return Math.max(x1 - x0, y1 - y0)
      }
      if (pts.length && size(pts) < SMALL_MOVE * size(rest)) focus = pts
    }
  }
  return { ...angle, rest, travel, focus, margin: 1.26, stand: 0, standY, sweep: SWAY }
}

/** The camera for one still moment (a picture of the finished model, or the goal of a Step). */
export function shotForScene(paper: ModelPaper, sc: Scene, si: number): Shot {
  const pts = paper.scenePoints(sc)
  const out: V3[] = []
  pointsOf({ P: pts.flat(), N: [], E: [] }, out)
  const base = shotFor(paper, si, sc.rec.mi)
  return { ...base, rest: out, travel: [], focus: null }
}

interface Box {
  x0: number
  x1: number
  y0: number
  y1: number
}

type View = ReturnType<typeof makeView>

/** The box the points cover on screen, seen from every one of the views (they share a target, so their screens line up). */
function boxOf(points: V3[], views: View[]): Box | null {
  if (!points.length) return null
  const b = { x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity }
  for (const v of views)
    for (const p of points) {
      const s = v.project(p)
      b.x0 = Math.min(b.x0, s[0])
      b.x1 = Math.max(b.x1, s[0])
      b.y0 = Math.min(b.y0, s[1])
      b.y1 = Math.max(b.y1, s[1])
    }
  return b
}

/** Scale and centre for a shot in a rectangle (for makeView). */
export function frameShot(shot: Shot, target: V3, rect: Rect): Pick<ViewParams, 'az' | 'el' | 'target' | 'scale' | 'cx' | 'cy'> {
  // The angles the stage turns through while this shot shows.
  const views: View[] = []
  const n = shot.sweep > 6 ? 4 : 1
  for (let k = -n; k <= n; k++) views.push(makeView({ az: shot.az + (shot.sweep * k) / n, el: shot.el, target, scale: 1, cx: 0, cy: 0 }))
  const rest = boxOf(shot.rest, views)
  if (!rest) return { az: shot.az, el: shot.el, target, scale: 1, cx: rect.x + rect.w / 2, cy: rect.y + rect.h / 2 }
  const w = Math.max(20, rest.x1 - rest.x0)
  const h = Math.max(20, rest.y1 - rest.y0)
  let scale = Math.min(rect.w / (w * shot.margin), rect.h / (h * shot.margin))
  let mx = (rest.x0 + rest.x1) / 2
  let my = (rest.y0 + rest.y1) / 2
  const focus = shot.focus ? boxOf(shot.focus, views) : null
  // Everything that must stay in the picture: the model at rest, a flap on its way and the close-up.
  const all = boxOf([...shot.travel, ...shot.rest, ...(shot.focus ?? [])], views)!
  const pad = 1.04
  if (focus) {
    // A gentle close-up on a small move: nearer, centred on the move, but never so near that any of
    // the model leaves the picture.
    const fw = Math.max(12, focus.x1 - focus.x0)
    const fh = Math.max(12, focus.y1 - focus.y0)
    const whole = Math.min(rect.w / ((all.x1 - all.x0) * 1.08 || 1), rect.h / ((all.y1 - all.y0) * 1.08 || 1))
    const close = Math.min(rect.w / (fw * 2.6), rect.h / (fh * 2.6), scale * MAX_ZOOM, whole)
    if (close > scale) {
      scale = close
      mx = (focus.x0 + focus.x1) / 2
      my = (focus.y0 + focus.y1) / 2
    }
  }
  // A flap on its way may push the frame out, but only as far as it must.
  const need = Math.min(rect.w / ((all.x1 - all.x0) * pad || 1), rect.h / ((all.y1 - all.y0) * pad || 1))
  if (need < scale) scale = need
  // Shift the centre just enough to hold everything.
  const halfW = rect.w / (2 * scale * pad)
  const halfH = rect.h / (2 * scale * pad)
  mx = Math.min(Math.max(mx, all.x1 - halfW), all.x0 + halfW)
  my = Math.min(Math.max(my, all.y1 - halfH), all.y0 + halfH)
  return { az: shot.az, el: shot.el, target, scale, cx: rect.x + rect.w / 2 - scale * mx, cy: rect.y + rect.h / 2 - scale * my }
}
