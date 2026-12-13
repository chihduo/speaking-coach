import { useEffect, useMemo, useRef, useState } from 'react'
import { audio, audioError, encode, maxTime, record, type Recording } from './audio'
import {
  api,
  differs,
  References,
  type Clip,
  type Result,
  type Settings,
  type Take,
} from './session'
import { library, type PracticeScript } from './scripts'
import { usePlayback } from './usePlayback'

type Mode = 'idle' | 'requesting' | 'recording' | 'analyzing'

function newSession(script: PracticeScript) {
  return { script, index: 0, takes: new Map<number, Take>() }
}

export function usePractice(settings: Settings) {
  const [sessions, setSessions] = useState(() => library.map(newSession))
  const [activeScript, setActiveScript] = useState(0)
  const { script, index, takes } = sessions[activeScript]
  const { lines } = script
  const section = script.sections.filter((part) => part.start <= index).at(-1)
  const [speed, setSpeed] = useState(settings.speed)
  const [voice, setVoice] = useState(settings.voice)
  const [clip, setClip] = useState<Clip>()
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
  const words = review?.words
  // Lead with the existing grade recommendation. Otherwise open a possible
  // sound contrast, or simply preview the first scored word on a clean take.
  const contrastIndex = words?.findIndex((w) => w?.sounds?.some(differs)) ?? -1
  const preview = contrastIndex >= 0 ? contrastIndex : (words?.findIndex(Boolean) ?? -1)
  const wordIndex = selectedWord ?? review?.focus ?? (preview < 0 ? undefined : preview)
  const word = wordIndex === undefined ? undefined : review?.words?.[wordIndex]
  // Use positions, not a text lookup. A sentence can contain the same word twice.
  const spans = clip?.words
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

  function prepareReference() {
    cancel()
    setSelectedWord(undefined)
    setClip(undefined)
    setLoading(true)
    setReload((x) => x + 1)
  }

  function updateCurrent(next: Partial<(typeof sessions)[number]>) {
    setSessions((all) => all.map((s, i) => (i === activeScript ? { ...s, ...next } : s)))
  }

  function change(next: { index?: number; speed?: number; voice?: string }) {
    prepareReference()
    if (next.index !== undefined) updateCurrent({ index: next.index })
    if (next.speed) setSpeed(next.speed)
    if (next.voice) setVoice(next.voice)
    // Every script uses the selected reference voice and speed.
    if (next.voice || next.speed) {
      setSessions((all) => all.map((session) => ({ ...session, takes: new Map() })))
    }
  }

  function selectScript(i: number) {
    if (i === activeScript || busy) return
    prepareReference()
    setActiveScript(i)
  }

  function saveScript(title: string, lines: string[], edit: boolean) {
    prepareReference()
    const session = newSession({ kind: 'custom', title, lines, sections: [] })
    if (edit && script.kind === 'custom') updateCurrent(session)
    else {
      setSessions((all) => [...all, session])
      setActiveScript(sessions.length)
    }
  }

  function clearSession() {
    prepareReference()
    setSessions(library.map(newSession))
    setActiveScript(0)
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
        updateCurrent({ takes: new Map(takes).set(index, { ...result, buffer, previousGrades }) })
        // Follow a new suggestion, or keep practicing the same word across retries.
        setSelectedWord(
          next?.focus == null &&
            wordIndex !== undefined &&
            (selectedWord !== undefined || review?.focus != null || contrastIndex >= 0) &&
            previousGrades?.[wordIndex] != null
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
    sessions,
    activeScript,
    section,
    script,
    selectScript,
    saveScript,
    clearSession,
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
    hasContrast: contrastIndex >= 0,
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
