import { describe, expect, it } from 'vitest'
import { type ProgressStore, SEED_LIBRARY, buildProgress, getModel, isRetrievable } from '../src'

function memory(value: string | null = null): ProgressStore {
  return {
    read: () => value,
    write: (next) => { value = next },
  }
}

const model = getModel('origami-crane')!
const half = { model, stepIndex: 7 }

describe('resuming a build', () => {
  it('reloads the active Step of every retrievable Model, including the first and last', () => {
    const device = memory()
    const tab = memory()
    for (const model of SEED_LIBRARY.filter(isRetrievable)) {
      for (const [stepIndex, step] of model.steps.entries()) {
        buildProgress(device, tab).save({ model, stepIndex })
        const saved = buildProgress(device, tab).load()!
        expect(saved.active).toBe(true)
        expect(saved.position.model).toBe(model)
        expect(saved.position.model.steps[saved.position.stepIndex]).toBe(step)
      }
    }
  })

  it('offers progress on return and after deliberately leaving the player', () => {
    const device = memory()
    const current = buildProgress(device, memory())
    current.save(half)
    expect(buildProgress(device, memory()).load()).toMatchObject({ position: half, active: false })
    current.pause()
    expect(current.load()).toMatchObject({ position: half, active: false })
    current.save(half)
    expect(current.load()?.active).toBe(true)
  })

  it('clears a finished or declined build, including on a later visit', () => {
    const device = memory()
    const progress = buildProgress(device, memory())
    for (const position of [half, { model, stepIndex: model.steps.length - 1 }]) {
      progress.save(position)
      progress.clear(position)
      expect(progress.load()).toBeNull()
      expect(buildProgress(device, memory()).load()).toBeNull()
    }
  })

  it('resolves by Step id after the Library changes', () => {
    const device = memory()
    buildProgress(device, memory()).save(half)
    const updated = { ...model, steps: model.steps.slice(1) }
    const restored = buildProgress(device, memory(), [updated]).load()
    expect(restored?.position.model).toBe(updated)
    expect(restored?.position.stepIndex).toBe(6)
  })

  it('discards progress if its Model or Step disappears or loses validation', () => {
    const draft = { ...model, validation: { ...model.validation, status: 'needs-review' as const } }
    for (const library of [[], [draft], [{ ...model, steps: model.steps.slice(0, 3) }]]) {
      const device = memory()
      const progress = buildProgress(device, memory())
      progress.save(half)
      expect(buildProgress(device, memory(), library).load()).toBeNull()
      expect(progress.load()).toBeNull()
    }
  })

  it('never saves a nonexistent Step or unvalidated Model', () => {
    const progress = buildProgress(memory(), memory())
    expect(progress.save({ model, stepIndex: -1 })).toBe(false)
    const draft = { ...model, validation: { ...model.validation, foldableByHand: false } }
    expect(progress.save({ model: draft, stepIndex: 0 })).toBe(false)
    expect(progress.load()).toBeNull()
  })

  it.each(['', 'null', '{', '[]', '{}', '{"modelId":"origami-crane","stepId":"crane-2","version":2}'])(
    'ignores unreadable or unsupported progress %s', (value) => {
      const progress = buildProgress(memory(value), memory())
      expect(progress.load()).toBeNull()
      expect(progress.save(half)).toBe(true)
    },
  )

  it('continues when storage is blocked', () => {
    const blocked = () => { throw new Error('unavailable') }
    const store = { read: blocked, write: blocked }
    const progress = buildProgress(store, store)
    expect(progress.load()).toBeNull()
    expect(progress.save(half)).toBe(false)
    progress.pause()
    progress.clear(half)
  })

  it('does not silently reopen an outdated Step when a later save fails', () => {
    const device = memory()
    const tab = memory()
    const progress = buildProgress(device, tab)
    progress.save(half)
    device.write = () => { throw new Error('full') }
    expect(progress.save({ model, stepIndex: 9 })).toBe(false)
    expect(progress.load()?.active).toBe(false)
  })

  it('keeps the newer build when an older tab finishes', () => {
    const device = memory()
    const older = buildProgress(device, memory())
    const newer = buildProgress(device, memory())
    older.save(half)
    newer.save({ model, stepIndex: 10 })
    expect(older.load()?.active).toBe(false)
    older.clear(half)
    expect(newer.load()?.position.stepIndex).toBe(10)
  })
})
