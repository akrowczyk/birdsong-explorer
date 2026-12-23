import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AudioEngine, Recorder, mixToMono } from './audio/engine'
import { AppContext, DEFAULT_DISPLAY, useEngineFrame, type AppContextValue, type DisplaySettings, type ViewWindow } from './state'
import { DEFAULT_SETTINGS, type AnalysisResult, type AnalysisSettings, type WorkerRequest, type WorkerResponse } from './types'
import { Keyboard, ShieldCheck, X } from 'lucide-react'
import { Library } from './components/Library'
import type { GuideTrack } from './lib/guide'
import { Player } from './components/Player'
import { Modal } from './components/Controls'
import { SettingsTab } from './components/SettingsTab'
import { TopBar, type Tab } from './components/TopBar'
import { AnalysisViews } from './components/AnalysisViews'
import { SpectrogramView } from './components/SpectrogramView'
import { FeatureTracks, type TrackKey } from './components/FeatureTracks'
import { SidePanel } from './components/SidePanel'
import { EmptyState } from './components/EmptyState'

const MIN_SPAN = 0.05

// Share the browser audio graph across StrictMode mounts.
let audioEngine: AudioEngine | undefined
const getEngine = () => audioEngine ??= new AudioEngine()
if (import.meta.hot) import.meta.hot.dispose(() => audioEngine?.dispose())

export function App() {
  const [tab, setTab] = useState<Tab>('Analysis')
  const [tracks, setTracks] = useState<TrackKey[]>(['envelope', 'peakFreq'])
  const [modal, setModal] = useState<'settings' | 'help' | null>(null)
  const [dragging, setDragging] = useState(false)
  const [libraryOpen, setLibraryOpen] = useState(() => new URLSearchParams(location.search).has('library'))
  const [track, setTrack] = useState<GuideTrack | null>(null)
  const [sample, setSample] = useState(false)
  const [engine] = useState(getEngine)
  const loadId = useRef(0)

  const workerRef = useRef<Worker | null>(null)
  const jobRef = useRef(0)
  const audioIdRef = useRef(0)
  const sentAudioIdRef = useRef(-1)
  const recorderRef = useRef<Recorder | null>(null)
  const jobAudioIdRef = useRef(-1)
  const resultAudioIdRef = useRef(-2)

  const [audio, setAudio] = useState<AudioBuffer | null>(null)
  const [fileName, setFileName] = useState<string | null>(null)
  const [settings, setSettings] = useState<AnalysisSettings>(DEFAULT_SETTINGS)
  const [result, setResult] = useState<AnalysisResult | null>(null)
  const [progress, setProgress] = useState<{ stage: string; pct: number } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [recording, setRecording] = useState(false)
  const [loading, setLoading] = useState(false)

  const [view, setViewRaw] = useState<ViewWindow>({ t0: 0, t1: 1 })
  const [selection, setRange] = useState<[number, number] | null>(null)
  const [selected, setSelected] = useState<number | null>(null)
  const [highlightType, setHighlightType] = useState<number | null>(null)
  const [display, setDisplayRaw] = useState<DisplaySettings>(DEFAULT_DISPLAY)

  const setSelection = useCallback((range: [number, number] | null) => {
    setSelected(null)
    setRange(range)
    if (range) {
      if (engine.playing) engine.pause(range[0])
      else engine.seek(range[0])
    } else if (engine.playing && engine.region) engine.pause()
  }, [engine])

  const duration = audio?.duration ?? 1
  const resultRef = useRef(result)
  resultRef.current = result
  const viewRef = useRef(view)
  viewRef.current = view

  const setView = useCallback(
    (v: ViewWindow) => {
      let span = Math.max(MIN_SPAN, Math.min(duration, v.t1 - v.t0))
      let t0 = v.t0
      if (t0 < 0) t0 = 0
      if (t0 + span > duration) t0 = Math.max(0, duration - span)
      span = Math.min(span, duration - t0)
      setViewRaw(prev => (prev.t0 === t0 && prev.t1 === t0 + span ? prev : { t0, t1: t0 + span }))
    },
    [duration]
  )

  const setDisplay = useCallback((patch: Partial<DisplaySettings>) => setDisplayRaw(d => ({ ...d, ...patch })), [])

  // ---- Worker ----
  useEffect(() => {
    const w = new Worker(new URL('./workers/analysis.worker.ts', import.meta.url), { type: 'module' })
    w.onmessage = (e: MessageEvent<WorkerResponse>) => {
      const msg = e.data
      if (msg.jobId !== jobRef.current) return
      if (msg.kind === 'progress') setProgress({ stage: msg.stage, pct: msg.pct })
      else if (msg.kind === 'error') {
        setProgress(null)
        setError(msg.message)
      } else {
        setProgress(null)
        setError(null)
        if (resultAudioIdRef.current !== jobAudioIdRef.current) {
          setViewRaw({ t0: 0, t1: msg.result.duration })
          setRange(null)
        }
        resultAudioIdRef.current = jobAudioIdRef.current
        setSelected(null)
        setHighlightType(h => (h !== null && h < msg.result.types.length ? h : null))
        setResult(msg.result)
      }
    }
    w.onerror = () => {
      setProgress(null)
      setError('The analysis worker stopped unexpectedly. Reload to restart it.')
    }
    workerRef.current = w
    sentAudioIdRef.current = -1
    return () => w.terminate()
  }, [])

  const runAnalysis = useCallback((buf: AudioBuffer, s: AnalysisSettings, audioId: number) => {
    const w = workerRef.current
    if (!w) return
    const jobId = ++jobRef.current
    jobAudioIdRef.current = audioId
    const req: WorkerRequest = { kind: 'analyze', jobId, audioId, sampleRate: buf.sampleRate, settings: s }
    if (sentAudioIdRef.current !== audioId) {
      req.audio = mixToMono(buf)
      sentAudioIdRef.current = audioId
      w.postMessage(req, [req.audio.buffer])
    } else {
      w.postMessage(req)
    }
    setProgress({ stage: 'Starting', pct: 0 })
  }, [])

  // Analyze new audio immediately, debounce adjustments to the same recording.
  useEffect(() => {
    if (!audio) return
    const audioId = audioIdRef.current
    if (sentAudioIdRef.current !== audioId) {
      runAnalysis(audio, settings, audioId)
      return
    }
    const id = setTimeout(() => runAnalysis(audio, settings, audioId), 250)
    return () => clearTimeout(id)
  }, [audio, settings, runAnalysis])

  const loadBuffer = useCallback(
    (buf: AudioBuffer, name: string) => {
      jobRef.current++
      setProgress(null)
      setTab('Analysis')
      setModal(null)
      audioIdRef.current++
      engine.setBuffer(buf)
      setResult(null)
      setRange(null)
      setSelected(null)
      setHighlightType(null)
      setAudio(buf)
      setFileName(name)
      setViewRaw({ t0: 0, t1: buf.duration })
    },
    [engine]
  )

  const loadAudio = useCallback(async (file?: Blob, name = 'bird.wav', sourceTrack: GuideTrack | null = null) => {
    const id = ++loadId.current
    setLoading(true)
    setError(null)
    try {
      const source = file ?? await fetch(import.meta.env.BASE_URL + 'bird.wav')
      if (source instanceof Response && !source.ok) throw new Error('Sample unavailable')
      const data = await source.arrayBuffer()
      if (id !== loadId.current) return
      const buf = await engine.ctx.decodeAudioData(data)
      if (id !== loadId.current) return
      setTrack(sourceTrack)
      setSample(!file)
      loadBuffer(buf, name)
    } catch {
      if (id === loadId.current) setError(file ? `Could not decode “${name}”. Try WAV, MP3, M4A, FLAC or OGG.` : 'Could not load the sample recording.')
    } finally {
      if (id === loadId.current) setLoading(false)
    }
  }, [engine, loadBuffer])

  const loadFile = (file: File) => loadAudio(file, file.name)
  const loadSample = () => loadAudio()
  const openLibrary = () => {
    if (engine.playing) engine.pause()
    setLibraryOpen(true)
  }

  useEffect(() => {
    if (loadId.current === 0) void loadAudio()
  }, [loadAudio])

  const toggleRecord = async () => {
    if (loading) return
    setError(null)
    setLoading(true)
    try {
      if (recording) {
        const blob = await recorderRef.current!.stop()
        setRecording(false)
        const stamp = new Date().toISOString().slice(0, 19).replace(/[T:]/g, '-')
        await loadAudio(blob, `recording-${stamp}`)
      } else {
        if (engine.playing) engine.pause()
        recorderRef.current = new Recorder()
        await recorderRef.current.start()
        setRecording(true)
      }
    } catch {
      setRecording(false)
      setError(recording ? 'Could not finish the recording.' : 'Microphone access was denied or is unavailable.')
    } finally {
      setLoading(false)
    }
  }

  // ---- Selection & playback helpers ----
  const reveal = useCallback(
    (a: number, b: number) => {
      const v = viewRef.current
      if (a >= v.t0 && b <= v.t1) return
      let span = v.t1 - v.t0
      if (span < (b - a) * 1.5) span = (b - a) * 3
      const c = (a + b) / 2
      setView({ t0: c - span / 2, t1: c + span / 2 })
    },
    [setView]
  )

  const playRegion = useCallback((a: number, b: number) => engine.play(a, [a, b]), [engine])

  const selectSyllable = useCallback(
    (i: number | null, opts?: { play?: boolean; reveal?: boolean }) => {
      const res = resultRef.current
      setSelected(i)
      if (i === null || !res) return
      const s = res.syllables[i]
      if (!s) return
      setRange([s.t0, s.t1])
      if (opts?.reveal !== false) reveal(s.t0, s.t1)
      if (opts?.play || engine.playing) playRegion(s.t0, s.t1)
      else engine.seek(s.t0)
    },
    [engine, playRegion, reveal]
  )

  const togglePlay = useCallback(() => {
    engine.toggle(selection ?? undefined)
  }, [engine, selection])

  // Keep the playhead in view while playing
  useEngineFrame(engine, (t, playing) => {
    if (!playing || !display.follow) return
    const v = viewRef.current
    const span = v.t1 - v.t0
    if (t > v.t1 || t < v.t0) setView({ t0: t - span * 0.05, t1: t - span * 0.05 + span })
  })

  const zoom = useCallback(
    (factor: number, center?: number) => {
      const v = viewRef.current
      const c = center ?? (engine.playing ? engine.time : (v.t0 + v.t1) / 2)
      const span = (v.t1 - v.t0) * factor
      const u = (c - v.t0) / (v.t1 - v.t0)
      setView({ t0: c - span * u, t1: c - span * u + span })
    },
    [engine, setView]
  )

  const step = useCallback((dir: number, play: boolean) => {
    const res = resultRef.current
    if (!res?.syllables.length) return
    let next: number
    if (selected !== null) next = Math.max(0, Math.min(res.syllables.length - 1, selected + dir))
    else {
      const t = engine.time
      next = dir > 0 ? res.syllables.findIndex(s => s.t0 >= t) : res.syllables.map(s => s.t1 < t).lastIndexOf(true)
      if (next < 0) next = dir > 0 ? res.syllables.length - 1 : 0
    }
    selectSyllable(next, { play })
  }, [engine, selected, selectSyllable])

  const focusSelection = useCallback(() => {
    if (!selection) return
    const pad = Math.max(0.025, (selection[1] - selection[0]) * 0.15)
    setView({ t0: selection[0] - pad, t1: selection[1] + pad })
    setTab('Analysis')
  }, [selection, setView])

  // ---- Keyboard ----
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || document.querySelector('dialog[open]') || modal || recording || loading || e.metaKey || e.ctrlKey) return
      const tag = (e.target as HTMLElement).tagName
      if (e.key !== 'Escape' && ['INPUT', 'SELECT', 'TEXTAREA'].includes(tag)) return
      if (tag === 'BUTTON' && (e.key === 'Enter' || e.key === ' ')) return
      const res = resultRef.current
      if (!audio) return
      const v = viewRef.current
      const span = v.t1 - v.t0
      switch (e.key) {
        case ' ':
          e.preventDefault()
          togglePlay()
          break
        case 'Escape':
          setSelection(null)
          setHighlightType(null)
          break
        case 'ArrowRight':
        case 'ArrowLeft': {
          e.preventDefault()
          const dir = e.key === 'ArrowRight' ? 1 : -1
          if (e.shiftKey || !res || res.syllables.length === 0) {
            setView({ t0: v.t0 + dir * span * 0.25, t1: v.t1 + dir * span * 0.25 })
            break
          }
          step(dir, e.altKey)
          break
        }
        case 'Enter':
          if (selected !== null && res) selectSyllable(selected, { play: true })
          break
        case 'l':
        case 'L':
          engine.setLoop(!engine.loop)
          break
        case '=':
        case '+':
          zoom(0.5)
          break
        case '-':
        case '_':
          zoom(2)
          break
        case '0':
          setView({ t0: 0, t1: duration })
          break
        case 'f':
        case 'F':
          focusSelection()
          break
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [audio, duration, engine, selected, selection, selectSyllable, setView, togglePlay, zoom, step, focusSelection, modal, recording, loading, setSelection])

  // Keep the playback filter in sync with the analysis band
  useEffect(() => {
    engine.setBand(settings.minFreq, settings.maxFreq)
  }, [engine, settings.minFreq, settings.maxFreq])

  const ctx: AppContextValue | null = useMemo(() => {
    if (!result || !audio) return null
    return {
      engine,
      result,
      audio,
      view,
      setView,
      selection,
      setSelection,
      selected,
      selectSyllable,
      highlightType,
      setHighlightType,
      display,
      setDisplay,
      playRegion,
      displayFHi: Math.min(result.spectrogram.sampleRate / 2, Math.max(display.fLo + 100, display.fHi ?? result.settings.maxFreq + 1000))
    }
  }, [engine, result, audio, view, setView, selection, setSelection, selected, selectSyllable, highlightType, display, setDisplay, playRegion])

  const baseName = (fileName ?? 'birdsong').replace(/\.[^.]+$/, '').replace(/[^\w-]+/g, '_')

  return (
    <div className="app"
      onClickCapture={e => {
        // After a pointer click, keep playback shortcuts addressed to the workspace.
        if (e.detail > 0 && document.activeElement instanceof HTMLButtonElement) document.activeElement.blur()
      }}
      onDragOver={e => {
        e.preventDefault()
        if (!recording && !libraryOpen && e.dataTransfer.types.includes('Files')) setDragging(true)
      }}
      onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false) }}
      onDrop={e => {
        e.preventDefault()
        setDragging(false)
        const file = e.dataTransfer.files[0]
        if (!recording && !libraryOpen && file) void loadFile(file)
      }}
    >
      <TopBar audio={audio} result={result} tab={tab} onGo={setTab} selection={selection}
        onLibrary={openLibrary} track={track}
        recording={recording} loading={loading} onFile={loadFile} onSample={loadSample}
        onRecord={toggleRecord} onSettings={() => setModal('settings')} baseName={baseName} />
      <Library open={libraryOpen} current={track} volume={engine.volume} onClose={() => setLibraryOpen(false)}
        onLoad={(chosen, blob) => {
          setLibraryOpen(false)
          void loadAudio(blob, chosen.species + ' ' + chosen.sound + ' ' + chosen.ref + '.mp3', chosen)
        }} />
      {dragging && <div className="drop-overlay">Drop an audio file to analyze</div>}
      {error && <div className="error-banner" role="alert">{error}
        <button className="btn ghost icon" aria-label="Dismiss error" onClick={() => setError(null)}><X /></button>
      </div>}
      {ctx ? (
        <AppContext.Provider value={ctx}>
          <main className="main" {...(recording || loading ? { inert: '' } : {})}>
            <div className="workspace">
              <Player baseName={baseName} onPlay={togglePlay} onStep={step} onFocus={focusSelection} recording={recording} />
              {tab === 'Analysis' ? <>
                <SpectrogramView baseName={baseName} onZoom={zoom} />
                <FeatureTracks shown={tracks} setShown={setTracks} />
              </> : <AnalysisViews key={tab} tab={tab} settings={settings} onSettings={setSettings} />}
            </div>
            <SidePanel track={track} onLibrary={openLibrary} fileName={fileName!} sample={sample} onSample={loadSample} onGo={setTab} onSettings={() => setModal('settings')} />
          </main>
          {modal && <Modal title={modal === 'settings' ? 'Analysis settings' : 'Controls & shortcuts'} onClose={() => setModal(null)}>
            {modal === 'settings' ? <SettingsTab settings={settings} onSettings={setSettings} /> : <Shortcuts />}
          </Modal>}
        </AppContext.Provider>
      ) : (
        <EmptyState onSample={loadSample} busy={loading || (!!audio && !error)} progress={progress} />
      )}
      <footer className="footer">
        <span><ShieldCheck size={15} /> Processed locally</span>
        {ctx && <>
          <span className="tech">{ctx.result.spectrogram.fftSize}-point FFT · {ctx.result.spectrogram.hop} sample hop · {ctx.result.spectrogram.binHz.toFixed(1)} Hz/bin</span>
          <div className="spacer" />
          <span role="status">{recording ? 'Recording microphone…' : loading ? 'Decoding…' : progress ? progress.stage + '…' : ''}</span>
          <button onClick={() => setModal('help')}><Keyboard /> Shortcuts</button>
        </>}
      </footer>
    </div>
  )
}

function Shortcuts() {
  return <>
    <p className="prose">Click the waveform to seek. Drag on it to zoom in, then drag to pan. Double-click to fit the recording. Drag across the spectrogram to select audio, or double-click a syllable to hear it. Scroll to zoom and Alt-drag to pan.</p>
    <dl className="kv shortcuts">
      {Object.entries({
        'Play or pause': 'Space', 'Previous or next syllable': '← →', 'Step and play': 'Alt + ← →',
        'Pan': 'Shift + ← →', 'Replay syllable': 'Enter', 'Zoom in or out': '+ −', 'Fit recording': '0',
        'Zoom to selection': 'F', 'Loop selection or recording': 'L', 'Clear selection and highlight': 'Esc'
      }).map(([label, key]) => <div key={key}><dt>{label}</dt><dd><kbd>{key}</kbd></dd></div>)}
    </dl>
  </>
}
