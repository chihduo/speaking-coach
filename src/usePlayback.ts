import { useEffect, useMemo, useRef, useState } from 'react'
import { audio, audioError } from './audio'
import type { Clip, Take, WordPair } from './session'

type Part = 'reference' | 'take'
export type Playback = Part | 'both' | 'together' | 'endings' | 'word'
type Track = Clip & { part: Part; delay: number; offset: number; length: number }
type Transport = {
  mode: Playback
  time: number
  status: 'ready' | 'playing' | 'paused' | 'ended'
}
type Active = {
  controller: AbortController
  time: () => number
  voice?: WaveShaperNode
}

// Apply gain to the learner's playback only. Round the loudest peaks toward
// full scale to avoid hard clipping. A null curve passes the samples through.
function volumeCurve(percent: number) {
  if (percent === 100) return null
  const gain = percent / 100
  const knee = 0.8
  const curve = new Float32Array(4097)
  for (let i = 0; i < curve.length; i++) {
    const x = ((2 * i) / (curve.length - 1) - 1) * gain
    const level = Math.abs(x)
    curve[i] =
      level <= knee
        ? x
        : Math.sign(x) * (knee + (1 - knee) * Math.tanh((level - knee) / (1 - knee)))
  }
  return curve
}

const initial: Transport = { mode: 'reference', time: 0, status: 'ready' }

// Map each clip's original audio onto a common playback clock, in seconds.
function timeline(mode: Playback, reference?: Clip, take?: Clip, wordPair?: WordPair) {
  const tracks: Track[] = []
  if (!reference || (mode !== 'reference' && !take) || (mode === 'word' && !wordPair))
    return { tracks, duration: 0 }

  const together = mode === 'together'
  // Leave room for soft consonants. Simultaneous playback needs equal lead-ins.
  const lead = together && take ? Math.min(0.05, reference.profile.start, take.profile.start) : 0.05
  function add(part: Part, { buffer, profile }: Clip) {
    let offset = 0
    let end = buffer.duration
    if (mode === 'word' && wordPair) {
      // Both alignments refer to untrimmed audio, including any leading silence.
      offset = wordPair[part].start
      end = Math.min(end, wordPair[part].end)
    } else if (part === 'take' || together || mode === 'endings') {
      offset = Math.max(0, profile.start - lead)
      end = Math.min(end, profile.start + profile.summary.duration + 0.1)
      if (mode === 'endings') offset = Math.max(offset, end - 1.1)
    }
    const delay = !together && tracks.length ? tracks[0].length + 0.3 : 0
    tracks.push({ part, buffer, profile, delay, offset, length: end - offset })
  }
  if (mode !== 'take') add('reference', reference)
  if (mode !== 'reference' && take) add('take', take)
  return { tracks, duration: Math.max(...tracks.map((t) => t.delay + t.length)) }
}

export function usePlayback(
  reference: Clip | undefined,
  take: Clip | undefined,
  takeVolume: number,
  busy: boolean,
  report: (message: string) => void,
  wordPair?: WordPair,
) {
  const [state, setState] = useState(initial)
  const active = useRef<Active | undefined>(undefined)
  const curve = useRef<ReturnType<typeof volumeCurve>>(null)
  useEffect(() => {
    curve.current = volumeCurve(takeVolume)
    if (active.current?.voice) active.current.voice.curve = curve.current
  }, [takeVolume])
  const { mode, status, time } = state
  const playing = status === 'playing'
  const schedule = useMemo(
    () => timeline(mode, reference, take, wordPair),
    [mode, reference, take, wordPair],
  )
  const { tracks, duration } = schedule

  function release() {
    active.current?.controller.abort()
    active.current = undefined
  }
  useEffect(() => release, [])

  function select(mode: Playback) {
    release()
    setState({ ...initial, mode })
  }

  function pause() {
    if (!active.current) return
    const time = active.current.time()
    release()
    setState((s) => ({ mode: s.mode, time, status: 'paused' }))
  }

  async function start(
    target: Playback,
    from: number,
    plan = target === mode ? schedule : timeline(target, reference, take, wordPair),
  ) {
    if (busy || !plan.duration) return
    release()
    const position = from >= plan.duration ? 0 : from
    const controller = new AbortController()
    const run: Active = { controller, time: () => position }
    active.current = run
    setState({ mode: target, time: position, status: 'playing' })
    try {
      const ctx = await audio()
      if (controller.signal.aborted) return
      const output = ctx.createGain()
      output.gain.value = target === 'together' ? 0.5 : 1
      output.connect(ctx.destination)
      const sources: AudioBufferSourceNode[] = []
      let frame = 0
      controller.signal.addEventListener('abort', () => {
        cancelAnimationFrame(frame)
        run.voice?.disconnect()
        output.disconnect()
        for (const source of sources) {
          source.onended = null
          source.stop()
          source.disconnect()
        }
      })

      // Web Audio sources are single-use. Rebuild just the remaining portions on
      // resume or seek, including any gap before the second voice.
      const when = ctx.currentTime + 0.015
      run.time = () => Math.min(plan.duration, position + Math.max(0, ctx.currentTime - when))
      let remaining = 0
      for (const { part, buffer, delay, offset, length } of plan.tracks) {
        const skip = Math.max(0, position - delay)
        if (skip >= length) continue
        const source = ctx.createBufferSource()
        source.buffer = buffer
        if (part === 'take') {
          run.voice = ctx.createWaveShaper()
          run.voice.curve = curve.current
          source.connect(run.voice).connect(output)
        } else source.connect(output)
        source.onended = () => {
          remaining--
          if (controller.signal.aborted || remaining > 0) return
          release()
          setState({ mode: target, time: plan.duration, status: 'ended' })
        }
        source.start(when + Math.max(0, delay - position), offset + skip, length - skip)
        sources.push(source)
        remaining++
      }
      function tick() {
        setState({ mode: target, time: run.time(), status: 'playing' })
        frame = requestAnimationFrame(tick)
      }
      tick()
    } catch (error) {
      if (!controller.signal.aborted) {
        select(target)
        report(audioError(error))
      }
    }
  }

  function seek(value: number, resume = playing) {
    // A range input rounds its value to decimal digits. Snap the last microsecond
    // to the end so pressing Play there starts a full replay.
    const next = duration - value < 1e-6 ? duration : Math.max(0, value)
    if (resume && next < duration) void start(mode, next)
    else {
      release()
      const status = next >= duration ? 'ended' : state.status === 'paused' ? 'paused' : 'ready'
      setState({ mode, time: next, status })
    }
  }

  function play(target: Playback) {
    if (target === mode && playing) select(mode)
    else void start(target, target === mode ? time : 0)
  }

  const positions: Partial<Record<Part, number>> = {}
  if (status !== 'ended' && (status !== 'ready' || time > 0)) {
    for (const { part, profile, delay, offset, length } of tracks) {
      const elapsed = time - delay
      if (elapsed < 0 || elapsed > length) continue
      const fraction = (offset + elapsed - profile.start) / profile.summary.duration
      positions[part] = Math.min(1, Math.max(0, fraction))
    }
  }

  return {
    mode,
    playing,
    paused: status === 'paused',
    time,
    duration,
    tracks,
    positions,
    select,
    play,
    // Begin inside the click gesture, before React commits the new word and sentence.
    compareWord: (recording: Take, pair: WordPair) =>
      start('word', 0, timeline('word', recording.reference, recording, pair)),
    seek,
    pause,
    reset: () => select(initial.mode),
    stop: () => select(mode),
    replay: (target: Playback) => start(target, 0),
    playFromReference: (from: number) => start('reference', from),
    cueReference: (fraction: number) => {
      if (busy || !reference) return
      release()
      const { start, summary } = reference.profile
      const time = Math.min(reference.buffer.duration, start + fraction * summary.duration)
      setState({ mode: 'reference', status: 'ready', time })
    },
    toggle: () => (playing ? pause() : start(mode, time)),
  }
}
