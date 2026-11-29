// Picture checks, step 1: renders the real screens to HTML (React's renderToString), with every
// picture of the paper written as an SVG beside it. snap.py turns the SVGs into PNGs and each HTML
// page into a phone (390 x 844) and a desktop (1280 x 800) picture.
//
//   node <tsx> apps/web/scripts/snap/render.tsx <outdir>
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import React, { type ReactElement } from 'react'
import { renderToString } from 'react-dom/server'
import { courseById } from '../../src/lib/content'
import type { Progress } from '../../src/lib/progress'
import { paperFor } from '../../src/paper/engine'
import { type StillRequest, stillSVG } from '../../src/paper/still'
import { DoneScreen } from '../../src/screens/DoneScreen'
import { FoldScreen } from '../../src/screens/FoldScreen'
import { LibraryScreen } from '../../src/screens/LibraryScreen'
import { PrepareScreen } from '../../src/screens/PrepareScreen'
import { RenderProvider, type Renderers, type StageProps, type StillProps } from '../../src/ui/render'

const here = dirname(fileURLToPath(import.meta.url))
const web = resolve(here, '../..')
const out = resolve(process.argv[2] ?? '.')
mkdirSync(join(out, 'assets'), { recursive: true })
mkdirSync(join(out, 'html'), { recursive: true })

const tex = 'data:image/png;base64,' + readFileSync(join(web, 'src/paper/fibre.png')).toString('base64')

type Viewport = 'phone' | 'desktop'
interface Asset {
  svg: string
  png: string
  w: number
  h: number
}
interface Page {
  name: string
  group: string
  viewport: Viewport
  /** The system appearance the page is drawn in. */
  scheme: 'light' | 'dark'
  html: string
  /** Full page height (library) or one screen. */
  full: boolean
}

const assets: Asset[] = []
const pages: Page[] = []
const seen = new Map<string, string>()

/** Writes one picture of the paper and returns where the page finds its PNG. */
function picture(req: StillRequest): string | null {
  const svg = stillSVG(req, { texHref: tex, fixed: true, id: `a${assets.length}` })
  if (!svg) return null
  const known = seen.get(svg)
  if (known) return known
  const id = `a${String(assets.length).padStart(4, '0')}`
  writeFileSync(join(out, 'assets', `${id}.svg`), svg)
  const png = `../assets/${id}.png`
  assets.push({ svg: `assets/${id}.svg`, png: `assets/${id}.png`, w: req.width, h: req.height })
  seen.set(svg, png)
  return png
}

/** The stage's size on each layout, as the CSS lays it out (close enough: the picture covers its box). */
// The phone's fold stage grows and shrinks with the words under it (about 434 to 560 px tall): the
// picture is drawn at the tallest, with the paper kept in the band the shortest still shows.
const STAGE: Record<Viewport, { fold: [number, number]; done: [number, number] }> = {
  phone: { fold: [350, 560], done: [350, 420] },
  desktop: { fold: [784, 636], done: [660, 600] },
}

let viewport: Viewport = 'phone'
/** The appearance of the page being drawn: the mat under the paper follows it. */
let scheme: 'light' | 'dark' = 'light'

function StillImg({ spec, width, height, className }: StillProps) {
  const src = picture({ scheme, ...spec, width, height })
  if (!src) return null
  return (
    <span className={`still ${className ?? ''}`} aria-hidden="true">
      <img src={src} alt="" />
    </span>
  )
}

function StageImg({ course, step, finished, moment, inset }: StageProps) {
  const paper = paperFor(course.model)
  if (!paper) return null
  const [w, h] = STAGE[viewport][finished ? 'done' : 'fold']
  const band = viewport === 'phone' && !finished ? (560 - 434) / 2 : 0
  const base = inset ? inset(w, h) : { top: 0, right: 0, bottom: 0, left: 0 }
  const ins = band || inset ? { ...base, top: base.top + band, bottom: base.bottom + band } : undefined
  let req: StillRequest
  if (finished) {
    const whole = course.end >= paper.count - 1
    req = { model: course.model, step: whole ? paper.finishedIndex : course.end, width: w, height: h, frame: 'scene', margin: 1.45, inset: ins }
  } else {
    const at = moment?.at ?? 0
    // As the player draws it: before the move the arrow and the landing outline; during it, the flap lit.
    const fx = at <= 0 ? { arrowReveal: 1, arrowAlpha: 1, ghostAlpha: 0.6 } : { arrowReveal: 1, arrowAlpha: Math.max(0, 1 - at * 1.7), ghostAlpha: Math.max(0, 0.5 * (1 - at * 1.4)) }
    const glow = at <= 0 ? 0.6 : 0.6 + 0.4 * Math.sin(Math.PI * at)
    req = { model: course.model, step, move: moment?.move ?? 0, at, fx, glow, dim: 0.1, width: w, height: h, frame: 'step', margin: 1.28, inset: ins }
  }
  const src = picture({ ...req, scheme })
  return src ? (
    <span className="still stage-canvas" aria-hidden="true">
      <img src={src} alt="" />
    </span>
  ) : null
}

const renderers: Renderers = { still: (p) => <StillImg {...p} />, stage: (p) => <StageImg {...p} /> }

function page(name: string, group: string, vp: Viewport, el: ReactElement, full = false, sch: 'light' | 'dark' = 'light') {
  viewport = vp
  scheme = sch
  const body = renderToString(<RenderProvider value={renderers}>{el}</RenderProvider>)
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${name}</title><style>/*CSS*/</style></head><body><div id="root">${body}</div></body></html>`
  const file = `html/${vp}-${name}.html`
  writeFileSync(join(out, file), html)
  pages.push({ name, group, viewport: vp, scheme: sch, html: file, full })
}

const noop = () => {}
const crane = courseById('origami-crane')!
const dart = courseById('paper-plane-dart')!
const progress: Progress = { 'origami-crane': { step: 8, at: 1 } }

for (const vp of ['phone', 'desktop'] as const) {
  page('library', 'screens', vp, <LibraryScreen progress={progress} onSearch={noop} />, true)
  page('library-new', 'screens', vp, <LibraryScreen progress={{}} onSearch={noop} />, true)
  page('search-a-crane', 'screens', vp, <LibraryScreen progress={progress} query="a crane" onSearch={noop} />, true)
  page('prepare-crane', 'screens', vp, <PrepareScreen course={crane} back="#/" />)
  page('done-crane', 'screens', vp, <DoneScreen course={crane} minutes={14} />)
  page('done-plane', 'screens', vp, <DoneScreen course={dart} minutes={4} />)
}

// Every step of the crane and the plane, on a phone: before the first move, and halfway through it.
for (const course of [crane, dart]) {
  const short = course.id === crane.id ? 'crane' : 'plane'
  for (let si = 0; si <= course.end; si++) {
    const n = String(si + 1).padStart(2, '0')
    page(`fold-${short}-${n}-start`, `fold-${short}`, 'phone', <FoldScreen course={course} step={si} navigate={noop} moment={{ move: 0, at: 0, playing: false }} />)
    page(`fold-${short}-${n}-mid`, `fold-${short}`, 'phone', <FoldScreen course={course} step={si} navigate={noop} moment={{ move: 0, at: 0.5, playing: true }} />)
  }
}

// Desktop: the first step, the square base, the first petal fold and the last step of the crane.
for (const si of [0, 6, 10, crane.end]) {
  const n = String(si + 1).padStart(2, '0')
  page(`fold-crane-${n}`, 'fold-desktop', 'desktop', <FoldScreen course={crane} step={si} navigate={noop} moment={{ move: 0, at: 0, playing: false }} />)
}

// A non-moving model, for the step-diagram layout, and its finished picture.
const other = courseById('jumping-frog') ?? null
if (other) {
  page('fold-other-01', 'screens', 'phone', <FoldScreen course={other} step={0} navigate={noop} />)
  page('fold-other-03', 'screens', 'phone', <FoldScreen course={other} step={2} navigate={noop} />)
  page('done-other', 'screens', 'phone', <DoneScreen course={other} minutes={9} />)
}

// Dark appearance: the main screens, with the system set to dark.
for (const vp of ['phone', 'desktop'] as const) {
  page('dark-library', 'dark', vp, <LibraryScreen progress={progress} onSearch={noop} />, true, 'dark')
  page('dark-prepare-crane', 'dark', vp, <PrepareScreen course={crane} back="#/" />, false, 'dark')
  page('dark-fold-crane-08', 'dark', vp, <FoldScreen course={crane} step={7} navigate={noop} moment={{ move: 0, at: 0, playing: false }} />, false, 'dark')
  page('dark-done-crane', 'dark', vp, <DoneScreen course={crane} minutes={14} />, false, 'dark')
}
if (other) page('dark-fold-other-01', 'dark', 'phone', <FoldScreen course={other} step={0} navigate={noop} />, false, 'dark')

writeFileSync(join(out, 'manifest.json'), JSON.stringify({ web, pages, assets }, null, 1))
console.log(`${pages.length} pages, ${assets.length} pictures -> ${out}`)
void React // JSX here compiles to React.createElement.
