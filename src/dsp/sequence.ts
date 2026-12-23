// Bout (song) grouping and syntax statistics over syllable-type sequences.

import type { Bout, NGram, SequenceStats, Syllable } from '../types'

export function groupBouts(syls: Syllable[], boutGapMs: number): Bout[] {
  const bouts: Bout[] = []
  const gap = boutGapMs / 1000
  for (const s of syls) {
    const last = bouts[bouts.length - 1]
    if (last && s.t0 - last.t1 <= gap) {
      last.syllables.push(s.index)
      last.sequence.push(s.label)
      last.t1 = s.t1
    } else {
      bouts.push({ index: bouts.length, t0: s.t0, t1: s.t1, syllables: [s.index], sequence: [s.label] })
    }
    s.bout = bouts.length - 1
  }
  for (let i = 0; i < syls.length; i++) {
    const s = syls[i]
    const prev = syls[i - 1]
    const next = syls[i + 1]
    s.gapBefore = prev && prev.bout === s.bout ? s.t0 - prev.t1 : null
    s.gapAfter = next && next.bout === s.bout ? next.t0 - s.t1 : null
  }
  return bouts
}

/** Collapse runs: A A A B C C → "A³ B C²" */
export function collapsePattern(seq: string[]): string {
  const sup = '⁰¹²³⁴⁵⁶⁷⁸⁹'
  const parts: string[] = []
  let i = 0
  while (i < seq.length) {
    let j = i
    while (j + 1 < seq.length && seq[j + 1] === seq[i]) j++
    const run = j - i + 1
    parts.push(run > 1 ? seq[i] + String(run).split('').map(c => sup[+c]).join('') : seq[i])
    i = j + 1
  }
  return parts.join(' ')
}

export function sequenceStats(syls: Syllable[], bouts: Bout[], k: number): SequenceStats {
  const T = Array.from({ length: k }, () => new Array(k).fill(0))
  const start = new Array(k).fill(0)
  const end = new Array(k).fill(0)
  let phraseCount = 0
  let phraseLenSum = 0
  const grams = new Map<string, number>()

  for (const b of bouts) {
    const types = b.syllables.map(i => syls[i].type)
    if (types.length === 0) continue
    start[types[0]]++
    end[types[types.length - 1]]++
    for (let i = 0; i + 1 < types.length; i++) T[types[i]][types[i + 1]]++

    let i = 0
    while (i < types.length) {
      let j = i
      while (j + 1 < types.length && types[j + 1] === types[i]) j++
      phraseCount++
      phraseLenSum += j - i + 1
      i = j + 1
    }

    // n-grams (2–4) over the collapsed phrase sequence, so trills don't flood the list
    const collapsed: string[] = []
    for (const lab of b.sequence) if (collapsed[collapsed.length - 1] !== lab) collapsed.push(lab)
    for (let n = 2; n <= 4; n++) {
      for (let s = 0; s + n <= collapsed.length; s++) {
        const key = collapsed.slice(s, s + n).join(' ')
        grams.set(key, (grams.get(key) ?? 0) + 1)
      }
    }
  }

  let totalTrans = 0
  let entropySum = 0
  let repeats = 0
  let dominant = 0
  let distinct = 0
  for (let i = 0; i < k; i++) {
    const rowSum = T[i].reduce((s, x) => s + x, 0)
    totalTrans += rowSum
    repeats += T[i][i]
    if (rowSum === 0) continue
    let h = 0
    let max = 0
    for (let j = 0; j < k; j++) {
      const c = T[i][j]
      if (c > 0) {
        distinct++
        const p = c / rowSum
        h -= p * Math.log2(p)
        max = Math.max(max, c)
      }
    }
    entropySum += rowSum * h
    dominant += max
  }
  const distinctStarts = start.filter(x => x > 0).length
  const distinctEnds = end.filter(x => x > 0).length

  const topNGrams: NGram[] = [...grams.entries()]
    .filter(([, c]) => c >= 2)
    .map(([g, c]) => ({ gram: g.split(' '), count: c }))
    .sort((a, b) => b.count * b.gram.length - a.count * a.gram.length)
    .slice(0, 10)

  const patterns = new Map<string, number>()
  for (const b of bouts) {
    const p = collapsePattern(b.sequence)
    patterns.set(p, (patterns.get(p) ?? 0) + 1)
  }

  return {
    transitions: T,
    startCounts: start,
    endCounts: end,
    transitionEntropy: totalTrans ? entropySum / totalTrans : 0,
    maxEntropy: k > 1 ? Math.log2(k) : 0,
    linearity: distinct + distinctStarts + distinctEnds > 0 ? k / (distinct + distinctStarts + distinctEnds) : 1,
    consistency: totalTrans ? dominant / totalTrans : 1,
    repetition: totalTrans ? repeats / totalTrans : 0,
    phraseCount,
    meanPhraseLength: phraseCount ? phraseLenSum / phraseCount : 0,
    topNGrams,
    songTypes: [...patterns.entries()].map(([pattern, count]) => ({ pattern, count })).sort((a, b) => b.count - a.count)
  }
}
