import { useEffect, useMemo, useRef, useState } from 'react'
import { audio, audioError, encode, maxTime, record, type Recording } from './audio'
import {
  api,
  differs,
  pairWords,
  References,
  type Clip,
  type Result,
  type Settings,
} from './session'
import { freshPractice, newSession, useSavedPractice } from './practiceStorage'
import { usePlayback } from './usePlayback'
import { useSoundProfile } from './useSoundProfile'

type Mode = 'idle' | 'requesting' | 'recording' | 'analyzing'

export function usePractice(settings: Settings) {
  const { practice, setPractice, storageWarning } = useSavedPractice(settings)
  const { sessions, activeScript, voice, speed } = practice
  const { id, script, index, takes, history } = sessions[activeScript]
  const soundProfile = useSoundProfile(id)
  const last = history.get(index)
  const previous = last?.voice === voice && last.speed === speed ? last : undefined
  const { lines } = script
  const section = script.sections.filter((part) => part.start <= index).at(-1)
  const [generatedClip, setClip] = useState<Clip>()
  const take = takes.get(index)
  const clip = take?.reference ?? generatedClip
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
  const wordPair = wordIndex === undefined ? undefined : (take?.pairs?.[wordIndex] ?? undefined)
  const player = usePlayback(clip, take, busy, setError, wordPair)

  function compareWord(sentence: number, position: number) {
    const recording = takes.get(sentence)
    const pair = recording?.pairs?.[position]
    if (busy || !recording || !pair) return
    if (sentence !== index) change({ index: sentence })
    setSelectedWord(position)
    void player.compareWord(recording, pair)
  }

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
    function prepareNext() {
      if (index + 1 < lines.length && !takes.has(index + 1))
        void refs.get(index + 1).catch(() => {})
    }
    if (take) {
      setLoading(false)
      prepareNext()
      return
    }
    let valid = true
    setClip(undefined)
    setLoading(true)
    refs
      .get(index)
      .then((value) => {
        if (!valid) return
        setClip(value)
        prepareNext()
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
  }, [refs, index, reload, lines, takes, take])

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
    setPractice((current) => ({
      ...current,
      sessions: current.sessions.map((s, i) => (i === activeScript ? { ...s, ...next } : s)),
    }))
  }

  function change(next: { index?: number; speed?: number; voice?: string }) {
    prepareReference()
    if (next.index !== undefined) updateCurrent({ index: next.index })
    // Leave progress intact, but never replay a take beside a different reference.
    if (next.voice || next.speed) {
      setPractice((current) => ({
        ...current,
        voice: next.voice ?? current.voice,
        speed: next.speed ?? current.speed,
        sessions: current.sessions.map((session) => ({ ...session, takes: new Map() })),
      }))
    }
  }

  function selectScript(i: number) {
    if (i === activeScript || busy) return
    prepareReference()
    setPractice((current) => ({ ...current, activeScript: i }))
  }

  function saveScript(title: string, lines: string[], edit: boolean) {
    prepareReference()
    const custom = { kind: 'custom' as const, title, lines, sections: [] }
    if (edit && script.kind === 'custom') {
      if (
        lines.length === script.lines.length &&
        lines.every((line, i) => line === script.lines[i])
      ) {
        updateCurrent({ script: custom })
      } else {
        soundProfile.clearScript()
        updateCurrent(newSession(custom, id))
      }
    } else {
      const newId = 'custom-' + crypto.getRandomValues(new Uint32Array(3)).join('-')
      const session = newSession(custom, newId)
      setPractice((current) => ({
        ...current,
        sessions: [...current.sessions, session],
        activeScript: current.sessions.length,
      }))
    }
  }

  function clearHistory() {
    prepareReference()
    soundProfile.clearScript()
    updateCurrent(newSession(script, id))
  }

  function clearSession() {
    prepareReference()
    soundProfile.clear()
    setPractice(freshPractice(settings))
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
          previous: previous?.summary,
          sentence: settings.pronunciation ? { text: lines[index], voice, speed } : undefined,
        },
        signal,
      )
      if (!signal.aborted) {
        const next = result.pronunciation
        const previousGrades = take
          ? words?.map((w, i) => (w && w.text === next?.words?.[i]?.text ? w.grade : null))
          : previous?.grades
        const attempt = (last?.attempt ?? 0) + 1
        // The passage can replay any take, even after switching scripts.
        const recording = {
          ...result,
          buffer,
          reference: clip,
          pairs: pairWords(clip, next),
          previousGrades,
          previousScores: previous?.scores,
          attempt,
        }
        soundProfile.add(next)
        updateCurrent({
          takes: new Map(takes).set(index, recording),
          history: new Map(history).set(index, {
            attempt,
            voice,
            speed,
            summary: result.profile.summary,
            scores: next?.scores,
            grades: next?.words?.map((w) => w?.grade ?? null),
          }),
        })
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
    storageWarning,
    showWords: practice.showWords,
    setShowWords: (showWords: boolean) => setPractice((current) => ({ ...current, showWords })),
    history,
    clearHistory,
    soundProfile,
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
    compareWord,
    error,
    loading,
    change,
    cancel,
    upload,
    toggleRecording,
  }
}

export type Practice = ReturnType<typeof usePractice>
