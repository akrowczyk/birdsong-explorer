// Playback engine: sample-accurate position, region/loop playback, slow-down, band filtering,
// and a single requestAnimationFrame ticker that visual layers subscribe to.

type FrameListener = (time: number, playing: boolean) => void
type StateListener = () => void

export class AudioEngine {
  readonly ctx: AudioContext
  private buffer: AudioBuffer | null = null
  private source: AudioBufferSourceNode | null = null
  private hp: BiquadFilterNode
  private lp: BiquadFilterNode
  private gain: GainNode
  private startedAt = 0
  private offset = 0
  volume = 1
  private band: [number, number] = [20, 20000]
  private frameListeners = new Set<FrameListener>()
  private stateListeners = new Set<StateListener>()
  private raf = 0

  playing = false
  rate = 1
  loop = false
  filterEnabled = false
  /** Region currently being played (for looping), null = whole file. */
  region: [number, number] | null = null

  constructor() {
    this.ctx = new AudioContext()
    this.hp = this.ctx.createBiquadFilter()
    this.hp.type = 'highpass'
    this.lp = this.ctx.createBiquadFilter()
    this.lp.type = 'lowpass'
    this.gain = this.ctx.createGain()
    this.hp.connect(this.lp)
    this.lp.connect(this.gain)
    this.gain.connect(this.ctx.destination)
    this.setBand(20, 20000)
  }

  private tick = () => {
    const t = this.time
    for (const l of this.frameListeners) l(t, this.playing)
    if (this.playing) this.raf = requestAnimationFrame(this.tick)
  }

  get duration() {
    return this.buffer?.duration ?? 0
  }

  get time(): number {
    if (!this.playing) return this.offset
    const elapsed = (this.ctx.currentTime - this.startedAt) * this.rate
    let t = this.offset + elapsed
    if (this.loop) {
      const [a, b] = this.region ?? [0, this.duration]
      const len = b - a
      if (t > b && len > 0) t = a + ((t - a) % len)
    }
    return Math.min(t, this.region?.[1] ?? this.duration)
  }

  setBuffer(buffer: AudioBuffer) {
    this.stopSource()
    this.buffer = buffer
    this.offset = 0
    this.region = null
    this.playing = false
    this.emit()
  }

  setBand(lo: number, hi: number) {
    this.band = [lo, hi]
    // Resampling shifts the audible band along with the pitch.
    this.hp.frequency.setValueAtTime(lo * this.rate, this.ctx.currentTime)
    this.lp.frequency.setValueAtTime(Math.min(hi * this.rate, this.ctx.sampleRate / 2), this.ctx.currentTime)
  }

  setVolume(value: number) {
    this.volume = Math.max(0, Math.min(1, value))
    this.gain.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.01)
    this.emit()
  }

  setFilter(enabled: boolean, lo: number, hi: number) {
    this.filterEnabled = enabled
    this.setBand(lo, hi)
    if (this.playing) this.play(this.time, this.region ?? undefined)
    else this.emit()
  }

  setRate(rate: number) {
    const t = this.time
    this.rate = rate
    this.setBand(...this.band)
    if (this.playing) this.play(t, this.region ?? undefined)
    else this.emit()
  }

  setLoop(loop: boolean) {
    if (this.loop === loop) return
    const t = this.time
    this.loop = loop
    if (this.playing) this.play(t, this.region ?? undefined)
    else this.emit()
  }

  /** Play from `from`; if a region is given, playback is confined to it (and loops if loop is on). */
  play(from?: number, region?: [number, number]) {
    if (!this.buffer) return
    if (this.ctx.state === 'suspended') void this.ctx.resume()
    this.stopSource()
    const dur = this.buffer.duration
    this.region = region ?? null
    let start = from ?? this.offset
    if (region) {
      if (start < region[0] || start >= region[1] - 0.005) start = region[0]
    } else if (start >= dur - 0.005) {
      start = 0
    }
    const src = this.ctx.createBufferSource()
    src.buffer = this.buffer
    src.playbackRate.value = this.rate
    src.connect(this.filterEnabled ? this.hp : this.gain)
    src.loop = this.loop
    src.loopStart = region?.[0] ?? 0
    src.loopEnd = region?.[1] ?? dur
    // Schedule the end on the audio clock even if animation frames are throttled.
    src.onended = () => {
      if (this.source === src) this.pause(region?.[1] ?? 0)
    }
    if (this.loop) src.start(0, start)
    else src.start(0, start, src.loopEnd - start)
    this.source = src
    this.offset = start
    this.startedAt = this.ctx.currentTime
    this.playing = true
    this.emit()
  }

  pause(at?: number) {
    const t = at ?? this.time
    this.stopSource()
    this.offset = Math.max(0, Math.min(t, this.duration))
    this.playing = false
    this.emit()
  }

  toggle(region?: [number, number]) {
    if (this.playing) this.pause()
    else this.play(undefined, region)
  }

  seek(t: number) {
    const clamped = Math.max(0, Math.min(t, this.duration))
    if (this.playing) this.play(clamped, this.region && clamped >= this.region[0] && clamped < this.region[1] ? this.region : undefined)
    else {
      this.offset = clamped
      this.emit()
    }
  }

  onFrame(fn: FrameListener): () => void {
    this.frameListeners.add(fn)
    return () => this.frameListeners.delete(fn)
  }

  onState(fn: StateListener): () => void {
    this.stateListeners.add(fn)
    return () => this.stateListeners.delete(fn)
  }

  private stopSource() {
    if (this.source) {
      this.source.onended = null
      try {
        this.source.stop()
      } catch {
        /* already stopped */
      }
      this.source.disconnect()
      this.source = null
    }
  }

  private emit() {
    cancelAnimationFrame(this.raf)
    this.raf = requestAnimationFrame(this.tick)
    for (const l of this.stateListeners) l()
  }

  dispose() {
    cancelAnimationFrame(this.raf)
    this.stopSource()
    void this.ctx.close()
  }
}

export async function decodeFile(ctx: AudioContext, data: ArrayBuffer): Promise<AudioBuffer> {
  return await ctx.decodeAudioData(data)
}

export function mixToMono(buffer: AudioBuffer): Float32Array {
  const n = buffer.length
  const out = new Float32Array(n)
  for (let c = 0; c < buffer.numberOfChannels; c++) {
    const ch = buffer.getChannelData(c)
    for (let i = 0; i < n; i++) out[i] += ch[i] / buffer.numberOfChannels
  }
  return out
}

/** Microphone recorder that yields an encoded Blob. */
export class Recorder {
  private rec: MediaRecorder | null = null
  private chunks: Blob[] = []
  private stream: MediaStream | null = null

  async start() {
    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false }
    })
    try {
      this.chunks = []
      this.rec = new MediaRecorder(this.stream)
      this.rec.ondataavailable = e => e.data.size && this.chunks.push(e.data)
      this.rec.start()
    } catch (err) {
      this.stream.getTracks().forEach(t => t.stop())
      throw err
    }
  }

  stop(): Promise<Blob> {
    return new Promise(resolve => {
      if (!this.rec) return resolve(new Blob())
      this.rec.onstop = () => {
        this.stream?.getTracks().forEach(t => t.stop())
        resolve(new Blob(this.chunks, { type: this.rec?.mimeType }))
      }
      this.rec.stop()
    })
  }
}
