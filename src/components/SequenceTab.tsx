import { useMemo, useState } from 'react'
import { forceCenter, forceCollide, forceLink, forceManyBody, forceSimulation, type SimulationLinkDatum, type SimulationNodeDatum } from 'd3'
import { useApp, useElementSize } from '../state'
import { fmtNum, fmtPct, typeColor } from '../lib/format'

export function SequenceTab() {
  const { result, highlightType, selectSyllable, setView, setSelection, selected } = useApp()
  const { sequence: q, bouts, syllables, types } = result
  const [showAll, setShowAll] = useState(false)

  if (types.length === 0) return <div className="muted">No syllables detected yet.</div>

  const shownBouts = showAll ? bouts : bouts.slice(0, 40)

  return (
    <>
      <div className="section">
        <div className="tiles">
          <Metric label="Transition entropy" value={fmtNum(q.transitionEntropy, 2)} sub={`bits · max ${fmtNum(q.maxEntropy, 2)}`} />
          <Metric label="Linearity" value={fmtNum(q.linearity, 2)} sub="1 = fixed order" />
          <Metric label="Consistency" value={fmtPct(q.consistency)} sub="follow top path" />
          <Metric label="Repetition" value={fmtPct(q.repetition)} sub="A→A transitions" />
          <Metric label="Phrase length" value={fmtNum(q.meanPhraseLength, 1)} sub="syllables / run" />
          <Metric label="Song variants" value={String(q.songTypes.length)} sub={`of ${bouts.length} songs`} />
        </div>
      </div>

      {types.length > 1 && (
        <div className="section">
          <div className="section-title">
            Transition graph <span className="hint">arrow width = P(next | current) · click a node to highlight</span>
          </div>
          <TransitionGraph />
        </div>
      )}

      {types.length > 1 && (
        <div className="section">
          <div className="section-title">
            Transition matrix <span className="hint">row = current type, column = next type</span>
          </div>
          <TransitionMatrix />
        </div>
      )}

      {q.topNGrams.length > 0 && (
        <div className="section">
          <div className="section-title">
            Recurring motifs <span className="hint">repeats collapsed</span>
          </div>
          {q.topNGrams.map(g => (
            <div key={g.gram.join()} style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 5 }}>
              <div className="seq">
                {g.gram.map((l, i) => (
                  <span key={i} className="chip" style={{ background: typeColor(types.find(t => t.label === l)?.id ?? 99) }}>
                    {l}
                  </span>
                ))}
              </div>
              <span className="mono muted small">×{g.count}</span>
            </div>
          ))}
        </div>
      )}

      <div className="section">
        <div className="section-title">
          Songs <span className="hint">click a song to zoom · click a syllable to play</span>
        </div>
        {shownBouts.map(b => (
          <div
            key={b.index}
            className="bout-row"
            onClick={() => {
              const pad = (b.t1 - b.t0) * 0.08 + 0.05
              setView({ t0: b.t0 - pad, t1: b.t1 + pad })
              setSelection([b.t0, b.t1])
            }}
          >
            <div className="bout-meta">
              Song {b.index + 1} · {b.t0.toFixed(2)} s · {(b.t1 - b.t0).toFixed(2)} s · {b.syllables.length} syllables
            </div>
            <div className="seq">
              {b.syllables.map(i => {
                const s = syllables[i]
                return (
                  <span
                    key={i}
                    className={`chip ${highlightType !== null && highlightType !== s.type ? 'dim' : ''}`}
                    style={{ background: typeColor(s.type), outline: selected === i ? '2px solid #fff' : undefined }}
                    onClick={e => {
                      e.stopPropagation()
                      selectSyllable(i, { play: true })
                    }}
                    title={`#${i + 1} · ${Math.round(s.duration * 1000)} ms`}
                  >
                    {s.label}
                  </span>
                )
              })}
            </div>
          </div>
        ))}
        {bouts.length > 40 && !showAll && (
          <button className="btn ghost" style={{ marginTop: 8 }} onClick={() => setShowAll(true)}>
            Show all {bouts.length} songs
          </button>
        )}
      </div>

      {q.songTypes.length > 1 && (
        <div className="section">
          <div className="section-title">Song patterns</div>
          {q.songTypes.slice(0, 12).map(p => (
            <div key={p.pattern} className="mono small" style={{ display: 'flex', gap: 10, marginBottom: 4 }}>
              <span className="muted" style={{ minWidth: 28 }}>×{p.count}</span>
              <span style={{ wordBreak: 'break-all' }}>{p.pattern}</span>
            </div>
          ))}
        </div>
      )}
    </>
  )
}

function Metric({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <div className="tile">
      <div className="label">{label}</div>
      <div className="value">{value}</div>
      <div className="sub">{sub}</div>
    </div>
  )
}

function TransitionMatrix() {
  const { result, setHighlightType } = useApp()
  const { transitions: T } = result.sequence
  const types = result.types
  const [hover, setHover] = useState<{ i: number; j: number } | null>(null)
  const rows = T.map(r => {
    const s = r.reduce((a, b) => a + b, 0)
    return r.map(c => (s ? c / s : 0))
  })
  const cell = Math.max(22, Math.min(34, Math.floor(360 / (types.length + 1))))
  // Sequential ramp from surface to light blue
  const shade = (p: number) => {
    const a = [24, 32, 51]
    const b = [158, 197, 244]
    const u = Math.sqrt(p)
    return `rgb(${a.map((x, k) => Math.round(x + (b[k] - x) * u)).join(',')})`
  }
  return (
    <div style={{ position: 'relative' }}>
      <div style={{ display: 'grid', gridTemplateColumns: `${cell}px repeat(${types.length}, ${cell}px)`, gap: 2 }}>
        <div />
        {types.map(t => (
          <div key={t.id} className="chip" style={{ background: typeColor(t.id), width: cell, cursor: 'pointer' }} onClick={() => setHighlightType(t.id)}>
            {t.label}
          </div>
        ))}
        {types.map((t, i) => (
          <Row key={t.id}>
            <div className="chip" style={{ background: typeColor(t.id), width: cell, height: cell, cursor: 'pointer' }} onClick={() => setHighlightType(t.id)}>
              {t.label}
            </div>
            {types.map((_, j) => {
              const p = rows[i][j]
              return (
                <div
                  key={j}
                  onMouseEnter={() => setHover({ i, j })}
                  onMouseLeave={() => setHover(null)}
                  style={{
                    width: cell,
                    height: cell,
                    borderRadius: 3,
                    background: p > 0 ? shade(p) : '#16181d',
                    color: p > 0.45 ? '#0c0d10' : '#b4b2aa',
                    fontSize: 10,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontFamily: 'var(--font-mono)',
                    outline: hover && hover.i === i && hover.j === j ? '1.5px solid #fff' : undefined
                  }}
                >
                  {p >= 0.005 ? Math.round(p * 100) : ''}
                </div>
              )
            })}
          </Row>
        ))}
      </div>
      <div className="small muted" style={{ marginTop: 6, minHeight: 16 }}>
        {hover ? (
          <span className="mono">
            {types[hover.i].label} → {types[hover.j].label}: {T[hover.i][hover.j]} transitions ({fmtPct(rows[hover.i][hover.j])} of {types[hover.i].label})
          </span>
        ) : (
          'Values are percentages of each row. Hover a cell for counts.'
        )}
      </div>
    </div>
  )
}

function Row({ children }: { children: React.ReactNode }) {
  return <>{children}</>
}

interface GNode extends SimulationNodeDatum {
  id: number
  r: number
}
interface GLink extends SimulationLinkDatum<GNode> {
  p: number
  count: number
  from: number
  to: number
}

function TransitionGraph() {
  const { result, highlightType, setHighlightType } = useApp()
  const [ref, size] = useElementSize<HTMLDivElement>()
  const [hover, setHover] = useState<GLink | null>(null)
  const W = size.width || 380
  const H = 300
  const { transitions: T } = result.sequence
  const types = result.types

  const layout = useMemo(() => {
    const maxCount = Math.max(...types.map(t => t.count))
    const nodes: GNode[] = types.map((t, i) => {
      const a = (i / types.length) * Math.PI * 2
      const R = Math.min(W, H) / 2 - 50
      return { id: t.id, r: 11 + 13 * Math.sqrt(t.count / maxCount), x: W / 2 + Math.cos(a) * R, y: H / 2 + Math.sin(a) * R }
    })
    const links: GLink[] = []
    T.forEach((row, i) => {
      const s = row.reduce((a, b) => a + b, 0)
      row.forEach((c, j) => {
        if (c > 0 && c / s >= 0.04) links.push({ source: i, target: j, p: c / s, count: c, from: i, to: j })
      })
    })
    const sim = forceSimulation(nodes)
      .force('charge', forceManyBody().strength(-320))
      .force('link', forceLink<GNode, GLink>(links.filter(l => l.from !== l.to)).id(d => d.id).distance(Math.min(150, W / 3)).strength(l => 0.1 + 0.4 * l.p))
      .force('center', forceCenter(W / 2, H / 2))
      .force('collide', forceCollide<GNode>().radius(d => d.r + 16))
      .stop()
    for (let i = 0; i < 300; i++) sim.tick()
    for (const n of nodes) {
      n.x = Math.max(n.r + 18, Math.min(W - n.r - 18, n.x!))
      n.y = Math.max(n.r + 22, Math.min(H - n.r - 8, n.y!))
    }
    return { nodes, links }
  }, [T, types, W])

  const byId = new Map(layout.nodes.map(n => [n.id, n]))

  return (
    <div ref={ref} style={{ position: 'relative' }}>
      <svg width={W} height={H} role="img" aria-label="Syllable transition graph" style={{ background: '#0f1013', borderRadius: 8, border: '1px solid #2a2d35' }}>
        <defs>
          {types.map(t => (
            <marker key={t.id} id={`arrow-${t.id}`} viewBox="0 0 10 10" refX={8} refY={5} markerWidth={9} markerHeight={9} markerUnits="userSpaceOnUse" orient="auto-start-reverse">
              <path d="M0,0 L10,5 L0,10 z" fill={typeColor(t.id)} />
            </marker>
          ))}
        </defs>
        {layout.links.map((l, k) => {
          const a = byId.get(l.from)!
          const b = byId.get(l.to)!
          const dim = highlightType !== null && highlightType !== l.from && highlightType !== l.to
          const width = 1 + 6 * l.p
          const color = typeColor(l.from)
          let d: string
          if (l.from === l.to) {
            const x = a.x!
            const y = a.y! - a.r
            d = `M${x - 7},${y + 3} C${x - 30},${y - 38} ${x + 30},${y - 38} ${x + 7},${y + 2}`
          } else {
            const dx = b.x! - a.x!
            const dy = b.y! - a.y!
            const len = Math.hypot(dx, dy) || 1
            const ux = dx / len
            const uy = dy / len
            const sx = a.x! + ux * a.r
            const sy = a.y! + uy * a.r
            const ex = b.x! - ux * (b.r + 3)
            const ey = b.y! - uy * (b.r + 3)
            // bend so A→B and B→A separate
            const mx = (sx + ex) / 2 - uy * 28
            const my = (sy + ey) / 2 + ux * 28
            d = `M${sx},${sy} Q${mx},${my} ${ex},${ey}`
          }
          return (
            <g key={k} onMouseEnter={() => setHover(l)} onMouseLeave={() => setHover(null)} style={{ cursor: 'default' }}>
              <path d={d} fill="none" stroke="transparent" strokeWidth={12} />
              <path d={d} fill="none" stroke={color} strokeWidth={width} opacity={dim ? 0.1 : 0.35 + 0.6 * l.p} markerEnd={`url(#arrow-${l.from})`} />
            </g>
          )
        })}
        {layout.nodes.map(n => {
          const t = types.find(x => x.id === n.id)!
          const dim = highlightType !== null && highlightType !== n.id
          return (
            <g key={n.id} transform={`translate(${n.x},${n.y})`} style={{ cursor: 'pointer' }} onClick={() => setHighlightType(highlightType === n.id ? null : n.id)} opacity={dim ? 0.35 : 1}>
              <circle r={n.r} fill={typeColor(n.id)} stroke="#0f1013" strokeWidth={2} />
              <text textAnchor="middle" dy="0.35em" fontSize={12} fontWeight={700} fill="#0c0d10" fontFamily="var(--font-mono)">
                {t.label}
              </text>
              <text textAnchor="middle" y={n.r + 12} fontSize={9.5} fill="#93a3b7" fontFamily="var(--font-mono)">
                ×{t.count}
              </text>
            </g>
          )
        })}
      </svg>
      {hover && (
        <div className="viz-tip mono" style={{ left: 8, top: 8 }}>
          {types[hover.from].label} → {types[hover.to].label}: {hover.count}× ({fmtPct(hover.p)})
        </div>
      )}
    </div>
  )
}
