// Whisper returns times relative to each request. All comparisons and cuts
// below use seconds on the source clock, including optional verification.
export type Word = { text: string; start: number; end: number }
export type ReadWords = (start: number, end: number) => Promise<Word[]>
export const sampleRate = 16000
const context = 2
const maxWindow = 29

const middle = (w: Word) => (w.start + w.end) / 2
const token = (w: Word) => w.text.toLowerCase().replace(/[^a-z0-9]/g, '')
const ends = (w: Word) => /[.?!…]["'’”)]*$/.test(w.text)

// Reserve two seconds on either side of an internal chunk. Keep the
// original quiet-window search so the seam rarely lands inside a word.
function boundary(audio: Int16Array, start: number) {
  const rate = sampleRate
  if (audio.length - start <= (maxWindow - (start ? context : 0)) * rate) return audio.length
  let best = Infinity
  let cut = start
  for (let i = start + 22 * rate; i <= start + (maxWindow - context * 2) * rate; i += 640) {
    let sum = 0
    for (let j = i - 960; j < i + 960; j += 4) sum += audio[j] * audio[j]
    if (sum <= best) {
      best = sum
      cut = i
    }
  }
  return cut
}

function nearest(words: Word[], target: Word) {
  const key = token(target)
  let best = 0.45
  let index = -1
  for (let i = 0; i < words.length; i++) {
    const distance = Math.abs(middle(words[i]) - middle(target))
    if (distance < best && key && token(words[i]) === key) {
      best = distance
      index = i
    }
  }
  return index
}

// Use each occurrence at most once. Matching by spelling alone would eat
// repetitions such as "I, I think" or attach a word to the next sentence.
function paired(a: Word[], b: Word[], i: number) {
  const j = nearest(b, a[i])
  return j >= 0 && nearest(a, b[j]) === i ? j : -1
}

function difference(a: Word[], b: Word[], cut: number) {
  let errors = 0
  for (let i = 0; i < a.length; i++) {
    if (Math.abs(middle(a[i]) - cut) > 1) continue
    const j = paired(a, b, i)
    if (j < 0) errors += 2
    else if (ends(a[i]) !== ends(b[j])) errors++
  }
  return errors
}

function disagreements(a: Word[], b: Word[], cut: number) {
  return difference(a, b, cut) + difference(b, a, cut)
}

function splice(left: Word[], right: Word[], at: number) {
  // Prefer a common word over a midpoint when model timestamps drift.
  let distance = 0.55
  let before = left.findIndex((w) => middle(w) >= at)
  let after = right.findIndex((w) => middle(w) >= at)
  for (let i = 0; i < left.length; i++) {
    const time = middle(left[i])
    if (Math.abs(time - at) >= distance) continue
    const j = paired(left, right, i)
    if (j < 0) continue
    distance = Math.abs(time - at)
    const include = time < at ? 1 : 0
    before = i + include
    after = j + include
  }
  const prefix = left.slice(0, before < 0 ? left.length : before)
  const suffix = after < 0 ? [] : right.slice(after)
  const prev = prefix.at(-1)
  const next = suffix[0]
  if (prev && next && prev.end > next.start) {
    // Adjacent readings can place the same acoustic edge a few frames apart.
    // Divide the overlap instead of assigning those samples to two words.
    const split = Math.max(prev.start, Math.min(next.end, (prev.end + next.start) / 2))
    prefix[prefix.length - 1] = { ...prev, end: split }
    suffix[0] = { ...next, start: split }
  }
  return [...prefix, ...suffix]
}

async function join(left: Word[], right: Word[], cut: number, read: ReadWords) {
  if (!left.length || !right.length) return [...left, ...right]
  if (!disagreements(left, right, cut)) return splice(left, right, cut)
  // A different window supplies a third reading. Only favor a side when
  // that reading supports it. Keep the normal seam on a tie or no speech.
  const check = await read(cut - 4, cut + 4)
  if (check.some((w) => Math.abs(middle(w) - cut) <= 1)) {
    const a = disagreements(left, check, cut)
    const b = disagreements(right, check, cut)
    if (a !== b && Math.min(a, b) === 0) return splice(left, right, cut + (a < b ? 1.35 : -1.35))
  }
  return splice(left, right, cut)
}

function suspicious(w: Word) {
  const letters = token(w).length
  const ms = Math.round((w.end - w.start) * 1000)
  return letters >= 4 && ms <= (letters > 4 ? 100 : 80)
}

// Only edit a very short word between two independently identified neighbors.
// A missing word from one pass, an empty result or an ambiguous repeat is
// insufficient evidence to remove anything from the transcript.
function between(words: Word[], index: number, check: Word[]) {
  const i = paired(words, check, index - 1)
  const j = paired(words, check, index + 1)
  if (i < 0 || j <= i || j > i + 2) return
  return check.slice(i + 1, j)
}

function checkWindows(at: number, duration: number) {
  const narrow = [Math.max(0, at - 3), Math.min(duration, at + 3)] as const
  const wide = [Math.max(0, at - 5), Math.min(duration, at + 5)] as const
  if (narrow[0] === wide[0] && narrow[1] === wide[1]) return
  return { narrow, wide }
}

async function verifyShort(words: Word[], read: ReadWords, duration: number) {
  const result = words.slice()
  for (let i = words.length - 2; i > 0; i--) {
    const w = words[i]
    if (!suspicious(w)) continue
    // Repeated words can collapse into one in a shorter recording.
    if (token(w) === token(words[i - 1]) || token(w) === token(words[i + 1])) continue
    const at = middle(w)
    const windows = checkWindows(at, duration)
    if (!windows) continue
    const { narrow, wide } = windows
    const a = between(words, i, await read(...narrow))
    if (!a || (a.length && token(a[0]) === token(w))) continue
    const b = between(words, i, await read(...wide))
    if (!b || a.length !== b.length) continue
    if (!a.length) result.splice(i, 1)
    else if (token(a[0]) && token(a[0]) === token(b[0]) && !suspicious(b[0])) {
      const start = Math.max(words[i - 1].end, b[0].start)
      const end = Math.min(words[i + 1].start, b[0].end)
      if (start < end) result[i] = { text: b[0].text, start, end }
    }
  }
  return result
}

export function optionalRead(read: ReadWords, signal: AbortSignal, duration: number): ReadWords {
  return async (from, to) => {
    signal.throwIfAborted()
    try {
      return await read(Math.max(0, from), Math.min(duration, to))
    } catch {
      signal.throwIfAborted()
      return [] // A failed optional recheck must not discard a successful import.
    }
  }
}

export async function whisperTimeline(
  audio: Int16Array,
  read: ReadWords,
  progress: (done: number, total: number) => void,
  signal: AbortSignal,
) {
  const duration = audio.length / sampleRate
  const words: Word[] = []
  const verify = optionalRead(read, signal, duration)
  for (let start = 0; start < audio.length;) {
    signal.throwIfAborted()
    const cut = start / sampleRate
    progress(cut, duration)
    const end = boundary(audio, start)
    const next = await read(
      Math.max(0, cut - context),
      Math.min(duration, end / sampleRate + context),
    )
    signal.throwIfAborted()
    // Only the tail of the previous request can overlap the new one.
    let tail = words.length
    while (tail && words[tail - 1].end >= cut - context) tail--
    words.splice(tail, words.length - tail, ...(await join(words.slice(tail), next, cut, verify)))
    start = end
  }
  if (words.some(suspicious)) progress(duration, duration)
  const verified = await verifyShort(words, verify, duration)
  signal.throwIfAborted()
  return verified
}

function timed(transcript: Word[], times: [number, number][], i: number): Word[] {
  const l = transcript[i]
  if (!l) return []
  const tokens = l.text.trim().split(/\s+/)
  const stamps = times.filter(([a, b]) => a >= l.start - 0.001 && b <= l.end + 0.001)
  if (tokens.length !== stamps.length) return []
  return tokens.map((text, j) => ({ text, start: stamps[j][0], end: stamps[j][1] }))
}

// A brief, isolated sentence with several words assigned no audio can be a
// Whisper insertion in a pause. Keep it unless two wider readings hear the
// preceding and following words consecutively at the same source times.
export async function confirmedGaps(
  lines: Word[],
  times: [number, number][],
  duration: number,
  read: ReadWords,
  eligible: (line: Word) => boolean = () => true,
) {
  const gaps = new Set<number>()
  if (!times.some(([a, b]) => b - a < 0.001)) return gaps
  for (let row = 1; row < lines.length - 1; row++) {
    const line = lines[row]
    if (line.end - line.start > 1.5 || line.text.trim().split(/\s+/).length < 3 || !eligible(line))
      continue
    const current = timed(lines, times, row)
    if (current.length < 3 || current.filter((w) => w.end - w.start < 0.001).length < 2) continue
    const before = timed(lines, times, row - 1).at(-1)
    const after = timed(lines, times, row + 1)[0]
    if (!before || !after) continue
    const original = [before, ...current, after]
    const at = middle(line)
    const windows = checkWindows(at, duration)
    if (!windows) continue
    const { narrow, wide } = windows
    function absent(check: Word[]) {
      const i = paired(original, check, 0)
      return i >= 0 && paired(original, check, original.length - 1) === i + 1
    }
    if (absent(await read(...narrow)) && absent(await read(...wide))) gaps.add(row)
  }
  return gaps
}

// A saved podcast stores the original text and word times separately. Only
// recheck a line that still matches the import, using adjacent words for
// evidence at its edges. Never rewrite the saved report or move its index.
export async function checkSavedLine(
  line: Word,
  transcript: Word[],
  times: [number, number][],
  duration: number,
  read: ReadWords,
) {
  const row = transcript.findIndex(
    (l) => l.start === line.start && l.end === line.end && l.text === line.text,
  )
  if (row < 0) return
  const current = timed(transcript, times, row)
  if (!current.some(suspicious)) return
  const previous = timed(transcript, times, row - 1).slice(-1)
  const next = timed(transcript, times, row + 1).slice(0, 1)
  const all = [...previous, ...current, ...next]
  const verified = await verifyShort(all, read, duration)
  const updated = verified.slice(previous.length, verified.length - next.length)
  const suggestion = updated.map((w) => w.text).join(' ')
  if (suggestion && suggestion !== current.map((w) => w.text).join(' ')) return suggestion
}
