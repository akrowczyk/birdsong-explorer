// STFT, noise-floor estimation and per-frame descriptors.

import { FFT, hann } from './fft'
import { DB_MIN, DB_STEP } from '../types'

const EPS = 1e-20

export function quantize(db: number): number {
  const q = Math.round((db - DB_MIN) / DB_STEP)
  return q < 0 ? 0 : q > 255 ? 255 : q
}

export interface Stage1 {
  data: Uint8Array
  nFrames: number
  nBins: number
  fftSize: number
  hop: number
  sampleRate: number
  binHz: number
  frameDt: number
  t0: number
  /** Histogram of quantized values per bin, [bin * 256 + q]. */
  hist: Uint32Array
  amplitude: Float32Array
  meanFreq: Float32Array
  bandwidth: Float32Array
  entropy: Float32Array
  goodness: Float32Array
}

export function resolveHop(fftSize: number, hopSetting: number, nSamples: number): number {
  let hop = hopSetting > 0 ? hopSetting : Math.max(64, fftSize / 8)
  // Keep the spectrogram under ~60k frames so memory stays reasonable on long files.
  while (nSamples / hop > 60000) hop *= 2
  return hop
}

export function computeStage1(
  audio: Float32Array,
  sampleRate: number,
  fftSize: number,
  hop: number,
  minFreq: number,
  maxFreq: number,
  onProgress: (pct: number) => void
): Stage1 {
  const N = fftSize
  const nBins = N / 2 + 1
  const nFrames = Math.max(1, Math.floor((Math.max(audio.length, N) - N) / hop) + 1)
  const binHz = sampleRate / N
  const win = hann(N)
  let winSum = 0
  for (let i = 0; i < N; i++) winSum += win[i]
  // Scale so that a full-scale sinusoid peaks at 0 dBFS.
  const ampScale = 2 / winSum
  const enbw = 1.5 // Hann equivalent noise bandwidth, in bins

  const kLo = Math.max(1, Math.floor(minFreq / binHz))
  const kHi = Math.min(nBins - 2, Math.ceil(maxFreq / binHz))

  // Cepstral search range for goodness of pitch: fundamentals 300 Hz – 6 kHz.
  const qMin = Math.max(3, Math.ceil(sampleRate / 6000))
  const qMax = Math.min(N / 2 - 1, Math.floor(sampleRate / 300))

  const fft = new FFT(N)
  const re = new Float64Array(N)
  const im = new Float64Array(N)
  const cre = new Float64Array(N)
  const cim = new Float64Array(N)
  const pow = new Float64Array(nBins)

  const data = new Uint8Array(nFrames * nBins)
  const hist = new Uint32Array(nBins * 256)
  const amplitude = new Float32Array(nFrames)
  const meanFreq = new Float32Array(nFrames)
  const bandwidth = new Float32Array(nFrames)
  const entropy = new Float32Array(nFrames)
  const goodness = new Float32Array(nFrames)

  const progressEvery = Math.max(1, Math.floor(nFrames / 50))

  for (let f = 0; f < nFrames; f++) {
    const off = f * hop
    for (let i = 0; i < N; i++) {
      const s = off + i < audio.length ? audio[off + i] : 0
      re[i] = s * win[i]
      im[i] = 0
    }
    fft.transform(re, im)

    const row = f * nBins
    for (let k = 0; k < nBins; k++) {
      const mag = Math.sqrt(re[k] * re[k] + im[k] * im[k]) * ampScale
      const p = mag * mag
      pow[k] = p
      const q = quantize(10 * Math.log10(p + EPS))
      data[row + k] = q
      hist[k * 256 + q]++
    }

    // Band descriptors
    let sum = 0
    let wsum = 0
    let logSum = 0
    for (let k = kLo; k <= kHi; k++) {
      const p = pow[k]
      sum += p
      wsum += p * k * binHz
      logSum += Math.log(p + EPS)
    }
    const nb = kHi - kLo + 1
    amplitude[f] = 10 * Math.log10(sum / enbw + EPS)
    const centroid = sum > 0 ? wsum / sum : NaN
    meanFreq[f] = centroid
    let vsum = 0
    for (let k = kLo; k <= kHi; k++) {
      const d = k * binHz - centroid
      vsum += pow[k] * d * d
    }
    bandwidth[f] = sum > 0 ? Math.sqrt(vsum / sum) : NaN
    const arith = sum / nb
    entropy[f] = arith > 0 ? logSum / nb - Math.log(arith + EPS) : 0

    // Real cepstrum of the log-magnitude spectrum
    for (let k = 0; k < N; k++) {
      const kk = k <= N / 2 ? k : N - k
      cre[k] = 0.5 * Math.log(pow[kk] + 1e-12)
      cim[k] = 0
    }
    fft.transform(cre, cim)
    let best = 0
    for (let q = qMin; q <= qMax; q++) {
      const v = cre[q] / N
      if (v > best) best = v
    }
    goodness[f] = best

    if (f % progressEvery === 0) onProgress(f / nFrames)
  }

  return {
    data,
    nFrames,
    nBins,
    fftSize: N,
    hop,
    sampleRate,
    binHz,
    frameDt: hop / sampleRate,
    t0: N / 2 / sampleRate,
    hist,
    amplitude,
    meanFreq,
    bandwidth,
    entropy,
    goodness
  }
}

/** Per-bin percentile of the quantized spectrogram, from the precomputed histogram. */
export function noiseFloor(s1: Stage1, percentile: number): Uint8Array {
  const out = new Uint8Array(s1.nBins)
  const target = Math.max(1, Math.round((percentile / 100) * s1.nFrames))
  for (let k = 0; k < s1.nBins; k++) {
    let acc = 0
    const base = k * 256
    let q = 0
    for (; q < 256; q++) {
      acc += s1.hist[base + q]
      if (acc >= target) break
    }
    out[k] = Math.min(255, q)
  }
  return out
}

export interface Stage2 {
  envelope: Float32Array
  peakFreq: Float32Array
  fm: Float32Array
  am: Float32Array
}

/** Noise-dependent descriptors: detection envelope, peak frequency, FM, AM. */
export function computeStage2(s1: Stage1, noiseQ: Uint8Array, minFreq: number, maxFreq: number): Stage2 {
  const { data, nFrames, nBins, binHz, frameDt, amplitude } = s1
  const kLo = Math.max(1, Math.floor(minFreq / binHz))
  const kHi = Math.min(nBins - 2, Math.ceil(maxFreq / binHz))
  const raw = new Float32Array(nFrames)
  const peakFreq = new Float32Array(nFrames)
  const fm = new Float32Array(nFrames)
  const am = new Float32Array(nFrames)

  for (let f = 0; f < nFrames; f++) {
    const row = f * nBins
    let best = -Infinity
    let bestK = -1
    let smoothBest = -Infinity
    for (let k = kLo; k <= kHi; k++) {
      const e = (data[row + k] - noiseQ[k]) * DB_STEP
      if (e > best) {
        best = e
        bestK = k
      }
      // 3-bin smoothed excess is a steadier detection statistic than a single bin
      const s =
        ((data[row + k - 1] - noiseQ[k - 1]) + (data[row + k] - noiseQ[k]) + (data[row + k + 1] - noiseQ[k + 1])) *
        (DB_STEP / 3)
      if (s > smoothBest) smoothBest = s
    }
    raw[f] = Math.max(0, smoothBest)

    if (best >= 3 && bestK > 0) {
      const a = (data[row + bestK - 1] - noiseQ[bestK - 1]) * DB_STEP
      const b = best
      const c = (data[row + bestK + 1] - noiseQ[bestK + 1]) * DB_STEP
      const denom = a - 2 * b + c
      const delta = denom !== 0 ? Math.max(-0.5, Math.min(0.5, (0.5 * (a - c)) / denom)) : 0
      peakFreq[f] = (bestK + delta) * binHz
    } else {
      peakFreq[f] = NaN
    }

    // Spectral-derivative FM over bins that clearly carry signal
    if (f > 0 && f < nFrames - 1) {
      let dt = 0
      let df = 0
      let count = 0
      const prev = row - nBins
      const next = row + nBins
      for (let k = kLo; k <= kHi; k++) {
        if ((data[row + k] - noiseQ[k]) * DB_STEP < 6) continue
        dt += Math.abs(data[next + k] - data[prev + k])
        df += Math.abs(data[row + k + 1] - data[row + k - 1])
        count++
      }
      fm[f] = count >= 2 ? (Math.atan2(dt, df) * 180) / Math.PI : NaN
      am[f] = (amplitude[f + 1] - amplitude[f - 1]) / (2 * frameDt * 1000)
    } else {
      fm[f] = NaN
      am[f] = 0
    }
  }

  // Light temporal smoothing (~3 ms) of the envelope
  const w = Math.max(1, Math.round(0.003 / frameDt))
  const envelope = new Float32Array(nFrames)
  let acc = 0
  let cnt = 0
  for (let i = 0; i < Math.min(nFrames, w); i++) {
    acc += raw[i]
    cnt++
  }
  for (let f = 0; f < nFrames; f++) {
    const add = f + w
    if (add < nFrames) {
      acc += raw[add]
      cnt++
    }
    const drop = f - w - 1
    if (drop >= 0) {
      acc -= raw[drop]
      cnt--
    }
    envelope[f] = acc / cnt
  }

  return { envelope, peakFreq, fm, am }
}

export function percentile(values: ArrayLike<number>, p: number): number {
  const arr: number[] = []
  for (let i = 0; i < values.length; i++) if (Number.isFinite(values[i])) arr.push(values[i])
  if (arr.length === 0) return NaN
  arr.sort((a, b) => a - b)
  const idx = Math.min(arr.length - 1, Math.max(0, (p / 100) * (arr.length - 1)))
  const lo = Math.floor(idx)
  const hi = Math.ceil(idx)
  return arr[lo] + (arr[hi] - arr[lo]) * (idx - lo)
}

export interface Segmentation {
  segments: [number, number][]
  baseline: number
  onset: number
  offset: number
}

/** Hysteresis segmentation of the detection envelope into syllables (frame ranges, inclusive). */
export function segment(
  envelope: Float32Array,
  frameDt: number,
  thresholdDb: number,
  hysteresisDb: number,
  minGapMs: number,
  minDurMs: number,
  valleyDb: number,
  trimDb = 30
): Segmentation {
  const baseline = percentile(envelope, 20)
  const onset = baseline + thresholdDb
  const offset = Math.max(baseline + 1.5, onset - hysteresisDb)
  const n = envelope.length
  const raw: [number, number][] = []
  let f = 0
  while (f < n) {
    if (envelope[f] > onset) {
      let start = f
      // Backtrack to where the rise crossed the offset level
      while (start > 0 && envelope[start - 1] > offset && (raw.length === 0 || start - 1 > raw[raw.length - 1][1])) start--
      let end = f
      while (end + 1 < n && envelope[end + 1] > offset) end++
      raw.push([start, end])
      f = end + 1
    } else {
      f++
    }
  }

  const minGap = minGapMs / 1000 / frameDt
  const merged: [number, number][] = []
  for (const s of raw) {
    const last = merged[merged.length - 1]
    if (last && s[0] - last[1] - 1 < minGap) last[1] = s[1]
    else merged.push([s[0], s[1]])
  }

  // Split at deep valleys: two notes separated by a brief gap often never fall below the
  // offset level because the analysis window smears energy across the gap.
  const split: [number, number][] = []
  const stack = merged.slice().reverse()
  while (stack.length) {
    const [a, b] = stack.pop()!
    let best = -1
    let bestDepth = valleyDb
    const rightMax = new Float32Array(b - a + 1)
    let rm = -Infinity
    for (let f = b; f >= a; f--) {
      rm = Math.max(rm, envelope[f])
      rightMax[f - a] = rm
    }
    let leftMax = envelope[a]
    for (let f = a + 1; f < b; f++) {
      const v = envelope[f]
      if (v <= envelope[f - 1] && v <= envelope[f + 1]) {
        const depth = Math.min(leftMax, rightMax[f + 1 - a]) - v
        if (depth > bestDepth) {
          bestDepth = depth
          best = f
        }
      }
      leftMax = Math.max(leftMax, v)
    }
    if (best > 0) {
      stack.push([best + 1, b])
      stack.push([a, best - 1])
    } else split.push([a, b])
  }

  // Trim window smear: drop edge frames far below the syllable's own peak.
  const trimmed = split.map(([a, b]): [number, number] => {
    let peak = -Infinity
    for (let f = a; f <= b; f++) peak = Math.max(peak, envelope[f])
    const floor = Math.max(offset, peak - trimDb)
    while (a < b && envelope[a] < floor) a++
    while (b > a && envelope[b] < floor) b--
    return [a, b]
  })

  const minDur = minDurMs / 1000 / frameDt
  return {
    segments: trimmed.filter(s => s[1] - s[0] + 1 >= minDur),
    baseline,
    onset,
    offset
  }
}
