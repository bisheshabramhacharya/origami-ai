// Pictures for Models whose paper does not move: the library's line diagrams drawn as paper on the
// cutting mat, in the same colours as the moving paper, so every card in the app reads as one family.
//
// Two looks from one diagram:
//  - 'thumb': the finished model as a small paper cut-out with soft creases and a contact shadow. No
//    arrows, labels or dashes: at 80 px those read as a placeholder, not as a picture.
//  - 'step': a step diagram for the stage, with the fold lines, arrows and labels a folder needs, drawn
//    in the stage's ink with a light halo so they read on coloured and white paper alike.
import type { Diagram, DiagramPrimitive, PaperWeight, Point } from '@origami/core'
import { MOSS } from '../paper/theme'

export type PaperArtMode = 'thumb' | 'step'

export interface PaperArtOptions {
  mode: PaperArtMode
  /** Origami paper shows its colour; printer paper, card and the rest are white. */
  weight?: PaperWeight
}

const INK = MOSS.ink
const HALO = MOSS.halo

const SHEET_PATHS: Record<string, Point[]> = {
  square: [
    { x: 20, y: 20 },
    { x: 80, y: 20 },
    { x: 80, y: 80 },
    { x: 20, y: 80 },
  ],
  rectangle: [
    { x: 14, y: 28 },
    { x: 86, y: 28 },
    { x: 86, y: 72 },
    { x: 14, y: 72 },
  ],
  a4: [
    { x: 26, y: 12 },
    { x: 74, y: 12 },
    { x: 74, y: 88 },
    { x: 26, y: 88 },
  ],
  letter: [
    { x: 22.2, y: 14 },
    { x: 77.8, y: 14 },
    { x: 77.8, y: 86 },
    { x: 22.2, y: 86 },
  ],
}

function circlePoints(): Point[] {
  const pts: Point[] = []
  for (let i = 0; i < 48; i++) {
    const a = (i / 48) * Math.PI * 2
    pts.push({ x: 50 + 38 * Math.cos(a), y: 50 + 38 * Math.sin(a) })
  }
  return pts
}

/** A colour moved toward white (k > 0) or black (k < 0). */
function tone(hex: string, k: number): string {
  const n = parseInt(hex.slice(1), 16)
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => Math.round(k >= 0 ? c + (255 - c) * k : c * (1 + k)))
  return `#${ch.map((c) => Math.max(0, Math.min(255, c)).toString(16).padStart(2, '0')).join('')}`
}

const f = (v: number) => (Math.round(v * 100) / 100).toString()
const pts = (p: Point[], dx = 0, dy = 0) => p.map((q) => `${f(q.x + dx)},${f(q.y + dy)}`).join(' ')
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

function shapeOf(p: DiagramPrimitive): Point[] | null {
  if (p.kind === 'sheet') return p.shape === 'circle' ? circlePoints() : SHEET_PATHS[p.shape] ?? SHEET_PATHS.square!
  if (p.kind === 'polygon' || p.kind === 'shade') return p.points
  return null
}

/** The part of the 100 × 100 diagram that holds something, as a square box with some room around it. */
function frame(diagram: Diagram, mode: PaperArtMode): { x: number; y: number; size: number } {
  let x0 = Infinity
  let y0 = Infinity
  let x1 = -Infinity
  let y1 = -Infinity
  const add = (p: Point, r = 0) => {
    x0 = Math.min(x0, p.x - r)
    y0 = Math.min(y0, p.y - r)
    x1 = Math.max(x1, p.x + r)
    y1 = Math.max(y1, p.y + r)
  }
  for (const p of diagram.primitives) {
    const shape = shapeOf(p)
    if (shape) shape.forEach((q) => add(q))
    else if (p.kind === 'line' || p.kind === 'fold' || p.kind === 'crease' || p.kind === 'cut' || (mode === 'step' && p.kind === 'arrow')) {
      add(p.from)
      add(p.to)
    } else if (p.kind === 'dot' && mode === 'step') add(p.at, 2)
    else if (mode === 'step' && p.kind === 'curve-arrow') add(p.at, p.radius + 2)
    else if (mode === 'step' && p.kind === 'label') {
      add({ x: p.at.x, y: p.at.y - 5 })
      add({ x: p.at.x + p.text.length * 2.4, y: p.at.y + 1.5 })
    }
  }
  if (!Number.isFinite(x0)) return { x: 0, y: 0, size: 100 }
  const w = x1 - x0
  const h = y1 - y0
  const size = Math.max(w, h, 24) * (mode === 'thumb' ? 1.3 : 1.2)
  return { x: (x0 + x1) / 2 - size / 2, y: (y0 + y1) / 2 - size / 2, size }
}

function inside(poly: Point[], q: Point): boolean {
  let hit = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i]!
    const b = poly[j]!
    if (a.y > q.y !== b.y > q.y && q.x < ((b.x - a.x) * (q.y - a.y)) / (b.y - a.y) + a.x) hit = !hit
  }
  return hit
}

function arrowHead(from: Point, to: Point, len: number): Point[] {
  const a = Math.atan2(to.y - from.y, to.x - from.x)
  const w = 0.42
  return [to, { x: to.x - len * Math.cos(a - w), y: to.y - len * Math.sin(a - w) }, { x: to.x - len * Math.cos(a + w), y: to.y - len * Math.sin(a + w) }]
}

/** The diagram as paper on the mat, as an SVG string. Pure: the same input always gives the same picture. */
export function paperArtSVG(diagram: Diagram, o: PaperArtOptions): string {
  const coloured = o.weight === 'kami' || o.weight === 'tissue-foil'
  const paper = coloured ? MOSS.front : MOSS.back
  const { x, y, size } = frame(diagram, o.mode)
  const u = size / 100 // one picture unit in diagram units, so strokes look the same at any zoom
  const thumb = o.mode === 'thumb'
  const shapes = diagram.primitives.filter((p) => shapeOf(p) !== null)
  const out: string[] = []

  // Contact shadow under the whole cut-out.
  for (const p of shapes) {
    if (p.kind === 'shade') continue
    out.push(`<polygon points="${pts(shapeOf(p)!, 0.9 * u, 1.6 * u)}" fill="#1E1D1A" fill-opacity="0.22"/>`)
  }
  // The paper: each layer a touch lighter or darker than the one under it, with a fine edge.
  const steps = coloured ? [0, 0.1, -0.12, 0.18, -0.05, 0.06] : [0, -0.035, 0.03, -0.06, 0.015, -0.025]
  let layer = 0
  for (const p of shapes) {
    const shape = shapeOf(p)!
    if (p.kind === 'shade') {
      out.push(`<polygon points="${pts(shape)}" fill="${tone(paper, coloured ? -0.22 : -0.08)}" fill-opacity="0.7"/>`)
      continue
    }
    const fill = tone(paper, steps[layer % steps.length]!)
    layer++
    out.push(`<polygon points="${pts(shape)}" fill="${fill}" stroke="${tone(paper, coloured ? -0.35 : -0.18)}" stroke-width="${f(0.45 * u)}" stroke-linejoin="round"/>`)
    // Light from the top left, as on the stage.
    out.push(`<polygon points="${pts(shape)}" fill="url(#pa-light)"/>`)
  }

  const creaseLine = (a: Point, b: Point) => {
    const dark = tone(paper, coloured ? -0.3 : -0.16)
    const light = tone(paper, coloured ? 0.22 : 0.6)
    return (
      `<line x1="${f(a.x)}" y1="${f(a.y)}" x2="${f(b.x)}" y2="${f(b.y)}" stroke="${light}" stroke-width="${f(0.9 * u)}" stroke-linecap="round" stroke-opacity="0.7"/>` +
      `<line x1="${f(a.x)}" y1="${f(a.y)}" x2="${f(b.x)}" y2="${f(b.y)}" stroke="${dark}" stroke-width="${f(0.45 * u)}" stroke-linecap="round"/>`
    )
  }
  const inkLine = (a: Point, b: Point, dash: string | null, width = 0.7) =>
    `<line x1="${f(a.x)}" y1="${f(a.y)}" x2="${f(b.x)}" y2="${f(b.y)}" stroke="${HALO}" stroke-opacity="0.85" stroke-width="${f((width + 1) * u)}" stroke-linecap="round"/>` +
    `<line x1="${f(a.x)}" y1="${f(a.y)}" x2="${f(b.x)}" y2="${f(b.y)}" stroke="${INK}" stroke-width="${f(width * u)}"${dash ? ` stroke-dasharray="${dash}"` : ''} stroke-linecap="${dash ? 'butt' : 'round'}"/>`
  const dash = (pattern: number[]) => pattern.map((v) => f(v * u)).join(' ')

  for (const p of diagram.primitives) {
    switch (p.kind) {
      case 'fold':
        if (thumb) out.push(creaseLine(p.from, p.to))
        else if (p.fold === 'valley') out.push(inkLine(p.from, p.to, dash([3.2, 2])))
        else if (p.fold === 'mountain') out.push(inkLine(p.from, p.to, dash([4.4, 1.5, 1, 1.5, 1, 1.5])))
        else out.push(creaseLine(p.from, p.to))
        break
      case 'crease':
        out.push(creaseLine(p.from, p.to))
        break
      case 'cut':
        if (thumb) out.push(creaseLine(p.from, p.to))
        else out.push(inkLine(p.from, p.to, dash([4, 1.4, 1, 1.4]), 0.8))
        break
      case 'line':
        if (thumb) out.push(`<line x1="${f(p.from.x)}" y1="${f(p.from.y)}" x2="${f(p.to.x)}" y2="${f(p.to.y)}" stroke="${tone(paper, coloured ? -0.3 : -0.45)}" stroke-width="${f(0.7 * u)}" stroke-linecap="round"/>`)
        else out.push(inkLine(p.from, p.to, p.dashed ? dash([2, 2]) : null, 0.6))
        break
      case 'dot':
        // On a thumbnail, only a dot on the paper (an eye) belongs to the picture.
        if (thumb && !shapes.some((q) => inside(shapeOf(q)!, p.at))) break
        out.push(`<circle cx="${f(p.at.x)}" cy="${f(p.at.y)}" r="${f(1.1 * u)}" fill="${coloured ? HALO : INK}"/>`)
        if (!thumb && p.label) out.push(label(p.at.x + 2.6 * u, p.at.y + 1 * u, p.label, u))
        break
      case 'arrow':
        if (!thumb) {
          out.push(inkLine(p.from, p.to, null, 0.8))
          out.push(`<polygon points="${pts(arrowHead(p.from, p.to, 3.2 * u))}" fill="${INK}" stroke="${HALO}" stroke-width="${f(0.5 * u)}" stroke-linejoin="round" paint-order="stroke"/>`)
        }
        break
      case 'curve-arrow':
        if (!thumb) {
          const r = p.radius
          const sweep = p.degrees >= 0 ? 1 : 0
          const a = { x: p.at.x - r, y: p.at.y }
          const b = { x: p.at.x + r, y: p.at.y }
          const d = `M ${f(a.x)} ${f(a.y)} A ${f(r)} ${f(r)} 0 0 ${sweep} ${f(b.x)} ${f(b.y)}`
          out.push(`<path d="${d}" fill="none" stroke="${HALO}" stroke-opacity="0.85" stroke-width="${f(1.8 * u)}"/>`)
          out.push(`<path d="${d}" fill="none" stroke="${INK}" stroke-width="${f(0.8 * u)}"/>`)
          out.push(`<polygon points="${pts(arrowHead({ x: b.x, y: b.y - (sweep ? 3 : -3) }, b, 3.2 * u))}" fill="${INK}"/>`)
        }
        break
      case 'label':
        if (!thumb) out.push(label(p.at.x, p.at.y, p.text, u))
        break
      default:
        break
    }
  }

  const defs =
    '<defs><linearGradient id="pa-light" x1="0" y1="0" x2="1" y2="1">' +
    '<stop offset="0" stop-color="#FFFFFF" stop-opacity="0.16"/><stop offset="0.55" stop-color="#FFFFFF" stop-opacity="0"/>' +
    '<stop offset="1" stop-color="#1E1D1A" stop-opacity="0.1"/></linearGradient></defs>'
  const title = diagram.caption ? `<title>${esc(diagram.caption)}</title>` : ''
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${f(x)} ${f(y)} ${f(size)} ${f(size)}" font-family="Inter, system-ui, sans-serif">${title}${defs}${out.join('')}</svg>`
}

function label(x: number, y: number, text: string, u: number): string {
  return `<text x="${f(x)}" y="${f(y)}" font-size="${f(3.6 * u)}" font-weight="600" fill="${INK}" stroke="${HALO}" stroke-width="${f(0.9 * u)}" stroke-linejoin="round" paint-order="stroke">${esc(text)}</text>`
}
