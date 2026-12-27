import type { Session } from './practiceStorage'
import type { PracticeScript } from './scripts'
import type { Word } from './whisper'

// Imported speech already has audio, so the voice generator's 240-character
// limit need not split it. At 0.7×, 30 seconds still fits a 45-second take.
export const maxTranscriptChars = 480
export const maxSentenceSeconds = 30
const oldCut = 230

// "For example," can be followed by a deliberate pause before the clause.
// Use the padded clip gap (up to about 1.5 s between spoken words).
function leadsInto(left: Word, right: Word) {
  return (
    left.end <= right.start &&
    right.start - left.end <= 1.2 &&
    left.end - left.start <= 3 &&
    /,$/.test(left.text) &&
    left.text.trim().split(/\s+/).length <= 4 &&
    /^[a-z]/.test(right.text) &&
    right.end - left.start <= maxSentenceSeconds &&
    left.text.length + 1 + right.text.length <= maxTranscriptChars
  )
}

function joined(left: Word, right: Word) {
  return { text: left.text + ' ' + right.text, start: left.start, end: right.end }
}

export function joinLeadIns(lines: Word[]) {
  const result: Word[] = []
  for (const line of lines) {
    const left = result.at(-1)
    if (left && leadsInto(left, line)) result[result.length - 1] = joined(left, line)
    else result.push(line)
  }
  return result
}

// IndexedDB, synced reports and bookmarks all use the original array index.
// Present the corrected sequence without rewriting any of those keys.
const orders = new WeakMap<PracticeScript, { indices: number[]; numbers: number[] }>()
function layout(script: PracticeScript) {
  let order = orders.get(script)
  if (!order) {
    const exercises = script.original?.course?.exercises
    const indices: number[] = []
    const earlier: number[] = []
    for (let i = 0; i < script.lines.length; i++) {
      if (exercises?.[i].removed) continue
      const status = exercises?.[i].status
      if (status === 'earlier') earlier.push(i)
      else if (status !== 'omitted') indices.push(i)
    }
    indices.push(...earlier)
    const numbers: number[] = []
    indices.forEach((index, i) => {
      numbers[index] = i + 1
    })
    order = { indices, numbers }
    orders.set(script, order)
  }
  return order
}

export function practiceOrder(script: PracticeScript) {
  return layout(script).indices
}

// Keep the original recordings accessible to favorites and to restored exercises.
export function practiceHistory({ script, history }: Pick<Session, 'script' | 'history'>) {
  const exercises = script.original?.course?.exercises
  if (!exercises?.some((e) => e.removed)) return history
  return new Map(Array.from(history).filter(([i]) => !exercises[i].removed))
}

export function sentenceNumber(script: PracticeScript, index: number) {
  return layout(script).numbers[index] ?? index + 1
}

// Only auto-repair exact, unedited imports. The original transcript in the
// media archive stays intact, even when the lesson has had other cuts joined.
export function repairPodcast(session: Session, transcript: Word[], gaps: Set<number>) {
  const { script, history, favorites, wordFavorites } = session
  const original = script.original
  if (!original?.course) return
  const protectedRows = new Set([
    ...history.keys(),
    ...favorites.keys(),
    ...Array.from(wordFavorites.values(), (w) => w.index),
  ])
  const lines = script.lines.slice()
  const ranges = original.ranges.slice()
  const exercises = original.course.exercises.slice()
  const hidden = new Set(original.course.removedTranscript)
  const at = new Map(transcript.map((l, i) => [l.start, i]))
  function imported(i: number) {
    const exercise = exercises[i]
    if (
      !exercise ||
      exercise.status ||
      exercise.removed ||
      hidden.has(i) ||
      exercise.group === 'My exercises'
    )
      return
    const [start, end] = ranges[i]
    const row = at.get(start)
    if (row === undefined || transcript[row].text !== lines[i] || transcript[row].end !== end)
      return
    return row
  }
  let { index, videoProgress } = session
  let changed = false
  for (let i = 0; i < lines.length; i++) {
    const row = imported(i)
    if (row === undefined || protectedRows.has(i)) continue
    if (gaps.has(row)) {
      exercises[i] = { ...exercises[i], status: 'omitted' }
      changed = true
      continue
    }
    if (
      imported(i + 1) !== row + 1 ||
      gaps.has(row + 1) ||
      exercises[i].chapter !== exercises[i + 1].chapter ||
      exercises[i].group !== exercises[i + 1].group ||
      !leadsInto(transcript[row], transcript[row + 1])
    )
      continue
    const combined = joined(transcript[row], transcript[row + 1])
    lines[i] = combined.text
    ranges[i] = [combined.start, combined.end]
    exercises[i + 1] = {
      ...exercises[i + 1],
      status: protectedRows.has(i + 1) ? 'earlier' : 'omitted',
    }
    if (index === i || index === i + 1) {
      index = i
      videoProgress = 0
    }
    changed = true
  }
  if (!changed) return
  const updated = {
    ...script,
    lines,
    original: { ...original, ranges, course: { ...original.course, exercises } },
  }
  if (exercises[index].status === 'omitted') {
    const order = practiceOrder(updated)
    if (!order.length) return
    index = order.find((i) => i > index) ?? order.at(-1)!
    videoProgress = 0
  }
  return { script: updated, index, videoProgress }
}

// Earlier imports started a new line as soon as the next word exceeded 230
// characters. On opening a sentence lesson, rejoin only clear continuations.
// Reports and favorites use sentence indices, so never move a saved item.
export function repairSentenceCuts(session: Session) {
  const { script, history, favorites, wordFavorites } = session
  const original = script.original
  if (!original?.course) return
  const protectedThrough = Math.max(
    -1,
    ...(original.course.removedTranscript ?? []),
    ...history.keys(),
    ...favorites.keys(),
    ...Array.from(wordFavorites.values(), (w) => w.index),
  )
  const lines = script.lines.slice()
  const ranges = original.ranges.slice()
  const exercises = original.course.exercises.slice()
  let { index, videoProgress } = session
  for (let i = lines.length - 2; i > protectedThrough; i--) {
    const left = lines[i]
    const right = lines[i + 1]
    const [start, cut] = ranges[i]
    const [next, end] = ranges[i + 1]
    if (
      exercises[i].removed ||
      exercises[i + 1].removed ||
      exercises[i].status ||
      exercises[i + 1].status ||
      left.length > oldCut ||
      left.length + 1 + right.split(' ', 1)[0].length <= oldCut ||
      !/[a-z0-9]$/i.test(left) ||
      !/^[a-z]/.test(right) ||
      !/[.?!…]["'’”)]*$/.test(right) ||
      cut !== next ||
      end - start > maxSentenceSeconds ||
      left.length + 1 + right.length > maxTranscriptChars ||
      exercises[i].chapter !== exercises[i + 1].chapter ||
      exercises[i].group !== exercises[i + 1].group ||
      exercises[i].group === 'My exercises'
    )
      continue
    lines.splice(i, 2, left + ' ' + right)
    ranges.splice(i, 2, [start, end])
    exercises.splice(i + 1, 1)
    if (index === i || index === i + 1) videoProgress = 0
    if (index > i) index--
  }
  if (lines.length === script.lines.length) return
  return {
    index,
    videoProgress,
    script: {
      ...script,
      lines,
      original: { ...original, ranges, course: { ...original.course, exercises } },
    },
  }
}
