import { useEffect, useRef, useState } from 'react'
import { ArrowUpRight, AudioLines, FileArchive, Pause, Play, Search } from 'lucide-react'
import { archiveSearch, downloadPage, guide, localGuides, readGuide, type GuideTrack } from '../lib/guide'
import { Modal } from './Controls'

interface Props {
  open: boolean
  current: GuideTrack | null
  volume: number
  onClose: () => void
  onLoad: (track: GuideTrack, audio: Blob) => void
}

const filters = ['All', 'Song', 'Call', 'Drum'] as const

export function Library({ open, current, volume, onClose, onLoad }: Props) {
  const [audio, setAudio] = useState(new Map<string, Blob>())
  const [query, setQuery] = useState('')
  const [kind, setKind] = useState<typeof filters[number]>('All')
  const [playing, setPlaying] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const fetched = useRef(false)
  const preview = useRef<HTMLAudioElement | null>(null)
  const picker = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLDivElement>(null)

  function addGuides(results: PromiseSettledResult<Map<string, Blob>>[]) {
    setAudio(previous => {
      const merged = new Map(previous)
      for (const result of results) {
        if (result.status === 'fulfilled') result.value.forEach((blob, id) => merged.set(id, blob))
      }
      return merged
    })
    setBusy(false)
  }

  useEffect(() => {
    if (!open || fetched.current) return
    fetched.current = true
    setBusy(true)
    void localGuides().then(addGuides)
  }, [open])

  function stop() {
    const player = preview.current
    if (!player) return
    preview.current = null
    player.pause()
    URL.revokeObjectURL(player.src)
    setPlaying(null)
  }

  useEffect(() => {
    if (open) {
      setMessage('')
      return stop
    }
  }, [open])

  useEffect(() => {
    list.current?.scrollTo(0, 0)
    stop()
  }, [kind, query])

  function listen(track: GuideTrack, file: Blob) {
    stop()
    if (playing === track.ref) return
    if (volume === 0) {
      setMessage('Playback is muted. Unmute the main player to preview tracks.')
      return
    }
    const player = new Audio(URL.createObjectURL(file))
    preview.current = player
    player.volume = volume
    player.onended = () => { if (preview.current === player) stop() }
    setPlaying(track.ref)
    setMessage('')
    void player.play().catch(() => {
      if (preview.current !== player) return
      stop()
      setMessage('Could not play this preview. Try importing the guide again.')
    })
  }

  async function importFiles(files: File[]) {
    if (!files.length) return
    if (files.length > 2) {
      setMessage('Select up to two guide ZIP files at a time.')
      return
    }
    setMessage('')
    setBusy(true)
    const results = await Promise.allSettled(files.map(readGuide))
    addGuides(results)
    if (results.some(r => r.status === 'rejected')) {
      setMessage('Choose the original Eastern or Western Backyard Birds ZIP. Use Open for individual audio files.')
    }
  }

  if (!open) return null
  const words = query.trim().toLowerCase().split(/\s+/)
  const matches = guide.filter(t => {
    if (audio.size && !audio.has(t.ref)) return false
    if (kind !== 'All' && !t.sound.includes(kind)) return false
    const text = [t.species, t.sound, t.ref, t.eastern ? 'Eastern' : '', t.western ? 'Western' : ''].join(' ').toLowerCase()
    return words.every(word => text.includes(word))
  })

  return (
    <Modal title="Macaulay Library" onClose={onClose}>
      <section className="library">
        <div className="guide-heading">
          <div><h2>Voices of Backyard Birds</h2><p>Cornell Lab of Ornithology</p></div>
          <a href={archiveSearch} target="_blank" rel="noreferrer">Full archive <ArrowUpRight size={14} /></a>
        </div>
        {audio.size < guide.length && !busy && <p className="guide-help">
          Get Cornell’s <a href={downloadPage} target="_blank" rel="noreferrer">free Eastern and Western guides</a> and import the original ZIPs here to preview and analyze their recordings.
        </p>}
        <label className="guide-search">
          <Search />
          <input type="search" aria-label="Search recordings" placeholder="Find a species, sound or ML number" value={query} onChange={e => setQuery(e.target.value)} />
        </label>
        <div className="guide-filters">
          {filters.map(filter => <button className="btn ghost" key={filter} aria-pressed={kind === filter} onClick={() => setKind(filter)}>{filter}</button>)}
          <span role="status">{busy ? 'Loading…' : matches.length + (matches.length === 1 ? ' track' : ' tracks')}</span>
        </div>
        {message && <p className="guide-help" role="alert">{message}</p>}
        <div className="guide-list" ref={list}>
          {matches.map(track => {
            const { species, sound, ref, url } = track
            const file = audio.get(ref)
            const isPlaying = playing === ref
            return (
              <div className="guide-row" key={ref} aria-current={current?.ref === ref || undefined}>
                <button className="audition" aria-label={(isPlaying ? 'Stop preview ' : 'Preview ') + species + ' ' + sound}
                  disabled={!file} aria-pressed={isPlaying} onClick={() => file && listen(track, file)}>
                  {isPlaying ? <Pause size={14} fill="currentColor" /> : <Play size={14} fill="currentColor" />}
                </button>
                <div className="guide-title">
                  <strong>{species}</strong>
                  <small>{sound} · {track.seconds.toFixed(1)} s · {url ? <a href={url} target="_blank" rel="noreferrer">{ref} <ArrowUpRight size={13} /></a> : ref}</small>
                </div>
                <button className="btn compact" disabled={!file} aria-label={'Analyze ' + species + ' ' + sound + ' ' + ref}
                  onClick={() => { if (file) { stop(); onLoad(track, file) } }}>
                  <AudioLines size={14} />Analyze
                </button>
              </div>
            )
          })}
          {!matches.length && <p className="empty">No matching recordings. Try a different sound or species.</p>}
        </div>
        <div className="guide-bottom">
          <a href={downloadPage} target="_blank" rel="noreferrer">Cornell downloads <ArrowUpRight size={14} /></a>
          <input type="file" hidden ref={picker} accept=".zip,application/zip" multiple onChange={e => {
            void importFiles(Array.from(e.target.files ?? []))
            e.target.value = ''
          }} />
          <button className="btn compact" disabled={busy} onClick={() => picker.current?.click()}><FileArchive size={14} />Import ZIP</button>
        </div>
      </section>
    </Modal>
  )
}
