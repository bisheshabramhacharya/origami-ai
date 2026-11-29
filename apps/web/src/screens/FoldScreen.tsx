import type { Operation } from '@origami/core'
import { type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent, useEffect, useMemo, useRef, useState } from 'react'
import { type Course, phaseOf, phasesFor, tipFor } from '../lib/content'
import { href } from '../lib/route'
import { paperFor } from '../paper/engine'
import { type MotionInfo, type Player, motionInfo } from '../paper/player'
import { FOLD_ICON, IconBack, IconCheck, IconChevron, IconClose, IconHelp, IconNext, IconPause, IconPlay, IconReplay } from '../ui/icons'
import { DiagramArt, Stage, Still, type StillSpec } from '../ui/render'
import { TopBar } from '../ui/parts'
import { StuckSheet } from './StuckSheet'

const KIND_LABEL: Record<string, string> = {
  valley: 'Valley fold',
  mountain: 'Mountain fold',
  collapse: 'Collapse',
  squash: 'Squash fold',
  petal: 'Petal fold',
  'inside-reverse': 'Reverse fold',
  'outside-reverse': 'Outside reverse fold',
  unfold: 'Unfold',
  'turn-over': 'Turn over',
  rotate: 'Turn the paper',
  open: 'Open',
  still: 'Get ready',
  done: 'Shape by hand',
}

/** The same moves as words in a sentence, for the slider's spoken value ("Move 2 of 5: unfold"). */
const KIND_WORDS: Record<string, string> = {
  valley: 'valley fold',
  mountain: 'mountain fold',
  collapse: 'collapse',
  squash: 'squash fold',
  petal: 'petal fold',
  'inside-reverse': 'reverse fold',
  'outside-reverse': 'outside reverse fold',
  unfold: 'unfold',
  'turn-over': 'turn the paper over',
  rotate: 'turn the paper around',
  open: 'open it out',
}

/** For Models without moving paper: the Step's main move, from the Operations it declares. */
const OPERATION_CHIP: Array<[Operation, string, FoldSymbol]> = [
  ['reverse-fold', 'Reverse fold', 'valley'],
  ['petal-fold', 'Petal fold', 'valley'],
  ['squash-fold', 'Squash fold', 'valley'],
  ['mountain-fold', 'Mountain fold', 'mountain'],
  ['valley-fold', 'Valley fold', 'valley'],
  ['kite-fold', 'Valley fold', 'valley'],
  ['crimp-fold', 'Crimp fold', 'valley'],
  ['pleat-fold', 'Pleat fold', 'valley'],
  ['rabbit-ear-fold', 'Rabbit ear', 'valley'],
  ['blintz-fold', 'Valley fold', 'valley'],
  ['collapse', 'Collapse', 'valley'],
  ['fold', 'Fold', 'valley'],
  ['turn-over', 'Turn over', 'turn'],
  ['rotate', 'Turn the paper', 'rotate'],
  ['cut', 'Cut', 'still'],
  ['score', 'Score', 'still'],
  ['glue', 'Glue', 'still'],
  ['tape', 'Tape', 'still'],
  ['assemble', 'Put together', 'still'],
  ['insert', 'Slot in', 'still'],
  ['tuck', 'Tuck in', 'still'],
  ['open', 'Open', 'still'],
  ['shape', 'Shape', 'still'],
]

type FoldSymbol = keyof typeof FOLD_ICON

function chipForStep(operations: Operation[]): { label: string; symbol: FoldSymbol } {
  for (const [op, label, symbol] of OPERATION_CHIP) if (operations.includes(op)) return { label, symbol }
  return { label: 'Get ready', symbol: 'still' }
}

const SPEEDS = [0.5, 1, 1.5]

/** Room on the stage for the chip and the goal picture, so the paper never sits under them. */
export function stageInset(w: number) {
  return w >= 700 ? { top: 84, right: 40, bottom: 36, left: 40 } : { top: 74, right: 14, bottom: 14, left: 14 }
}

export interface FoldProps {
  course: Course
  step: number
  navigate(to: string): void
  /** Picture checks only: the moment to show. */
  moment?: { move: number; at: number; playing: boolean }
}

export function FoldScreen({ course, step, navigate, moment }: FoldProps) {
  const model = course.model
  const si = Math.max(0, Math.min(course.end, step))
  const s = model.steps[si]!
  const n = course.end + 1
  const paper = course.moving ? paperFor(model) : null
  const phase = phaseOf(course, si)
  const phases = phasesFor(course)
  const nextTitle = si < course.end ? model.steps[si + 1]!.title : null
  const nextHref = nextTitle ? href.fold(course.id, si + 1) : href.done(course.id)
  const backHref = href.fold(course.id, Math.max(0, si - 1))
  const tip = tipFor(course, si)

  const initialMotion = useMemo<MotionInfo | null>(() => (paper ? motionInfo(paper, si, moment?.move ?? 0) : null), [paper, si, moment?.move])
  const [motion, setMotion] = useState<MotionInfo | null>(initialMotion)
  const [playing, setPlaying] = useState(moment ? moment.playing : !!paper)
  const [ready, setReady] = useState(false)
  const [speed, setSpeed] = useState(1)
  const [help, setHelp] = useState(false)
  const player = useRef<Player | null>(null)
  const ruler = useRef<HTMLDivElement>(null)
  const initialProgress = moment && initialMotion ? (moment.move + moment.at) / initialMotion.count : 0

  useEffect(() => {
    setMotion(initialMotion)
    setReady(false)
  }, [initialMotion])

  useEffect(() => {
    player.current?.setSpeed(speed)
  }, [speed])

  // On wide screens the list of steps keeps the current one in view, in the middle of the list. The list scrolls on
  // its own, so nothing else on the screen moves.
  const list = useRef<HTMLOListElement>(null)
  useEffect(() => {
    const box = list.current
    const now = box?.querySelector<HTMLElement>('a[aria-current="step"]')
    if (!box || !now || box.clientHeight === 0) return
    box.scrollTop = Math.max(0, now.offsetTop - (box.clientHeight - now.offsetHeight) / 2)
  }, [si])

  // Keys: left and right for steps, space to play or pause, R to play again.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const t = e.target as HTMLElement | null
      if (help || e.metaKey || e.ctrlKey || e.altKey || t?.closest('input, textarea, select, dialog, [role="slider"]')) return
      if (e.key === 'ArrowRight') {
        e.preventDefault()
        navigate(nextHref)
      } else if (e.key === 'ArrowLeft' && si > 0) {
        e.preventDefault()
        navigate(backHref)
      } else if (e.key === ' ' && !t?.closest('button, a')) {
        e.preventDefault()
        player.current?.toggle()
      } else if (e.key === 'r' || e.key === 'R') player.current?.replay()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [help, navigate, nextHref, backHref, si])

  const events = useMemo(
    () => ({
      onMotion: (m: MotionInfo) => setMotion(m),
      onPlay: (p: boolean) => setPlaying(p),
      onStepEnd: () => setReady(true),
      onFrame: (p: number) => {
        const el = ruler.current
        if (!el) return
        const pct = `${(p * 100).toFixed(2)}%`
        el.style.setProperty('--p', pct)
        el.setAttribute('aria-valuenow', String(Math.round(p * 100)))
      },
    }),
    [],
  )

  // The stage: tap to play or pause, swipe for steps.
  const down = useRef<{ x: number; y: number; t: number } | null>(null)
  function onStageDown(e: ReactPointerEvent) {
    down.current = { x: e.clientX, y: e.clientY, t: Date.now() }
  }
  function onStageUp(e: ReactPointerEvent) {
    const d = down.current
    down.current = null
    if (!d) return
    const dx = e.clientX - d.x
    const dy = e.clientY - d.y
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) navigate(dx < 0 ? nextHref : backHref)
    else if (Math.abs(dx) < 8 && Math.abs(dy) < 8 && Date.now() - d.t < 400 && !(e.target as HTMLElement).closest('.goal, button, a')) player.current?.toggle()
  }

  // The ruler: drag or use the arrow keys to move through the step.
  const at = (e: ReactPointerEvent) => {
    const r = ruler.current!.getBoundingClientRect()
    return (e.clientX - r.left) / r.width
  }
  function onRulerKey(e: ReactKeyboardEvent) {
    const p = player.current
    if (!p || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight' && e.key !== 'Home' && e.key !== 'End')) return
    e.preventDefault()
    const now = p.progress()
    const to = e.key === 'Home' ? 0 : e.key === 'End' ? 1 : now + (e.key === 'ArrowRight' ? 0.05 : -0.05)
    p.scrubTo(to)
    p.endScrub()
  }

  const goalSpec = useMemo<StillSpec>(() => ({ model, step: si, margin: 1.16, mat: false, goal: true }), [model, si])
  const symbol = motion?.symbol ?? 'still'
  const ChipIcon = FOLD_ICON[symbol]
  const moves = motion?.count ?? 1
  const toggleLabel = playing ? 'Pause' : 'Play'
  const moveIndex = motion?.index ?? 0
  const moveText = `Move ${moveIndex + 1} of ${moves}: ${KIND_WORDS[motion?.kind ?? ''] ?? s.title.toLowerCase()}`
  const fallbackChip = paper ? null : chipForStep(s.operations)
  const FallbackIcon = fallbackChip ? FOLD_ICON[fallbackChip.symbol] : null

  return (
    <main className={`screen fold${paper ? '' : ' diagram'}`} data-screen="fold">
      <TopBar
        left={
          <a className="icon-btn" href={href.library()} aria-label="Close and go to the library">
            <IconClose />
          </a>
        }
        title={<b>{course.name}</b>}
        right={
          <button type="button" className="icon-btn" aria-label="Stuck? Get help with this step" aria-haspopup="dialog" onClick={() => setHelp(true)}>
            <IconHelp />
          </button>
        }
      />

      <nav className="progress" aria-label="Steps">
        <div className="prog-label">
          <b>{phase.name}</b>
          <span>
            Step {si + 1} of {n}
          </span>
        </div>
        <div className="prog-bar">
          {phases.map((p) => {
            const cells = []
            for (let i = p.from; i <= p.to; i++)
              cells.push(
                <a
                  key={i}
                  className={`seg${i < si ? ' done' : i === si ? ' now' : ''}`}
                  href={href.fold(course.id, i)}
                  aria-label={`Step ${i + 1}: ${model.steps[i]!.title}`}
                  aria-current={i === si ? 'step' : undefined}
                >
                  <i />
                </a>,
              )
            return (
              <div key={p.name} className="phase" style={{ flexGrow: p.to - p.from + 1 }}>
                <div className="segs">{cells}</div>
              </div>
            )
          })}
        </div>
      </nav>

      <div className="fold-main">
        <div className="stage" onPointerDown={onStageDown} onPointerUp={onStageUp}>
          {paper ? (
            <>
              <Stage course={course} step={si} playerRef={player} events={events} moment={moment} inset={stageInset} />
              <div className="fold-chip" aria-live="polite">
                <ChipIcon size={22} />
                <span>{KIND_LABEL[motion?.kind ?? 'still'] ?? 'Fold'}</span>
                {moves > 1 ? (
                  <em>
                    {(motion?.index ?? 0) + 1}/{moves}
                  </em>
                ) : null}
              </div>
              {si < model.steps.length - 1 || !paper.step(si).still ? <GoalPicture spec={goalSpec} /> : null}
            </>
          ) : (
            <>
              <div className="stage-diagram">
                <DiagramArt diagram={s.diagram} label={s.diagram.caption ?? s.title} weight={model.paper.weight} />
              </div>
              {fallbackChip && FallbackIcon ? (
                <div className="fold-chip">
                  <FallbackIcon size={22} />
                  <span>{fallbackChip.label}</span>
                </div>
              ) : null}
            </>
          )}
        </div>

        <div className="panel">
          <div className="card">
            <div className="text">
              <h1 tabIndex={-1}>{s.title}</h1>
              <p className="instr">{s.instruction}</p>
              {tip ? <Tip text={tip} /> : null}
            </div>

            {paper && !motion?.symbol.match(/^(still|done)$/) ? (
              <div className="player">
                <button type="button" className="icon-btn play" aria-label={toggleLabel} onClick={() => player.current?.toggle()}>
                  {playing ? <IconPause /> : <IconPlay />}
                </button>
                <div
                  ref={ruler}
                  className="ruler"
                  role="slider"
                  tabIndex={0}
                  aria-label="Move through this step"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={Math.round(initialProgress * 100)}
                  aria-valuetext={moveText}
                  style={{ ['--p' as string]: `${(initialProgress * 100).toFixed(2)}%` }}
                  onKeyDown={onRulerKey}
                  onPointerDown={(e) => {
                    ruler.current?.setPointerCapture?.(e.pointerId)
                    player.current?.scrubTo(at(e))
                  }}
                  onPointerMove={(e) => {
                    if (e.buttons) player.current?.scrubTo(at(e))
                  }}
                  onPointerUp={() => player.current?.endScrub()}
                >
                  <div className="ticks">
                    {Array.from({ length: moves }, (_, k) => (
                      <i key={k} className={`tick${k < (motion?.index ?? 0) ? ' done' : k === (motion?.index ?? 0) ? ' now' : ''}`} />
                    ))}
                  </div>
                  <div className="fill" />
                  <div className="knob" />
                </div>
                <button
                  type="button"
                  className="icon-btn"
                  aria-label="Play this step again"
                  onClick={() => {
                    setReady(false)
                    player.current?.replay()
                  }}
                >
                  <IconReplay />
                </button>
                <button
                  type="button"
                  className="speed"
                  aria-label={`Speed ${speed} times. Change speed`}
                  onClick={() => setSpeed((v) => SPEEDS[(SPEEDS.indexOf(v) + 1) % SPEEDS.length]!)}
                >
                  {speed}×
                </button>
              </div>
            ) : (
              null
            )}

            <div className="actions">
              <a className="btn quiet back" href={backHref} aria-disabled={si === 0 ? 'true' : undefined} tabIndex={si === 0 ? -1 : undefined}>
                <IconBack size={20} />
                <span>Back</span>
              </a>
              <a className={`btn primary next${ready ? ' ready' : ''}`} href={nextHref}>
                <span>
                  <b>{nextTitle ? 'Next step' : 'Finish'}</b>
                  {nextTitle ? <small>{nextTitle}</small> : null}
                </span>
                <IconNext size={20} />
              </a>
            </div>
          </div>

          <ol className="step-list" aria-label="All steps" ref={list}>
            {phases.map((p) =>
              p.to < si ? (
                // A finished phase folds away to one line, so the steps still to come stay in view.
                <li key={p.name} className="grp finished">
                  <a href={href.fold(course.id, p.from)} aria-label={`${p.name}: done. Go back to step ${p.from + 1}`}>
                    <span className="num">
                      <IconCheck size={18} />
                    </span>
                    <span>{p.name}</span>
                    <span className="count">
                      {p.to - p.from + 1} {p.to === p.from ? 'step' : 'steps'}
                    </span>
                  </a>
                </li>
              ) : (
              <li key={p.name} className="grp">
                <span className="phase-name">{p.name}</span>
                <ol>
                  {/* Two or more finished steps before the last one fold away to one line, so the current step stays in view. */}
                  {si - 1 - p.from >= 2 ? (
                    <li>
                      <a href={href.fold(course.id, p.from)} className="done earlier" aria-label={`${si - 1 - p.from} earlier steps in ${p.name}, done. Go back to step ${p.from + 1}`}>
                        <span className="num">
                          <IconCheck size={18} />
                        </span>
                        <span>Earlier steps</span>
                        <span className="count">{si - 1 - p.from}</span>
                      </a>
                    </li>
                  ) : null}
                  {Array.from({ length: p.to - p.from + 1 }, (_, k) => p.from + k)
                    .filter((i) => !(si - 1 - p.from >= 2 && i < si - 1))
                    .map((i) => (
                    <li key={i}>
                      <a href={href.fold(course.id, i)} className={i < si ? 'done' : i === si ? 'now' : ''} aria-current={i === si ? 'step' : undefined}>
                        <span className="num">{i < si ? <IconCheck size={18} /> : String(i + 1).padStart(2, '0')}</span>
                        <span>{model.steps[i]!.title}</span>
                      </a>
                    </li>
                  ))}
                </ol>
              </li>
              ),
            )}
          </ol>
        </div>
      </div>

      {help ? <StuckSheet model={model} step={s} onClose={() => setHelp(false)} /> : null}
    </main>
  )
}

/** The step's tip: one line, "Tip" and its start, that opens to the whole tip. Nothing is ever hidden for lack of room. */
function Tip({ text }: { text: string }) {
  return (
    <details className="tip">
      <summary>
        <b>Tip</b>
        <span className="tip-text">{text}</span>
        <IconChevron size={16} />
      </summary>
    </details>
  )
}

function GoalPicture({ spec }: { spec: StillSpec }) {
  const [big, setBig] = useState(false)
  return (
    <button type="button" className={`goal${big ? ' big' : ''}`} aria-label={big ? 'Make the goal picture smaller' : 'How the paper looks at the end of this step. Make it bigger'} onClick={() => setBig((v) => !v)}>
      <Still spec={spec} width={120} height={120} />
      <span className="goal-cap">Goal</span>
    </button>
  )
}
