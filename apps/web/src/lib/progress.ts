import { buildProgress, type ProgressStore } from '@origami/core'

const KEY = 'origami-ai.build'

// Read the browser properties lazily. Even accessing them can throw when
// storage is blocked, which the progress adapter handles.
function store(name: 'localStorage' | 'sessionStorage'): ProgressStore {
  return {
    read: () => window[name].getItem(KEY),
    write(value) {
      if (value === null) window[name].removeItem(KEY)
      else window[name].setItem(KEY, value)
    },
  }
}

export const progress = buildProgress(store('localStorage'), store('sessionStorage'))

export function onProgressChange(refresh: () => void) {
  function onStorage(event: StorageEvent) {
    if (event.key === KEY || event.key === null) refresh()
  }
  window.addEventListener('storage', onStorage)
  return () => window.removeEventListener('storage', onStorage)
}
