// Small dense linear algebra: Jacobi eigen-decomposition and PCA.

/** Eigen-decomposition of a symmetric matrix (row-major d×d). Eigenvalues sorted descending. */
export function jacobiEigen(A: Float64Array, d: number): { values: number[]; vectors: number[][] } {
  const a = new Float64Array(A)
  const v = new Float64Array(d * d)
  for (let i = 0; i < d; i++) v[i * d + i] = 1

  for (let sweep = 0; sweep < 60; sweep++) {
    let off = 0
    for (let p = 0; p < d; p++) for (let q = p + 1; q < d; q++) off += a[p * d + q] ** 2
    if (off < 1e-18) break
    for (let p = 0; p < d; p++) {
      for (let q = p + 1; q < d; q++) {
        const apq = a[p * d + q]
        if (Math.abs(apq) < 1e-15) continue
        const theta = (a[q * d + q] - a[p * d + p]) / (2 * apq)
        const t = Math.sign(theta || 1) / (Math.abs(theta) + Math.sqrt(theta * theta + 1))
        const c = 1 / Math.sqrt(t * t + 1)
        const s = t * c
        for (let k = 0; k < d; k++) {
          const akp = a[k * d + p]
          const akq = a[k * d + q]
          a[k * d + p] = c * akp - s * akq
          a[k * d + q] = s * akp + c * akq
        }
        for (let k = 0; k < d; k++) {
          const apk = a[p * d + k]
          const aqk = a[q * d + k]
          a[p * d + k] = c * apk - s * aqk
          a[q * d + k] = s * apk + c * aqk
        }
        for (let k = 0; k < d; k++) {
          const vkp = v[k * d + p]
          const vkq = v[k * d + q]
          v[k * d + p] = c * vkp - s * vkq
          v[k * d + q] = s * vkp + c * vkq
        }
      }
    }
  }

  const order = Array.from({ length: d }, (_, i) => i).sort((x, y) => a[y * d + y] - a[x * d + x])
  return {
    values: order.map(i => a[i * d + i]),
    vectors: order.map(i => Array.from({ length: d }, (_, k) => v[k * d + i]))
  }
}

/** Project rows (already standardized) onto the top-3 principal components. */
export function pca3(rows: number[][]): { coords: Float32Array; variance: number[] } {
  const n = rows.length
  if (n === 0) return { coords: new Float32Array(0), variance: [0, 0, 0] }
  const d = rows[0].length
  const mean = new Float64Array(d)
  for (const r of rows) for (let j = 0; j < d; j++) mean[j] += r[j] / n
  const cov = new Float64Array(d * d)
  for (const r of rows) {
    for (let i = 0; i < d; i++) {
      const ci = r[i] - mean[i]
      for (let j = i; j < d; j++) cov[i * d + j] += ci * (r[j] - mean[j])
    }
  }
  for (let i = 0; i < d; i++) {
    for (let j = i; j < d; j++) {
      cov[i * d + j] /= Math.max(1, n - 1)
      cov[j * d + i] = cov[i * d + j]
    }
  }
  const { values, vectors } = jacobiEigen(cov, d)
  const totalVar = values.reduce((s, x) => s + Math.max(0, x), 0) || 1
  const comps = [0, 1, 2].map(c => vectors[c] ?? new Array(d).fill(0))
  const coords = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) {
    for (let c = 0; c < 3; c++) {
      let s = 0
      for (let j = 0; j < d; j++) s += (rows[i][j] - mean[j]) * comps[c][j]
      coords[i * 3 + c] = s
    }
  }
  return { coords, variance: [0, 1, 2].map(c => Math.max(0, values[c] ?? 0) / totalVar) }
}
