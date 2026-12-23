import { useMemo, useRef, useState } from 'react'
import { Activity, ArrowUpRight, AudioLines, ChartNoAxesColumn, ChevronRight, FileAudio, ListMusic, Pause, Play } from 'lucide-react'
import { useApp, useEngineFrame, useEngineState } from '../state'
import type { GuideTrack } from '../lib/guide'
import type { Bout } from '../types'
import { fmtKHz, fmtMs, fmtNum } from '../lib/format'
import { SummaryTab } from './SummaryTab'
import { Modal } from './Controls'
import type { Tab } from './TopBar'

interface Props {
  track: GuideTrack | null
  onLibrary: () => void
  fileName: string
  sample: boolean
  onSample: () => void
  onSettings: () => void
  onGo: (tab: Tab) => void
}

export function SidePanel({ track, onLibrary, fileName, sample, onSample, onSettings, onGo }: Props) {
  const { result, audio } = useApp()
  const { summary: s, bouts } = result
  const [details, setDetails] = useState(false)
  const [limit, setLimit] = useState(30)
  return (
    <aside className="sidepanel">
      <section className={'card recording-cover' + (sample ? ' sample' : '')}>
        <div className="eyebrow"><FileAudio size={14} />{track ? 'Macaulay Library' : sample ? 'Sample recording' : 'Recording'}</div>
        <h1 title={fileName}>{track?.species ?? fileName}</h1>
        <div className="metadata" title="Duration, decoded sample rate and channel layout">{track && <>{track.sound}<i /></>}{audio.duration.toFixed(2)} s <i/> {audio.sampleRate / 1000} kHz <i/> {audio.numberOfChannels === 1 ? 'Mono' : audio.numberOfChannels === 2 ? 'Stereo' : audio.numberOfChannels + ' ch'}</div>
        {track && <div className="guide-source">
          <button onClick={onLibrary}>Browse recordings</button>
          {track.url ? <a href={track.url} target="_blank" rel="noreferrer">{track.ref}<ArrowUpRight size={13} /></a> : <span>{track.ref}</span>}
        </div>}
        {!sample && !track && <button onClick={onSample}>Load sample <ArrowUpRight size={13} /></button>}
      </section>

      <section className="card summary-card">
        <div className="card-head">
          <ChartNoAxesColumn /> <h2>Summary</h2>
          <button className="link" onClick={() => setDetails(true)}>Details <ArrowUpRight size={15} /></button>
        </div>
        <div className="totals">
          <button onClick={() => onGo('Table')}><strong>{s.syllableCount}</strong>Syllables</button>
          <button onClick={() => onGo('Repertoire')}><strong>{s.typeCount}</strong>Types</button>
          <button onClick={() => onGo('Syntax')}><strong>{s.boutCount}</strong>Songs</button>
        </div>
      </section>

      {bouts.length > 0 ? <>
        <section className="card songs">
          <div className="card-head"><ListMusic /><h2>Detected songs</h2><span className="count">{bouts.length}</span></div>
          <div className="song-list">
            {bouts.slice(0, limit).map(b => <Song key={b.index} bout={b} onGo={onGo} />)}
            {bouts.length > limit && <button className="btn ghost" onClick={() => setLimit(limit + 30)}>Show more songs</button>}
          </div>
        </section>
        <section className="card profile">
          <div className="card-head"><Activity /><h2>Acoustic profile</h2></div>
          <dl className="kv">
            <dt>Median peak frequency</dt><dd>{fmtKHz(s.medianPeakFreq)}</dd>
            <dt>Frequency range</dt><dd>{fmtNum(s.freqLow / 1000, 1)} – {fmtKHz(s.freqHigh, 1)}</dd>
            <dt>Mean syllable length</dt><dd>{fmtMs(s.meanSyllableDuration)}</dd>
            <dt className="extra">Syllable rate</dt><dd>{fmtNum(s.syllableRate, 1)} /s</dd>
            <dt className="extra">Median SNR</dt><dd>{fmtNum(s.medianSnr, 1)} dB</dd>
          </dl>
        </section>
      </> : <section className="card no-song">
        <AudioLines /><h2>No syllables detected</h2>
        <p>Try a wider frequency band or a lower onset threshold.</p>
        <button className="btn" onClick={onSettings}>Adjust detection</button>
      </section>}
      {details && <Modal title="Analysis summary" onClose={() => setDetails(false)}>
        <SummaryTab onGo={tab => {
          setDetails(false)
          if (tab === 'Settings') onSettings()
          else onGo(tab)
        }} />
      </Modal>}
    </aside>
  )
}

function Song({ bout: b, onGo }: { bout: Bout; onGo: Props['onGo'] }) {
  const { result, selection, setSelection, engine, setView, playRegion } = useApp()
  useEngineState(engine)
  const active = selection?.[0] === b.t0 && selection[1] === b.t1
  const playing = engine.playing && engine.region?.[0] === b.t0 && engine.region[1] === b.t1
  const row = useRef<HTMLDivElement>(null)
  const progress = useRef<SVGRectElement>(null)
  useEngineFrame(engine, (t, running) => {
    const inside = t >= b.t0 && t < b.t1
    if (running && inside) row.current?.classList.add('current')
    else if (row.current?.classList.contains('current')) row.current.classList.remove('current')
    if (inside) progress.current?.setAttribute('width', String(Math.max(0, Math.min(1, (t - b.t0) / (b.t1 - b.t0))) * 144))
  })
  const name = 'Song ' + (b.index + 1)
  const waveform = useMemo(() => {
    const samples = result.features.envelope
    const { frame0 } = result.syllables[b.syllables[0]]
    const { frame1 } = result.syllables[b.syllables[b.syllables.length - 1]]
    const n = 48
    const levels = Array.from({ length: n }, (_, i) => {
      let peak = 0
      const start = frame0 + Math.floor(i * (frame1 - frame0 + 1) / n)
      const end = frame0 + Math.ceil((i + 1) * (frame1 - frame0 + 1) / n)
      for (let j = start; j < end; j++) peak = Math.max(peak, samples[j] - result.summary.envelopeBaseline)
      return peak
    })
    const max = Math.max(1, ...levels)
    return levels.map((level, i) => {
      const h = Math.max(0.5, Math.pow(level / max, 2.5) * 15)
      return `M${i * 3 + 1} ${16 - h}v${2 * h}`
    }).join('')
  }, [b, result])
  return (
    <div ref={row} className={'song' + (active ? ' active' : '')}>
      <button className="audition" onClick={() => {
        if (playing) engine.pause()
        else if (active) engine.play(undefined, [b.t0, b.t1])
        else {
          setSelection([b.t0, b.t1])
          playRegion(b.t0, b.t1)
        }
      }} aria-label={(playing ? 'Pause ' : 'Play ') + name}>
        {playing ? <Pause size={13} fill="currentColor" /> : <Play size={13} fill="currentColor" />}
      </button>
      <button className="song-info" title={'Zoom to ' + name} onClick={() => {
        const pad = (b.t1 - b.t0) * 0.06
        setSelection([b.t0, b.t1])
        setView({ t0: b.t0 - pad, t1: b.t1 + pad })
        onGo('Analysis')
        document.querySelector('.workspace')?.scrollIntoView({ block: 'start' })
      }}>
        <span>{name}<small>{b.syllables.length} {b.syllables.length === 1 ? 'syllable' : 'syllables'}</small></span>
        <svg viewBox="0 0 144 32" preserveAspectRatio="none" aria-hidden="true">
          <clipPath id={'elapsed-' + b.index}><rect ref={progress} width="0" height="32" /></clipPath>
          <path d={waveform} stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
          <path className="elapsed" d={waveform} stroke="white" strokeWidth="2" strokeLinecap="round" clipPath={'url(#elapsed-' + b.index + ')'} />
        </svg>
        <span className="mono">{(b.t1 - b.t0).toFixed(2)} s</span>
        <ChevronRight className="arrow" size={15} />
      </button>
    </div>
  )
}
