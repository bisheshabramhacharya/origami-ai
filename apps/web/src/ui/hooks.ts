import { useEffect, useState } from 'react'

const REDUCED = '(prefers-reduced-motion: reduce)'

function prefersReduced(): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia(REDUCED).matches
}

/** The reduced-motion setting, kept up to date while the page is open. */
export function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(prefersReduced)
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return
    const q = window.matchMedia(REDUCED)
    const on = () => setReduced(q.matches)
    q.addEventListener('change', on)
    return () => q.removeEventListener('change', on)
  }, [])
  return reduced
}

const WIDE = '(min-width: 900px)'

/** True on a wide screen (the desktop layout). False when rendered without a window. */
export function useWide(initial = false): boolean {
  const [wide, setWide] = useState(() => (typeof window !== 'undefined' && typeof window.matchMedia === 'function' ? window.matchMedia(WIDE).matches : initial))
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return
    const q = window.matchMedia(WIDE)
    const on = () => setWide(q.matches)
    q.addEventListener('change', on)
    return () => q.removeEventListener('change', on)
  }, [])
  return wide
}

const DARK = '(prefers-color-scheme: dark)'

/** The appearance the app shows: a palette set on <html> wins (Kiln is dark), else the system setting. */
function currentScheme(): 'light' | 'dark' {
  if (typeof document === 'undefined' || typeof window === 'undefined') return 'light'
  const palette = document.documentElement.dataset.palette
  if (palette) return palette === 'kiln' ? 'dark' : 'light'
  return typeof window.matchMedia === 'function' && window.matchMedia(DARK).matches ? 'dark' : 'light'
}

/** Light or dark, kept up to date while the page is open (for the mat under the paper). */
export function useColorScheme(): 'light' | 'dark' {
  const [scheme, setScheme] = useState(currentScheme)
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return
    const q = window.matchMedia(DARK)
    const on = () => setScheme(currentScheme())
    q.addEventListener('change', on)
    const mo = typeof MutationObserver !== 'undefined' ? new MutationObserver(on) : null
    mo?.observe(document.documentElement, { attributes: true, attributeFilter: ['data-palette'] })
    return () => {
      q.removeEventListener('change', on)
      mo?.disconnect()
    }
  }, [])
  return scheme
}
