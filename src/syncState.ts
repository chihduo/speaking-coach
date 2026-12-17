import { freshPractice, serialize, storageKey, type SavedSession } from './practiceStorage'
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
    sessions.push({ ...l, index: l.index === b.index ? r.index : l.index, history })
  }
  const practice = { ...local.practice, sessions }
  const update = <K extends Exclude<keyof typeof practice, 'sessions'>>(key: K) => {
    if (local.practice[key] === base.practice[key]) practice[key] = server.practice[key]
  }
  update('active')
  update('voice')
  update('speed')
  update('takeVolume')
  update('showWords')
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
