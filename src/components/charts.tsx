// Small SVG chart primitives with hover tooltips.

import { useState } from 'react'
import { useElementSize } from '../state'

export function Histogram({
  values,
  bins = 24,
  domain,
  fmt,
  unit,
  height = 90,
  color = '#86b6ef'
}: {
  values: number[]
  bins?: number
  domain?: [number, number]
  fmt: (v: number) => string
  unit: string
  height?: number
  color?: string
}) {
  const [ref, size] = useElementSize<HTMLDivElement>()
  const [hover, setHover] = useState<number | null>(null)
  const finite = values.filter(Number.isFinite)
  if (finite.length === 0) return <div className="muted small">No data</div>
  const lo = domain?.[0] ?? Math.min(...finite)
  const hi0 = domain?.[1] ?? Math.max(...finite)
  const hi = hi0 > lo ? hi0 : lo + 1
  const counts = new Array(bins).fill(0)
  for (const v of finite) counts[Math.min(bins - 1, Math.max(0, Math.floor(((v - lo) / (hi - lo)) * bins)))]++
  const max = Math.max(...counts)
  const W = size.width || 300
  const padB = 16
  const H = height
  const bw = W / bins

  return (
    <div ref={ref} style={{ position: 'relative' }}>
      <svg width={W} height={H} role="img" aria-label={`Histogram of ${unit}`}>
        {counts.map((c, i) => {
          const h = max ? (c / max) * (H - padB - 4) : 0
          return (
            <g key={i} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}>
              <rect x={i * bw} y={0} width={bw} height={H - padB} fill="transparent" />
              {c > 0 && (
                <rect
                  x={i * bw + 1}
                  y={H - padB - h}
                  width={Math.max(1, bw - 2)}
                  height={h}
                  rx={Math.min(2, bw / 4)}
                  fill={color}
                  opacity={hover === null || hover === i ? 1 : 0.55}
                />
              )}
            </g>
          )
        })}
        <line x1={0} x2={W} y1={H - padB + 0.5} y2={H - padB + 0.5} stroke="#3a3e48" />
        <text x={0} y={H - 3} fill="#93a3b7" fontSize={10} fontFamily="var(--font-mono)">
          {fmt(lo)}
        </text>
        <text x={W} y={H - 3} fill="#93a3b7" fontSize={10} textAnchor="end" fontFamily="var(--font-mono)">
          {fmt(hi)} {unit}
        </text>
      </svg>
      {hover !== null && (
        <div className="viz-tip mono" style={{ left: Math.min(W - 150, Math.max(0, hover * bw - 40)), top: -6 }}>
          {fmt(lo + (hover / bins) * (hi - lo))}–{fmt(lo + ((hover + 1) / bins) * (hi - lo))} {unit}: <b>{counts[hover]}</b>
        </div>
      )}
    </div>
  )
}

/** Pitch-contour sparkline on a log-frequency axis. */
export function ContourSpark({ contour, lo, hi, color, width = 90, height = 34 }: { contour: number[]; lo: number; hi: number; color: string; width?: number; height?: number }) {
  const l = Math.log2(Math.max(50, lo))
  const h = Math.log2(Math.max(lo + 1, hi))
  const pts = contour
    .map((f, i) => {
      const x = 2 + (i / (contour.length - 1)) * (width - 4)
      const y = height - 3 - ((Math.log2(Math.max(50, f)) - l) / (h - l || 1)) * (height - 6)
      return `${x.toFixed(1)},${y.toFixed(1)}`
    })
    .join(' ')
  return (
    <svg width={width} height={height} aria-hidden="true">
      <rect x={0.5} y={0.5} width={width - 1} height={height - 1} rx={4} fill="#0c0d10" stroke="#2a2d35" />
      <polyline points={pts} fill="none" stroke={color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  )
}

/** Silhouette score per candidate number of types; click a point to fix k. */
export function SilhouetteChart({ scores, chosen, onPick }: { scores: { k: number; silhouette: number }[]; chosen: number; onPick: (k: number) => void }) {
  const [ref, size] = useElementSize<HTMLDivElement>()
  const [hover, setHover] = useState<number | null>(null)
  if (scores.length === 0) return null
  const W = size.width || 300
  const H = 90
  const padL = 30
  const padB = 18
  const ks = scores.map(s => s.k)
  const kMin = Math.min(...ks)
  const kMax = Math.max(...ks)
  const vMax = Math.max(0.5, ...scores.map(s => s.silhouette))
  const vMin = Math.min(0, ...scores.map(s => s.silhouette))
  const x = (k: number) => padL + ((k - kMin) / Math.max(1, kMax - kMin)) * (W - padL - 10)
  const y = (v: number) => 6 + (1 - (v - vMin) / (vMax - vMin)) * (H - padB - 10)
  const path = scores.map((s, i) => `${i ? 'L' : 'M'}${x(s.k)},${y(s.silhouette)}`).join(' ')
  return (
    <div ref={ref} style={{ position: 'relative' }}>
      <svg width={W} height={H} role="img" aria-label="Silhouette score by number of syllable types">
        {[0, 0.25, 0.5].filter(v => v <= vMax).map(v => (
          <g key={v}>
            <line x1={padL} x2={W - 6} y1={y(v)} y2={y(v)} stroke="#23262d" />
            <text x={padL - 5} y={y(v) + 3} fontSize={9.5} fill="#93a3b7" textAnchor="end" fontFamily="var(--font-mono)">
              {v.toFixed(2)}
            </text>
          </g>
        ))}
        <path d={path} fill="none" stroke="#86b6ef" strokeWidth={2} />
        {scores.map(s => (
          <g key={s.k} style={{ cursor: 'pointer' }} onClick={() => onPick(s.k)} onMouseEnter={() => setHover(s.k)} onMouseLeave={() => setHover(null)}>
            <circle cx={x(s.k)} cy={y(s.silhouette)} r={12} fill="transparent" />
            <circle
              cx={x(s.k)}
              cy={y(s.silhouette)}
              r={s.k === chosen ? 6 : 4}
              fill={s.k === chosen ? '#64ebce' : '#86b6ef'}
              stroke="#121317"
              strokeWidth={2}
            />
            <text x={x(s.k)} y={H - 4} fontSize={9.5} fill={s.k === chosen ? '#64ebce' : '#93a3b7'} textAnchor="middle" fontFamily="var(--font-mono)">
              {s.k}
            </text>
          </g>
        ))}
      </svg>
      {hover !== null && (
        <div className="viz-tip mono" style={{ left: Math.min(W - 170, Math.max(0, x(hover) - 60)), top: -8 }}>
          {hover} types · silhouette {scores.find(s => s.k === hover)!.silhouette.toFixed(3)} · click to use
        </div>
      )}
    </div>
  )
}
