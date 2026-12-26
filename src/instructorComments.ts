import cues from './instructorCues.json' with { type: 'json' }
import type { Media, Original, Span } from './scripts'

export type CommentClip = { start: number; end: number; title: string }
type CueGroup = [targets: Span[], clips: [number, number, string][]]

// Source seconds, independent of transcript provider and exercise numbering.
// The same teaching point can apply to several drills in different chapters.
// JSON imports widen the tuples to arrays. The catalog test checks every field.
const index = cues as unknown as Record<string, CueGroup[]>
const midpoint = ([start, end]: Span) => (start + end) / 2

export function commentsFor(original: Original, exercise: number): CommentClip[] {
  const id = original.youtube?.id
  const entry = original.course?.exercises[exercise]
  const groups = id && Object.hasOwn(index, id) && index[id]
  if (!entry || !groups) return []
  const selected = midpoint(original.ranges[exercise])
  // An instructor may preview the whole dialogue before teaching each line.
  // Prefer the block containing the most repetitions of the selected example.
  // A manually cut section elsewhere in the video stands on its own.
  const examples = entry.examples.some(([a, b]) => a <= selected && selected <= b)
    ? entry.examples.map(midpoint)
    : []
  const blockAt = (time: number) =>
    groups.find(([targets]) => targets.some(([a, b]) => a <= time && time < b))
  const votes = new Map<CueGroup, number>()
  let block = blockAt(selected)
  if (block) votes.set(block, 0.5)
  for (const at of examples) {
    const candidate = blockAt(at)
    if (!candidate) continue
    const count = (votes.get(candidate) ?? 0) + 1
    votes.set(candidate, count)
    if (!block || count > votes.get(block)!) block = candidate
  }
  if (!block) return []
  const at = blockAt(selected) === block ? selected : examples.find((t) => blockAt(t) === block)!
  const clips = new Map<number, CommentClip>()
  for (const [targets, items] of groups) {
    if (!targets.some(([a, b]) => a <= at && at < b)) continue
    for (const [start, end, title] of items) {
      if (end <= original.duration && !clips.has(start)) clips.set(start, { start, end, title })
    }
  }
  return [...clips.values()]
}

// Use the learner's saved captions or Whisper result. Some caption tracks
// combine or split words, so recover alignment separately for each line.
export function commentText({ transcript, wordTimes }: Media, clip: CommentClip) {
  const result: string[] = []
  let i = 0
  for (const line of transcript ?? []) {
    if (line.start >= clip.end) break
    if (line.end <= clip.start) continue
    while (i < wordTimes.length && midpoint(wordTimes[i]) < line.start) i++
    const first = i
    while (i < wordTimes.length && midpoint(wordTimes[i]) < line.end) i++
    const words = line.text.trim().split(/\s+/)
    for (const [j, word] of words.entries()) {
      const t =
        i - first === words.length
          ? midpoint(wordTimes[first + j])
          : line.start + ((j + 0.5) * (line.end - line.start)) / words.length
      if (t >= clip.start && t < clip.end) result.push(word)
    }
  }
  return result.join(' ')
}
