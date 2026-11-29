import { type Course, courseById, doneTextFor } from '../lib/content'
import { href } from '../lib/route'
import { IconClose } from '../ui/icons'
import { CourseArt, TopBar } from '../ui/parts'
import { Stage } from '../ui/render'

export function DoneScreen({ course, minutes }: { course: Course; minutes?: number }) {
  const next = course.next ? courseById(course.next) : undefined
  const title = course.kind === 'practice' ? `You can fold the ${course.noun}.` : `Your ${course.noun} is done.`
  return (
    <main className="screen done" data-screen="done">
      <TopBar
        left={
          <a className="icon-btn" href={href.library()} aria-label="Close and go to the library">
            <IconClose />
          </a>
        }
        title={course.name}
      />
      <div className="done-wrap">
        <div className="done-stage">
          {course.moving ? <Stage course={course} step={course.end} finished inset={() => ({ top: 24, right: 24, bottom: 24, left: 24 })} /> : <CourseArt course={course} width={400} height={400} />}
        </div>
        <div className="done-body">
          <span className="eyebrow">
            {course.end + 1} steps{minutes ? ` · ${minutes} min` : ''}
          </span>
          <h1 tabIndex={-1} className="serif">
            {title}
          </h1>
          <p>{doneTextFor(course)}</p>
          <div className="actions">
            {next ? (
              <a className="btn primary" href={href.prepare(next.id)}>
                Next: {next.name}
              </a>
            ) : (
              <a className="btn primary" href={href.library()}>
                Choose another
              </a>
            )}
            {next ? (
              <a className="btn quiet" href={href.library()}>
                Library
              </a>
            ) : (
              <a className="btn quiet" href={href.prepare(course.id)}>
                Fold it again
              </a>
            )}
          </div>
        </div>
      </div>
    </main>
  )
}
