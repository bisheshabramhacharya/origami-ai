import {
  type BuildBrief,
  type TutorInput,
  type TutorResult,
  acceptRefinement,
  acceptTutorReply,
  HeuristicTutor,
  explainStep,
} from '@origami/core'

const BASE = (import.meta.env.VITE_API_URL as string | undefined) ?? ''
const TIMEOUT_MS = 12_000

export interface Health {
  ok: boolean
  models: number
  llm: string
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${BASE}${path}`, {
    ...init,
    signal: AbortSignal.timeout(TIMEOUT_MS),
    headers: { 'content-type': 'application/json', ...(init?.headers ?? {}) },
  })
  if (!response.ok) throw new Error(`${path} responded ${response.status}`)
  return (await response.json()) as T
}

export async function getHealth(): Promise<Health | null> {
  try {
    return await request<Health>('/api/health')
  } catch {
    return null
  }
}

/**
 * The API only ever refines the local result. If it is unreachable, slow, or returns
 * something we cannot trust, the local brief is already good enough to keep going.
 */
export async function refineBrief(local: BuildBrief): Promise<{ brief: BuildBrief; enriched: boolean } | null> {
  try {
    const payload = await request<{ brief: unknown; enriched: boolean }>('/api/brief', {
      method: 'POST',
      body: JSON.stringify({ text: local.rawText }),
    })
    const brief = payload.enriched === true ? acceptRefinement(local, payload.brief) : null
    return brief ? { brief, enriched: true } : null
  } catch {
    return null
  }
}

export async function explain(input: TutorInput): Promise<TutorResult> {
  try {
    const payload = await request<unknown>('/api/explain', {
      method: 'POST',
      body: JSON.stringify({
        modelId: input.model.id,
        stepId: input.step.id,
        level: input.level,
        attemptIndex: input.attemptIndex,
      }),
    })
    const result = await acceptTutorReply(input, payload)
    if (result) return result
  } catch {
    // The same offline path covers network failures and obsolete API replies.
  }
  return explainStep(input, new HeuristicTutor())
}
