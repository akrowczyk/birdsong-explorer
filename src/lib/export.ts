// Exporters: syllable CSV, Raven Pro selection table, full JSON report.

import type { GuideTrack } from './guide'
import type { AnalysisResult } from '../types'

function download(name: string, data: BlobPart, type: string) {
  const url = URL.createObjectURL(new Blob([data], { type }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

const r = (x: number, d = 4) => (Number.isFinite(x) ? +x.toFixed(d) : '')

export function exportCSV(res: AnalysisResult, base: string) {
  const head = [
    'index', 'type', 'song', 'start_s', 'end_s', 'duration_ms', 'low_hz', 'center_hz', 'high_hz', 'peak_hz',
    'mean_peak_hz', 'min_peak_hz', 'max_peak_hz', 'start_hz', 'end_hz', 'slope_khz_per_s', 'peak_amp_dbfs', 'snr_db',
    'wiener_entropy', 'fm_deg', 'goodness', 'shape', 'typicality', 'gap_before_ms', 'gap_after_ms'
  ]
  const rows = res.syllables.map(s => [
    s.index + 1, s.label, s.bout + 1, r(s.t0), r(s.t1), r(s.duration * 1000, 1), r(s.lowFreq, 0), r(s.centerFreq, 0),
    r(s.highFreq, 0), r(s.peakFreq, 0), r(s.meanPeakFreq, 0), r(s.minPeakFreq, 0), r(s.maxPeakFreq, 0), r(s.startFreq, 0),
    r(s.endFreq, 0), r(s.slope, 2), r(s.peakAmp, 1), r(s.snr, 1), r(s.meanEntropy, 3), r(s.meanFM, 1), r(s.meanGoodness, 3),
    s.shape, r(s.typicality, 3), s.gapBefore === null ? '' : r(s.gapBefore * 1000, 1), s.gapAfter === null ? '' : r(s.gapAfter * 1000, 1)
  ])
  download(`${base}_syllables.csv`, [head, ...rows].map(x => x.join(',')).join('\n'), 'text/csv')
}

/** Raven Pro selection table — opens directly in Raven / Audacity-compatible tools. */
export function exportRaven(res: AnalysisResult, base: string) {
  const head = ['Selection', 'View', 'Channel', 'Begin Time (s)', 'End Time (s)', 'Low Freq (Hz)', 'High Freq (Hz)', 'Peak Freq (Hz)', 'Annotation', 'Song']
  const rows = res.syllables.map(s => [
    s.index + 1, 'Spectrogram 1', 1, r(s.t0, 6), r(s.t1, 6), r(s.lowFreq, 1), r(s.highFreq, 1), r(s.peakFreq, 1), s.label, s.bout + 1
  ])
  download(`${base}.Table.1.selections.txt`, [head, ...rows].map(x => x.join('\t')).join('\n'), 'text/plain')
}

/** Audacity label track (tab-separated start, end, label). */
export function exportAudacity(res: AnalysisResult, base: string) {
  const rows = res.syllables.map(s => `${r(s.t0, 6)}\t${r(s.t1, 6)}\t${s.label}`)
  download(`${base}_labels.txt`, rows.join('\n'), 'text/plain')
}

export function exportJSON(res: AnalysisResult, base: string, track?: GuideTrack | null) {
  const out = {
    generator: 'Birdsong Explorer',
    source: track ? {
      collection: 'Voices of Backyard Birds, Macaulay Library, Cornell Lab of Ornithology',
      species: track.species,
      sound: track.sound,
      reference: track.ref,
      url: track.url
    } : undefined,
    settings: res.settings,
    summary: res.summary,
    types: res.types,
    syllables: res.syllables,
    bouts: res.bouts,
    sequence: res.sequence,
    clusterScores: res.clusterScores
  }
  download(`${base}_analysis.json`, JSON.stringify(out, null, 2), 'application/json')
}

export function exportCanvasPNG(canvases: HTMLCanvasElement[], base: string) {
  if (canvases.length === 0) return
  const w = canvases[0].width
  const h = canvases[0].height
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const ctx = c.getContext('2d')!
  for (const src of canvases) ctx.drawImage(src, 0, 0)
  c.toBlob(b => b && download(`${base}_spectrogram.png`, b, 'image/png'))
}

/** Export decoded samples at their original playback speed, independently of the monitor controls. */
export function encodeWave(audio: AudioBuffer, range: [number, number] | null): ArrayBuffer {
  const start = range ? Math.max(0, Math.round(range[0] * audio.sampleRate)) : 0
  const end = range ? Math.min(audio.length, Math.round(range[1] * audio.sampleRate)) : audio.length
  const channels = Array.from({ length: audio.numberOfChannels }, (_, c) => audio.getChannelData(c))
  const stride = channels.length * 2
  const size = (end - start) * stride
  const buffer = new ArrayBuffer(44 + size)
  const view = new DataView(buffer)
  const tag = (offset: number, name: string) => {
    for (let i = 0; i < name.length; i++) view.setUint8(offset + i, name.charCodeAt(i))
  }
  tag(0, 'RIFF')
  view.setUint32(4, size + 36, true)
  tag(8, 'WAVEfmt ')
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true)
  view.setUint16(22, channels.length, true)
  view.setUint32(24, audio.sampleRate, true)
  view.setUint32(28, audio.sampleRate * stride, true)
  view.setUint16(32, stride, true)
  view.setUint16(34, 16, true)
  tag(36, 'data')
  view.setUint32(40, size, true)
  let offset = 44
  for (let i = start; i < end; i++) {
    for (const channel of channels) {
      const x = Math.max(-1, Math.min(1, channel[i]))
      view.setInt16(offset, Math.round(x * (x < 0 ? 32768 : 32767)), true)
      offset += 2
    }
  }
  return buffer
}

export function exportWave(audio: AudioBuffer, base: string, range: [number, number] | null) {
  const suffix = range ? '_' + range.map(t => t.toFixed(3)).join('-') : ''
  download(base + suffix + '.wav', encodeWave(audio, range), 'audio/wav')
}
