import { type BuildBrief, SEED_LIBRARY, type SearchResults, findMatches, parseBriefHeuristic } from '@origami/core'
import { type FormEvent, useEffect, useMemo, useState } from 'react'
import { type Course, FEATURED, OTHERS, PRACTICE, courseById, courseForModel, phaseOf } from '../lib/content'
import { type Progress, latest } from '../lib/progress'
import { href } from '../lib/route'
import { IconArrowUp, IconChevron, IconClose, IconSearch } from '../ui/icons'
import { CourseArt, Facts, Lockup, TopBar } from '../ui/parts'

const SUGGESTIONS = ['A bird for my daughter', 'Something that flies', 'A box with no glue']

export interface LibraryProps {
  progress: Progress
  /** The request being shown, if any. */
  query?: string
  onSearch(query: string | null): void
  /** Reads a request more closely (an AI model, when one is set up). Optional. */
  refine?: (text: string) => Promise<BuildBrief | null>
}

export function LibraryScreen({ progress, query, onSearch, refine }: LibraryProps) {
  const [text, setText] = useState(query ?? '')
  useEffect(() => setText(query ?? ''), [query])

  function submit(e: FormEvent) {
    e.preventDefault()
    const q = text.trim()
    onSearch(q.length ? q : null)
  }

  const resume = latest(progress)
  const resumeCourse = resume ? courseById(resume[0]) : undefined
  const resumeStep = resume && resumeCourse && resume[1].step <= resumeCourse.end ? resume[1].step : null
  // One hero: the fold in progress when there is one, otherwise the featured model. Never both.
  const continuing = resumeCourse && resumeStep !== null ? { course: resumeCourse, step: resumeStep } : null
  const heroId = continuing ? continuing.course.id : FEATURED[0]?.id
  const rest = FEATURED.filter((c) => c.id !== heroId)
  const restLabel = rest.every((c) => /easy/i.test(c.level)) ? 'Quick and easy' : 'Watch and fold'

  return (
    <main className="screen library" data-screen="library">
      <TopBar left={<Lockup />} />
      <div className="lib">
        <div className="lib-head">
          <h1 tabIndex={-1}>What will you fold today?</h1>
          <p>Real paper, one fold at a time. Watch each move, then make it with your hands.</p>
        </div>

        <form className="search" role="search" onSubmit={submit}>
          <label htmlFor="ask" className="sr-only">
            What do you want to make?
          </label>
          <span className="search-icon">
            <IconSearch size={20} />
          </span>
          <input
            id="ask"
            type="search"
            enterKeyHint="search"
            autoComplete="off"
            placeholder="Describe what you want to make"
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
          {query ? (
            <button type="button" className="search-btn quiet" aria-label="Clear the search" onClick={() => onSearch(null)}>
              <IconClose size={18} />
            </button>
          ) : (
            <button type="submit" className="search-btn" aria-label="Find ideas" disabled={!text.trim()}>
              <IconArrowUp size={18} />
            </button>
          )}
        </form>

        {query ? (
          <Results query={query} refine={refine} progress={progress} />
        ) : (
          <>
            <div className="suggest" aria-label="Ideas to try">
              {SUGGESTIONS.map((s) => (
                <button key={s} type="button" className="chip" onClick={() => onSearch(s)}>
                  {s}
                </button>
              ))}
            </div>

            {continuing ? <ContinueHero course={continuing.course} step={continuing.step} /> : FEATURED[0] ? <FeatureCard course={FEATURED[0]} /> : null}

            {rest.length ? (
              <section className="lib-section" aria-labelledby="quick">
                <h2 id="quick" className="section-label">
                  {restLabel}
                </h2>
                {rest.map((c) => (
                  <RowCard key={c.id} course={c} progress={progress} />
                ))}
              </section>
            ) : null}

            <section className="lib-section" aria-labelledby="bases">
              <h2 id="bases" className="section-label">
                Practise the bases
              </h2>
              <div className="cards">
                {PRACTICE.map((c) => (
                  <SmallCard key={c.id} course={c} progress={progress} />
                ))}
              </div>
            </section>

            <MoreList />
          </>
        )}
      </div>
    </main>
  )
}

function placeLabel(course: Course, progress: Progress): string | null {
  const p = progress[course.id]
  return p && p.step > 0 && p.step <= course.end ? `Continue at step ${p.step + 1}` : null
}

/** Where a card goes: back into the fold when one is under way, otherwise to "Before you start". */
function cardHref(course: Course, progress: Progress): string {
  const p = progress[course.id]
  return placeLabel(course, progress) && p ? href.fold(course.id, p.step) : href.prepare(course.id)
}

/** The fold in progress, as the library's hero: where you are, and one way back in. */
function ContinueHero({ course, step }: { course: Course; step: number }) {
  const total = course.end + 1
  // The saved step is the one the learner had open: the steps before it are done, and it is the one up next.
  const title = course.model.steps[step]?.title
  return (
    <article className="feature continuing">
      <a className="feature-art" href={href.fold(course.id, step)} tabIndex={-1} aria-hidden="true">
        <CourseArt course={course} step={Math.max(0, step - 1)} width={560} height={380} />
      </a>
      <div className="feature-body">
        <span className="eyebrow accent">Continue</span>
        <h2 className="serif">{course.name}</h2>
        <p className="continue-meta">
          {step} of {total} steps done · {phaseOf(course, step).name}
        </p>
        <span className="meter" aria-hidden="true">
          <i style={{ width: `${Math.round((step / total) * 100)}%` }} />
        </span>
        {title ? (
          <p className="continue-next">
            <span>Next up · Step {step + 1}</span>
            {title}
          </p>
        ) : null}
        <div className="feature-actions">
          <a className="btn primary feature-btn" href={href.fold(course.id, step)} aria-label={`Continue the ${course.noun} at step ${step + 1}`}>
            Continue
          </a>
          <a className="text-link" href={href.prepare(course.id)} aria-label={`Start the ${course.noun} again`}>
            Start again
          </a>
        </div>
      </div>
    </article>
  )
}

function FeatureCard({ course }: { course: Course }) {
  const to = href.prepare(course.id)
  return (
    <article className="feature">
      <a className="feature-art" href={to} tabIndex={-1} aria-hidden="true">
        <CourseArt course={course} width={560} height={380} />
      </a>
      <div className="feature-body">
        <span className="eyebrow">Start here</span>
        <h2 className="serif">{course.name}</h2>
        <p>{course.blurb}</p>
        <Facts course={course} />
        <a className="btn primary feature-btn" href={to} aria-label={`Start the ${course.noun}`}>
          Start
        </a>
      </div>
    </article>
  )
}

function RowCard({ course, progress }: { course: Course; progress: Progress }) {
  const place = placeLabel(course, progress)
  return (
    <a className="row-card" href={cardHref(course, progress)}>
      <span className="row-art">
        <CourseArt course={course} width={300} height={220} />
      </span>
      <span className="row-body">
        <span className="row-title">{course.name}</span>
        <span className="row-text">{place ?? course.blurb}</span>
        <Facts course={course} compact />
      </span>
      <span className="row-go" aria-hidden="true">
        <IconChevron size={20} />
      </span>
    </a>
  )
}

function SmallCard({ course, progress }: { course: Course; progress: Progress }) {
  const place = placeLabel(course, progress)
  return (
    <a className="small-card" href={cardHref(course, progress)}>
      <span className="small-art">
        <CourseArt course={course} width={300} height={200} />
      </span>
      <span className="small-body">
        <span className="small-title">{course.name}</span>
        <span className="small-text">{place ?? course.blurb}</span>
        <Facts course={course} compact short />
      </span>
    </a>
  )
}

function ListRow({ course, label }: { course: Course; label?: string }) {
  return (
    <li>
      <a className="list-row" href={href.prepare(course.id)}>
        <span className="list-art">
          <CourseArt course={course} width={160} height={160} />
        </span>
        <span className="list-body">
          {label ? <span className="eyebrow accent">{label}</span> : null}
          <span className="list-title">{course.name}</span>
          <span className="list-text">{course.blurb}</span>
          <Facts course={course} compact />
        </span>
        <span className="row-go" aria-hidden="true">
          <IconChevron size={20} />
        </span>
      </a>
    </li>
  )
}

const MORE_FIRST = 6

function MoreList() {
  const [all, setAll] = useState(false)
  const shown = all ? OTHERS : OTHERS.slice(0, MORE_FIRST)
  if (!OTHERS.length) return null
  return (
    <section className="lib-section" aria-labelledby="more">
      <h2 id="more" className="section-label">
        More to make
      </h2>
      <ul className="list">
        {shown.map((c) => (
          <ListRow key={c.id} course={c} />
        ))}
      </ul>
      {OTHERS.length > MORE_FIRST ? (
        <button type="button" className="btn quiet wide more-btn" onClick={() => setAll((v) => !v)} aria-expanded={all}>
          {all ? 'Show fewer' : `Show all ${OTHERS.length}`}
        </button>
      ) : null}
    </section>
  )
}

function Results({ query, refine }: { query: string; refine?: LibraryProps['refine']; progress: Progress }) {
  const local = useMemo(() => parseBriefHeuristic(query), [query])
  const [brief, setBrief] = useState<BuildBrief>(local)
  const [looking, setLooking] = useState(false)
  useEffect(() => {
    setBrief(local)
    if (!refine) return
    let live = true
    setLooking(true)
    refine(query)
      .then((better) => {
        if (live && better) setBrief(better)
      })
      .finally(() => {
        if (live) setLooking(false)
      })
    return () => {
      live = false
    }
  }, [query, local, refine])

  const { matches: options, related, open }: SearchResults = useMemo(() => findMatches(brief, SEED_LIBRARY, { limit: 6 }), [brief])
  return (
    <section className="results" aria-labelledby="results-title" aria-busy={looking}>
      <div className="results-head">
        <h2 id="results-title">
          {options.length ? (
            <>
              Ideas for <q>{query}</q>
            </>
          ) : (
            <>
              Nothing for <q>{query}</q> yet
            </>
          )}
        </h2>
        {looking ? <span className="results-status">Looking closer…</span> : null}
      </div>
      {brief.unparsed.length > 0 ? (
        <p className="note">Paper can’t do {brief.unparsed.join(' or ')}, so these leave it out.</p>
      ) : null}
      {options.length === 0 ? (
        <p className="empty">{related.length ? 'Try other words, or one of these.' : 'Try asking with fewer limits, like more time or another kind of paper.'}</p>
      ) : (
        <ul className="list">
          {options.map((o, i) => (
            <ListRow key={o.model.id} course={courseForModel(o.model)} label={i === 0 && options.length > 1 && !open ? 'Best match' : undefined} />
          ))}
        </ul>
      )}
      {related.length ? (
        <div className="related">
          <h3 className="section-label">{options.length ? 'You might also like' : 'Close to it'}</h3>
          <ul className="list">
            {related.map((o) => (
              <ListRow key={o.model.id} course={courseForModel(o.model)} />
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  )
}
