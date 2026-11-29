// Two back ends for one draw list: Canvas 2D (the live stage) and SVG (stills and picture checks).
import { BEHIND_DASH, DASH, type Op, type PaperTheme, arrowPath } from './draw'
import { type V2, shade } from './math'

export interface CanvasOptions {
  scale?: number
  dpr?: number
  pattern?: CanvasPattern | null
  tileMM?: number
  tilePx?: number
}

export function drawCanvas(ctx: CanvasRenderingContext2D, ops: Op[], theme: PaperTheme, o: CanvasOptions = {}) {
  const scale = o.scale || 2
  const dpr = o.dpr || 1
  const poly = (P: V2[] | number[][]) => {
    ctx.beginPath()
    addPoly(P, 0)
  }
  const addPoly = (P: V2[] | number[][], dx: number) => {
    ctx.moveTo(P[0]![0]! + dx, P[0]![1]!)
    for (let i = 1; i < P.length; i++) ctx.lineTo(P[i]![0]! + dx, P[i]![1]!)
    ctx.closePath()
  }
  for (const op of ops) {
    if (op.op === 'mat') {
      ctx.save()
      ctx.globalAlpha = op.alpha
      ctx.shadowColor = 'rgba(28,22,12,0.28)'
      ctx.shadowBlur = 24 * dpr
      ctx.shadowOffsetY = 6 * dpr
      poly(op.top)
      ctx.fillStyle = op.color
      ctx.fill()
      ctx.shadowColor = 'transparent'
      for (const s of op.sides) {
        poly(s)
        ctx.fillStyle = shade(op.color, 0.72)
        ctx.fill()
      }
      poly(op.top)
      ctx.clip()
      for (const l of op.lines) {
        ctx.beginPath()
        ctx.moveTo(l.a[0], l.a[1])
        ctx.lineTo(l.b[0], l.b[1])
        ctx.strokeStyle = `rgba(${op.line},${l.strong ? op.grid[1] : op.grid[0]})`
        ctx.lineWidth = (l.strong ? 1 : 0.8) * dpr
        ctx.stroke()
      }
      ctx.restore()
    } else if (op.op === 'shadow') {
      // Draw the shape far off the canvas and keep only its blurred shadow.
      ctx.save()
      const sh = 10000
      ctx.shadowColor = `rgba(24,18,8,${op.alpha})`
      ctx.shadowBlur = op.blur
      ctx.shadowOffsetX = sh
      ctx.beginPath()
      for (const p of op.polys) addPoly(p, -sh)
      ctx.fillStyle = '#000'
      ctx.fill('nonzero')
      ctx.shadowColor = 'rgba(24,18,8,0.22)'
      ctx.shadowBlur = Math.max(1.5, op.blur * 0.18)
      ctx.beginPath()
      for (const p of op.contact) addPoly(p, -sh)
      ctx.fill('nonzero')
      ctx.restore()
    } else if (op.op === 'face') {
      if (op.under) {
        ctx.save()
        ctx.translate(op.under.dx, op.under.dy)
        poly(op.pts)
        ctx.fillStyle = `rgba(20,14,6,${op.under.alpha})`
        ctx.fill()
        ctx.restore()
      }
      poly(op.pts)
      let paint: string | CanvasGradient = op.fill
      if (op.grad) {
        const g = ctx.createLinearGradient(op.grad.x0, op.grad.y0, op.grad.x1, op.grad.y1)
        g.addColorStop(0, op.grad.c0)
        g.addColorStop(1, op.grad.c1)
        paint = g
      }
      ctx.fillStyle = paint
      ctx.fill()
      // A bent strip: close the hairline gap to its neighbour under the texture, so no seam shows.
      const seam = op.seam === true
      ctx.lineJoin = 'round'
      ctx.lineWidth = 0.9 * dpr
      if (seam) {
        ctx.strokeStyle = paint
        ctx.stroke()
      }
      if (op.tex && o.pattern) {
        const t = op.tex
        const k = (o.tileMM || 60) / (o.tilePx || 256)
        try {
          o.pattern.setTransform(new DOMMatrix([t[0]! * k, t[1]! * k, t[2]! * k, t[3]! * k, t[4]!, t[5]!]))
          ctx.save()
          ctx.globalAlpha = op.texAlpha
          ctx.fillStyle = o.pattern
          ctx.fill()
          ctx.restore()
        } catch {
          // An old browser without pattern transforms: the paper stays plain.
        }
      }
      if (!seam) {
        ctx.strokeStyle = op.stroke
        ctx.stroke()
      }
    } else if (op.op === 'line') {
      ctx.save()
      ctx.lineCap = 'round'
      ctx.globalAlpha = op.alpha
      ctx.beginPath()
      ctx.moveTo(op.a[0], op.a[1])
      ctx.lineTo(op.b[0], op.b[1])
      if (op.kind === 'crease') {
        ctx.strokeStyle = 'rgba(20,16,10,0.26)'
        ctx.lineWidth = 0.9 * dpr
        ctx.stroke()
      } else {
        ctx.setLineDash(DASH[op.kind].map((x) => x * dpr))
        ctx.strokeStyle = theme.halo
        ctx.globalAlpha = op.alpha * 0.85
        ctx.lineWidth = 4.6 * dpr
        ctx.stroke()
        ctx.globalAlpha = op.alpha
        ctx.strokeStyle = theme.ink
        ctx.lineWidth = 1.9 * dpr
        ctx.stroke()
      }
      ctx.restore()
    } else if (op.op === 'ghost') {
      ctx.save()
      ctx.globalAlpha = op.alpha
      ctx.setLineDash([1.2 * dpr, 4 * dpr])
      ctx.lineCap = 'round'
      ctx.beginPath()
      for (const p of op.polys) addPoly(p, 0)
      ctx.strokeStyle = theme.halo
      ctx.lineWidth = 3 * dpr
      ctx.stroke()
      ctx.strokeStyle = theme.ink
      ctx.lineWidth = 1.6 * dpr
      ctx.stroke()
      ctx.restore()
    } else if (op.op === 'arrow') {
      const A = arrowPath(op, scale, dpr)
      ctx.save()
      ctx.globalAlpha = op.alpha
      ctx.lineCap = 'round'
      ctx.lineJoin = 'round'
      // In front of the paper: solid. Behind it (a mountain arrow after the edge): dashed.
      const cut = A.behind ?? A.pts.length - 1
      const run = (from: number, to: number) => {
        ctx.beginPath()
        ctx.moveTo(A.pts[from]![0], A.pts[from]![1])
        for (let i = from + 1; i <= to; i++) ctx.lineTo(A.pts[i]![0], A.pts[i]![1])
      }
      run(0, cut)
      ctx.strokeStyle = theme.halo
      ctx.lineWidth = 7 * dpr
      ctx.stroke()
      ctx.strokeStyle = theme.ink
      ctx.lineWidth = 2.4 * dpr
      ctx.stroke()
      if (A.behind !== null) {
        run(cut, A.pts.length - 1)
        ctx.globalAlpha = op.alpha * 0.7
        ctx.strokeStyle = theme.halo
        ctx.lineWidth = 6 * dpr
        ctx.stroke()
        ctx.globalAlpha = op.alpha
        ctx.setLineDash(BEHIND_DASH.map((x) => x * dpr))
        ctx.strokeStyle = theme.ink
        ctx.lineWidth = 2.2 * dpr
        ctx.stroke()
        ctx.setLineDash([])
      }
      poly(A.head)
      ctx.strokeStyle = theme.halo
      ctx.lineWidth = 4.5 * dpr
      ctx.stroke()
      ctx.fillStyle = op.kind === 'mountain' ? theme.halo : theme.ink
      ctx.fill()
      ctx.strokeStyle = theme.ink
      ctx.lineWidth = 1.8 * dpr
      ctx.stroke()
      // The start dot.
      ctx.beginPath()
      ctx.arc(A.start[0], A.start[1], 3.4 * dpr, 0, 6.283)
      ctx.fillStyle = theme.halo
      ctx.fill()
      ctx.beginPath()
      ctx.arc(A.start[0], A.start[1], 2.2 * dpr, 0, 6.283)
      ctx.fillStyle = theme.ink
      ctx.fill()
      ctx.restore()
    }
  }
}

export interface SvgOptions {
  id?: string
  texHref?: string
  tilePx?: number
  tileMM?: number
  scale?: number
  bg?: string
  width?: number | string
  height?: number | string
  attrs?: string
}

/** The draw list as one SVG document. */
export function toSVG(ops: Op[], w: number, h: number, theme: PaperTheme, o: SvgOptions = {}): string {
  const f = (x: number) => (Math.round(x * 10) / 10).toString()
  const pts = (P: (V2 | number[])[]) => P.map((q) => f(q[0]!) + ',' + f(q[1]!)).join(' ')
  const path = (polys: (V2 | number[])[][]) => polys.map((P) => 'M' + pts(P).replace(/ /g, 'L') + 'Z').join('')
  const id = o.id || 'p'
  const tilePx = o.tilePx || 256
  let defs = ''
  let body = ''
  let n = 0
  if (o.texHref) defs += `<image id="${id}tx" href="${o.texHref}" xlink:href="${o.texHref}" width="${tilePx}" height="${tilePx}"/>`
  defs += `<filter id="${id}bl" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="8"/></filter>`
  for (const op of ops) {
    if (op.op === 'mat') {
      body += `<g opacity="${op.alpha}"><polygon points="${pts(op.top)}" fill="#1c160c" opacity=".18" transform="translate(0 6)" filter="url(#${id}bl)"/>`
      for (const s of op.sides) body += `<polygon points="${pts(s)}" fill="${shade(op.color, 0.72)}"/>`
      body += `<clipPath id="${id}mc"><polygon points="${pts(op.top)}"/></clipPath><polygon points="${pts(op.top)}" fill="${op.color}"/><g clip-path="url(#${id}mc)">`
      for (const l of op.lines)
        body += `<line x1="${f(l.a[0])}" y1="${f(l.a[1])}" x2="${f(l.b[0])}" y2="${f(l.b[1])}" stroke="rgb(${op.line})" stroke-opacity="${l.strong ? op.grid[1] : op.grid[0]}" stroke-width="${l.strong ? 1 : 0.8}"/>`
      body += '</g></g>'
    } else if (op.op === 'shadow') {
      const blur = Math.max(1, op.blur / 2)
      defs += `<filter id="${id}sh" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="${f(blur)}"/></filter>`
      body += `<path d="${path(op.polys)}" fill="#18120a" fill-opacity="${op.alpha}" filter="url(#${id}sh)"/>`
      body += `<path d="${path(op.contact)}" fill="#18120a" fill-opacity=".14" transform="translate(0.6 1)"/>`
    } else if (op.op === 'face') {
      n++
      const g = op.grad
      if (g) defs += `<linearGradient id="${id}g${n}" gradientUnits="userSpaceOnUse" x1="${f(g.x0)}" y1="${f(g.y0)}" x2="${f(g.x1)}" y2="${f(g.y1)}"><stop offset="0" stop-color="${g.c0}"/><stop offset="1" stop-color="${g.c1}"/></linearGradient>`
      if (op.under) body += `<polygon points="${pts(op.pts)}" fill="#140e06" fill-opacity="${op.under.alpha}" transform="translate(${f(op.under.dx)} ${f(op.under.dy)})"/>`
      const seam = op.seam === true
      const paint = g ? `url(#${id}g${n})` : op.fill
      body += `<polygon points="${pts(op.pts)}" fill="${paint}"${seam ? ` stroke="${paint}" stroke-width=".9" stroke-linejoin="round"` : ''}/>`
      if (op.tex && o.texHref) {
        const t = op.tex
        const k = (o.tileMM || 60) / tilePx
        defs += `<pattern id="${id}t${n}" patternUnits="userSpaceOnUse" width="${tilePx}" height="${tilePx}" patternTransform="matrix(${[t[0]! * k, t[1]! * k, t[2]! * k, t[3]! * k, t[4]!, t[5]!].map((x) => x.toFixed(4)).join(' ')})"><use href="#${id}tx" xlink:href="#${id}tx"/></pattern>`
        body += `<polygon points="${pts(op.pts)}" fill="url(#${id}t${n})" opacity="${op.texAlpha}"/>`
      }
      if (!seam) body += `<polygon points="${pts(op.pts)}" fill="none" stroke="${op.stroke}" stroke-width=".75" stroke-linejoin="round"/>`
    } else if (op.op === 'line') {
      const L = `x1="${f(op.a[0])}" y1="${f(op.a[1])}" x2="${f(op.b[0])}" y2="${f(op.b[1])}" stroke-linecap="round"`
      if (op.kind === 'crease') body += `<line ${L} stroke="#140f0a" stroke-opacity="${(0.26 * op.alpha).toFixed(3)}" stroke-width=".9"/>`
      else
        body += `<line ${L} stroke="${theme.halo}" stroke-opacity="${(0.85 * op.alpha).toFixed(3)}" stroke-width="4.6" stroke-dasharray="${DASH[op.kind].join(' ')}"/><line ${L} stroke="${theme.ink}" stroke-opacity="${op.alpha.toFixed(3)}" stroke-width="1.9" stroke-dasharray="${DASH[op.kind].join(' ')}"/>`
    } else if (op.op === 'ghost') {
      const d = path(op.polys)
      body += `<g opacity="${op.alpha.toFixed(3)}" fill="none" stroke-linecap="round" stroke-dasharray="1.2 4"><path d="${d}" stroke="${theme.halo}" stroke-width="3"/><path d="${d}" stroke="${theme.ink}" stroke-width="1.6"/></g>`
    } else if (op.op === 'arrow') {
      const A = arrowPath(op, o.scale || 2)
      const cut = A.behind ?? A.pts.length - 1
      const d = 'M' + A.pts.slice(0, cut + 1).map((q) => f(q[0]) + ' ' + f(q[1])).join('L')
      const headFill = op.kind === 'mountain' ? theme.halo : theme.ink
      body += `<g opacity="${op.alpha.toFixed(3)}" stroke-linecap="round" stroke-linejoin="round"><path d="${d}" fill="none" stroke="${theme.halo}" stroke-width="7"/><path d="${d}" fill="none" stroke="${theme.ink}" stroke-width="2.4"/>`
      if (A.behind !== null) {
        const e = 'M' + A.pts.slice(cut).map((q) => f(q[0]) + ' ' + f(q[1])).join('L')
        body += `<path d="${e}" fill="none" stroke="${theme.halo}" stroke-opacity=".7" stroke-width="6"/><path d="${e}" fill="none" stroke="${theme.ink}" stroke-width="2.2" stroke-dasharray="${BEHIND_DASH.join(' ')}"/>`
      }
      body += `<polygon points="${pts(A.head)}" fill="${headFill}" stroke="${theme.halo}" stroke-width="4.5"/><polygon points="${pts(A.head)}" fill="${headFill}" stroke="${theme.ink}" stroke-width="1.8"/>`
      body += `<circle cx="${f(A.start[0])}" cy="${f(A.start[1])}" r="3.4" fill="${theme.halo}"/><circle cx="${f(A.start[0])}" cy="${f(A.start[1])}" r="2.2" fill="${theme.ink}"/></g>`
    }
  }
  const size = `width="${o.width ?? w}" height="${o.height ?? h}"`
  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 ${f(w)} ${f(h)}" ${size}${o.attrs ? ' ' + o.attrs : ''}><defs>${defs}</defs>${o.bg ? `<rect width="${w}" height="${h}" fill="${o.bg}"/>` : ''}${body}</svg>`
}
