import { useEffect, useMemo, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { markOnset } from './phraseTiming'
import {
  practiceHistory,
  practiceOrder,
  repairPodcast,
  repairSentenceCuts,
  sentenceNumber,
} from './sentenceCuts'
import { inspectPodcast } from './original'
import {
  AutoStop,
  readRecordingPreferences,
  saveRecordingPreferences,
  type RecordingPreferences,
  type StopStatus,
} from './autoStop'
import { audio, audioError, encode, maxTime, record, type Recording } from './audio'
import {
  api,
  differs,
  matchesTarget,
  pairWords,
  References,
  type Clip,
  type Result,
  type Settings,
  type Take,
  type WordTarget,
} from './session'
import {
  editedSession,
  editLessonSettings,
  freshPractice,
  lessonSettings,
  newSession,
  resolveReview,
  type PracticeState,
  type ReviewQueue,
  wordKey,
} from './practiceStorage'
import { useSavedPractice } from './useSavedPractice'
import {
  describeTake,
  eraseExercise,
  eraseTakes,
  readScript,
  readMedia,
  saveMedia,
  readTake,
  saveTake,
  type Phrase,
} from './takeArchive'
import type { Exercise, Media, Original, PracticeScript, Span } from './scripts'
import { courseModule, latestLesson, lessonsFor } from './practiceModes'
import { lessonRoute, rememberView, type Navigation } from './navigation'
import { usePlayback } from './usePlayback'
import { clearViewSettings } from './useViewSetting'
import { useCommentPlayer } from './useCommentPlayer'
import type { CommentClip } from './instructorComments'
import { useSoundProfile } from './useSoundProfile'

type Mode = 'idle' | 'requesting' | 'recording' | 'analyzing'

export type Favorite = { scriptIndex: number; index: number; target?: WordTarget }
function savedQueue(practice: PracticeState) {
  const { sessions } = practice
  const review = resolveReview(practice.review, sessions)
  if (!review) return
  const byId = new Map(sessions.map((s, i) => [s.id, i]))
  return {
    ...review,
    items: review.items.map(({ id, index, target }) => ({
      scriptIndex: byId.get(id)!,
      index,
      target,
    })),
  }
}

// Resolve the same route against both the current and incoming libraries.
// Session IDs survive insertions and removals elsewhere in the library.
function selection(practice: PracticeState, { module, detail }: Navigation) {
  const { sessions } = practice
  // A lesson overlays the studio selection. Leave its script, favorites queue
  // and playback preferences exactly where the learner left them.
  const courseIndex =
    module?.kind === 'playlist' && detail
      ? sessions.findIndex(
          (s) =>
            courseModule(s.script.original?.course) === module.id &&
            s.script.original?.youtube?.id === detail,
        )
      : -1
  const daily = courseIndex >= 0 ? sessions[courseIndex].daily : undefined
  const savedReview = savedQueue(practice)
  const queue = module?.kind === 'favorites' && detail === 'review' ? savedReview : undefined
  const inPractice = module?.kind === 'studio' || courseIndex >= 0 || !!queue
  const item = queue?.items[queue.cursor]
  const target = item?.target
  const activeScript = courseIndex >= 0 ? courseIndex : (item?.scriptIndex ?? practice.activeScript)
  const session = sessions[activeScript]
  const { script } = session
  const index = item?.index ?? session.index
  const videoProgress = queue?.videoProgress ?? session.videoProgress
  const speed = daily?.speed ?? queue?.speed ?? practice.speed
  const course = courseIndex >= 0 ? script.original?.course : undefined
  const voice = script.original ? 'original' : (queue?.voice ?? practice.voice)
  return {
    session,
    activeScript,
    index,
    videoProgress,
    speed,
    voice,
    course,
    daily,
    savedReview,
    queue,
    inPractice,
    item,
    target,
  }
}

export function usePractice(settings: Settings, navigation: Navigation) {
  const { module, navigate } = navigation
  const { practice, setPractice, storageWarning, applyStoredPractice } = useSavedPractice(settings)
  const { sessions } = practice
  const [recordingPrefs, setRecordingPrefs] = useState(() =>
    readRecordingPreferences(!!settings.smartStop),
  )
  const [stopStatus, setStopStatus] = useState<StopStatus>()
  const monitor = useRef<AutoStop | undefined>(undefined)
  const {
    session,
    activeScript,
    index,
    videoProgress,
    speed,
    voice,
    course,
    daily,
    savedReview,
    queue,
    inPractice,
    item,
    target,
  } = useMemo(() => selection(practice, navigation), [practice, navigation.route])
  const { id, script, favorites, wordFavorites, takes: records, history, restored } = session
  const { takeVolume, videoVolume, showWords } = daily ?? queue ?? practice
  function updateReview(next: Partial<ReviewQueue>) {
    setPractice((current) => {
      const review = resolveReview(current.review, current.sessions)
      return review ? { ...current, review: { ...review, ...next } } : current
    })
  }
  const count = sessions.reduce((n, session) => n + session.favorites.size, 0)
  const wordCount = sessions.reduce((n, s) => n + s.wordFavorites.size, 0)
  // Editing a lesson's lists leaves the video and audio files unchanged.
  const loadMedia = useMemo(() => {
    let cached: Promise<Media> | undefined
    return () =>
      (cached ??= readMedia(id).catch((e) => {
        cached = undefined
        throw e
      }))
  }, [id])
  const source = useMemo(
    () => (script.original ? { metadata: script.original, load: loadMedia } : undefined),
    [script.original, loadMedia],
  )
  const [picture, setPicture] = useState<{ id: string; file: Blob | string }>()
  useEffect(() => {
    let active = true
    setPicture(undefined)
    if (inPractice && script.original?.video)
      void loadMedia()
        .then(({ video }) => {
          if (active && video) setPicture({ id, file: video })
        })
        .catch(() => {
          if (active) setArchiveWarning('Couldn’t load the saved video. Try importing it again.')
        })
    return () => {
      active = false
    }
  }, [id, loadMedia, script.original?.video, inPractice])
  const [archiveWarning, setArchiveWarning] = useState('')
  // A missing remote clip may be a deletion waiting to sync. Block a
  // library replacement only if unsaved local work would be lost.
  const temporary = useMemo(
    () => sessions.some((s) => Array.from(s.takes.values()).some((t) => t.temporary)),
    [sessions],
  )
  const [activeAudio, setActiveAudio] = useState<{ phrase: Phrase; take: Take }>()
  const wordRequest = useRef(0)
  const visibleHistory = useMemo(
    () => (course ? practiceHistory({ script, history }) : history),
    [course, script, history],
  )
  const takes = useMemo(
    () =>
      new Map(
        Array.from(records).filter(([i]) => {
          if (item && i !== item.index) return false
          const saved = visibleHistory.get(i)
          return saved?.voice === voice && saved.speed === speed
        }),
      ),
    [records, visibleHistory, voice, speed, item?.index],
  )
  // Pitch overview and Passage IPA share one order. Keep original sentence
  // numbers for navigation and as a tie-breaker for older undated takes.
  const takesByRecency = useMemo(() => {
    const recordedAt = (take: Phrase) => take.attempts.at(-1)?.recordedAt ?? 0
    return Array.from(takes.values()).sort(
      (a, b) => recordedAt(b) - recordedAt(a) || a.sentence - b.sentence,
    )
  }, [takes])
  const ipaLines = useMemo(
    () =>
      takesByRecency.filter(
        (take) =>
          take.pronunciation?.status === 'ready' &&
          take.pronunciation.words?.some((w) => w?.sounds?.length),
      ),
    [takesByRecency],
  )
  const soundProfile = useSoundProfile(id)
  const last = history.get(index)
  const previous = last?.voice === voice && last.speed === speed ? last : undefined
  const { lines } = script
  const order = practiceOrder(script)
  const lineNumber = (i: number) => sentenceNumber(script, i)
  const [checkedPodcast, setCheckedPodcast] = useState<PracticeScript>()
  const checkingPodcast = !!(
    course &&
    module?.kind === 'playlist' &&
    module.strategy === 'sentences' &&
    checkedPodcast !== script
  )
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
  // References only read the audio and ranges. A list change should keep
  // the current clip and any previously prepared clips ready for playback.
  const refs = useMemo(
    () => new References(lines, voice, speed, source),
    [lines, voice, speed, source?.metadata.ranges, source?.load],
  )
  const active = useRef(new AbortController())
  const mic = useRef<Recording | undefined>(undefined)
  const timeout = useRef<number | undefined>(undefined)
  const [writing, setWriting] = useState(false)
  const storing = writing || (inPractice && !restored) || checkingPodcast
  const busy = mode !== 'idle' || storing

  const [selectedWord, setSelectedWord] = useState<number>()
  const review = take?.pronunciation
  const words = review?.words
  // Lead with the existing grade recommendation. Otherwise open a possible
  // sound contrast, or simply preview the first scored word on a clean take.
  const contrastIndex = words?.findIndex((w) => w?.sounds?.some(differs)) ?? -1
  const preview = contrastIndex >= 0 ? contrastIndex : (words?.findIndex(Boolean) ?? -1)
  // During focused practice, keep the selected occurrence even when the
  // model suggests a different word. A missing word has no comparison.
  const defaultWord = target
    ? matchesTarget(target, words?.[target.word])
      ? target.word
      : undefined
    : (review?.focus ?? (preview < 0 ? undefined : preview))
  const wordIndex = selectedWord ?? defaultWord
  const word = wordIndex === undefined ? undefined : review?.words?.[wordIndex]
  const wordPair = wordIndex === undefined ? undefined : (take?.pairs?.[wordIndex] ?? undefined)
  const bookmark = source?.metadata.video
    ? {
        fraction: videoProgress,
        save: (fraction: number) => {
          const progress = fraction > 0 && fraction < 1 ? fraction : 0
          if (progress === videoProgress) return
          if (item) updateReview({ videoProgress: progress })
          else updateCurrent({ videoProgress: progress })
        },
      }
    : undefined
  const volumes = { take: takeVolume, reference: source?.metadata.video ? videoVolume : undefined }
  const comments = useCommentPlayer(videoVolume)
  const player = usePlayback(clip, take, volumes, busy, setError, wordPair, bookmark, comments)

  function listenToComments(clips: CommentClip[]) {
    if (busy || !course || !source || !clips.length) return
    // Save the reference position and cancel any pending word comparison.
    wordRequest.current++
    player.reset()
    void comments.play(clips, source.load, comments.clip ? comments.speed : speed)
  }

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
    keepRecording()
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
    if (!inPractice || restored) return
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
          ) {
            const cached = records.get(i)
            found.set(i, cached?.archiveId === row.archiveId ? cached : row)
          }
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
  }, [inPractice, restored, id, lines, history])

  // Do this before requesting a reference. A false line in a pause would
  // otherwise fail pitch extraction, including when resuming on that line.
  useEffect(() => {
    if (!checkingPodcast || !restored || !source) return
    const controller = new AbortController()
    const { signal } = controller
    const load = source.load
    async function inspect() {
      try {
        const media = await load()
        signal.throwIfAborted()
        const result = await inspectPodcast(script, media, signal, !!settings.transcription)
        if (signal.aborted || !result) return
        setPractice((current) => {
          const at = current.sessions.findIndex((s) => s.id === id && s.script === script)
          if (at < 0) return current
          const row = current.sessions[at]
          const repair = repairPodcast(row, result.transcript, result.gaps)
          if (!repair) return current
          const updated = current.sessions.slice()
          updated[at] = { ...row, ...repair }
          return { ...current, sessions: updated }
        })
      } catch {
        // The reference loader handles missing audio. Verification is optional.
      } finally {
        if (!signal.aborted) setCheckedPodcast(script)
      }
    }
    void inspect()
    return () => controller.abort()
  }, [checkingPodcast, restored, source, script, id, settings.transcription])

  useEffect(() => {
    if (!inPractice || !restored || checkingPodcast) return
    if (take) {
      setLoading(false)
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
  }, [inPractice, refs, index, reload, take, phrase, restored, checkingPodcast, item?.index])

  const nextIndex = item ? undefined : order[lineNumber(index)]
  useEffect(() => {
    if (
      inPractice &&
      restored &&
      !checkingPodcast &&
      clip &&
      nextIndex !== undefined &&
      !takes.has(nextIndex)
    )
      void refs.get(nextIndex).catch(() => {})
  }, [inPractice, restored, checkingPodcast, clip, nextIndex, takes, refs])

  useEffect(() => {
    const leave = () => {
      if (mic.current || mode === 'requesting') cancel()
      // Commit the last audio position before the browser freezes or discards the tab.
      else flushSync(player.pause)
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
      monitor.current?.cancel()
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

  function applySync() {
    const next = applyStoredPractice()
    soundProfile.reload()
    if (next === practice || !inPractice) return
    const view = selection(next, navigation)
    // Leave paused media, word selection and focus alone for unrelated changes.
    if (
      !view.inPractice ||
      view.session.id !== id ||
      view.session.script !== script ||
      view.index !== index ||
      view.voice !== voice ||
      view.speed !== speed ||
      view.target?.word !== target?.word ||
      view.session.history.get(view.index)?.archiveId !== last?.archiveId
    ) {
      prepareReference()
      setArchiveWarning('')
    } else if (view.videoProgress !== videoProgress) player.reset()
  }

  function updateCurrent(next: Partial<(typeof sessions)[number]>) {
    // Taking action on a lesson after another device opened a different one
    // makes it current again. Restoring a report or reviewing a star does not.
    const practiced =
      course && (next.index !== undefined || next.videoProgress !== undefined || next.history)
    const opened = practiced ? Date.now() : undefined
    setPractice((current) => ({
      ...current,
      sessions: current.sessions.map((s, i) => {
        if (i !== activeScript) return s
        const updated = { ...s, ...next }
        if (opened && updated.daily) updated.daily = { ...updated.daily, opened }
        return updated
      }),
    }))
  }

  function preferences(
    next: Partial<Pick<typeof practice, 'videoVolume' | 'takeVolume' | 'showWords' | 'speed'>>,
  ) {
    if (queue) updateReview(next)
    else if (daily)
      setPractice((current) => ({
        ...current,
        sessions: current.sessions.map((s) =>
          s.id === id && s.daily ? { ...s, daily: editLessonSettings(s.daily, next) } : s,
        ),
      }))
    else setPractice((current) => ({ ...current, ...next }))
  }

  function saveSettings(
    recording: RecordingPreferences,
    playback: Pick<typeof practice, 'videoVolume' | 'takeVolume' | 'showWords'>,
  ) {
    saveRecordingPreferences(recording)
    setRecordingPrefs(recording)
    if (
      playback.videoVolume !== videoVolume ||
      playback.takeVolume !== takeVolume ||
      playback.showWords !== showWords
    )
      preferences(playback)
  }

  function openCourse(sessionId: string, reviewIndex?: number) {
    const lesson = sessions.find((s) => s.id === sessionId)
    if (!lesson?.script.original?.course || busy) return
    prepareReference()
    setPractice((current) => ({
      ...current,
      sessions: current.sessions.map((s) =>
        s.id === sessionId
          ? {
              ...s,
              ...(reviewIndex !== undefined && reviewIndex !== s.index
                ? { index: reviewIndex, videoProgress: 0 }
                : {}),
              daily: {
                ...s.daily!,
                ...(reviewIndex !== undefined ? { review: true } : {}),
                opened: Date.now(),
              },
            }
          : s,
      ),
    }))
    navigate(lessonRoute(lesson))
  }

  // A bookmark or browser Back may open an older lesson directly. Only advance
  // that course's checkpoint on entry, never on an idle sync of the same lesson.
  useEffect(() => {
    if (module?.kind !== 'playlist' || !daily || !course) return
    const repair = module.strategy === 'sentences' && repairSentenceCuts(session)
    if (repair) updateCurrent(repair)
    else if (latestLesson(lessonsFor(sessions, module.id))?.id !== id)
      updateCurrent({ daily: { ...daily, opened: Date.now() } })
  }, [navigation.route, id])

  // A correction affects only this exercise. Other indices must stay stable
  // so bookmarks and recordings still refer to the same demonstration.
  function setLessonRemoved(kind: 'transcript' | 'exercise', target: number, removed: boolean) {
    if (!course || busy || !script.original) return
    const next = { ...course }
    if (kind === 'transcript') {
      const hidden = new Set(course.removedTranscript)
      if (removed) hidden.add(target)
      else hidden.delete(target)
      next.removedTranscript = hidden.size ? Array.from(hidden).sort((a, b) => a - b) : undefined
    } else {
      const exercise = course.exercises[target]
      if (!exercise || (removed && (order.length <= 1 || !order.includes(target)))) return
      if (removed) wordRequest.current++
      next.exercises = course.exercises.slice()
      next.exercises[target] = { ...exercise, removed: removed || undefined }
    }
    const updated = { ...script, original: { ...script.original, course: next } }
    setCheckedPodcast(updated)
    if (kind === 'exercise' && removed && target === index) {
      const at = order.indexOf(index)
      prepareReference()
      updateCurrent({ script: updated, index: order[at + 1] ?? order[at - 1], videoProgress: 0 })
    } else updateCurrent({ script: updated })
  }

  async function saveExercise(text: string, range: Span, exercise: Exercise, append: boolean) {
    if (!course || busy || !script.original) return
    const target = append ? lines.length : index
    const nextLines = lines.slice(),
      ranges = script.original.ranges.slice(),
      exercises = course.exercises.slice()
    nextLines[target] = text
    ranges[target] = range
    exercises[target] = exercise
    const nextHistory = new Map(history),
      nextRecords = new Map(records),
      nextWords = new Map(wordFavorites)
    const changed =
      !append && (text !== lines[index] || String(range) !== String(script.original.ranges[index]))
    if (changed) {
      if (nextHistory.has(target)) {
        setWriting(true)
        try {
          await eraseExercise(id, target)
        } finally {
          setWriting(false)
        }
        nextHistory.delete(target)
        nextRecords.delete(target)
      }
      if (text !== lines[index])
        for (const [key, w] of nextWords) if (w.index === target) nextWords.delete(key)
    }
    prepareReference()
    updateCurrent({
      index: target,
      videoProgress: 0,
      history: nextHistory,
      takes: nextRecords,
      wordFavorites: nextWords,
      script: {
        ...script,
        lines: nextLines,
        original: { ...script.original, ranges, course: { ...course, exercises } },
      },
    })
  }

  function change(next: { index?: number; speed?: number; voice?: string }) {
    prepareReference()
    if (queue) {
      updateReview({ voice: next.voice ?? queue.voice, speed: next.speed ?? queue.speed })
      return
    }
    if (next.index !== undefined && next.index !== index)
      updateCurrent({ index: next.index, videoProgress: 0 })
    // Leave progress intact, but never replay a take beside a different reference.
    if (next.voice || next.speed) {
      if (daily) {
        if (next.speed) preferences({ speed: next.speed })
        return
      }
      setPractice((current) => ({
        ...current,
        voice: source ? current.voice : (next.voice ?? current.voice),
        speed: next.speed ?? current.speed,
      }))
    }
  }

  function practiceFavorites(items: Favorite[], cursor = 0) {
    if (busy || !items[cursor]) return
    const { scriptIndex, index } = items[cursor]
    const saved = sessions[scriptIndex].history.get(index)
    prepareReference()
    const previous = savedReview
    const reviewingSameList = queue?.items === items
    const review = {
      items: items.map(({ scriptIndex, index, target }) => {
        const s = sessions[scriptIndex]
        const added = target
          ? s.wordFavorites.get(wordKey(index, target.word))?.added
          : s.favorites.get(index)
        return { id: s.id, index, target, added }
      }),
      cursor,
      opened: Date.now(),
      voice:
        settings.voices.find((v) => v.id === saved?.voice)?.id ?? previous?.voice ?? practice.voice,
      speed: saved?.speed ?? previous?.speed ?? practice.speed,
      takeVolume: previous?.takeVolume ?? practice.takeVolume,
      videoVolume: previous?.videoVolume ?? practice.videoVolume,
      showWords: previous?.showWords ?? practice.showWords,
      videoProgress: reviewingSameList && cursor === queue.cursor ? queue.videoProgress : 0,
    }
    setPractice((current) => ({ ...current, review }))
    navigate('favorites/review')
  }

  function resumeFavorites() {
    if (!savedReview || busy) return
    prepareReference()
    navigate('favorites/review')
  }

  function exitFavorites() {
    if (!queue || busy) return
    prepareReference()
    rememberView('favorites', 'favorites')
    navigate('studio')
  }

  function removeReviewItem() {
    if (!queue) return
    const remaining = queue.items.filter((entry) => entry !== item)
    if (remaining.length) practiceFavorites(remaining, Math.min(queue.cursor, remaining.length - 1))
    else exitFavorites()
  }

  function toggleFavorite(scriptIndex = activeScript, sentence = index) {
    if (busy) return
    const marked = new Map(sessions[scriptIndex].favorites)
    if (!marked.delete(sentence)) marked.set(sentence, Date.now())
    setPractice((current) => ({
      ...current,
      sessions: current.sessions.map((s, i) =>
        i === scriptIndex ? { ...s, favorites: marked } : s,
      ),
    }))
    if (queue && !target) removeReviewItem()
  }

  function toggleWordFavorite(mark: WordTarget, scriptIndex = activeScript, sentence = index) {
    if (busy) return
    const key = wordKey(sentence, mark.word)
    const marked = new Map(sessions[scriptIndex].wordFavorites)
    const removed = marked.delete(key)
    if (!removed)
      marked.set(key, { index: sentence, word: mark.word, text: mark.text, added: Date.now() })
    setPractice((current) => ({
      ...current,
      sessions: current.sessions.map((s, i) =>
        i === scriptIndex ? { ...s, wordFavorites: marked } : s,
      ),
    }))
    if (removed && target?.word === mark.word) removeReviewItem()
  }

  const position = queue?.cursor ?? lineNumber(index) - 1
  const length = queue?.items.length ?? order.length
  function step(offset: number) {
    const target = position + offset
    if (busy || target < 0 || target >= length) return
    if (queue) practiceFavorites(queue.items, target)
    else change({ index: order[target] })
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
        updateCurrent(editedSession(sessions[activeScript], custom))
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

  function reviewCoachLine(scriptId: string, line: number) {
    const idx = sessions.findIndex((s) => s.id === scriptId)
    const source = sessions[idx]
    if (busy || !source || !practiceHistory(source).has(line)) return
    if (source.script.original?.course) {
      openCourse(scriptId, line)
      return
    }
    prepareReference()
    setPractice((current) => ({
      ...current,
      activeScript: idx,
      sessions: current.sessions.map((s) =>
        s.id === scriptId ? { ...s, index: line, videoProgress: 0 } : s,
      ),
    }))
    navigate('studio')
  }

  async function startDrill(target: string, lines: string[]) {
    if (busy) return
    const date = new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
    const title = 'Drill · ' + (target ? target + ' · ' : '') + date
    if (await saveScript(title, lines, false)) {
      navigate('studio')
      window.scrollTo(0, 0)
    }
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
      if (original.course) {
        session.daily = lessonSettings(Date.now())
        navigate(lessonRoute(session))
      }
      setPractice((current) => ({
        ...current,
        sessions: [...current.sessions, session],
        activeScript: original.course ? current.activeScript : current.sessions.length,
      }))
    } else {
      const changed =
        JSON.stringify([script.lines, script.original?.ranges]) !==
        JSON.stringify([lines, original.ranges])
      if (changed) {
        if (!(await clearArchive(id))) throw new Error('Couldn’t update saved practice.')
        soundProfile.clearScript()
        updateCurrent(editedSession(sessions[activeScript], updated))
      } else updateCurrent({ script: updated })
    }
    prepareReference()
  }

  async function removeOriginal() {
    if (!source || !(await clearArchive(id, true))) return false
    prepareReference()
    soundProfile.clearScript()
    if (course) navigate(courseModule(course)!, true)
    setPractice((current) => ({
      ...current,
      sessions: current.sessions.filter((s) => s.id !== id),
      activeScript: course ? current.activeScript - Number(current.activeScript > activeScript) : 0,
    }))
    return true
  }

  async function clearHistory() {
    if (!(await clearArchive(id))) return
    prepareReference()
    soundProfile.clearScript()
    updateCurrent({ ...newSession(script, id), favorites, wordFavorites })
  }

  async function clearSession() {
    if (!(await clearArchive())) return
    prepareReference()
    soundProfile.clear()
    clearViewSettings()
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
          sparkSounds: settings.sparkSounds && recordingPrefs.sparkSounds ? true : undefined,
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
          profile: markOnset(buffer, result.profile),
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
          recordedAt: Date.now(),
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
          !target &&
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

  function keepRecording() {
    monitor.current?.cancel()
    monitor.current = undefined
    setStopStatus(undefined)
  }

  function finish(status?: StopStatus) {
    const recording = mic.current
    if (!recording) return
    // Claim the take once, before the worklet flush or any asynchronous checks.
    mic.current = undefined
    monitor.current?.cancel()
    monitor.current = undefined
    // Keep a completed check if Stop wins during its countdown. A resumed
    // phrase, discarded take or pending request has no decision to preserve.
    setStopStatus((last) => {
      if (status?.stopped && status.check) return status
      if (!status && last?.check) return { ...last, stopped: true, hint: 'Recording stopped' }
      return undefined
    })
    void analyze(recording.finish())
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
      const recording = await record(
        signal,
        (rms, time) => {
          if (signal.aborted || !mic.current) return
          setMeter({ rms, time })
          const status = monitor.current?.observe(rms, time, mic.current)
          if (time >= maxTime || status?.stopped) finish(status)
          else if (status) setStopStatus(status)
        },
        recordingPrefs.enabled && recordingPrefs.method === 'smart',
      )
      if (signal.aborted) {
        recording.cancel()
        return
      }
      mic.current = recording
      if (recordingPrefs.enabled) {
        monitor.current = new AutoStop(recordingPrefs, lines[index], !!settings.smartStop)
        setStopStatus({ hint: 'Waiting for speech' })
      }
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
    course,
    inPractice,
    guided: !!course && module?.kind === 'playlist' && module.strategy !== 'sentences',
    applySync,
    leave: prepareReference,
    studioSession: sessions[practice.activeScript],
    openCourse,
    reviewCourse: daily?.review === true,
    setReviewCourse: (review: boolean) => daily && updateCurrent({ daily: { ...daily, review } }),
    setLessonRemoved,
    saveExercise,
    queue,
    step,
    order,
    lineNumber,
    checkingPodcast,
    position,
    length,
    practiceFavorites,
    resumeFavorites,
    savedReview,
    exitFavorites,
    favoriteCount: count + wordCount,
    phraseCount: count,
    wordCount,
    target,
    wordFavorites,
    isWordFavorite: (position: number) => wordFavorites.has(wordKey(index, position)),
    toggleWordFavorite,
    favorites,
    toggleFavorite,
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
    defaultVoice: practice.voice,
    source,
    video: picture?.id === id ? picture.file : undefined,
    saveOriginal,
    removeOriginal,
    takeVolume,
    setTakeVolume: (takeVolume: number) => preferences({ takeVolume }),
    videoVolume,
    setVideoVolume: (videoVolume: number) => preferences({ videoVolume }),
    showWords,
    setShowWords: (showWords: boolean) => preferences({ showWords }),
    history: visibleHistory,
    clearHistory,
    soundProfile,
    activeScript,
    section,
    script,
    selectScript,
    saveScript,
    startDrill,
    reviewCoachLine,
    spark: settings.spark === true,
    sparkSounds: settings.sparkSounds === true,
    clearSession,
    lines,
    index,
    speed,
    voice,
    clip,
    take,
    takes,
    takesByRecency,
    ipaLines,
    mode,
    busy,
    storing,
    meter,
    player,
    comments,
    listenToComments,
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
    recordingPrefs,
    canTranscribe: !!settings.transcription,
    smartAvailable: !!settings.smartStop,
    saveSettings,
    stopStatus,
    keepRecording,
  }
}

export type Practice = ReturnType<typeof usePractice>
