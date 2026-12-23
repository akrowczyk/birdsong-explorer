import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { AudioEngine } from './audio/engine'
import type { AnalysisResult } from './types'
import type { ColormapName } from './lib/colormaps'

export interface ViewWindow {
  t0: number
  t1: number
}

export interface DisplaySettings {
  colormap: ColormapName
  denoise: boolean
  /** null = automatic contrast */
  floorDb: number | null
  rangeDb: number | null
  fLo: number
  /** null = follow the analysis band */
  fHi: number | null
  showBoxes: boolean
  showContour: boolean
  showLabels: boolean
  follow: boolean
}

export const DEFAULT_DISPLAY: DisplaySettings = {
  colormap: 'magma',
  denoise: false,
  floorDb: null,
  rangeDb: null,
  fLo: 0,
  fHi: null,
  showBoxes: false,
  showContour: false,
  showLabels: true,
  follow: true
}

export interface AppContextValue {
  engine: AudioEngine
  result: AnalysisResult
  audio: AudioBuffer
  view: ViewWindow
  setView: (v: ViewWindow) => void
  selection: [number, number] | null
  setSelection: (s: [number, number] | null) => void
  selected: number | null
  selectSyllable: (i: number | null, opts?: { play?: boolean; reveal?: boolean }) => void
  highlightType: number | null
  setHighlightType: (t: number | null) => void
  display: DisplaySettings
  setDisplay: (patch: Partial<DisplaySettings>) => void
  playRegion: (a: number, b: number) => void
  displayFHi: number
}

export const AppContext = createContext<AppContextValue | null>(null)

export function useApp(): AppContextValue {
  const v = useContext(AppContext)
  if (!v) throw new Error('useApp outside provider')
  return v
}

/** Observed CSS size of an element. */
export function useElementSize<T extends HTMLElement>(): [React.RefObject<T>, { width: number; height: number }] {
  const ref = useRef<T>(null)
  const [size, setSize] = useState({ width: 0, height: 0 })
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver(entries => {
      const r = entries[0].contentRect
      setSize(s => (s.width === Math.round(r.width) && s.height === Math.round(r.height) ? s : { width: Math.round(r.width), height: Math.round(r.height) }))
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  return [ref, size]
}

/** Size a canvas's backing store to its CSS box × devicePixelRatio; returns the 2D context scaled to CSS px. */
export function prepareCanvas(canvas: HTMLCanvasElement, width: number, height: number): CanvasRenderingContext2D {
  const dpr = window.devicePixelRatio || 1
  const w = Math.max(1, Math.round(width * dpr))
  const h = Math.max(1, Math.round(height * dpr))
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w
    canvas.height = h
  }
  const ctx = canvas.getContext('2d')!
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  return ctx
}

/** Subscribe to the engine's animation ticker. The callback is kept fresh without resubscribing. */
export function useEngineFrame(engine: AudioEngine, cb: (time: number, playing: boolean) => void) {
  const ref = useRef(cb)
  ref.current = cb
  useEffect(() => engine.onFrame((t, p) => ref.current(t, p)), [engine])
}

/** Re-render when engine state (play/pause/rate/loop) changes. */
export function useEngineState(engine: AudioEngine) {
  const [, force] = useState(0)
  useEffect(() => engine.onState(() => force(x => x + 1)), [engine])
}
