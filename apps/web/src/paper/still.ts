// Still pictures of the paper as SVG: library cards, the goal of a step, the sheet before you start,
// and (in the picture checks) any moment of any move.
import type { Model } from '@origami/core'
import { type StageView, viewFor } from '../lib/content'
import { toSVG } from './backends'
import { type DrawEffects, type PaperTheme, drawList } from './draw'
import { type ModelPaper, paperFor } from './engine'
import { type V3, fit, makeView } from './math'
import type { Scene } from './model'
import { MOSS } from './theme'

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
  inset?: Inset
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

export interface StageFrame {
  view: StageView
  /** Stand the model up (0 or 1), only when the engine left it on its side. */
  stand: number
  standY: number
}

/** The camera and pose rules for a Step, shared by the live stage and the stills. */
export function stageFrame(paper: ModelPaper, si: number): StageFrame {
  const view = viewFor(paper.model, si, stepIsFlat(paper, si))
  const last = si >= paper.count - 1
  const stand = view.stand && last && !paper.presented ? 1 : 0
  let standY = paper.centre[1]
  if (stand) {
    const pts = paper.stepPoints(si)
    let y0 = Infinity
    let y1 = -Infinity
    for (const p of pts) {
      y0 = Math.min(y0, p[1])
      y1 = Math.max(y1, p[1])
    }
    standY = (y0 + y1) / 2
  }
  return { view, stand, standY }
}

/** One moment of the paper, posed and framed for a given picture size. */
export function stillOps(req: StillRequest, theme: PaperTheme = MOSS) {
  const paper = paperFor(req.model)
  if (!paper) return null
  const si = Math.max(0, Math.min(paper.count, req.step))
  const st = paper.step(si)
  const mi = req.move ?? st.m.length - 1
  const sf = stageFrame(paper, si)
  const sc: Scene = paper.pose(si, mi, req.at ?? 1, { stand: sf.stand, standY: sf.standY, glow: req.glow, dim: req.dim, pre: req.pre })
  const base = { az: sf.view.az, el: sf.view.el, target: paper.centre }
  const ins = req.inset ?? { top: 0, right: 0, bottom: 0, left: 0 }
  const pts: V3[] = req.frame === 'step' && !sf.stand ? paper.stepPoints(si) : paper.scenePoints(sc)
  const f = fit(pts, base, { x: ins.left, y: ins.top, w: req.width - ins.left - ins.right, h: req.height - ins.top - ins.bottom }, req.margin ?? 1.3)
  const view = makeView({ ...base, ...f })
  const lastStep = si >= paper.count - 1
  const ops = drawList(sc, view, theme, { mat: req.mat !== false, lineAlpha: lastStep ? 0 : 1, ...(req.fx ?? {}) })
  return { ops, view, scene: sc }
}

let counter = 0

/** The picture as an SVG document (null when the Model has no moving paper). */
export function stillSVG(req: StillRequest, o: { texHref?: string; id?: string; theme?: PaperTheme; fixed?: boolean } = {}): string | null {
  const r = stillOps(req, o.theme)
  if (!r) return null
  const id = o.id ?? `s${(counter++).toString(36)}`
  return toSVG(r.ops, req.width, req.height, o.theme ?? MOSS, {
    texHref: o.texHref,
    scale: r.view.scale,
    id,
    width: o.fixed ? req.width : '100%',
    height: o.fixed ? req.height : '100%',
    attrs: 'preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false"',
  })
}
