import { useEffect, useMemo, useState } from 'react'
import type { Pronunciation } from './session'

// A pair may occur several times in a single take. Count that as one observation
// of a pattern, while retaining the number of individual sounds for context.
type Pair = { expected: string; detected: string; count: number; takes: number }
type Counts = { takes: number; pairs: Pair[] }
const storageKey = 'speaking-coach.sound-counts.v1'
const empty: Counts = { takes: 0, pairs: [] }

function loadCounts(): Counts | null {
  try {
    const raw = localStorage.getItem(storageKey)
    if (!raw) return null
    const counts = JSON.parse(raw)
    if (!Number.isSafeInteger(counts.takes) || counts.takes < 0 || !Array.isArray(counts.pairs))
      return null
    const pairs: Pair[] = []
    for (const { expected, detected, count, takes } of counts.pairs) {
      if (
        typeof expected !== 'string' ||
        typeof detected !== 'string' ||
        !Number.isSafeInteger(count) ||
        !Number.isSafeInteger(takes) ||
        takes < 1 ||
        takes > count ||
        takes > counts.takes
      )
        return null
      pairs.push({ expected, detected, count, takes })
    }
    return { takes: counts.takes, pairs }
  } catch {
    return null
  }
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

export function useSoundProfile() {
  const [profile, setProfile] = useState(() => {
    const stored = loadCounts()
    return { counts: stored ?? empty, saving: stored !== null }
  })
  const [warning, setWarning] = useState('')
  const { counts, saving } = profile
  const summary = useMemo(() => summarize(counts), [counts])

  useEffect(() => {
    function sync(event: StorageEvent) {
      if (event.key && event.key !== storageKey) return
      const stored = loadCounts()
      setProfile((p) => (p.saving ? { counts: stored ?? empty, saving: !!stored } : p))
    }
    window.addEventListener('storage', sync)
    return () => window.removeEventListener('storage', sync)
  }, [])

  function update(next: Counts, remember: boolean) {
    setWarning('')
    try {
      if (remember) localStorage.setItem(storageKey, JSON.stringify(next))
      else if (saving) localStorage.removeItem(storageKey)
    } catch {
      setWarning(
        remember
          ? 'Could not save these counts. They are available in this tab.'
          : 'Could not erase saved counts. Check your browser’s site storage.',
      )
      setProfile({ counts: next, saving })
      return
    }
    setProfile({ counts: next, saving: remember })
  }

  function add(review?: Pronunciation) {
    if (review?.status !== 'ready') return
    const sounds = review.words?.flatMap((w) => w?.sounds ?? []).filter((s) => s.detected != null)
    if (!sounds?.length) return
    // Read again after analysis in case another practice tab updated saved counts.
    const stored = saving ? loadCounts() : null
    const base = saving ? (stored ?? empty) : counts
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
    update({ takes: base.takes + 1, pairs }, !!stored)
  }

  return {
    ...summary,
    saving,
    warning,
    add,
    remember: (enabled: boolean) => update(counts, enabled),
    clear: () => update(empty, false),
  }
}
export type SoundProfile = ReturnType<typeof useSoundProfile>
