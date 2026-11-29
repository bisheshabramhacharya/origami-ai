// The goal of a Step, as a picture: the paper at the end of the Step, with the paper that changed in
// it lit, and the picture closed in on it when it is a small part of the model.
import type { ModelPaper } from './engine'
import type { V3 } from './math'

export interface Goal {
  /** Per face of the Step's end (its last move's faces): changed in this Step. */
  changed: boolean[]
  /** Points to frame closely, when the change is a small part of the model. */
  focus: V3[] | null
}

/** Is (x, y) inside a convex polygon given as flat [x, y, x, y, ...] (either winding)? */
function insideUv(u: number[], from: number, n: number, x: number, y: number): boolean {
  let sign = 0
  for (let i = 0; i < n; i++) {
    const ax = u[(from + i) * 2]!
    const ay = u[(from + i) * 2 + 1]!
    const bx = u[(from + ((i + 1) % n)) * 2]!
    const by = u[(from + ((i + 1) % n)) * 2 + 1]!
    const c = (bx - ax) * (y - ay) - (by - ay) * (x - ax)
    if (Math.abs(c) < 1e-6) continue
    const s = Math.sign(c)
    if (sign === 0) sign = s
    else if (s !== sign) return false
  }
  return true
}

/** Which paper changed in Step si: folded by a move of it and not unfolded again. Null on the last Step. */
export function goalOf(paper: ModelPaper, si: number): Goal | null {
  if (si >= paper.count - 1) return null
  const st = paper.step(si)
  if (st.still) return null
  const lastMove = st.m.length - 1
  const end = paper.rec(si, lastMove)
  const final = end.m
  // A point inside each face of the end, on the sheet.
  const probes = final.s.map((n, fi) => {
    let x = 0
    let y = 0
    for (let i = 0; i < n; i++) {
      x += final.u[(end.offs[fi]! + i) * 2]!
      y += final.u[(end.offs[fi]! + i) * 2 + 1]!
    }
    return [x / n, y / n] as const
  })
  const changed = new Array<boolean>(final.s.length).fill(false)
  for (let mi = 0; mi <= lastMove; mi++) {
    const rec = paper.rec(si, mi)
    if (rec.kind !== 'fold' || rec.all || rec.isStatic) continue
    const undo = rec.m.kind === 'unfold'
    probes.forEach(([x, y], fi) => {
      for (let g = 0; g < rec.m.s.length; g++) {
        if (!insideUv(rec.m.u, rec.offs[g]!, rec.m.s[g]!, x, y)) continue
        if (rec.moving[g]) changed[fi] = !undo
        break
      }
    })
  }
  if (!changed.some(Boolean)) return { changed, focus: null }
  // Close in when the change is a small part of the model.
  const P = final.f[final.f.length - 1]!.P
  const all: V3[] = []
  const lit: V3[] = []
  final.s.forEach((n, fi) => {
    for (let i = 0; i < n; i++) {
      const k = (end.offs[fi]! + i) * 3
      const p: V3 = [P[k]!, P[k + 1]!, P[k + 2]!]
      all.push(p)
      if (changed[fi]) lit.push(p)
    }
  })
  const extent = (ps: V3[]) => {
    let x0 = Infinity
    let x1 = -Infinity
    let y0 = Infinity
    let y1 = -Infinity
    for (const p of ps) {
      x0 = Math.min(x0, p[0])
      x1 = Math.max(x1, p[0])
      y0 = Math.min(y0, p[1])
      y1 = Math.max(y1, p[1])
    }
    return Math.max(x1 - x0, y1 - y0)
  }
  return { changed, focus: extent(lit) < 0.5 * extent(all) ? lit : null }
}
