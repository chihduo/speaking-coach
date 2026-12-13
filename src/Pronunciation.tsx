import { Fragment } from 'react'
import { ChevronDown, Play, Square } from 'lucide-react'
import type { Practice } from './usePractice'

function normalize(text: string) {
  return text.toLowerCase().replaceAll('’', "'")
}

export function PracticeSentence({ p }: { p: Practice }) {
  const line = p.lines[p.index]
  const words = p.take?.pronunciation?.words
  if (!words || p.busy || p.error) return line

  // Keep punctuation and casing. For expanded numbers or unusual tokenization,
  // use the word menu only so a highlight never lands on a different word.
  const pieces = line.split(/([\p{L}\p{M}\d]+(?:['’][\p{L}\p{M}\d]+)*)/gu)
  if (
    pieces.length !== 2 * words.length + 1 ||
    words.some((w, i) => w && normalize(w.text) !== normalize(pieces[2 * i + 1]))
  )
    return line

  return (
    <>
      {pieces.map((piece, i) => {
        const index = (i - 1) / 2
        if (i % 2 === 0 || !words[index]) return <Fragment key={i}>{piece}</Fragment>
        return (
          <button
            key={i}
            className="practiceWord"
            aria-label={'Practice ' + piece + ', word ' + (index + 1)}
            aria-pressed={index === p.wordIndex}
            onClick={() => p.chooseWord(index)}
          >
            {piece}
          </button>
        )
      })}
    </>
  )
}

const messages = {
  uncertain: 'I couldn’t match enough words reliably. Try the full sentence again in a quiet spot.',
  unsupported: 'Choose a US voice for word feedback. UK voices support pitch and timing.',
  unavailable: 'Word feedback is unavailable. You can still compare pitch and timing.',
}

export function WordFeedback({ p }: { p: Practice }) {
  const review = p.take?.pronunciation
  if (!review) return null
  const { wordIndex, word, player } = p
  const previous = wordIndex === undefined ? null : p.take?.previousGrades?.[wordIndex]
  const playing = player.playing && player.mode === 'word'
  const Icon = playing ? Square : Play
  return (
    <section className="pronunciation" aria-label="Pronunciation" aria-live="polite">
      {review.status !== 'ready' ? (
        <p>{messages[review.status]}</p>
      ) : (
        <>
          <div className="wordTools">
            <strong>Pronunciation</strong>
            <label className="picker wordPicker">
              <b>{word?.text ?? 'Choose a word'}</b>
              <ChevronDown size={14} />
              <select
                aria-label="Word to practice"
                value={wordIndex ?? ''}
                onChange={(e) => p.chooseWord(Number(e.target.value))}
              >
                <option value="" disabled>
                  Choose a word
                </option>
                {review.words?.map(
                  (w, i) =>
                    w && (
                      <option key={i} value={i}>
                        {i + 1}. {w.text}
                      </option>
                    ),
                )}
              </select>
            </label>
            {word && (
              <span className="wordGrade" title="Estimated pronunciation grade out of 10">
                {previous != null ? <>Last {previous.toFixed(1)} → </> : null}Est.{' '}
                {word.grade.toFixed(1)}/10
              </span>
            )}
            {p.canCompareWord && (
              <button
                className="compareWord"
                onClick={() => player.play('word')}
                title="Hear the reference word, then your take"
              >
                <Icon size={13} fill="currentColor" />
                {playing ? 'Stop comparison' : 'Compare word'}
              </button>
            )}
          </div>
          <p>
            {word ? (
              <>
                {word.sound && <b>Try /{word.sound}/ </b>}
                {word.tip}
              </>
            ) : (
              'No clear word to flag. Choose a word to practice a sound.'
            )}
          </p>
        </>
      )}
    </section>
  )
}
