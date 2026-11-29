import type { ExplanationLevel, Model, Step } from '@origami/core'
import { useEffect, useRef, useState } from 'react'
import { type ExplainResult, explain } from '../lib/api'
import { IconClose } from '../ui/icons'

const WAYS: Array<{ level: ExplanationLevel; label: string }> = [
  { level: 'simpler', label: 'Simpler words' },
  { level: 'analogy', label: 'Like something I know' },
  { level: 'troubleshoot', label: 'It went wrong' },
  { level: 'visual', label: 'Walk me through the picture' },
  { level: 'detail', label: 'Every detail' },
]

/** "Stuck?": the same step, explained another way. Every answer is checked against the step first. */
export function StuckSheet({ model, step, onClose }: { model: Model; step: Step; onClose(): void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [level, setLevel] = useState<ExplanationLevel | null>(null)
  const [attempt, setAttempt] = useState(0)
  const [result, setResult] = useState<ExplainResult | null>(null)
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    const d = dialog.current
    if (d && !d.open) {
      if (typeof d.showModal === 'function') d.showModal()
      else d.setAttribute('open', '')
    }
  }, [])

  async function ask(l: ExplanationLevel) {
    setLevel(l)
    setLoading(true)
    try {
      const r = await explain({ model, step, level: l, attemptIndex: attempt })
      setResult(r)
      setAttempt((a) => a + 1)
    } finally {
      setLoading(false)
    }
  }

  const text = result && result.grounding.ok ? result.explanation.text : null

  return (
    <dialog
      ref={dialog}
      className="sheet"
      aria-labelledby="stuck-title"
      onClose={onClose}
      onCancel={onClose}
      onClick={(e) => {
        if (e.target === dialog.current) dialog.current?.close()
      }}
    >
      <div className="sheet-in">
        <div className="sheet-head">
          <h2 id="stuck-title">Stuck on step {step.ordinal}?</h2>
          <button type="button" className="icon-btn" aria-label="Close" onClick={() => dialog.current?.close()}>
            <IconClose />
          </button>
        </div>
        <p className="sheet-lead">That’s normal. Pick how you’d like it explained.</p>
        <div className="ways" role="group" aria-label="Explain it">
          {WAYS.map((w) => (
            <button key={w.level} type="button" className="chip" aria-pressed={level === w.level} disabled={loading} onClick={() => ask(w.level)}>
              {w.label}
            </button>
          ))}
        </div>
        <div className="answer" aria-live="polite">
          {loading ? <p className="answer-wait">Thinking…</p> : text ? <p className="answer-text">{text}</p> : result ? <p className="answer-text">{step.instruction}</p> : null}
        </div>
        {step.commonMistakes.length > 0 ? (
          <div className="slips">
            <h3 className="section-label">Common slips</h3>
            <ul>
              {step.commonMistakes.map((m) => (
                <li key={m}>{m}</li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>
    </dialog>
  )
}
