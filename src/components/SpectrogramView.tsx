import { useEffect, useMemo, useRef, useState } from 'react'
import { prepareCanvas, useApp, useElementSize, useEngineFrame } from '../state'
import { buildLUT, cssGradient, type ColormapName } from '../lib/colormaps'
import { autoDisplay, renderSpectrogram } from '../lib/specRender'
import { fmtKHz, fmtMs, fmtTime, niceStep, noteName, typeColor } from '../lib/format'
import { exportCanvasPNG } from '../lib/export'
import { DB_MIN, DB_STEP, type Syllable } from '../types'
import { ChartNoAxesCombined, ChevronDown, Maximize, ZoomIn, ZoomOut } from 'lucide-react'

const AXIS_L = 53
const AXIS_B = 26

interface Hover {
  x: number
  y: number
  t: number
  f: number
  db: number
  syl: Syllable | null
}

export function SpectrogramView({ baseName, onZoom }: { baseName: string; onZoom: (factor: number, center?: number) => void }) {
  const app = useApp()
  const { result, view, setView, engine, display, setDisplay, selection, setSelection, selected, selectSyllable, highlightType, displayFHi } = app
  const spec = result.spectrogram
  const [hostRef, size] = useElementSize<HTMLDivElement>()
  const baseRef = useRef<HTMLCanvasElement>(null)
  const overRef = useRef<HTMLCanvasElement>(null)
  const [hover, setHover] = useState<Hover | null>(null)
  const dragRef = useRef<{ x: number; t: number; mode: 'select' | 'pan'; moved: boolean; view0: typeof view } | null>(null)

  const fLo = display.fLo
  const fHi = displayFHi
  const lut = useMemo(() => buildLUT(display.colormap), [display.colormap])
  const auto = useMemo(() => autoDisplay(spec, display.denoise), [spec, display.denoise])
  const disp = useMemo(() => {
    return { denoise: display.denoise, floorDb: display.floorDb ?? auto.floorDb, rangeDb: display.rangeDb ?? auto.rangeDb }
  }, [auto, display.denoise, display.floorDb, display.rangeDb])

  const labelFont = useMemo(() => '600 11px ' + getComputedStyle(document.body).getPropertyValue('--font-mono'), [])
  const plotW = Math.max(1, size.width - AXIS_L)
  const plotH = Math.max(1, size.height - AXIS_B)
  const xOf = (t: number) => AXIS_L + ((t - view.t0) / (view.t1 - view.t0)) * plotW
  const yOf = (f: number) => plotH - ((f - fLo) / (fHi - fLo)) * plotH
  const tOf = (x: number) => view.t0 + ((x - AXIS_L) / plotW) * (view.t1 - view.t0)
  const fOf = (y: number) => fLo + ((plotH - y) / plotH) * (fHi - fLo)

  // ---- Base layer: spectrogram raster + axes ----
  useEffect(() => {
    const c = baseRef.current
    if (!c || size.width === 0) return
    const dpr = window.devicePixelRatio || 1
    const ctx = prepareCanvas(c, size.width, size.height)
    ctx.fillStyle = '#151a22'
    ctx.fillRect(0, 0, size.width, size.height)
    const iw = Math.max(1, Math.round(plotW * dpr))
    const ih = Math.max(1, Math.round(plotH * dpr))
    const img = new ImageData(iw, ih)
    renderSpectrogram(img, spec, view.t0, view.t1, fLo, fHi, lut, disp)
    ctx.putImageData(img, Math.round(AXIS_L * dpr), 0)

    // Frequency axis
    ctx.font = '11px ' + getComputedStyle(document.body).getPropertyValue('--font-mono')
    ctx.fillStyle = '#9eacbf'
    ctx.textAlign = 'right'
    ctx.textBaseline = 'middle'
    const fStep = niceStep(fHi - fLo, Math.max(3, Math.floor(plotH / 45)))
    for (let f = Math.ceil(fLo / fStep) * fStep; f <= fHi; f += fStep) {
      const y = yOf(f)
      if (y < 6 || y > plotH - 2) continue
      ctx.fillRect(AXIS_L - 4, Math.round(y), 4, 1)
      ctx.fillText(`${(f / 1000).toFixed(fStep < 1000 ? 1 : 0)}`, AXIS_L - 7, y)
    }
    ctx.save()
    ctx.translate(10, plotH / 2)
    ctx.rotate(-Math.PI / 2)
    ctx.textAlign = 'center'
    ctx.fillText('kHz', 0, 0)
    ctx.restore()

    // Time axis
    ctx.textAlign = 'center'
    ctx.textBaseline = 'top'
    const span = view.t1 - view.t0
    const tStep = niceStep(span, Math.max(3, Math.floor(plotW / 90)))
    for (let t = Math.ceil(view.t0 / tStep) * tStep; t <= view.t1; t += tStep) {
      const x = xOf(t)
      ctx.fillRect(Math.round(x), plotH, 1, 4)
      const label = tStep >= 1 ? fmtTime(t) : tStep >= 0.01 ? `${t.toFixed(tStep >= 0.1 ? 1 : 2)} s` : `${t.toFixed(3)} s`
      if (x + ctx.measureText(label).width / 2 < size.width) ctx.fillText(label, x, plotH + 8)
    }
  }, [spec, view, size, lut, disp, fLo, fHi])

  // ---- Overlay: syllables, contours, selection, playhead, hover ----
  const lastT = useRef(-1)
  const drawOverlay = (time: number) => {
    lastT.current = time
    const c = overRef.current
    if (!c || size.width === 0) return
    const ctx = prepareCanvas(c, size.width, size.height)
    ctx.clearRect(0, 0, size.width, size.height)
    ctx.save()
    ctx.beginPath()
    ctx.rect(AXIS_L, 0, plotW, plotH)
    ctx.clip()

    const visible = result.syllables.filter(s => s.t1 >= view.t0 && s.t0 <= view.t1)
    const showLabels = display.showLabels && visible.length < 300
    const pxPerSec = plotW / (view.t1 - view.t0)

    if (display.showBoxes) {
      let labelEnd = -Infinity
      for (const s of visible) {
        const dim = highlightType !== null && highlightType !== s.type
        const x0 = xOf(s.t0)
        const x1 = Math.max(x0 + 2, xOf(s.t1))
        const y0 = yOf(s.highFreq)
        const y1 = yOf(s.lowFreq)
        const col = typeColor(s.type)
        ctx.globalAlpha = dim ? 0.25 : 1
        ctx.strokeStyle = col
        ctx.lineWidth = s.index === selected ? 2.5 : 1.25
        ctx.strokeRect(x0 + 0.5, y0 + 0.5, x1 - x0 - 1, y1 - y0 - 1)
        if (showLabels && x1 - x0 > 3) {
          const label = s.label
          ctx.font = labelFont
          const w = ctx.measureText(label).width + 6
          if (x0 < labelEnd) continue
          labelEnd = x0 + w + 1
          const ly = Math.max(0, y0 - 14)
          ctx.fillStyle = col
          ctx.fillRect(x0, ly, w, 13)
          ctx.fillStyle = '#151a22'
          ctx.textBaseline = 'middle'
          ctx.textAlign = 'left'
          ctx.fillText(label, x0 + 3, ly + 7)
        }
      }
      ctx.globalAlpha = 1
    }

    if (display.showContour) {
      const pf = result.features.peakFreq
      ctx.strokeStyle = 'rgba(255,255,255,0.9)'
      ctx.lineWidth = 1.5
      for (const s of visible) {
        if (highlightType !== null && highlightType !== s.type) continue
        ctx.beginPath()
        let prev = NaN
        const step = Math.max(1, Math.floor(1 / (spec.frameDt * pxPerSec)))
        for (let f = s.frame0; f <= s.frame1; f += step) {
          const v = pf[f]
          if (!Number.isFinite(v)) {
            prev = NaN
            continue
          }
          const x = xOf(spec.t0 + f * spec.frameDt)
          const y = yOf(v)
          // Break the line on jumps between simultaneous components instead of drawing vertical spikes
          if (Number.isFinite(prev) && Math.abs(v - prev) / prev < 0.12) ctx.lineTo(x, y)
          else ctx.moveTo(x, y)
          prev = v
        }
        ctx.stroke()
      }
    }

    if (selection) {
      const a = xOf(selection[0])
      const b = xOf(selection[1])
      ctx.fillStyle = 'rgba(100,235,206,0.13)'
      ctx.fillRect(a, 0, b - a, plotH)
      ctx.fillStyle = 'rgba(100,235,206,0.9)'
      ctx.fillRect(a - 0.5, 0, 1, plotH)
      ctx.fillRect(b - 0.5, 0, 1, plotH)
    }

    if (hover) {
      ctx.strokeStyle = 'rgba(255,255,255,0.35)'
      ctx.lineWidth = 1
      ctx.setLineDash([3, 3])
      ctx.beginPath()
      ctx.moveTo(hover.x + 0.5, 0)
      ctx.lineTo(hover.x + 0.5, plotH)
      ctx.moveTo(AXIS_L, hover.y + 0.5)
      ctx.lineTo(AXIS_L + plotW, hover.y + 0.5)
      ctx.stroke()
      ctx.setLineDash([])
    }

    const px = xOf(time)
    if (px >= AXIS_L && px <= AXIS_L + plotW) {
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(px - 0.75, 0, 1.5, plotH)
    }
    ctx.restore()
  }

  useEffect(() => drawOverlay(engine.time))
  useEngineFrame(engine, t => {
    if (t !== lastT.current) drawOverlay(t)
  })

  // PNG export request from the top bar
  useEffect(() => {
    const h = () => baseRef.current && overRef.current && exportCanvasPNG([baseRef.current, overRef.current], baseName)
    window.addEventListener('export-png', h)
    return () => window.removeEventListener('export-png', h)
  }, [baseName])

  // Wheel: vertical = zoom around the cursor, horizontal = pan (non-passive so we can preventDefault)
  const viewRef = useRef(view)
  viewRef.current = view
  useEffect(() => {
    const el = hostRef.current
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      const r = el.getBoundingClientRect()
      setHover(null)
      const v = viewRef.current
      const span = v.t1 - v.t0
      const w = r.width - AXIS_L
      if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) {
        const dt = (e.deltaX / w) * span
        setView({ t0: v.t0 + dt, t1: v.t1 + dt })
      } else {
        const factor = Math.exp(e.deltaY * (e.ctrlKey ? 0.01 : 0.0025))
        const tc = v.t0 + ((e.clientX - r.left - AXIS_L) / w) * span
        onZoom(factor, tc)
      }
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [hostRef, setView, onZoom])

  const local = (e: React.PointerEvent | React.MouseEvent) => {
    const r = overRef.current!.getBoundingClientRect()
    return { x: e.clientX - r.left, y: e.clientY - r.top }
  }

  const hitSyllable = (x: number, y: number): Syllable | null => {
    const t = tOf(x)
    const f = fOf(y)
    const tol = (4 / plotW) * (view.t1 - view.t0)

    for (const s of result.syllables) {
      if (t < s.t0 - tol || t > s.t1 + tol) continue
      const inFreq = f >= s.lowFreq * 0.9 && f <= s.highFreq * 1.1
      if (inFreq) return s
    }
    return null
  }

  const onDown = (e: React.PointerEvent) => {
    const { x } = local(e)
    if (x < AXIS_L || e.button > 1) return
    setHover(null)
    dragRef.current = { x, t: tOf(x), mode: e.altKey || e.button === 1 ? 'pan' : 'select', moved: false, view0: view }
    ;(e.target as HTMLElement).setPointerCapture(e.pointerId)
  }

  const onMove = (e: React.PointerEvent) => {
    const { x, y } = local(e)
    const d = dragRef.current
    if (d) {
      if (Math.abs(x - d.x) > 3) d.moved = true
      if (d.moved && d.mode === 'select') {
        const t = Math.max(0, Math.min(result.duration, tOf(x)))
        if (t === d.t) return
        setSelection([Math.min(d.t, t), Math.max(d.t, t)])
      } else if (d.moved && d.mode === 'pan') {
        const dt = ((x - d.x) / plotW) * (d.view0.t1 - d.view0.t0)
        setView({ t0: d.view0.t0 - dt, t1: d.view0.t1 - dt })
      }
    }
    if (d || e.pointerType === 'touch' || x < AXIS_L || y > plotH) {
      setHover(null)
      return
    }
    const t = tOf(x)
    const f = fOf(y)
    const fi = Math.round((t - spec.t0) / spec.frameDt)
    const bi = Math.round(f / spec.binHz)
    let db = NaN
    if (fi >= 0 && fi < spec.nFrames && bi >= 0 && bi < spec.nBins) db = DB_MIN + spec.data[fi * spec.nBins + bi] * DB_STEP
    setHover({ x, y, t, f, db, syl: hitSyllable(x, y) })
  }

  const onUp = (e: React.PointerEvent) => {
    const d = dragRef.current
    dragRef.current = null
    if (!d || d.moved) return
    const { x, y } = local(e)
    const s = hitSyllable(x, y)
    if (s) selectSyllable(s.index, { reveal: false })
    else {
      selectSyllable(null)
      setSelection(null)
      engine.seek(Math.max(0, tOf(x)))
    }
  }

  const onDouble = (e: React.MouseEvent) => {
    const { x, y } = local(e)
    const s = hitSyllable(x, y)
    if (s) selectSyllable(s.index, { play: true, reveal: false })
  }

  useEffect(() => setHover(null), [result, view, fLo, fHi])

  const setCmap = (c: ColormapName) => setDisplay({ colormap: c })

  return (
    <div className="card spec-card">
      <div className="card-head">
        <ChartNoAxesCombined /><h2>Spectrogram</h2>
        <div className="spacer" />
        <label className="picker palette">
          <i style={{ background: cssGradient(display.colormap) }} />
          <span>{display.colormap === 'grey' ? 'Greyscale' : display.colormap}</span>
          <ChevronDown size={14} />
          <select value={display.colormap} onChange={e => setCmap(e.target.value as ColormapName)} aria-label="Colormap">
            <option value="magma">Magma</option>
            <option value="inferno">Inferno</option>
            <option value="viridis">Viridis</option>
            <option value="grey">Greyscale</option>
            <option value="paper">Paper</option>
          </select>
        </label>
        <div className="divider" />
        <button className="btn icon ghost" onClick={() => onZoom(2)} title="Zoom out (−)" aria-label="Zoom out"><ZoomOut /></button>
        <button className="btn icon ghost" onClick={() => onZoom(0.5)} title="Zoom in (+)" aria-label="Zoom in"><ZoomIn /></button>
        <button className="btn icon ghost" onClick={() => setView({ t0: 0, t1: result.duration })} title="Fit recording (0)" aria-label="Fit"><Maximize /></button>
      </div>
      <div
        ref={hostRef}
        className="canvas-host"
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={() => { dragRef.current = null }}
        onPointerLeave={() => setHover(null)}
        onDoubleClick={onDouble}
      >
        <canvas ref={baseRef} />
        <canvas ref={overRef} />
        {hover && (
          <div
            className="readout"
            style={{
              left: Math.min(hover.x + 14, size.width - 248),
              top: Math.min(hover.y + 14, plotH - (hover.syl ? 96 : 40))
            }}
          >
            <div className="mono">
              {hover.t.toFixed(3)} s · {fmtKHz(hover.f)} <span className="k">{noteName(hover.f)}</span> ·{' '}
              {Number.isFinite(hover.db) ? `${hover.db.toFixed(0)} dB` : ''}
            </div>
            {hover.syl && (
              <div className="mono" style={{ marginTop: 4 }}>
                <span className="sw" style={{ background: typeColor(hover.syl.type) }} />
                <b>{hover.syl.label}</b> #{hover.syl.index + 1} · {fmtMs(hover.syl.duration)} · {hover.syl.shape}
                <br />
                <span className="k">peak</span> {fmtKHz(hover.syl.peakFreq)} <span className="k">range</span> {(hover.syl.lowFreq / 1000).toFixed(1)}–
                {(hover.syl.highFreq / 1000).toFixed(1)} kHz
                <br />
                <span className="k">entropy</span> {hover.syl.meanEntropy.toFixed(2)} <span className="k">FM</span> {hover.syl.meanFM.toFixed(0)}°{' '}
                <span className="k">SNR</span> {hover.syl.snr.toFixed(0)} dB
              </div>
            )}
          </div>
        )}
      </div>
      <div className="layers">
        <label><input type="checkbox" checked={display.showBoxes} onChange={() => setDisplay({ showBoxes: !display.showBoxes })} />Syllables</label>
        <label><input type="checkbox" checked={display.showContour} onChange={() => setDisplay({ showContour: !display.showContour })} />Pitch contour</label>
        <label><input type="checkbox" checked={display.denoise} onChange={() => setDisplay({ denoise: !display.denoise, floorDb: null, rangeDb: null })} />Denoise</label>
        <span>Drag to select · Scroll to zoom</span>
      </div>
    </div>
  )
}
