// How pictures of the paper get onto a screen. The app draws stills as inline SVG and the stage on a
// canvas; the picture checks swap in their own renderers (no DOM there), through this context.
import { type Diagram, renderDiagram } from '@origami/core'
import { type ReactNode, createContext, useContext, useMemo } from 'react'
import type { Course } from '../lib/content'
import type { MotionInfo, Player } from '../paper/player'
import { type StillRequest, stillSVG } from '../paper/still'

export type StillSpec = Omit<StillRequest, 'width' | 'height'>

export interface StillProps {
  spec: StillSpec
  /** The picture's own size; it scales to fit its box. */
  width: number
  height: number
  className?: string
}

export interface StageEvents {
  onMotion(m: MotionInfo): void
  onPlay(playing: boolean): void
  onStepEnd(): void
  onFrame(progress: number): void
}

export interface StageProps {
  course: Course
  step: number
  /** The finished model on its own, slowly turning (the Done screen). */
  finished?: boolean
  /** Where the stage keeps the live player, for the controls. */
  playerRef?: { current: Player | null }
  events?: Partial<StageEvents>
  /** Picture checks only: the moment to draw. */
  moment?: { move: number; at: number; playing: boolean }
  /** Room for things that sit on the stage (chip, goal), in CSS px, by layout. */
  inset?: (w: number, h: number) => { top: number; right: number; bottom: number; left: number }
}

export interface Renderers {
  still(p: StillProps): ReactNode
  stage(p: StageProps): ReactNode
}

function InlineStill({ spec, width, height, className, texHref }: StillProps & { texHref?: string }) {
  const svg = useMemo(() => stillSVG({ ...spec, width, height }, { texHref }), [spec, width, height, texHref])
  if (!svg) return null
  return <span className={`still ${className ?? ''}`} aria-hidden="true" dangerouslySetInnerHTML={{ __html: svg }} />
}

/** Stills as inline SVG; the stage is supplied by the app (it needs a canvas). */
export function inlineStills(texHref?: string): Renderers['still'] {
  return (p) => <InlineStill {...p} texHref={texHref} />
}

const RenderContext = createContext<Renderers>({ still: inlineStills(), stage: () => null })

export const RenderProvider = RenderContext.Provider

export function useRenderers(): Renderers {
  return useContext(RenderContext)
}

/** A still of the paper. Pass a stable `spec` (useMemo) so it is drawn once. */
export function Still(p: StillProps) {
  return <>{useRenderers().still(p)}</>
}

export function Stage(p: StageProps) {
  return <>{useRenderers().stage(p)}</>
}

// ---------- step diagrams, for Models without moving paper ----------

const DIAGRAM_COLOURS: Array<[RegExp, string]> = [
  [/#2563eb/g, '#1E1D1A'],
  [/#dc2626/g, '#1E1D1A'],
  [/#9ca3af/g, '#9A9483'],
  [/#374151/g, '#57534B'],
  [/#111827/g, '#1E1D1A'],
  [/#e5e7eb/g, '#DCD6C8'],
  [/#ffffff/g, '#F6F3EC'],
]

/** A library diagram in the brand's colours, as an image (its text is escaped by renderDiagram). */
export function DiagramArt({ diagram, className, label }: { diagram: Diagram; className?: string; label?: string }) {
  const src = useMemo(() => {
    let svg = renderDiagram(diagram)
    for (const [from, to] of DIAGRAM_COLOURS) svg = svg.replace(from, to)
    svg = svg.replace('<svg ', '<svg font-family="Inter, system-ui, sans-serif" ')
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
  }, [diagram])
  return <img className={`diagram-art ${className ?? ''}`} src={src} alt={label ?? ''} />
}
