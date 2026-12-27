// The same alignment that checked the ending supplies source offsets in
// Unicode code points. Leave the original spelling, case and spaces intact.
export function heardParts(heard: string, ranges: [number, number][] = []) {
  const chars = Array.from(heard)
  const parts = []
  let cursor = 0
  for (const [start, end] of ranges) {
    if (cursor < start) parts.push({ text: chars.slice(cursor, start).join(''), mismatch: false })
    parts.push({ text: chars.slice(start, end).join(''), mismatch: true })
    cursor = end
  }
  if (cursor < chars.length) parts.push({ text: chars.slice(cursor).join(''), mismatch: false })
  return parts
}
