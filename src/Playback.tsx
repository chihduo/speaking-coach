import { useRef } from 'react'
import { ChevronDown, Pause, Play, RotateCcw, Square } from 'lucide-react'
import type { Playback } from './usePlayback'
import type { Practice } from './usePractice'

const labels: Record<Playback, string> = {
  reference: 'Reference',
  take: 'My take',
  both: 'In sequence',
  together: 'Together',
  endings: 'Endings',
  word: 'Word pair',
}

export function PlaybackControls({ p }: { p: Practice }) {
  const { player } = p
  const { time, duration, playing, paused, mode, tracks } = player
  const resumeAfterDrag = useRef(false)
  const disabled = p.busy || !duration
  const onTake = mode === 'take' || (tracks[1]?.delay > 0 && time >= tracks[1].delay)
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
                .filter(([id]) => id !== 'word' || p.canCompareWord)
                .map(([id, label]) => (
                  <option key={id} value={id}>
                    {label}
                  </option>
                ))}
            </select>
          </>
        )}
      </label>
      <button className="solid play" disabled={disabled} onClick={player.toggle}>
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
          <input
            className={onTake ? 'take' : undefined}
            aria-label="Playback position"
            aria-valuetext={time.toFixed(2) + ' of ' + duration.toFixed(2) + ' seconds'}
            type="range"
            min={0}
            max={duration || 1}
            step="any"
            value={time}
            disabled={disabled}
            onChange={(e) => player.seek(e.currentTarget.valueAsNumber)}
            onPointerDown={(e) => {
              if (!e.isPrimary || e.button !== 0) return
              e.currentTarget.setPointerCapture(e.pointerId)
              resumeAfterDrag.current = playing
              if (playing) player.pause()
            }}
            onPointerUp={(e) => {
              if (resumeAfterDrag.current && e.isPrimary) {
                resumeAfterDrag.current = false
                player.seek(e.currentTarget.valueAsNumber, true)
              }
            }}
            onPointerCancel={() => {
              resumeAfterDrag.current = false
            }}
            onKeyDown={(e) => {
              if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
              e.preventDefault()
              const step = e.shiftKey ? 0.01 : 0.05
              player.seek(time + (e.key === 'ArrowLeft' ? -step : step))
            }}
          />
        </div>
        <span>{duration.toFixed(2)}s</span>
      </div>
    </div>
  )
}
