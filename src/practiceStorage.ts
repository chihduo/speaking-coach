import { library, maxLines, type Original, type PracticeScript } from './scripts'
import { maxTranscriptChars, practiceOrder } from './sentenceCuts'
import type { Phrase } from './takeArchive'
import type { Scores, Settings, Summary, WordTarget } from './session'

export const speeds = [0.7, 0.8, 0.9, 1, 1.1, 1.2]
export const volumeLevels = [100, 125, 150, 200, 300, 400]
export const storageKey = 'speaking-coach.practice.v1'

// Within a script, identify the occurrence, including repeated words.
export type WordBookmark = WordTarget & { index: number; added: number }
export const wordKey = (index: number, word: number) => index + ':' + word
export function wordMap(entries: WordBookmark[] = []) {
  return new Map(entries.map((entry) => [wordKey(entry.index, entry.word), entry]))
}
export function savedWords(words: Map<string, WordBookmark>) {
  return [...words.values()].sort((a, b) => a.index - b.index || a.word - b.word)
}

export type LastAttempt = {
  recordedAt?: number
  archiveId?: string
  attempt: number
  voice: string
  speed: number
  summary: Summary
  scores?: Scores | null
  grades?: (number | null)[]
}

export function lessonSettings(opened: number): LessonSettings {
  return { opened, speed: 1, takeVolume: 100, videoVolume: 100, showWords: true }
}

export function newSession(script: PracticeScript, id: string = script.kind) {
  return {
    id,
    script,
    index: script.original?.course ? (practiceOrder(script)[0] ?? 0) : 0,
    // Fraction of the selected video sentence, independent of playback speed.
    videoProgress: 0,
    // Keep the original field name for existing local and synced libraries.
    daily: script.original?.course ? lessonSettings(0) : undefined,
    // Keep the date a sentence was starred independently of its recordings.
    favorites: new Map<number, number>(),
    wordFavorites: wordMap(),
    history: new Map<number, LastAttempt>(),
    takes: new Map<number, Phrase>(),
    restored: true,
  }
}
export type LessonSettings = {
  opened: number
  review?: boolean
  speed: number
  takeVolume: number
  videoVolume: number
  takeVolumeRevision?: number
  videoVolumeRevision?: number
  showWords: boolean
}

const lessonVolumes = ['takeVolume', 'videoVolume'] as const

// Only a change to a volume control advances its revision. Reopening a
// lesson, making a recording and rebuilding defaults do not count as edits.
export function editLessonSettings(current: LessonSettings, changes: Partial<LessonSettings>) {
  const next = { ...current, ...changes }
  for (const key of lessonVolumes) {
    const revision = `${key}Revision` as const
    if (next[key] !== current[key]) next[revision] = (current[revision] ?? 0) + 1
  }
  return next
}

// A legacy writer can omit the entire block or replace it with fresh
// defaults. Keep newer choices, including an intentional return to 100%.
export function mergeLessonSettings(
  base?: LessonSettings,
  local?: LessonSettings,
  incoming?: LessonSettings,
) {
  if (!local && !incoming) return base
  const before = base ?? lessonSettings(0)
  const next = { ...before, ...incoming }
  if (local)
    for (const key of Object.keys(local) as (keyof LessonSettings)[]) {
      if (incoming?.[key] === undefined || local[key] !== before[key])
        Object.assign(next, { [key]: local[key] })
    }
  for (const key of lessonVolumes) {
    const revision = `${key}Revision` as const
    const newest = Math.max(
      before[revision] ?? 0,
      local?.[revision] ?? 0,
      incoming?.[revision] ?? 0,
    )
    if (!newest) continue
    if (local?.[revision] === newest && local[key] !== before[key]) next[key] = local[key]
    else if (incoming?.[revision] === newest && incoming[key] !== undefined)
      next[key] = incoming[key]
    else if (local?.[revision] === newest) next[key] = local[key]
    else next[key] = before[key]
    next[revision] = newest
  }
  next.opened = Math.max(before.opened, local?.opened ?? 0, incoming?.opened ?? 0)
  return next
}
export type Session = ReturnType<typeof newSession>

// Queue order is significant (including shuffled reviews). IDs survive imports,
// sync and deletion of unrelated scripts. The star date follows sentence edits.
type ReviewItem = { id: string; index: number; target?: WordTarget; added?: number }
export type ReviewQueue = Omit<LessonSettings, 'review'> & {
  items: ReviewItem[]
  cursor: number
  voice: string
  videoProgress: number
}

export function resolveReview(saved: ReviewQueue | undefined, sessions: Session[]) {
  if (
    !saved ||
    !Array.isArray(saved.items) ||
    !Number.isInteger(saved.cursor) ||
    !saved.items[saved.cursor] ||
    !Number.isSafeInteger(saved.opened) ||
    !speeds.includes(saved.speed) ||
    !volumeLevels.includes(saved.takeVolume) ||
    !volumeLevels.includes(saved.videoVolume) ||
    typeof saved.showWords !== 'boolean'
  )
    return
  const byId = new Map(sessions.map((s) => [s.id, s]))
  const items: ReviewItem[] = []
  let cursor = 0
  for (const [i, entry] of saved.items.entries()) {
    const s = byId.get(entry?.id)
    if (!s) continue
    const { target, added } = entry
    let index = entry.index
    if (target !== undefined) {
      if (!Number.isInteger(target?.word) || target.word < 0 || typeof target.text !== 'string')
        continue
      if (added !== undefined) {
        const mark = s.wordFavorites.get(wordKey(index, target.word))
        if (mark?.added !== added || mark.text !== target.text) {
          const moved = Array.from(s.wordFavorites.values()).find(
            (w) => w.added === added && w.word === target.word && w.text === target.text,
          )
          if (!moved) continue
          index = moved.index
        }
      } else if (!s.history.has(index)) continue // Suggested word, without a star.
    } else if (!added || s.favorites.get(index) !== added) {
      const moved = Array.from(s.favorites).find(([, date]) => date === added)
      if (!moved) continue
      index = moved[0]
    }
    if (!validIndex(index, s.script.lines)) continue
    if (i < saved.cursor) cursor++
    items.push({ id: s.id, index, target, added })
  }
  if (!items.length) return
  cursor = Math.min(cursor, items.length - 1)
  const old = saved.items[saved.cursor]
  const current = items[cursor]
  const same =
    current.id === old.id &&
    current.index === old.index &&
    current.target?.word === old.target?.word
  const videoProgress =
    same &&
    Number.isFinite(saved.videoProgress) &&
    saved.videoProgress > 0 &&
    saved.videoProgress < 1
      ? saved.videoProgress
      : 0
  return { ...saved, items, cursor, videoProgress }
}

// After editing, follow each unchanged sentence to its new position.
// Repeated lines are matched by their occurrence in the script.
export function editedSession(previous: Session, script: PracticeScript) {
  const next = newSession(script, previous.id)
  const positions = new Map<string, number[]>()
  script.lines.forEach((line, i) => {
    if (!positions.has(line)) positions.set(line, [])
    positions.get(line)!.push(i)
  })
  const moved = previous.script.lines.map((line, i) => {
    const index = positions.get(line)?.shift()
    const date = previous.favorites.get(i)
    if (index !== undefined && date) next.favorites.set(index, date)
    return index
  })
  for (const entry of previous.wordFavorites.values()) {
    const index = moved[entry.index]
    if (index !== undefined) next.wordFavorites.set(wordKey(index, entry.word), { ...entry, index })
  }
  return next
}

export function freshPractice({ voice, speed }: Settings) {
  return {
    sessions: library.map((script) => newSession(script)),
    activeScript: 0,
    review: undefined as ReviewQueue | undefined,
    voice,
    speed,
    takeVolume: 100,
    videoVolume: 100,
    showWords: true,
  }
}
export type PracticeState = ReturnType<typeof freshPractice>

type Volumes = Pick<LessonSettings, 'takeVolume' | 'videoVolume'>

// A missing volume is not a request to reset it. Compare the two controls
// separately so a change to one doesn't replace a newer value for the other.
export function mergeVolumes(base?: Volumes, local?: Volumes, incoming?: Volumes): Volumes {
  function level(key: keyof Volumes) {
    const before = base?.[key] ?? 100
    const here = local?.[key] ?? before
    return here !== before ? here : (incoming?.[key] ?? before)
  }
  return { takeVolume: level('takeVolume'), videoVolume: level('videoVolume') }
}

function validIndex(value: number, lines: string[]) {
  return Number.isInteger(value) && value >= 0 && value < lines.length
}

function validAttempt(item: LastAttempt) {
  const inRange = (value: number, min: number, max: number) =>
    Number.isFinite(value) && value >= min && value <= max
  const s = item?.summary
  return (
    s &&
    Number.isSafeInteger(item.attempt) &&
    item.attempt > 0 &&
    (item.archiveId === undefined || typeof item.archiveId === 'string') &&
    typeof item.voice === 'string' &&
    speeds.includes(item.speed) &&
    inRange(s.duration, 0, 120) &&
    s.duration > 0 &&
    inRange(s.pause, 0, 120) &&
    inRange(s.spread, 0, 48) &&
    (s.ending === null || inRange(s.ending, -48, 48)) &&
    (item.scores == null ||
      (typeof item.scores === 'object' &&
        Object.entries(item.scores).every(([k, v]) =>
          inRange(v, 0, k === 'completeness' ? 100 : 10),
        ))) &&
    (item.grades === undefined ||
      (Array.isArray(item.grades) &&
        item.grades.every((value) => value === null || inRange(value, 0, 10))))
  )
}

function validOriginal(data: Original | undefined, count: number): data is Original {
  return (
    !!data &&
    typeof data.video === 'boolean' &&
    Number.isFinite(data.duration) &&
    data.duration > 0 &&
    Array.isArray(data.ranges) &&
    data.ranges.length === count &&
    data.ranges.every(
      (range, i) =>
        Array.isArray(range) &&
        range.length === 2 &&
        range.every(Number.isFinite) &&
        range[0] >= 0 &&
        range[1] <= data.duration &&
        range[1] > range[0] &&
        range[1] - range[0] <= 45 &&
        (!!data.course || !i || range[0] >= data.ranges[i - 1][1]),
    ) &&
    (!data.course ||
      ((!data.course.moduleId || typeof data.course.moduleId === 'string') &&
        !!data.youtube &&
        /^[\w-]{11}$/.test(data.youtube.id) &&
        Array.isArray(data.course.chapters) &&
        data.course.chapters.length > 0 &&
        data.course.chapters.every(
          (c) => typeof c?.title === 'string' && Number.isFinite(c.start),
        ) &&
        Array.isArray(data.course.exercises) &&
        data.course.exercises.length === count &&
        (data.course.removedTranscript === undefined ||
          (Array.isArray(data.course.removedTranscript) &&
            data.course.removedTranscript.every((i) => Number.isSafeInteger(i) && i >= 0))) &&
        data.course.exercises.some((e) => e && !e.removed && e.status !== 'omitted') &&
        data.course.exercises.every(
          (e) =>
            typeof e?.group === 'string' &&
            (e.removed === undefined || typeof e.removed === 'boolean') &&
            Number.isInteger(e.chapter) &&
            !!data.course!.chapters[e.chapter] &&
            Array.isArray(e.examples) &&
            e.examples.every(
              (r) =>
                Array.isArray(r) &&
                r.length === 2 &&
                r.every(Number.isFinite) &&
                r[0] >= 0 &&
                r[1] > r[0] &&
                r[1] <= data.duration,
            ),
        )))
  )
}

export type SavedSession = {
  id: string
  index: number
  videoProgress?: number
  daily?: LessonSettings
  title?: string
  original?: Original
  lines?: string[]
  favorites?: [number, number][]
  wordFavorites?: WordBookmark[]
  history: [number, LastAttempt][]
}

function restoreSession(sessions: Session[], saved: SavedSession) {
  const { id, index, title, lines, history } = saved
  let session = sessions.find((entry) => entry.id === id)
  if (
    !session &&
    typeof id === 'string' &&
    (id.startsWith('custom-') || id.startsWith('original-')) &&
    typeof title === 'string' &&
    title.length > 0 &&
    title.length <= 80 &&
    Array.isArray(lines) &&
    lines.length > 0 &&
    (id.startsWith('original-') || lines.length <= maxLines) &&
    lines.every(
      (line) =>
        typeof line === 'string' &&
        /[a-z0-9]/i.test(line) &&
        line.length <= (id.startsWith('original-') ? maxTranscriptChars : 240),
    )
  ) {
    if (id.startsWith('original-')) {
      if (!validOriginal(saved.original, lines.length)) return
      session = newSession(
        { kind: 'original', original: saved.original, title, lines, sections: [] },
        id,
      )
    } else session = newSession({ kind: 'custom', title, lines, sections: [] }, id)
    sessions.push(session)
  }
  if (!session) return
  if (session.daily && saved.daily) {
    const d = { ...session.daily, ...saved.daily }
    if (
      Number.isSafeInteger(d.opened) &&
      speeds.includes(d.speed) &&
      volumeLevels.includes(d.videoVolume) &&
      volumeLevels.includes(d.takeVolume) &&
      typeof d.showWords === 'boolean'
    )
      session.daily = d
  }
  if (
    validIndex(index, session.script.lines) &&
    (!session.script.original?.course || practiceOrder(session.script).includes(index))
  ) {
    session.index = index
    const progress = saved.videoProgress
    if (
      session.script.original?.video &&
      typeof progress === 'number' &&
      progress > 0 &&
      progress < 1
    )
      session.videoProgress = progress
  }
  if (Array.isArray(saved.favorites)) {
    for (const pair of saved.favorites) {
      if (!Array.isArray(pair)) continue
      const [i, added] = pair
      if (validIndex(i, session.script.lines) && Number.isSafeInteger(added) && added > 0)
        session.favorites.set(i, added)
    }
  }
  if (Array.isArray(saved.wordFavorites)) {
    for (const entry of saved.wordFavorites) {
      if (!entry || !validIndex(entry.index, session.script.lines)) continue
      const { index, word, text, added } = entry
      if (
        Number.isSafeInteger(word) &&
        word >= 0 &&
        word < 512 &&
        typeof text === 'string' &&
        text.trim() &&
        text.length <= 240 &&
        Number.isSafeInteger(added) &&
        added > 0
      ) {
        session.wordFavorites.set(wordKey(index, word), { index, word, text, added })
      }
    }
  }
  if (!Array.isArray(history)) return
  for (const pair of history) {
    if (!Array.isArray(pair)) continue
    const [i, last] = pair
    if (validIndex(i, session.script.lines) && validAttempt(last)) {
      session.history.set(i, last)
      if (last.archiveId) session.restored = false
    }
  }
}

export function load(settings: Settings, saved?: string | null) {
  const state = freshPractice(settings)
  try {
    const raw = saved === undefined ? localStorage.getItem(storageKey) : saved
    if (!raw) return state
    const data = JSON.parse(raw)
    if (!Array.isArray(data?.sessions)) return state
    for (const session of data.sessions) if (session) restoreSession(state.sessions, session)
    const index = state.sessions.findIndex(
      (s) => s.id === data.active && !s.script.original?.course,
    )
    if (index >= 0) state.activeScript = index
    if (data.review && settings.voices.some((v) => v.id === data.review.voice))
      state.review = resolveReview(data.review, state.sessions)
    if (settings.voices.some((v) => v.id === data.voice)) state.voice = data.voice
    if (speeds.includes(data.speed)) state.speed = data.speed
    if (volumeLevels.includes(data.takeVolume)) state.takeVolume = data.takeVolume
    if (volumeLevels.includes(data.videoVolume)) state.videoVolume = data.videoVolume
    if (typeof data.showWords === 'boolean') state.showWords = data.showWords
  } catch {
    // The browser can block site storage or contain an unreadable previous entry.
    return freshPractice(settings)
  }
  return state
}

export function snapshot(state: PracticeState, settings: Settings) {
  const { sessions, activeScript, voice, speed, takeVolume, videoVolume, showWords } = state
  if (
    activeScript === 0 &&
    voice === settings.voice &&
    speed === settings.speed &&
    takeVolume === 100 &&
    videoVolume === 100 &&
    showWords &&
    sessions.every(
      (s) =>
        !s.script.original &&
        s.script.kind !== 'custom' &&
        !s.index &&
        !s.history.size &&
        !s.favorites.size &&
        !s.wordFavorites.size,
    )
  )
    return null
  return JSON.stringify(serialize(state))
}

export function serialize(state: PracticeState) {
  const { sessions, activeScript, voice, speed, takeVolume, videoVolume, showWords } = state
  const review = resolveReview(state.review, sessions)
  // Never serialize live takes, reference clips, pitch curves or audio buffers.
  const entries: SavedSession[] = sessions.map(
    ({ id, index, history, script, takes, videoProgress, favorites, wordFavorites, daily }) => ({
      id,
      index,
      // If a retry exceeded quota the previous durable recording is still in IndexedDB.
      history: Array.from(history, ([i, last]) => [i, takes.get(i)?.temporary?.previous ?? last]),
      ...(script.kind === 'custom' || script.original
        ? { title: script.title, lines: script.lines, original: script.original }
        : {}),
      ...(videoProgress ? { videoProgress } : {}),
      ...(daily ? { daily } : {}),
      ...(favorites.size ? { favorites: Array.from(favorites).sort(([a], [b]) => a - b) } : {}),
      ...(wordFavorites.size ? { wordFavorites: savedWords(wordFavorites) } : {}),
    }),
  )
  return {
    active: sessions[activeScript].id,
    voice,
    speed,
    takeVolume,
    videoVolume,
    showWords,
    ...(review ? { review } : {}),
    sessions: entries,
  }
}
