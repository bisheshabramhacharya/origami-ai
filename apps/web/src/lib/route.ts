// The address of each screen, in the hash so the app works from any static host.
export type Route =
  | { screen: 'library'; query?: string }
  | { screen: 'prepare'; course: string }
  | { screen: 'fold'; course: string; step: number }
  | { screen: 'done'; course: string }

export function parseRoute(hash: string): Route {
  const [screen, course, a] = hash.replace(/^#\/?/, '').split('/')
  if (screen === 'prepare' && course) return { screen: 'prepare', course: decodeURIComponent(course) }
  if (screen === 'fold' && course) return { screen: 'fold', course: decodeURIComponent(course), step: Math.max(0, parseInt(a ?? '0', 10) || 0) }
  if (screen === 'done' && course) return { screen: 'done', course: decodeURIComponent(course) }
  if (screen === 'search' && course) return { screen: 'library', query: decodeURIComponent(course) }
  return { screen: 'library' }
}

export const href = {
  library: () => '#/',
  search: (q: string) => `#/search/${encodeURIComponent(q)}`,
  prepare: (id: string) => `#/prepare/${encodeURIComponent(id)}`,
  fold: (id: string, step: number) => `#/fold/${encodeURIComponent(id)}/${step}`,
  done: (id: string) => `#/done/${encodeURIComponent(id)}`,
}
