// Formatting helpers and the categorical palette for syllable types.

// Validated 8-slot categorical palette (dark-surface steps). Types past 8 fall back to a
// neutral grey; every type always carries its letter label, so colour is never the only cue.
export const TYPE_COLORS = ['#60e4c8', '#ffb36b', '#ae99ff', '#f6d464', '#f78eb4', '#9dda75', '#78b4ff', '#ff8585']
export const OTHER_COLOR = '#8b8a84'

export function typeColor(type: number): string {
  return type >= 0 && type < TYPE_COLORS.length ? TYPE_COLORS[type] : OTHER_COLOR
}

export function fmtTime(t: number, precise = false): string {
  if (!Number.isFinite(t)) return '–'
  const m = Math.floor(t / 60)
  const s = t - m * 60
  return precise ? `${m}:${s.toFixed(3).padStart(6, '0')}` : `${m}:${Math.floor(s).toString().padStart(2, '0')}`
}

export function fmtMs(s: number): string {
  return Number.isFinite(s) ? `${Math.round(s * 1000)} ms` : '–'
}

export function fmtKHz(hz: number, digits = 2): string {
  return Number.isFinite(hz) ? `${(hz / 1000).toFixed(digits)} kHz` : '–'
}

export function fmtNum(x: number, digits = 2): string {
  return Number.isFinite(x) ? x.toFixed(digits) : '–'
}

export function fmtPct(x: number): string {
  return Number.isFinite(x) ? `${Math.round(x * 100)}%` : '–'
}

const NOTES = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B']

/** Nearest musical note, e.g. 4186 Hz → "C8". */
export function noteName(hz: number): string {
  if (!Number.isFinite(hz) || hz <= 0) return ''
  const midi = Math.round(69 + 12 * Math.log2(hz / 440))
  return `${NOTES[((midi % 12) + 12) % 12]}${Math.floor(midi / 12) - 1}`
}

/** "Nice" tick step for an axis spanning `range` with about `target` ticks. */
export function niceStep(range: number, target: number): number {
  const raw = range / Math.max(1, target)
  const mag = Math.pow(10, Math.floor(Math.log10(raw)))
  const norm = raw / mag
  const step = norm < 1.5 ? 1 : norm < 3 ? 2 : norm < 7 ? 5 : 10
  return step * mag
}
