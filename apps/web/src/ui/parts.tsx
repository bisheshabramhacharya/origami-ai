import { type ReactNode, useMemo } from 'react'
import type { Course } from '../lib/content'
import { DiagramArt, Still, type StillSpec } from './render'
import { LOCKUP_SVG } from './lockup'

export function Lockup() {
  return <span className="lockup" role="img" aria-label="Origami AI" dangerouslySetInnerHTML={{ __html: LOCKUP_SVG }} />
}

/** The bar at the top of every screen: one action on each side, the title in the middle. */
export function TopBar({ left, title, right }: { left?: ReactNode; title?: ReactNode; right?: ReactNode }) {
  return (
    <header className="topbar">
      <div className="topbar-side">{left}</div>
      <div className="topbar-title">{title}</div>
      <div className="topbar-side end">{right}</div>
    </header>
  )
}

export function Facts({ course, compact = false, short = false }: { course: Course; compact?: boolean; short?: boolean }) {
  const steps = course.end + 1
  if (compact)
    return (
      <p className="facts-line">
        {steps} steps<span aria-hidden="true"> · </span>
        {short ? null : (
          <>
            {course.minutes} min<span aria-hidden="true"> · </span>
          </>
        )}
        {course.level}
      </p>
    )
  return (
    <ul className="facts" aria-label="About this model">
      <li>
        <b>{steps}</b> steps
      </li>
      <li>
        <b>{course.minutes}</b> min
      </li>
      <li>{course.level}</li>
    </ul>
  )
}

/** The picture of a course: the paper as it ends, or the library's drawing when the paper does not move. */
export function CourseArt({ course, width, height, className, step }: { course: Course; width: number; height: number; className?: string; step?: number }) {
  const lastOfModel = course.end >= course.model.steps.length - 1
  const at = step ?? (lastOfModel ? course.model.steps.length : course.end)
  const spec = useMemo<StillSpec>(() => ({ model: course.model, step: at, margin: 1.32 }), [course.model, at])
  if (!course.moving) {
    // The finished model as a paper cut-out; a step in progress as that step's picture.
    const diagram = step !== undefined ? course.model.steps[step]?.diagram ?? course.model.preview : course.model.preview
    return (
      <span className={`art-diagram ${className ?? ''}`}>
        <DiagramArt diagram={diagram} mode={step !== undefined ? 'step' : 'thumb'} weight={course.model.paper.weight} />
      </span>
    )
  }
  return <Still spec={spec} width={width} height={height} className={className} />
}
