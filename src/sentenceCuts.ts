import type { Session } from './practiceStorage'

// Imported speech already has audio, so the voice generator's 240-character
// limit need not split it. At 0.7×, 30 seconds still fits a 45-second take.
export const maxTranscriptChars = 480
export const maxSentenceSeconds = 30
const oldCut = 230

// Earlier imports started a new line as soon as the next word exceeded 230
// characters. On opening a sentence lesson, rejoin only clear continuations.
// Reports and favorites use sentence indices, so never move a saved item.
export function repairSentenceCuts(session: Session) {
  const { script, history, favorites, wordFavorites } = session
  const original = script.original
  if (!original?.course) return
  const protectedThrough = Math.max(
    -1,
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
