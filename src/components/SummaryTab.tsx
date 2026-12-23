import { useApp } from '../state'
import { fmtKHz, fmtNum, fmtPct, noteName } from '../lib/format'
import { Histogram } from './charts'

function syntaxWord(h: number, max: number): string {
  if (max <= 0) return 'a single repeated syllable type'
  const r = h / max
  if (r < 0.25) return 'highly stereotyped'
  if (r < 0.55) return 'fairly predictable'
  return 'highly variable'
}

export function SummaryTab({ onGo }: { onGo: (t: 'Repertoire' | 'Settings') => void }) {
  const { result } = useApp()
  const { summary: s, sequence: q, syllables, types } = result

  if (s.syllableCount === 0) {
    return (
      <div className="prose">
        <p>
          <b>No syllables detected.</b> The detection envelope never rose {result.settings.thresholdDb} dB above its baseline inside the{' '}
          {(result.settings.minFreq / 1000).toFixed(1)}–{(result.settings.maxFreq / 1000).toFixed(1)} kHz band.
        </p>
        <p style={{ marginTop: 8 }}>
          Try lowering the onset threshold or widening the frequency band in{' '}
          <a href="#" onClick={e => (e.preventDefault(), onGo('Settings'))} style={{ color: 'var(--accent)' }}>
            Settings
          </a>
          .
        </p>
      </div>
    )
  }

  const topMotif = q.topNGrams.find(g => g.gram.length >= 2)
  const gaps = syllables.map(x => x.gapAfter).filter((g): g is number => g !== null)

  return (
    <>
      <div className="section prose">
        <p>
          Found <b>{s.syllableCount} syllables</b> in <b>{s.boutCount} song{s.boutCount === 1 ? '' : 's'}</b>
          {s.boutCount > 0 && (
            <>
              {' '}
              (on average {fmtNum(s.meanBoutDuration, 2)} s and {fmtNum(s.meanSyllablesPerBout, 1)} syllables each)
            </>
          )}
          , grouped into a repertoire of <b>{s.typeCount} syllable type{s.typeCount === 1 ? '' : 's'}</b>.
        </p>
        <p style={{ marginTop: 8 }}>
          Energy sits between <b>{fmtKHz(s.freqLow, 1)}</b> and <b>{fmtKHz(s.freqHigh, 1)}</b>, with a median peak at{' '}
          <b>{fmtKHz(s.medianPeakFreq)}</b> (about {noteName(s.medianPeakFreq)}). Syllables last{' '}
          <b>{Math.round(s.meanSyllableDuration * 1000)} ± {Math.round(s.sdSyllableDuration * 1000)} ms</b>, delivered at{' '}
          <b>{fmtNum(s.syllableRate, 1)} per second</b> within songs.
        </p>
        {s.typeCount > 1 && (
          <p style={{ marginTop: 8 }}>
            Sequencing is <b>{syntaxWord(q.transitionEntropy, q.maxEntropy)}</b>: {fmtNum(q.transitionEntropy, 2)} bits of transition entropy
            (the maximum for {s.typeCount} types is {fmtNum(q.maxEntropy, 2)}). {fmtPct(q.repetition)} of transitions repeat the same syllable
            {q.repetition > 0.4 ? `, so the song is built from repeated phrases averaging ${fmtNum(q.meanPhraseLength, 1)} syllables` : ''}.
            {topMotif && (
              <>
                {' '}
                The most common motif is <b className="mono">{topMotif.gram.join(' → ')}</b> (×{topMotif.count}).
              </>
            )}
          </p>
        )}
        {s.typeCount > 1 && s.silhouette < 0.35 && (
          <p style={{ marginTop: 8 }} className="small muted">
            ⚠ The syllable types are not well separated (silhouette {fmtNum(s.silhouette, 2)}), so treat the type boundaries as approximate.
            You can compare other granularities in{' '}
            <a href="#" onClick={e => (e.preventDefault(), onGo('Repertoire'))} style={{ color: 'var(--accent)' }}>
              Repertoire
            </a>
            .
          </p>
        )}
        {s.medianSnr < 15 && (
          <p style={{ marginTop: 8 }} className="small muted">
            ⚠ The recording is noisy (median syllable SNR {fmtNum(s.medianSnr, 0)} dB). Measurements of faint syllables are less reliable.
          </p>
        )}
      </div>

      <div className="section">
        <div className="tiles">
          <Tile label="Syllables" value={s.syllableCount} sub={`${types.length} types`} />
          <Tile label="Songs" value={s.boutCount} sub={`${fmtNum(s.meanSyllablesPerBout, 1)} syl / song`} />
          <Tile label="Rate" value={fmtNum(s.syllableRate, 1)} unit="/s" sub="within songs" />
          <Tile label="Syllable duration" value={Math.round(s.meanSyllableDuration * 1000)} unit="ms" sub={`± ${Math.round(s.sdSyllableDuration * 1000)} ms`} />
          <Tile label="Silent gap" value={Math.round(s.meanGap * 1000)} unit="ms" sub="between syllables" />
          <Tile label="Song duration" value={fmtNum(s.meanBoutDuration, 2)} unit="s" sub="mean" />
          <Tile label="Peak frequency" value={fmtNum(s.medianPeakFreq / 1000, 2)} unit="kHz" sub="median" />
          <Tile label="Bandwidth" value={`${fmtNum(s.freqLow / 1000, 1)}–${fmtNum(s.freqHigh / 1000, 1)}`} unit="kHz" sub="5–95 %" />
          <Tile label="Wiener entropy" value={fmtNum(s.meanEntropy, 2)} sub={s.meanEntropy < -4 ? 'tonal' : s.meanEntropy < -2.5 ? 'mixed' : 'noisy'} />
          <Tile label="SNR" value={fmtNum(s.medianSnr, 0)} unit="dB" sub="median syllable" />
          <Tile label="Noise floor" value={fmtNum(s.noiseFloorDb, 0)} unit="dBFS" sub="in band" />
          <Tile label="Type separation" value={s.typeCount > 1 ? fmtNum(s.silhouette, 2) : '–'} sub="silhouette" />
        </div>
      </div>

      <div className="section">
        <div className="section-title">
          Syllable duration <span className="hint">count of syllables</span>
        </div>
        <Histogram values={syllables.map(x => x.duration * 1000)} fmt={v => v.toFixed(0)} unit="ms" />
      </div>
      <div className="section">
        <div className="section-title">
          Silent gap between syllables <span className="hint">within songs</span>
        </div>
        <Histogram values={gaps.map(g => g * 1000)} fmt={v => v.toFixed(0)} unit="ms" />
      </div>
      <div className="section">
        <div className="section-title">Peak frequency</div>
        <Histogram
          values={syllables.map(x => x.peakFreq / 1000)}
          domain={[result.settings.minFreq / 1000, result.settings.maxFreq / 1000]}
          fmt={v => v.toFixed(1)}
          unit="kHz"
          bins={30}
        />
      </div>
    </>
  )
}

function Tile({ label, value, unit, sub }: { label: string; value: string | number; unit?: string; sub?: string }) {
  return (
    <div className="tile">
      <div className="label">{label}</div>
      <div className="value">
        {value}
        {unit && <small>{unit}</small>}
      </div>
      {sub && <div className="sub">{sub}</div>}
    </div>
  )
}
