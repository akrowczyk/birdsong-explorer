export function EmptyState({ busy, progress, onSample }: {
  busy: boolean
  progress: { stage: string; pct: number } | null
  onSample: () => void
}) {
  return (
    <main className="empty" role="status">
      <img src={import.meta.env.BASE_URL + 'bird.svg'} alt="" width="64" />
      {busy ? <>
        <h1>Analyzing recording…</h1>
        <p>{progress ? `${progress.stage} · ${Math.round(progress.pct * 100)}%` : 'Decoding audio'}</p>
      </> : <>
        <h1>Open or drop a birdsong recording</h1>
        <p>WAV, MP3, M4A, FLAC or OGG</p>
        <button className="btn primary" onClick={onSample}>Try the sample recording</button>
      </>}
    </main>
  )
}
