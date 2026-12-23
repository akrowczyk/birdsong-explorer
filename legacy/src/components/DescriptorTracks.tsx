import { useRef, useEffect, useMemo } from 'react'
import type { Frame } from '../types'

interface DescriptorTracksProps {
  frames: Frame[]
  currentTime: number
  selectedRange: [number, number] | null
  onTimeClick: (time: number) => void
  onRangeSelect: (range: [number, number]) => void
}

const DESCRIPTORS = [
  { key: 'rms' as const, label: 'RMS ENERGY', color: '#00ff00' },
  { key: 'centroid' as const, label: 'CENTROID', color: '#00ffff' },
  { key: 'spread' as const, label: 'SPREAD', color: '#ffff00' },
  { key: 'crest' as const, label: 'CREST', color: '#ff00ff' },
  { key: 'flatness' as const, label: 'FLATNESS', color: '#ff8800' },
  { key: 'rolloff' as const, label: 'ROLLOFF', color: '#8800ff' },
  { key: 'domFreq' as const, label: 'DOM FREQ', color: '#ff0088' }
]

export function DescriptorTracks({ frames, currentTime, selectedRange, onTimeClick, onRangeSelect }: DescriptorTracksProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  const isDraggingRef = useRef(false)
  const dragStartRef = useRef(0)

  const duration = useMemo(() => {
    return frames.length > 0 ? frames[frames.length - 1].t : 1
  }, [frames])

  useEffect(() => {
    const canvas = canvasRef.current
    const container = containerRef.current
    if (!canvas || !container) return

    const ctx = canvas.getContext('2d')!
    const dpr = window.devicePixelRatio || 1
    const rect = container.getBoundingClientRect()

    canvas.width = rect.width * dpr
    canvas.height = rect.height * dpr
    canvas.style.width = `${rect.width}px`
    canvas.style.height = `${rect.height}px`
    ctx.scale(dpr, dpr)

    const width = rect.width
    const height = rect.height
    const trackHeight = height / DESCRIPTORS.length
    const padding = 40

    ctx.fillStyle = '#0b0f14'
    ctx.fillRect(0, 0, width, height)

    // Draw each descriptor track
    DESCRIPTORS.forEach((descriptor, idx) => {
      const y0 = idx * trackHeight
      const plotHeight = trackHeight - 20

      // Extract values and normalize
      const values = frames.map(f => f[descriptor.key])
      const sorted = [...values].sort((a, b) => a - b)
      const p5 = sorted[Math.floor(sorted.length * 0.05)]
      const p95 = sorted[Math.floor(sorted.length * 0.95)]
      const range = p95 - p5

      // Draw label
      ctx.fillStyle = '#888'
      ctx.font = '10px monospace'
      ctx.textAlign = 'right'
      ctx.fillText(descriptor.label, padding - 5, y0 + trackHeight / 2)

      // Draw grid line
      ctx.strokeStyle = '#1a3a4a'
      ctx.lineWidth = 1
      ctx.beginPath()
      ctx.moveTo(padding, y0 + plotHeight / 2)
      ctx.lineTo(width, y0 + plotHeight / 2)
      ctx.stroke()

      // Draw trace
      ctx.strokeStyle = descriptor.color
      ctx.lineWidth = 1.5
      ctx.beginPath()

      frames.forEach((frame, i) => {
        const x = padding + ((frame.t / duration) * (width - padding - 10))
        const normalized = range > 0 ? (frame[descriptor.key] - p5) / range : 0.5
        const y = y0 + plotHeight - (normalized * plotHeight * 0.8) - plotHeight * 0.1

        if (i === 0) {
          ctx.moveTo(x, y)
        } else {
          ctx.lineTo(x, y)
        }
      })

      ctx.stroke()

      // Draw points
      ctx.fillStyle = descriptor.color
      frames.forEach((frame, i) => {
        if (i % 5 === 0) {
          const x = padding + ((frame.t / duration) * (width - padding - 10))
          const normalized = range > 0 ? (frame[descriptor.key] - p5) / range : 0.5
          const y = y0 + plotHeight - (normalized * plotHeight * 0.8) - plotHeight * 0.1

          ctx.beginPath()
          ctx.arc(x, y, 2, 0, Math.PI * 2)
          ctx.fill()
        }
      })
    })

    // Draw playhead
    if (currentTime >= 0) {
      const x = padding + ((currentTime / duration) * (width - padding - 10))
      ctx.strokeStyle = '#ffffff'
      ctx.lineWidth = 2
      ctx.setLineDash([5, 5])
      ctx.beginPath()
      ctx.moveTo(x, 0)
      ctx.lineTo(x, height)
      ctx.stroke()
      ctx.setLineDash([])
    }

    // Draw selection
    if (selectedRange) {
      const x1 = padding + ((selectedRange[0] / duration) * (width - padding - 10))
      const x2 = padding + ((selectedRange[1] / duration) * (width - padding - 10))
      ctx.fillStyle = 'rgba(0, 255, 255, 0.1)'
      ctx.fillRect(x1, 0, x2 - x1, height)
      ctx.strokeStyle = '#00ffff'
      ctx.lineWidth = 2
      ctx.strokeRect(x1, 0, x2 - x1, height)
    }
  }, [frames, currentTime, selectedRange, duration])

  const handleMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current
    if (!canvas) return

    const rect = canvas.getBoundingClientRect()
    const x = e.clientX - rect.left
    const padding = 40
    const timeX = ((x - padding) / (rect.width - padding - 10)) * duration

    isDraggingRef.current = true
    dragStartRef.current = Math.max(0, Math.min(duration, timeX))
  }

  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!isDraggingRef.current) return

    const canvas = canvasRef.current
    if (!canvas) return

    const rect = canvas.getBoundingClientRect()
    const x = e.clientX - rect.left
    const padding = 40
    const timeX = ((x - padding) / (rect.width - padding - 10)) * duration
    const clampedTime = Math.max(0, Math.min(duration, timeX))

    const start = Math.min(dragStartRef.current, clampedTime)
    const end = Math.max(dragStartRef.current, clampedTime)
    onRangeSelect([start, end])
  }

  const handleMouseUp = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (isDraggingRef.current) {
      isDraggingRef.current = false

      const canvas = canvasRef.current
      if (!canvas) return

      const rect = canvas.getBoundingClientRect()
      const x = e.clientX - rect.left
      const padding = 40
      const timeX = ((x - padding) / (rect.width - padding - 10)) * duration

      // If it was just a click (not a drag), seek to that time
      if (Math.abs(timeX - dragStartRef.current) < 0.05) {
        onTimeClick(dragStartRef.current)
        onRangeSelect([0, duration]) // Clear selection
      }
    }
  }

  return (
    <div
      ref={containerRef}
      style={{
        width: '100%',
        height: '100%',
        background: '#0b0f14',
        position: 'relative'
      }}
    >
      <canvas
        ref={canvasRef}
        style={{ cursor: 'crosshair' }}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onMouseLeave={() => { isDraggingRef.current = false }}
      />
    </div>
  )
}
