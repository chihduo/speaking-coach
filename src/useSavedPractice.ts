import { useEffect, useRef, useState } from 'react'
import { same } from './same'
import type { Settings } from './session'
import {
  load,
  mergeLessonSettings,
  serialize,
  snapshot,
  storageKey,
  type PracticeState,
  type SavedSession,
  type Session,
} from './practiceStorage'
import { merge } from './syncState'

// A storage event may arrive after another tab also overwrote the shared
// sync checkpoint. Recover choices from the open page before load() fills
// missing fields with defaults or synchronize() reads the incomplete data.
function repairStoredLessons(previous: Session[]) {
  const raw = localStorage.getItem(storageKey)
  if (!raw) return
  const data: { sessions: SavedSession[] } = JSON.parse(raw)
  let changed = false
  for (const row of data.sessions) {
    if (!row?.original?.course) continue
    const known = previous.find((s) => s.id === row.id)?.daily
    if (!known) continue
    const daily = mergeLessonSettings(known, known, row.daily)
    if (!same(daily, row.daily)) {
      row.daily = daily
      changed = true
    }
  }
  if (changed) {
    localStorage.setItem(storageKey, JSON.stringify(data))
    window.dispatchEvent(new Event('coach-change'))
  }
}

// Keep decoded audio, loaded reports, and video URLs alive when an unrelated
// bookmark, progress or playback preference changes on another device.
function retainMedia(previous: Session[], incoming: Session[]) {
  const byId = new Map(previous.map((s) => [s.id, s]))
  for (const s of incoming) {
    const old = byId.get(s.id)
    if (!old) continue
    if (!same(old.script, s.script)) continue
    s.script = old.script
    if (same([...old.history], [...s.history])) {
      s.history = old.history
      s.takes = old.takes
      s.restored = old.restored
    } else {
      for (const [index, phrase] of old.takes)
        if (phrase.archiveId === s.history.get(index)?.archiveId) s.takes.set(index, phrase)
    }
  }
}

// A tab may have missed imports, retries or bookmarks while an editor
// or playback deferred sync. Apply only its own edits to the shared library.
function mergeTabChanges(
  settings: Settings,
  before: PracticeState,
  local: PracticeState,
  incoming: PracticeState,
) {
  const saved = serialize(local)
  const { practice } = merge(
    { practice: serialize(before), counts: null },
    { practice: saved, counts: null },
    { version: 0, data: { practice: serialize(incoming), counts: null } },
    // For concurrent edits to the same sentence, IndexedDB already holds
    // this writer's take. Never replace it with an older tab's pointer.
    { version: 0, keep: 'device' },
  )
  if (same(practice, saved)) return local
  const next = load(settings, JSON.stringify(practice))
  retainMedia(local.sessions, next.sessions)
  return next
}

export function useSavedPractice(settings: Settings) {
  const [practice, setPractice] = useState(() => load(settings))
  const [storageWarning, setStorageWarning] = useState('')
  const persisted = useRef<string | null | undefined>(undefined)

  function applyStoredPractice() {
    try {
      repairStoredLessons(practice.sessions)
    } catch {
      setStorageWarning('Couldn’t update your saved practice. Check this browser’s site storage.')
      return practice
    }
    const next = load(settings)
    retainMedia(practice.sessions, next.sessions)
    const value = snapshot(next, settings)
    if (value === persisted.current) return practice
    // The sync transaction already saved this revision. Applying it or
    // restoring reports must not publish it back to the server or other tabs.
    persisted.current = value
    setPractice(next)
    return next
  }

  useEffect(() => {
    try {
      const value = snapshot(practice, settings)
      if (value === persisted.current && !storageWarning) return
      const stored = localStorage.getItem(storageKey)
      if (value !== stored) {
        if (value && persisted.current !== undefined && stored !== persisted.current) {
          const before = load(settings, persisted.current)
          const updated = mergeTabChanges(settings, before, practice, load(settings, stored))
          if (updated !== practice) {
            setPractice(updated)
            return
          }
        }
        if (value === null) localStorage.removeItem(storageKey)
        else localStorage.setItem(storageKey, value)
        window.dispatchEvent(new Event('coach-change'))
      }
      persisted.current = value
      setStorageWarning('')
    } catch {
      setStorageWarning('Couldn’t update your saved practice. Check this browser’s site storage.')
    }
  }, [practice, settings])
  return { practice, setPractice, storageWarning, applyStoredPractice }
}
