// Perceptually uniform colormaps (polynomial fits of matplotlib's magma / inferno / viridis),
// returned as 256-entry RGBA LUTs packed little-endian for direct Uint32 ImageData writes.

export type ColormapName = 'magma' | 'inferno' | 'viridis' | 'grey' | 'paper'

type Poly = [number, number, number][]

const POLYS: Record<'magma' | 'inferno' | 'viridis', Poly> = {
  viridis: [
    [0.2777273272234177, 0.005407344544966578, 0.3340998053353061],
    [0.1050930431085774, 1.404613529898575, 1.384590162594685],
    [-0.3308618287255563, 0.214847559468213, 0.09509516302823659],
    [-4.634230498983486, -5.799100973351585, -19.33244095627987],
    [6.228269936347081, 14.17993336680509, 56.69055260068105],
    [4.776384997670288, -13.74514537774601, -65.35303263337234],
    [-5.435455855934631, 4.645852612178535, 26.3124352495832]
  ],
  magma: [
    [-0.002136485053939582, -0.000749655052795221, -0.005386127855323933],
    [0.2516605407371642, 0.6775232436837668, 2.494026599312351],
    [8.353717279216625, -3.577719514958484, 0.3144679030132573],
    [-27.66873308576866, 14.26473078096533, -13.64921318813922],
    [52.17613981234068, -27.94360607168351, 12.94416944238394],
    [-50.76852536473588, 29.04658282127291, 4.23415299384598],
    [18.65570506591883, -11.48977351997711, -5.601961508734096]
  ],
  inferno: [
    [0.0002189403691192265, 0.001651004631001012, -0.01948089843709184],
    [0.1065134194856116, 0.5639564367884091, 3.932712388889277],
    [11.60249308247187, -3.972853965665698, -15.9423941062914],
    [-41.70399613139459, 17.43639888205313, 44.35414519872813],
    [77.162935699427, -33.40235894210092, -81.80730925738993],
    [-71.31942824499214, 32.62606426397723, 73.20951985803202],
    [25.13112622477341, -12.24266895238567, -23.07032500287172]
  ]
}

export function colormapRGB(name: ColormapName, t: number): [number, number, number] {
  const x = Math.max(0, Math.min(1, t))
  if (name === 'grey') return [x * 255, x * 255, x * 255].map(Math.round) as [number, number, number]
  if (name === 'paper') {
    // Dark marks on a warm paper background, like a printed sonogram
    const v = 1 - x
    return [Math.round(246 * v + 12 * x), Math.round(243 * v + 12 * x), Math.round(236 * v + 20 * x)]
  }
  const p = POLYS[name]
  const out = [0, 0, 0]
  for (let c = 0; c < 3; c++) {
    let v = p[6][c]
    for (let i = 5; i >= 0; i--) v = v * x + p[i][c]
    out[c] = Math.round(Math.max(0, Math.min(1, v)) * 255)
  }
  return out as [number, number, number]
}

export function buildLUT(name: ColormapName): Uint32Array {
  const lut = new Uint32Array(256)
  for (let i = 0; i < 256; i++) {
    const [r, g, b] = colormapRGB(name, i / 255)
    lut[i] = (255 << 24) | (b << 16) | (g << 8) | r
  }
  return lut
}

export function cssGradient(name: ColormapName): string {
  const stops: string[] = []
  for (let i = 0; i <= 8; i++) {
    const [r, g, b] = colormapRGB(name, i / 8)
    stops.push(`rgb(${r},${g},${b}) ${(i / 8) * 100}%`)
  }
  return `linear-gradient(90deg, ${stops.join(', ')})`
}
