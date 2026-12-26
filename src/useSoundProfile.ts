import { useEffect, useMemo, useState } from 'react'
import type { Pronunciation } from './session'

// A pair may occur several times in a single take. Count that as one observation
// of a pattern, while retaining the number of individual sounds for context.
type Pair = { expected: string; detected: string; count: number; takes: number }
type Counts = { takes: number; pairs: Pair[] }
export type Profiles = Record<string, Counts>
export const storageKey = 'speaking-coach.sound-counts.v2'
export const oldKey = 'speaking-coach.sound-counts.v1'
const empty: Counts = { takes: 0, pairs: [] }

function validCounts(counts: Counts) {
  return (
    Number.isSafeInteger(counts?.takes) &&
    counts.takes >= 0 &&
    Array.isArray(counts.pairs) &&
    counts.pairs.every(
      ({ expected, detected, count, takes }) =>
        typeof expected === 'string' &&
        typeof detected === 'string' &&
        Number.isSafeInteger(count) &&
        Number.isSafeInteger(takes) &&
        takes >= 1 &&
        takes <= count &&
        takes <= counts.takes,
    )
  )
}

export function loadCounts(): Profiles | null {
  try {
    const raw = localStorage.getItem(storageKey)
    if (raw) {
      const profiles: Profiles = JSON.parse(raw)
      return profiles &&
        typeof profiles === 'object' &&
        !Array.isArray(profiles) &&
        Object.values(profiles).every(validCounts)
        ? profiles
        : null
    }
    // Counts saved by earlier releases have no script ID. They stay in the
    // overall profile and can be removed through Clear session.
    const old = localStorage.getItem(oldKey)
    const counts = old ? JSON.parse(old) : null
    return counts && validCounts(counts) ? { earlier: counts } : null
  } catch {
    return null
  }
}

function combine(profiles: Profiles) {
  const combined: Counts = { takes: 0, pairs: [] }
  for (const counts of Object.values(profiles)) {
    combined.takes += counts.takes
    for (const pair of counts.pairs) {
      const current = combined.pairs.find(
        (p) => p.expected === pair.expected && p.detected === pair.detected,
      )
      if (!current) combined.pairs.push({ ...pair })
      else {
        current.takes += pair.takes
        current.count += pair.count
      }
    }
  }
  return combined
}

// Independent new takes contribute the sum of both devices' increments.
// Check that neither side reset counts before subtracting their shared history.
export function mergeCounts(before: Counts = empty, left?: Counts, right?: Counts) {
  if (!left || !right || left.takes <= before.takes || right.takes <= before.takes) return
  const result = combine({ left, right })
  result.takes -= before.takes
  for (const pair of before.pairs) {
    const find = (counts: Counts) =>
      counts.pairs.find((p) => p.expected === pair.expected && p.detected === pair.detected)
    const l = find(left),
      r = find(right),
      total = find(result)
    if (
      !l ||
      !r ||
      !total ||
      Math.min(l.count, r.count) < pair.count ||
      Math.min(l.takes, r.takes) < pair.takes
    )
      return
    total.count -= pair.count
    total.takes -= pair.takes
  }
  return result
}

function summarize({ takes, pairs }: Counts) {
  const patterns = pairs
    .filter((pair) => pair.expected !== pair.detected && pair.takes >= 2)
    .map((pair) => ({
      ...pair,
      total: pairs.reduce(
        (n, other) => (other.expected === pair.expected ? n + other.count : n),
        0,
      ),
    }))
    .sort((a, b) => b.takes - a.takes || b.count / b.total - a.count / a.total)
  return {
    takes,
    patterns,
    total: pairs.reduce((n, pair) => n + pair.count, 0),
    matched: pairs.reduce((n, pair) => n + (pair.expected === pair.detected ? pair.count : 0), 0),
  }
}

export function useSoundProfile(scriptId: string) {
  const [profile, setProfile] = useState(() => {
    const stored = loadCounts()
    return { profiles: stored ?? {}, saving: stored !== null }
  })
  const [warning, setWarning] = useState('')
  const { profiles, saving } = profile
  const summary = useMemo(() => summarize(combine(profiles)), [profiles])

  function reload() {
    const stored = loadCounts()
    // Preserve this tab's temporary counts when remembering is off.
    setProfile((p) => (stored || p.saving ? { profiles: stored ?? {}, saving: !!stored } : p))
  }

  useEffect(() => {
    function sync(event: StorageEvent) {
      if (event.key && event.key !== storageKey && event.key !== oldKey) return
      reload()
    }
    window.addEventListener('storage', sync)
    return () => window.removeEventListener('storage', sync)
  }, [])

  function update(next: Profiles, remember: boolean) {
    setWarning('')
    try {
      if (remember) localStorage.setItem(storageKey, JSON.stringify(next))
      else if (saving) localStorage.removeItem(storageKey)
      if (saving || remember) {
        localStorage.removeItem(oldKey)
        window.dispatchEvent(new Event('coach-change'))
      }
    } catch {
      setWarning(
        remember
          ? 'Could not save these counts. They are available in this tab.'
          : 'Could not erase saved counts. Check your browser’s site storage.',
      )
      setProfile({ profiles: next, saving })
      return
    }
    setProfile({ profiles: next, saving: remember })
  }

  function add(review?: Pronunciation) {
    if (review?.status !== 'ready') return
    const sounds = review.words?.flatMap((w) => w?.sounds ?? []).filter((s) => s.detected != null)
    if (!sounds?.length) return
    // Read again after analysis in case another practice tab updated saved counts.
    const stored = saving ? loadCounts() : null
    const current = saving ? (stored ?? {}) : profiles
    const base = current[scriptId] ?? empty
    const pairs = base.pairs.map((pair) => ({ ...pair }))
    const seen = new Set<Pair>()
    for (const { expected, detected } of sounds) {
      if (!detected) continue
      let pair = pairs.find((p) => p.expected === expected && p.detected === detected)
      if (!pair) {
        pair = { expected, detected, count: 0, takes: 0 }
        pairs.push(pair)
      }
      pair.count++
      if (!seen.has(pair)) pair.takes++
      seen.add(pair)
    }
    const next = { ...current, [scriptId]: { takes: base.takes + 1, pairs } }
    update(next, !!stored)
    return summarize(combine(next))
  }

  function clearScript() {
    const stored = saving ? loadCounts() : null
    const remaining = { ...(saving ? stored : profiles) }
    delete remaining[scriptId]
    update(remaining, !!stored)
  }

  return {
    ...summary,
    saving,
    warning,
    reload,
    add,
    remember: (enabled: boolean) => update(profiles, enabled),
    clearScript,
    clear: () => update({}, false),
  }
}
export type SoundProfile = ReturnType<typeof useSoundProfile>
