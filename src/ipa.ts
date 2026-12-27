import type { ScoredWord } from './session'

// Saved reports group the stressed syllable as IPA. Match whole phones so a
// vowel within a diphthong cannot move the mark to the wrong syllable.
function stressStart({ stress, sounds }: ScoredWord) {
  if (!stress || stress.total < 2 || !sounds?.length) return
  if (stress.syllable === 1) return 0
  if (!stress.ipa) return
  let found: number | undefined
  const remaining = stress.total - stress.syllable
  for (let i = stress.syllable - 1; i < sounds.length - remaining; i++) {
    let group = ''
    let end = i
    while (end < sounds.length && group.length < stress.ipa.length) {
      group += sounds[end++].expected
    }
    if (group !== stress.ipa || end > sounds.length - remaining) continue
    if (remaining === 0 && end !== sounds.length) continue
    // Repeated fragments can be ambiguous. Keep the numbered cue in that case.
    if (found !== undefined) return
    found = i
  }
  return found
}

export function probableNote(word: ScoredWord) {
  const sounds = word.sounds?.filter((s) => s.probable).map((s) => '/' + s.expected + '/')
  return sounds?.length ? '. Probable matches include ' + sounds.join(', ') : ''
}

export function ipaRows(word: ScoredWord) {
  const sounds = word.sounds ?? []
  const start = stressStart(word)
  // The model tests the expected stress. It doesn't locate alternative stress.
  return {
    expected: sounds.map((s, i) => (i === start ? 'ˈ' : '') + s.expected),
    detected: sounds.map(
      (s, i) =>
        (i === start && word.stress?.match === true ? 'ˈ' : '') +
        (s.detected ?? (s.probable ? s.expected : '?')),
    ),
  }
}
