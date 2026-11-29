// Picture checks of the paper alone: every move of a model at a few moments, as the stage frames
// them, in one contact sheet. Quicker than the full screens when working on the paper.
//
//   node <tsx> apps/web/scripts/snap/moves.tsx <outdir> <course id> [step regex] [moments, e.g. 0,0.5,1] [goals]
// With `goals`, each Step's goal picture instead.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { courseById } from '../../src/lib/content'
import { paperFor } from '../../src/paper/engine'
import { stillSVG } from '../../src/paper/still'

const here = dirname(fileURLToPath(import.meta.url))
const web = resolve(here, '../..')
const out = resolve(process.argv[2] ?? '.')
const course = courseById(process.argv[3] ?? 'origami-crane')!
const only = new RegExp(process.argv[4] ?? '.')
const moments = (process.argv[5] ?? '0,0.5,1').split(',').map(Number)
mkdirSync(out, { recursive: true })
const tex = 'data:image/png;base64,' + readFileSync(join(web, 'src/paper/fibre.png')).toString('base64')
const paper = paperFor(course.model)!
const W = 350
const H = 400
const cells: Array<{ file: string; label: string }> = []
const goals = process.argv[6] === 'goals'
for (let si = 0; si <= paper.count && goals; si++) {
  const name = `s${String(si + 1).padStart(2, '0')}`
  if (!only.test(name) || si >= paper.count) continue
  const svg = stillSVG({ model: course.model, step: si, width: W, height: W, margin: 1.16, mat: false, goal: true }, { texHref: tex, fixed: true, id: `g${si}` })
  if (!svg) continue
  writeFileSync(join(out, `${name}-goal.svg`), svg)
  cells.push({ file: `${name}-goal.svg`, label: `${name} goal` })
}
for (let si = 0; si <= paper.count && !goals; si++) {
  const name = si < paper.count ? `s${String(si + 1).padStart(2, '0')}` : 'done'
  if (!only.test(name)) continue
  const st = paper.step(si)
  const moves = si < paper.count && !st.still ? st.m.length : 1
  for (let mi = 0; mi < moves; mi++) {
    for (const at of si < paper.count && !st.still ? moments : [1]) {
      const fx = at <= 0 ? { arrowReveal: 1, arrowAlpha: 1, ghostAlpha: 0.6 } : { arrowReveal: 1, arrowAlpha: Math.max(0, 1 - at * 1.7), ghostAlpha: Math.max(0, 0.5 * (1 - at * 1.4)) }
      const finished = si >= paper.count
      const svg = stillSVG(
        finished
          ? { model: course.model, step: paper.finishedIndex, width: W, height: H + 20, frame: 'scene', margin: 1.45 }
          : { model: course.model, step: si, move: mi, at, fx, glow: at <= 0 ? 0.6 : 0.6 + 0.4 * Math.sin(Math.PI * at), dim: 0.1, width: W, height: H, frame: 'step', margin: 1.28 },
        { texHref: tex, fixed: true, id: `c${cells.length}` },
      )
      if (!svg) continue
      const file = `${name}-m${mi + 1}-${at}.svg`
      writeFileSync(join(out, file), svg)
      cells.push({ file, label: `${name} move ${mi + 1}/${moves} ${st.m[mi]?.kind ?? ''} t=${at}` })
    }
  }
}
writeFileSync(join(out, 'cells.json'), JSON.stringify(cells))
console.log(`${cells.length} pictures -> ${out}`)
