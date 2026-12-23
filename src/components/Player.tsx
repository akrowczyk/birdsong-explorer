import { useRef } from 'react'
import { ChevronDown, Download, ListFilter, Pause, Play, Repeat2, SkipBack, SkipForward, Volume2, VolumeX, X, ZoomIn } from 'lucide-react'
import { useApp, useEngineFrame, useEngineState } from '../state'
import { fmtTime, typeColor } from '../lib/format'
import { exportWave } from '../lib/export'
import { Overview } from './Overview'

interface Props {
  baseName: string
  onPlay: () => void
  onStep: (dir: number, play: boolean) => void
  onFocus: () => void
  recording: boolean
}

export function Player({ baseName, onPlay, onStep, onFocus, recording }: Props) {
  const { engine, result, audio, selection, selected, setSelection, highlightType, setHighlightType } = useApp()
  useEngineState(engine)
  const clock = useRef<HTMLSpanElement>(null)
  const previousVolume = useRef(1)
  useEngineFrame(engine, t => {
    if (clock.current) clock.current.textContent = fmtTime(t, true)
  })
  const { playing, volume, loop, rate, filterEnabled } = engine
  const { minFreq, maxFreq } = result.settings
  const syllable = selected !== null && result.syllables[selected]
  const type = highlightType !== null && result.types[highlightType]
  return (
    <section className="card player">
      <div className="transport">
        <button className="btn icon ghost step" disabled={recording || !result.syllables.length} title="Play previous syllable" aria-label="Previous syllable" onClick={() => onStep(-1, true)}><SkipBack fill="currentColor" /></button>
        <button className="btn primary round" disabled={recording} title="Play or pause (Space)" aria-label={playing ? 'Pause' : 'Play'} onClick={onPlay}>
          {playing ? <Pause size={19} fill="currentColor" /> : <Play size={19} fill="currentColor" />}
        </button>
        <button className="btn icon ghost step" disabled={recording || !result.syllables.length} title="Play next syllable" aria-label="Next syllable" onClick={() => onStep(1, true)}><SkipForward fill="currentColor" /></button>
        <div className="timecode"><span ref={clock}>{fmtTime(engine.time, true)}</span> / {fmtTime(audio.duration, true)}</div>
        <div className="spacer" />
        <button className="btn ghost icon" aria-pressed={loop} aria-label="Loop" title="Loop selection or recording (L)" onClick={() => engine.setLoop(!loop)}><Repeat2 size={19} /></button>
        <button className="btn ghost icon" aria-pressed={filterEnabled} aria-label="Band-pass filter" title={`Filter playback to ${minFreq}–${maxFreq} Hz`} onClick={() => engine.setFilter(!filterEnabled, minFreq, maxFreq)}><ListFilter size={19} /></button>
        <label className="picker speed" title="Playback speed. Slowing down lowers pitch.">
          {rate}× <ChevronDown size={14} />
          <select value={rate} onChange={e => engine.setRate(+e.target.value)} aria-label="Playback speed">
            {[1, 0.75, 0.5, 0.25, 0.125].map(r => <option value={r} key={r}>{r}×</option>)}
          </select>
        </label>
        <div className="divider" />
        <button className="btn ghost icon" aria-label={volume ? 'Mute' : 'Unmute'} title={volume ? 'Mute' : 'Unmute'} onClick={() => {
          if (volume) previousVolume.current = volume
          engine.setVolume(volume ? 0 : previousVolume.current)
        }}>{volume ? <Volume2 size={19} /> : <VolumeX size={19} />}</button>
        <input className="volume" type="range" aria-label="Volume" min={0} max={1} step={0.01} value={volume} onChange={e => engine.setVolume(+e.target.value)} />
      </div>
      <div className="overview"><Overview /></div>
      {(selection || type) && <div className="selection">
        {type && <button className="btn ghost" style={{ color: typeColor(type.id) }} onClick={() => setHighlightType(null)}>Type {type.label}<X size={14} /></button>}
        {selection && <>
          {syllable && <b style={{ color: typeColor(syllable.type) }}>{syllable.label} #{syllable.index + 1} · {syllable.shape}</b>}
          <span className="mono">{selection.map(t => t.toFixed(3)).join(' – ')} s</span>
          <span className="muted">{Math.round((selection[1] - selection[0]) * 1000)} ms</span>
          <div className="spacer" />
          <button className="btn ghost" onClick={onFocus} aria-label="Zoom to selection" title="Zoom to selection (F)"><ZoomIn /><span>Zoom</span></button>
          <button className="btn ghost" onClick={() => exportWave(audio, baseName, selection)} title="Save selection as WAV"><Download />WAV</button>
          <button className="btn icon ghost" aria-label="Clear selection" title="Clear selection (Esc)" onClick={() => setSelection(null)}><X /></button>
        </>}
      </div>}
    </section>
  )
}
