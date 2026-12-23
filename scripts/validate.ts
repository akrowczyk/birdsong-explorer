// Sanity check for the analysis pipeline: synthesize a song with a known structure
// (A = upsweep, B = flat whistle, C = fast downsweep ×3, D = harmonic stack), bury it in
// noise, and confirm we recover the syllables, the four types and the sequence.
// Run with: npm run validate

import { encodeWave } from '../src/lib/export'
import { analyze } from '../src/dsp/pipeline'
import { DEFAULT_SETTINGS } from '../src/types'

const sr = 44100
const SONG = ['A', 'B', 'C', 'C', 'C', 'D']
const N_SONGS = 6

let seed = 1
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647
const x = new Float32Array(Math.ceil(sr * (N_SONGS * 2.2 + 1)))
for (let i = 0; i < x.length; i++) x[i] = (rnd() - 0.5) * 0.004

function tone(start: number, dur: number, f: (u: number) => number, harmonics = [1]) {
  let ph = 0
  const n = Math.round(dur * sr)
  const s0 = Math.round(start * sr)
  for (let i = 0; i < n; i++) {
    const u = i / n
    ph += (2 * Math.PI * f(u)) / sr
    const env = Math.sin(Math.PI * u) ** 0.5 * 0.3
    let v = 0
    harmonics.forEach((a, h) => (v += a * Math.sin(ph * (h + 1))))
    x[s0 + i] += env * v
  }
}

let t = 0.5
for (let b = 0; b < N_SONGS; b++) {
  for (const s of SONG) {
    const j = 1 + (rnd() - 0.5) * 0.08
    const dur = { A: 0.08, B: 0.05, C: 0.03, D: 0.12 }[s]! * j
    if (s === 'A') tone(t, dur, u => 2000 + 2000 * u)
    if (s === 'B') tone(t, dur, () => 5000 * j)
    if (s === 'C') tone(t, dur, u => 7000 - 2000 * u)
    if (s === 'D') tone(t, dur, () => 1500, [1, 0.7, 0.5, 0.3])
    t += dur + 0.03
  }
  t += 1.4
}

const r = analyze(x, 1, sr, DEFAULT_SETTINGS, () => {})
const failures: string[] = []
const check = (ok: boolean, msg: string) => {
  console.log(`${ok ? '✓' : '✗'} ${msg}`)
  if (!ok) failures.push(msg)
}

check(r.syllables.length === SONG.length * N_SONGS, `syllables: ${r.syllables.length} (expected ${SONG.length * N_SONGS})`)
check(r.types.length === 4, `syllable types: ${r.types.length} (expected 4), silhouette ${r.summary.silhouette.toFixed(2)}`)
check(r.bouts.length === N_SONGS, `songs: ${r.bouts.length} (expected ${N_SONGS})`)
const patterns = new Set(r.bouts.map(b => b.sequence.join('')))
check(patterns.size === 1 && patterns.has('ABCCCD'), `sequence: ${[...patterns].join(', ')} (expected ABCCCD)`)
const shapes = Object.fromEntries(r.types.map(ty => [ty.label, ty.shape]))
check(shapes.A === 'upsweep' && shapes.B === 'flat' && shapes.C === 'downsweep', `shapes: ${JSON.stringify(shapes)}`)
const durOk = r.types.every((ty, i) => Math.abs(ty.meanDuration - [0.08, 0.05, 0.03, 0.12][i]) < 0.012)
check(durOk, `durations (ms): ${r.types.map(ty => Math.round(ty.meanDuration * 1000)).join(', ')} (expected ≈ 80, 50, 30, 120)`)
console.log(`analysis time: ${Object.values(r.timings).reduce((a, b) => a + b, 0).toFixed(0)} ms`)

// A stereo excerpt with nonzero start and distinct samples in each channel.
const channels = [Float32Array.of(0, -1, 0.5, 0), Float32Array.of(0, 1, -0.5, 0)]
const audio = {
  sampleRate: sr,
  length: 4,
  numberOfChannels: channels.length,
  getChannelData: (c: number) => channels[c]
} as AudioBuffer
const clip = new DataView(encodeWave(audio, [1 / sr, 3 / sr]))
check(clip.byteLength === 52 && clip.getUint32(40, true) === 8 && clip.getUint32(24, true) === sr,
  'WAV duration and sample rate match the selection')
check(clip.getUint16(22, true) === 2 && [-32768, 32767, 16384, -16384].every((x, i) => clip.getInt16(44 + 2 * i, true) === x),
  'WAV preserves stereo channel order and PCM levels')
check(encodeWave(audio, null).byteLength === 60, 'full recording export includes every frame')

if (failures.length) {
  console.error(`\n${failures.length} check(s) failed`)
  process.exit(1)
}
