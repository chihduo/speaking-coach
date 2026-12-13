import { useEffect, useMemo, useRef, useState } from 'react'
import { audio, audioError, encode, maxTime, record, type Recording } from './audio'
import {
  api,
  References,
  starter,
  type Clip,
  type Result,
  type Settings,
  type Take,
} from './session'

type Mode = 'idle' | 'requesting' | 'recording' | 'analyzing'
type Part = 'reference' | 'take'
type Sequence = 'both' | 'endings'
type Playhead = { part: Part; time: number; sequence?: Sequence }

export function usePractice(settings: Settings) {
  const [lines, setLines] = useState(starter)
  const [index, setIndex] = useState(0)
  const [speed, setSpeed] = useState(settings.speed)
  const [voice, setVoice] = useState(settings.voice)
  const [clip, setClip] = useState<Clip>()
  const [takes, setTakes] = useState<Map<number, Take>>(new Map())
  const take = takes.get(index)
  const [mode, setMode] = useState<Mode>('idle')
  const [playhead, setPlayhead] = useState<Playhead>()
  const [meter, setMeter] = useState({ rms: 0, time: 0 })
  const [error, setError] = useState('')
  const [reload, setReload] = useState(0)
  const [loading, setLoading] = useState(true)
  const refs = useMemo(() => new References(lines, voice, speed), [lines, voice, speed])
  const active = useRef(new AbortController())
  const playback = useRef<AbortController | undefined>(undefined)
  const mic = useRef<Recording | undefined>(undefined)
  const timeout = useRef<number | undefined>(undefined)
  const busy = mode !== 'idle'

  function stopPlayback() {
    playback.current?.abort()
    playback.current = undefined
    setPlayhead(undefined)
  }

  function cancel() {
    stopPlayback()
    window.clearTimeout(timeout.current)
    active.current.abort()
    active.current = new AbortController()
    mic.current = undefined
    setMode('idle')
    setMeter({ rms: 0, time: 0 })
    setError('')
  }

  useEffect(() => () => refs.clear(), [refs])
  useEffect(() => {
    let valid = true
    setClip(undefined)
    setLoading(true)
    refs
      .get(index)
      .then((value) => {
        if (!valid) return
        setClip(value)
        if (index + 1 < lines.length) void refs.get(index + 1).catch(() => {})
      })
      .catch((e) => {
        if (valid) setError(audioError(e))
      })
      .finally(() => {
        if (valid) setLoading(false)
      })
    return () => {
      valid = false
    }
  }, [refs, index, reload, lines])

  useEffect(() => {
    const leave = () => {
      if (mic.current || mode === 'requesting') cancel()
      else stopPlayback()
    }
    window.addEventListener('pagehide', leave)
    const hidden = () => {
      if (document.hidden) leave()
    }
    document.addEventListener('visibilitychange', hidden)
    return () => {
      window.removeEventListener('pagehide', leave)
      document.removeEventListener('visibilitychange', hidden)
    }
  }, [mode])
  useEffect(
    () => () => {
      window.clearTimeout(timeout.current)
      active.current.abort()
      playback.current?.abort()
    },
    [],
  )

  function change(next: { index?: number; lines?: string[]; speed?: number; voice?: string }) {
    cancel()
    setClip(undefined)
    setLoading(true)
    if (next.index !== undefined) setIndex(next.index)
    if (next.lines) setLines(next.lines)
    if (next.speed) setSpeed(next.speed)
    if (next.voice) setVoice(next.voice)
    if (next.lines || next.voice || next.speed) setTakes(new Map())
    setReload((x) => x + 1)
  }

  async function play(part: Part, sequence?: Sequence) {
    if (busy || !clip || ((part === 'take' || sequence) && !take)) return
    const pause = playhead && sequence === playhead.sequence && (sequence || playhead.part === part)
    stopPlayback()
    if (pause) return
    const ctl = new AbortController()
    playback.current = ctl
    try {
      const ctx = await audio()
      const reference = part === 'reference' && (await ctx.decodeAudioData(clip.audio.slice(0)))
      if (ctl.signal.aborted) return
      let frame = 0
      const sources: AudioBufferSourceNode[] = []
      const start = ctx.currentTime
      let elapsed = 0
      const segments: { part: Part; start: number; offset: number; length: number }[] = []
      function enqueue(name: Part, buffer: AudioBuffer, profile: Clip['profile']) {
        // Use each speaker's own last voiced second, ignoring leading and trailing silence.
        const end = Math.min(buffer.duration, profile.start + profile.summary.duration + 0.1)
        const offset = sequence === 'endings' ? Math.max(0, profile.start - 0.05, end - 1.1) : 0
        const length = sequence === 'endings' ? end - offset : buffer.duration
        const src = ctx.createBufferSource()
        src.buffer = buffer
        src.connect(ctx.destination)
        src.start(start + elapsed, offset, length)
        sources.push(src)
        segments.push({ part: name, start: elapsed, offset, length })
        elapsed += length + 0.3
      }
      if (reference) enqueue('reference', reference, clip.profile)
      if ((part === 'take' || sequence) && take) enqueue('take', take.buffer, take.profile)
      function tick() {
        const time = ctx.currentTime - start
        const seg = segments[1] && time >= segments[1].start ? segments[1] : segments[0]
        setPlayhead({
          part: seg.part,
          time: seg.offset + Math.min(seg.length, time - seg.start),
          sequence,
        })
        frame = requestAnimationFrame(tick)
      }
      ctl.signal.addEventListener('abort', () => {
        cancelAnimationFrame(frame)
        sources.forEach((src) => {
          src.onended = null
          src.stop()
          src.disconnect()
        })
      })
      sources.at(-1)!.onended = stopPlayback
      tick()
    } catch (e) {
      if (!ctl.signal.aborted) {
        stopPlayback()
        setError(audioError(e))
      }
    }
  }

  async function analyze(input: Promise<AudioBuffer>) {
    if (!clip) return
    const signal = active.current.signal
    window.clearTimeout(timeout.current)
    mic.current = undefined
    setMode('analyzing')
    setError('')
    try {
      const buffer = await input
      signal.throwIfAborted()
      const pcm = await encode(buffer)
      const result = await api<Result>(
        'take',
        { pcm, reference: clip.profile.summary, previous: take?.profile.summary },
        signal,
      )
      if (!signal.aborted) setTakes((all) => new Map(all).set(index, { ...result, buffer }))
    } catch (e) {
      if (!signal.aborted) setError(audioError(e))
    } finally {
      if (!signal.aborted) setMode('idle')
    }
  }

  function finish() {
    if (mic.current) void analyze(mic.current.finish())
  }

  async function toggleRecording() {
    if (mode === 'recording') {
      finish()
      return
    }
    if (!clip || busy) return
    cancel()
    const signal = active.current.signal
    setMode('requesting')
    try {
      const recording = await record(signal, (rms, time) => {
        if (!signal.aborted) {
          setMeter({ rms, time })
          if (time >= maxTime) finish()
        }
      })
      if (signal.aborted) {
        recording.cancel()
        return
      }
      mic.current = recording
      timeout.current = window.setTimeout(finish, maxTime * 1000)
      setMode('recording')
    } catch (e) {
      if (!signal.aborted) {
        setMode('idle')
        setError(audioError(e))
      }
    }
  }

  function upload(file: File) {
    if (!clip || busy) return
    cancel()
    if (file.size > 12_000_000) {
      setError('Choose a recording smaller than 12 MB.')
      return
    }
    void analyze(audio().then(async (ctx) => ctx.decodeAudioData(await file.arrayBuffer())))
  }

  return {
    lines,
    index,
    speed,
    voice,
    clip,
    take,
    takes,
    mode,
    busy,
    meter,
    playhead,
    error,
    loading,
    stopPlayback,
    change,
    play,
    cancel,
    upload,
    toggleRecording,
  }
}

export type Practice = ReturnType<typeof usePractice>
