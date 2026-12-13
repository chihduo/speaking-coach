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
type Playback = Part | 'both' | 'together' | 'endings'
type Playhead = { mode: Playback; positions: Partial<Record<Part, number>> }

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

  async function play(mode: Playback) {
    if (busy || !clip || (mode !== 'reference' && !take)) return
    stopPlayback()
    if (playhead?.mode === mode) return
    const ctl = new AbortController()
    playback.current = ctl
    try {
      const ctx = await audio()
      const reference = mode !== 'take' && (await ctx.decodeAudioData(clip.audio.slice(0)))
      if (ctl.signal.aborted) return

      const together = mode === 'together'
      // Leave room for soft consonants. Simultaneous playback needs equal lead-ins.
      const preRoll = 0.05
      const lead = together
        ? Math.min(preRoll, clip.profile.start, take?.profile.start ?? 0)
        : preRoll
      const tracks: {
        part: Part
        source: AudioBufferSourceNode
        profile: Clip['profile']
        delay: number
        offset: number
        length: number
      }[] = []
      const output = ctx.createGain()
      output.gain.value = together ? 0.5 : 1
      output.connect(ctx.destination)
      let frame = 0
      ctl.signal.addEventListener('abort', () => {
        cancelAnimationFrame(frame)
        output.disconnect()
        for (const { source } of tracks) {
          source.onended = null
          source.stop()
          source.disconnect()
        }
      })

      function enqueue(part: Part, buffer: AudioBuffer, profile: Clip['profile']) {
        // Play one continuous range of the original buffer so pauses and pitch timing stay intact.
        let offset = 0
        let end = buffer.duration
        if (part === 'take' || together || mode === 'endings') {
          offset = Math.max(0, profile.start - lead)
          end = Math.min(end, profile.start + profile.summary.duration + 0.1)
          if (mode === 'endings') offset = Math.max(offset, end - 1.1)
        }
        const length = end - offset
        const delay = !together && tracks.length ? tracks[0].length + 0.3 : 0
        const source = ctx.createBufferSource()
        source.buffer = buffer
        source.connect(output)
        tracks.push({ part, source, profile, delay, offset, length })
      }
      if (reference) enqueue('reference', reference, clip.profile)
      if (mode !== 'reference' && take) enqueue('take', take.buffer, take.profile)

      // Schedule both sources on one audio clock. Either voice may finish first.
      const start = ctx.currentTime + 0.025
      let remaining = tracks.length
      for (const { source, delay, offset, length } of tracks) {
        source.onended = () => {
          if (--remaining === 0 && !ctl.signal.aborted) stopPlayback()
        }
        source.start(start + delay, offset, length)
      }
      function tick() {
        const time = Math.max(0, ctx.currentTime - start)
        const positions: Playhead['positions'] = {}
        for (const { part, profile, delay, offset, length } of tracks) {
          const elapsed = time - delay
          if (elapsed < 0 || elapsed > length) continue
          const fraction = (offset + elapsed - profile.start) / profile.summary.duration
          positions[part] = Math.min(1, Math.max(0, fraction))
        }
        setPlayhead({ mode, positions })
        frame = requestAnimationFrame(tick)
      }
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
