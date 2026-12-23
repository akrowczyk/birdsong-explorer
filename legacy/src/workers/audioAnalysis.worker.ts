import type { AnalysisSettings, Frame, Event, Edge } from '../types'

// FFT implementation (Cooley-Tukey radix-2)
function fft(real: Float32Array, imag: Float32Array): void {
  const n = real.length
  if (n <= 1) return

  // Bit-reversal permutation
  let j = 0
  for (let i = 0; i < n - 1; i++) {
    if (i < j) {
      [real[i], real[j]] = [real[j], real[i]];
      [imag[i], imag[j]] = [imag[j], imag[i]]
    }
    let k = n >> 1
    while (k <= j) {
      j -= k
      k >>= 1
    }
    j += k
  }

  // Cooley-Tukey decimation-in-time
  for (let len = 2; len <= n; len <<= 1) {
    const halfLen = len >> 1
    const angle = (-2 * Math.PI) / len
    const wlenReal = Math.cos(angle)
    const wlenImag = Math.sin(angle)

    for (let i = 0; i < n; i += len) {
      let wReal = 1
      let wImag = 0

      for (let j = 0; j < halfLen; j++) {
        const tReal = wReal * real[i + j + halfLen] - wImag * imag[i + j + halfLen]
        const tImag = wReal * imag[i + j + halfLen] + wImag * real[i + j + halfLen]

        real[i + j + halfLen] = real[i + j] - tReal
        imag[i + j + halfLen] = imag[i + j] - tImag
        real[i + j] += tReal
        imag[i + j] += tImag

        const nextWReal = wReal * wlenReal - wImag * wlenImag
        wImag = wReal * wlenImag + wImag * wlenReal
        wReal = nextWReal
      }
    }
  }
}

// Hann window
function hannWindow(size: number): Float32Array {
  const window = new Float32Array(size)
  for (let i = 0; i < size; i++) {
    window[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (size - 1)))
  }
  return window
}

// STFT computation
function computeSTFT(
  audio: Float32Array,
  fftSize: number,
  hopLength: number,
  sampleRate: number
): { magnitude: Float32Array[], phase: Float32Array[], times: Float32Array } {
  const window = hannWindow(fftSize)
  const numFrames = Math.floor((audio.length - fftSize) / hopLength) + 1
  const magnitude: Float32Array[] = []
  const phase: Float32Array[] = []
  const times = new Float32Array(numFrames)

  const real = new Float32Array(fftSize)
  const imag = new Float32Array(fftSize)

  for (let frame = 0; frame < numFrames; frame++) {
    const offset = frame * hopLength
    times[frame] = offset / sampleRate

    // Apply window and copy to FFT buffers
    for (let i = 0; i < fftSize; i++) {
      real[i] = (audio[offset + i] || 0) * window[i]
      imag[i] = 0
    }

    // Compute FFT
    fft(real, imag)

    // Compute magnitude and phase (only positive frequencies)
    const mag = new Float32Array(fftSize / 2 + 1)
    const phs = new Float32Array(fftSize / 2 + 1)
    for (let i = 0; i <= fftSize / 2; i++) {
      mag[i] = Math.sqrt(real[i] * real[i] + imag[i] * imag[i])
      phs[i] = Math.atan2(imag[i], real[i])
    }

    magnitude.push(mag)
    phase.push(phs)
  }

  return { magnitude, phase, times }
}

// Spectral descriptors
function computeSpectralDescriptors(
  magnitude: Float32Array,
  sampleRate: number,
  fftSize: number,
  minFreq: number,
  maxFreq: number
): {
  rms: number
  centroid: number
  spread: number
  crest: number
  flatness: number
  rolloff: number
  domFreq: number
} {
  const freqBinWidth = sampleRate / fftSize
  const minBin = Math.floor(minFreq / freqBinWidth)
  const maxBin = Math.min(Math.ceil(maxFreq / freqBinWidth), magnitude.length - 1)

  // Extract frequency range
  let sumMag = 0
  let sumPower = 0
  let maxMag = 0
  let maxBinIdx = minBin

  for (let i = minBin; i <= maxBin; i++) {
    const mag = magnitude[i]
    sumMag += mag
    sumPower += mag * mag
    if (mag > maxMag) {
      maxMag = mag
      maxBinIdx = i
    }
  }

  const numBins = maxBin - minBin + 1
  const meanMag = sumMag / numBins

  // RMS energy
  const rms = Math.sqrt(sumPower / numBins)

  // Spectral centroid
  let weightedSum = 0
  for (let i = minBin; i <= maxBin; i++) {
    const freq = i * freqBinWidth
    weightedSum += magnitude[i] * freq
  }
  const centroid = sumMag > 0 ? weightedSum / sumMag : 0

  // Spectral spread
  let spreadSum = 0
  for (let i = minBin; i <= maxBin; i++) {
    const freq = i * freqBinWidth
    const diff = freq - centroid
    spreadSum += magnitude[i] * diff * diff
  }
  const spread = sumMag > 0 ? Math.sqrt(spreadSum / sumMag) : 0

  // Spectral crest
  const crest = meanMag > 0 ? maxMag / meanMag : 0

  // Spectral flatness (geometric mean / arithmetic mean)
  let logSum = 0
  let count = 0
  for (let i = minBin; i <= maxBin; i++) {
    if (magnitude[i] > 1e-10) {
      logSum += Math.log(magnitude[i])
      count++
    }
  }
  const geometricMean = count > 0 ? Math.exp(logSum / count) : 0
  const flatness = meanMag > 0 ? geometricMean / meanMag : 0

  // Spectral rolloff (85% of energy)
  const targetEnergy = sumPower * 0.85
  let cumulativeEnergy = 0
  let rolloffBin = minBin
  for (let i = minBin; i <= maxBin; i++) {
    cumulativeEnergy += magnitude[i] * magnitude[i]
    if (cumulativeEnergy >= targetEnergy) {
      rolloffBin = i
      break
    }
  }
  const rolloff = rolloffBin * freqBinWidth

  // Dominant frequency
  const domFreq = maxBinIdx * freqBinWidth

  return { rms, centroid, spread, crest, flatness, rolloff, domFreq }
}

// PCA implementation
function computePCA(data: number[][], numComponents: number): number[][] {
  const n = data.length
  const d = data[0].length

  // Center the data
  const means = new Array(d).fill(0)
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < d; j++) {
      means[j] += data[i][j]
    }
  }
  for (let j = 0; j < d; j++) {
    means[j] /= n
  }

  const centered = data.map(row => row.map((val, j) => val - means[j]))

  // Compute covariance matrix
  const cov: number[][] = Array(d).fill(0).map(() => Array(d).fill(0))
  for (let i = 0; i < d; i++) {
    for (let j = 0; j <= i; j++) {
      let sum = 0
      for (let k = 0; k < n; k++) {
        sum += centered[k][i] * centered[k][j]
      }
      cov[i][j] = cov[j][i] = sum / (n - 1)
    }
  }

  // Power iteration for dominant eigenvectors (simplified PCA)
  const eigenvectors: number[][] = []
  for (let comp = 0; comp < numComponents; comp++) {
    let v = Array(d).fill(0).map(() => Math.random() - 0.5)

    // Normalize
    let norm = Math.sqrt(v.reduce((sum, val) => sum + val * val, 0))
    v = v.map(val => val / norm)

    // Power iteration
    for (let iter = 0; iter < 100; iter++) {
      const newV = Array(d).fill(0)
      for (let i = 0; i < d; i++) {
        for (let j = 0; j < d; j++) {
          newV[i] += cov[i][j] * v[j]
        }
      }

      // Orthogonalize against previous components
      for (const prevEigenvector of eigenvectors) {
        const dot = newV.reduce((sum, val, i) => sum + val * prevEigenvector[i], 0)
        for (let i = 0; i < d; i++) {
          newV[i] -= dot * prevEigenvector[i]
        }
      }

      norm = Math.sqrt(newV.reduce((sum, val) => sum + val * val, 0))
      if (norm < 1e-10) break
      v = newV.map(val => val / norm)
    }

    eigenvectors.push(v)
  }

  // Project data
  const projected: number[][] = []
  for (let i = 0; i < n; i++) {
    const point: number[] = []
    for (let comp = 0; comp < numComponents; comp++) {
      let val = 0
      for (let j = 0; j < d; j++) {
        val += centered[i][j] * eigenvectors[comp][j]
      }
      point.push(val)
    }
    projected.push(point)
  }

  return projected
}

// Normalize features
function normalizeFeatures(frames: Frame[]): number[][] {
  const features: number[][] = frames.map(f => [
    f.centroid,
    f.spread,
    f.crest,
    f.flatness,
    f.rolloff,
    f.rms,
    f.domFreq
  ])

  const numFeatures = features[0].length
  const mins = Array(numFeatures).fill(Infinity)
  const maxs = Array(numFeatures).fill(-Infinity)

  // Find min/max
  for (const feat of features) {
    for (let i = 0; i < numFeatures; i++) {
      mins[i] = Math.min(mins[i], feat[i])
      maxs[i] = Math.max(maxs[i], feat[i])
    }
  }

  // Normalize to [0, 1]
  return features.map(feat =>
    feat.map((val, i) => {
      const range = maxs[i] - mins[i]
      return range > 0 ? (val - mins[i]) / range : 0
    })
  )
}

// Event detection
function detectEvents(
  frames: Frame[],
  threshold: number | 'auto',
  minGapMs: number = 20,
  minDurMs: number = 10
): Event[] {
  if (frames.length === 0) return []

  // Compute energy envelope
  const energy = frames.map(f => f.rms)

  // Determine threshold
  let thr = 0
  if (threshold === 'auto') {
    const sorted = [...energy].sort((a, b) => a - b)
    const median = sorted[Math.floor(sorted.length / 2)]
    const mad = sorted.map(x => Math.abs(x - median))
    const madMedian = mad.sort((a, b) => a - b)[Math.floor(mad.length / 2)]
    thr = median + 3 * madMedian
  } else {
    thr = threshold
  }

  const thrOff = thr * 0.5

  // Detect events (temporary structure)
  interface TempEvent {
    start: number
    end: number
  }

  const events: TempEvent[] = []
  let inEvent = false
  let eventStart = 0

  for (let i = 0; i < frames.length; i++) {
    if (!inEvent && energy[i] > thr) {
      inEvent = true
      eventStart = i
    } else if (inEvent && energy[i] < thrOff) {
      inEvent = false
      const eventEnd = i
      events.push({ start: eventStart, end: eventEnd })
    }
  }

  if (inEvent) {
    events.push({ start: eventStart, end: frames.length - 1 })
  }

  // Merge close events
  const minGapFrames = minGapMs / 1000 / (frames[1].t - frames[0].t)
  const merged: TempEvent[] = []
  for (let i = 0; i < events.length; i++) {
    if (merged.length === 0) {
      merged.push(events[i])
    } else {
      const last = merged[merged.length - 1]
      if (events[i].start - last.end < minGapFrames) {
        last.end = events[i].end
      } else {
        merged.push(events[i])
      }
    }
  }

  // Filter by duration and convert to Event type
  const minDurFrames = minDurMs / 1000 / (frames[1].t - frames[0].t)
  return merged
    .filter(e => e.end - e.start >= minDurFrames)
    .map((e, idx) => {
      const eventFrames = frames.slice(e.start, e.end + 1)
      const t0 = frames[e.start].t
      const t1 = frames[e.end].t

      // Aggregate features
      const features: Record<string, number> = {
        centroid: eventFrames.reduce((sum, f) => sum + f.centroid, 0) / eventFrames.length,
        spread: eventFrames.reduce((sum, f) => sum + f.spread, 0) / eventFrames.length,
        crest: Math.max(...eventFrames.map(f => f.crest)),
        flatness: eventFrames.reduce((sum, f) => sum + f.flatness, 0) / eventFrames.length,
        rolloff: eventFrames.reduce((sum, f) => sum + f.rolloff, 0) / eventFrames.length,
        rms: Math.max(...eventFrames.map(f => f.rms)),
        domFreq: eventFrames.reduce((sum, f) => sum + f.domFreq, 0) / eventFrames.length,
        freqSlope: eventFrames.length > 1 ?
          (eventFrames[eventFrames.length - 1].domFreq - eventFrames[0].domFreq) / (t1 - t0) : 0
      }

      return {
        id: `event_${idx}`,
        t0,
        t1,
        duration: t1 - t0,
        features
      }
    })
}

// Compute edges between events
function computeEdges(events: Event[], mode: 'knn' | 'threshold', param: number): Edge[] {
  const edges: Edge[] = []

  // Extract feature vectors
  const featureKeys = Object.keys(events[0]?.features || {})
  const vectors = events.map(e => featureKeys.map(k => e.features[k]))

  // Normalize
  const numFeatures = vectors[0]?.length || 0
  const mins = Array(numFeatures).fill(Infinity)
  const maxs = Array(numFeatures).fill(-Infinity)

  for (const vec of vectors) {
    for (let i = 0; i < numFeatures; i++) {
      mins[i] = Math.min(mins[i], vec[i])
      maxs[i] = Math.max(maxs[i], vec[i])
    }
  }

  const normalized = vectors.map(vec =>
    vec.map((val, i) => {
      const range = maxs[i] - mins[i]
      return range > 0 ? (val - mins[i]) / range : 0
    })
  )

  // Compute similarities
  const similarities: { a: number; b: number; w: number }[] = []
  for (let i = 0; i < events.length; i++) {
    for (let j = i + 1; j < events.length; j++) {
      let dot = 0
      let normA = 0
      let normB = 0
      for (let k = 0; k < numFeatures; k++) {
        dot += normalized[i][k] * normalized[j][k]
        normA += normalized[i][k] * normalized[i][k]
        normB += normalized[j][k] * normalized[j][k]
      }
      const similarity = (normA > 0 && normB > 0) ? dot / (Math.sqrt(normA) * Math.sqrt(normB)) : 0
      similarities.push({ a: i, b: j, w: similarity })
    }
  }

  if (mode === 'threshold') {
    // Add edges above threshold
    for (const sim of similarities) {
      if (sim.w >= param) {
        edges.push({
          a: events[sim.a].id,
          b: events[sim.b].id,
          w: sim.w
        })
      }
    }
  } else {
    // kNN: for each event, add k nearest neighbors
    const k = Math.floor(param)
    for (let i = 0; i < events.length; i++) {
      const neighbors = similarities
        .filter(s => s.a === i || s.b === i)
        .map(s => ({ other: s.a === i ? s.b : s.a, w: s.w }))
        .sort((a, b) => b.w - a.w)
        .slice(0, k)

      for (const neighbor of neighbors) {
        const a = events[Math.min(i, neighbor.other)].id
        const b = events[Math.max(i, neighbor.other)].id
        if (!edges.find(e => e.a === a && e.b === b)) {
          edges.push({ a, b, w: neighbor.w })
        }
      }
    }
  }

  return edges
}

// Main analysis function
self.onmessage = (e: MessageEvent) => {
  console.log('Worker: Received message')
  const { audio, sampleRate, settings } = e.data as {
    audio: Float32Array
    sampleRate: number
    settings: AnalysisSettings
  }

  console.log('Worker: Starting analysis', {
    audioLength: audio.length,
    sampleRate,
    settings
  })

  try {
    // Compute STFT
    console.log('Worker: Computing STFT...')
    const { magnitude, times } = computeSTFT(
      audio,
      settings.fftSize,
      settings.hopLength,
      sampleRate
    )
    console.log('Worker: STFT complete', {
      frameCount: magnitude.length,
      firstFrameSize: magnitude[0]?.length
    })

    // Compute frame-level descriptors
    console.log('Worker: Computing descriptors...')
    const frames: Frame[] = magnitude.map((mag, i) => {
      const descriptors = computeSpectralDescriptors(
        mag,
        sampleRate,
        settings.fftSize,
        settings.minFreq,
        settings.maxFreq
      )

      return {
        i,
        t: times[i],
        ...descriptors,
        embed3: [0, 0, 0] // placeholder
      }
    })
    console.log('Worker: Descriptors complete', { frameCount: frames.length })

    // Normalize and compute PCA embedding
    console.log('Worker: Computing PCA...')
    const normalized = normalizeFeatures(frames)
    const embedded = computePCA(normalized, 3)

    for (let i = 0; i < frames.length; i++) {
      frames[i].embed3 = [embedded[i][0], embedded[i][1], embedded[i][2]]
    }
    console.log('Worker: PCA complete')

    // Detect events
    console.log('Worker: Detecting events...')
    const events = detectEvents(frames, settings.eventThreshold)
    console.log('Worker: Events detected', { eventCount: events.length })

    // Compute edges
    console.log('Worker: Computing edges...')
    const edges = computeEdges(events, 'knn', 5)
    console.log('Worker: Edges computed', { edgeCount: edges.length })

    // Send result back
    console.log('Worker: Sending results back')
    self.postMessage({
      frames,
      events,
      edges
    })
  } catch (error) {
    console.error('Worker: Error during analysis', error)
    self.postMessage({ error: String(error) })
  }
}
