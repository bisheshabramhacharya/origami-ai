// The live stage: plays each move of a Step in four beats (show, fold, land, rest) on a canvas.
import { drawCanvas } from './backends'
import { type PaperTheme, drawList } from './draw'
import type { ModelPaper } from './engine'
import { ORBIT, frameShot, shotFor } from './camera'
import { Ease, type Rect, invEaseFold, makeView } from './math'

export interface MotionInfo {
  index: number
  count: number
  kind: string
  /** valley, mountain, turn, rotate, still or done: which symbol to show. */
  symbol: 'valley' | 'mountain' | 'turn' | 'rotate' | 'still' | 'done'
  exact: boolean
}

export interface PlayerEvents {
  onMotion?(m: MotionInfo): void
  onPlay?(playing: boolean): void
  onStepEnd?(): void
  onFrame?(progress: number): void
  inset?(w: number, h: number): { top: number; bottom: number; left: number; right: number }
}

export interface PlayerOptions {
  reducedMotion?: boolean
  pattern?: CanvasPattern | null
  /** Show the finished model on its own (the Done screen). */
  finished?: boolean
}

type Phase = 'show' | 'fold' | 'land' | 'gap' | 'rest'
const T = { show: 0.9, fold: 1.9, land: 0.6, gap: 0.35, rest: 2.2 }

export function motionInfo(paper: ModelPaper, si: number, mi: number): MotionInfo {
  const st = paper.step(si)
  const rec = paper.rec(si, mi)
  const last = si >= paper.count - 1
  const symbol: MotionInfo['symbol'] = st.still ? (last ? 'done' : 'still') : rec.kind === 'turn' ? 'turn' : rec.kind === 'rotate' ? 'rotate' : rec.foldType
  return { index: mi, count: st.still ? 1 : st.m.length, kind: st.still ? (last ? 'done' : 'still') : rec.m.kind, symbol, exact: rec.exact }
}

export class Player {
  readonly paper: ModelPaper
  private canvas: HTMLCanvasElement
  private ctx: CanvasRenderingContext2D
  private theme: PaperTheme
  private events: PlayerEvents
  private reduce: boolean
  private finished: boolean
  pattern: CanvasPattern | null
  si = 0
  mi = 0
  private phase: Phase = 'show'
  private t = 0
  playing = true
  private speed = 1
  private scrub = false
  private scrubE = 0
  private stand = 0
  private orbit = 0
  private orbitT = 0
  private cam = { az: -12, el: 62, scale: 2, cx: 0, cy: 0 }
  private goal = { az: -12, el: 62, scale: 2, cx: 0, cy: 0, stand: 0, standY: 75 }
  private W = 1
  private H = 1
  private dpr = 1
  private inset = { top: 0, bottom: 0, left: 0, right: 0 }
  private raf = 0
  private last = 0
  private alive = true
  private ro: ResizeObserver | null = null

  constructor(paper: ModelPaper, canvas: HTMLCanvasElement, theme: PaperTheme, events: PlayerEvents = {}, o: PlayerOptions = {}) {
    this.paper = paper
    this.canvas = canvas
    this.ctx = canvas.getContext('2d')!
    this.theme = theme
    this.events = events
    this.reduce = !!o.reducedMotion
    this.pattern = o.pattern ?? null
    this.finished = !!o.finished
    this.ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => this.resize()) : null
    if (canvas.parentElement) this.ro?.observe(canvas.parentElement)
    this.resize()
  }

  private isStatic(si = this.si) {
    return this.paper.step(si).still
  }

  private foldLen() {
    return T.fold * (this.isStatic() ? 1 : this.paper.rec(this.si, this.mi).foldScale)
  }

  private phaseLen(p: Phase) {
    return p === 'show' ? T.show : p === 'fold' ? this.foldLen() : p === 'land' ? T.land : p === 'gap' ? T.gap : T.rest
  }

  private frame(instant: boolean) {
    const shot = shotFor(this.paper, this.si, this.mi)
    if (this.finished) shot.margin = 1.3
    // Draw in device pixels: the view, the line widths and the shadows all use the same unit.
    const d = this.dpr
    const i = this.inset
    const r: Rect = { x: i.left * d, y: i.top * d, w: Math.max(60, this.W - i.left - i.right) * d, h: Math.max(60, this.H - i.top - i.bottom) * d }
    const f = frameShot(shot, this.paper.centre, r)
    this.goal = { az: f.az, el: f.el, scale: f.scale, cx: f.cx, cy: f.cy, stand: shot.stand, standY: shot.standY }
    if (instant) Object.assign(this.cam, this.goal)
  }

  /** New colours (the appearance changed): the next frame draws with them. */
  setTheme(theme: PaperTheme) {
    this.theme = theme
  }

  private emit() {
    this.events.onMotion?.(motionInfo(this.paper, this.si, this.mi))
  }

  /** A new move: the camera follows it (a small move is shown closer). */
  private nextMove() {
    this.frame(this.reduce)
    this.emit()
  }

  goStep(si: number, o: { play?: boolean; instant?: boolean } = {}) {
    this.si = Math.max(0, Math.min(this.paper.count, si))
    this.mi = 0
    this.t = 0
    this.phase = this.isStatic() ? 'rest' : 'show'
    this.stand = 0
    this.orbit = 0
    this.orbitT = 0
    this.scrub = false
    if (o.play !== undefined) this.playing = o.play && !this.reduce
    this.frame(!!o.instant)
    this.emit()
    this.events.onPlay?.(this.playing)
  }

  start(si: number, o: { play?: boolean } = {}) {
    this.goStep(si, { instant: true, play: o.play ?? true })
    this.frame(true)
    this.raf = requestAnimationFrame(this.loop)
  }

  /** Show the end of a Step, still (no arrow): the Done screen of a practice course. */
  showEnd(si: number) {
    this.goStep(si, { instant: true, play: false })
    if (!this.isStatic()) {
      this.mi = this.paper.step(this.si).m.length - 1
      this.frame(true)
      this.phase = 'rest'
      this.t = T.rest
    }
    this.raf = requestAnimationFrame(this.loop)
  }

  replay() {
    this.goStep(this.si, { play: true })
  }

  setPlaying(p: boolean) {
    if (p && this.reduce && !this.isStatic()) {
      // Reduced motion: no animation. Each press shows the next picture: a move's start (with its
      // arrow), then its end, then the next move's start.
      const M = this.paper.step(this.si).m.length
      if (this.phase === 'show') {
        this.phase = 'land'
        this.t = T.land
      } else if (this.mi < M - 1) {
        this.mi++
        this.phase = 'show'
        this.t = 0
        this.nextMove()
      } else if (this.phase !== 'rest') {
        this.phase = 'rest'
        this.t = T.rest
        this.events.onStepEnd?.()
      } else {
        this.goStep(this.si, { play: false })
      }
      this.events.onPlay?.(false)
      return
    }
    if (p && this.phase === 'rest' && this.t >= T.rest - 0.01 && !this.isStatic()) {
      this.goStep(this.si, { play: true })
      return
    }
    this.playing = p
    this.events.onPlay?.(p)
  }

  toggle() {
    this.setPlaying(!this.playing)
  }

  setSpeed(s: number) {
    this.speed = s
  }

  progress() {
    if (this.isStatic()) return 1
    const M = this.paper.step(this.si).m.length
    let local = 0
    if (this.scrub) local = invEaseFold(this.scrubE)
    else if (this.phase === 'fold') local = this.t / this.foldLen()
    else if (this.phase !== 'show') local = 1
    return Math.min(1, (this.mi + local) / M)
  }

  scrubTo(p: number) {
    if (this.isStatic()) return
    const M = this.paper.step(this.si).m.length
    const x = Math.max(0, Math.min(0.99999, p)) * M
    const mi = Math.floor(x)
    if (mi !== this.mi) {
      this.mi = mi
      this.nextMove()
    }
    this.scrub = true
    this.scrubE = Ease.fold(x - mi)
  }

  endScrub() {
    if (!this.scrub) return
    this.scrub = false
    this.phase = 'fold'
    this.t = invEaseFold(this.scrubE) * this.foldLen()
    this.playing = false
    this.events.onPlay?.(false)
  }

  private tick(dt: number) {
    const lastStep = this.si >= this.paper.count - 1
    // The finished model stands up, then turns slowly from side to side.
    if (lastStep && !this.reduce) {
      this.stand = Math.min(1, this.stand + dt / 1.6)
      if (this.stand >= 1) {
        this.orbitT += dt * 0.3
        this.orbit = Math.sin(this.orbitT) * ORBIT
      }
    } else if (lastStep) this.stand = 1
    if (!this.playing || this.scrub) return
    this.t += dt * this.speed
    const len = this.phaseLen(this.phase)
    if (this.t < len) return
    this.t -= len
    const M = this.paper.step(this.si).m.length
    if (this.phase === 'show') this.phase = 'fold'
    else if (this.phase === 'fold') this.phase = 'land'
    else if (this.phase === 'land') this.phase = this.mi < M - 1 ? 'gap' : 'rest'
    else if (this.phase === 'gap') {
      this.mi++
      this.phase = 'show'
      this.nextMove()
    } else if (this.phase === 'rest') {
      this.t = len
      this.playing = false
      this.events.onPlay?.(false)
      this.events.onStepEnd?.()
    }
  }

  private draw(time: number) {
    let e = 1
    let glow = 0
    let reveal = 0
    let alpha = 0
    let ghost = 0
    let pre = 0
    let dim = 0
    const ph = this.phase
    const t = this.t
    if (this.isStatic()) e = 1
    else if (this.scrub) {
      e = this.scrubE
      glow = Math.sin(Math.PI * Math.min(1, Math.max(0, e))) * 0.8
      reveal = 1
      alpha = (1 - e) * 0.9
      ghost = (1 - e) * 0.6
      dim = 0.08
    } else if (ph === 'show') {
      const k = Math.min(1, t / T.show)
      e = 0
      glow = k * 0.6
      reveal = Ease.cubic(Math.min(1, k * 1.4))
      alpha = 1
      ghost = Math.sin(Math.PI * Math.min(1, k * 1.2)) * 0.8
      dim = 0.1 * Ease.sine(k)
      pre = 0.03 * (1 - Math.pow(1 - Math.max(0, (k - 0.45) / 0.55), 3))
    } else if (ph === 'fold') {
      const k = Math.min(1, t / this.foldLen())
      e = Ease.fold(k)
      glow = 0.6 + 0.4 * Math.sin(Math.PI * k)
      reveal = 1
      alpha = Math.max(0, 1 - k * 1.7)
      ghost = Math.max(0, 0.5 * (1 - k * 1.4))
      pre = 0.03 * Math.pow(1 - e, 1.5)
      dim = 0.1
    } else if (ph === 'land') {
      const k = Math.min(1, t / T.land)
      e = 1
      glow = 0.6 * (1 - k)
      pre = 0.022 * Math.exp(-4 * k) * Math.abs(Math.sin(3 * Math.PI * k))
      dim = 0.1 * (1 - Ease.sine(k))
    }
    if (this.reduce) pre = 0
    // Paused before the fold: show the arrow, so the person knows what comes next.
    if (!this.playing && !this.scrub && ph === 'show') {
      reveal = 1
      alpha = 1
      ghost = 0.6
    }
    const k2 = 1 - Math.pow(0.002, 1 / 60)
    const cam = this.cam as Record<string, number>
    const goal = this.goal as unknown as Record<string, number>
    for (const key of ['az', 'el', 'scale', 'cx', 'cy']) cam[key]! += (goal[key]! - cam[key]!) * (this.reduce ? 1 : k2 * 2)
    const still = this.reduce || !this.playing
    const sway = still ? 0 : Math.sin(time * 0.0004) * 2.5
    const view = makeView({
      az: this.cam.az + sway + this.orbit,
      el: this.cam.el + (this.reduce ? 0 : Math.sin(time * 0.00027) * 1.2),
      target: this.paper.centre,
      scale: this.cam.scale,
      cx: this.cam.cx,
      cy: this.cam.cy,
    })
    const stand = this.goal.stand ? Ease.cubic(this.stand) * this.goal.stand : 0
    const sc = this.paper.pose(this.si, this.mi, e, { pre, glow, dim, stand, standY: this.goal.standY })
    const lastStep = this.si >= this.paper.count - 1
    const ops = drawList(sc, view, this.theme, { arrowReveal: reveal, arrowAlpha: alpha, ghostAlpha: ghost, lineAlpha: lastStep ? 0 : 1 })
    const ctx = this.ctx
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height)
    drawCanvas(ctx, ops, this.theme, { scale: view.scale, dpr: this.dpr, pattern: this.pattern, tileMM: 60, tilePx: 256 })
  }

  resize() {
    const parent = this.canvas.parentElement
    if (!parent) return
    const r = parent.getBoundingClientRect()
    this.W = Math.max(1, r.width)
    this.H = Math.max(1, r.height)
    this.dpr = Math.min(2, (typeof devicePixelRatio !== 'undefined' && devicePixelRatio) || 1)
    this.canvas.width = Math.round(this.W * this.dpr)
    this.canvas.height = Math.round(this.H * this.dpr)
    this.canvas.style.width = this.W + 'px'
    this.canvas.style.height = this.H + 'px'
    this.inset = this.events.inset?.(this.W, this.H) ?? this.inset
    this.frame(false)
  }

  private loop = (now: number) => {
    if (!this.alive) return
    const dt = this.last ? Math.min(0.05, (now - this.last) / 1000) : 0
    this.last = now
    this.tick(dt)
    this.draw(now)
    this.events.onFrame?.(this.progress())
    this.raf = requestAnimationFrame(this.loop)
  }

  destroy() {
    this.alive = false
    cancelAnimationFrame(this.raf)
    this.ro?.disconnect()
  }
}
