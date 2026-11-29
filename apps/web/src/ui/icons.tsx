// One icon family: 24 px grid, 1.75 px strokes, round joins.
import type { ReactNode } from 'react'

function Icon({ children, size = 24, strokeWidth = 1.75 }: { children: ReactNode; size?: number; strokeWidth?: number }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {children}
    </svg>
  )
}

type P = { size?: number }

export const IconBack = (p: P) => (
  <Icon {...p}>
    <path d="M15 5l-7 7 7 7" />
  </Icon>
)
export const IconNext = (p: P) => (
  <Icon {...p}>
    <path d="M9 5l7 7-7 7" />
  </Icon>
)
export const IconClose = (p: P) => (
  <Icon {...p}>
    <path d="M6 6l12 12M18 6L6 18" />
  </Icon>
)
export const IconPlay = (p: P) => (
  <Icon {...p}>
    <path d="M8 5.5v13l10.5-6.5z" fill="currentColor" stroke="none" />
  </Icon>
)
export const IconPause = (p: P) => (
  <Icon {...p} strokeWidth={2.6}>
    <path d="M8.5 5.5v13M15.5 5.5v13" />
  </Icon>
)
export const IconReplay = (p: P) => (
  <Icon {...p}>
    <path d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3" />
    <path d="M4.5 4.5v4h4" />
  </Icon>
)
export const IconCheck = (p: P) => (
  <Icon {...p}>
    <path d="M5 12.5l4.5 4.5L19 7.5" />
  </Icon>
)
export const IconPaper = (p: P) => (
  <Icon {...p}>
    <path d="M5 5h14v14H5z" />
    <path d="M5 5l14 14" strokeDasharray="2.2 2.4" />
  </Icon>
)
export const IconSheet = (p: P) => (
  <Icon {...p}>
    <path d="M7 3.5h10v17H7z" />
    <path d="M12 3.5v17" strokeDasharray="2.2 2.4" />
  </Icon>
)
export const IconTable = (p: P) => (
  <Icon {...p}>
    <path d="M3.5 9.5h17M6 9.5v9M18 9.5v9" />
    <path d="M8.5 9.5l1.5-4h4l1.5 4" />
  </Icon>
)
export const IconNail = (p: P) => (
  <Icon {...p}>
    <path d="M5 18.5h14" />
    <path d="M8 15c2.5-5 5.5-8 9-9.5-1 3.5-3.5 6.5-8 9.5" />
  </Icon>
)
export const IconTime = (p: P) => (
  <Icon {...p}>
    <circle cx="12" cy="12" r="7.5" />
    <path d="M12 8v4.5l3 2" />
  </Icon>
)
export const IconScissors = (p: P) => (
  <Icon {...p}>
    <circle cx="6.5" cy="17" r="2.5" />
    <circle cx="17.5" cy="17" r="2.5" />
    <path d="M8.4 15.3L18 4.5M15.6 15.3L6 4.5" />
  </Icon>
)
export const IconGlue = (p: P) => (
  <Icon {...p}>
    <path d="M8 10h8v10H8z" />
    <path d="M9.5 10V6.5h5V10M11 6.5V4h2v2.5" />
  </Icon>
)
export const IconSearch = (p: P) => (
  <Icon {...p}>
    <circle cx="11" cy="11" r="6.5" />
    <path d="M20 20l-4.2-4.2" />
  </Icon>
)
export const IconArrowUp = (p: P) => (
  <Icon {...p} strokeWidth={2}>
    <path d="M12 19V5M6 11l6-6 6 6" />
  </Icon>
)
export const IconHelp = (p: P) => (
  <Icon {...p}>
    <circle cx="12" cy="12" r="8.5" />
    <path d="M9.6 9.4a2.5 2.5 0 0 1 4.8.9c0 1.7-2.4 2.1-2.4 3.7" />
    <circle cx="12" cy="17" r="0.6" fill="currentColor" />
  </Icon>
)
export const IconChevron = (p: P) => (
  <Icon {...p}>
    <path d="M10 7l5 5-5 5" />
  </Icon>
)

// Fold symbols, drawn like the marks on the paper.
export const IconValley = (p: P) => (
  <Icon {...p}>
    <path d="M3 17.5h18" strokeDasharray="3 2.4" />
    <path d="M6 13.5c2.5-6 9.5-7 12-1.5" />
    <path d="M15.2 12.8l3 .1.2-3" />
  </Icon>
)
export const IconMountain = (p: P) => (
  <Icon {...p}>
    <path d="M3 13h4.2M9 13h.01M11 13h4.2M17 13h.01M19 13h2" />
    <path d="M6 10.5c2.5-5.5 9.5-6.5 12-1.5" />
    <path d="M18.4 10.2c.6 2.6.1 5.6-2.4 7.6" strokeDasharray="2 2" />
    <path d="M15.6 18.6l.6-3.4" />
  </Icon>
)
export const IconTurn = (p: P) => (
  <Icon {...p}>
    <path d="M6.5 15.5c-3-4.5 1-10 6.5-9 4 .7 5.8 4.4 4.5 7.8" />
    <path d="M15 12.2l2.7 2 1.6-3" />
    <path d="M8 19h8" />
  </Icon>
)
export const IconRotate = (p: P) => (
  <Icon {...p}>
    <path d="M19 12a7 7 0 1 1-2.1-5" />
    <path d="M17.3 3.5v3.7H13.6" />
  </Icon>
)
export const IconLook = (p: P) => (
  <Icon {...p}>
    <path d="M2.5 12s3.5-6 9.5-6 9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6z" />
    <circle cx="12" cy="12" r="2.6" />
  </Icon>
)

/** Shape by hand: an open hand, so the chip never reads as "done". */
export const IconHand = (p: P) => (
  <Icon {...p}>
    <path d="M8 12.5V6.2a1.4 1.4 0 0 1 2.8 0V11" />
    <path d="M10.8 10.5V4.9a1.4 1.4 0 0 1 2.8 0v5.6" />
    <path d="M13.6 10.5V6.1a1.4 1.4 0 0 1 2.8 0v5.4" />
    <path d="M16.4 11.2V8.6a1.4 1.4 0 0 1 2.8 0v5.1a6.8 6.8 0 0 1-6.8 6.8h-.9a6 6 0 0 1-4.6-2.2l-2.7-3.4a1.45 1.45 0 0 1 2.2-1.9L8 14.6" />
  </Icon>
)

export const FOLD_ICON = {
  valley: IconValley,
  mountain: IconMountain,
  turn: IconTurn,
  rotate: IconRotate,
  still: IconLook,
  done: IconHand,
} as const
