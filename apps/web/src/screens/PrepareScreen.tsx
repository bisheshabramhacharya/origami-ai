import { useMemo } from 'react'
import { type Course, paperWords } from '../lib/content'
import { href } from '../lib/route'
import { toolLabel, adhesiveLabel } from '../lib/format'
import { IconBack, IconGlue, IconNail, IconPaper, IconScissors, IconSheet, IconTable, IconTime } from '../ui/icons'
import { DiagramArt, Still, type StillSpec } from '../ui/render'
import { TopBar } from '../ui/parts'

export function PrepareScreen({ course, back }: { course: Course; back: string }) {
  const model = course.model
  const words = paperWords(model)
  // The sheet as it lies before the first fold.
  const spec = useMemo<StillSpec>(() => ({ model, step: 0, move: 0, at: 0, margin: 1.5 }), [model])
  const square = model.paper.shape === 'square'
  const rows = [
    { icon: square ? <IconPaper /> : <IconSheet />, lead: words.lead, text: words.detail },
    { icon: <IconTable />, lead: 'A hard, flat table.', text: 'Folds are cleaner on a firm surface.' },
    ...(model.tools.length
      ? [{ icon: <IconScissors />, lead: `${capital(toolLabel(model.tools))}.`, text: 'Keep them close; a step will say when.' }]
      : [{ icon: <IconNail />, lead: 'Press each crease.', text: 'Run your nail along every fold.' }]),
    ...(model.adhesives.length ? [{ icon: <IconGlue />, lead: `${capital(adhesiveLabel(model.adhesives))}.`, text: 'Only where a step asks for it.' }] : []),
    { icon: <IconTime />, lead: `About ${course.minutes} min.`, text: course.moving ? 'Every move can play again, as slowly as you like.' : 'Take each step at your own pace.' },
  ]
  return (
    <main className="screen prepare" data-screen="prepare">
      <TopBar
        left={
          <a className="icon-btn" href={back} aria-label="Back">
            <IconBack />
          </a>
        }
        title={course.name}
      />
      <div className="prep">
        <div className="prep-art">
          {course.moving ? (
            <Still spec={spec} width={560} height={420} />
          ) : (
            <span className="art-diagram big">
              <DiagramArt diagram={model.steps[0]?.diagram ?? model.preview} weight={model.paper.weight} />
            </span>
          )}
        </div>
        <div className="prep-body">
          <span className="eyebrow">Before you start</span>
          <h1 tabIndex={-1}>{words.title}</h1>
          <ul className="checklist">
            {rows.map((r) => (
              <li key={r.lead}>
                {r.icon}
                <span>
                  <b>{r.lead}</b> {r.text}
                </span>
              </li>
            ))}
          </ul>
          <a className="btn primary wide" href={href.fold(course.id, 0)}>
            Start folding
          </a>
        </div>
      </div>
    </main>
  )
}

function capital(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1)
}
