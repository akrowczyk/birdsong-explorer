# Birdsong Explorer

Listen to a bird recording one syllable at a time. Birdsong Explorer turns audio into an interactive spectrogram, groups similar syllables, and shows how the bird combines them into songs.

**Audio stays in your browser.** A Web Worker runs the analysis locally. You can try the bundled recording without an account, API key, or analysis server.

![Birdsong Explorer showing the sample waveform, spectrogram, envelope and peak frequency alongside three playable songs](docs/images/analysis.png)

## Run locally

Use Node.js 22 and npm. From a terminal, run these commands.

```sh
git clone https://github.com/akrowczyk/birdsong-explorer.git
cd birdsong-explorer
npm ci
npm run dev
```

Open [localhost:5173](http://localhost:5173/) or the URL Vite prints in your terminal. The [sample recording](public/bird.wav) loads silently.

## Try the sample

1. **Listen for the short phrase.** Press `Space` to play the recording. In **Detected songs**, click the play button beside **Song 2** to hear just the short burst near 8 seconds.
2. **Slow it down.** Click the song name to zoom in. Choose **0.5×**, press `L` to loop, and press `Space` to listen. Slower playback also lowers the pitch.
3. **Look at the individual notes.** Turn on **Syllables** and **Pitch contour** under the spectrogram. Double-click a syllable to hear it. The feature tracks below share the same time axis.
4. **Keep a clip.** Drag across the spectrogram and click **WAV** in the selection bar. The saved audio plays at its original speed, regardless of the playback controls.

Press `Esc` to clear the selection and `0` to see the whole recording again.

## Explore the repertoire

The same phrase can contain several kinds of syllables. In **Repertoire**, compare their average pitch contours and click a thumbnail to hear an example. The silhouette chart shows how well the groups separate as you change the number of types.

To reproduce the view below, open **Analysis settings → Syllable types**, choose **Fixed**, set **Types** to **6**, then open **3D Space**. Each sphere represents one syllable. Click a sphere to play it, drag to rotate, or switch to **Frames** to watch the sound move through the plot during playback.

![The sample recording in 3D Space with 81 syllables grouped into six color-coded types using principal component analysis](docs/images/syllable-space.png)

*The first screenshot uses automatic grouping. The second uses six groups to explore finer differences in the same recording. Switch back to **Auto** to let the silhouette score choose the count.*

| View | What to look for |
| --- | --- |
| **Analysis** | Where each sound starts and ends, which frequencies carry the most energy, and how pitch changes over time |
| **Summary → Details** | Distributions of syllable lengths, silent gaps, and peak frequencies, plus warnings about noise or overlapping groups |
| **Repertoire** | Typical examples of each syllable type and how closely they resemble one another |
| **Syntax** | Which types follow each other, how often they repeat, and which motifs recur across songs |
| **3D Space** | Similarities among syllables or individual analysis frames, projected onto three principal components |
| **Table** | Sortable measurements for each syllable, with click-to-select and double-click playback |

## Bring your own recordings

- **Open** a file or drop it onto the workspace. Browser support varies for WAV, MP3, M4A, FLAC, and OGG.
- **Record** captures microphone audio. Allow microphone access on localhost or HTTPS. Save a take with **Export → Full recording (WAV)** before reloading or opening another file.
- **Analysis settings** includes presets for general songbird recordings, high or low pitches, fast trills, and zebra finches. If quiet notes are missing, check the frequency band and lower the onset threshold. If separate songs run together, shorten the song break.

### Macaulay Library

The **Library** browser supports Cornell's *Voices of Backyard Birds* guides. Together they contain **40 distinct tracks from 19 species** after removing the spoken introductions and matching recordings shared by both guides.

1. Download one or both [free Eastern and Western guides from Cornell](https://dl.allaboutbirds.org/backyardbirdsdownload). Keep the ZIPs intact.
2. Open **Library → Import ZIP** and select the guides. The browser keeps imported audio in memory for the current tab.
3. Search by species, sound, region, or catalog number. Preview a result, then choose **Analyze**. Try **Northern Cardinal Song 1** (`ML130905`) to compare its two whistled phrases.

For repeated use on a private development server, save the original ZIPs as `cornell.local/eastern.zip` and `cornell.local/western.zip`. Run `npm run dev` and open [the library](http://localhost:5173/?library). Git ignores that directory and the production build excludes it.

**Full archive** opens Cornell's search. The app analyzes guide tracks and files you supply. For other recordings, see [Cornell's media access and request instructions](https://support.ebird.org/en/support/solutions/articles/48001064551-using-and-requesting-media/).

## Controls

Click the waveform to seek. Drag on the full waveform to zoom, then drag the highlighted window to pan. On the spectrogram, scroll to zoom around the pointer or hold `Alt` (Mac `Option`) and drag to pan.

| Key | Action |
| --- | --- |
| `Space` | Play or pause the selection, or the whole recording if nothing is selected |
| `←` / `→` | Select the previous or next syllable |
| `Alt` + `←` / `→` | Step to a syllable and play it |
| `Shift` + `←` / `→` | Pan the view |
| `Enter` | Replay the selected syllable |
| `+` / `−` / `0` | Zoom in, zoom out, or fit the recording |
| `F` | Zoom to the selection |
| `L` | Toggle looping |
| `Esc` | Clear the selection and type highlight |

## Export

| Format | Contents |
| --- | --- |
| WAV | A clip or full recording as 16-bit PCM at the decoded sample rate, with the original channel layout and no playback effects |
| CSV | One row of acoustic measurements per syllable |
| Raven selection table | Time and frequency bounds with type labels for Raven Pro or Lite |
| Audacity labels | Start and end times with syllable labels |
| JSON | Settings, summary, types, syllables, songs, syntax statistics, and guide source details when available |
| PNG | The current spectrogram with visible overlays, available in **Analysis** |

## How the analysis works

1. **Detect sounds.** A short-time Fourier transform produces the spectrogram. The detector estimates the noise floor in each frequency bin, uses separate onset and offset thresholds, and splits notes at deep dips in energy.
2. **Measure syllables.** The app measures duration, energy percentiles, peak frequency, contour shape and slope, signal-to-noise ratio, Wiener entropy, frequency modulation, and pitch goodness.
3. **Group similar sounds.** Average-linkage clustering combines standardized acoustic features with dynamic time warping of log-frequency pitch contours. Choose automatic grouping, a similarity cutoff, or a fixed count.
4. **Describe sequences.** Long gaps divide the recording into songs. Within songs, the app counts transitions and recurring motifs and calculates repetition, transition entropy, linearity, and consistency.

Treat type labels as hypotheses to check by ear. A low silhouette score indicates overlapping groups. Peak frequency can follow a strong harmonic, and the detector can mistake background sounds for notes. The app does not identify species. The robin illustration is decorative.

For long recordings, the analysis increases the hop size to keep the frame count near or below 60,000. It clusters up to 1,500 syllables and assigns the rest to the nearest type.

## Development

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start Vite with hot reload |
| `npm run validate` | Check detection, clustering, sequence recovery, and WAV export against synthetic inputs |
| `npm run build` | Type-check and build the static app in `dist/` |
| `npm run preview` | Serve the production build locally |

The React and TypeScript interface lives in [src/components](src/components). The [analysis worker](src/workers/analysis.worker.ts) calls the [signal processing pipeline](src/dsp/pipeline.ts), which caches intermediate results when settings change. [src/audio](src/audio) handles playback and recording. [src/lib](src/lib) contains rendering, guide import, and export helpers. The [legacy](legacy) directory preserves the earlier implementation for reference.

## License

The application code is MIT licensed. Cornell guide recordings remain subject to their respective rights and usage terms.
