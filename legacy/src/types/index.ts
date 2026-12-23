export interface Frame {
  i: number
  t: number            // seconds
  rms: number
  centroid: number     // Hz
  spread: number       // Hz
  crest: number
  flatness: number
  rolloff: number      // Hz
  domFreq: number      // Hz
  embed3: [number, number, number] // PCA/UMAP coords
  cluster?: number     // optional cluster id
}

export interface Event {
  id: string
  t0: number
  t1: number
  duration: number
  features: Record<string, number> // aggregated
  embed2?: [number, number]        // for graph clustering if needed
  cluster?: number
}

export interface Edge {
  a: string // event id
  b: string // event id
  w: number // similarity
}

export interface AnalysisSettings {
  fftSize: 1024 | 2048 | 4096
  hopLength: 128 | 256 | 512
  minFreq: number
  maxFreq: number
  eventThreshold: number | 'auto'
  embeddingMethod: 'pca' | 'umap' | 'tsne'
}

export interface ViewSettings {
  colorMode: 'time' | 'domFreq' | 'cluster' | 'energy'
  showMode: 'frames' | 'events' | 'both'
  edgeDensity: number
  edgeMode: 'knn' | 'threshold'
}

export interface AnalysisResult {
  frames: Frame[]
  events: Event[]
  edges: Edge[]
  sampleRate: number
  duration: number
  audioBuffer: AudioBuffer
}
