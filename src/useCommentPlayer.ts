import { useEffect, useRef, useState } from 'react'
import { audio } from './audio'
import type { CommentClip } from './instructorComments'
import { rate } from './original'
import type { Media } from './scripts'
import { readSegment } from './syncMedia'
import { volumeCurve, type SeekAction } from './usePlayback'

// Wrap only the requested 16-bit mono PCM interval. Native media playback
// preserves pitch at different speeds without re-rendering the exercise.
function wav(pcm: ArrayBuffer) {
  const header = new DataView(new ArrayBuffer(44))
  function tag(offset: number, name: string) {
    for (let i = 0; i < name.length; i++) header.setUint8(offset + i, name.charCodeAt(i))
  }
  tag(0, 'RIFF')
  header.setUint32(4, pcm.byteLength + 36, true)
  tag(8, 'WAVEfmt ')
  header.setUint32(16, 16, true)
  header.setUint16(20, 1, true)
  header.setUint16(22, 1, true)
  header.setUint32(24, rate, true)
  header.setUint32(28, rate * 2, true)
  header.setUint16(32, 2, true)
  header.setUint16(34, 16, true)
  tag(36, 'data')
  header.setUint32(40, pcm.byteLength, true)
  return new Blob([header, pcm], { type: 'audio/wav' })
}

type Session = {
  node: HTMLAudioElement
  queue: CommentClip[]
  controller: AbortController
  shaper?: WaveShaperNode
  url?: string
  frame?: number
  paused: boolean
}

export function useCommentPlayer(volume: number) {
  const session = useRef<Session | undefined>(undefined)
  const [clip, setClip] = useState<CommentClip>()
  const [loading, setLoading] = useState(false)
  const [playing, setPlaying] = useState(false)
  const [time, setTime] = useState(0)
  const [speed, setSpeed] = useState(1)
  const [error, setError] = useState('')
  const level = useRef(volume)

  useEffect(() => {
    level.current = volume
    const shaper = session.current?.shaper
    if (shaper) shaper.curve = volumeCurve(volume)
  }, [volume])

  function release() {
    const run = session.current
    if (!run) return
    session.current = undefined
    run.controller.abort()
    if (run.frame !== undefined) cancelAnimationFrame(run.frame)
    run.node.onended = null
    run.node.onerror = null
    run.node.pause()
    run.node.removeAttribute('src')
    run.node.load()
    run.shaper?.disconnect()
    if (run.url) URL.revokeObjectURL(run.url)
  }
  useEffect(() => release, [])

  function close() {
    setError('')
    if (!session.current) return
    release()
    setClip(undefined)
    setPlaying(false)
    setLoading(false)
  }

  function fail(run: Session) {
    if (session.current !== run) return
    close()
    setError('Couldn’t play this comment. Check the lesson audio and try again.')
  }

  function pause() {
    const run = session.current
    if (!run) return
    run.paused = true
    run.node.pause()
    if (run.frame !== undefined) cancelAnimationFrame(run.frame)
    setTime(run.node.currentTime)
    setPlaying(false)
  }

  function resume(run: Session) {
    run.paused = false
    if (run.frame !== undefined) cancelAnimationFrame(run.frame)
    function tick() {
      setTime(run.node.currentTime)
      run.frame = requestAnimationFrame(tick)
    }
    tick()
    setPlaying(true)
    void run.node.play().catch((e) => {
      if (e.name !== 'AbortError') fail(run)
    })
  }

  async function play(queue: CommentClip[], load: () => Promise<Media>, speed: number) {
    release()
    const node = new Audio()
    const run: Session = {
      node,
      queue: [...queue],
      controller: new AbortController(),
      paused: false,
    }
    session.current = run
    const signal = run.controller.signal
    setError('')
    setSpeed(speed)
    node.defaultPlaybackRate = speed
    node.preservesPitch = true
    node.onerror = () => fail(run)
    const context = audio()

    async function next() {
      if (signal.aborted) return
      const item = run.queue.shift()
      if (!item) return close()
      if (run.frame !== undefined) cancelAnimationFrame(run.frame)
      setPlaying(false)
      setTime(0)
      setClip(item)
      setLoading(true)
      try {
        const [ctx, media] = await Promise.all([context, load()])
        if (signal.aborted) return
        if (!run.shaper) {
          run.shaper = ctx.createWaveShaper()
          run.shaper.curve = volumeCurve(level.current)
          const source = ctx.createMediaElementSource(node)
          source.connect(run.shaper).connect(ctx.destination)
          signal.addEventListener('abort', () => source.disconnect())
        }
        const data = await readSegment(media.audio, item.start, item.end, signal)
        if (signal.aborted) return
        if (data.byteLength === 0) return fail(run)
        if (run.url) URL.revokeObjectURL(run.url)
        run.url = URL.createObjectURL(wav(data))
        node.src = run.url
        node.playbackRate = node.defaultPlaybackRate
        setLoading(false)
        if (!run.paused) resume(run)
      } catch {
        fail(run)
      }
    }
    node.onended = next
    await next()
  }

  const duration = clip ? clip.end - clip.start : 0
  function seek(value: number, action: SeekAction = playing ? 'play' : 'pause') {
    const run = session.current
    if (!run || loading) return
    const destination = Math.max(0, Math.min(value, duration))
    if (action !== 'play' || destination === duration) pause()
    run.node.currentTime = destination
    setTime(destination)
    if (action === 'play' && destination < duration) resume(run)
  }

  return {
    clip,
    error,
    close,
    pause,
    play,
    speed,
    playing,
    loading,
    time,
    duration,
    seek,
    toggle: () => {
      if (playing) pause()
      else seek(time >= duration - 0.001 ? 0 : time, 'play')
    },
    changeSpeed: (rate: number) => {
      const run = session.current
      if (!run) return
      run.node.defaultPlaybackRate = rate
      run.node.playbackRate = rate
      setSpeed(rate)
    },
  }
}
