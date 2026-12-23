// Per-syllable measurements and contour-shape classification.

import { CONTOUR_POINTS, DB_STEP, type ContourShape, type Syllable } from '../types'
import type { Stage1, Stage2 } from './spectral'

function median3(a: number, b: number, c: number): number {
  return Math.max(Math.min(a, b), Math.min(Math.max(a, b), c))
}

function mean(xs: number[]): number {
  return xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : NaN
}

function finiteMean(arr: Float32Array, a: number, b: number): number {
  let s = 0
  let n = 0
  for (let i = a; i <= b; i++) {
    const v = arr[i]
    if (Number.isFinite(v)) {
      s += v
      n++
    }
  }
  return n ? s / n : NaN
}

export function classifyShape(contour: number[], duration: number, low: number, high: number, entropy: number): ContourShape {
  if (duration <= 0.015 && high / Math.max(low, 1) > 1.6) return 'click'
  if (entropy > -2.0) return 'broadband'
  const m = mean(contour)
  const st = contour.map(f => 12 * Math.log2(f / m))
  const lo = Math.min(...st)
  const hi = Math.max(...st)
  const range = hi - lo
  if (range < 1.5) return 'flat'

  // Count direction reversals larger than half a semitone
  let reversals = 0
  let dir = 0
  let anchor = st[0]
  for (let i = 1; i < st.length; i++) {
    const d = st[i] - anchor
    if (Math.abs(d) < 0.5) continue
    const nd = Math.sign(d)
    if (dir !== 0 && nd !== dir) reversals++
    dir = nd
    anchor = st[i]
  }
  if (reversals >= 3) return 'modulated'

  const n = st.length
  const edge = Math.max(2, Math.round(n * 0.2))
  const s = mean(st.slice(0, edge))
  const e = mean(st.slice(n - edge))
  const mid = st.slice(edge, n - edge)
  const midHi = Math.max(...mid)
  const midLo = Math.min(...mid)
  if (e - s > 0.6 * range) return 'upsweep'
  if (s - e > 0.6 * range) return 'downsweep'
  if (midHi - Math.max(s, e) > 0.35 * range) return 'arch'
  if (Math.min(s, e) - midLo > 0.35 * range) return 'U-shaped'
  return 'modulated'
}

export function measureSyllables(
  segments: [number, number][],
  s1: Stage1,
  s2: Stage2,
  noiseQ: Uint8Array,
  offsetThreshold: number,
  minFreq: number,
  maxFreq: number,
  duration: number
): Syllable[] {
  const { data, nBins, binHz, frameDt, t0: ft0 } = s1
  const kLo = Math.max(1, Math.floor(minFreq / binHz))
  const kHi = Math.min(nBins - 2, Math.ceil(maxFreq / binHz))
  const spec = new Float64Array(nBins)

  return segments.map(([a, b], index) => {
    const t0 = Math.max(0, ft0 + a * frameDt - frameDt / 2)
    const t1 = Math.min(duration, ft0 + b * frameDt + frameDt / 2)

    // Noise-subtracted summed spectrum → energy-quantile frequencies
    spec.fill(0)
    for (let f = a; f <= b; f++) {
      const row = f * nBins
      for (let k = kLo; k <= kHi; k++) {
        const ex = (data[row + k] - noiseQ[k]) * DB_STEP
        if (ex > 0) spec[k] += Math.pow(10, ex / 10) - 1
      }
    }
    let total = 0
    for (let k = kLo; k <= kHi; k++) total += spec[k]
    let acc = 0
    let low = kLo * binHz
    let center = NaN
    let high = kHi * binHz
    let gotLow = false
    for (let k = kLo; k <= kHi; k++) {
      acc += spec[k]
      if (!gotLow && acc >= total * 0.05) {
        low = k * binHz
        gotLow = true
      }
      if (Number.isNaN(center) && acc >= total * 0.5) center = k * binHz
      if (acc >= total * 0.95) {
        high = k * binHz
        break
      }
    }

    // Voiced frames: finite peak and envelope above the offset threshold
    const times: number[] = []
    const freqs: number[] = []
    let loudest = a
    for (let f = a; f <= b; f++) {
      if (s2.envelope[f] > s2.envelope[loudest]) loudest = f
      const p = s2.peakFreq[f]
      if (Number.isFinite(p) && s2.envelope[f] > offsetThreshold) {
        times.push(ft0 + f * frameDt)
        freqs.push(p)
      }
    }
    if (freqs.length === 0) {
      for (let f = a; f <= b; f++) {
        if (Number.isFinite(s2.peakFreq[f])) {
          times.push(ft0 + f * frameDt)
          freqs.push(s2.peakFreq[f])
        }
      }
    }
    if (freqs.length === 0) {
      times.push((t0 + t1) / 2)
      freqs.push(Number.isFinite(center) ? center : (low + high) / 2)
    }
    // 3-point median filter removes single-frame octave jumps
    const smooth = freqs.map((f, i) =>
      i === 0 || i === freqs.length - 1 ? f : median3(freqs[i - 1], f, freqs[i + 1])
    )

    const contour: number[] = []
    if (smooth.length === 1) {
      for (let i = 0; i < CONTOUR_POINTS; i++) contour.push(smooth[0])
    } else {
      const ta = times[0]
      const tb = times[times.length - 1]
      let j = 0
      for (let i = 0; i < CONTOUR_POINTS; i++) {
        const t = ta + ((tb - ta) * i) / (CONTOUR_POINTS - 1)
        while (j < times.length - 2 && times[j + 1] < t) j++
        const span = times[j + 1] - times[j]
        const u = span > 0 ? Math.min(1, Math.max(0, (t - times[j]) / span)) : 0
        contour.push(smooth[j] + (smooth[j + 1] - smooth[j]) * u)
      }
    }

    const edgeN = Math.min(3, smooth.length)
    const startFreq = mean(smooth.slice(0, edgeN))
    const endFreq = mean(smooth.slice(smooth.length - edgeN))

    // Least-squares slope, kHz/s
    let slope = 0
    if (smooth.length > 1) {
      const mt = mean(times)
      const mf = mean(smooth)
      let num = 0
      let den = 0
      for (let i = 0; i < smooth.length; i++) {
        num += (times[i] - mt) * (smooth[i] - mf)
        den += (times[i] - mt) ** 2
      }
      slope = den > 0 ? num / den / 1000 : 0
    }

    let peakAmp = -Infinity
    for (let f = a; f <= b; f++) peakAmp = Math.max(peakAmp, s1.amplitude[f])
    const meanEntropy = finiteMean(s1.entropy, a, b)
    const dur = t1 - t0
    const lowF = low
    const highF = Math.max(high, lowF + binHz)

    const syl: Syllable = {
      index,
      t0,
      t1,
      duration: dur,
      frame0: a,
      frame1: b,
      lowFreq: lowF,
      centerFreq: Number.isFinite(center) ? center : (lowF + highF) / 2,
      highFreq: highF,
      peakFreq: Number.isFinite(s2.peakFreq[loudest]) ? s2.peakFreq[loudest] : mean(smooth),
      meanPeakFreq: mean(smooth),
      minPeakFreq: Math.min(...smooth),
      maxPeakFreq: Math.max(...smooth),
      startFreq,
      endFreq,
      slope,
      peakAmp,
      snr: s2.envelope[loudest],
      meanEntropy,
      meanFM: finiteMean(s2.fm, a, b),
      meanGoodness: finiteMean(s1.goodness, a, b),
      contour,
      shape: classifyShape(contour, dur, lowF, highF, meanEntropy),
      type: 0,
      label: 'A',
      typicality: 0,
      bout: 0,
      gapBefore: null,
      gapAfter: null
    }
    return syl
  })
}
