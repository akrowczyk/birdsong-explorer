// Track numbers and references from the ID3 tags in Cornell’s two Voices of Backyard Birds guides.
// Some recordings appear in both guides. Zero means the recording is absent from that guide.
type Entry = [ref: string, species: string, sound: string, seconds: number, eastern: number, western: number]
const entries: Entry[] = [
  ["ML111054", "American Goldfinch", "Song, Call", 30.0, 29, 26],
  ["GFB1988", "Black-capped Chickadee", "Song", 16.6, 11, 11],
  ["ML40796", "Black-capped Chickadee", "Call", 13.4, 12, 12],
  ["ML107392", "Blue Jay", "Call 1", 12.0, 8, 0],
  ["ML105451", "Blue Jay", "Call 2", 9.9, 9, 0],
  ["ML13448", "Blue Jay", "Call 3", 8.9, 10, 0],
  ["ML107518", "Cassin's Finch", "Song", 19.5, 0, 21],
  ["ML80354", "Cassin's Finch", "Call", 10.5, 0, 22],
  ["ML105801", "Dark-eyed Junco", "Song", 15.1, 19, 0],
  ["ML130987", "Dark-eyed Junco", "Call", 8.9, 20, 0],
  ["ML107281", "Downy Woodpecker", "Calls", 13.9, 3, 3],
  ["ML44905", "Downy Woodpecker", "Drum", 17.0, 4, 4],
  ["ML84753", "Eastern Towhee", "Song", 21.8, 17, 0],
  ["ML110247", "Eastern Towhee", "Call", 10.9, 18, 0],
  ["ML111139", "Evening Grosbeak", "Calls", 30.2, 0, 27],
  ["ML22938", "House Finch", "Song", 21.1, 26, 23],
  ["ML44967", "House Finch", "Call", 9.5, 27, 24],
  ["ML22930", "Mourning Dove", "Song", 28.1, 2, 2],
  ["ML130905", "Northern Cardinal", "Song 1", 12.5, 21, 0],
  ["ML49062", "Northern Cardinal", "Song 2", 13.6, 22, 0],
  ["ML110211", "Northern Cardinal", "Call", 9.5, 23, 0],
  ["ML119469", "Northern Flicker", "Call", 13.8, 5, 5],
  ["ML105296", "Northern Flicker", "Call 2", 6.7, 6, 6],
  ["ML63117", "Northern Flicker", "Drum", 10.7, 7, 7],
  ["ML44845", "Pine Siskin", "Song, Calls", 30.0, 28, 25],
  ["ML94234", "Red-winged Blackbird", "Song", 18.1, 24, 19],
  ["ML106799", "Red-winged Blackbird", "Calls", 12.5, 25, 20],
  ["ML44859", "Steller's Jay", "Call", 10.7, 0, 8],
  ["ML119433", "Steller's Jay", "Calls", 10.4, 0, 9],
  ["ML94271", "Tufted Titmouse", "Song", 20.6, 13, 0],
  ["ML110375", "Tufted Titmouse", "Call", 9.1, 14, 0],
  ["ML120228", "Western Scrub-Jay", "Calls", 29.5, 0, 10],
  ["ML77256", "White-breasted Nuthatch", "Song", 16.4, 15, 0],
  ["ML120272", "White-breasted Nuthatch", "Song", 10.1, 0, 13],
  ["ML107225", "White-breasted Nuthatch", "Call", 14.2, 16, 0],
  ["ML109256", "White-breasted Nuthatch", "Call 1", 12.6, 0, 14],
  ["ML56885", "White-breasted Nuthatch", "Call 2", 10.5, 0, 15],
  ["ML42260", "White-crowned Sparrow", "Song 1", 17.0, 0, 16],
  ["ML130914", "White-crowned Sparrow", "Song 2", 12.4, 0, 17],
  ["ML50106", "White-crowned Sparrow", "Call", 7.9, 0, 18],
]

export const guide = entries.map(([ref, species, sound, seconds, eastern, western]) => ({
  ref, species, sound, seconds, eastern, western,
  url: ref.startsWith('ML') ? 'https://macaulaylibrary.org/asset/' + ref.slice(2) : null
}))
export type GuideTrack = typeof guide[number]
export const downloadPage = 'https://dl.allaboutbirds.org/backyardbirdsdownload'
export const archiveSearch = 'https://search.macaulaylibrary.org/catalog?mediaType=audio'

const paths = new Map<string, string>()
for (const track of guide) {
  for (const region of ['Eastern', 'Western'] as const) {
    const n = region === 'Eastern' ? track.eastern : track.western
    if (!n) continue
    const title = String(n).padStart(2, '0') + ' ' + track.species + ' ' + track.sound
    paths.set('Voices of ' + region + ' Backyard Birds/' + title + '.mp3', track.ref)
  }
}

// Only read matching MP3s into memory. Ignore the PDF, spoken introduction and macOS metadata.
export async function readGuide(zip: Blob): Promise<Map<string, Blob>> {
  if (zip.size > 24 * 1024 * 1024) throw new Error('Unexpected guide size')
  const { unzipSync } = await import('fflate')
  let total = 0
  const tracks = unzipSync(new Uint8Array(await zip.arrayBuffer()), {
    filter(entry) {
      if (!paths.has(entry.name)) return false
      total += entry.originalSize
      if (total > 32 * 1024 * 1024) throw new Error('Guide is too large')
      return true
    }
  })
  const audio = new Map<string, Blob>()
  for (const [path, bytes] of Object.entries(tracks)) {
    audio.set(paths.get(path)!, new Blob([bytes], { type: 'audio/mpeg' }))
  }
  if (!audio.size) throw new Error('No matching guide recordings')
  return audio
}

// The developer's personal ZIPs live outside public/ and the production module graph.
export async function localGuides() {
  if (!import.meta.env.DEV) return []
  return Promise.allSettled(['eastern', 'western'].map(async name => {
    const response = await fetch(import.meta.env.BASE_URL + 'cornell.local/' + name + '.zip')
    if (!response.ok || response.headers.get('Content-Type')?.includes('text/html')) throw new Error('Guide unavailable')
    return readGuide(await response.blob())
  }))
}
