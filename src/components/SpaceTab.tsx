import { useEffect, useMemo, useRef, useState } from 'react'
import { Canvas, useFrame, type ThreeEvent } from '@react-three/fiber'
import { Html, OrbitControls } from '@react-three/drei'
import * as THREE from 'three'
import { useApp, type AppContextValue } from '../state'
import { typeColor, fmtKHz, fmtMs } from '../lib/format'

type Mode = 'syllables' | 'frames'
const RADIUS = 4
const TRAIL = 48

function scaleFor(coords: Float32Array): number {
  let m = 1e-9
  for (let i = 0; i < coords.length; i++) m = Math.max(m, Math.abs(coords[i]))
  return RADIUS / m
}

export function SpaceTab() {
  const app = useApp()
  const [mode, setMode] = useState<Mode>('syllables')
  const [hover, setHover] = useState<number | null>(null)
  const { result } = app
  const variance = mode === 'frames' ? result.embedding.frameVariance : result.embedding.syllableVariance
  const types = result.types

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      <div style={{ padding: '10px 14px', display: 'flex', alignItems: 'center', gap: 10, borderBottom: '1px solid var(--border)' }}>
        <div className="seg-ctl">
          <button className={mode === 'syllables' ? 'on' : ''} onClick={() => setMode('syllables')}>
            Syllables
          </button>
          <button className={mode === 'frames' ? 'on' : ''} onClick={() => setMode('frames')}>
            Frames
          </button>
        </div>
        <span className="small muted">
          PCA of {mode === 'frames' ? 'per-frame descriptors' : 'syllable features + pitch contours'} · explains{' '}
          {Math.round((variance[0] + variance[1] + variance[2]) * 100)}% of variance
        </span>
      </div>
      <div style={{ flex: 1, minHeight: 320, position: 'relative', background: '#0c0d10' }}>
        <Canvas camera={{ position: [7, 5, 7], fov: 45 }} dpr={[1, 2]}>
          <ambientLight intensity={0.7} />
          <directionalLight position={[5, 10, 7]} intensity={1.1} />
          <Axes variance={variance} />
          {mode === 'syllables' ? <SyllableCloud app={app} onHover={setHover} /> : <FrameCloud app={app} />}
          <OrbitControls enableDamping dampingFactor={0.08} makeDefault />
        </Canvas>
        {hover !== null && result.syllables[hover] && mode === 'syllables' && (
          <div className="viz-tip mono" style={{ left: 10, top: 10 }}>
            <span className="sw" style={{ display: 'inline-block', width: 9, height: 9, borderRadius: 2, background: typeColor(result.syllables[hover].type), marginRight: 5 }} />
            {result.syllables[hover].label} #{hover + 1} · {fmtMs(result.syllables[hover].duration)} · {fmtKHz(result.syllables[hover].peakFreq)}
          </div>
        )}
      </div>
      <div style={{ padding: '10px 14px', borderTop: '1px solid var(--border)' }}>
        <div className="legend">
          {types.map(t => (
            <span key={t.id} onClick={() => app.setHighlightType(app.highlightType === t.id ? null : t.id)} style={{ opacity: app.highlightType === null || app.highlightType === t.id ? 1 : 0.4 }}>
              <i style={{ background: typeColor(t.id) }} />
              {t.label} <span className="muted">×{t.count}</span>
            </span>
          ))}
        </div>
        <div className="small muted" style={{ marginTop: 6 }}>
          {mode === 'syllables'
            ? 'Each sphere is one syllable; nearby spheres sound alike. Click to play. Drag to orbit, scroll to zoom.'
            : 'Each point is one voiced analysis frame. During playback the path traces how the sound moves through feature space.'}
        </div>
      </div>
    </div>
  )
}

function Axes({ variance }: { variance: number[] }) {
  const L = RADIUS + 0.6
  const lines = useMemo(() => {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute([-L, 0, 0, L, 0, 0, 0, -L, 0, 0, L, 0, 0, 0, -L, 0, 0, L], 3))
    return g
  }, [L])
  const label = (text: string, pos: [number, number, number]) => (
    <Html position={pos} center style={{ pointerEvents: 'none' }}>
      <div style={{ font: '10.5px var(--font-mono)', color: '#93a3b7', whiteSpace: 'nowrap' }}>{text}</div>
    </Html>
  )
  return (
    <group>
      <lineSegments geometry={lines}>
        <lineBasicMaterial color="#3a3e48" />
      </lineSegments>
      <gridHelper args={[RADIUS * 2, 8, '#23262d', '#1a1c21']} position={[0, -RADIUS, 0]} />
      {label(`PC1 ${Math.round(variance[0] * 100)}%`, [L + 0.3, 0, 0])}
      {label(`PC2 ${Math.round(variance[1] * 100)}%`, [0, L + 0.3, 0])}
      {label(`PC3 ${Math.round(variance[2] * 100)}%`, [0, 0, L + 0.3])}
    </group>
  )
}

function SyllableCloud({ app, onHover }: { app: AppContextValue; onHover: (i: number | null) => void }) {
  const { result, selected, selectSyllable, highlightType, engine } = app
  const ref = useRef<THREE.InstancedMesh>(null)
  const cursor = useRef<THREE.Mesh>(null)
  const coords = result.embedding.syllableCoords
  const n = result.syllables.length
  const scale = useMemo(() => scaleFor(coords), [coords])

  useEffect(() => {
    const mesh = ref.current
    if (!mesh) return
    const m = new THREE.Matrix4()
    const c = new THREE.Color()
    for (let i = 0; i < n; i++) {
      const s = result.syllables[i]
      const size = 0.09 + Math.min(0.14, s.duration * 0.6)
      m.makeScale(size, size, size)
      m.setPosition(coords[i * 3] * scale, coords[i * 3 + 1] * scale, coords[i * 3 + 2] * scale)
      mesh.setMatrixAt(i, m)
      c.set(typeColor(s.type))
      if (highlightType !== null && highlightType !== s.type) c.lerp(new THREE.Color('#1c1e23'), 0.8)
      if (i === selected) c.set('#ffffff')
      mesh.setColorAt(i, c)
    }
    mesh.instanceMatrix.needsUpdate = true
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
  }, [coords, n, scale, result.syllables, highlightType, selected])

  // Ring on the syllable currently sounding
  useFrame(({ camera }) => {
    const t = engine.time
    const cur = cursor.current
    if (!cur) return
    const s = result.syllables.find(x => t >= x.t0 && t <= x.t1)
    cur.visible = !!s
    if (s) {
      const i = s.index
      cur.position.set(coords[i * 3] * scale, coords[i * 3 + 1] * scale, coords[i * 3 + 2] * scale)
      cur.lookAt(camera.position)
    }
  })

  if (n === 0) return null
  return (
    <>
      <instancedMesh
        key={n}
        ref={ref}
        args={[undefined, undefined, n]}
        onPointerMove={(e: ThreeEvent<PointerEvent>) => {
          e.stopPropagation()
          onHover(e.instanceId ?? null)
        }}
        onPointerOut={() => onHover(null)}
        onClick={(e: ThreeEvent<MouseEvent>) => {
          e.stopPropagation()
          if (e.instanceId !== undefined) selectSyllable(e.instanceId, { play: true })
        }}
      >
        <sphereGeometry args={[1, 16, 12]} />
        <meshStandardMaterial roughness={0.45} metalness={0.05} />
      </instancedMesh>
      <mesh ref={cursor} visible={false}>
        <ringGeometry args={[0.28, 0.34, 40]} />
        <meshBasicMaterial color="#ffffff" side={THREE.DoubleSide} />
      </mesh>
    </>
  )
}

function FrameCloud({ app }: { app: AppContextValue }) {
  const { result, highlightType, engine } = app
  const { frameCoords, frameIndex } = result.embedding
  const scale = useMemo(() => scaleFor(frameCoords), [frameCoords])
  const headRef = useRef<THREE.Mesh>(null)

  const geom = useMemo(() => {
    const g = new THREE.BufferGeometry()
    const pos = new Float32Array(frameCoords.length)
    for (let i = 0; i < frameCoords.length; i++) pos[i] = frameCoords[i] * scale
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(frameCoords.length), 3))
    return g
  }, [frameCoords, scale])

  useEffect(() => {
    const col = geom.getAttribute('color') as THREE.BufferAttribute
    const c = new THREE.Color()
    const dimC = new THREE.Color('#1c1e23')
    for (let i = 0; i < frameIndex.length; i++) {
      const s = result.features.syllable[frameIndex[i]]
      const type = s >= 0 ? result.syllables[s].type : -1
      c.set(typeColor(type))
      if (highlightType !== null && highlightType !== type) c.lerp(dimC, 0.85)
      col.setXYZ(i, c.r, c.g, c.b)
    }
    col.needsUpdate = true
  }, [geom, frameIndex, result, highlightType])

  const trailGeom = useMemo(() => {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(TRAIL * 3), 3))
    g.setDrawRange(0, 0)
    return g
  }, [])
  const trailLine = useMemo(() => new THREE.Line(trailGeom, new THREE.LineBasicMaterial({ color: '#ffffff' })), [trailGeom])

  useFrame(() => {
    const spec = result.spectrogram
    const f = Math.round((engine.time - spec.t0) / spec.frameDt)
    // binary search the embedded frame at or before f
    let lo = 0
    let hi = frameIndex.length - 1
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1
      if (frameIndex[mid] <= f) lo = mid
      else hi = mid - 1
    }
    const near = frameIndex.length > 0 && Math.abs(frameIndex[lo] - f) <= 3
    const head = headRef.current
    if (!head) return
    head.visible = near
    if (!near) {
      trailGeom.setDrawRange(0, 0)
      return
    }
    head.position.set(frameCoords[lo * 3] * scale, frameCoords[lo * 3 + 1] * scale, frameCoords[lo * 3 + 2] * scale)
    const pos = trailGeom.getAttribute('position') as THREE.BufferAttribute
    const sylNow = result.features.syllable[frameIndex[lo]]
    let k = 0
    for (let i = lo; i >= 0 && k < TRAIL; i--) {
      if (result.features.syllable[frameIndex[i]] !== sylNow) break
      pos.setXYZ(k++, frameCoords[i * 3] * scale, frameCoords[i * 3 + 1] * scale, frameCoords[i * 3 + 2] * scale)
    }
    pos.needsUpdate = true
    trailGeom.setDrawRange(0, k)
  })

  return (
    <>
      <points geometry={geom}>
        <pointsMaterial size={0.06} vertexColors sizeAttenuation transparent opacity={0.85} />
      </points>
      <primitive object={trailLine} />
      <mesh ref={headRef} visible={false}>
        <sphereGeometry args={[0.13, 16, 12]} />
        <meshBasicMaterial color="#ffffff" />
      </mesh>
    </>
  )
}
