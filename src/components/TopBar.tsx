import { useEffect, useRef, useState } from 'react'
import {
  AudioLines, Box, Download, FolderOpen, Layers, LibraryBig, Mic, Network, Settings2, Square, Table2
} from 'lucide-react'
import type { GuideTrack } from '../lib/guide'
import type { AnalysisResult } from '../types'
import { exportAudacity, exportCSV, exportJSON, exportRaven, exportWave } from '../lib/export'
import { Menu } from './Controls'

const views = { Analysis: AudioLines, Repertoire: Layers, Syntax: Network, '3D Space': Box, Table: Table2 }
export type Tab = keyof typeof views

interface Props {
  audio: AudioBuffer | null
  selection: [number, number] | null
  result: AnalysisResult | null
  recording: boolean
  loading: boolean
  onFile: (f: File) => void
  onSample: () => void
  onRecord: () => void
  onLibrary: () => void
  track: GuideTrack | null
  onSettings: () => void
  baseName: string
  tab: Tab
  onGo: (tab: Tab) => void
}

function RecordingTime() {
  const [seconds, setSeconds] = useState(0)
  useEffect(() => {
    const id = setInterval(() => setSeconds(s => s + 1), 1000)
    return () => clearInterval(id)
  }, [])
  return <span>Stop {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}</span>
}

export function TopBar(p: Props) {
  const fileRef = useRef<HTMLInputElement>(null)
  const { result, baseName, audio } = p
  return (
    <header className="topbar">
      <div className="brand">
        <img src={import.meta.env.BASE_URL + 'bird.svg'} alt="" width="39" height="39" />
        <span>Birdsong <b>Explorer</b></span>
      </div>
      {result && (
        <nav aria-label="Workspace">
          {Object.entries(views).map(([tab, Icon]) => (
            <button key={tab} aria-current={p.tab === tab ? 'page' : undefined} onClick={() => p.onGo(tab as Tab)}>
              <Icon />{tab}
            </button>
          ))}
        </nav>
      )}
      <div className="actions">
        <input type="file" hidden ref={fileRef} accept="audio/*,.wav,.mp3,.m4a,.flac,.ogg"
          onChange={e => {
            const f = e.target.files?.[0]
            if (f) p.onFile(f)
            e.target.value = ''
          }}
        />
        {result && <button className="btn ghost icon" title="Analysis settings" aria-label="Analysis settings" onClick={p.onSettings}><Settings2 size={19} /></button>}
        <button className="btn library-button" aria-label="Library" title="Explore Macaulay Library recordings" disabled={p.recording || p.loading} onClick={p.onLibrary}>
          <LibraryBig /><span>Library</span>
        </button>
        <button className="btn" onClick={() => fileRef.current?.click()} disabled={p.loading || p.recording} aria-label="Open audio" title="Open audio or drop a file anywhere">
          <FolderOpen /><span>Open</span>
        </button>
        <button className={'btn record' + (p.recording ? ' danger' : '')} onClick={p.onRecord} disabled={p.loading}
          title={p.recording ? 'Stop recording' : 'Record from microphone'} aria-label={p.recording ? 'Stop recording' : 'Record'}>
          {p.recording ? <><Square fill="currentColor" /><RecordingTime /></> : <><Mic /><span>Record</span></>}
        </button>
        {result && audio && (
          <Menu className="primary" label={<><Download />Export</>}>
            {p.selection && <button onClick={() => exportWave(audio, baseName, p.selection)}>Selection (WAV)<small>Save the selected audio at normal speed</small></button>}
            <button onClick={() => exportWave(audio, baseName, null)}>Full recording (WAV)<small>Unfiltered audio at normal speed</small></button>
            <button onClick={() => exportCSV(result, baseName)}>Syllables (CSV)<small>All measurements, one row per syllable</small></button>
            <button onClick={() => exportRaven(result, baseName)}>Raven selection table<small>For Raven Pro or Raven Lite</small></button>
            <button onClick={() => exportAudacity(result, baseName)}>Audacity labels<small>Import → Labels in Audacity</small></button>
            <button onClick={() => exportJSON(result, baseName, p.track)}>Full analysis (JSON)<small>Settings, types, songs and syntax</small></button>
            {p.tab === 'Analysis' && <button onClick={() => window.dispatchEvent(new CustomEvent('export-png'))}>
              Spectrogram image (PNG)<small>Current view with overlays</small>
            </button>}
          </Menu>
        )}
        {!result && !p.recording && !p.loading && <button className="btn" onClick={p.onSample}>Sample</button>}
      </div>
    </header>
  )
}
