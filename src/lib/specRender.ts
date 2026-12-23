// Rasterizes any time/frequency window of the quantized spectrogram into an ImageData.
// Zoomed out, each pixel takes the max over the frames/bins it covers so brief syllables never vanish.

import { DB_MIN, DB_STEP, type Spectrogram } from '../types'

export interface SpecDisplay {
  /** Subtract the per-bin noise floor before mapping to colour. */
  denoise: boolean
  /** dB mapped to the bottom of the colormap: absolute dBFS (raw) or dB above noise (denoise). */
  floorDb: number
  /** dB span of the colormap. */
  rangeDb: number
}

export function renderSpectrogram(
  img: ImageData,
  spec: Spectrogram,
  t0: number,
  t1: number,
  fLo: number,
  fHi: number,
  lut: Uint32Array,
  disp: SpecDisplay
) {
  const W = img.width
  const H = img.height
  const out = new Uint32Array(img.data.buffer)
  const { data, nBins, nFrames, binHz, frameDt, noiseQ } = spec

  // value index → colour, where index = q (raw) or q − noise + 255 (denoise)
  const map = new Uint32Array(disp.denoise ? 511 : 256)
  for (let i = 0; i < map.length; i++) {
    const db = disp.denoise ? (i - 255) * DB_STEP : DB_MIN + i * DB_STEP
    const u = (db - disp.floorDb) / disp.rangeDb
    map[i] = lut[Math.max(0, Math.min(255, Math.round(u * 255)))]
  }

  const kA = Math.max(0, Math.floor(fLo / binHz))
  const kB = Math.min(nBins - 1, Math.ceil(fHi / binHz))
  const col = new Int16Array(kB - kA + 1)

  // Per-row bin lookup (row 0 = top = fHi)
  const rowLo = new Int32Array(H)
  const rowHi = new Int32Array(H)
  const rowFrac = new Float32Array(H)
  for (let y = 0; y < H; y++) {
    const fTop = fHi - ((fHi - fLo) * y) / H
    const fBot = fHi - ((fHi - fLo) * (y + 1)) / H
    const bTop = fTop / binHz
    const bBot = fBot / binHz
    if (bTop - bBot > 1) {
      rowLo[y] = Math.max(kA, Math.round(bBot))
      rowHi[y] = Math.min(kB, Math.round(bTop))
      rowFrac[y] = -1
    } else {
      const b = (bTop + bBot) / 2
      const lo = Math.max(kA, Math.min(kB, Math.floor(b)))
      rowLo[y] = lo
      rowHi[y] = Math.min(kB, lo + 1)
      rowFrac[y] = b - lo
    }
  }

  const offset = disp.denoise ? 255 : 0
  for (let x = 0; x < W; x++) {
    const ta = t0 + ((t1 - t0) * x) / W
    const tb = t0 + ((t1 - t0) * (x + 1)) / W
    let fa = Math.floor((ta - spec.t0) / frameDt + 0.5)
    let fb = Math.floor((tb - spec.t0) / frameDt + 0.5)
    if (fb <= fa) fb = fa + 1
    const blank = fa >= nFrames || fb <= 0
    fa = Math.max(0, fa)
    fb = Math.min(nFrames, fb)

    if (blank) {
      for (let y = 0; y < H; y++) out[y * W + x] = map[0]
      continue
    }
    for (let k = kA; k <= kB; k++) {
      let m = -32768
      for (let f = fa; f < fb; f++) {
        const v = data[f * nBins + k] - (disp.denoise ? noiseQ[k] : 0)
        if (v > m) m = v
      }
      col[k - kA] = m + offset
    }
    for (let y = 0; y < H; y++) {
      let v: number
      if (rowFrac[y] < 0) {
        v = 0
        for (let k = rowLo[y]; k <= rowHi[y]; k++) if (col[k - kA] > v) v = col[k - kA]
      } else {
        const a = col[rowLo[y] - kA]
        const b = col[rowHi[y] - kA]
        v = Math.round(a + (b - a) * rowFrac[y])
      }
      out[y * W + x] = map[v < 0 ? 0 : v >= map.length ? map.length - 1 : v]
    }
  }
}

/** Sensible default contrast for a spectrogram. */
export function autoDisplay(spec: Spectrogram, denoise: boolean): SpecDisplay {
  if (denoise) return { denoise, floorDb: 2, rangeDb: 50 }
  // Separate the background from strong calls without hiding low-contrast recordings.
  const nq = Array.from(spec.noiseQ).sort((a, b) => a - b)
  const floor = DB_MIN + nq[Math.floor(nq.length / 2)] * DB_STEP
  let peakQ = 0
  for (const q of spec.data) peakQ = Math.max(peakQ, q)
  const peak = DB_MIN + peakQ * DB_STEP
  const floorDb = Math.max(DB_MIN, Math.round(Math.min(floor + 13, peak - 32)))
  return { denoise, floorDb, rangeDb: Math.max(20, Math.min(53, peak - floorDb)) }
}
