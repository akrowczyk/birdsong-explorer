import { useEffect, useMemo, useRef, useState } from 'react'
import { useApp } from '../state'
import type { Syllable } from '../types'
import { typeColor } from '../lib/format'

interface Col {
  key: string
  label: string
  title: string
  get: (s: Syllable) => number | string
  fmt?: (s: Syllable) => string
}

const COLS: Col[] = [
  { key: 'index', label: '#', title: 'Syllable number', get: s => s.index },
  { key: 'type', label: 'Type', title: 'Syllable type', get: s => s.type },
  { key: 't0', label: 'Start', title: 'Start time (s)', get: s => s.t0, fmt: s => s.t0.toFixed(3) },
  { key: 'dur', label: 'Dur', title: 'Duration (ms)', get: s => s.duration, fmt: s => (s.duration * 1000).toFixed(0) },
  { key: 'peak', label: 'Peak', title: 'Peak frequency at loudest frame (kHz)', get: s => s.peakFreq, fmt: s => (s.peakFreq / 1000).toFixed(2) },
  { key: 'low', label: 'Low', title: '5% energy frequency (kHz)', get: s => s.lowFreq, fmt: s => (s.lowFreq / 1000).toFixed(2) },
  { key: 'high', label: 'High', title: '95% energy frequency (kHz)', get: s => s.highFreq, fmt: s => (s.highFreq / 1000).toFixed(2) },
  { key: 'slope', label: 'Slope', title: 'Contour slope (kHz/s)', get: s => s.slope, fmt: s => s.slope.toFixed(1) },
  { key: 'ent', label: 'Entropy', title: 'Mean Wiener entropy', get: s => s.meanEntropy, fmt: s => s.meanEntropy.toFixed(2) },
  { key: 'fm', label: 'FM°', title: 'Mean frequency modulation (degrees)', get: s => s.meanFM, fmt: s => (Number.isFinite(s.meanFM) ? s.meanFM.toFixed(0) : '–') },
  { key: 'snr', label: 'SNR', title: 'Peak envelope above noise (dB)', get: s => s.snr, fmt: s => s.snr.toFixed(0) },
  { key: 'gap', label: 'Gap', title: 'Silent gap to next syllable in the song (ms)', get: s => s.gapAfter ?? -1, fmt: s => (s.gapAfter === null ? '–' : (s.gapAfter * 1000).toFixed(0)) },
  { key: 'shape', label: 'Shape', title: 'Pitch-contour shape', get: s => s.shape }
]

export function TableTab() {
  const { result, selected, selectSyllable, highlightType } = useApp()
  const [sort, setSort] = useState<{ key: string; dir: 1 | -1 }>({ key: 'index', dir: 1 })
  const bodyRef = useRef<HTMLTableSectionElement>(null)

  const rows = useMemo(() => {
    const col = COLS.find(c => c.key === sort.key)!
    const list = result.syllables.filter(s => highlightType === null || s.type === highlightType)
    return list.slice().sort((a, b) => {
      const x = col.get(a)
      const y = col.get(b)
      return (x < y ? -1 : x > y ? 1 : 0) * sort.dir
    })
  }, [result.syllables, sort, highlightType])

  useEffect(() => {
    if (selected === null) return
    const el = bodyRef.current?.querySelector(`[data-i="${selected}"]`)
    el?.scrollIntoView({ block: 'nearest' })
  }, [selected])

  return (
    <div className="table-wrap">
      <table className="data">
        <thead>
          <tr>
            {COLS.map(c => (
              <th key={c.key} title={c.title} onClick={() => setSort(s => ({ key: c.key, dir: s.key === c.key ? (-s.dir as 1 | -1) : 1 }))}>
                {c.label}
                {sort.key === c.key ? (sort.dir === 1 ? ' ↑' : ' ↓') : ''}
              </th>
            ))}
          </tr>
        </thead>
        <tbody ref={bodyRef}>
          {rows.map(s => (
            <tr key={s.index} data-i={s.index} className={selected === s.index ? 'sel' : ''} onClick={() => selectSyllable(s.index)} onDoubleClick={() => selectSyllable(s.index, { play: true })}>
              {COLS.map(c =>
                c.key === 'type' ? (
                  <td key={c.key}>
                    <span className="chip" style={{ background: typeColor(s.type) }}>
                      {s.label}
                    </span>
                  </td>
                ) : c.key === 'shape' ? (
                  <td key={c.key} style={{ fontFamily: 'var(--font-ui)', color: 'var(--text-2)' }}>
                    {s.shape}
                  </td>
                ) : (
                  <td key={c.key}>{c.fmt ? c.fmt(s) : String(c.get(s) as number + (c.key === 'index' ? 1 : 0))}</td>
                )
              )}
            </tr>
          ))}
        </tbody>
      </table>
      {rows.length === 0 && <div className="muted" style={{ padding: 14 }}>No syllables.</div>}
    </div>
  )
}
