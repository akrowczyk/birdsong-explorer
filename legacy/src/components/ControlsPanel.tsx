import type { AnalysisSettings, ViewSettings } from '../types'

interface ControlsPanelProps {
  analysisSettings: AnalysisSettings
  viewSettings: ViewSettings
  onAnalysisSettingsChange: (settings: AnalysisSettings) => void
  onViewSettingsChange: (settings: ViewSettings) => void
  onReanalyze: () => void
  isAnalyzing: boolean
}

export function ControlsPanel({
  analysisSettings,
  viewSettings,
  onAnalysisSettingsChange,
  onViewSettingsChange,
  onReanalyze,
  isAnalyzing
}: ControlsPanelProps) {
  return (
    <div style={styles.container}>
      <div style={styles.section}>
        <h3 style={styles.sectionTitle}>ANALYSIS</h3>

        <label style={styles.label}>
          FFT Size
          <select
            value={analysisSettings.fftSize}
            onChange={(e) => onAnalysisSettingsChange({
              ...analysisSettings,
              fftSize: parseInt(e.target.value) as 1024 | 2048 | 4096
            })}
            style={styles.select}
          >
            <option value={1024}>1024</option>
            <option value={2048}>2048</option>
            <option value={4096}>4096</option>
          </select>
        </label>

        <label style={styles.label}>
          Hop Length
          <select
            value={analysisSettings.hopLength}
            onChange={(e) => onAnalysisSettingsChange({
              ...analysisSettings,
              hopLength: parseInt(e.target.value) as 128 | 256 | 512
            })}
            style={styles.select}
          >
            <option value={128}>128</option>
            <option value={256}>256</option>
            <option value={512}>512</option>
          </select>
        </label>

        <label style={styles.label}>
          Min Freq (Hz)
          <input
            type="number"
            value={analysisSettings.minFreq}
            onChange={(e) => onAnalysisSettingsChange({
              ...analysisSettings,
              minFreq: parseInt(e.target.value)
            })}
            style={styles.input}
          />
        </label>

        <label style={styles.label}>
          Max Freq (Hz)
          <input
            type="number"
            value={analysisSettings.maxFreq}
            onChange={(e) => onAnalysisSettingsChange({
              ...analysisSettings,
              maxFreq: parseInt(e.target.value)
            })}
            style={styles.input}
          />
        </label>

        <label style={styles.label}>
          Event Threshold
          <select
            value={analysisSettings.eventThreshold}
            onChange={(e) => {
              const val = e.target.value
              onAnalysisSettingsChange({
                ...analysisSettings,
                eventThreshold: val === 'auto' ? 'auto' : parseFloat(val)
              })
            }}
            style={styles.select}
          >
            <option value="auto">Auto</option>
            <option value="0.01">0.01</option>
            <option value="0.05">0.05</option>
            <option value="0.1">0.1</option>
            <option value="0.2">0.2</option>
          </select>
        </label>

        <button
          onClick={onReanalyze}
          disabled={isAnalyzing}
          style={styles.button}
        >
          {isAnalyzing ? 'ANALYZING...' : 'RE-ANALYZE'}
        </button>
      </div>

      <div style={styles.section}>
        <h3 style={styles.sectionTitle}>VIEW</h3>

        <label style={styles.label}>
          Color Mode
          <select
            value={viewSettings.colorMode}
            onChange={(e) => onViewSettingsChange({
              ...viewSettings,
              colorMode: e.target.value as 'time' | 'domFreq' | 'cluster' | 'energy'
            })}
            style={styles.select}
          >
            <option value="time">Time</option>
            <option value="domFreq">Dominant Freq</option>
            <option value="energy">Energy</option>
            <option value="cluster">Cluster</option>
          </select>
        </label>

        <label style={styles.label}>
          Show Mode
          <select
            value={viewSettings.showMode}
            onChange={(e) => onViewSettingsChange({
              ...viewSettings,
              showMode: e.target.value as 'frames' | 'events' | 'both'
            })}
            style={styles.select}
          >
            <option value="frames">Frames Only</option>
            <option value="events">Events Only</option>
            <option value="both">Both</option>
          </select>
        </label>

        <label style={styles.label}>
          Edge Mode
          <select
            value={viewSettings.edgeMode}
            onChange={(e) => onViewSettingsChange({
              ...viewSettings,
              edgeMode: e.target.value as 'knn' | 'threshold'
            })}
            style={styles.select}
          >
            <option value="knn">K-Nearest</option>
            <option value="threshold">Threshold</option>
          </select>
        </label>

        <label style={styles.label}>
          Edge Density
          <input
            type="range"
            min={viewSettings.edgeMode === 'knn' ? 1 : 0}
            max={viewSettings.edgeMode === 'knn' ? 10 : 1}
            step={viewSettings.edgeMode === 'knn' ? 1 : 0.1}
            value={viewSettings.edgeDensity}
            onChange={(e) => onViewSettingsChange({
              ...viewSettings,
              edgeDensity: parseFloat(e.target.value)
            })}
            style={styles.slider}
          />
          <span style={styles.sliderValue}>{viewSettings.edgeDensity.toFixed(1)}</span>
        </label>
      </div>
    </div>
  )
}

const styles: Record<string, React.CSSProperties> = {
  container: {
    background: '#0d1117',
    padding: '15px',
    borderLeft: '1px solid #1a3a4a',
    overflowY: 'auto',
    height: '100%',
    width: '250px'
  },
  section: {
    marginBottom: '25px'
  },
  sectionTitle: {
    color: '#00ffff',
    fontSize: '12px',
    fontFamily: 'monospace',
    marginBottom: '15px',
    borderBottom: '1px solid #1a3a4a',
    paddingBottom: '5px'
  },
  label: {
    display: 'flex',
    flexDirection: 'column',
    gap: '5px',
    marginBottom: '12px',
    color: '#888',
    fontSize: '11px',
    fontFamily: 'monospace'
  },
  select: {
    background: '#1a1e26',
    color: '#fff',
    border: '1px solid #1a3a4a',
    borderRadius: '4px',
    padding: '6px',
    fontSize: '11px',
    fontFamily: 'monospace',
    outline: 'none'
  },
  input: {
    background: '#1a1e26',
    color: '#fff',
    border: '1px solid #1a3a4a',
    borderRadius: '4px',
    padding: '6px',
    fontSize: '11px',
    fontFamily: 'monospace',
    outline: 'none'
  },
  slider: {
    width: '100%',
    marginTop: '5px'
  },
  sliderValue: {
    color: '#00ffff',
    fontSize: '11px',
    fontFamily: 'monospace'
  },
  button: {
    width: '100%',
    padding: '8px',
    background: '#00ffff',
    color: '#0b0f14',
    border: 'none',
    borderRadius: '4px',
    cursor: 'pointer',
    fontWeight: 'bold',
    fontSize: '11px',
    fontFamily: 'monospace',
    marginTop: '10px'
  }
}
