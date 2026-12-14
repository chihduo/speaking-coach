import { useMemo } from 'react'
import { usePitchWords } from './PitchWords'
import {
  AudioLines,
  CheckCircle2,
  CircleHelp,
  FileAudio,
  Headphones,
  Layers,
  Lightbulb,
  Play,
  Square,
  TriangleAlert,
} from 'lucide-react'
import { PlaybackControls } from './Playback'
import type { Profile } from './session'
import type { Practice } from './usePractice'

function line(profile: Profile, limit: number) {
  const { start, points, summary } = profile
  const segments: number[][][] = []
  // A small symmetric smoothing window reduces jitter without bridging silent gaps.
  points.forEach(([time, pitch], i) => {
    const x = ((time - start) / summary.duration) * 1000
    if (i === 0 || time - points[i - 1][0] > 0.105) segments.push([])
    let total = pitch * 3,
      count = 3
    for (const j of [i - 2, i - 1, i + 1, i + 2]) {
      if (points[j] && Math.abs(points[j][0] - time) <= 0.065) {
        total += points[j][1]
        count++
      }
    }
    segments.at(-1)!.push([x, 60 - ((total / count) * 54) / limit])
  })
  return segments.map((path) => {
    let d = 'M' + path[0].join(' ')
    for (let i = 1; i < path.length - 1; i++) {
      const [x, y] = path[i],
        [nx, ny] = path[i + 1]
      d += ' Q' + x + ' ' + y + ' ' + (x + nx) / 2 + ' ' + (y + ny) / 2
    }
    const last = path.at(-1)!
    return {
      d: d + ' L' + last.join(' '),
      area: d + ' L' + last.join(' ') + ' V120 H' + path[0][0] + ' Z',
    }
  })
}

function Graph({ p, showWords }: { p: Practice; showWords: boolean }) {
  const words = usePitchWords(p, showWords)
  const top = words.row('reference')
  const bottom = words.row('take')
  const ref = p.clip!.profile,
    own = p.take?.profile
  const paths = useMemo(() => {
    const max = (clip: Profile) => clip.points.reduce((m, [, v]) => Math.max(m, Math.abs(v)), 4)
    const limit = Math.max(max(ref), own ? max(own) : 0)
    return { ref: line(ref, limit), own: own && line(own, limit) }
  }, [ref, own])
  return (
    <>
      <div className={words.enabled ? 'graph withWords' : 'graph'}>
        <div className="yaxis">
          <span>High</span>
          <span>Low</span>
        </div>
        <div className="pitchWindow" ref={words.viewport}>
          <div className="pitchTimeline" ref={words.timeline}>
            {top}
            <div
              className="plot"
              onPointerMove={(e) => {
                if (!words.enabled || e.pointerType !== 'mouse') return
                const box = e.currentTarget.getBoundingClientRect()
                words.setPointer((e.clientX - box.left) / box.width)
              }}
              onPointerLeave={() => words.setPointer(undefined)}
            >
              <svg
                viewBox="0 0 1000 120"
                preserveAspectRatio="none"
                role="img"
                aria-label="Relative pitch from start to end of each sentence. Gaps indicate no reliable pitch."
              >
                <defs>
                  <linearGradient id="area" x2="0" y2="1">
                    <stop stopColor="#159d8c" stopOpacity=".18" />
                    <stop offset="1" stopColor="#159d8c" stopOpacity=".01" />
                  </linearGradient>
                </defs>
                {[0, 30, 60, 90, 120].map((y) => (
                  <path
                    key={y}
                    d={`M0 ${y}h1000`}
                    vectorEffect="non-scaling-stroke"
                    fill="none"
                    stroke={y === 60 ? '#ccd8d5' : '#e4eae8'}
                    strokeDasharray="4 5"
                  />
                ))}
                {paths.ref.map(({ d, area }, i) => (
                  <g key={i}>
                    <path d={area} fill="url(#area)" />
                    <path d={d} className="curve" stroke="#079587" />
                  </g>
                ))}
                {paths.own?.map(({ d }, i) => (
                  <path key={i} d={d} className="curve" stroke="#ee8055" />
                ))}
                {(['reference', 'take'] as const).map((part) => {
                  const mark = words.active(part)
                  if (!mark) return null
                  const x = mark.left * 1000
                  const width = (mark.right - mark.left) * 1000
                  const source = part === 'reference'
                  const id = 'pitch-' + part
                  return (
                    <g className={'pitchHighlight ' + part} key={part}>
                      <clipPath id={id}>
                        <rect x={x} width={width} height={120} />
                      </clipPath>
                      <g clipPath={'url(#' + id + ')'}>
                        <rect
                          width={1000}
                          height={120}
                          fill={source ? '#159d8c' : '#ee8055'}
                          opacity={0.07}
                        />
                        {(source ? paths.ref : paths.own)?.map(({ d }, i) => (
                          <path
                            key={i}
                            d={d}
                            className="curve emphasized"
                            stroke={source ? '#006e62' : '#c75122'}
                          />
                        ))}
                      </g>
                    </g>
                  )
                })}
              </svg>
              {Object.entries(p.player.positions).map(([part, position]) => (
                <i key={part} className={'cursor ' + part} style={{ left: position * 100 + '%' }} />
              ))}
            </div>
            {bottom ?? (
              <div className="axis">
                <span>Start</span>
                <span>Middle</span>
                <span>End</span>
              </div>
            )}
          </div>
        </div>
      </div>
      {words.enabled && (
        <p className="pitchHint">
          {bottom
            ? 'Reference above, your take below. Select a matched word to hear both.'
            : 'Select a word to play the reference from there.'}
          {words.scrollable && ' Scroll sideways for more words.'}
        </p>
      )}
    </>
  )
}

function Meter({ p }: { p: Practice }) {
  return (
    <div className="level" aria-live="off">
      <span>
        <i /> Recording · {p.meter.time.toFixed(1)}s
      </span>
      <meter aria-label="Microphone level" min="0" max="1" value={Math.min(1, p.meter.rms * 6)} />
    </div>
  )
}

const replayOptions = [
  {
    mode: 'take',
    label: 'My take',
    stop: 'Stop',
    description: 'Listen to your recording',
    icon: Play,
  },
  {
    mode: 'endings',
    label: 'Play endings',
    stop: 'Stop endings',
    description: 'Compare just the two endings',
    icon: AudioLines,
  },
  {
    mode: 'both',
    label: 'Play both',
    stop: 'Stop both',
    description: 'Play the reference, then your take (P)',
    icon: Headphones,
  },
  {
    mode: 'together',
    label: 'Play together',
    stop: 'Stop together',
    description: 'Hear both voices at the same time (T)',
    icon: Layers,
  },
] as const

export function Pitch({ p, help, upload }: { p: Practice; help: () => void; upload: () => void }) {
  const { take, clip, error, mode, player } = p
  const last = p.history.get(p.index)
  const savedVoice = p.savedPhrase && !p.phrase && p.voiceNames.find((v) => v.id === last?.voice)
  const { showWords, setShowWords } = p
  const hasWords = clip?.words?.some((word) => word?.bounds)
  const ref = clip?.profile.summary
  const self = take?.profile.summary
  return (
    <section className="card feedback" id="pitch-comparison" tabIndex={-1}>
      <header className="row">
        <h2>
          Pitch comparison{' '}
          <button
            aria-label="How to read the pitch chart"
            className="icon explain"
            onClick={help}
            disabled={p.busy}
          >
            <CircleHelp size={16} />
          </button>
        </h2>
        <div className="legend">
          <span>Reference</span>
          <span className="mine">You</span>
          {hasWords && (
            <label className="wordToggle">
              <input
                type="checkbox"
                checked={showWords}
                onChange={(e) => setShowWords(e.target.checked)}
              />
              Show words
            </label>
          )}
        </div>
      </header>
      {clip ? (
        <Graph p={p} showWords={showWords} />
      ) : (
        <div className="blank">
          {p.loading ? 'Preparing your reference…' : 'No audio available'}
        </div>
      )}
      {clip && <PlaybackControls p={p} />}
      {take && ref && self && (
        <div className="review">
          <div className="durations">
            <span>
              Reference <b>{ref.duration.toFixed(1)}s</b>
            </span>
            <span>
              You <b>{self.duration.toFixed(1)}s</b>
            </span>
          </div>
          <div className="replay">
            {replayOptions.map(({ mode, label, stop, description, icon: Icon }) => {
              const playing = player.playing && player.mode === mode
              return (
                <button
                  key={mode}
                  disabled={p.busy}
                  onClick={() => player.play(mode)}
                  title={playing ? 'Stop playback' : description}
                >
                  {playing ? <Square size={15} fill="currentColor" /> : <Icon size={16} />}
                  {playing ? stop : label}
                </button>
              )
            })}
          </div>
        </div>
      )}
      <div
        className={
          'advice' + (error ? ' error' : '') + (take && !error && !p.busy ? ' hasCue' : '')
        }
        role="status"
      >
        {error ? (
          <>
            <TriangleAlert />
            <div>
              {error}{' '}
              {!clip && (
                <button className="link" onClick={() => p.change({})}>
                  Try again
                </button>
              )}
            </div>
          </>
        ) : mode === 'recording' ? (
          <Meter p={p} />
        ) : mode === 'requesting' ? (
          <>
            <AudioLines />
            Waiting for microphone permission…
          </>
        ) : mode === 'analyzing' ? (
          <>
            <AudioLines />
            Analyzing your take…
          </>
        ) : take ? (
          <>
            {take.cue.focus === 'match' ? <CheckCircle2 /> : <Lightbulb />}
            <div>
              <strong>{take.cue.title}</strong> {take.cue.text}
              {take.cue.progress && <span className="improved">{take.cue.progress}</span>}
            </div>
          </>
        ) : last ? (
          <>
            <CheckCircle2 />
            <div>
              <strong>
                Last practice · Take {last.attempt}
                {last.scores?.overall != null && ' · ' + last.scores.overall.toFixed(1) + '/10'}
              </strong>
              {savedVoice ? (
                <>
                  Switch to {savedVoice.name} at {last.speed}× to hear both voices.{' '}
                  <button
                    className="link"
                    disabled={p.busy}
                    onClick={() => p.change({ voice: last.voice, speed: last.speed })}
                  >
                    Review saved take
                  </button>
                </>
              ) : (
                'Record again to see your pitch and hear your new take.'
              )}
            </div>
          </>
        ) : (
          <>
            <Lightbulb />
            <span>Add your take to see your pitch and get personalized feedback.</span>
          </>
        )}
      </div>
      {ref && self && (
        <details className="stats">
          <summary>Timing and pitch details</summary>
          <table>
            <thead>
              <tr>
                <th>Measure</th>
                <th>Reference</th>
                <th>You</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <th>Speaking time</th>
                {[ref, self].map((m, i) => (
                  <td key={i}>{m.duration.toFixed(2)} s</td>
                ))}
              </tr>
              <tr>
                <th>Longest pause</th>
                {[ref, self].map((m, i) => (
                  <td key={i}>{m.pause ? m.pause.toFixed(2) + ' s' : 'Under 0.25 s'}</td>
                ))}
              </tr>
              <tr>
                <th>Pitch range</th>
                {[ref, self].map((m, i) => (
                  <td key={i}>{m.spread.toFixed(1)} st</td>
                ))}
              </tr>
              <tr>
                <th>Final pitch change</th>
                {[ref, self].map((m, i) => (
                  <td key={i}>
                    {m.ending === null
                      ? 'Unclear'
                      : (m.ending > 0 ? '+' : '') + m.ending.toFixed(1) + ' st'}
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
          <p>
            Pitch is measured in semitones (st). The range covers the middle 80% of voiced sounds. A
            positive ending change means a rise. A negative change means a fall.
          </p>
        </details>
      )}
      <div className="smallActions">
        <button disabled={!clip || p.busy} onClick={upload}>
          <FileAudio size={15} /> Upload a take
        </button>
        {take && !p.busy && (
          <button onClick={p.cancel} hidden={!error}>
            Show last feedback
          </button>
        )}
      </div>
    </section>
  )
}
