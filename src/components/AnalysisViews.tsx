import { Component, lazy, Suspense, type ReactNode } from 'react'
import type { AnalysisSettings } from '../types'
import { RepertoireTab } from './RepertoireTab'
import { SequenceTab } from './SequenceTab'
import { TableTab } from './TableTab'
import type { Tab } from './TopBar'

const SpaceTab = lazy(() => import('./SpaceTab').then(m => ({ default: m.SpaceTab })))

// Keep audio and the other views available when a browser cannot initialize WebGL.
class SpaceBoundary extends Component<{ children: ReactNode }> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  render() {
    if (this.state.failed) return <div className="empty">
      <h2>3D view unavailable</h2>
      <p>Check that WebGL 2 is enabled or open Repertoire to compare syllables.</p>
    </div>
    return this.props.children
  }
}

export function AnalysisViews({ tab, settings, onSettings }: {
  tab: Tab
  settings: AnalysisSettings
  onSettings: (s: AnalysisSettings) => void
}) {
  return (
    <section className={'card tab-body' + (tab === 'Table' || tab === '3D Space' ? ' flush' : '')}>
      {tab === 'Repertoire' && <RepertoireTab settings={settings} onSettings={onSettings} />}
      {tab === 'Syntax' && <SequenceTab />}
      {tab === '3D Space' && (
        <SpaceBoundary>
          <Suspense fallback={<p className="empty">Loading 3D view…</p>}><SpaceTab /></Suspense>
        </SpaceBoundary>
      )}
      {tab === 'Table' && <TableTab />}
    </section>
  )
}
