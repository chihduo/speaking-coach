import { useEffect, useRef, useState } from 'react'
import { VolumeX } from 'lucide-react'
import { speechWindow } from './phraseTiming'
import { clock } from './original'
import type { Practice } from './usePractice'

// Web Audio is the master clock. Track offsets include the trim, the start
// of a selected word, or just the ending. The video always stays muted.
function frame(p: Practice, start: number, end: number) {
  const { player, clip, mode, meter } = p
  const ref = player.tracks.find((t) => t.part === 'reference')
  const mine = player.tracks.find((t) => t.part === 'take')
  const rate = clip ? (end - start) / clip.buffer.duration : p.speed
  let time = 0,
    speed = rate,
    run = false
  if (mode === 'recording') {
    time = (clip ? speechWindow(clip.profile).start : 0) + meter.time
    run = true
  } else if (!player.playing && !player.paused && player.reference.time > 0) {
    // Return to the bookmarked frame when a word or take finishes.
    time = player.reference.time
  } else if (mine && (!ref || (player.mode !== 'together' && player.time >= mine.delay))) {
    // Revisit the matching frames as the learner's take plays, even for
    // individual word comparisons. Map the two durations independently.
    const word =
      player.mode === 'takeWord' && p.wordIndex != null
        ? p.take?.pairs?.[p.wordIndex]?.reference
        : undefined
    const elapsed = player.time - mine.delay
    if (clip && (player.mode === 'take' || player.mode === 'both')) {
      const speaker = speechWindow(clip.profile)
      const learner = speechWindow(mine.profile)
      const scale = speaker.duration / learner.duration
      time = speaker.start + (mine.offset + elapsed - learner.start) * scale
      speed *= scale
    } else {
      const length = word ? word.end - word.start : (ref?.length ?? mine.length)
      const scale = length / mine.length
      time = (word?.start ?? ref?.offset ?? 0) + elapsed * scale
      speed *= scale
    }
    run = player.playing
  } else if (ref) {
    time =
      player.mode === 'reference' && !player.playing
        ? player.reference.time
        : ref.offset + Math.min(ref.length, player.time)
    run = player.playing && player.time < ref.length
  }
  return {
    position: Math.max(start, Math.min(end - 0.01, start + time * rate)),
    speed: Math.min(4, Math.max(0.25, speed)),
    run: run && time * rate < end - start,
  }
}

export function SyncedVideo({ p, file }: { p: Practice; file: Blob | string }) {
  const ref = useRef<HTMLVideoElement>(null)
  const [ready, setReady] = useState(false)
  const [error, setError] = useState(false)
  const [start, limit] = p.script.original!.ranges[p.index]
  const { comments } = p
  const end = comments.clip?.end ?? limit
  const { position, speed, run } = comments.clip
    ? {
        position: comments.clip.start + comments.time,
        speed: comments.speed,
        run: comments.playing,
      }
    : frame(p, start, end)

  useEffect(() => {
    const video = ref.current!
    const url = typeof file === 'string' ? file : URL.createObjectURL(file)
    setReady(false)
    setError(false)
    video.src = url
    return () => {
      video.pause()
      video.removeAttribute('src')
      video.load()
      if (typeof file !== 'string') URL.revokeObjectURL(url)
    }
  }, [file])

  useEffect(() => {
    const video = ref.current!
    if (!ready || !video.readyState) return
    const target = Math.max(0, Math.min(position, video.duration - 0.01))
    const moving = run && position < video.duration
    if (!moving) video.pause()
    video.muted = true
    if (Math.abs(video.playbackRate - speed) > 0.001) video.playbackRate = speed
    const delta = Math.abs(video.currentTime - target)
    if (
      delta > (moving && !video.paused ? 0.085 : 0.015) &&
      (!moving || !video.seeking || delta > 0.25)
    )
      video.currentTime = target
    if (moving && video.paused) {
      void video.play().catch((e) => {
        if (e.name !== 'AbortError') setError(true)
      })
    }
  }, [ready, position, speed, run])

  return (
    <div className="picture">
      <video
        ref={ref}
        muted
        preload="metadata"
        playsInline
        disablePictureInPicture
        aria-label="Muted practice video"
        onLoadedMetadata={() => setReady(true)}
        onError={() => setError(true)}
      />
      <span>
        <VolumeX size={15} />
        {error ? 'Video unavailable' : clock(position) + ' / ' + clock(end)}
      </span>
    </div>
  )
}
