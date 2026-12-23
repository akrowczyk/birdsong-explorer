import { useApp } from '../state'
import type { AnalysisSettings } from '../types'
import { fmtKHz, fmtNum, typeColor } from '../lib/format'
import { ContourSpark, SilhouetteChart } from './charts'
import { SyllableThumb } from './SyllableThumb'

const MAX_THUMBS = 8

export function RepertoireTab({ settings, onSettings }: { settings: AnalysisSettings; onSettings: (s: AnalysisSettings) => void }) {
  const { result, highlightType, setHighlightType } = useApp()
  const { types, syllables, clusterScores } = result
  const allLo = Math.min(...types.map(t => t.lowFreq), result.settings.maxFreq)
  const allHi = Math.max(...types.map(t => t.highFreq), result.settings.minFreq)

  if (types.length === 0) return <div className="muted">No syllables detected yet.</div>

  return (
    <>
      <div className="section">
        <div className="section-title">
          How many syllable types?
          <span className="hint">silhouette score (higher = better separated) · click a point to use it</span>
        </div>
        <SilhouetteChart
          scores={clusterScores}
          chosen={types.length}
          onPick={k => onSettings({ ...settings, clusterMode: 'fixed', clusterCount: k })}
        />
        <div className="small muted" style={{ marginTop: 6, display: 'flex', gap: 8, alignItems: 'center' }}>
          Mode: <b style={{ color: 'var(--text-1)' }}>{settings.clusterMode === 'auto' ? 'automatic (best silhouette)' : settings.clusterMode === 'fixed' ? `fixed at ${settings.clusterCount}` : `distance cutoff ${settings.clusterCutoff}`}</b>
          {settings.clusterMode !== 'auto' && (
            <button className="btn ghost" style={{ height: 22 }} onClick={() => onSettings({ ...settings, clusterMode: 'auto' })}>
              Reset to automatic
            </button>
          )}
        </div>
      </div>

      <div className="section">
        <div className="section-title">
          Syllable types <span className="hint">click a header to highlight it everywhere · click a thumbnail to play it</span>
        </div>
        {types.map(t => {
          const members = t.members.map(i => syllables[i])
          const examples = [syllables[t.medoid], ...members.filter(s => s.index !== t.medoid).sort((a, b) => b.typicality - a.typicality)].slice(0, MAX_THUMBS)
          const fLo = Math.max(0, Math.min(t.lowFreq * 0.8, t.lowFreq - 500))
          const fHi = Math.min(result.spectrogram.sampleRate / 2, Math.max(t.highFreq * 1.15, t.highFreq + 500))
          const on = highlightType === t.id
          return (
            <div key={t.id} className={`type-card ${on ? 'on' : ''}`}>
              <div className="type-head" onClick={() => setHighlightType(on ? null : t.id)} role="button" aria-pressed={on}>
                <span className="chip" style={{ background: typeColor(t.id), fontSize: 13, height: 26, minWidth: 26 }}>
                  {t.label}
                </span>
                <div className="stats">
                  <div>
                    <b style={{ color: 'var(--text-1)' }}>×{t.count}</b> · {Math.round(t.meanDuration * 1000)}±{Math.round(t.sdDuration * 1000)} ms ·{' '}
                    {fmtKHz(t.meanPeakFreq, 1)}
                  </div>
                  <div className="shape">
                    {t.shape} · {(t.lowFreq / 1000).toFixed(1)}–{(t.highFreq / 1000).toFixed(1)} kHz · entropy {fmtNum(t.meanEntropy, 1)} ·{' '}
                    {types.length > 1 ? `cohesion ${fmtNum(t.cohesion, 2)}` : ''}
                  </div>
                </div>
                <ContourSpark contour={t.contour} lo={allLo} hi={allHi} color={typeColor(t.id)} />
              </div>
              <div className="thumbs">
                {examples.map(s => (
                  <SyllableThumb key={s.index} syl={s} fLo={fLo} fHi={fHi} />
                ))}
                {t.count > MAX_THUMBS && <span className="muted small" style={{ alignSelf: 'center', paddingLeft: 4 }}>+{t.count - MAX_THUMBS}</span>}
              </div>
            </div>
          )
        })}
      </div>
    </>
  )
}
