import {
  freshPractice,
  serialize,
  storageKey,
  wordMap,
  savedWords,
  type SavedSession,
  type LessonSettings,
} from './practiceStorage'
import type { Settings } from './session'
import {
  loadCounts,
  mergeCounts,
  oldKey,
  storageKey as countsKey,
  type Profiles,
} from './useSoundProfile'

export type Library = { practice: ReturnType<typeof serialize>; counts: Profiles | null }
export type Revision = { version: number; data: Library }
export type Choice = { version: number; keep: 'device' | 'server' }

export class Conflict extends Error {
  constructor(
    public version: number,
    message: string,
  ) {
    super(message)
  }
}

export function same(a: unknown, b: unknown) {
  return JSON.stringify(a) === JSON.stringify(b)
}

export function blank(settings: Settings): Library {
  return { practice: serialize(freshPractice(settings)), counts: null }
}

export function localLibrary(settings: Settings): Library {
  const saved = localStorage.getItem(storageKey)
  return { practice: saved ? JSON.parse(saved) : blank(settings).practice, counts: loadCounts() }
}

export function installLibrary({ practice, counts }: Library) {
  localStorage.setItem(storageKey, JSON.stringify(practice))
  if (counts) localStorage.setItem(countsKey, JSON.stringify(counts))
  else localStorage.removeItem(countsKey)
  localStorage.removeItem(oldKey)
}

function scripts(data: Library) {
  return new Map(data.practice.sessions.map((s) => [s.id, s]))
}

// Resolve bookmarks independently of practice. Unstarring on one device
// survives a retry on another. For two new stars, keep the newer date.
function mergeBookmarks<K, V>(
  before: Map<K, V>,
  left: Map<K, V>,
  right: Map<K, V>,
  date: (value: V) => number,
) {
  const merged = new Map<K, V>()
  for (const index of new Set([...left.keys(), ...right.keys()])) {
    const a = left.get(index),
      b = right.get(index),
      old = before.get(index)
    const entry = same(a, old)
      ? b
      : same(b, old)
        ? a
        : a && b
          ? date(a) > date(b)
            ? a
            : b
          : (a ?? b)
    if (entry) merged.set(index, entry)
  }
  return merged
}

// A new last-opened time or review filter on one device can coincide with
// a playback change on another. Merge each setting independently.
function mergeLessonSettings(
  base?: LessonSettings,
  local?: LessonSettings,
  remote?: LessonSettings,
) {
  if (!base || !local || !remote) return same(local, base) ? remote : local
  const result = { ...remote }
  for (const key of Object.keys(local) as (keyof LessonSettings)[]) {
    if (local[key] !== base[key]) Object.assign(result, { [key]: local[key] })
  }
  result.opened = Math.max(local.opened, remote.opened)
  return result
}

// Compare each side with the last revision this browser actually installed.
// Changing a transcript invalidates all of its previous sentence numbers.
export function merge(base: Library, local: Library, remote: Revision, choice?: Choice): Library {
  const { data: server, version } = remote
  if (same(local, base) || same(server, local)) return server
  if (same(server, base)) return local

  function resolve<T>(before: T, here: T, there: T, problem: string): T {
    if (same(here, before) || same(here, there)) return there
    if (same(there, before)) return here
    if (choice?.version !== version) throw new Conflict(version, problem)
    return choice.keep === 'device' ? here : there
  }
  const original = scripts(base),
    device = scripts(local),
    other = scripts(server)
  const sessions: SavedSession[] = []
  const independent = new Set<string>()
  const layout = (s: SavedSession) => [s.title, s.lines, s.original]
  for (const id of new Set([...device.keys(), ...other.keys()])) {
    const b = original.get(id),
      l = device.get(id),
      r = other.get(id)
    const title = l?.title || r?.title || id
    if (!b || !l || !r || !same(layout(l), layout(b)) || !same(layout(r), layout(b))) {
      const row = resolve(b, l, r, 'Both devices changed “' + title + '” or one removed it.')
      if (row) sessions.push(row)
      continue
    }
    const previous = new Map(b.history),
      left = new Map(l.history),
      right = new Map(r.history)
    const history: SavedSession['history'] = []
    let bothChanged = false
    for (const i of new Set([...previous.keys(), ...left.keys(), ...right.keys()])) {
      if (!same(previous.get(i), left.get(i)) && !same(previous.get(i), right.get(i)))
        bothChanged = true
      const take = resolve(
        previous.get(i),
        left.get(i),
        right.get(i),
        'Both devices changed sentence ' + (i + 1) + ' in “' + title + '”.',
      )
      if (take) history.push([i, take])
    }
    if (!bothChanged && !same(l.history, b.history) && !same(r.history, b.history))
      independent.add(id)
    // Keep the offset together with the sentence it belongs to.
    const position = l.index === b.index && l.videoProgress === b.videoProgress ? r : l
    const favorites = mergeBookmarks(
      new Map(b.favorites),
      new Map(l.favorites),
      new Map(r.favorites),
      (date) => date,
    )
    const words = mergeBookmarks(
      wordMap(b.wordFavorites),
      wordMap(l.wordFavorites),
      wordMap(r.wordFavorites),
      (entry) => entry.added,
    )
    sessions.push({
      ...l,
      index: position.index,
      videoProgress: position.videoProgress,
      daily: mergeLessonSettings(b.daily, l.daily, r.daily),
      history,
      favorites: favorites.size ? [...favorites].sort(([a], [b]) => a - b) : undefined,
      wordFavorites: words.size ? savedWords(words) : undefined,
    })
  }
  const practice = { ...local.practice, sessions }
  const update = <K extends Exclude<keyof typeof practice, 'sessions'>>(key: K) => {
    if (local.practice[key] === base.practice[key]) practice[key] = server.practice[key]
  }
  update('active')
  update('voice')
  update('speed')
  update('takeVolume')
  update('videoVolume')
  update('showWords')
  if (same(local.practice.review, base.practice.review)) practice.review = server.practice.review
  if (!sessions.some((s) => s.id === practice.active)) practice.active = sessions[0].id

  let counts: Profiles | null
  if (local.counts && server.counts) {
    counts = {}
    for (const id of new Set([...Object.keys(local.counts), ...Object.keys(server.counts)])) {
      const combined = independent.has(id)
        ? mergeCounts(base.counts?.[id], local.counts[id], server.counts[id])
        : undefined
      const value =
        combined ??
        resolve(
          base.counts?.[id],
          local.counts[id],
          server.counts[id],
          'Saved sound counts changed on both devices for the same script.',
        )
      if (value) counts[id] = value
    }
  } else
    counts = resolve(
      base.counts,
      local.counts,
      server.counts,
      'Saved sound counts changed on both devices.',
    )
  return { practice, counts }
}
