// Syllable similarity (features + DTW over pitch contours), average-linkage clustering
// via the nearest-neighbour-chain algorithm, and silhouette-based model selection.

import type { Syllable } from '../types'

const MAX_CLUSTERED = 1500

export function typeLabel(i: number): string {
  let s = ''
  let n = i
  do {
    s = String.fromCharCode(65 + (n % 26)) + s
    n = Math.floor(n / 26) - 1
  } while (n >= 0)
  return s
}

/** Standardized feature matrix, one row per syllable. NaNs are imputed with the column mean. */
export function syllableFeatureMatrix(syls: Syllable[]): number[][] {
  const l2 = (x: number) => Math.log2(Math.max(x, 50))
  const rows = syls.map(s => [
    Math.log(Math.max(s.duration, 0.002)),
    l2(s.meanPeakFreq),
    l2(s.minPeakFreq),
    l2(s.maxPeakFreq),
    l2(s.startFreq),
    l2(s.endFreq),
    l2(s.lowFreq),
    l2(s.highFreq),
    s.meanEntropy,
    s.meanFM,
    s.meanGoodness
  ])
  return standardize(rows)
}

export function standardize(rows: number[][]): number[][] {
  if (rows.length === 0) return rows
  const d = rows[0].length
  const out = rows.map(r => r.slice())
  for (let j = 0; j < d; j++) {
    let s = 0
    let n = 0
    for (const r of out) if (Number.isFinite(r[j])) { s += r[j]; n++ }
    const m = n ? s / n : 0
    let v = 0
    for (const r of out) {
      if (!Number.isFinite(r[j])) r[j] = m
      v += (r[j] - m) ** 2
    }
    const sd = Math.sqrt(v / Math.max(1, out.length - 1))
    for (const r of out) r[j] = sd > 1e-9 ? (r[j] - m) / sd : 0
  }
  return out
}

/** Banded DTW on log2-frequency contours; mean absolute difference along the path (octaves). */
function dtw(a: Float64Array, b: Float64Array, band: number, cost: Float64Array): number {
  const n = a.length
  const W = n + 1
  cost.fill(Infinity)
  cost[0] = 0
  for (let i = 1; i <= n; i++) {
    const jLo = Math.max(1, i - band)
    const jHi = Math.min(n, i + band)
    for (let j = jLo; j <= jHi; j++) {
      const d = Math.abs(a[i - 1] - b[j - 1])
      const m = Math.min(cost[(i - 1) * W + j], cost[i * W + j - 1], cost[(i - 1) * W + j - 1])
      cost[i * W + j] = d + m
    }
  }
  return cost[n * W + n] / n
}

function sampleMedian(values: Float32Array, stride: number): number {
  const sample: number[] = []
  for (let i = 0; i < values.length; i += stride) sample.push(values[i])
  sample.sort((x, y) => x - y)
  return sample[Math.floor(sample.length / 2)] || 1
}

export interface ClusterResult {
  labels: Int32Array
  k: number
  silhouette: number
  perSample: Float32Array
  distance: Float32Array | null
  n: number
  /** Mean silhouette for each candidate number of types. */
  scores: { k: number; silhouette: number }[]
}

export function clusterSyllables(
  syls: Syllable[],
  mode: 'auto' | 'fixed' | 'cutoff',
  fixedK: number,
  maxK: number,
  cutoff: number
): ClusterResult {
  const total = syls.length
  if (total === 0) return { labels: new Int32Array(0), k: 0, silhouette: 0, perSample: new Float32Array(0), distance: null, n: 0, scores: [] }
  if (total < 3) {
    return { labels: new Int32Array(total), k: 1, silhouette: 0, perSample: new Float32Array(total), distance: null, n: total, scores: [] }
  }

  // For very long recordings, cluster an evenly spaced subset and assign the rest to the nearest medoid.
  const stride = Math.ceil(total / MAX_CLUSTERED)
  const idx: number[] = []
  for (let i = 0; i < total; i += stride) idx.push(i)
  const n = idx.length

  const feats = syllableFeatureMatrix(syls)
  const contours = syls.map(s => Float64Array.from(s.contour, f => Math.log2(Math.max(f, 50))))
  const dims = feats[0].length
  const band = 3
  const cost = new Float64Array((contours[0].length + 1) ** 2)

  const fd = new Float32Array(n * n)
  const cd = new Float32Array(n * n)
  for (let i = 0; i < n; i++) {
    const fi = feats[idx[i]]
    for (let j = i + 1; j < n; j++) {
      const fj = feats[idx[j]]
      let s = 0
      for (let d = 0; d < dims; d++) s += (fi[d] - fj[d]) ** 2
      const f = Math.sqrt(s / dims)
      const c = dtw(contours[idx[i]], contours[idx[j]], band, cost)
      fd[i * n + j] = fd[j * n + i] = f
      cd[i * n + j] = cd[j * n + i] = c
    }
  }
  const pairStride = Math.max(1, Math.floor((n * n) / 40000))
  const fMed = sampleMedian(fd, pairStride)
  const cMed = sampleMedian(cd, pairStride)
  const D = new Float32Array(n * n)
  for (let i = 0; i < n * n; i++) D[i] = 0.5 * (fd[i] / fMed) + 0.5 * (cd[i] / cMed)

  const merges = nnChainAverage(D, n)

  // Silhouette for every candidate k (shown in the UI so the user can pick a different granularity)
  const candMax = Math.min(Math.max(maxK, mode === 'fixed' ? fixedK : 0), n - 1)
  const labelsByK = cutLevels(merges, n, 2, Math.max(2, candMax))
  const sil = new Map<number, { mean: number; per: Float32Array }>()
  for (const [k, lab] of labelsByK) sil.set(k, silhouette(D, n, lab, k))
  const scores = [...sil.entries()].map(([k, v]) => ({ k, silhouette: v.mean })).sort((a, b) => a.k - b.k)

  let bestK: number
  if (mode === 'fixed') {
    bestK = Math.max(1, Math.min(fixedK, n))
  } else if (mode === 'cutoff') {
    bestK = n - merges.filter(m => m[2] <= cutoff).length
  } else {
    bestK = 2
    let best = -Infinity
    for (const sc of scores) if (sc.silhouette > best) { best = sc.silhouette; bestK = sc.k }
    // Weak structure everywhere → treat as a single syllable type.
    if (best < 0.2) bestK = 1
  }

  let labels: Int32Array
  let bestPer: Float32Array
  let bestS: number
  if (bestK <= 1) {
    labels = new Int32Array(n)
    bestPer = new Float32Array(n)
    bestS = 0
    bestK = 1
  } else {
    labels = labelsByK.get(bestK) ?? cutLevels(merges, n, bestK, bestK).get(bestK)!
    const sv = sil.get(bestK) ?? silhouette(D, n, labels, bestK)
    bestPer = sv.per
    bestS = sv.mean
  }

  // Relabel by first appearance in time so "A" is the first type heard.
  const remap = new Map<number, number>()
  const subLabels = new Int32Array(n)
  for (let i = 0; i < n; i++) {
    if (!remap.has(labels[i])) remap.set(labels[i], remap.size)
    subLabels[i] = remap.get(labels[i])!
  }

  if (stride === 1) {
    return { labels: subLabels, k: bestK, silhouette: bestS, perSample: bestPer, distance: D, n, scores }
  }

  // Assign the full set by nearest cluster medoid (feature + contour distance).
  const medoids: number[] = []
  for (let c = 0; c < bestK; c++) {
    let best = -1
    let bestSum = Infinity
    for (let i = 0; i < n; i++) {
      if (subLabels[i] !== c) continue
      let s = 0
      for (let j = 0; j < n; j++) if (subLabels[j] === c) s += D[i * n + j]
      if (s < bestSum) { bestSum = s; best = i }
    }
    medoids.push(idx[best])
  }
  const full = new Int32Array(total)
  const per = new Float32Array(total)
  for (let i = 0; i < total; i++) {
    let best = 0
    let bd = Infinity
    for (let c = 0; c < medoids.length; c++) {
      const m = medoids[c]
      let s = 0
      for (let d = 0; d < dims; d++) s += (feats[i][d] - feats[m][d]) ** 2
      const dist = 0.5 * Math.sqrt(s / dims) / fMed + 0.5 * dtw(contours[i], contours[m], band, cost) / cMed
      if (dist < bd) { bd = dist; best = c }
    }
    full[i] = best
  }
  idx.forEach((orig, i) => (per[orig] = bestPer[i]))
  return { labels: full, k: bestK, silhouette: bestS, perSample: per, distance: null, n: total, scores }
}

/** Nearest-neighbour chain for average linkage. Returns merges as [a, b, distance]. */
function nnChainAverage(D0: Float32Array, n: number): [number, number, number][] {
  const D = new Float64Array(D0)
  const active = new Uint8Array(n).fill(1)
  const size = new Float64Array(n).fill(1)
  const merges: [number, number, number][] = []
  const chain: number[] = []
  let remaining = n

  while (remaining > 1) {
    if (chain.length === 0) {
      for (let i = 0; i < n; i++) if (active[i]) { chain.push(i); break }
    }
    const a = chain[chain.length - 1]
    const prev = chain.length > 1 ? chain[chain.length - 2] : -1
    let best = -1
    let bd = Infinity
    const row = a * n
    for (let b = 0; b < n; b++) {
      if (!active[b] || b === a) continue
      const d = D[row + b]
      if (d < bd || (d === bd && b === prev)) {
        bd = d
        best = b
      }
    }
    if (best === prev) {
      chain.pop()
      chain.pop()
      // Merge prev into a (Lance–Williams average-linkage update)
      const na = size[a]
      const nb = size[prev]
      for (let k = 0; k < n; k++) {
        if (!active[k] || k === a || k === prev) continue
        const d = (na * D[a * n + k] + nb * D[prev * n + k]) / (na + nb)
        D[a * n + k] = D[k * n + a] = d
      }
      active[prev] = 0
      size[a] = na + nb
      merges.push([a, prev, bd])
      remaining--
    } else {
      chain.push(best)
    }
  }
  return merges
}

/** Replay merges in distance order and snapshot flat labels for each k in [kMin, kMax]. */
function cutLevels(merges: [number, number, number][], n: number, kMin: number, kMax: number): Map<number, Int32Array> {
  const sorted = merges.slice().sort((x, y) => x[2] - y[2])
  const parent = new Int32Array(n)
  for (let i = 0; i < n; i++) parent[i] = i
  const find = (x: number): number => {
    while (parent[x] !== x) {
      parent[x] = parent[parent[x]]
      x = parent[x]
    }
    return x
  }
  const snapshot = (): Int32Array => {
    const map = new Map<number, number>()
    const lab = new Int32Array(n)
    for (let i = 0; i < n; i++) {
      const r = find(i)
      if (!map.has(r)) map.set(r, map.size)
      lab[i] = map.get(r)!
    }
    return lab
  }
  const out = new Map<number, Int32Array>()
  let k = n
  if (k <= kMax && k >= kMin) out.set(k, snapshot())
  for (const [a, b] of sorted) {
    parent[find(a)] = find(b)
    k--
    if (k >= kMin && k <= kMax) out.set(k, snapshot())
    if (k < kMin) break
  }
  return out
}

function silhouette(D: Float32Array, n: number, labels: Int32Array, k: number): { mean: number; per: Float32Array } {
  const per = new Float32Array(n)
  const sizes = new Int32Array(k)
  for (let i = 0; i < n; i++) sizes[labels[i]]++
  const sums = new Float64Array(k)
  let total = 0
  for (let i = 0; i < n; i++) {
    sums.fill(0)
    for (let j = 0; j < n; j++) if (j !== i) sums[labels[j]] += D[i * n + j]
    const own = labels[i]
    if (sizes[own] <= 1) {
      per[i] = 0
      continue
    }
    const a = sums[own] / (sizes[own] - 1)
    let b = Infinity
    for (let c = 0; c < k; c++) if (c !== own && sizes[c] > 0) b = Math.min(b, sums[c] / sizes[c])
    const s = b === Infinity ? 0 : (b - a) / Math.max(a, b)
    per[i] = s
    total += s
  }
  return { mean: total / n, per }
}
