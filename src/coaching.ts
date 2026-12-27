import { practiceHistory } from './sentenceCuts'
import { differs } from './session'
import type { Session } from './practiceStorage'
import { read, type Phrase } from './takeArchive'
import type { Advice } from './assessment'

// Only report metadata is needed. Avoid fetching a single clip or video,
// even for lessons restored from another device.
export function recent(sessions: Session[]) {
  return sessions
    .flatMap((s) =>
      Array.from(practiceHistory(s), ([i, take]) => ({
        id: s.id,
        i,
        archiveId: take.archiveId,
        time: take.recordedAt ?? 0,
      })),
    )
    .filter((t) => !!t.archiveId)
    .sort((a, b) => b.time - a.time)
    .slice(0, 60)
}

export async function loadProgress(rows: ReturnType<typeof recent>) {
  const records = await Promise.all(
    rows.map(async (row) => {
      const value = await read<Phrase | undefined>('reports', (store) => store.get([row.id, row.i]))
      if (value?.archiveId === row.archiveId) return value
    }),
  )
  return summarize(records.filter((r): r is Phrase => !!r))
}

export type Focus = {
  sentence: string
  target: string
  focus: string
  cue: string
  repeat: number
  sessions: number
}
export function focusFor(phrase: Phrase, tip: Advice = phrase.tips[0], word?: string): Focus {
  const raw =
    word ??
    (tip?.word !== undefined
      ? phrase.pronunciation?.words?.[tip.word]?.text
      : phrase.pronunciation?.omitted?.[0])
  const target = raw?.replace(/^[^a-z]+|[^a-z]+$/gi, '') ?? ''
  return {
    sentence: phrase.text,
    target: /^[a-z][a-z'’-]{0,43}$/i.test(target) ? target : '',
    focus: tip?.title ?? 'Keep the rhythm',
    cue: tip?.detail ?? 'Listen to the pauses and stressed words and copy the same timing.',
    repeat: 1,
    sessions: 1,
  }
}

type Contrast = {
  phrase: Phrase
  word: string
  expected: string
  detected: string
  tip: string
  lines: number
  lessons: Set<string>
}

function summarize(reports: Phrase[]) {
  const sounds = new Map<string, Contrast>()
  const days = new Map<string, number>()
  const lessons = new Set<string>()
  const deltas: number[] = []
  let attempts = 0
  for (const phrase of reports) {
    lessons.add(phrase.scriptId)
    attempts += phrase.attempts.length
    for (const take of phrase.attempts) {
      if (take.recordedAt) {
        const date = new Date(take.recordedAt).toDateString()
        days.set(date, (days.get(date) ?? 0) + 1)
      }
    }
    // Compare a retry only with the same line, reference and speed.
    const last = phrase.attempts.at(-1)
    const first = phrase.attempts.find(
      (a) => a.scores?.overall != null && a.voice === last?.voice && a.speed === last.speed,
    )
    if (first !== last && first?.scores?.overall != null && last?.scores?.overall != null) {
      deltas.push(last.scores.overall - first.scores.overall)
    }
    if (phrase.pronunciation?.status !== 'ready') continue
    const seen = new Set<string>()
    for (const word of phrase.pronunciation.words ?? []) {
      if (!word) continue
      for (const s of word.sounds ?? []) {
        if (!s.detected || !differs(s)) continue
        const key = s.expected + ' ' + s.detected
        if (seen.has(key)) continue
        seen.add(key)
        const item = sounds.get(key) ?? {
          phrase,
          word: word.text,
          expected: s.expected,
          detected: s.detected,
          tip: s.tip,
          lines: 0,
          lessons: new Set<string>(),
        }
        item.lines++
        item.lessons.add(phrase.scriptId)
        sounds.set(key, item)
      }
    }
  }
  const recurring = [...sounds.values()]
    .filter((s) => s.lines > 1)
    .sort((a, b) => b.lessons.size - a.lessons.size || b.lines - a.lines)
  const pattern = recurring[0]
  const latest = reports.find((p) => p.pronunciation?.status !== 'uncertain' && p.tips.length)
  let focus = latest ? focusFor(latest) : undefined
  if (pattern) {
    focus = {
      ...focusFor(
        pattern.phrase,
        {
          title: 'Practice /' + pattern.expected + '/ in “' + pattern.word + '”',
          detail:
            'The model sometimes heard a sound closer to /' +
            pattern.detected +
            '/. Check by ear. ' +
            pattern.tip,
        },
        pattern.word,
      ),
      repeat: pattern.lines,
      sessions: pattern.lessons.size,
    }
  }
  const source = pattern?.phrase ?? latest
  const today = new Date()
  const week = Array.from({ length: 7 }, (_, i) => {
    const date = new Date(today)
    date.setDate(date.getDate() - 6 + i)
    return {
      label: date.toLocaleDateString('en-US', { weekday: 'short' }),
      count: days.get(date.toDateString()) ?? 0,
    }
  })
  return {
    focus,
    week,
    source: source ? { id: source.scriptId, line: source.sentence } : undefined,
    attempts,
    days: days.size,
    lessons: lessons.size,
    lines: reports.length,
    compared: deltas.length,
    delta: deltas.length ? deltas.reduce((a, b) => a + b, 0) / deltas.length : 0,
    patterns: recurring
      .slice(0, 3)
      .map(({ expected, detected, lines }) => ({ expected, detected, lines })),
  }
}

export type Progress = Awaited<ReturnType<typeof loadProgress>>
export type Drill = { explanation: string; warmup: string; sentences: string[]; check: string }
