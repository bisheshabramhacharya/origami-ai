import { type ExplanationLevel, type Model, type Step, type TutorResult, describeOperations, nextLevel } from '@origami/core'
import { useState } from 'react'
import { Badge } from './Badge'
import { explain } from '../lib/api'

const LEVELS: Array<{ level: ExplanationLevel; label: string; hint: string }> = [
  { level: 'simpler', label: 'Simpler words', hint: 'The same thing, said in as few words as possible' },
  { level: 'visual', label: 'Walk the diagram', hint: 'What each line and arrow in the picture means' },
  { level: 'analogy', label: 'Something similar', hint: 'Compare it to something you already do' },
  { level: 'troubleshoot', label: 'What went wrong', hint: 'If you tried it and it did not work, check this' },
  { level: 'detail', label: 'Full detail', hint: 'Everything about this step, including the checkpoints' },
]

// BuildPanel keys this component by Model and Step. A late response can only
// update the instance that asked for it, even if the learner goes back again.
export function StuckPanel({ model, step }: { model: Model; step: Step }) {
  const [level, setLevel] = useState<ExplanationLevel>('simpler')
  const [attempts, setAttempts] = useState(0)
  const [result, setResult] = useState<TutorResult | null>(null)
  const [loading, setLoading] = useState(false)

  async function ask(chosen: ExplanationLevel) {
    setLoading(true)
    setLevel(chosen)
    try {
      const response = await explain({ model, step, level: chosen, attemptIndex: attempts })
      setResult(response)
      setAttempts(attempts + 1)
    } finally {
      setLoading(false)
    }
  }

  const rejected = result?.rejected

  return (
    <div className="rounded-2xl border border-paper-300 bg-paper-100 p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="text-sm font-semibold text-ink">Stuck on this step?</div>
          <p className="text-xs text-ink-soft">
            Ask again for a different explanation or choose one below.
            {attempts > 0 ? ` ${attempts} ${attempts === 1 ? 'extra angle' : 'extra angles'} so far.` : ''}
          </p>
        </div>
        <button
          type="button"
          className="btn-primary"
          disabled={loading}
          onClick={() => ask(attempts === 0 ? level : nextLevel(level))}
        >
          {loading ? 'Thinking...' : attempts === 0 ? 'Explain it another way' : 'Still stuck, try again'}
        </button>
      </div>

      <div className="mt-3 flex flex-wrap gap-1.5">
        {LEVELS.map((option) => (
          <button
            key={option.level}
            type="button"
            title={option.hint}
            disabled={loading}
            aria-pressed={option.level === level}
            onClick={() => ask(option.level)}
            className={`chip transition ${
              option.level === level ? 'border-paper-600 bg-paper-200 text-ink' : 'hover:border-paper-400'
            }`}
          >
            {option.label}
          </button>
        ))}
      </div>

      {result?.grounding.ok && (
        <div role="status" className="mt-4 rounded-xl border border-paper-300 bg-paper-50 p-4">
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <span className="section-title">{LEVELS.find((l) => l.level === result.explanation.level)?.label}</span>
            <Badge>{result.explanation.provider === 'heuristic' ? 'offline tutor' : 'AI tutor'}</Badge>
            <Badge tone="good" title="Every operation detected is one this model performs">
              checked against the model
            </Badge>
          </div>

          <p className="whitespace-pre-line text-sm leading-relaxed text-ink">{result.explanation.text}</p>

          {rejected && (
            <p className="mt-3 border-t border-paper-200 pt-3 text-xs text-ink-faint">
              The Tutor discarded a suggestion because this model does not use{' '}
              <strong className="text-ink-soft">{describeOperations(rejected.grounding.violations.map((v) => v.operation))}</strong>.
            </p>
          )}
        </div>
      )}

      {step.commonMistakes.length > 0 && (
        <div className="mt-4">
          <div className="section-title mb-1.5">Common slips on this step</div>
          <ul className="space-y-1">
            {step.commonMistakes.map((mistake) => (
              <li key={mistake} className="text-xs text-ink-soft">
                {mistake}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}
