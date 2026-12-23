// Shared types between the analysis worker and the UI.

export interface AnalysisSettings {
  fftSize: 256 | 512 | 1024 | 2048
  /** Hop in samples; 0 = automatic (fftSize / 8, grown for long files). */
  hopSize: number
  /** Analysis band (Hz). Energy outside is ignored for features and detection. */
  minFreq: number
  maxFreq: number
  /** Per-bin percentile used as the stationary noise floor. */
  noisePercentile: number
  /** Syllable onset threshold, in dB above the envelope baseline. */
  thresholdDb: number
  /** Offset threshold = onset − hysteresis. */
  hysteresisDb: number
  minSyllableMs: number
  /** Gaps shorter than this are bridged (one syllable). */
  minGapMs: number
  /** Split a syllable at an envelope dip at least this deep (dB) below the peaks on both sides. */
  valleyDb: number
  /** Silences longer than this separate songs/bouts. */
  boutGapMs: number
  /** auto = best silhouette; cutoff = cut the dendrogram at a relative distance; fixed = k types. */
  clusterMode: 'auto' | 'fixed' | 'cutoff'
  clusterCount: number
  clusterCutoff: number
  maxClusters: number
}

export const DEFAULT_SETTINGS: AnalysisSettings = {
  fftSize: 512,
  hopSize: 0,
  minFreq: 1000,
  maxFreq: 11000,
  noisePercentile: 30,
  thresholdDb: 10,
  hysteresisDb: 4,
  minSyllableMs: 12,
  minGapMs: 6,
  valleyDb: 12,
  boutGapMs: 400,
  clusterMode: 'auto',
  clusterCount: 6,
  clusterCutoff: 0.9,
  maxClusters: 12
}

export interface Spectrogram {
  /** Quantized dB, row-major [frame * nBins + bin]. dB = DB_MIN + q * DB_STEP. */
  data: Uint8Array
  nFrames: number
  nBins: number
  fftSize: number
  hop: number
  sampleRate: number
  binHz: number
  /** Seconds between frames. */
  frameDt: number
  /** Time of frame 0's centre. */
  t0: number
  /** Per-bin noise floor in the same quantized units. */
  noiseQ: Uint8Array
}

export const DB_MIN = -127.5
export const DB_STEP = 0.5

/** Per-frame descriptor tracks (Sound Analysis Pro–style), NaN where undefined. */
export interface FrameFeatures {
  /** Band power, dBFS. */
  amplitude: Float32Array
  /** Detection envelope: dB above per-bin noise floor (smoothed). */
  envelope: Float32Array
  /** Peak frequency of the noise-subtracted spectrum, Hz. */
  peakFreq: Float32Array
  /** Spectral centroid of band power, Hz. */
  meanFreq: Float32Array
  /** Spectral spread (std-dev around the centroid), Hz. */
  bandwidth: Float32Array
  /** Wiener entropy, ln(geometric/arithmetic mean): 0 = white noise, very negative = pure tone. */
  entropy: Float32Array
  /** Frequency modulation, degrees: 0 = flat tone, 90 = vertical sweep/click. */
  fm: Float32Array
  /** Amplitude modulation, dB per ms. */
  am: Float32Array
  /** Goodness of pitch: cepstral peak (harmonic structure). */
  goodness: Float32Array
  /** Syllable index per frame, −1 if silent. */
  syllable: Int32Array
}

export type ContourShape =
  | 'upsweep'
  | 'downsweep'
  | 'flat'
  | 'arch'
  | 'U-shaped'
  | 'modulated'
  | 'broadband'
  | 'click'

export interface Syllable {
  index: number
  t0: number
  t1: number
  duration: number
  frame0: number
  frame1: number
  /** 5 % / 50 % / 95 % energy frequencies of the noise-subtracted syllable spectrum. */
  lowFreq: number
  centerFreq: number
  highFreq: number
  /** Peak frequency at the loudest frame. */
  peakFreq: number
  meanPeakFreq: number
  minPeakFreq: number
  maxPeakFreq: number
  startFreq: number
  endFreq: number
  /** Linear-regression slope of the peak contour, kHz/s. */
  slope: number
  peakAmp: number
  snr: number
  meanEntropy: number
  meanFM: number
  meanGoodness: number
  /** Peak-frequency contour resampled to CONTOUR_POINTS values, Hz. */
  contour: number[]
  shape: ContourShape
  type: number
  label: string
  /** Silhouette of this syllable in its type (−1..1): how typical it is. */
  typicality: number
  bout: number
  gapBefore: number | null
  gapAfter: number | null
}

export const CONTOUR_POINTS = 24

export interface SyllableType {
  id: number
  label: string
  count: number
  members: number[]
  medoid: number
  meanDuration: number
  sdDuration: number
  meanPeakFreq: number
  lowFreq: number
  highFreq: number
  meanEntropy: number
  meanFM: number
  shape: ContourShape
  /** Mean silhouette of members. */
  cohesion: number
  /** Mean contour, Hz. */
  contour: number[]
}

export interface Bout {
  index: number
  t0: number
  t1: number
  syllables: number[]
  /** Type labels in order, e.g. ["A","A","B","C"] */
  sequence: string[]
}

export interface NGram {
  gram: string[]
  count: number
}

export interface SequenceStats {
  /** Counts [from][to] of within-bout transitions between types. */
  transitions: number[][]
  startCounts: number[]
  endCounts: number[]
  /** Conditional entropy of the next type given the current type, bits. */
  transitionEntropy: number
  /** Maximum possible for this repertoire, log2(types). */
  maxEntropy: number
  /** Scharff & Nottebohm linearity: types / distinct transitions (1 = fully linear). */
  linearity: number
  /** Share of transitions that follow the dominant path of their source type. */
  consistency: number
  /** Share of transitions that repeat the same type. */
  repetition: number
  /** Runs of the same type. */
  phraseCount: number
  meanPhraseLength: number
  topNGrams: NGram[]
  /** Distinct bout "song types" after collapsing repeats, with counts. */
  songTypes: { pattern: string; count: number }[]
}

export interface Summary {
  duration: number
  syllableCount: number
  typeCount: number
  boutCount: number
  syllableRate: number
  meanSyllableDuration: number
  sdSyllableDuration: number
  meanGap: number
  meanBoutDuration: number
  meanSyllablesPerBout: number
  freqLow: number
  freqHigh: number
  medianPeakFreq: number
  meanEntropy: number
  noiseFloorDb: number
  medianSnr: number
  silhouette: number
  envelopeBaseline: number
  onsetThreshold: number
  offsetThreshold: number
}

export interface Embedding {
  /** Frame-level PCA of descriptor vectors (voiced frames only). */
  frameCoords: Float32Array
  frameIndex: Uint32Array
  frameVariance: number[]
  /** Syllable-level PCA of feature + contour vectors. */
  syllableCoords: Float32Array
  syllableVariance: number[]
}

export interface AnalysisResult {
  settings: AnalysisSettings
  duration: number
  spectrogram: Spectrogram
  features: FrameFeatures
  syllables: Syllable[]
  types: SyllableType[]
  bouts: Bout[]
  sequence: SequenceStats
  summary: Summary
  embedding: Embedding
  clusterScores: { k: number; silhouette: number }[]
  timings: Record<string, number>
}

export type WorkerRequest = {
  kind: 'analyze'
  jobId: number
  audioId: number
  audio?: Float32Array
  sampleRate: number
  settings: AnalysisSettings
}

export type WorkerResponse =
  | { kind: 'progress'; jobId: number; stage: string; pct: number }
  | { kind: 'result'; jobId: number; result: AnalysisResult }
  | { kind: 'error'; jobId: number; message: string }
