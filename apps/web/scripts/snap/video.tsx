// Screen recording, the JavaScript half. Two passes, with video.py in between (see video.sh):
//
//   node <tsx> video.tsx pages  <work> <round label>
//     Renders every screen state the recording needs to HTML (React's renderToString, as render.tsx
//     does), with the stage left as an empty slot that video.py paints black, white or clear to find
//     the stage and lift the chip and the goal picture off it.
//   node <tsx> video.tsx frames <work>
//     Plays both models with the app's own Player (player.ts, run as is with only its canvas
//     drawing swapped for a capture of the draw list), at 60 ticks a second like requestAnimationFrame,
//     in the stage size that video.py measured; every second draw list becomes an SVG frame (30 fps).
//     Writes timeline.json: for each video frame, which screen state, which stage frame, where the
//     ruler is and any tap or crossfade.
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import React, { type ReactElement } from 'react'
import { renderToString } from 'react-dom/server'
import { type Course, courseById } from '../../src/lib/content'
import { toSVG } from '../../src/paper/backends'
import { type ModelPaper, paperFor } from '../../src/paper/engine'
import { type StillRequest, stillSVG } from '../../src/paper/still'
import { MOSS } from '../../src/paper/theme'
import { DoneScreen } from '../../src/screens/DoneScreen'
import { FoldScreen, stageInset } from '../../src/screens/FoldScreen'
import { LibraryScreen } from '../../src/screens/LibraryScreen'
import { PrepareScreen } from '../../src/screens/PrepareScreen'
import { Lockup } from '../../src/ui/parts'
import { RenderProvider, type Renderers, type StillProps } from '../../src/ui/render'

const here = dirname(fileURLToPath(import.meta.url))
const web = resolve(here, '../..')
const mode = process.argv[2]
const work = resolve(process.argv[3] ?? '.')
const label = process.argv[4] ?? ''
mkdirSync(work, { recursive: true })

/** The speed the folds play at: the app's own 1.5x setting, to keep the recording brisk. */
const SPEED = 1.5
const FPS = 30
const TICK = 60

const crane = courseById('origami-crane')!
const dart = courseById('paper-plane-dart')!
const COURSES: Array<{ course: Course; short: string }> = [
  { course: crane, short: 'crane' },
  { course: dart, short: 'plane' },
]

const pad = (n: number) => String(n).padStart(2, '0')
const stepKey = (short: string, si: number) => `fold-${short}-${pad(si + 1)}`

/** The screen states of one model's fold: per Step, one per move while it plays, and the rest. */
function foldStates(course: Course, short: string) {
  const paper = paperFor(course.model)!
  const out: Array<{ key: string; si: number; move: number; at: number; playing: boolean; ground: string; full: boolean; ruler: string | null }> = []
  for (let si = 0; si <= course.end; si++) {
    const st = paper.step(si)
    const base = stepKey(short, si)
    if (st.still) {
      out.push({ key: `${base}-s`, si, move: 0, at: 0, playing: false, ground: `${base}-s`, full: false, ruler: null })
      continue
    }
    const M = st.m.length
    // The ruler empty (at -mi puts it at 0); the full one is drawn from at = M - mi.
    for (let mi = 0; mi < M; mi++) out.push({ key: `${base}-m${mi}`, si, move: mi, at: -mi, playing: true, ground: `${base}-m0`, full: true, ruler: `${base}-m0` })
    // Paused at the end (play button showing): only the last Step waits that long; the others are left mid-rest by Next.
    if (si === course.end) out.push({ key: `${base}-rest`, si, move: M - 1, at: 1, playing: false, ground: `${base}-m0`, full: false, ruler: `${base}-m0` })
  }
  return out
}

// ---------------------------------------------------------------- pass 1: the screens

function pages() {
  mkdirSync(join(work, 'assets'), { recursive: true })
  mkdirSync(join(work, 'html'), { recursive: true })
  const tex = 'data:image/png;base64,' + readFileSync(join(web, 'src/paper/fibre.png')).toString('base64')
  const assets: Array<{ svg: string; png: string; w: number; h: number }> = []
  const seen = new Map<string, string>()
  const list: Array<Record<string, unknown>> = []

  function picture(req: StillRequest): string | null {
    const svg = stillSVG(req, { texHref: tex, fixed: true, id: `a${assets.length}` })
    if (!svg) return null
    const known = seen.get(svg)
    if (known) return known
    const id = `a${String(assets.length).padStart(4, '0')}`
    writeFileSync(join(work, 'assets', `${id}.svg`), svg)
    const png = `../assets/${id}.png`
    assets.push({ svg: `assets/${id}.svg`, png: `assets/${id}.png`, w: req.width, h: req.height })
    seen.set(svg, png)
    return png
  }
  function StillImg({ spec, width, height, className }: StillProps) {
    const src = picture({ ...spec, width, height })
    if (!src) return null
    return (
      <span className={`still ${className ?? ''}`} aria-hidden="true">
        <img src={src} alt="" />
      </span>
    )
  }
  // The stage: an empty slot where the live paper goes, painted by video.py.
  const renderers: Renderers = {
    still: (p) => <StillImg {...p} />,
    stage: () => <span className="still stage-canvas vslot" aria-hidden="true" />,
  }
  function html(name: string, el: ReactElement) {
    let body = renderToString(<RenderProvider value={renderers}>{el}</RenderProvider>)
    // The speed button as it reads after one press (1x to 1.5x): the recording plays at that speed.
    body = body.replace(/(class="speed"[^>]*>)1(<!-- -->)?×/, (_m, a: string) => `${a}${SPEED}×`).replace('Speed 1 times', `Speed ${SPEED} times`)
    const doc = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${name}</title><style>/*CSS*/</style></head><body><div id="root">${body}</div></body></html>`
    const file = `html/${name}.html`
    writeFileSync(join(work, file), doc)
    return file
  }
  const plain = (key: string, el: ReactElement, mark?: string, full = false) => list.push({ key, kind: 'plain', html: html(key, el), mark: mark ?? null, full })
  const noop = () => {}

  const title = (
    <main className="screen" style={{ minHeight: '844px', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '22px', padding: '0 36px', textAlign: 'center' }}>
      <Lockup />
      <p style={{ font: '500 15px/1.45 var(--font-text)', color: 'var(--text-2)', maxWidth: '280px' }}>Origami AI · rendered from the app’s own screens and fold engine</p>
      {label ? <span className="eyebrow">Review {label}</span> : null}
    </main>
  )
  plain('title', title)
  plain('library', <LibraryScreen progress={{}} onSearch={noop} />, '.search', true)
  plain('search', <LibraryScreen progress={{}} query="a crane" onSearch={noop} />, '.results a.list-row[href*="origami-crane"]', true)
  for (const { course, short } of COURSES) {
    plain(`prep-${short}`, <PrepareScreen course={course} back="#/" />, '.prep-body .btn.primary')
    for (const s of foldStates(course, short)) {
      const el = (at: number) => <FoldScreen course={course} step={s.si} navigate={noop} moment={{ move: s.move, at, playing: s.playing }} />
      const entry: Record<string, unknown> = { key: s.key, kind: 'stage', html: html(s.key, el(s.at)), ground: s.ground, ruler: s.ruler, mark: '.btn.next' }
      // The ruler full, for the part of it the fold has covered.
      if (s.full) entry.full = html(`${s.key}-full`, el(paperFor(course.model)!.step(s.si).m.length - s.move))
      list.push(entry)
    }
    list.push({ key: `done-${short}`, kind: 'stage', html: html(`done-${short}`, <DoneScreen course={course} />), ground: `done-${short}`, ruler: null, mark: null })
  }
  // The ruler's knob, halfway along, to lift it off the page.
  list.push({ key: 'knob', kind: 'knob', html: html('knob', <FoldScreen course={crane} step={3} navigate={noop} moment={{ move: 0, at: 0.5, playing: true }} />) })

  writeFileSync(join(work, 'manifest.json'), JSON.stringify({ web, pages: list, assets }, null, 1))
  console.log(`${list.length} screen states, ${assets.length} pictures -> ${work}`)
}

// ---------------------------------------------------------------- pass 2: the paper, played

interface Shot {
  c: string
  s?: number
  p?: number
  tap?: { on: string; k: number }
}
interface Frame {
  a: Shot
  b?: Shot
  t?: number
}

async function loadPlayer() {
  // player.ts as it is, with its imports made absolute and drawCanvas swapped for a capture of the draw list.
  const dir = join(web, 'src/paper')
  let code = readFileSync(join(dir, 'player.ts'), 'utf8').replace(/from '\.\/([A-Za-z]+)'/g, (_m, f: string) => `from '${join(dir, f)}'`)
  const imp = `import { drawCanvas } from '${join(dir, 'backends')}'`
  if (!code.includes(imp)) throw new Error('player.ts no longer imports drawCanvas the way video.tsx expects')
  code = code.replace(imp, 'const drawCanvas = (_ctx: unknown, ops: unknown, _theme: unknown, o: unknown) => (globalThis as any).__paperFrame(ops, o)')
  const file = join(work, 'player.capture.ts')
  writeFileSync(file, code)
  const g = globalThis as any
  g.requestAnimationFrame = () => 0
  g.cancelAnimationFrame = () => {}
  g.devicePixelRatio = 1
  return (await import(pathToFileURL(file).href)).Player as new (...a: any[]) => any
}

async function frames() {
  const Player = await loadPlayer()
  const geo = JSON.parse(readFileSync(join(work, 'geometry.json'), 'utf8')) as { rects: Record<string, [number, number, number, number]>; scale: number }
  const texHref = pathToFileURL(join(web, 'src/paper/fibre.png')).href
  const dir = join(work, 'frames')
  mkdirSync(dir, { recursive: true })
  const timeline: Frame[] = []
  const hashes = new Map<string, number>()
  let svgCount = 0
  // A crossfade in progress: the frozen frame it leaves and how many frames are left.
  let fade: { from: Frame; n: number; left: number } | null = null

  function push(a: Shot) {
    if (!fade) {
      timeline.push({ a })
      return
    }
    // A frame that was itself mid-fade fades on from the screen it was fading to.
    const from = fade.from.b ?? fade.from.a
    timeline.push({ a: from, b: a, t: (fade.n - fade.left + 1) / (fade.n + 1) })
    if (--fade.left <= 0) fade = null
  }
  function crossfade(seconds: number) {
    const last = timeline[timeline.length - 1]!
    const n = Math.max(1, Math.round(seconds * FPS))
    fade = { from: last, n, left: n }
  }
  const hold = (shot: Shot, seconds: number) => {
    for (let i = 0; i < Math.round(seconds * FPS); i++) push(shot)
  }
  const tap = (c: string, on: string, seconds = 0.45) => {
    const n = Math.round(seconds * FPS)
    for (let i = 0; i < n; i++) push({ c, tap: { on, k: (i + 1) / n } })
  }

  function stageSize(key: string) {
    const r = geo.rects[key]
    if (!r) throw new Error(`no stage measured for ${key}`)
    return { w: r[2] / geo.scale, h: r[3] / geo.scale }
  }

  /** One live stage: the app's Player on a stand-in canvas, its loop called by hand at 60 ticks a second. */
  class Stage {
    p: any
    size: { w: number; h: number }
    captured: { ops: any; o: any } | null = null
    ended = false
    now = 1000
    tick = 0
    constructor(paper: ModelPaper, size: { w: number; h: number }, inset: (w: number, h: number) => any, finished: boolean) {
      this.size = size
      const parent = { getBoundingClientRect: () => ({ width: this.size.w, height: this.size.h }) }
      const ctx: any = new Proxy(function () {}, { get: () => ctx, apply: () => ctx, set: () => true })
      const canvas = { parentElement: parent, getContext: () => ctx, width: 0, height: 0, style: {} as Record<string, string> }
      this.p = new Player(paper, canvas, MOSS, { onStepEnd: () => (this.ended = true), inset }, { reducedMotion: false, finished })
    }
    resize(size: { w: number; h: number }) {
      this.size = size
      this.p.resize()
    }
    /** Runs the loop for one video frame (two ticks) and returns the SVG frame's number. */
    step(): number {
      const g = globalThis as any
      let last: { ops: any; o: any } | null = null
      g.__paperFrame = (ops: any, o: any) => (last = { ops, o })
      for (let k = 0; k < TICK / FPS; k++) {
        this.now += 1000 / TICK
        this.p.loop(this.now)
      }
      const { ops, o } = last!
      const { w, h } = this.size
      const svg = toSVG(ops, w, h, MOSS, { texHref, scale: o.scale, id: 'f', width: w, height: h })
      const hash = createHash('sha1').update(svg).digest('hex')
      let n = hashes.get(hash)
      if (n === undefined) {
        n = svgCount++
        hashes.set(hash, n)
        writeFileSync(join(dir, `${String(n).padStart(5, '0')}.svg`), svg)
      }
      return n
    }
  }

  // Title, library, search.
  hold({ c: 'title' }, 1.6)
  crossfade(0.35)
  hold({ c: 'library' }, 1.7)
  tap('library', 'library')
  crossfade(0.25)
  hold({ c: 'search' }, 2.0)
  tap('search', 'search')
  crossfade(0.25)

  for (const { course, short } of COURSES) {
    const paper = paperFor(course.model)!
    hold({ c: `prep-${short}` }, 2.0)
    tap(`prep-${short}`, `prep-${short}`)
    crossfade(0.25)

    const states = foldStates(course, short)
    const groundOf = (si: number) => states.find((s) => s.si === si)!.ground
    const stage = new Stage(paper, stageSize(groundOf(0)), stageInset, false)
    stage.p.setSpeed(SPEED)
    stage.p.start(0, { play: true })
    for (let si = 0; si <= course.end; si++) {
      const base = stepKey(short, si)
      const still = paper.step(si).still
      if (si > 0) {
        // Next: the new screen lays out (the stage may change height), and the same player goes on.
        stage.resize(stageSize(groundOf(si)))
        stage.p.goStep(si, { play: true })
      }
      stage.ended = false
      const last = si >= paper.count - 1
      let after = 0
      const shot = (): Shot => {
        const c = still ? `${base}-s` : stage.p.playing ? `${base}-m${stage.p.mi}` : `${base}-rest`
        return still ? { c } : { c, p: stage.p.progress() }
      }
      // Play the Step. A moving Step is left a moment into its rest, as someone tapping Next would;
      // a still Step plays its rest out; the last Step waits for the model to stand and turn a little.
      for (let guard = 0; guard < FPS * 60; guard++) {
        const s = stage.step()
        push({ ...shot(), s })
        if (last) {
          if (stage.ended && stage.p.stand >= 1) after += 1 / FPS
          if (after >= 1.4) break
        } else if (still) {
          if (stage.ended) break
        } else if (stage.p.phase === 'rest') {
          after += 1 / FPS
          if (after >= 0.4) break
        }
      }
      // Tap Next (Finish on the last Step).
      const n = Math.round(0.45 * FPS)
      for (let i = 0; i < n; i++) {
        const s = stage.step()
        push({ ...shot(), s, tap: { on: groundOf(si), k: (i + 1) / n } })
      }
      crossfade(0.2)
    }

    // The Done screen: the finished model on its own player, standing and turning.
    const done = new Stage(paper, stageSize(`done-${short}`), () => ({ top: 24, right: 24, bottom: 24, left: 24 }), true)
    done.p.start(paper.finishedIndex, { play: false })
    for (let i = 0; i < Math.round(4 * FPS); i++) push({ c: `done-${short}`, s: done.step() })
    if (short !== COURSES[COURSES.length - 1]!.short) crossfade(0.4)
  }

  writeFileSync(join(work, 'timeline.json'), JSON.stringify({ fps: FPS, frames: timeline, svgs: svgCount }))
  console.log(`${timeline.length} video frames (${(timeline.length / FPS).toFixed(1)} s), ${svgCount} stage frames -> ${dir}`)
}

if (mode === 'pages') pages()
else if (mode === 'frames') await frames()
else {
  console.error('usage: video.tsx pages <work> <label> | frames <work>')
  process.exit(2)
}
void React // JSX here compiles to React.createElement.
