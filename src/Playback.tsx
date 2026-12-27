import { useRef, type ReactNode } from 'react'
import { clock } from './original'
import {
  ChevronDown,
  FastForward,
  Layers,
  LoaderCircle,
  Pause,
  Play,
  Rewind,
  RotateCcw,
  Square,
  Volume2,
} from 'lucide-react'
import { volumeLevels } from './practiceStorage'
import { isWordPlayback, type Playback, type SeekAction } from './usePlayback'
import type { Practice } from './usePractice'

const labels: Record<Playback, string> = {
  reference: 'Reference',
  take: 'My take',
  both: 'In sequence',
  together: 'Together',
  endings: 'Endings',
  word: 'Word pair',
  referenceWord: 'Reference word',
  takeWord: 'My word',
}

export function PlaybackControls({ p }: { p: Practice }) {
  const { player } = p
  const { time, duration, playing, paused, mode, tracks } = player
  const disabled = p.busy || !duration
  const onTake =
    mode === 'take' || mode === 'takeWord' || (tracks[1]?.delay > 0 && time >= tracks[1].delay)
  const Icon = playing ? Pause : Play
  return (
    <div className={'playback ' + mode} role="group" aria-label="Playback controls">
      <label className="picker source">
        <i aria-hidden="true" />
        {labels[mode]}
        {p.take && (
          <>
            <ChevronDown size={14} />
            <select
              aria-label="Playback source"
              value={mode}
              disabled={disabled}
              onChange={(e) => player.select(e.target.value as Playback)}
            >
              {Object.entries(labels)
                .filter(([id]) => !isWordPlayback(id) || p.canCompareWord)
                .map(([id, label]) => (
                  <option key={id} value={id}>
                    {label}
                  </option>
                ))}
            </select>
          </>
        )}
      </label>
      <button className="outline play" disabled={disabled} onClick={player.toggle}>
        <Icon size={15} fill="currentColor" />
        {playing ? 'Pause' : paused ? 'Resume' : 'Play'}
      </button>
      <button
        className="icon"
        aria-label="Replay"
        title="Replay from the beginning"
        disabled={disabled}
        onClick={() => player.replay(mode)}
      >
        <RotateCcw size={18} />
      </button>
      <button
        className="icon"
        aria-label="Stop playback"
        title="Stop and return to the beginning"
        disabled={disabled || (!playing && !paused && time === 0)}
        onClick={player.stop}
      >
        <Square size={14} fill="currentColor" />
      </button>
      <div className="seek">
        <span>{time.toFixed(2)}s</span>
        <div className="seekBar">
          <div className="rails" aria-hidden="true">
            {tracks.map(({ part, delay, length }) => (
              <div
                key={part}
                className={part}
                style={{
                  left: (delay / duration) * 100 + '%',
                  width: (length / duration) * 100 + '%',
                }}
              >
                <i
                  style={{ width: Math.min(1, Math.max(0, (time - delay) / length)) * 100 + '%' }}
                />
              </div>
            ))}
          </div>
          <SeekInput
            label="Playback position"
            className={onTake ? 'take' : undefined}
            time={time}
            duration={duration}
            disabled={disabled}
            playing={playing}
            pause={player.pause}
            seek={player.seek}
          />
        </div>
        <span>{duration.toFixed(2)}s</span>
      </div>
    </div>
  )
}

function SeekInput({
  label,
  className,
  time,
  duration,
  disabled,
  playing,
  pause,
  seek,
}: {
  label: string
  className?: string
  time: number
  duration: number
  disabled: boolean
  playing: boolean
  pause: () => void
  seek: (value: number, action?: SeekAction) => void
}) {
  // Render each drag position, but persist only the destination.
  const afterDrag = useRef<SeekAction | undefined>(undefined)
  return (
    <input
      className={className}
      aria-label={label}
      aria-valuetext={time.toFixed(2) + ' of ' + duration.toFixed(2) + ' seconds'}
      type="range"
      min={0}
      max={duration || 1}
      step="any"
      value={time}
      disabled={disabled}
      onChange={(e) => seek(e.currentTarget.valueAsNumber, afterDrag.current && 'preview')}
      onPointerDown={(e) => {
        if (!e.isPrimary || e.button !== 0) return
        e.currentTarget.setPointerCapture(e.pointerId)
        afterDrag.current = playing ? 'play' : 'pause'
        if (playing) pause()
      }}
      onPointerUp={(e) => {
        if (afterDrag.current && e.isPrimary) {
          seek(e.currentTarget.valueAsNumber, afterDrag.current)
          afterDrag.current = undefined
        }
      }}
      onPointerCancel={(e) => {
        if (afterDrag.current && e.isPrimary) {
          seek(e.currentTarget.valueAsNumber, 'pause')
          afterDrag.current = undefined
        }
      }}
      onKeyDown={(e) => {
        if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
        e.preventDefault()
        const step = e.shiftKey ? 0.01 : 0.05
        seek(time + (e.key === 'ArrowLeft' ? -step : step))
      }}
    />
  )
}

function VolumePicker({ p, track }: { p: Practice; track: 'video' | 'take' }) {
  const video = track === 'video'
  const label = video ? 'Video volume' : 'My volume'
  const value = video ? p.videoVolume : p.takeVolume
  const change = video ? p.setVideoVolume : p.setTakeVolume
  return (
    <label className={'picker ' + track + 'Volume'} title={label + ' · 100% is the original level'}>
      <Volume2 size={18} />
      {value}%<ChevronDown size={14} />
      <select
        aria-label={label}
        disabled={p.busy}
        value={value}
        onChange={(event) => change(Number(event.target.value))}
      >
        {volumeLevels.map((level) => (
          <option key={level} value={level}>
            {level}%
          </option>
        ))}
      </select>
    </label>
  )
}

function playbackAction(playing: boolean, time: number, duration: number) {
  return playing ? 'Pause' : time > 0 && time < duration ? 'Resume' : 'Play'
}

function VoiceButton({ p, part }: { p: Practice; part: 'take' | 'reference' }) {
  const { playing, time, duration, toggle } = p.player[part]
  const Icon = playing ? Pause : Play
  const action = playbackAction(playing, time, duration)
  return (
    <button
      type="button"
      className="outline"
      disabled={p.busy || !duration}
      onClick={toggle}
      aria-pressed={playing}
      title={action + (part === 'take' ? ' my recording' : ' reference')}
    >
      <Icon size={16} fill="currentColor" />
      {part === 'take' ? 'Recorded' : 'Reference'}
    </button>
  )
}

// The video slider shows original seconds at any speaking speed. The recording
// slider stays on the trimmed take even while listening to the reference.
type PhraseProps = { p: Practice } & (
  { source: ReactNode; speed: ReactNode } | { retry: ReactNode }
)

export function PhraseControls(props: PhraseProps) {
  const { p } = props
  const { player } = p
  const recording = 'retry' in props
  const together = player.playing && player.mode === 'together'
  const comment = !recording && !!p.comments.clip
  const track = recording ? player.take : comment ? p.comments : player.reference
  const { playing, duration: length } = track
  const [start, end] = recording || comment ? [0, length] : p.source!.metadata.ranges[p.index]
  const duration = end - start
  const time = length ? (track.time / length) * duration : 0
  const action = playbackAction(playing, time, duration)
  const label = action + (comment ? ' comment' : ' sentence')
  const disabled = p.busy || !length || (comment && p.comments.loading)
  const Icon = playing ? Pause : Play
  function seek(value: number, action?: SeekAction) {
    if (duration) track.seek((value / duration) * length, action)
  }

  return (
    <div
      className={'phraseControls ' + (recording ? 'takeControls' : 'videoControls')}
      role="group"
      aria-label={
        recording ? 'Recording playback' : comment ? 'Comment playback' : 'Video playback'
      }
    >
      <div className="seek">
        <span>{elapsed(time)}</span>
        <div className="seekBar">
          <div className="rails" aria-hidden="true">
            <div className={recording ? 'take' : undefined}>
              <i style={{ width: (duration ? time / duration : 0) * 100 + '%' }} />
            </div>
          </div>
          <SeekInput
            label={
              recording ? 'Recording position' : comment ? 'Comment position' : 'Sentence position'
            }
            time={time}
            duration={duration}
            disabled={disabled}
            playing={playing}
            pause={player.pause}
            seek={seek}
          />
        </div>
        <span>{elapsed(duration)}</span>
      </div>
      <div className="phraseActions">
        {recording ? <strong>My recording</strong> : props.source}
        <div className="sentenceTransport">
          {recording ? (
            <>
              <VoiceButton p={p} part="take" />
              <VoiceButton p={p} part="reference" />
              <button
                type="button"
                className="outline"
                disabled={disabled || !p.clip}
                onClick={() => player.play('together')}
                aria-pressed={together}
                title={together ? 'Stop playback (T)' : 'Hear both voices at the same time (T)'}
              >
                {together ? <Square size={15} fill="currentColor" /> : <Layers size={16} />}
                Together
              </button>
              {props.retry}
            </>
          ) : (
            <>
              <button
                type="button"
                disabled={disabled || time === 0}
                onClick={() => seek(time - 5)}
                aria-label="Back 5 seconds"
                title="Back 5 seconds"
              >
                <Rewind size={16} /> 5s
              </button>
              <button
                type="button"
                className="outline"
                disabled={disabled}
                onClick={track.toggle}
                aria-label={label}
                title={label + ' (Space)'}
              >
                {(comment ? p.comments.loading : p.loading) ? (
                  <LoaderCircle className="spin" size={16} />
                ) : (
                  <Icon size={16} fill="currentColor" />
                )}
                {action}
              </button>
              <button
                type="button"
                disabled={disabled || time >= duration}
                onClick={() => seek(time + 5)}
                aria-label="Forward 5 seconds"
                title="Forward 5 seconds"
              >
                5s <FastForward size={16} />
              </button>
            </>
          )}
          <button
            type="button"
            className="restart"
            disabled={disabled}
            onClick={() =>
              comment ? p.comments.seek(0, 'play') : player.replay(recording ? 'take' : 'reference')
            }
            aria-label={
              recording ? 'Replay my recording' : comment ? 'Restart comment' : 'Restart sentence'
            }
            title={
              recording
                ? 'Replay my recording from the start'
                : comment
                  ? 'Restart comment'
                  : 'Restart sentence'
            }
          >
            <RotateCcw size={18} />
          </button>
        </div>
        {recording ? (
          <VolumePicker p={p} track="take" />
        ) : (
          <div className="videoSettings">
            <VolumePicker p={p} track="video" />
            {props.speed}
          </div>
        )}
      </div>
    </div>
  )
}

function elapsed(seconds: number) {
  const tenths = Math.round(seconds * 10)
  return clock(tenths / 10) + '.' + (tenths % 10)
}
