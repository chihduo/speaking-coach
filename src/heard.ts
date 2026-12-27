// Keep the original spelling, spaces and punctuation for display. Only the
// comparison keys follow coach.ending.tokens (including digits and apostrophes).
function words(parts: string[]) {
  return parts.filter((_, i) => i % 2).map((word) => word.toLowerCase().replace(/['’]/g, ''))
}

export function heardParts(reference: string, heard: string) {
  const word = /([a-z0-9]+(?:['’]+[a-z0-9]+)*)/i
  const parts = heard.split(word)
  const expected = words(reference.split(word))
  const actual = words(parts)
  const matched = new Set<number>()

  // Like Smart's SequenceMatcher, anchor on the longest contiguous run, then
  // align the two sides independently. Keep the first run on a tie so repeated
  // words line up even after an insertion or omission.
  function align(a: number, endA: number, b: number, endB: number) {
    if (a >= endA || b >= endB) return
    let startA = a,
      startB = b,
      best = 0
    let previous: number[] = []
    for (let i = a; i < endA; i++) {
      const row: number[] = []
      for (let j = b; j < endB; j++) {
        if (expected[i] !== actual[j]) continue
        row[j] = (previous[j - 1] ?? 0) + 1
        if (row[j] > best) {
          best = row[j]
          startA = i + 1 - best
          startB = j + 1 - best
        }
      }
      previous = row
    }
    if (!best) return
    for (let j = startB; j < startB + best; j++) matched.add(j)
    align(a, startA, b, startB)
    align(startA + best, endA, startB + best, endB)
  }

  align(0, expected.length, 0, actual.length)
  return parts.map((text, i) => ({
    text,
    mismatch: i % 2 === 1 && !matched.has((i - 1) / 2),
  }))
}
