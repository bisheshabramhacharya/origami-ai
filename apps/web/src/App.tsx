import type { BuildBrief } from '@origami/core'
import { useCallback, useEffect, useRef, useState } from 'react'
import { courseById } from './lib/content'
import { getHealth, refineBrief } from './lib/api'
import { type Progress, loadProgress, saveProgress } from './lib/progress'
import { type Route, href, parseRoute } from './lib/route'
import { DoneScreen } from './screens/DoneScreen'
import { FoldScreen } from './screens/FoldScreen'
import { LibraryScreen } from './screens/LibraryScreen'
import { PrepareScreen } from './screens/PrepareScreen'

function currentRoute(): Route {
  return parseRoute(typeof window === 'undefined' ? '' : window.location.hash)
}

export function App() {
  const [route, setRoute] = useState<Route>(currentRoute)
  const [progress, setProgress] = useState<Progress>(loadProgress)
  const [aiReady, setAiReady] = useState(false)
  const started = useRef<Record<string, number>>({})
  const [minutes, setMinutes] = useState<number | undefined>()
  const lastSearch = useRef<string | null>(null)

  useEffect(() => {
    const on = () => setRoute(currentRoute())
    window.addEventListener('hashchange', on)
    return () => window.removeEventListener('hashchange', on)
  }, [])

  // An AI model can read requests more closely when the server has one. Without it, everything still works.
  useEffect(() => {
    let live = true
    getHealth().then((h) => {
      if (live) setAiReady(h?.llm === 'anthropic')
    })
    return () => {
      live = false
    }
  }, [])

  // Remember where the learner is, per course, and how long a fold took.
  useEffect(() => {
    if (route.screen === 'fold') {
      const course = courseById(route.course)
      if (!course) return
      started.current[course.id] ??= Date.now()
      setProgress((p) => {
        const next = { ...p, [course.id]: { step: Math.min(route.step, course.end), at: Date.now() } }
        saveProgress(next)
        return next
      })
    } else if (route.screen === 'done') {
      const t = started.current[route.course]
      setMinutes(t ? Math.max(1, Math.round((Date.now() - t) / 60000)) : undefined)
      delete started.current[route.course]
      setProgress((p) => {
        const rest = { ...p }
        delete rest[route.course]
        saveProgress(rest)
        return rest
      })
    } else if (route.screen === 'library') lastSearch.current = route.query ?? null
  }, [route])

  // A new screen starts at the top, with focus on its title for screen readers.
  const screenKey = route.screen === 'fold' ? `fold:${route.course}` : JSON.stringify(route)
  useEffect(() => {
    window.scrollTo?.(0, 0)
    document.querySelector<HTMLElement>('main h1')?.focus({ preventScroll: true })
  }, [screenKey])

  const navigate = useCallback((to: string) => {
    window.location.hash = to
  }, [])

  const refine = useCallback(async (text: string): Promise<BuildBrief | null> => {
    const r = await refineBrief(text)
    return r?.enriched ? r.brief : null
  }, [])

  const onSearch = useCallback((q: string | null) => navigate(q ? href.search(q) : href.library()), [navigate])
  const library = <LibraryScreen progress={progress} query={route.screen === 'library' ? route.query : undefined} onSearch={onSearch} refine={aiReady ? refine : undefined} />

  if (route.screen === 'prepare') {
    const course = courseById(route.course)
    if (!course) return library
    return <PrepareScreen course={course} back={lastSearch.current ? href.search(lastSearch.current) : href.library()} />
  }
  if (route.screen === 'fold') {
    const course = courseById(route.course)
    if (!course) return library
    return <FoldScreen key={course.id} course={course} step={Math.min(route.step, course.end)} navigate={navigate} />
  }
  if (route.screen === 'done') {
    const course = courseById(route.course)
    if (!course) return library
    return <DoneScreen course={course} minutes={minutes} />
  }
  return library
}
