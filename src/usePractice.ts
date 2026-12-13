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
import { usePlayback } from './usePlayback'

type Mode = 'idle' | 'requesting' | 'recording' | 'analyzing'

export function usePractice(settings: Settings) {
  const [lines, setLines] = useState(starter)
  const [index, setIndex] = useState(0)
  const [speed, setSpeed] = useState(settings.speed)
  const [voice, setVoice] = useState(settings.voice)
  const [clip, setClip] = useState<Clip>()
  const [takes, setTakes] = useState<Map<number, Take>>(new Map())
  const take = takes.get(index)
  const [mode, setMode] = useState<Mode>('idle')
  const [meter, setMeter] = useState({ rms: 0, time: 0 })
  const [error, setError] = useState('')
  const [reload, setReload] = useState(0)
  const [loading, setLoading] = useState(true)
  const refs = useMemo(() => new References(lines, voice, speed), [lines, voice, speed])
  const active = useRef(new AbortController())
  const mic = useRef<Recording | undefined>(undefined)
  const timeout = useRef<number | undefined>(undefined)
  const busy = mode !== 'idle'

  const [selectedWord, setSelectedWord] = useState<number>()
  const review = take?.pronunciation
  const wordIndex = selectedWord ?? review?.focus ?? undefined
  const word = wordIndex === undefined ? undefined : review?.words?.[wordIndex]
  // Use positions, not a text lookup. A sentence can contain the same word twice.
  const spans = clip?.words
  const words = review?.words
  const wordPair = useMemo(() => {
    if (wordIndex === undefined || !word || !words || !spans || words.length !== spans.length)
      return
    const reference = spans[wordIndex]
    if (!reference || words.some((w, i) => w && spans[i] && w.text !== spans[i]?.text)) return
    return { reference, take: word }
  }, [wordIndex, word, spans, words])
  const player = usePlayback(clip, take, busy, setError, wordPair)

  function chooseWord(index: number) {
    player.reset()
    setSelectedWord(index)
  }

  function cancel() {
    player.reset()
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
      else player.pause()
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
    },
    [],
  )

  function change(next: { index?: number; lines?: string[]; speed?: number; voice?: string }) {
    cancel()
    setSelectedWord(undefined)
    setClip(undefined)
    setLoading(true)
    if (next.index !== undefined) setIndex(next.index)
    if (next.lines) setLines(next.lines)
    if (next.speed) setSpeed(next.speed)
    if (next.voice) setVoice(next.voice)
    if (next.lines || next.voice || next.speed) setTakes(new Map())
    setReload((x) => x + 1)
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
        {
          pcm,
          reference: clip.profile.summary,
          previous: take?.profile.summary,
          sentence: settings.pronunciation ? { text: lines[index], voice, speed } : undefined,
        },
        signal,
      )
      if (!signal.aborted) {
        const next = result.pronunciation
        const previousGrades = words?.map((w, i) =>
          w && w.text === next?.words?.[i]?.text ? w.grade : null,
        )
        setTakes((all) => new Map(all).set(index, { ...result, buffer, previousGrades }))
        // Follow a new suggestion, or keep practicing the same word across retries.
        setSelectedWord(
          next?.focus == null && wordIndex !== undefined && previousGrades?.[wordIndex] != null
            ? wordIndex
            : undefined,
        )
      }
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
    player,
    wordIndex,
    word,
    canCompareWord: !!wordPair,
    chooseWord,
    error,
    loading,
    change,
    cancel,
    upload,
    toggleRecording,
  }
}

export type Practice = ReturnType<typeof usePractice>
