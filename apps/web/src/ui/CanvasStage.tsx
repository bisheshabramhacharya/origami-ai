import { useEffect, useRef } from 'react'
import { paperFor } from '../paper/engine'
import { Player } from '../paper/player'
import { paperTheme } from '../paper/theme'
import { useColorScheme, useReducedMotion } from './hooks'
import type { StageProps } from './render'

let fibre: Promise<HTMLImageElement | null> | null = null

function loadFibre(href: string): Promise<HTMLImageElement | null> {
  fibre ??= new Promise((resolve) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => resolve(null)
    img.src = href
  })
  return fibre
}

/** The live stage: the paper on a canvas, played by the Player. */
export function CanvasStage({ course, step, finished, playerRef, events, inset, texHref }: StageProps & { texHref?: string }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const player = useRef<Player | null>(null)
  const latest = useRef({ events, inset })
  latest.current = { events, inset }
  const reduced = useReducedMotion()
  const scheme = useColorScheme()
  const paper = paperFor(course.model)
  const theme = paperTheme(course.model.paper.weight, scheme)
  const themeRef = useRef(theme)
  themeRef.current = theme

  useEffect(() => {
    const el = canvas.current
    if (!el || !paper) return
    const p = new Player(
      paper,
      el,
      themeRef.current,
      {
        onMotion: (m) => latest.current.events?.onMotion?.(m),
        onPlay: (v) => latest.current.events?.onPlay?.(v),
        onStepEnd: () => latest.current.events?.onStepEnd?.(),
        onFrame: (v) => latest.current.events?.onFrame?.(v),
        inset: (w, h) => latest.current.inset?.(w, h) ?? { top: 0, right: 0, bottom: 0, left: 0 },
      },
      { reducedMotion: reduced, finished },
    )
    player.current = p
    if (playerRef) playerRef.current = p
    if (!finished) p.start(step, { play: true })
    else if (course.end >= paper.count - 1) p.start(paper.finishedIndex, { play: false })
    else p.showEnd(course.end)
    if (texHref) {
      loadFibre(texHref).then((img) => {
        if (!img || player.current !== p) return
        try {
          p.pattern = el.getContext('2d')!.createPattern(img, 'repeat')
        } catch {
          // No pattern: plain paper.
        }
      })
    }
    return () => {
      p.destroy()
      if (playerRef?.current === p) playerRef.current = null
      player.current = null
    }
    // A new player only for a new model or a change in motion settings; steps move the same player.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paper, finished, reduced])

  useEffect(() => {
    player.current?.setTheme(paperTheme(course.model.paper.weight, scheme))
  }, [course.model, scheme])

  useEffect(() => {
    const p = player.current
    if (!p || finished) return
    if (p.si !== step) p.goStep(step, { play: true })
  }, [step, finished])

  if (!paper) return null
  return <canvas ref={canvas} className="stage-canvas" aria-hidden="true" />
}
