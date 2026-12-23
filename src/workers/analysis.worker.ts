/// <reference lib="webworker" />
import { analyze } from '../dsp/pipeline'
import type { WorkerRequest, WorkerResponse } from '../types'

let audio: Float32Array | null = null
let audioId = -1

const post = (msg: WorkerResponse) => (self as unknown as DedicatedWorkerGlobalScope).postMessage(msg)

self.onmessage = (e: MessageEvent<WorkerRequest>) => {
  const req = e.data
  if (req.kind !== 'analyze') return
  if (req.audio) {
    audio = req.audio
    audioId = req.audioId
  }
  if (!audio || audioId !== req.audioId) {
    post({ kind: 'error', jobId: req.jobId, message: 'No audio loaded in worker' })
    return
  }
  try {
    let lastPost = 0
    const result = analyze(audio, audioId, req.sampleRate, req.settings, (stage, pct) => {
      const now = performance.now()
      if (now - lastPost > 60 || pct === 0) {
        lastPost = now
        post({ kind: 'progress', jobId: req.jobId, stage, pct })
      }
    })
    post({ kind: 'result', jobId: req.jobId, result })
  } catch (err) {
    post({ kind: 'error', jobId: req.jobId, message: err instanceof Error ? err.message : String(err) })
  }
}
