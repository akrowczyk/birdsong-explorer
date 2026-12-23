import { useEffect, useMemo, useRef } from 'react'
import { useApp } from '../state'
import { buildLUT } from '../lib/colormaps'
import { renderSpectrogram } from '../lib/specRender'
import type { Syllable } from '../types'

/** Small noise-reduced spectrogram of one syllable. Click selects and plays it. */
export function SyllableThumb({ syl, fLo, fHi, height = 56, pxPerSec = 360 }: { syl: Syllable; fLo: number; fHi: number; height?: number; pxPerSec?: number }) {
  const { result, display, selectSyllable, selected } = useApp()
  const ref = useRef<HTMLCanvasElement>(null)
  const lut = useMemo(() => buildLUT(display.colormap), [display.colormap])
  const pad = 0.012
  const width = Math.max(24, Math.min(160, Math.round((syl.duration + 2 * pad) * pxPerSec)))

  useEffect(() => {
    const c = ref.current
    if (!c) return
    const dpr = window.devicePixelRatio || 1
    c.width = Math.round(width * dpr)
    c.height = Math.round(height * dpr)
    const img = new ImageData(c.width, c.height)
    renderSpectrogram(img, result.spectrogram, syl.t0 - pad, syl.t1 + pad, fLo, fHi, lut, { denoise: true, floorDb: 2, rangeDb: 45 })
    c.getContext('2d')!.putImageData(img, 0, 0)
  }, [result, syl, fLo, fHi, lut, width, height])

  return (
    <canvas
      ref={ref}
      className={`thumb ${selected === syl.index ? 'sel' : ''}`}
      style={{ width, height }}
      title={`#${syl.index + 1} · ${Math.round(syl.duration * 1000)} ms · click to play`}
      onClick={() => selectSyllable(syl.index, { play: true })}
    />
  )
}
