import { useEffect, useState } from 'react'
import { library, maxLines, type Original, type PracticeScript } from './scripts'
import type { Phrase } from './takeArchive'
import type { Scores, Settings, Summary } from './session'

export const speeds = [0.7, 0.8, 0.9, 1, 1.1, 1.2]
export const takeVolumes = [100, 125, 150, 200, 300, 400]
export const storageKey = 'speaking-coach.practice.v1'

export type LastAttempt = {
  archiveId?: string
  attempt: number
  voice: string
  speed: number
  summary: Summary
  scores?: Scores | null
  grades?: (number | null)[]
}

export function newSession(script: PracticeScript, id: string = script.kind) {
  return {
    id,
    script,
    index: 0,
    history: new Map<number, LastAttempt>(),
    takes: new Map<number, Phrase>(),
    restored: true,
  }
}
type Session = ReturnType<typeof newSession>

export function freshPractice({ voice, speed }: Settings) {
  return {
    sessions: library.map((script) => newSession(script)),
    activeScript: 0,
    voice,
    speed,
    takeVolume: 100,
    showWords: true,
  }
}
type PracticeState = ReturnType<typeof freshPractice>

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
        (!i || range[0] >= data.ranges[i - 1][1]),
    )
  )
}

export type SavedSession = {
  id: string
  index: number
  title?: string
  original?: Original
  lines?: string[]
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
    lines.every((line) => typeof line === 'string' && /[a-z0-9]/i.test(line) && line.length <= 240)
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
  if (validIndex(index, session.script.lines)) session.index = index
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

function load(settings: Settings) {
  const state = freshPractice(settings)
  try {
    const raw = localStorage.getItem(storageKey)
    if (!raw) return state
    const data = JSON.parse(raw)
    if (!Array.isArray(data?.sessions)) return state
    for (const session of data.sessions) if (session) restoreSession(state.sessions, session)
    const index = state.sessions.findIndex((s) => s.id === data.active)
    if (index >= 0) state.activeScript = index
    if (settings.voices.some((v) => v.id === data.voice)) state.voice = data.voice
    if (speeds.includes(data.speed)) state.speed = data.speed
    if (takeVolumes.includes(data.takeVolume)) state.takeVolume = data.takeVolume
    if (typeof data.showWords === 'boolean') state.showWords = data.showWords
  } catch {
    // The browser can block site storage or contain an unreadable previous entry.
    return freshPractice(settings)
  }
  return state
}

function save(state: PracticeState, settings: Settings) {
  const { sessions, activeScript, voice, speed, takeVolume, showWords } = state
  if (
    activeScript === 0 &&
    voice === settings.voice &&
    speed === settings.speed &&
    takeVolume === 100 &&
    showWords &&
    sessions.every(
      (s) => !s.script.original && s.script.kind !== 'custom' && !s.index && !s.history.size,
    )
  ) {
    localStorage.removeItem(storageKey)
    return
  }
  localStorage.setItem(storageKey, JSON.stringify(serialize(state)))
}

export function serialize(state: PracticeState) {
  const { sessions, activeScript, voice, speed, takeVolume, showWords } = state
  // Never serialize live takes, reference clips, pitch curves or audio buffers.
  const entries: SavedSession[] = sessions.map(({ id, index, history, script, takes }) => ({
    id,
    index,
    // If a retry exceeded quota the previous durable recording is still in IndexedDB.
    history: Array.from(history, ([i, last]) => [i, takes.get(i)?.temporary?.previous ?? last]),
    ...(script.kind === 'custom' || script.original
      ? { title: script.title, lines: script.lines, original: script.original }
      : {}),
  }))
  return {
    active: sessions[activeScript].id,
    voice,
    speed,
    takeVolume,
    showWords,
    sessions: entries,
  }
}

export function useSavedPractice(settings: Settings) {
  const [practice, setPractice] = useState(() => load(settings))
  const [storageWarning, setStorageWarning] = useState('')
  useEffect(() => {
    try {
      const previous = localStorage.getItem(storageKey)
      save(practice, settings)
      if (previous !== localStorage.getItem(storageKey))
        window.dispatchEvent(new Event('coach-change'))
      setStorageWarning('')
    } catch {
      setStorageWarning('Couldn’t update your saved practice. Check this browser’s site storage.')
    }
  }, [practice, settings])
  return { practice, setPractice, storageWarning }
}
