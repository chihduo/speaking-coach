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
  type Take,
} from './session'
import { freshPractice, newSession, useSavedPractice } from './practiceStorage'
import {
  describeTake,
  eraseTakes,
  readScript,
  readMedia,
  saveMedia,
  readTake,
  saveTake,
  type Phrase,
} from './takeArchive'
import type { Media, Original, PracticeScript } from './scripts'
import { usePlayback } from './usePlayback'
import { useSoundProfile } from './useSoundProfile'

type Mode = 'idle' | 'requesting' | 'recording' | 'analyzing'

export function usePractice(settings: Settings) {
  const { practice, setPractice, storageWarning } = useSavedPractice(settings)
  const { sessions, activeScript, speed, takeVolume } = practice
  const { id, script, index, takes: records, history, restored } = sessions[activeScript]
  const voice = script.original ? 'original' : practice.voice
  const source = useMemo(() => {
    if (!script.original) return
    let cached: Promise<Media> | undefined
    return {
      metadata: script.original,
      load: () =>
        (cached ??= readMedia(id).catch((e) => {
          cached = undefined
          throw e
        })),
    }
  }, [id, script.original])
  const [picture, setPicture] = useState<{ id: string; file: Blob | string }>()
  useEffect(() => {
    let active = true
    setPicture(undefined)
    if (source?.metadata.video)
      void source
        .load()
        .then(({ video }) => {
          if (active && video) setPicture({ id, file: video })
        })
        .catch(() => {
          if (active) setArchiveWarning('Couldn’t load the saved video. Try importing it again.')
        })
    return () => {
      active = false
    }
  }, [id, source])
  const [archiveWarning, setArchiveWarning] = useState('')
  // A missing remote clip may be a deletion waiting to sync. Block a
  // library replacement only if unsaved local work would be lost.
  const temporary = useMemo(
    () => sessions.some((s) => Array.from(s.takes.values()).some((t) => t.temporary)),
    [sessions],
  )
  const [activeAudio, setActiveAudio] = useState<{ phrase: Phrase; take: Take }>()
  const wordRequest = useRef(0)
  const takes = useMemo(
    () =>
      new Map(
        Array.from(records).filter(([i]) => {
          const saved = history.get(i)
          return saved?.voice === voice && saved.speed === speed
        }),
      ),
    [records, history, voice, speed],
  )
  const soundProfile = useSoundProfile(id)
  const last = history.get(index)
  const previous = last?.voice === voice && last.speed === speed ? last : undefined
  const { lines } = script
  const section = script.sections.filter((part) => part.start <= index).at(-1)
  const [generatedClip, setClip] = useState<Clip>()
  const phrase = takes.get(index)
  const take = phrase && activeAudio?.phrase === phrase ? activeAudio.take : phrase?.temporary?.take
  const clip = take?.reference ?? generatedClip
  const [mode, setMode] = useState<Mode>('idle')
  const [meter, setMeter] = useState({ rms: 0, time: 0 })
  const [error, setError] = useState('')
  const [reload, setReload] = useState(0)
  const [loading, setLoading] = useState(true)
  const refs = useMemo(
    () => new References(lines, voice, speed, source),
    [lines, voice, speed, source],
  )
  const active = useRef(new AbortController())
  const mic = useRef<Recording | undefined>(undefined)
  const timeout = useRef<number | undefined>(undefined)
  const [writing, setWriting] = useState(false)
  const busy = mode !== 'idle' || !restored || writing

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
  const player = usePlayback(clip, take, takeVolume, busy, setError, wordPair)

  async function compareWord(sentence: number, position: number) {
    const target = takes.get(sentence)
    const pair = target?.pairs?.[position]
    if (busy || !target || !pair) return
    const token = ++wordRequest.current
    try {
      const recording = target === phrase && take ? take : await readTake(target)
      if (token !== wordRequest.current) return
      if (sentence !== index) change({ index: sentence })
      setActiveAudio({ phrase: target, take: recording })
      setSelectedWord(position)
      void player.compareWord(recording, pair)
    } catch {
      if (token === wordRequest.current)
        setArchiveWarning('Couldn’t open the saved audio for that word.')
    }
  }

  function chooseWord(index: number) {
    wordRequest.current++
    player.reset()
    setSelectedWord(index)
  }

  function cancel() {
    if (writing) return
    wordRequest.current++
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

  // Restore reports for Passage IPA once per script. Fetch only the selected
  // recording and reference, never every audio buffer in the library.
  useEffect(() => {
    if (restored) return
    let valid = true
    readScript(id)
      .then((rows) => {
        if (!valid) return
        const found = new Map<number, Phrase>()
        for (const row of rows) {
          const i = row.sentence
          if (
            row.scriptId === id &&
            row.text === lines[i] &&
            row.archiveId === history.get(i)?.archiveId
          )
            found.set(i, row)
        }
        if (Array.from(history).some(([i, item]) => item.archiveId && !found.has(i)))
          setArchiveWarning(
            'Some saved recordings are unavailable. Your practice marks are still here.',
          )
        updateCurrent({ takes: found, restored: true })
      })
      .catch(() => {
        if (!valid) return
        setArchiveWarning(
          'Couldn’t open the recordings in this browser. Your practice marks are still here.',
        )
        updateCurrent({ restored: true })
      })
    return () => {
      valid = false
    }
  }, [restored, id, lines, history])

  useEffect(() => {
    if (!restored) return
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
    async function prepare() {
      if (phrase) {
        try {
          const saved = await readTake(phrase)
          if (valid) setActiveAudio({ phrase, take: saved })
          return
        } catch {
          if (!valid) return
          setArchiveWarning(
            'The saved recording could not be opened. You can record this sentence again.',
          )
        }
      }
      const value = await refs.get(index)
      if (!valid) return
      setClip(value)
      prepareNext()
    }
    prepare()
      .catch((e) => {
        if (valid) setError(audioError(e))
      })
      .finally(() => {
        if (valid) setLoading(false)
      })
    return () => {
      valid = false
    }
  }, [refs, index, reload, lines, takes, take, phrase, restored])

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
    setActiveAudio(undefined)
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
        voice: source ? current.voice : (next.voice ?? current.voice),
        speed: next.speed ?? current.speed,
      }))
    }
  }

  function selectScript(i: number) {
    if (i === activeScript || busy) return
    prepareReference()
    setPractice((current) => ({ ...current, activeScript: i }))
  }

  async function clearArchive(scriptId?: string, removeMedia = false) {
    setWriting(true)
    try {
      await eraseTakes(scriptId, removeMedia)
      setArchiveWarning('')
      return true
    } catch {
      const hasSaved =
        removeMedia ||
        (!scriptId && sessions.some((s) => s.script.original)) ||
        sessions.some(
          (s) =>
            (!scriptId || s.id === scriptId) &&
            Array.from(s.history).some(
              ([i, last]) => last.archiveId || s.takes.get(i)?.temporary?.previous,
            ),
        )
      setArchiveWarning(
        hasSaved
          ? 'Couldn’t clear recordings from browser storage. Check storage permissions and try again.'
          : '',
      )
      return !hasSaved
    } finally {
      setWriting(false)
    }
  }

  async function saveScript(title: string, lines: string[], edit: boolean) {
    const custom = { kind: 'custom' as const, title, lines, sections: [] }
    if (edit && script.kind === 'custom') {
      if (
        lines.length === script.lines.length &&
        lines.every((line, i) => line === script.lines[i])
      ) {
        updateCurrent({ script: custom })
      } else {
        if (!(await clearArchive(id))) return false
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
    prepareReference()
    return true
  }

  async function saveOriginal(title: string, lines: string[], original: Original, media?: Media) {
    const updated: PracticeScript = { kind: 'original', title, lines, original, sections: [] }
    if (media) {
      const newId = 'original-' + crypto.getRandomValues(new Uint32Array(3)).join('-')
      setWriting(true)
      try {
        if (storageWarning) throw new Error(storageWarning)
        await saveMedia(newId, media)
      } catch {
        throw new Error('Couldn’t save the source. Check browser storage or try a shorter file.')
      } finally {
        setWriting(false)
      }
      const session = newSession(updated, newId)
      setPractice((current) => ({
        ...current,
        sessions: [...current.sessions, session],
        activeScript: current.sessions.length,
      }))
    } else {
      const changed =
        JSON.stringify([script.lines, script.original?.ranges]) !==
        JSON.stringify([lines, original.ranges])
      if (changed) {
        if (!(await clearArchive(id))) throw new Error('Couldn’t update saved practice.')
        soundProfile.clearScript()
        updateCurrent(newSession(updated, id))
      } else updateCurrent({ script: updated })
    }
    prepareReference()
  }

  async function removeOriginal() {
    if (!source || !(await clearArchive(id, true))) return false
    prepareReference()
    soundProfile.clearScript()
    setPractice((current) => ({
      ...current,
      sessions: current.sessions.filter((s) => s.id !== id),
      activeScript: 0,
    }))
    return true
  }

  async function clearHistory() {
    if (!(await clearArchive(id))) return
    prepareReference()
    soundProfile.clearScript()
    updateCurrent(newSession(script, id))
  }

  async function clearSession() {
    if (!(await clearArchive())) return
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
        const profile = soundProfile.add(next) ?? soundProfile
        const summary = {
          attempt,
          voice,
          speed,
          summary: result.profile.summary,
          scores: next?.scores,
          grades: next?.words?.map((w) => w?.grade ?? null),
        }
        const prior = records.get(index)?.attempts ?? (last ? [last] : [])
        const saved = describeTake(recording, id, index, lines[index], summary, prior, profile)
        try {
          setWriting(true)
          if (storageWarning) throw new Error('Practice storage unavailable')
          await saveTake(saved, recording)
          setArchiveWarning('')
        } catch {
          saved.temporary = {
            take: recording,
            previous: last?.archiveId ? last : records.get(index)?.temporary?.previous,
          }
          setArchiveWarning(
            'Couldn’t save this recording and report. They’re available in this tab only. Check browser storage or free up space.',
          )
        } finally {
          setWriting(false)
        }
        if (signal.aborted) return
        setActiveAudio({ phrase: saved, take: recording })
        updateCurrent({
          takes: new Map(records).set(index, saved),
          history: new Map(history).set(index, {
            ...summary,
            archiveId: saved.temporary ? undefined : saved.archiveId,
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
    storageWarning: archiveWarning || storageWarning,
    syncWarning:
      storageWarning ||
      (temporary
        ? 'A take is only available in this tab. Free up site storage and retry the recording before syncing.'
        : ''),
    phrase,
    savedPhrase: records.get(index),
    voiceNames: source
      ? [{ id: 'original', name: 'Original audio', locale: 'en-US' }]
      : settings.voices,
    source,
    video: picture?.id === id ? picture.file : undefined,
    saveOriginal,
    removeOriginal,
    takeVolume,
    setTakeVolume: (takeVolume: number) => setPractice((current) => ({ ...current, takeVolume })),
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
    storing: writing || !restored,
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
