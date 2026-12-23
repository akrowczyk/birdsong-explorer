import { useMemo } from 'react'
import { useApp } from '../state'
import { DEFAULT_SETTINGS, type AnalysisSettings } from '../types'
import { cssGradient } from '../lib/colormaps'
import { autoDisplay } from '../lib/specRender'

const PRESETS: { name: string; help: string; patch: Partial<AnalysisSettings> }[] = [
  { name: 'Songbird', help: 'General passerine song, 1–11 kHz', patch: { fftSize: 512, minFreq: 1000, maxFreq: 11000, minSyllableMs: 12, minGapMs: 6, boutGapMs: 400 } },
  { name: 'High-pitched', help: 'Warblers, kinglets, creepers: 3–12 kHz', patch: { fftSize: 512, minFreq: 3000, maxFreq: 12000, minSyllableMs: 6, minGapMs: 4, boutGapMs: 350 } },
  { name: 'Low-pitched', help: 'Doves, owls, grouse, bitterns: 150 Hz–3 kHz', patch: { fftSize: 2048, minFreq: 150, maxFreq: 3000, minSyllableMs: 40, minGapMs: 20, boutGapMs: 900 } },
  { name: 'Fast trills', help: 'Rapid note trains: fine time resolution', patch: { fftSize: 256, hopSize: 32, minFreq: 1500, maxFreq: 11000, minSyllableMs: 4, minGapMs: 2, boutGapMs: 300 } },
  { name: 'Zebra finch', help: 'Harmonic stacks, 0.5–8 kHz', patch: { fftSize: 512, minFreq: 500, maxFreq: 8000, minSyllableMs: 15, minGapMs: 5, boutGapMs: 300 } }
]

function Slider({
  label,
  value,
  min,
  max,
  step,
  unit,
  help,
  onChange
}: {
  label: string
  value: number
  min: number
  max: number
  step: number
  unit: string
  help?: string
  onChange: (v: number) => void
}) {
  return (
    <div className="field">
      <label>{label}</label>
      <div className="range-row">
        <input type="range" min={min} max={max} step={step} value={value} onChange={e => onChange(parseFloat(e.target.value))} aria-label={label} />
        <span className="val">
          {value}
          {unit}
        </span>
      </div>
      {help && <div className="help">{help}</div>}
    </div>
  )
}

export function SettingsTab({ settings: s, onSettings }: { settings: AnalysisSettings; onSettings: (s: AnalysisSettings) => void }) {
  const { result, display, setDisplay } = useApp()
  const set = (patch: Partial<AnalysisSettings>) => onSettings({ ...s, ...patch })
  const nyq = result.spectrogram.sampleRate / 2
  const sr = result.spectrogram.sampleRate
  const auto = useMemo(() => autoDisplay(result.spectrogram, display.denoise), [result.spectrogram, display.denoise])
  const floor = display.floorDb ?? auto.floorDb
  const range = display.rangeDb ?? auto.rangeDb

  return (
    <>
      <div className="section">
        <div className="section-title">Presets</div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {PRESETS.map(p => (
            <button key={p.name} className="btn" title={p.help} onClick={() => set({ hopSize: 0, ...p.patch })}>
              {p.name}
            </button>
          ))}
          <button className="btn ghost" onClick={() => onSettings(DEFAULT_SETTINGS)}>
            Reset
          </button>
        </div>
      </div>

      <div className="section">
        <div className="section-title">Spectrogram</div>
        <div className="field">
          <label>Window (FFT size)</label>
          <div className="seg-ctl">
            {([256, 512, 1024, 2048] as const).map(n => (
              <button key={n} className={s.fftSize === n ? 'on' : ''} onClick={() => set({ fftSize: n })}>
                {n}
              </button>
            ))}
          </div>
          <div className="help">
            {(sr / s.fftSize).toFixed(0)} Hz frequency resolution · {((s.fftSize / sr) * 1000).toFixed(1)} ms window. Smaller windows resolve fast
            notes; larger ones separate close pitches.
          </div>
        </div>
        <div className="field">
          <label>Hop</label>
          <select className="input" value={s.hopSize} onChange={e => set({ hopSize: parseInt(e.target.value) })}>
            <option value={0}>Auto ({result.spectrogram.hop})</option>
            {[32, 64, 128, 256, 512].map(h => (
              <option key={h} value={h}>
                {h} · {((h / sr) * 1000).toFixed(2)} ms
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="section">
        <div className="section-title">Analysis band</div>
        <Slider label="Low cut" value={s.minFreq} min={0} max={Math.min(8000, s.maxFreq - 200)} step={50} unit=" Hz" onChange={v => set({ minFreq: v })} help="Ignore wind, traffic and handling noise below this." />
        <Slider label="High cut" value={Math.min(s.maxFreq, nyq)} min={Math.max(1000, s.minFreq + 200)} max={Math.floor(nyq)} step={100} unit=" Hz" onChange={v => set({ maxFreq: v })} />
      </div>

      <div className="section">
        <div className="section-title">Syllable detection</div>
        <Slider label="Onset threshold" value={s.thresholdDb} min={3} max={35} step={0.5} unit=" dB" onChange={v => set({ thresholdDb: v })} help="How far above the background the envelope must rise to start a syllable (dashed line on the Envelope track)." />
        <Slider label="Hysteresis" value={s.hysteresisDb} min={0} max={12} step={0.5} unit=" dB" onChange={v => set({ hysteresisDb: v })} help="A syllable ends when the envelope falls this far below the onset level." />
        <Slider label="Noise floor percentile" value={s.noisePercentile} min={5} max={60} step={1} unit="%" onChange={v => set({ noisePercentile: v })} help="Per-frequency background estimate. Lower it for recordings where the bird sings almost continuously." />
        <Slider label="Minimum syllable" value={s.minSyllableMs} min={2} max={120} step={1} unit=" ms" onChange={v => set({ minSyllableMs: v })} />
        <Slider label="Merge gaps shorter than" value={s.minGapMs} min={0} max={60} step={1} unit=" ms" onChange={v => set({ minGapMs: v })} />
        <Slider label="Split at dips deeper than" value={s.valleyDb} min={4} max={40} step={1} unit=" dB" onChange={v => set({ valleyDb: v })} help="Separates notes whose short gap is blurred by the analysis window. Raise it if single syllables get chopped up." />
        <Slider label="Song break" value={s.boutGapMs} min={50} max={3000} step={25} unit=" ms" onChange={v => set({ boutGapMs: v })} help="Silences longer than this start a new song." />
      </div>

      <div className="section">
        <div className="section-title">Syllable types</div>
        <div className="field">
          <label>Number of types</label>
          <div className="seg-ctl">
            <button className={s.clusterMode === 'auto' ? 'on' : ''} onClick={() => set({ clusterMode: 'auto' })}>
              Auto
            </button>
            <button className={s.clusterMode === 'cutoff' ? 'on' : ''} onClick={() => set({ clusterMode: 'cutoff' })}>
              Similarity
            </button>
            <button className={s.clusterMode === 'fixed' ? 'on' : ''} onClick={() => set({ clusterMode: 'fixed' })}>
              Fixed
            </button>
          </div>
          <div className="help">
            {s.clusterMode === 'auto'
              ? 'Chooses the number of types with the best silhouette score.'
              : s.clusterMode === 'cutoff'
                ? 'Merges syllables whose average dissimilarity is below the cutoff (1 = the typical distance between two syllables).'
                : 'Always splits into exactly this many types.'}
          </div>
        </div>
        {s.clusterMode === 'fixed' && <Slider label="Types" value={s.clusterCount} min={1} max={26} step={1} unit="" onChange={v => set({ clusterCount: v })} />}
        {s.clusterMode === 'cutoff' && <Slider label="Cutoff" value={s.clusterCutoff} min={0.2} max={1.6} step={0.05} unit="" onChange={v => set({ clusterCutoff: v })} />}
        {s.clusterMode === 'auto' && <Slider label="Maximum types" value={s.maxClusters} min={2} max={26} step={1} unit="" onChange={v => set({ maxClusters: v })} />}
      </div>

      <div className="section">
        <div className="section-title">Display</div>
        <div className="field">
          <label>Colour scale</label>
          <button className="btn ghost" style={{ height: 22 }} onClick={() => setDisplay({ floorDb: null, rangeDb: null })}>
            Auto
          </button>
          <div className="help" style={{ gridColumn: '1 / -1' }}>
            <div className="cmap-swatch" style={{ background: cssGradient(display.colormap) }} />
            <div className="mono" style={{ display: 'flex', justifyContent: 'space-between', marginTop: 2 }}>
              <span>{floor.toFixed(0)} dB</span>
              <span>{display.denoise ? 'above noise' : 'dBFS'}</span>
              <span>{(floor + range).toFixed(0)} dB</span>
            </div>
          </div>
        </div>
        <Slider label="Floor" value={Math.round(floor)} min={display.denoise ? -10 : -130} max={display.denoise ? 40 : -10} step={1} unit=" dB" onChange={v => setDisplay({ floorDb: v })} />
        <Slider label="Range" value={Math.round(range)} min={15} max={120} step={1} unit=" dB" onChange={v => setDisplay({ rangeDb: v })} />
        <Slider
          label="Top frequency"
          value={Math.round(display.fHi ?? Math.min(nyq, s.maxFreq + 1000))}
          min={Math.max(1000, display.fLo + 100)}
          max={Math.floor(nyq)}
          step={100}
          unit=" Hz"
          onChange={v => setDisplay({ fHi: v })}
        />
        <Slider label="Bottom frequency" value={display.fLo} min={0} max={Math.min(4000, (display.fHi ?? s.maxFreq + 1000) - 100)} step={50} unit=" Hz" onChange={v => setDisplay({ fLo: v })} />
        <div className="field">
          <label>Follow playhead</label>
          <input type="checkbox" checked={display.follow} onChange={e => setDisplay({ follow: e.target.checked })} />
        </div>
        <div className="field">
          <label>Type labels on spectrogram</label>
          <input type="checkbox" checked={display.showLabels} onChange={e => setDisplay({ showLabels: e.target.checked })} />
        </div>
      </div>

      <div className="section small muted">
        <div className="section-title">Method</div>
        <p className="prose">
          Short-time Fourier transform (Hann window) → per-frequency noise floor (percentile) → noise-subtracted detection envelope with
          hysteresis thresholds → per-syllable measures (5/50/95 % energy frequencies, peak-frequency contour, Wiener entropy, spectral-derivative FM,
          cepstral pitch goodness) → average-linkage clustering on a blend of standardized features and DTW distance between log-frequency
          contours → first-order transition statistics within songs.
        </p>
      </div>
    </>
  )
}
