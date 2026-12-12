import type { BuildPosition } from '@origami/core'
import { DiagramView } from './DiagramView'

export function ResumeBuild({
  position: { model, stepIndex },
  onResume,
  onDiscard,
}: {
  position: BuildPosition
  onResume: () => void
  onDiscard: () => void
}) {
  const step = model.steps[stepIndex]
  return (
    <section aria-label="Unfinished build" className="mx-auto max-w-3xl px-5 pt-6">
      <div className="card flex flex-wrap items-center gap-4 p-4 sm:p-5">
        <DiagramView diagram={step.diagram} className="aspect-square w-16 shrink-0 rounded-xl bg-paper-100 p-1" />
        <div className="min-w-0 flex-1 basis-36">
          <p className="section-title">Continue building</p>
          <h2 className="mt-1 font-semibold text-ink">{model.title}</h2>
          <p className="text-sm text-ink-soft">Step {step.ordinal} of {model.steps.length} · {step.title}</p>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" className="btn-primary" onClick={onResume}>Resume build</button>
          <button type="button" className="btn-ghost" onClick={onDiscard}>Discard</button>
        </div>
      </div>
    </section>
  )
}
