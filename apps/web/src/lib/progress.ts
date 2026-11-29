// Where the learner got to in each course, kept in this browser only.
// v2: the crane and the plane have one move per Step now, so places saved under v1 point at other Steps.
const KEY = 'origami-progress-v2'

export interface Place {
  /** Step index the learner was on. */
  step: number
  /** When, in ms since 1970. */
  at: number
}

export type Progress = Record<string, Place>

export function loadProgress(): Progress {
  try {
    const raw = window.localStorage.getItem(KEY)
    const parsed = raw ? (JSON.parse(raw) as unknown) : {}
    if (!parsed || typeof parsed !== 'object') return {}
    const out: Progress = {}
    for (const [id, v] of Object.entries(parsed as Record<string, unknown>)) {
      const place = v as Partial<Place>
      if (typeof place?.step === 'number' && typeof place.at === 'number') out[id] = { step: place.step, at: place.at }
    }
    return out
  } catch {
    return {}
  }
}

export function saveProgress(p: Progress): void {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(p))
  } catch {
    // Private mode or storage full: progress is a convenience, so carry on without it.
  }
}

/** The course the learner touched last, if any is unfinished. */
export function latest(p: Progress): [string, Place] | null {
  let best: [string, Place] | null = null
  for (const entry of Object.entries(p)) if (entry[1].step > 0 && (!best || entry[1].at > best[1].at)) best = entry
  return best
}
