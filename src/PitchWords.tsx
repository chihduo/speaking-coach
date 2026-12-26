import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { speechWindow } from './phraseTiming'
import type { Profile, WordSpan } from './session'
import type { Practice } from './usePractice'
import { isWordPlayback } from './usePlayback'
import './PitchWords.css'

type Part = 'reference' | 'take'
type Mark = { index: number; text: string; left: number; right: number; from: number }
type Track = Mark[]

function marks(profile: Profile, words?: (WordSpan | null)[]): Track {
  const { start, duration } = speechWindow(profile)
  const at = (t: number) => Math.max(0, Math.min(1, (t - start) / duration))
  return (
    words?.flatMap((word, index) => {
      if (!word?.bounds) return []
      const [start, end] = word.bounds
      const left = at(start),
        right = at(end)
      return right > left ? [{ index, text: word.text, left, right, from: word.start }] : []
    }) ?? []
  )
}

function here(track: Track, position?: number) {
  return position == null ? undefined : track.find((m) => m.left <= position && position < m.right)
}

// Leave the colored intervals on the actual time axis. Move just the labels
// when a fast word would collide with its neighbor, widening dense plots first.
function arrange(view: HTMLElement, timeline: HTMLElement) {
  const rows = Array.from(timeline.querySelectorAll<HTMLElement>('.pitchWords'), (row) => {
    const labels = Array.from(row.querySelectorAll('button'), (button) => ({
      button,
      width: button.offsetWidth + 2,
      center: Number(button.dataset.center),
    }))
    return { labels, total: labels.reduce((n, label) => n + label.width, 0) }
  })
  const available = view.clientWidth
  if (!available) return false
  const minimum = Math.max(...rows.map((r) => r.total), 0)
  let width = Math.max(available, minimum)
  // Reserve room for clusters of words either side of a pause.
  for (const { labels } of rows) {
    for (let i = 0; i < labels.length; i++) {
      let space = 0
      for (let j = i + 1; j < labels.length; j++) {
        space += (labels[j - 1].width + labels[j].width) / 2
        const distance = labels[j].center - labels[i].center
        if (distance > 0) width = Math.max(width, Math.min(minimum * 2, (space - 30) / distance))
      }
    }
  }
  width = Math.ceil(width)
  timeline.style.width = width + 'px'
  for (const { labels, total } of rows) {
    let remaining = total
    let edge = 0
    for (const label of labels) {
      const ideal = label.center * width - label.width / 2
      const x = Math.min(Math.max(edge, ideal), width - remaining)
      label.button.style.setProperty('--shift', x - ideal + 'px')
      edge = x + label.width
      remaining -= label.width
    }
  }
  return width > available
}

export function usePitchWords(p: Practice, show: boolean) {
  const viewport = useRef<HTMLDivElement>(null)
  const timeline = useRef<HTMLDivElement>(null)
  const [scrollable, setScrollable] = useState(false)
  const [hover, setHover] = useState<number>()
  const [pointer, setPointer] = useState<number>()
  const { clip, take, player } = p
  const tracks = useMemo(
    () => ({
      reference: clip ? marks(clip.profile, clip.words) : [],
      take:
        take?.pronunciation?.status === 'ready'
          ? marks(
              take.profile,
              take.pairs?.map((pair) => pair?.take ?? null),
            )
          : [],
    }),
    [clip, take],
  )
  const enabled = show && tracks.reference.length > 0
  const positions = player.positions
  const scanning = positions.reference != null || positions.take != null
  const preview = !player.playing ? hover : undefined
  const inspect = !player.playing && pointer != null && preview == null
  const reference = here(tracks.reference, inspect ? pointer : positions.reference)
  const own = here(tracks.take, inspect ? pointer : positions.take)
  // When both voices are running each cursor can be in a different word.
  const independent = inspect || (preview == null && scanning && player.mode === 'together')
  const selected =
    preview ??
    (isWordPlayback(player.mode) || (!scanning && !player.playing && !player.paused)
      ? p.wordIndex
      : (reference?.index ?? own?.index))
  const active = (part: Part) => {
    if (!enabled) return
    if (independent) return part === 'reference' ? reference : own
    return tracks[part].find((m) => m.index === selected)
  }

  useLayoutEffect(() => {
    const view = viewport.current,
      plot = timeline.current
    if (!view || !plot) return
    setHover(undefined)
    setPointer(undefined)
    view.scrollLeft = 0
    if (!enabled) {
      plot.style.width = ''
      return
    }
    const resize = () => setScrollable(arrange(view, plot))
    resize()
    const observer = new ResizeObserver(resize)
    observer.observe(view)
    plot.querySelectorAll('.pitchWords button').forEach((b) => observer.observe(b))
    return () => observer.disconnect()
  }, [tracks, enabled])

  useLayoutEffect(() => {
    const view = viewport.current
    if (!enabled || !scrollable || !view || !scanning) return
    const width = view.clientWidth
    const x = (positions.reference ?? positions.take!) * view.scrollWidth
    const y = positions.take == null ? x : positions.take * view.scrollWidth
    // Keep both cursors in view when possible, without scrolling the page.
    const together = Math.abs(y - x) < width - 64
    const left = together ? Math.min(x, y) : x
    const right = together ? Math.max(x, y) : x
    if (left < view.scrollLeft + 16 || right > view.scrollLeft + width - 16) {
      view.scrollLeft = Math.max(0, left - (width - (right - left)) * 0.3)
    }
  }, [enabled, scrollable, scanning, positions.reference, positions.take])

  function row(part: Part) {
    const track = tracks[part]
    if (!enabled || !track.length) return null
    const current = active(part)
    const { duration } = speechWindow((part === 'reference' ? clip! : take!).profile)
    const voice = part === 'reference' ? 'Reference' : 'Your take'
    return (
      <div className={'pitchWords ' + part} role="group" aria-label={voice + ' word timings'}>
        {track.map((mark) => {
          const { index, text, left, right } = mark
          const timing =
            (left * duration).toFixed(2) +
            '–' +
            (right * duration).toFixed(2) +
            ' s from speech onset'
          const paired = !!take?.pairs?.[index]
          const label = paired
            ? 'Compare both versions of this word'
            : 'Play the reference from this word'
          return (
            <span
              className="pitchSpan"
              key={index}
              data-active={mark === current || undefined}
              style={{ left: left * 100 + '%', width: (right - left) * 100 + '%' }}
            >
              <button
                type="button"
                data-center={(left + right) / 2}
                aria-label={voice + ', word ' + (index + 1) + ', ' + text}
                aria-description={timing + '. ' + label}
                aria-current={mark === current || undefined}
                title={text + ' · ' + timing + ' · ' + label}
                disabled={p.busy}
                onPointerEnter={(e) => {
                  if (e.pointerType === 'mouse') setHover(index)
                }}
                onPointerLeave={() => setHover(undefined)}
                onFocus={(e) => {
                  if (e.currentTarget.matches(':focus-visible')) setHover(index)
                }}
                onBlur={() => setHover(undefined)}
                onClick={() => {
                  if (paired) p.compareWord(p.index, index)
                  else void player.playFromReference(mark.from)
                }}
              >
                {text}
              </button>
            </span>
          )
        })}
      </div>
    )
  }
  return { viewport, timeline, enabled, scrollable, active, row, setPointer }
}
