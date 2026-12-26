import type { Chapter, Course, Exercise, Span } from './scripts'
import type { PlaylistMode } from './practiceModes'
import type { Line } from './original'
import { maxTranscriptChars } from './sentenceCuts'

const key = (text: string) =>
  text
    .toLowerCase()
    .replace(/[’']/g, '')
    .replace(/[^a-z0-9 ]/g, ' ')
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/\bgonna\b/g, 'going to')
    .replace(/\bgotta\b/g, 'got to')
    .replace(/\bwanna\b/g, 'want to')
    .replace(/\bhafta\b/g, 'have to')
const directive =
  /\b(?:lets (?:speed|say|try|practice|repeat|shadow|do)|repeat (?:it|that|this|after)|say (?:it|this|that|the sentence)|one more time|times together|after me|normal speed|shadowing|pronunciation|subscribe|you ready|are you ready|next sentence|im going to say|speak english|listen (?:to|again)|i want you to say|i can link|syllables?|pronounced with|and then we have)\b/
const ending = /[.?!…]["'’”)]*$/
const topic = /^sentence\s*#?\s*(\d+)\s*(?:[-–—:]\s*(.+))?/i
const intro =
  /^(?:intro|welcome|conclusion|outro|final thoughts|sponsor|skillshare|how (?:we|to practice)|subscribe|bonus offer|(?:about the |speak up |speaking )+course)/i

export function chapterAt(chapters: Chapter[], at: number) {
  const next = chapters.findIndex((c) => c.start > at)
  return Math.max(0, (next < 0 ? chapters.length : next) - 1)
}

type Candidate = { text: string; start: number; end: number; quality: number }
type Group = { text: string; matches: Candidate[]; count: number }
const ms = (n: number) => Math.round(n * 1000) / 1000

// Match within a chapter only. Retain the instructor's different performances
// and prefer one separated by pauses on both sides for the scoring reference.
function findExamples(words: Line[], start: number, end: number, base?: string, extended = false) {
  const tokens = words.map((w) => key(w.text))
  const target = base && key(base)
  const sets = new Map<string, Group>()
  // Some automatic tracks have neither punctuation nor silent gaps.
  // Index short prefixes so only repeated phrases need longer comparisons.
  const prefixes = tokens.map((_, i) => tokens.slice(i, i + 4).join(' '))
  const counts = new Map<string, number>()
  for (const s of prefixes) counts.set(s, (counts.get(s) ?? 0) + 1)
  for (let a = 0; a < words.length; a++) {
    if (!target && counts.get(prefixes[a]) === 1) continue
    let text = '',
      normalized = ''
    const left = words[a].start - (words[a - 1]?.end ?? start)
    for (let b = a; b < Math.min(words.length, a + 32); b++) {
      const word = words[b]
      if (b > a && (word.start - words[b - 1].end > 1.2 || ending.test(words[b - 1].text))) break
      text += (text ? ' ' : '') + word.text
      normalized = (normalized + ' ' + tokens[b]).trim()
      if (text.length > 224 || word.end - words[a].start > 28) break
      if (target) {
        if (!target.startsWith(normalized) && !(extended && normalized.startsWith(target + ' ')))
          break
        if (extended ? !normalized.startsWith(target + ' ') : normalized !== target) continue
      } else if (b - a < 3) continue
      const right = (words[b + 1]?.start ?? end) - word.end
      const boundary = ending.test(word.text)
      const first = a === 0 || ending.test(words[a - 1].text)
      const quality =
        Math.min(0.5, left) + Math.min(0.5, right) + (boundary ? 0.38 : 0) + (first ? 0.3 : 0)
      const from = ms(Math.max(start, words[a].start - Math.min(0.14, Math.max(0, left / 2))))
      const to = ms(Math.min(end, word.end + Math.min(0.16, Math.max(0, right / 2))))
      if (to - from < 0.25 || to > end) continue
      const entry = sets.get(normalized) ?? { text: normalized, matches: [], count: b - a + 1 }
      if (entry.matches.length && entry.matches.at(-1)!.end > from) continue
      entry.matches.push({ text, start: from, end: to, quality })
      sets.set(normalized, entry)
    }
  }
  const exact = target && !extended
  const choices = [...sets.values()].filter((g) => {
    if (exact) return true
    if (
      g.matches.length < 2 ||
      directive.test(g.text) ||
      /(?:^okay listen|^and im talking|^its going to sound|sound a little|vowel sound|stress is on|^how do we|^and you can|^when you say)/.test(
        g.text,
      ) ||
      / (?:a|the|my|to|an|your|our|their|for|but|and|with)$/.test(g.text) ||
      /^(.*) \1$/.test(g.text)
    )
      return false
    const clear = g.matches.filter((x) => x.quality >= 0.6).length
    return extended
      ? g.matches.length >= 3 || clear >= 1
      : clear >= 2 ||
          (g.matches.length >= 3 && g.count >= 5 && (clear > 0 || g.matches.length >= 4))
  })
  // Suppress shorter substrings, including the base in an extended drill.
  const weight = (g: Group) =>
    Math.min(g.matches.length, 5) * 2 +
    Math.min(g.count, 16) * 0.65 +
    (2 * g.matches.reduce((sum, x) => sum + x.quality, 0)) / g.matches.length
  choices.sort((a, b) => weight(b) - weight(a))
  const result: Group[] = []
  for (const g of choices) {
    if (
      result.some(
        (r) =>
          r.text.includes(g.text) ||
          g.text.includes(r.text) ||
          g.matches.some((m) => r.matches.some((n) => n.start < m.end && n.end > m.start)),
      )
    )
      continue
    if (
      !target &&
      g.matches.length < 3 &&
      choices.some((c) => c.matches.length >= 3) &&
      g.count < 6
    )
      continue
    result.push(g)
  }
  return result
}

// Vocabulary chapters often model a term two or three times in succession.
// Keep the longer, isolated pronunciations and discard conversational fillers.
function repeatedWords(words: Line[], start: number, end: number) {
  const names = words.map((w) => key(w.text))
  const groups = new Map<string, Group>()
  for (const [i, name] of names.entries()) {
    if (
      !/^[a-z]{4,}$/.test(name) ||
      /^(?:again|that|have|going|good|always|were|about|dont|been|youre|really|just|english|like|would|this|here|with|what|when|pronounce|word|next|very|syllable|think|actually|another|know|said|these|from|more|different|sound|there|right|stress)$/.test(
        name,
      )
    )
      continue
    const word = words[i]
    if (
      word.end - word.start < 0.32 ||
      ![-2, -1, 1, 2].some((offset) => names[i + offset] === name)
    )
      continue
    const left = Math.max(0, word.start - (words[i - 1]?.end ?? start))
    const right = Math.max(0, (words[i + 1]?.start ?? end) - word.end)
    const group = groups.get(name) ?? { text: name, matches: [], count: 1 }
    group.matches.push({
      text: word.text,
      start: ms(word.start - Math.min(0.12, left / 2)),
      end: Math.min(end, ms(word.end + Math.min(0.15, right / 2))),
      quality: left + right + word.end - word.start,
    })
    groups.set(name, group)
  }
  return [...groups.values()].filter((g) => g.matches.length >= 2)
}

// Repeat-after-me lessons include short replies that would be noisy as
// arbitrary word matches. Require a complete utterance and a nearby repeat.
// Also accept a repeat split at a punctuation break by the transcriber.
function shadowingExamples(lines: Line[], words: Line[], start: number, end: number) {
  const chunk = lines.filter((l) => l.start >= start && l.start < end && l.end - l.start >= 0.2)
  const names = chunk.map((l) => key(l.text).replace(/\blotta\b/g, 'lot of'))
  const groups = new Map<string, Group>()
  for (const [i, name] of names.entries()) {
    if (
      !chunk[i].text.trim().includes(' ') ||
      directive.test(name) ||
      /^(thank you|all right|very good|good job|well done|great job|next up)$/.test(name)
    )
      continue
    groups.set(name, { text: name, count: name.split(' ').length, matches: [] })
  }
  for (const [i, line] of chunk.entries()) {
    const group = groups.get(names[i])
    group?.matches.push({ ...line, quality: 1 })
    const next = chunk[i + 1]
    if (!next || next.start - line.end > 0.65 || next.end - line.start > 28) continue
    const pair = groups.get(names[i] + ' ' + names[i + 1])
    pair?.matches.push({
      text: line.text + ' ' + next.text,
      start: line.start,
      end: next.end,
      quality: 0.5,
    })
  }
  const repeated: Group[] = []
  for (const group of groups.values()) {
    const close = group.matches.filter(
      (m, i, all) =>
        (i > 0 && m.start - all[i - 1].start <= 90) ||
        (i + 1 < all.length && all[i + 1].start - m.start <= 90),
    )
    if (close.length >= 2 && close.some((m) => m.quality === 1))
      repeated.push({ ...group, matches: close })
  }
  // A split short reply can also match part of a longer one. Prefer the
  // whole line. Recover embedded examples from unpunctuated captions last.
  const selected: Group[] = []
  for (const group of [
    ...repeated.sort((a, b) => b.count - a.count),
    ...findExamples(words, start, end),
  ]) {
    const overlaps = group.matches.some((m) =>
      selected.some((s) =>
        s.matches.some((n) => Math.min(m.end, n.end) - Math.max(m.start, n.start) > 0.15),
      ),
    )
    if (!overlaps) selected.push(group)
  }
  return selected
}

export function extractExercises(
  words: Line[],
  lines: Line[],
  chapters: Chapter[],
  duration: number,
  strategy: 'demonstrations' | 'shadowing' = 'demonstrations',
) {
  const sections = chapters.filter((c) => c.start >= 0 && c.start < duration)
  if (!sections.length || sections[0].start > 0)
    sections.unshift({ title: 'Speaking practice', start: 0 })
  const basics = new Map<string, string>()
  for (const c of sections) {
    const match = topic.exec(c.title)
    if (match?.[2]) basics.set(match[1], match[2])
  }
  const results: { line: Line; exercise: Exercise }[] = []
  for (const [i, c] of sections.entries()) {
    const end = sections[i + 1]?.start ?? duration
    const match = topic.exec(c.title)
    if (intro.test(c.title) || (basics.size && !match)) continue
    const head = /^([A-Z'’]{2,})\s+[-–—]\s+/.exec(c.title)?.[1]
    const base = head || (match && basics.get(match[1]))
    const extended = !head && !!base && !match?.[2]
    const group = head
      ? c.title
      : base
        ? extended
          ? 'Extended sentences'
          : 'Basic sentences'
        : c.title
    const chunk = words.filter((w) => w.start >= c.start && w.start < end)
    const sets =
      strategy === 'shadowing' && !base
        ? shadowingExamples(lines, chunk, c.start, end)
        : /(?:tricky english words|pronouncing food|everyday vocabulary|brand names|state names)/i.test(
              c.title,
            )
          ? repeatedWords(chunk, c.start, end)
          : findExamples(chunk, c.start, end, base || undefined, extended)
    for (const set of sets) {
      const ranked = set.matches.sort((a, b) => b.quality - a.quality)
      const best = ranked[0]
      const text = base && !extended ? base : best.text
      const examples = ranked.slice(0, 24).map(({ start, end }): Span => [start, end])
      results.push({
        line: { text, start: best.start, end: best.end },
        exercise: { group, chapter: i, examples },
      })
    }
  }
  if (!results.length) {
    for (const line of lines) {
      if (
        line.end - line.start < 0.2 ||
        line.end - line.start > 45 ||
        line.text.length > maxTranscriptChars ||
        line.end > duration
      )
        continue
      const chapter = chapterAt(sections, line.start)
      if (sections.length > 1 && intro.test(sections[chapter].title)) continue
      results.push({
        line,
        exercise: { group: 'Transcript · ' + sections[chapter].title, chapter, examples: [] },
      })
    }
  }
  if (!results.length)
    throw new Error(
      'No suitable exercises were found. Try opening the full video in Original audio.',
    )
  results.sort((a, b) => a.line.start - b.line.start)
  const course: Course = { chapters: sections, exercises: results.map((r) => r.exercise) }
  return { course, lines: results.map((r) => r.line) }
}

// Ordinary speech keeps the Studio segmentation, including non-repeated lines.
// Course metadata only adds chapter navigation and an isolated progress record.
export function prepareLesson(
  mode: Pick<PlaylistMode, 'id' | 'strategy'>,
  draft: { lines: Line[]; words?: Line[]; duration: number },
  chapters: Chapter[],
): { course: Course; lines: Line[] } {
  if (mode.strategy !== 'sentences') {
    const { course, lines } = extractExercises(
      draft.words ?? [],
      draft.lines,
      chapters,
      draft.duration,
      mode.strategy,
    )
    return { course: { ...course, moduleId: mode.id }, lines }
  }
  const sections = chapters.filter((c) => c.start >= 0 && c.start < draft.duration)
  if (!sections.length || sections[0].start > 0) sections.unshift({ title: 'Opening', start: 0 })
  const exercises = draft.lines.map(({ start }) => {
    const chapter = chapterAt(sections, start)
    return { chapter, group: sections[chapter].title, examples: [] }
  })
  return { course: { moduleId: mode.id, chapters: sections, exercises }, lines: draft.lines }
}
