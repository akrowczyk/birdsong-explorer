import { useRef, useState } from 'react'

interface AudioControlsProps {
  onAudioLoaded: (audioBuffer: AudioBuffer, audioContext: AudioContext) => void
  currentTime: number
  duration: number
  isPlaying: boolean
  onPlayPause: () => void
  onSeek: (time: number) => void
}

export function AudioControls({
  onAudioLoaded,
  currentTime,
  duration,
  isPlaying,
  onPlayPause,
  onSeek
}: AudioControlsProps) {
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [isLoading, setIsLoading] = useState(false)
  const [fileName, setFileName] = useState<string | null>(null)

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    setIsLoading(true)
    setFileName(file.name)

    try {
      const audioContext = new AudioContext({ sampleRate: 48000 })
      const arrayBuffer = await file.arrayBuffer()
      const audioBuffer = await audioContext.decodeAudioData(arrayBuffer)

      onAudioLoaded(audioBuffer, audioContext)
    } catch (error) {
      console.error('Error loading audio:', error)
      alert('Failed to load audio file')
    } finally {
      setIsLoading(false)
    }
  }

  const formatTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60)
    const secs = Math.floor(seconds % 60)
    return `${mins}:${secs.toString().padStart(2, '0')}`
  }

  const handleSeekBarChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const time = parseFloat(e.target.value)
    onSeek(time)
  }

  return (
    <div style={styles.container}>
      <div style={styles.topRow}>
        <input
          ref={fileInputRef}
          type="file"
          accept="audio/*"
          onChange={handleFileUpload}
          style={{ display: 'none' }}
        />
        <button
          onClick={() => fileInputRef.current?.click()}
          style={styles.uploadButton}
          disabled={isLoading}
        >
          {isLoading ? 'LOADING...' : fileName ? 'CHANGE FILE' : 'UPLOAD AUDIO'}
        </button>
        {fileName && <span style={styles.fileName}>{fileName}</span>}
      </div>

      {duration > 0 && (
        <div style={styles.playbackRow}>
          <button
            onClick={onPlayPause}
            style={styles.playButton}
          >
            {isPlaying ? '⏸' : '▶'}
          </button>
          <span style={styles.time}>{formatTime(currentTime)}</span>
          <input
            type="range"
            min={0}
            max={duration}
            step={0.01}
            value={currentTime}
            onChange={handleSeekBarChange}
            style={styles.seekBar}
          />
          <span style={styles.time}>{formatTime(duration)}</span>
        </div>
      )}
    </div>
  )
}

const styles: Record<string, React.CSSProperties> = {
  container: {
    padding: '10px',
    background: '#0d1117',
    borderBottom: '1px solid #1a3a4a',
    display: 'flex',
    flexDirection: 'column',
    gap: '10px'
  },
  topRow: {
    display: 'flex',
    alignItems: 'center',
    gap: '15px'
  },
  uploadButton: {
    padding: '8px 16px',
    background: '#00ffff',
    color: '#0b0f14',
    border: 'none',
    borderRadius: '4px',
    cursor: 'pointer',
    fontWeight: 'bold',
    fontSize: '12px',
    fontFamily: 'monospace'
  },
  fileName: {
    color: '#888',
    fontSize: '12px',
    fontFamily: 'monospace'
  },
  playbackRow: {
    display: 'flex',
    alignItems: 'center',
    gap: '10px'
  },
  playButton: {
    width: '40px',
    height: '40px',
    background: '#00ffff',
    color: '#0b0f14',
    border: 'none',
    borderRadius: '50%',
    cursor: 'pointer',
    fontSize: '18px',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center'
  },
  time: {
    color: '#00ffff',
    fontSize: '14px',
    fontFamily: 'monospace',
    minWidth: '45px'
  },
  seekBar: {
    flex: 1,
    height: '4px',
    background: '#1a3a4a',
    outline: 'none',
    cursor: 'pointer'
  }
}
