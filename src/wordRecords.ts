import { practiceHistory } from './sentenceCuts'
import { wordKey, type Session } from './practiceStorage'
import { differs, matchesTarget, normalizeWord, type ScoredWord, type WordTarget } from './session'
import type { Phrase } from './takeArchive'
import type { Favorite } from './usePractice'
import type { SoundProfile } from './useSoundProfile'

export type WordRow = Favorite & {
  target: WordTarget
  key: string
  session: Session
  phrase?: Phrase
  review?: ScoredWord
  added: number
  reason?: string
}

export function recordedAt(row: WordRow) {
  return row.phrase?.attempts.at(-1)?.recordedAt ?? 0
}

export function collectWords(
  sessions: Session[],
  reports: Map<string, Phrase>,
  suggested: boolean,
  patterns: SoundProfile['patterns'],
) {
  const rows: WordRow[] = []
  // Count each sound difference at most once per recorded sentence. The
  // profile also knows about earlier retries when counts have been saved.
  const observations = new Map<string, Set<string>>()
  const contrast = (expected: string, detected: string | null) => expected + '→' + detected
  const stress = (text: string) => 'stress-' + normalizeWord(text)
  function note(key: string, id: string) {
    if (!observations.has(key)) observations.set(key, new Set())
    observations.get(key)!.add(id)
  }
  sessions.forEach((session, scriptIndex) => {
    function report(index: number) {
      const archiveId = session.history.get(index)?.archiveId
      return session.takes.get(index) ?? (archiveId ? reports.get(archiveId) : undefined)
    }
    function add(index: number, target: WordTarget, phrase?: Phrase) {
      const key = wordKey(index, target.word)
      const mark = session.wordFavorites.get(key)
      const word =
        phrase?.pronunciation?.status === 'ready' ? phrase.pronunciation.words?.[target.word] : null
      const review = word && matchesTarget(target, word) ? word : undefined
      rows.push({
        key: session.id + '-' + key,
        session,
        scriptIndex,
        index,
        target,
        phrase,
        review,
        added: mark?.added ?? 0,
      })
    }
    if (!suggested) {
      for (const { index, word, text } of session.wordFavorites.values())
        add(index, { word, text }, report(index))
      return
    }
    for (const index of practiceHistory(session).keys()) {
      const phrase = report(index)
      if (phrase?.pronunciation?.status !== 'ready') continue
      phrase.pronunciation.words?.forEach((w, word) => {
        if (!w) return
        add(index, { word, text: w.text }, phrase)
        for (const s of w.sounds ?? [])
          if (differs(s)) note(contrast(s.expected, s.detected), phrase.archiveId)
        if (w.stress?.match === false) note(stress(w.text), phrase.archiveId)
      })
    }
  })
  if (!suggested) return rows
  const repeated = (key: string) => (observations.get(key)?.size ?? 0) >= 2
  function reason(row: WordRow) {
    const w = row.review!
    const lastTwo = row.phrase!.attempts.slice(-2)
    if (lastTwo.length === 2 && lastTwo.every((t) => (t.grades?.[row.target.word] ?? Infinity) < 8))
      return 'Below 8 on two consecutive takes'
    if (w.grade < 7) return 'Word grade below 7'
    for (const s of w.sounds ?? []) {
      if (
        differs(s) &&
        (repeated(contrast(s.expected, s.detected)) ||
          patterns.some((p) => p.expected === s.expected && p.detected === s.detected))
      )
        return 'Recurring difference · /' + s.expected + '/ heard as /' + s.detected + '/'
    }
    if (w.stress?.match === false && repeated(stress(w.text)))
      return 'Check the stress in this word'
  }
  return rows.filter((row) => {
    row.reason = reason(row)
    return !!row.reason
  })
}
