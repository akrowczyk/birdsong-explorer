import { useRef, useMemo, useEffect } from 'react'
import { Canvas, useFrame } from '@react-three/fiber'
import { OrbitControls } from '@react-three/drei'
import * as THREE from 'three'
import type { Frame } from '../types'

interface FrameSpace3DProps {
  frames: Frame[]
  colorMode: 'time' | 'domFreq' | 'cluster' | 'energy'
  currentTime: number
  selectedRange: [number, number] | null
  onFrameClick?: (frame: Frame) => void
}

// Animated trail that follows playback
function AnimatedTrail({ frames, currentTime }: { frames: Frame[], currentTime: number }) {
  const groupRef = useRef<THREE.Group>(null!)
  const currentSphereRef = useRef<THREE.Mesh>(null!)
  const ringRef = useRef<THREE.Mesh>(null!)
  const glowMeshRef = useRef<THREE.Mesh>(null!)

  // Don't render if no frames
  if (frames.length === 0) return null

  // Create flashy trail line mesh - thicker and more visible
  const trailGeometry = useMemo(() => new THREE.BufferGeometry(), [])
  const trailMaterial = useMemo(
    () => new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 1.0,
      linewidth: 3 // Thicker line
    }),
    []
  )

  // Create tube geometry for thicker, more visible trail
  const tubeGeometry = useMemo(() => new THREE.TubeGeometry(
    new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0, 0, 0.1)
    ]),
    20,
    0.05,
    8,
    false
  ), [])

  useFrame((state) => {
    if (frames.length === 0) return

    // Find current frame index
    let currentIdx = 0
    for (let i = 0; i < frames.length; i++) {
      if (frames[i].t <= currentTime) {
        currentIdx = i
      } else {
        break
      }
    }

    // Create flashy trail from last 40 frames (longer, more visible)
    const trailLength = 40
    const startIdx = Math.max(0, currentIdx - trailLength)
    const trailFrames = frames.slice(startIdx, currentIdx + 1)

    if (trailFrames.length > 1) {
      const positions = new Float32Array(trailFrames.length * 3)
      const colors = new Float32Array(trailFrames.length * 3)

      trailFrames.forEach((frame, i) => {
        positions[i * 3] = frame.embed3[0] * 5
        positions[i * 3 + 1] = frame.embed3[1] * 5
        positions[i * 3 + 2] = frame.embed3[2] * 5

        // Bright gradient from yellow/orange to cyan
        const alpha = i / trailFrames.length
        const pulseIntensity = 1 + Math.sin(state.clock.elapsedTime * 10 + i * 0.3) * 0.3

        if (alpha < 0.3) {
          // Start with bright yellow/orange
          colors[i * 3] = 1.0 * pulseIntensity
          colors[i * 3 + 1] = 0.6 * pulseIntensity
          colors[i * 3 + 2] = 0.0
        } else if (alpha < 0.6) {
          // Transition to magenta
          const local = (alpha - 0.3) / 0.3
          colors[i * 3] = 1.0 * pulseIntensity
          colors[i * 3 + 1] = (0.6 - local * 0.6) * pulseIntensity
          colors[i * 3 + 2] = local * pulseIntensity
        } else {
          // Fade to cyan
          const local = (alpha - 0.6) / 0.4
          colors[i * 3] = (1.0 - local) * pulseIntensity
          colors[i * 3 + 1] = local * pulseIntensity
          colors[i * 3 + 2] = 1.0 * pulseIntensity
        }
      })

      trailGeometry.setAttribute('position', new THREE.BufferAttribute(positions, 3))
      trailGeometry.setAttribute('color', new THREE.BufferAttribute(colors, 3))

      // Update tube geometry for thick trail
      const points = []
      for (let i = 0; i < trailFrames.length; i++) {
        points.push(new THREE.Vector3(
          trailFrames[i].embed3[0] * 5,
          trailFrames[i].embed3[1] * 5,
          trailFrames[i].embed3[2] * 5
        ))
      }

      if (points.length > 1 && glowMeshRef.current) {
        const curve = new THREE.CatmullRomCurve3(points)
        const newTubeGeometry = new THREE.TubeGeometry(curve, 32, 0.08, 8, false)
        glowMeshRef.current.geometry = newTubeGeometry
      }
    }

    // Update current position sphere - bigger and more prominent
    if (currentSphereRef.current && currentIdx < frames.length) {
      const frame = frames[currentIdx]
      currentSphereRef.current.position.set(
        frame.embed3[0] * 5,
        frame.embed3[1] * 5,
        frame.embed3[2] * 5
      )

      // Stronger pulse effect
      const pulse = 1.2 + Math.sin(state.clock.elapsedTime * 10) * 0.5
      currentSphereRef.current.scale.setScalar(pulse)
    }

    // Update expanding rings - multiple rings for more flash
    if (ringRef.current && currentIdx < frames.length) {
      const frame = frames[currentIdx]
      ringRef.current.position.set(
        frame.embed3[0] * 5,
        frame.embed3[1] * 5,
        frame.embed3[2] * 5
      )

      // Faster expanding ring effect
      const expand = (state.clock.elapsedTime * 2 % 1.0)
      ringRef.current.scale.setScalar(1 + expand * 3)

      const material = ringRef.current.material as THREE.MeshBasicMaterial
      material.opacity = (1 - expand) * 0.8
    }
  })

  return (
    <group ref={groupRef}>
      {/* Thick glowing tube trail */}
      <mesh ref={glowMeshRef}>
        <primitive object={tubeGeometry} />
        <meshStandardMaterial
          color="#ff6600"
          transparent
          opacity={0.7}
          emissive="#ff6600"
          emissiveIntensity={2}
        />
      </mesh>

      {/* Thin line trail for definition */}
      <primitive object={new THREE.Line(trailGeometry, trailMaterial)} />

      {/* Current position sphere - larger and brighter */}
      <mesh ref={currentSphereRef}>
        <sphereGeometry args={[0.25, 16, 16]} />
        <meshStandardMaterial
          color="#ffff00"
          emissive="#ffff00"
          emissiveIntensity={2}
        />
      </mesh>

      {/* Expanding ring effect - brighter */}
      <mesh ref={ringRef}>
        <torusGeometry args={[0.2, 0.04, 8, 32]} />
        <meshStandardMaterial
          color="#ff9900"
          transparent
          opacity={0.8}
          emissive="#ff9900"
          emissiveIntensity={1.5}
        />
      </mesh>

      {/* Additional glow sphere */}
      <mesh position={currentSphereRef.current?.position || [0, 0, 0]}>
        <sphereGeometry args={[0.4, 16, 16]} />
        <meshStandardMaterial
          color="#ffaa00"
          transparent
          opacity={0.3}
          emissive="#ffaa00"
          emissiveIntensity={1}
        />
      </mesh>
    </group>
  )
}

// Connecting lines animation
function ConnectingLines({ frames, currentTime }: { frames: Frame[], currentTime: number }) {
  const linesRef = useRef<THREE.LineSegments>(null!)

  useFrame(() => {
    if (!linesRef.current || frames.length === 0) return

    let currentIdx = 0
    for (let i = 0; i < frames.length; i++) {
      if (frames[i].t <= currentTime) {
        currentIdx = i
      } else {
        break
      }
    }

    // Draw lines connecting nearby points in feature space
    const positions: number[] = []
    const colors: number[] = []
    const maxConnections = 15
    const searchRadius = 1.5

    if (currentIdx > 0) {
      const current = frames[currentIdx]
      const currentPos = [current.embed3[0] * 5, current.embed3[1] * 5, current.embed3[2] * 5]

      let connections = 0
      for (let i = Math.max(0, currentIdx - 50); i < currentIdx && connections < maxConnections; i++) {
        const other = frames[i]
        const otherPos = [other.embed3[0] * 5, other.embed3[1] * 5, other.embed3[2] * 5]

        const dx = currentPos[0] - otherPos[0]
        const dy = currentPos[1] - otherPos[1]
        const dz = currentPos[2] - otherPos[2]
        const dist = Math.sqrt(dx * dx + dy * dy + dz * dz)

        if (dist < searchRadius) {
          positions.push(...currentPos, ...otherPos)

          const alpha = 1 - (dist / searchRadius)
          colors.push(0, 1, 1, alpha, 0, 1, 1, alpha)
          connections++
        }
      }
    }

    if (positions.length > 0) {
      linesRef.current.geometry.setAttribute(
        'position',
        new THREE.BufferAttribute(new Float32Array(positions), 3)
      )
      linesRef.current.geometry.setAttribute(
        'color',
        new THREE.BufferAttribute(new Float32Array(colors), 4)
      )
    }
  })

  return (
    <lineSegments ref={linesRef}>
      <bufferGeometry />
      <lineBasicMaterial vertexColors transparent opacity={0.6} />
    </lineSegments>
  )
}

// Energy wave visualization
function EnergyWave({ frames, currentTime }: { frames: Frame[], currentTime: number }) {
  const waveRef = useRef<THREE.Mesh>(null!)

  useFrame((state) => {
    if (!waveRef.current || frames.length === 0) return

    let currentIdx = 0
    for (let i = 0; i < frames.length; i++) {
      if (frames[i].t <= currentTime) {
        currentIdx = i
      } else {
        break
      }
    }

    if (currentIdx < frames.length) {
      const frame = frames[currentIdx]
      const energy = frame.rms

      // Scale and position based on energy
      waveRef.current.scale.setScalar(0.5 + energy * 3)
      waveRef.current.position.set(
        frame.embed3[0] * 5,
        frame.embed3[1] * 5,
        frame.embed3[2] * 5
      )

      // Rotate based on dominant frequency
      waveRef.current.rotation.y = state.clock.elapsedTime * 2
      waveRef.current.rotation.x = (frame.domFreq / 12000) * Math.PI

      const material = waveRef.current.material as THREE.MeshBasicMaterial
      material.opacity = 0.3 + energy * 0.4
    }
  })

  return (
    <mesh ref={waveRef}>
      <octahedronGeometry args={[0.3, 0]} />
      <meshBasicMaterial color="#ff00ff" wireframe transparent opacity={0.5} />
    </mesh>
  )
}

function FramePoints({ frames, colorMode, currentTime, selectedRange }: Omit<FrameSpace3DProps, 'onFrameClick'>) {
  const pointsRef = useRef<THREE.Points>(null!)
  const baseColorsRef = useRef<Float32Array>(new Float32Array(0))

  const { positions, colors } = useMemo(() => {
    if (frames.length === 0) {
      return { positions: new Float32Array(0), colors: new Float32Array(0) }
    }

    const positions = new Float32Array(frames.length * 3)
    const colors = new Float32Array(frames.length * 3)

    // Normalize color values based on mode
    let colorValues: number[]
    if (colorMode === 'time') {
      colorValues = frames.map(f => f.t)
    } else if (colorMode === 'domFreq') {
      colorValues = frames.map(f => f.domFreq)
    } else if (colorMode === 'cluster') {
      colorValues = frames.map(f => f.cluster || 0)
    } else {
      colorValues = frames.map(f => f.rms)
    }

    const minVal = Math.min(...colorValues)
    const maxVal = Math.max(...colorValues)
    const range = maxVal - minVal

    frames.forEach((frame, i) => {
      // Position
      positions[i * 3] = frame.embed3[0] * 5
      positions[i * 3 + 1] = frame.embed3[1] * 5
      positions[i * 3 + 2] = frame.embed3[2] * 5

      // Color using rainbow spectrum (like the reference image)
      // Maps values to a rainbow: blue -> cyan -> green -> yellow -> red
      const t = range > 0 ? (colorValues[i] - minVal) / range : 0

      // Rainbow gradient calculation
      let r, g, b
      if (t < 0.25) {
        // Blue to Cyan
        const local = t / 0.25
        r = 0
        g = local
        b = 1
      } else if (t < 0.5) {
        // Cyan to Green
        const local = (t - 0.25) / 0.25
        r = 0
        g = 1
        b = 1 - local
      } else if (t < 0.75) {
        // Green to Yellow
        const local = (t - 0.5) / 0.25
        r = local
        g = 1
        b = 0
      } else {
        // Yellow to Red
        const local = (t - 0.75) / 0.25
        r = 1
        g = 1 - local
        b = 0
      }

      colors[i * 3] = r
      colors[i * 3 + 1] = g
      colors[i * 3 + 2] = b
    })

    // Store base colors for intensity calculations
    baseColorsRef.current = new Float32Array(colors)

    return { positions, colors }
  }, [frames, colorMode])

  // Highlight current frame and selection with fade effects
  useEffect(() => {
    if (!pointsRef.current || baseColorsRef.current.length === 0) return

    const geometry = pointsRef.current.geometry
    const colors = geometry.attributes.color.array as Float32Array

    frames.forEach((frame, i) => {
      const timeDiff = frame.t - currentTime
      const isInSelection = selectedRange && frame.t >= selectedRange[0] && frame.t <= selectedRange[1]
      const isCurrentFrame = Math.abs(timeDiff) < 0.05

      const baseR = baseColorsRef.current[i * 3]
      const baseG = baseColorsRef.current[i * 3 + 1]
      const baseB = baseColorsRef.current[i * 3 + 2]

      let r, g, b, intensity

      if (isCurrentFrame) {
        // Bright highlight for current frame
        intensity = 2.0
        r = baseR * intensity
        g = baseG * intensity
        b = baseB * intensity
      } else if (timeDiff < 0) {
        // Already traversed - fade from bright to gray over time
        const timeAgo = Math.abs(timeDiff)
        const fadeTime = 2.0 // seconds to fade from bright to gray

        if (timeAgo < fadeTime) {
          // Fade from bright (1.5) to gray (0.15) over fadeTime
          const fadeProgress = timeAgo / fadeTime
          intensity = 1.5 - (1.35 * fadeProgress) // 1.5 -> 0.15

          // Mix towards gray as we fade
          const grayAmount = fadeProgress
          const grayValue = 0.15

          r = baseR * intensity * (1 - grayAmount) + grayValue * grayAmount
          g = baseG * intensity * (1 - grayAmount) + grayValue * grayAmount
          b = baseB * intensity * (1 - grayAmount) + grayValue * grayAmount
        } else {
          // Fully faded to gray
          const grayValue = 0.15
          r = grayValue
          g = grayValue
          b = grayValue
        }
      } else if (timeDiff > 0) {
        // Not yet traversed - start with pulsing bright red, then fade to rainbow
        const timeUntil = timeDiff
        const fadeInTime = 1.0 // seconds ahead to start fading in

        if (timeUntil < fadeInTime) {
          const fadeProgress = 1 - (timeUntil / fadeInTime)

          // Calculate pulse based on time (creates pulsing effect)
          const pulseSpeed = 10 // Hz
          const pulse = 0.7 + 0.3 * Math.sin((Date.now() / 1000) * pulseSpeed * Math.PI * 2 + i * 0.1)

          if (fadeProgress < 0.4) {
            // Start as bright pulsing red
            const redPhase = fadeProgress / 0.4
            r = 1.0 * pulse
            g = 0.0
            b = 0.0
            intensity = redPhase * pulse
            r *= intensity
          } else {
            // Transition from red to rainbow color
            const transitionPhase = (fadeProgress - 0.4) / 0.6
            const redR = 1.0
            const redG = 0.0
            const redB = 0.0

            // Mix red with target rainbow color
            r = redR * (1 - transitionPhase) + baseR * transitionPhase
            g = redG * (1 - transitionPhase) + baseG * transitionPhase
            b = redB * (1 - transitionPhase) + baseB * transitionPhase

            // Apply pulse to make it flashier
            const pulseFactor = 1 + (1 - transitionPhase) * pulse * 0.5
            r *= pulseFactor
            g *= pulseFactor
            b *= pulseFactor
          }
        } else {
          // Far in the future - stay black
          r = 0
          g = 0
          b = 0
        }
      } else {
        // Default case
        r = baseR
        g = baseG
        b = baseB
      }

      // Handle selection highlighting
      if (isInSelection && selectedRange) {
        r *= 1.2
        g *= 1.2
        b *= 1.2
      } else if (selectedRange && !isInSelection) {
        r *= 0.3
        g *= 0.3
        b *= 0.3
      }

      colors[i * 3] = r
      colors[i * 3 + 1] = g
      colors[i * 3 + 2] = b
    })

    geometry.attributes.color.needsUpdate = true
  }, [currentTime, selectedRange, frames])

  return (
    <points ref={pointsRef}>
      <bufferGeometry>
        <bufferAttribute
          attach="attributes-position"
          count={positions.length / 3}
          array={positions}
          itemSize={3}
        />
        <bufferAttribute
          attach="attributes-color"
          count={colors.length / 3}
          array={colors}
          itemSize={3}
        />
      </bufferGeometry>
      <pointsMaterial size={0.08} vertexColors sizeAttenuation />
    </points>
  )
}

function GridHelper() {
  return (
    <>
      <gridHelper args={[10, 20, '#1a3a4a', '#0d1f2a']} />
      <axesHelper args={[6]} />
    </>
  )
}

export function FrameSpace3D(props: FrameSpace3DProps) {
  return (
    <div style={{ width: '100%', height: '100%', background: '#0b0f14' }}>
      <Canvas camera={{ position: [8, 8, 8], fov: 50 }}>
        <color attach="background" args={['#0b0f14']} />
        <ambientLight intensity={0.5} />
        <pointLight position={[10, 10, 10]} />
        <FramePoints {...props} />
        <AnimatedTrail frames={props.frames} currentTime={props.currentTime} />
        <ConnectingLines frames={props.frames} currentTime={props.currentTime} />
        <EnergyWave frames={props.frames} currentTime={props.currentTime} />
        <GridHelper />
        <OrbitControls enableDamping dampingFactor={0.05} />
      </Canvas>
    </div>
  )
}
