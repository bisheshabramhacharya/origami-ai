import { z } from 'zod'
import { getModel, SEED_LIBRARY } from './library'
import { isRetrievable } from './retrieval'
import type { Model } from './types'

export interface BuildPosition {
  model: Model
  stepIndex: number
}

export interface ProgressStore {
  read(): string | null
  write(value: string | null): void
}

const SavedBuild = z.object({
  version: z.literal(1),
  modelId: z.string().min(1),
  stepId: z.string().min(1),
})

function encode({ model, stepIndex }: BuildPosition): string | null {
  const step = model.steps[stepIndex]
  if (!step || !isRetrievable(model)) return null
  return JSON.stringify({ version: 1, modelId: model.id, stepId: step.id })
}

function decode(value: string, library: Model[]): BuildPosition | null {
  try {
    const saved = SavedBuild.parse(JSON.parse(value))
    const model = getModel(saved.modelId, library)
    if (!model || !isRetrievable(model)) return null
    const stepIndex = model.steps.findIndex((step) => step.id === saved.stepId)
    return stepIndex < 0 ? null : { model, stepIndex }
  } catch {
    return null
  }
}

// Storage access itself may throw in a private tab or when the quota is full.
function read(store: ProgressStore): string | null {
  try {
    return store.read()
  } catch {
    return null
  }
}

function write(store: ProgressStore, value: string | null): boolean {
  try {
    store.write(value)
    return true
  } catch {
    return false
  }
}

/**
 * The device keeps one unfinished build. Only the tab actively teaching that
 * exact Step should reopen it automatically. A new tab offers a choice.
 */
export function buildProgress(device: ProgressStore, tab: ProgressStore, library: Model[] = SEED_LIBRARY) {
  return {
    load() {
      const value = read(device)
      if (value === null) return null
      const position = decode(value, library)
      if (!position) {
        write(device, null)
        write(tab, null)
        return null
      }
      return { position, active: read(tab) === value }
    },
    save(position: BuildPosition) {
      const value = encode(position)
      if (!value || !write(device, value)) {
        write(tab, null)
        return false
      }
      write(tab, value)
      return true
    },
    pause() {
      write(tab, null)
    },
    clear(position: BuildPosition) {
      // Finishing an older tab must not erase a newer build.
      if (read(device) === encode(position)) write(device, null)
      write(tab, null)
    },
  }
}
