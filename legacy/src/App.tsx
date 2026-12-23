import { useState, useRef, useEffect } from 'react'
import { FrameSpace3D } from './components/FrameSpace3D'
import { DescriptorTracks } from './components/DescriptorTracks'
import { GraphView } from './components/GraphView'
import { AudioControls } from './components/AudioControls'
import { ControlsPanel } from './components/ControlsPanel'
import type { AnalysisResult, AnalysisSettings, ViewSettings } from './types'

const DEFAULT_ANALYSIS_SETTINGS: AnalysisSettings = {
  fftSize: 2048,
  hopLength: 256,
  minFreq: 500,
  maxFreq: 12000,
  eventThreshold: 'auto',
  embeddingMethod: 'pca'
}

const DEFAULT_VIEW_SETTINGS: ViewSettings = {
  colorMode: 'time',
  showMode: 'both',
  edgeDensity: 5,
  edgeMode: 'knn'
}

export function App() {
  const [analysisSettings, setAnalysisSettings] = useState<AnalysisSettings>(DEFAULT_ANALYSIS_SETTINGS)
  const [viewSettings, setViewSettings] = useState<ViewSettings>(DEFAULT_VIEW_SETTINGS)
  const [analysisResult, setAnalysisResult] = useState<AnalysisResult | null>(null)
  const [isAnalyzing, setIsAnalyzing] = useState(false)
  const [currentTime, setCurrentTime] = useState(0)
  const [isPlaying, setIsPlaying] = useState(false)
  const [selectedRange, setSelectedRange] = useState<[number, number] | null>(null)

  const audioContextRef = useRef<AudioContext | null>(null)
  const audioBufferRef = useRef<AudioBuffer | null>(null)
  const sourceNodeRef = useRef<AudioBufferSourceNode | null>(null)
  const startTimeRef = useRef(0)
  const pauseTimeRef = useRef(0)
  const workerRef = useRef<Worker | null>(null)

  // Initialize worker
  useEffect(() => {
    workerRef.current = new Worker(
      new URL('./workers/audioAnalysis.worker.ts', import.meta.url),
      { type: 'module' }
    )

    workerRef.current.onmessage = (e) => {
      console.log('Worker response received:', e.data)

      if (e.data.error) {
        console.error('Worker error:', e.data.error)
        alert('Analysis failed: ' + e.data.error)
        setIsAnalyzing(false)
        return
      }

      const { frames, events, edges } = e.data
      console.log('Analysis complete:', {
        frameCount: frames?.length,
        eventCount: events?.length,
        edgeCount: edges?.length
      })

      if (audioBufferRef.current && audioContextRef.current) {
        setAnalysisResult({
          frames,
          events,
          edges,
          sampleRate: audioBufferRef.current.sampleRate,
          duration: audioBufferRef.current.duration,
          audioBuffer: audioBufferRef.current
        })
        setSelectedRange([0, audioBufferRef.current.duration])
        console.log('Analysis result set successfully')
      }

      setIsAnalyzing(false)
    }

    return () => {
      workerRef.current?.terminate()
    }
  }, [])

  // Update current time during playback
  useEffect(() => {
    if (!isPlaying || !audioContextRef.current) return

    const interval = setInterval(() => {
      const elapsed = audioContextRef.current!.currentTime - startTimeRef.current
      const newTime = pauseTimeRef.current + elapsed

      if (newTime >= (analysisResult?.duration || 0)) {
        setIsPlaying(false)
        setCurrentTime(0)
        pauseTimeRef.current = 0
      } else {
        setCurrentTime(newTime)
      }
    }, 16) // ~60fps

    return () => clearInterval(interval)
  }, [isPlaying, analysisResult])

  const analyzeAudio = async (audioBuffer: AudioBuffer) => {
    if (!workerRef.current) return

    setIsAnalyzing(true)

    // Convert to mono if needed
    let monoChannel: Float32Array
    if (audioBuffer.numberOfChannels === 1) {
      monoChannel = audioBuffer.getChannelData(0)
    } else {
      const left = audioBuffer.getChannelData(0)
      const right = audioBuffer.getChannelData(1)
      monoChannel = new Float32Array(audioBuffer.length)
      for (let i = 0; i < audioBuffer.length; i++) {
        monoChannel[i] = (left[i] + right[i]) / 2
      }
    }

    workerRef.current.postMessage({
      audio: monoChannel,
      sampleRate: audioBuffer.sampleRate,
      settings: analysisSettings
    })
  }

  const handleAudioLoaded = (audioBuffer: AudioBuffer, audioContext: AudioContext) => {
    console.log('Audio loaded:', {
      duration: audioBuffer.duration,
      sampleRate: audioBuffer.sampleRate,
      length: audioBuffer.length,
      numberOfChannels: audioBuffer.numberOfChannels
    })
    audioBufferRef.current = audioBuffer
    audioContextRef.current = audioContext
    analyzeAudio(audioBuffer)
  }

  const handleReanalyze = () => {
    if (audioBufferRef.current) {
      analyzeAudio(audioBufferRef.current)
    }
  }

  const handlePlayPause = () => {
    if (!audioContextRef.current || !audioBufferRef.current) return

    if (isPlaying) {
      // Pause
      sourceNodeRef.current?.stop()
      sourceNodeRef.current = null
      pauseTimeRef.current = currentTime
      setIsPlaying(false)
    } else {
      // Play
      const source = audioContextRef.current.createBufferSource()
      source.buffer = audioBufferRef.current
      source.connect(audioContextRef.current.destination)
      source.start(0, pauseTimeRef.current)

      sourceNodeRef.current = source
      startTimeRef.current = audioContextRef.current.currentTime
      setIsPlaying(true)

      source.onended = () => {
        if (pauseTimeRef.current + (audioContextRef.current!.currentTime - startTimeRef.current) >= audioBufferRef.current!.duration) {
          setIsPlaying(false)
          setCurrentTime(0)
          pauseTimeRef.current = 0
        }
      }
    }
  }

  const handleSeek = (time: number) => {
    const wasPlaying = isPlaying

    if (wasPlaying) {
      sourceNodeRef.current?.stop()
      sourceNodeRef.current = null
      setIsPlaying(false)
    }

    setCurrentTime(time)
    pauseTimeRef.current = time

    if (wasPlaying) {
      setTimeout(() => handlePlayPause(), 0)
    }
  }

  const handleEventClick = (event: any) => {
    handleSeek(event.t0)
    setSelectedRange([event.t0, event.t1])
  }

  return (
    <div style={styles.app}>
      <AudioControls
        onAudioLoaded={handleAudioLoaded}
        currentTime={currentTime}
        duration={analysisResult?.duration || 0}
        isPlaying={isPlaying}
        onPlayPause={handlePlayPause}
        onSeek={handleSeek}
      />

      <div style={styles.mainContent}>
        <div style={styles.leftColumn}>
          <div style={styles.topRow}>
            <div style={styles.panel}>
              <div style={styles.panelHeader}>3D FRAME SPACE</div>
              {analysisResult ? (
                <FrameSpace3D
                  frames={analysisResult.frames}
                  colorMode={viewSettings.colorMode}
                  currentTime={currentTime}
                  selectedRange={selectedRange}
                />
              ) : (
                <div style={styles.placeholder}>
                  Upload audio to begin analysis
                </div>
              )}
            </div>

            <div style={styles.panel}>
              <div style={styles.panelHeader}>2D DOMAIN DESCRIPTORS</div>
              {analysisResult ? (
                <DescriptorTracks
                  frames={analysisResult.frames}
                  currentTime={currentTime}
                  selectedRange={selectedRange}
                  onTimeClick={handleSeek}
                  onRangeSelect={setSelectedRange}
                />
              ) : (
                <div style={styles.placeholder}>
                  Waiting for audio...
                </div>
              )}
            </div>
          </div>

          <div style={styles.bottomRow}>
            <div style={styles.panel}>
              <div style={styles.panelHeader}>CONNECTIVITY / EVENT GRAPH</div>
              {analysisResult ? (
                <GraphView
                  events={analysisResult.events}
                  edges={analysisResult.edges}
                  colorMode={viewSettings.colorMode}
                  selectedRange={selectedRange}
                  onEventClick={handleEventClick}
                />
              ) : (
                <div style={styles.placeholder}>
                  Graph will appear after analysis
                </div>
              )}
            </div>
          </div>
        </div>

        <ControlsPanel
          analysisSettings={analysisSettings}
          viewSettings={viewSettings}
          onAnalysisSettingsChange={setAnalysisSettings}
          onViewSettingsChange={setViewSettings}
          onReanalyze={handleReanalyze}
          isAnalyzing={isAnalyzing}
        />
      </div>

      {isAnalyzing && (
        <div style={styles.loadingOverlay}>
          <div style={styles.loadingText}>
            ANALYZING AUDIO...
          </div>
        </div>
      )}
    </div>
  )
}

const styles: Record<string, React.CSSProperties> = {
  app: {
    width: '100vw',
    height: '100vh',
    display: 'flex',
    flexDirection: 'column',
    background: '#0b0f14',
    color: '#fff',
    fontFamily: 'monospace',
    overflow: 'hidden'
  },
  mainContent: {
    flex: 1,
    display: 'flex',
    overflow: 'hidden'
  },
  leftColumn: {
    flex: 1,
    display: 'flex',
    flexDirection: 'column',
    gap: '10px',
    padding: '10px',
    overflow: 'hidden'
  },
  topRow: {
    display: 'flex',
    gap: '10px',
    height: '50%'
  },
  bottomRow: {
    display: 'flex',
    gap: '10px',
    height: '50%'
  },
  panel: {
    flex: 1,
    background: '#0d1117',
    border: '1px solid #1a3a4a',
    borderRadius: '8px',
    overflow: 'hidden',
    display: 'flex',
    flexDirection: 'column'
  },
  panelHeader: {
    background: '#161b22',
    padding: '10px',
    fontSize: '11px',
    fontWeight: 'bold',
    color: '#00ffff',
    borderBottom: '1px solid #1a3a4a'
  },
  placeholder: {
    flex: 1,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    color: '#555',
    fontSize: '14px'
  },
  loadingOverlay: {
    position: 'fixed',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    background: 'rgba(0, 0, 0, 0.8)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 1000
  },
  loadingText: {
    color: '#00ffff',
    fontSize: '24px',
    fontWeight: 'bold',
    animation: 'pulse 1.5s ease-in-out infinite'
  }
}
