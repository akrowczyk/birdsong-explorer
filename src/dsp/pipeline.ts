// Full analysis pipeline with stage caching so re-tuning detection or clustering is fast.

import type {
  AnalysisResult,
  AnalysisSettings,
  ContourShape,
  Embedding,
  FrameFeatures,
  Summary,
  Syllable,
  SyllableType
} from '../types'
import { DB_MIN, DB_STEP } from '../types'
import { computeStage1, computeStage2, noiseFloor, percentile, resolveHop, segment, type Stage1, type Stage2 } from './spectral'
import { measureSyllables } from './syllables'
import { clusterSyllables, standardize, syllableFeatureMatrix, typeLabel } from './cluster'
import { groupBouts, sequenceStats } from './sequence'
import { pca3 } from './linalg'

type Progress = (stage: string, pct: number) => void

interface Cache {
  audioId: number
  key1: string
  s1: Stage1
  key2: string
  noiseQ: Uint8Array
  s2: Stage2
}

let cache: Cache | null = null

export function analyze(
  audio: Float32Array,
  audioId: number,
  sampleRate: number,
  settings: AnalysisSettings,
  progress: Progress
): AnalysisResult {
  const timings: Record<string, number> = {}
  let t = performance.now()
  const lap = (name: string) => {
    const now = performance.now()
    timings[name] = now - t
    t = now
  }

  const duration = audio.length / sampleRate
  const maxFreq = Math.min(settings.maxFreq, sampleRate / 2 - 1)
  const minFreq = Math.max(0, Math.min(settings.minFreq, maxFreq - 100))
  const hop = resolveHop(settings.fftSize, settings.hopSize, audio.length)

  const key1 = [settings.fftSize, hop, minFreq, maxFreq, sampleRate].join('|')
  if (!cache || cache.audioId !== audioId || cache.key1 !== key1) {
    progress('Spectrogram', 0)
    const s1 = computeStage1(audio, sampleRate, settings.fftSize, hop, minFreq, maxFreq, p => progress('Spectrogram', p))
    cache = { audioId, key1, s1, key2: '', noiseQ: new Uint8Array(0), s2: null as unknown as Stage2 }
    lap('spectrogram')
  }
  const key2 = String(settings.noisePercentile)
  if (cache.key2 !== key2) {
    progress('Noise floor', 0)
    cache.noiseQ = noiseFloor(cache.s1, settings.noisePercentile)
    cache.s2 = computeStage2(cache.s1, cache.noiseQ, minFreq, maxFreq)
    cache.key2 = key2
    lap('noise+features')
  }
  const { s1, s2, noiseQ } = cache

  progress('Segmenting', 0)
  const seg = segment(s2.envelope, s1.frameDt, settings.thresholdDb, settings.hysteresisDb, settings.minGapMs, settings.minSyllableMs, settings.valleyDb)
  const syllables = measureSyllables(seg.segments, s1, s2, noiseQ, seg.offset, minFreq, maxFreq, duration)
  lap('segmentation')

  progress('Clustering', 0)
  const cl = clusterSyllables(syllables, settings.clusterMode, settings.clusterCount, settings.maxClusters, settings.clusterCutoff)
  syllables.forEach((s, i) => {
    s.type = cl.labels[i]
    s.label = typeLabel(s.type)
    s.typicality = cl.perSample[i] ?? 0
  })
  lap('clustering')

  progress('Sequences', 0)
  const bouts = groupBouts(syllables, settings.boutGapMs)
  const types = buildTypes(syllables, cl.k)
  const sequence = sequenceStats(syllables, bouts, cl.k)
  lap('sequence')

  const syllableIndex = new Int32Array(s1.nFrames).fill(-1)
  for (const s of syllables) for (let f = s.frame0; f <= s.frame1; f++) syllableIndex[f] = s.index

  progress('Embedding', 0)
  const embedding = buildEmbedding(s1, s2, syllables, syllableIndex)
  lap('embedding')

  const features: FrameFeatures = {
    amplitude: s1.amplitude,
    envelope: s2.envelope,
    peakFreq: s2.peakFreq,
    meanFreq: s1.meanFreq,
    bandwidth: s1.bandwidth,
    entropy: s1.entropy,
    fm: s2.fm,
    am: s2.am,
    goodness: s1.goodness,
    syllable: syllableIndex
  }

  const summary = buildSummary(syllables, bouts, types.length, duration, s1, noiseQ, minFreq, maxFreq, cl.silhouette, seg)

  return {
    settings: { ...settings, minFreq, maxFreq, hopSize: hop },
    duration,
    spectrogram: {
      data: s1.data,
      nFrames: s1.nFrames,
      nBins: s1.nBins,
      fftSize: s1.fftSize,
      hop: s1.hop,
      sampleRate,
      binHz: s1.binHz,
      frameDt: s1.frameDt,
      t0: s1.t0,
      noiseQ
    },
    features,
    syllables,
    types,
    bouts,
    sequence,
    summary,
    embedding,
    clusterScores: cl.scores,
    timings
  }
}

function mode<T>(xs: T[]): T {
  const m = new Map<T, number>()
  let best = xs[0]
  let bc = 0
  for (const x of xs) {
    const c = (m.get(x) ?? 0) + 1
    m.set(x, c)
    if (c > bc) { bc = c; best = x }
  }
  return best
}

function buildTypes(syls: Syllable[], k: number): SyllableType[] {
  const types: SyllableType[] = []
  for (let c = 0; c < k; c++) {
    const members = syls.filter(s => s.type === c)
    if (members.length === 0) continue
    const durs = members.map(s => s.duration)
    const md = durs.reduce((a, b) => a + b, 0) / durs.length
    const sd = Math.sqrt(durs.reduce((a, b) => a + (b - md) ** 2, 0) / Math.max(1, durs.length - 1))
    const medoid = members.reduce((best, s) => (s.typicality > best.typicality ? s : best), members[0])
    const contour = members[0].contour.map((_, i) => {
      // geometric mean keeps the average contour musically meaningful
      const logs = members.map(s => Math.log2(Math.max(50, s.contour[i])))
      return Math.pow(2, logs.reduce((a, b) => a + b, 0) / logs.length)
    })
    const avg = (f: (s: Syllable) => number) => {
      const v = members.map(f).filter(Number.isFinite)
      return v.length ? v.reduce((a, b) => a + b, 0) / v.length : NaN
    }
    types.push({
      id: c,
      label: typeLabel(c),
      count: members.length,
      members: members.map(s => s.index),
      medoid: medoid.index,
      meanDuration: md,
      sdDuration: sd,
      meanPeakFreq: avg(s => s.meanPeakFreq),
      lowFreq: avg(s => s.lowFreq),
      highFreq: avg(s => s.highFreq),
      meanEntropy: avg(s => s.meanEntropy),
      meanFM: avg(s => s.meanFM),
      shape: mode(members.map(s => s.shape)) as ContourShape,
      cohesion: avg(s => s.typicality),
      contour
    })
  }
  return types
}

function buildEmbedding(s1: Stage1, s2: Stage2, syls: Syllable[], sylIndex: Int32Array): Embedding {
  const voiced: number[] = []
  for (let f = 0; f < s1.nFrames; f++) if (sylIndex[f] >= 0 && Number.isFinite(s2.peakFreq[f])) voiced.push(f)
  const stride = Math.max(1, Math.ceil(voiced.length / 20000))
  const frames = voiced.filter((_, i) => i % stride === 0)
  const l2 = (x: number) => Math.log2(Math.max(50, x))
  const frameRows = standardize(
    frames.map(f => [
      s1.amplitude[f],
      l2(s2.peakFreq[f]),
      l2(s1.meanFreq[f]),
      s1.bandwidth[f],
      s1.entropy[f],
      s2.fm[f],
      s1.goodness[f]
    ])
  )
  const fp = pca3(frameRows)

  let sp: { coords: Float32Array; variance: number[] } = { coords: new Float32Array(0), variance: [0, 0, 0] }
  if (syls.length >= 2) {
    const feats = syllableFeatureMatrix(syls)
    const contours = standardize(syls.map(s => s.contour.map(l2)))
    const rows = feats.map((r, i) => [...r, ...contours[i].map(v => v * 0.5)])
    sp = pca3(rows)
  } else if (syls.length === 1) {
    sp = { coords: new Float32Array(3), variance: [0, 0, 0] }
  }

  return {
    frameCoords: fp.coords,
    frameIndex: Uint32Array.from(frames),
    frameVariance: fp.variance,
    syllableCoords: sp.coords,
    syllableVariance: sp.variance
  }
}

function buildSummary(
  syls: Syllable[],
  bouts: ReturnType<typeof groupBouts>,
  typeCount: number,
  duration: number,
  s1: Stage1,
  noiseQ: Uint8Array,
  minFreq: number,
  maxFreq: number,
  silhouette: number,
  seg: { baseline: number; onset: number; offset: number }
): Summary {
  const durs = syls.map(s => s.duration)
  const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0)
  const md = mean(durs)
  const sd = Math.sqrt(durs.reduce((a, b) => a + (b - md) ** 2, 0) / Math.max(1, durs.length - 1))
  const gaps = syls.map(s => s.gapAfter).filter((g): g is number => g !== null)
  const boutDur = bouts.map(b => b.t1 - b.t0)
  const inBout = boutDur.reduce((a, b) => a + b, 0)

  const kLo = Math.max(1, Math.floor(minFreq / s1.binHz))
  const kHi = Math.min(s1.nBins - 2, Math.ceil(maxFreq / s1.binHz))
  let noisePow = 0
  for (let k = kLo; k <= kHi; k++) noisePow += Math.pow(10, (DB_MIN + noiseQ[k] * DB_STEP) / 10)

  return {
    duration,
    syllableCount: syls.length,
    typeCount,
    boutCount: bouts.length,
    syllableRate: inBout > 0 ? syls.length / inBout : 0,
    meanSyllableDuration: md,
    sdSyllableDuration: sd,
    meanGap: mean(gaps),
    meanBoutDuration: mean(boutDur),
    meanSyllablesPerBout: bouts.length ? syls.length / bouts.length : 0,
    freqLow: syls.length ? percentile(syls.map(s => s.lowFreq), 5) : NaN,
    freqHigh: syls.length ? percentile(syls.map(s => s.highFreq), 95) : NaN,
    medianPeakFreq: syls.length ? percentile(syls.map(s => s.peakFreq), 50) : NaN,
    meanEntropy: mean(syls.map(s => s.meanEntropy).filter(Number.isFinite)),
    noiseFloorDb: 10 * Math.log10(noisePow / 1.5 + 1e-20),
    medianSnr: syls.length ? percentile(syls.map(s => s.snr), 50) : NaN,
    silhouette,
    envelopeBaseline: seg.baseline,
    onsetThreshold: seg.onset,
    offsetThreshold: seg.offset
  }
}
