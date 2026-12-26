import { useEffect, useMemo, useRef, useState } from 'react'
import { audio, audioError } from './audio'
import { leadIn, speechWindow } from './phraseTiming'
import type { Clip, Take, WordPair } from './session'

type Part = 'reference' | 'take'
export type WordPlayback = 'word' | 'referenceWord' | 'takeWord'
export type Playback = Part | 'both' | 'together' | 'endings' | WordPlayback
export function isWordPlayback(mode: string) {
  return mode === 'word' || mode === 'referenceWord' || mode === 'takeWord'
}
export type SeekAction = 'preview' | 'pause' | 'play'
type Track = Clip & { part: Part; delay: number; offset: number; length: number }
type Transport = {
  mode: Playback
  time: number
  status: 'ready' | 'playing' | 'paused' | 'ended'
}
type Active = {
  controller: AbortController
  time: () => number
  remember?: () => void
  shapers: Partial<Record<Part, WaveShaperNode>>
}

// Apply gain to each voice before mixing. Round the loudest peaks toward
// full scale to avoid hard clipping. A null curve passes the samples through.
export function volumeCurve(percent: number) {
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
  const wordMode = isWordPlayback(mode)
  if (!reference || (mode !== 'reference' && !take) || (wordMode && !wordPair))
    return { tracks, duration: 0 }

  const together = mode === 'together'
  // Leave room for soft consonants. Simultaneous playback needs equal lead-ins.
  const lead =
    together && take
      ? Math.min(leadIn, speechWindow(reference.profile).start, speechWindow(take.profile).start)
      : leadIn
  function add(part: Part, { buffer, profile }: Clip) {
    let offset = 0
    let end = buffer.duration
    if (wordMode && wordPair) {
      // Both alignments refer to untrimmed audio, including any leading silence.
      offset = wordPair[part].start
      end = Math.min(end, wordPair[part].end)
    } else {
      const speech = speechWindow(profile)
      offset = Math.max(0, speech.start - lead)
      // Keep the original video endpoint accessible on its sentence slider.
      if (mode !== 'reference') end = Math.min(end, speech.end + 0.1)
      if (mode === 'endings') offset = Math.max(offset, end - 1.1)
    }
    const delay = !together && tracks.length ? tracks[0].length + 0.3 : 0
    tracks.push({ part, buffer, profile, delay, offset, length: end - offset })
  }
  if (mode !== 'take' && mode !== 'takeWord') add('reference', reference)
  if (mode !== 'reference' && mode !== 'referenceWord' && take) add('take', take)
  return { tracks, duration: Math.max(...tracks.map((t) => t.delay + t.length)) }
}

export function usePlayback(
  reference: Clip | undefined,
  take: Clip | undefined,
  volumes: { take: number; reference?: number },
  busy: boolean,
  report: (message: string) => void,
  wordPair?: WordPair,
  bookmark?: { fraction: number; save: (fraction: number) => void },
  preview?: { pause: () => void; close: () => void },
) {
  // Until the user operates the player, use the saved position. The clip can
  // arrive asynchronously or be regenerated at a different speaking speed.
  const [transport, setState] = useState<Transport>()
  const referencePlan = useMemo(() => timeline('reference', reference), [reference])
  const referenceDuration = reference?.buffer.duration ?? 0
  const referenceOffset = referencePlan.tracks[0]?.offset ?? 0
  // The comparison player counts from the audible clip. Video bookmarks and
  // the sentence slider use original media seconds, including any lead-in.
  const savedTime = Math.max(0, (bookmark?.fraction ?? 0) * referenceDuration - referenceOffset)
  // Keep the place in this take while listening to the speaker or a word.
  // A replacement recording has its own timing, even for the same sentence.
  const [savedTakeTime, setSavedTakeTime] = useState(0)
  useEffect(() => setSavedTakeTime(0), [take])
  const takePlan = useMemo(() => timeline('take', reference, take), [reference, take])
  const state: Transport =
    transport ?? (savedTime ? { mode: 'reference', time: savedTime, status: 'paused' } : initial)
  const active = useRef<Active | undefined>(undefined)
  const curves = useRef<Record<Part, ReturnType<typeof volumeCurve>>>({
    take: null,
    reference: null,
  })
  useEffect(() => {
    for (const part of ['reference', 'take'] as const) {
      const curve = volumeCurve(volumes[part] ?? 100)
      curves.current[part] = curve
      const shaper = active.current?.shapers[part]
      if (shaper) shaper.curve = curve
    }
  }, [volumes.take, volumes.reference])
  const { mode, status, time } = state
  const playing = status === 'playing'
  const schedule = useMemo(() => {
    if (mode === 'reference') return referencePlan
    return mode === 'take' ? takePlan : timeline(mode, reference, take, wordPair)
  }, [mode, reference, take, wordPair, takePlan, referencePlan])
  const { tracks, duration } = schedule

  function planFor(target: Playback) {
    if (target === mode) return schedule
    if (target === 'reference') return referencePlan
    if (target === 'take') return takePlan
    return timeline(target, reference, take, wordPair)
  }

  function positionFor(target: Playback) {
    if (target === mode) return time
    if (target === 'reference') return savedTime
    return target === 'take' ? savedTakeTime : 0
  }

  function remember(target: Playback, at: number, length: number) {
    const position = at < length ? at : 0
    if (target === 'reference')
      bookmark?.save(position ? (position + referenceOffset) / referenceDuration : 0)
    if (target === 'take') setSavedTakeTime(position)
  }

  function release(savePosition = false) {
    preview?.close()
    if (savePosition) active.current?.remember?.()
    active.current?.controller.abort()
    active.current = undefined
  }
  useEffect(() => release, [])

  function select(mode: Playback) {
    release(true)
    if (mode === 'reference') setState(undefined)
    else if (mode === 'take' && savedTakeTime)
      setState({ mode, time: savedTakeTime, status: 'paused' })
    else setState({ ...initial, mode })
  }

  function stop() {
    release()
    remember(mode, 0, duration)
    setState({ ...initial, mode })
  }

  function pause() {
    preview?.pause()
    if (!active.current) return
    const time = active.current.time()
    release(true)
    setState((s) => ({ mode: s?.mode ?? 'reference', time, status: 'paused' }))
  }

  async function start(target: Playback, from: number, plan = planFor(target)) {
    if (busy || !plan.duration) return
    release(target !== mode)
    const position = from >= plan.duration ? 0 : from
    const controller = new AbortController()
    const run: Active = { controller, time: () => position, shapers: {} }
    // Save only at pause or interruption, never on animation frames.
    run.remember = () => remember(target, run.time(), plan.duration)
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
        for (const shaper of Object.values(run.shapers)) shaper.disconnect()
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
        if (volumes[part] !== undefined) {
          const shaper = ctx.createWaveShaper()
          run.shapers[part] = shaper
          shaper.curve = curves.current[part]
          source.connect(shaper).connect(output)
        } else source.connect(output)
        source.onended = () => {
          remaining--
          if (controller.signal.aborted || remaining > 0) return
          release()
          remember(target, 0, plan.duration)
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

  function seek(
    value: number,
    action: SeekAction = playing ? 'play' : 'pause',
    target: Playback = mode,
  ) {
    const plan = planFor(target)
    const length = plan.duration
    if (!length || busy) return
    // A range input rounds its value to decimal digits. Snap the last microsecond
    // to the end so pressing Play there starts a full replay.
    const next = length - value < 1e-6 ? length : Math.max(0, value)
    if (action === 'play' && next < length) void start(target, next, plan)
    else {
      release(target !== mode)
      if (action !== 'preview') remember(target, next, length)
      const paused =
        target === 'take' || (bookmark && target === 'reference')
          ? next > 0
          : state.status === 'paused'
      setState({
        mode: target,
        time: next,
        status: next >= length ? 'ended' : paused ? 'paused' : 'ready',
      })
    }
  }

  function play(target: Playback) {
    if (target === mode && playing) stop()
    else void start(target, positionFor(target))
  }

  function controlsFor(part: Part) {
    const running = playing && mode === part
    const position = positionFor(part)
    // Adding the trimmed offset back can round just below the original
    // endpoint, leaving the sentence button on Resume after playback ends.
    let time = position
    if (part === 'reference' && position) {
      time = position >= referencePlan.duration ? referenceDuration : position + referenceOffset
    }
    return {
      duration: part === 'reference' ? referenceDuration : takePlan.duration,
      time,
      playing: running,
      toggle: () => (running ? pause() : start(part, position)),
      seek: (value: number, action: SeekAction = running ? 'play' : 'pause') =>
        seek(value - (part === 'reference' ? referenceOffset : 0), action, part),
    }
  }

  const positions: Partial<Record<Part, number>> = {}
  if (status !== 'ended' && (status !== 'ready' || time > 0)) {
    for (const { part, profile, delay, offset, length } of tracks) {
      const elapsed = time - delay
      if (elapsed < 0 || elapsed > length) continue
      const speech = speechWindow(profile)
      const fraction = (offset + elapsed - speech.start) / speech.duration
      positions[part] = Math.min(1, Math.max(0, fraction))
    }
  }

  return {
    mode,
    playing,
    ended: status === 'ended',
    paused: status === 'paused',
    time,
    duration,
    tracks,
    positions,
    reference: controlsFor('reference'),
    take: controlsFor('take'),
    select,
    play,
    // Begin inside the click gesture, before React commits the new word and sentence.
    compareWord: (recording: Take, pair: WordPair) =>
      start('word', 0, timeline('word', recording.reference, recording, pair)),
    seek,
    pause,
    reset: () => select(initial.mode),
    stop,
    replay: (target: Playback) => start(target, 0),
    playFromReference: (from: number) => start('reference', Math.max(0, from - referenceOffset)),
    cueReference: (fraction: number) => {
      if (busy || !reference) return
      release(mode !== 'reference')
      const speech = speechWindow(reference.profile)
      const at = Math.min(referenceDuration, speech.start + fraction * speech.duration)
      const time = at - referenceOffset
      bookmark?.save(at / referenceDuration)
      setState({ mode: 'reference', status: 'ready', time })
    },
    toggle: () => (playing ? pause() : start(mode, time)),
  }
}
