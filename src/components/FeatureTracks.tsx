import { useEffect, useMemo, useRef, useState } from 'react'
import { prepareCanvas, useApp, useElementSize, useEngineFrame } from '../state'
import type { FrameFeatures } from '../types'
import { percentile } from '../dsp/spectral'
import { ChartSpline, SlidersHorizontal } from 'lucide-react'
import { Menu } from './Controls'

const AXIS_L = 53
const TRACK_H = 57
const colors = ['#62dfc9', '#f9af69', '#ac9bfe', '#72b7f7', '#ee90bf', '#9de895', '#e7d577', '#efa1a1', '#84c5d7']

export type TrackKey = Exclude<keyof FrameFeatures, 'syllable'>

interface TrackDef {
  key: TrackKey
  label: string
  unit: string
  help: string
  fmt: (v: number) => string
}

const TRACKS: TrackDef[] = [
  { key: 'envelope', label: 'Envelope', unit: 'dB', help: 'Detection envelope: dB above the per-frequency noise floor. Dashed lines = onset / offset thresholds.', fmt: v => v.toFixed(1) },
  { key: 'peakFreq', label: 'Peak freq', unit: 'kHz', help: 'Frequency of the strongest noise-subtracted component.', fmt: v => (v / 1000).toFixed(2) },
  { key: 'entropy', label: 'Entropy', unit: '', help: 'Spectral flatness on a log scale: 0 = white noise, strongly negative = pure tone.', fmt: v => v.toFixed(2) },
  { key: 'fm', label: 'FM', unit: '°', help: 'Angle of spectral derivatives: 0° = flat tone, 90° = steep sweep or click.', fmt: v => v.toFixed(0) },
  { key: 'goodness', label: 'Goodness', unit: '', help: 'Cepstral peak: high for harmonic stacks, low for pure whistles or noise.', fmt: v => v.toFixed(3) },
  { key: 'am', label: 'AM', unit: 'dB/ms', help: 'Rate of change of band power.', fmt: v => v.toFixed(2) },
  { key: 'amplitude', label: 'Amplitude', unit: 'dBFS', help: 'Total power in the analysis band.', fmt: v => v.toFixed(1) },
  { key: 'meanFreq', label: 'Mean freq', unit: 'kHz', help: 'Spectral centroid of the analysis band.', fmt: v => (v / 1000).toFixed(2) },
  { key: 'bandwidth', label: 'Bandwidth', unit: 'kHz', help: 'Spectral spread around the centroid.', fmt: v => (v / 1000).toFixed(2) }
]

export function FeatureTracks({ shown, setShown }: {
  shown: TrackKey[]
  setShown: React.Dispatch<React.SetStateAction<TrackKey[]>>
}) {
  const { result, view, engine, selection, setSelection } = useApp()
  const [hostRef, size] = useElementSize<HTMLDivElement>()
  const baseRef = useRef<HTMLCanvasElement>(null)
  const overRef = useRef<HTMLCanvasElement>(null)
  const [hoverX, setHoverX] = useState<number | null>(null)
  const { features, spectrogram: spec, summary } = result

  const tracks = TRACKS.filter(t => shown.includes(t.key))
  const height = tracks.length * TRACK_H

  const ranges = useMemo(() => {
    const out: Record<string, [number, number]> = {}
    for (const t of TRACKS) {
      const arr = features[t.key]
      if (t.key === 'fm') out[t.key] = [0, 90]
      else if (t.key === 'entropy') out[t.key] = [percentile(arr, 1), 0]
      else if (t.key === 'envelope') out[t.key] = [0, Math.max(summary.onsetThreshold + 5, percentile(arr, 99.5))]
      else if (t.key === 'am') {
        const m = Math.max(Math.abs(percentile(arr, 2)), Math.abs(percentile(arr, 98)))
        out[t.key] = [-m, m]
      } else if (t.key === 'peakFreq' || t.key === 'meanFreq') out[t.key] = [result.settings.minFreq, result.settings.maxFreq]
      else out[t.key] = [percentile(arr, 1), percentile(arr, 99.5)]
    }
    return out
  }, [features, summary, result.settings])

  const plotW = Math.max(1, size.width - AXIS_L)
  const tOf = (x: number) => view.t0 + ((x - AXIS_L) / plotW) * (view.t1 - view.t0)
  const xOf = (t: number) => AXIS_L + ((t - view.t0) / (view.t1 - view.t0)) * plotW

  useEffect(() => {
    const c = baseRef.current
    if (!c || size.width === 0) return
    const ctx = prepareCanvas(c, size.width, height)
    ctx.clearRect(0, 0, size.width, height)
    const font = getComputedStyle(document.body).getPropertyValue('--font-mono')
    const syl = features.syllable

    tracks.forEach((tr, i) => {
      const y0 = i * TRACK_H
      const h = TRACK_H - 8
      const top = y0 + 4
      const [lo, hi] = ranges[tr.key]
      const yOf = (v: number) => top + h - ((v - lo) / (hi - lo || 1)) * h
      const arr = features[tr.key]

      ctx.fillStyle = '#11161e'
      ctx.fillRect(AXIS_L, y0, plotW, TRACK_H)
      ctx.fillStyle = '#2a2d35'
      ctx.fillRect(AXIS_L, y0 + TRACK_H - 1, plotW, 1)

      // Gutter ticks
      ctx.font = '9.5px ' + font
      ctx.fillStyle = '#98a8ba'
      ctx.textAlign = 'right'
      ctx.textBaseline = 'top'
      ctx.fillText(tr.fmt(hi), AXIS_L - 5, top - 1)
      ctx.textBaseline = 'bottom'
      ctx.fillText(tr.fmt(lo), AXIS_L - 5, top + h + 1)

      if (tr.key === 'envelope') {
        ctx.strokeStyle = 'rgba(155,186,202,0.45)'
        ctx.setLineDash([4, 3])
        ctx.lineWidth = 1
        for (const th of [summary.onsetThreshold, summary.offsetThreshold]) {
          const y = Math.round(yOf(th)) + 0.5
          ctx.beginPath()
          ctx.moveTo(AXIS_L, y)
          ctx.lineTo(AXIS_L + plotW, y)
          ctx.stroke()
        }
        ctx.setLineDash([])
      }
      if (tr.key === 'am') {
        ctx.fillStyle = '#2a2d35'
        ctx.fillRect(AXIS_L, Math.round(yOf(0)), plotW, 1)
      }

      // Min/max envelope per pixel column, bright inside syllables
      for (let x = 0; x < plotW; x++) {
        const ta = view.t0 + (x / plotW) * (view.t1 - view.t0)
        const tb = view.t0 + ((x + 1) / plotW) * (view.t1 - view.t0)
        let fa = Math.max(0, Math.floor((ta - spec.t0) / spec.frameDt))
        const fb = Math.min(spec.nFrames, Math.max(fa + 1, Math.ceil((tb - spec.t0) / spec.frameDt)))
        if (fa >= spec.nFrames) break
        let vmin = Infinity
        let vmax = -Infinity
        let voiced = false
        for (; fa < fb; fa++) {
          const v = arr[fa]
          if (!Number.isFinite(v)) continue
          if (v < vmin) vmin = v
          if (v > vmax) vmax = v
          if (syl[fa] >= 0) voiced = true
        }
        if (vmin === Infinity) continue
        const ya = Math.max(top, Math.min(top + h, yOf(vmax)))
        const yb = Math.max(top, Math.min(top + h, yOf(vmin)))
        ctx.fillStyle = voiced ? colors[TRACKS.indexOf(tr)] : '#435469'
        ctx.fillRect(AXIS_L + x, ya, 1, Math.max(1.25, yb - ya))
      }

      // Title on a backing plate so it stays readable over the trace
      ctx.font = '600 11px ' + getComputedStyle(document.body).getPropertyValue('--font-ui')
      ctx.textAlign = 'left'
      ctx.textBaseline = 'top'
      const title = tr.unit ? `${tr.label} (${tr.unit})` : tr.label
      const tw = ctx.measureText(title).width
      ctx.fillStyle = 'rgba(17,22,30,0.93)'
      ctx.fillRect(AXIS_L + 2, y0 + 2, tw + 8, 15)
      ctx.fillStyle = colors[TRACKS.indexOf(tr)]
      ctx.fillText(title, AXIS_L + 6, y0 + 4)
    })
  }, [features, view, size.width, height, shown, ranges, summary])

  const lastT = useRef(-1)
  const drawOverlay = (time: number) => {
    lastT.current = time
    const c = overRef.current
    if (!c || size.width === 0) return
    const ctx = prepareCanvas(c, size.width, height)
    ctx.clearRect(0, 0, size.width, height)
    ctx.save()
    ctx.beginPath()
    ctx.rect(AXIS_L, 0, plotW, height)
    ctx.clip()
    if (selection) {
      const a = xOf(selection[0])
      const b = xOf(selection[1])
      ctx.fillStyle = 'rgba(100,235,206,0.15)'
      ctx.fillRect(a, 0, b - a, height)
    }
    const px = xOf(time)
    ctx.fillStyle = '#fff'
    ctx.fillRect(px - 0.75, 0, 1.5, height)
    if (hoverX !== null) {
      ctx.fillStyle = 'rgba(255,255,255,0.35)'
      ctx.fillRect(hoverX, 0, 1, height)
      const t = tOf(hoverX)
      const f = Math.round((t - spec.t0) / spec.frameDt)
      ctx.font = '11px ' + getComputedStyle(document.body).getPropertyValue('--font-mono')
      ctx.textBaseline = 'top'
      tracks.forEach((tr, i) => {
        const v = features[tr.key][f]
        const label = Number.isFinite(v) ? `${tr.fmt(v)}${tr.unit ? ' ' + tr.unit : ''}` : '–'
        const w = ctx.measureText(label).width + 8
        const left = hoverX + 6 + w > AXIS_L + plotW ? hoverX - 6 - w : hoverX + 6
        ctx.fillStyle = 'rgba(14,15,18,0.9)'
        ctx.fillRect(left, i * TRACK_H + 18, w, 15)
        ctx.fillStyle = '#eceae4'
        ctx.textAlign = 'left'
        ctx.fillText(label, left + 4, i * TRACK_H + 20)
      })
    }
    ctx.restore()
  }
  useEffect(() => drawOverlay(engine.time))
  useEngineFrame(engine, t => {
    if (t !== lastT.current) drawOverlay(t)
  })

  const toggle = (k: TrackKey) => setShown(s => (s.includes(k) ? s.filter(x => x !== k) : TRACKS.map(t => t.key).filter(x => x === k || s.includes(x))))

  return (
    <div className="card tracks-card">
      <div className="card-head">
        <ChartSpline /><h2>Feature tracks</h2>
        <div className="spacer" />
        <Menu className="compact" label={<><SlidersHorizontal size={14} />Tracks</>} stayOpen>
          {TRACKS.map((t, i) => (
            <label key={t.key} title={t.help}>
              <input type="checkbox" style={{ accentColor: colors[i] }} checked={shown.includes(t.key)} onChange={() => toggle(t.key)} />
              {t.label} {t.unit && '(' + t.unit + ')'}
            </label>
          ))}
        </Menu>
      </div>
      <div
        ref={hostRef}
        className="canvas-host"
        style={{ height }}
        onPointerMove={e => {
          const r = e.currentTarget.getBoundingClientRect()
          const x = e.clientX - r.left
          setHoverX(x >= AXIS_L ? x : null)
        }}
        onPointerLeave={() => setHoverX(null)}
        onClick={e => {
          const r = e.currentTarget.getBoundingClientRect()
          const x = e.clientX - r.left
          if (x >= AXIS_L) {
            if (selection) setSelection(null)
            engine.seek(tOf(x))
          }
        }}
      >
        <canvas ref={baseRef} />
        <canvas ref={overRef} />
      </div>
    </div>
  )
}
