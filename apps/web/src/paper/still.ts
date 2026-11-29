// Still pictures of the paper as SVG: library cards, the goal of a step, the sheet before you start,
// and (in the picture checks) any moment of any move.
import type { Model } from '@origami/core'
import { toSVG } from './backends'
import { type DrawEffects, type PaperTheme, drawList } from './draw'
import { type ModelPaper, paperFor } from './engine'
import { frameShot, shotFor, shotForScene } from './camera'
import { goalOf } from './goal'
import { makeView } from './math'
import type { Scene } from './model'
import { type ColorScheme, paperTheme } from './theme'

export interface Inset {
  top: number
  right: number
  bottom: number
  left: number
}

export interface StillRequest {
  model: Model
  /** Step index. The Step count means the finished model. */
  step: number
  /** Move index in the Step. Default: the last move. */
  move?: number
  /** Eased time in the move, 0 to 1. Default: 1 (the end). */
  at?: number
  fx?: DrawEffects
  glow?: number
  dim?: number
  pre?: number
  width: number
  height: number
  margin?: number
  mat?: boolean
  /** Frame the whole Step (as the stage does), or only this moment. */
  frame?: 'step' | 'scene'
  /** The goal of a Step: the paper at its end, the paper that changed in it lit and framed. */
  goal?: boolean
  inset?: Inset
  /** The appearance the picture sits in: the mat is light or dark. The paper's colours follow the Model. */
  scheme?: ColorScheme
}

/** True when the paper lies flat at the end of a Step. */
export function stepIsFlat(paper: ModelPaper, si: number): boolean {
  const st = paper.step(si)
  const m = st.m[st.m.length - 1]!
  const P = m.f[m.f.length - 1]!.P
  let z0 = Infinity
  let z1 = -Infinity
  for (let k = 2; k < P.length; k += 3) {
    z0 = Math.min(z0, P[k]!)
    z1 = Math.max(z1, P[k]!)
  }
  return z1 - z0 < 6
}

/** One moment of the paper, posed and framed for a given picture size. */
export function stillOps(req: StillRequest, themeIn?: PaperTheme) {
  const theme = themeIn ?? paperTheme(req.model.paper.weight, req.scheme)
  const paper = paperFor(req.model)
  if (!paper) return null
  const si = Math.max(0, Math.min(paper.count, req.step))
  const st = paper.step(si)
  const mi = req.move ?? st.m.length - 1
  const goal = req.goal ? goalOf(paper, si) : null
  const base = shotFor(paper, si, mi)
  let sc: Scene = paper.pose(si, mi, req.at ?? 1, { stand: base.stand, standY: base.standY, glow: req.glow, dim: req.dim, pre: req.pre })
  if (goal) sc = { ...sc, faces: sc.faces.map((f, i) => (goal.changed[i] ? { ...f, glow: 0.55 } : f)) }
  const shot = req.frame === 'step' ? base : shotForScene(paper, sc, si)
  if (goal?.focus) shot.focus = goal.focus
  if (req.margin) shot.margin = req.margin
  // A still picture does not turn.
  shot.sweep = 0
  const ins = req.inset ?? { top: 0, right: 0, bottom: 0, left: 0 }
  const view = makeView(frameShot(shot, paper.centre, { x: ins.left, y: ins.top, w: req.width - ins.left - ins.right, h: req.height - ins.top - ins.bottom }))
  const lastStep = si >= paper.count - 1
  const ops = drawList(sc, view, theme, { mat: req.mat !== false, shadow: !req.goal, lineAlpha: lastStep ? 0 : 1, ...(req.fx ?? {}) })
  return { ops, view, scene: sc, theme }
}

let counter = 0

/** The picture as an SVG document (null when the Model has no moving paper). */
export function stillSVG(req: StillRequest, o: { texHref?: string; id?: string; theme?: PaperTheme; fixed?: boolean } = {}): string | null {
  const r = stillOps(req, o.theme)
  if (!r) return null
  const id = o.id ?? `s${(counter++).toString(36)}`
  return toSVG(r.ops, req.width, req.height, r.theme, {
    texHref: o.texHref,
    scale: r.view.scale,
    id,
    width: o.fixed ? req.width : '100%',
    height: o.fixed ? req.height : '100%',
    attrs: 'preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false"',
  })
}
