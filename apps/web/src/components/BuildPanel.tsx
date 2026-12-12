import type { Model } from '@origami/core'
import { useEffect, useLayoutEffect, useRef } from 'react'
import { Badge } from './Badge'
import { DiagramView } from './DiagramView'
import { ModelMeta } from './ModelMeta'
import { StuckPanel } from './StuckPanel'
import { timeLabel } from '../lib/format'

function StepList({
  model,
  stepIndex,
  onJump,
}: {
  model: Model
  stepIndex: number
  onJump: (index: number) => void
}) {
  return (
    <ol className="space-y-1">
      {model.steps.map((step, index) => {
        const state = index === stepIndex ? 'current' : index < stepIndex ? 'done' : 'todo'
        return (
          <li key={step.id}>
            <button
              type="button"
              aria-current={state === 'current' ? 'step' : undefined}
              onClick={() => onJump(index)}
              className={`flex w-full items-start gap-3 rounded-xl px-3 py-2 text-left transition ${
                state === 'current'
                  ? 'bg-paper-200 text-ink'
                  : 'text-ink-soft hover:bg-paper-100'
              }`}
            >
              <span
                className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold ${
                  state === 'done'
                    ? 'bg-emerald-500 text-white'
                    : state === 'current'
                      ? 'bg-ink text-paper-50'
                      : 'bg-paper-200 text-ink-faint'
                }`}
              >
                {state === 'done' ? '✓' : step.ordinal}
              </span>
              <span className="text-sm leading-snug">{step.title}</span>
            </button>
          </li>
        )
      })}
    </ol>
  )
}

export function BuildPanel({
  model,
  stepIndex,
  canSave,
  backLabel,
  onStep,
  onFinish,
  onBack,
}: {
  model: Model
  stepIndex: number | null
  canSave: boolean
  backLabel: string
  onStep: (index: number) => void
  onFinish: () => void
  onBack: () => void
}) {
  const instructions = useRef<HTMLElement>(null)

  useLayoutEffect(() => {
    const panel = instructions.current
    if (!panel) {
      window.scrollTo({ top: 0 })
    } else if (panel.getBoundingClientRect().top < 64) {
      // On phones the Step list and controls can be a full screen below the diagram.
      panel.scrollIntoView({ block: 'start' })
    }
  }, [stepIndex])

  useEffect(() => {
    if (stepIndex === null) return
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
      const target = event.target
      if (target instanceof HTMLElement && (target.isContentEditable || target.matches('input, textarea, select'))) return
      if (event.key === 'ArrowRight' && stepIndex < model.steps.length - 1) onStep(stepIndex + 1)
      if (event.key === 'ArrowLeft' && stepIndex > 0) onStep(stepIndex - 1)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [model.steps.length, stepIndex, onStep])

  if (stepIndex === null) {
    return (
      <div className="mx-auto max-w-3xl px-5 py-10">
        <div className="card p-6 sm:p-8">
          <div className="mb-4 flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-full bg-emerald-500 text-lg text-white">
              ✓
            </span>
            <div>
              <h1 className="text-2xl font-semibold tracking-tight text-ink">You built it.</h1>
              <p className="text-sm text-ink-soft">
                {model.title} - {model.steps.length} steps, about {timeLabel(model.timeMinutes)}.
              </p>
            </div>
          </div>

          {model.tips.length > 0 && (
            <div className="mt-6">
              <div className="section-title mb-2">Worth knowing for next time</div>
              <ul className="space-y-2">
                {model.tips.map((tip) => (
                  <li key={tip} className="text-sm text-ink-soft">
                    {tip}
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="mt-8 flex flex-wrap gap-2">
            <button type="button" className="btn-primary" onClick={onBack}>
              Make something else
            </button>
            <button type="button" className="btn-ghost" onClick={() => onStep(0)}>
              Run through it again
            </button>
          </div>
        </div>
      </div>
    )
  }

  const step = model.steps[stepIndex]
  const isLast = stepIndex === model.steps.length - 1
  const progress = ((stepIndex + 1) / model.steps.length) * 100

  return (
    <div className="mx-auto max-w-6xl px-5 py-6">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button type="button" className="btn-ghost" onClick={onBack}>
            ← {backLabel}
          </button>
          <div>
            <h1 className="text-xl font-semibold tracking-tight text-ink">{model.title}</h1>
            <p className="text-xs text-ink-faint">
              Step {stepIndex + 1} of {model.steps.length} · arrow keys work too
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Badge>{model.paper.sheets === 1 ? '1 sheet' : `${model.paper.sheets} sheets`}</Badge>
          <Badge>{timeLabel(model.timeMinutes)}</Badge>
        </div>
      </div>

      {!canSave && (
        <p role="status" className="mb-4 text-sm text-ink-soft">Storage is unavailable. Keep this tab open to keep your place.</p>
      )}
      <div
        role="progressbar"
        aria-label="Build progress"
        aria-valuemin={1}
        aria-valuemax={model.steps.length}
        aria-valuenow={stepIndex + 1}
        className="mb-5 h-1.5 w-full overflow-hidden rounded-full bg-paper-200"
      >
        <div className="h-full rounded-full bg-ink transition-all" style={{ width: `${progress}%` }} />
      </div>

      <div className="grid gap-6 lg:grid-cols-[270px_1fr]">
        <aside className="order-last space-y-5 lg:order-first">
          <div className="card p-4">
            <div className="section-title mb-3">Steps</div>
            <StepList model={model} stepIndex={stepIndex} onJump={onStep} />
          </div>
          <details className="card p-4">
            <summary className="cursor-pointer text-sm font-medium text-ink">Materials and details</summary>
            <div className="mt-4">
              <ModelMeta model={model} />
            </div>
            <div className="mt-4 border-t border-paper-200 pt-3">
              <div className="section-title mb-1">Provenance</div>
              <p className="text-xs text-ink-soft">{model.provenance.source}</p>
              <p className="text-xs text-ink-faint">
                {model.provenance.license} · checked {model.validation.checkedAt} by {model.validation.checkedBy}
              </p>
            </div>
          </details>
        </aside>

        <section ref={instructions} aria-label="Current step" className="min-w-0 scroll-mt-20 space-y-5">
          <div className="card p-5">
            <div className="grid gap-6 sm:grid-cols-[minmax(0,15rem)_1fr]">
              <div className="rounded-2xl bg-paper-100 p-4">
                <DiagramView diagram={step.diagram} className="aspect-square w-full" />
                {step.diagram.caption && (
                  <p className="mt-3 text-center text-xs text-ink-faint">{step.diagram.caption}</p>
                )}
              </div>

              <div>
                <div className="section-title mb-1">
                  Step {step.ordinal} of {model.steps.length}
                </div>
                <h2 aria-live="polite" className="text-2xl font-semibold leading-tight tracking-tight text-ink">{step.title}</h2>
                <p className="mt-3 text-base leading-relaxed text-ink">{step.instruction}</p>

                {step.checkpoints.length > 0 && (
                  <div className="mt-5">
                    <div className="section-title mb-2">You have got it right when</div>
                    <ul className="space-y-1.5">
                      {step.checkpoints.map((checkpoint) => (
                        <li key={checkpoint} className="flex gap-2 text-sm text-ink-soft">
                          <span aria-hidden className="mt-1.5 inline-block h-1 w-1 shrink-0 rounded-full bg-emerald-500" />
                          {checkpoint}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            </div>
          </div>

          <StuckPanel key={model.id + '/' + step.id} model={model} step={step} />

          <div className="sticky bottom-0 flex items-center justify-between gap-3 bg-paper-100/95 py-3 backdrop-blur lg:static lg:py-0">
            <button
              type="button"
              className="btn-ghost"
              disabled={stepIndex === 0}
              onClick={() => onStep(stepIndex - 1)}
            >
              ← Previous
            </button>
            <button
              type="button"
              className="btn-primary"
              onClick={() => isLast ? onFinish() : onStep(stepIndex + 1)}
            >
              {isLast ? 'Finish' : 'Next step →'}
            </button>
          </div>
        </section>
      </div>
    </div>
  )
}
