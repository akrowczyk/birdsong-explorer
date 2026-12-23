import { useRef, useEffect, useMemo } from 'react'
import * as d3 from 'd3'
import type { Event, Edge } from '../types'

interface GraphViewProps {
  events: Event[]
  edges: Edge[]
  colorMode: 'time' | 'domFreq' | 'cluster' | 'energy'
  selectedRange: [number, number] | null
  onEventClick: (event: Event) => void
}

interface Node extends d3.SimulationNodeDatum {
  id: string
  event: Event
  color: string
}

interface Link extends d3.SimulationLinkDatum<Node> {
  source: string | Node
  target: string | Node
  weight: number
}

export function GraphView({ events, edges, colorMode, selectedRange, onEventClick }: GraphViewProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  const simulationRef = useRef<d3.Simulation<Node, Link> | null>(null)
  const nodesRef = useRef<Node[]>([])
  const linksRef = useRef<Link[]>([])

  // Create nodes and links
  const { nodes, links } = useMemo(() => {
    const colorValues = events.map(e => {
      if (colorMode === 'time') return e.t0
      if (colorMode === 'domFreq') return e.features.domFreq
      return e.features.rms
    })

    const minVal = Math.min(...colorValues)
    const maxVal = Math.max(...colorValues)
    const range = maxVal - minVal

    const nodes: Node[] = events.map((event, i) => {
      const t = range > 0 ? (colorValues[i] - minVal) / range : 0
      const r = Math.floor(t * 255)
      const g = Math.floor((0.3 + t * 0.5) * 255)
      const b = Math.floor((1 - t * 0.7) * 255)
      const color = `rgb(${r},${g},${b})`

      return {
        id: event.id,
        event,
        color
      }
    })

    const links: Link[] = edges.map(edge => ({
      source: edge.a,
      target: edge.b,
      weight: edge.w
    }))

    return { nodes, links }
  }, [events, edges, colorMode])

  // Initialize force simulation
  useEffect(() => {
    const canvas = canvasRef.current
    const container = containerRef.current
    if (!canvas || !container) return

    const rect = container.getBoundingClientRect()
    const width = rect.width
    const height = rect.height

    canvas.width = width
    canvas.height = height

    nodesRef.current = nodes
    linksRef.current = links

    // Create simulation
    const simulation = d3.forceSimulation<Node>(nodes)
      .force('link', d3.forceLink<Node, Link>(links)
        .id(d => d.id)
        .distance(d => 50 / (d.weight + 0.1))
        .strength(d => d.weight)
      )
      .force('charge', d3.forceManyBody().strength(-100))
      .force('center', d3.forceCenter(width / 2, height / 2))
      .force('collision', d3.forceCollide().radius(10))
      .alphaDecay(0.02)
      .on('tick', () => {
        render()
      })

    simulationRef.current = simulation

    function render() {
      if (!canvas) return
      const ctx = canvas.getContext('2d')!
      ctx.clearRect(0, 0, width, height)

      // Draw edges
      ctx.strokeStyle = '#1a3a4a'
      ctx.lineWidth = 1
      linksRef.current.forEach(link => {
        const source = link.source as Node
        const target = link.target as Node
        if (!source.x || !source.y || !target.x || !target.y) return

        ctx.globalAlpha = 0.3 * (link.weight || 0.5)
        ctx.beginPath()
        ctx.moveTo(source.x, source.y)
        ctx.lineTo(target.x, target.y)
        ctx.stroke()
      })

      ctx.globalAlpha = 1

      // Draw nodes
      nodesRef.current.forEach(node => {
        if (!node.x || !node.y) return

        const isInSelection = selectedRange &&
          node.event.t0 >= selectedRange[0] &&
          node.event.t1 <= selectedRange[1]

        let radius = 5
        let alpha = 1

        if (isInSelection) {
          radius = 8
          alpha = 1
        } else if (selectedRange) {
          radius = 4
          alpha = 0.3
        }

        ctx.globalAlpha = alpha
        ctx.fillStyle = node.color
        ctx.beginPath()
        ctx.arc(node.x, node.y, radius, 0, Math.PI * 2)
        ctx.fill()

        // Draw outline
        ctx.strokeStyle = '#ffffff'
        ctx.lineWidth = isInSelection ? 2 : 1
        ctx.stroke()
      })

      ctx.globalAlpha = 1
    }

    return () => {
      simulation.stop()
    }
  }, [nodes, links, selectedRange])

  // Handle click
  const handleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current
    if (!canvas) return

    const rect = canvas.getBoundingClientRect()
    const x = e.clientX - rect.left
    const y = e.clientY - rect.top

    // Find clicked node
    for (const node of nodesRef.current) {
      if (!node.x || !node.y) continue
      const dx = node.x - x
      const dy = node.y - y
      const dist = Math.sqrt(dx * dx + dy * dy)

      if (dist < 10) {
        onEventClick(node.event)
        break
      }
    }
  }

  // Handle hover for tooltip
  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current
    if (!canvas) return

    const rect = canvas.getBoundingClientRect()
    const x = e.clientX - rect.left
    const y = e.clientY - rect.top

    let hoveredNode: Node | null = null
    for (const node of nodesRef.current) {
      if (!node.x || !node.y) continue
      const dx = node.x - x
      const dy = node.y - y
      const dist = Math.sqrt(dx * dx + dy * dy)

      if (dist < 10) {
        hoveredNode = node
        break
      }
    }

    canvas.style.cursor = hoveredNode ? 'pointer' : 'default'

    // TODO: Show tooltip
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
        onClick={handleClick}
        onMouseMove={handleMouseMove}
      />
    </div>
  )
}
