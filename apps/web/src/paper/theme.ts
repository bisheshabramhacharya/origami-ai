import type { PaperWeight } from '@origami/core'
import type { PaperTheme } from './draw'

/** Moss, the brand's default palette: moss-green paper, white back, a stone cutting mat. */
export const MOSS: PaperTheme = {
  front: '#4F5E3A',
  back: '#EEEAE0',
  mat: '#A39D8F',
  matLine: '255,255,255',
  gridFine: 0.05,
  gridStrong: 0.17,
  ink: '#1E1D1A',
  halo: '#F4F1E9',
  glow: '#F4EDC9',
}

/** The mat in the dark appearance: warm charcoal with a faint grid, so the paper is the brightest thing. */
const DARK_MAT: Pick<PaperTheme, 'mat' | 'matLine' | 'gridFine' | 'gridStrong'> = {
  mat: '#34302B',
  matLine: '236,230,218',
  gridFine: 0.035,
  gridStrong: 0.08,
}

/**
 * Plain white paper (printer, copy, card): white on both sides, the back a touch warmer so layers
 * still part. On white, the moving flap takes a warm ochre tint, and edges and the shadow under each
 * layer are a little stronger, so stacked paper stays readable.
 */
const WHITE: Pick<PaperTheme, 'front' | 'back' | 'glow' | 'edge' | 'layerShade'> = {
  front: '#F4F2EC',
  back: '#ECE6D8',
  glow: '#D8B76A',
  edge: 0.74,
  layerShade: 0.22,
}

/** Kraft paper: brown on both sides. */
const KRAFT: Pick<PaperTheme, 'front' | 'back' | 'glow'> = {
  front: '#B08A5B',
  back: '#A47F52',
  glow: '#F1DDB0',
}

export type ColorScheme = 'light' | 'dark'

/** The paper as the Model asks for it (coloured origami paper, plain white or kraft), on the mat of the appearance. */
export function paperTheme(weight?: PaperWeight, scheme: ColorScheme = 'light'): PaperTheme {
  const paper = weight === 'printer' || weight === 'copy' || weight === 'cardstock' ? WHITE : weight === 'kraft' ? KRAFT : {}
  return { ...MOSS, ...paper, ...(scheme === 'dark' ? DARK_MAT : {}) }
}
