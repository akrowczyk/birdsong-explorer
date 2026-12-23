import { useEffect, useMemo, useRef } from 'react'
import { prepareCanvas, useApp, useElementSize, useEngineFrame } from '../state'
import { typeColor, niceStep, fmtTime } from '../lib/format'

const BUCKETS = 4000

/** Whole-file waveform with syllable ticks and a draggable view window. */
export function Overview() {
  const { audio, result, view, setView, engine, selection, setSelection, highlightType } = useApp()
  const [hostRef, size] = useElementSize<HTMLDivElement>()
  const baseRef = useRef<HTMLCanvasElement>(null)
  const overRef = useRef<HTMLCanvasElement>(null)
  const dragRef = useRef<{ grab: number; x: number; moved: boolean; zoomFrom: number | null } | null>(null)
  const duration = audio.duration

  const peaks = useMemo(() => {
    const n = audio.length
    const min = new Float32Array(BUCKETS)
    const max = new Float32Array(BUCKETS)
    const chans = Array.from({ length: audio.numberOfChannels }, (_, c) => audio.getChannelData(c))
    for (let b = 0; b < BUCKETS; b++) {
      const a = Math.floor((b * n) / BUCKETS)
      const e = Math.floor(((b + 1) * n) / BUCKETS)
      let lo = 0
      let hi = 0
      for (let i = a; i < e; i++) {
        let v = 0
        for (const ch of chans) v += ch[i]
        v /= chans.length
        if (v < lo) lo = v
        if (v > hi) hi = v
      }
      min[b] = lo
      max[b] = hi
    }
    let peak = 1e-6
    for (let b = 0; b < BUCKETS; b++) peak = Math.max(peak, -min[b], max[b])
    return { min, max, peak }
  }, [audio])

  useEffect(() => {
    const c = baseRef.current
    if (!c || size.width === 0) return
    const ctx = prepareCanvas(c, size.width, size.height)
    const { width: W, height: H } = size
    ctx.clearRect(0, 0, W, H)
    const mid = (H - 22) / 2
    const step = niceStep(duration, Math.max(2, Math.floor(W / 80)))
    ctx.font = '11px ' + getComputedStyle(document.body).getPropertyValue('--font-mono')
    ctx.textAlign = 'center'
    for (let t = 0; t < duration; t += step) {
      const x = Math.round(t * W / duration)
      ctx.fillStyle = '#27303b'
      ctx.fillRect(x, 0, 1, H - 17)
      ctx.fillStyle = '#95a3b6'
      const label = step >= 1 ? fmtTime(t) : t.toFixed(step >= 0.1 ? 1 : 2) + 's'
      const half = ctx.measureText(label).width / 2
      if (x + half <= W) ctx.fillText(label, Math.max(half, x), H - 2)
    }
    ctx.fillStyle = '#315954'
    ctx.fillRect(0, mid, W, 1)
    ctx.fillStyle = '#5bdfc8'
    for (let x = 0; x < W; x++) {
      const a = Math.floor((x / W) * BUCKETS)
      const b = Math.max(a + 1, Math.floor(((x + 1) / W) * BUCKETS))
      let lo = 0
      let hi = 0
      for (let i = a; i < b; i++) {
        lo = Math.min(lo, peaks.min[i])
        hi = Math.max(hi, peaks.max[i])
      }
      const y0 = mid - Math.pow(hi / peaks.peak, 0.82) * mid * 0.95
      const y1 = mid + Math.pow(-lo / peaks.peak, 0.82) * mid * 0.95
      ctx.fillRect(x, y0, 1, Math.max(1, y1 - y0))
    }
    // Syllable ticks along the bottom
    if (highlightType !== null) for (const s of result.syllables) {
      const x0 = (s.t0 / duration) * W
      const x1 = Math.max(x0 + 1.5, (s.t1 / duration) * W)
      ctx.globalAlpha = highlightType === s.type ? 1 : 0.2
      ctx.fillStyle = typeColor(s.type)
      ctx.fillRect(x0, H - 24, x1 - x0, 3)
    }
    ctx.globalAlpha = 1
  }, [peaks, size, result, duration, highlightType])

  const lastT = useRef(-1)
  const drawOverlay = (t: number) => {
    lastT.current = t
    const c = overRef.current
    if (!c || size.width === 0) return
    const ctx = prepareCanvas(c, size.width, size.height)
    const W = size.width
    const H = size.height - 19
    ctx.clearRect(0, 0, W, size.height)
    const x0 = (view.t0 / duration) * W
    const x1 = (view.t1 / duration) * W
    ctx.fillStyle = 'rgba(0,0,0,0.45)'
    ctx.fillRect(0, 0, x0, H)
    ctx.fillRect(x1, 0, W - x1, H)
    ctx.strokeStyle = 'rgba(92,232,202,0.9)'
    ctx.lineWidth = 1.5
    if (x1 - x0 < W - 0.1) ctx.strokeRect(x0 + 0.75, 0.75, Math.max(2, x1 - x0 - 1.5), H - 1.5)
    if (selection) {
      ctx.fillStyle = 'rgba(92,232,202,0.25)'
      const sa = (selection[0] / duration) * W
      ctx.fillRect(sa, 0, Math.max(1, ((selection[1] - selection[0]) / duration) * W), H)
    }
    const px = (t / duration) * W
    ctx.fillStyle = '#fff'
    ctx.fillRect(px - 0.5, 0, 1.5, H)
    ctx.beginPath()
    ctx.moveTo(px - 5, 0)
    ctx.lineTo(px + 5, 0)
    ctx.lineTo(px, 7)
    ctx.fill()
  }

  useEffect(() => drawOverlay(engine.time))
  useEngineFrame(engine, t => {
    if (t !== lastT.current) drawOverlay(t)
  })

  const timeAt = (clientX: number) => {
    const r = overRef.current!.getBoundingClientRect()
    return Math.max(0, Math.min(1, (clientX - r.left) / r.width)) * duration
  }

  const onDown = (e: React.PointerEvent) => {
    const t = timeAt(e.clientX)
    const span = view.t1 - view.t0
    const grab = t >= view.t0 && t <= view.t1 ? t - view.t0 : span / 2
    dragRef.current = { grab, x: e.clientX, moved: false, zoomFrom: span >= duration ? t : null }
    ;(e.target as HTMLElement).setPointerCapture(e.pointerId)
  }
  const onMove = (e: React.PointerEvent) => {
    if (!dragRef.current || (!dragRef.current.moved && Math.abs(dragRef.current.x - e.clientX) < 3)) return
    dragRef.current.moved = true
    const t = timeAt(e.clientX)
    const span = view.t1 - view.t0
    const { zoomFrom, grab } = dragRef.current
    if (zoomFrom !== null) setView({ t0: Math.min(t, zoomFrom), t1: Math.max(t, zoomFrom) })
    else setView({ t0: t - grab, t1: t - grab + span })
  }

  return (
    <div
      ref={hostRef}
      className="canvas-host"
      style={{ cursor: view.t1 - view.t0 < duration ? 'grab' : 'pointer' }}
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerCancel={() => (dragRef.current = null)}
      onPointerUp={e => {
        const d = dragRef.current
        dragRef.current = null
        if (!d || d.moved) return
        const t = timeAt(e.clientX)
        if (selection) setSelection(null)
        engine.seek(t)
        const half = (view.t1 - view.t0) / 2
        if (t < view.t0 || t > view.t1) setView({ t0: t - half, t1: t + half })
      }}
      onDoubleClick={() => setView({ t0: 0, t1: duration })}
      title={view.t1 - view.t0 < duration ? 'Click to seek · drag to pan · double-click to fit' : 'Click to seek · drag to zoom'}
    >
      <canvas ref={baseRef} />
      <canvas ref={overRef} />
    </div>
  )
}
