import { Fragment, useEffect, useRef, useState } from 'react'
import { ChevronDown, Play, Square } from 'lucide-react'
import {
  differs,
  hasUnsureSound,
  normalizeWord,
  splitWords,
  type ScoredWord,
  type Sound,
} from './session'
import { MarkedSentence, SaveWord, useWordMenu } from './WordMenu'
import type { Practice } from './usePractice'
import { PassageIPA, UnsureMark } from './PassageIPA'
import { SectionHeading } from './SectionHelp'
import { ipaRows } from './ipa'
import { SoundTip, StressAdvice } from './WordSounds'

const unsureLabel = 'The model is unsure about one or more sounds in this word.'

export function PracticeSentence({ p }: { p: Practice }) {
  const menu = useWordMenu(p)
  const line = p.lines[p.index]
  const words = p.take?.pronunciation?.words
  const plain = p.target ? <MarkedSentence line={line} target={p.target} /> : line
  if (!words || p.busy || p.error) return plain

  // Keep punctuation and casing. For expanded numbers or unusual tokenization,
  // use the word menu only so a highlight never lands on a different word.
  const pieces = splitWords(line)
  if (
    pieces.length !== 2 * words.length + 1 ||
    words.some((w, i) => w && normalizeWord(w.text) !== normalizeWord(pieces[2 * i + 1]))
  )
    return plain

  return (
    <>
      {pieces.map((piece, i) => {
        const index = (i - 1) / 2
        const word = words[index]
        if (i % 2 === 0 || !word)
          return (
            <Fragment key={i}>
              {index === p.target?.word && normalizeWord(piece) === normalizeWord(p.target.text) ? (
                <mark>{piece}</mark>
              ) : (
                piece
              )}
            </Fragment>
          )
        const unsure = hasUnsureSound(word)
        const saved = p.isWordFavorite(index)
        const hint = (saved ? 'Saved word. ' : '') + 'Open pronunciation, playback and favorites.'
        return (
          <button
            key={i}
            className={'practiceWord' + (word.sounds?.some(differs) ? ' hasDifference' : '')}
            data-focus={p.take?.pronunciation?.focus === index || undefined}
            aria-label={'Practice ' + piece + ', word ' + (index + 1)}
            aria-description={(unsure ? unsureLabel + ' ' : '') + hint}
            title={(unsure ? unsureLabel + ' ' : '') + hint}
            aria-pressed={index === p.wordIndex}
            data-saved={saved || undefined}
            data-target={p.target?.word === index || undefined}
            {...menu.controls(index)}
          >
            {piece}
            {unsure && <UnsureMark />}
          </button>
        )
      })}
      {menu.popup}
    </>
  )
}

const messages = {
  uncertain: 'I couldn’t match enough words reliably. Try the full sentence again in a quiet spot.',
  unsupported: 'Choose a US voice for word feedback. UK voices support pitch and timing.',
  unavailable: 'Word feedback is unavailable. You can still compare pitch and timing.',
}

export function SoundComparison({ word }: { word: ScoredWord }) {
  const { sounds, stress } = word
  const [selected, setSelected] = useState(word.practice ?? 0)
  const study = useRef<HTMLDivElement>(null)
  const [capacity, setCapacity] = useState(32)
  useEffect(() => {
    if (!study.current) return
    // Keep the two IPA rows together. Allow for the row label and both slashes.
    const observer = new ResizeObserver(([entry]) =>
      setCapacity(Math.max(4, Math.floor((entry.contentRect.width - 90) / 35))),
    )
    observer.observe(study.current)
    return () => observer.disconnect()
  }, [])
  const sound = sounds?.[selected]
  if (!sounds || !sound) return <SoundTip word={word} />
  const ipa = ipaRows(word)
  const rows = Math.ceil(sounds.length / capacity)
  const perRow = Math.ceil(sounds.length / rows)
  const uncertain = hasUnsureSound(word)

  function cell(s: Sound, i: number, row: 'expected' | 'detected') {
    const status = differs(s)
      ? 'differentSound'
      : s.probable
        ? 'probableSoundCell'
        : s.detected === null
          ? 'unsureSound'
          : ''
    const label = row === 'expected' ? 'Sound ' : 'Estimate '
    const estimate = s.detected
      ? 'detected /' + s.detected + '/'
      : s.probable
        ? 'probable match'
        : 'model unsure'
    return (
      <td key={i} className={(i === selected ? 'currentSound ' : '') + status}>
        <button
          type="button"
          aria-label={label + (i + 1) + ', expected /' + s.expected + '/, ' + estimate}
          aria-pressed={i === selected}
          tabIndex={row === 'expected' ? 0 : -1}
          onClick={() => setSelected(i)}
        >
          {ipa[row][i]}
        </button>
      </td>
    )
  }

  return (
    <>
      <div className="soundStudy" ref={study}>
        <div className="ipaPanel">
          <div className="ipaViewport">
            <table className="ipaTable" aria-label={'IPA comparison for ' + word.text}>
              {Array.from({ length: rows }, (_, part) => {
                const start = part * perRow
                return (
                  <tbody key={start}>
                    {(['expected', 'detected'] as const).map((row) => (
                      <tr key={row} className={row === 'expected' ? 'ipaExpected' : 'ipaDetected'}>
                        <th scope="row">{row === 'expected' ? 'Expected' : 'Detected'}</th>
                        <td className="ipaSlash">/</td>
                        {sounds.slice(start, start + perRow).map((s, j) => cell(s, start + j, row))}
                        <td className="ipaSlash">/</td>
                      </tr>
                    ))}
                  </tbody>
                )
              })}
            </table>
          </div>
          <div className="ipaNote">
            IPA estimates · {sounds.some((s) => s.probable) && 'Dotted = probable match · '}
            {uncertain ? '? = model unsure · ' : ''}Tap a sound
          </div>
        </div>
        <div className="soundLesson">
          <SoundTip word={word} sound={sound} />
        </div>
      </div>
      {stress && (
        <div className="stressCue">
          <span className="stressPattern" aria-hidden="true">
            {Array.from({ length: stress.total }, (_, i) => (
              <i key={i} className={i + 1 === stress.syllable ? 'primaryBeat' : ''} />
            ))}
          </span>
          <span>
            <SectionHeading as="b" title="Word stress" /> · Syllable {stress.syllable} of{' '}
            {stress.total}
            {stress.ipa && ' /' + stress.ipa + '/'}
            {' · '}
            <StressAdvice match={stress.match} />
          </span>
        </div>
      )}
    </>
  )
}

export function WordFeedback({ p }: { p: Practice }) {
  const review = p.take?.pronunciation
  if (!review && !Array.from(p.takes.values()).some((t) => t.pronunciation?.status === 'ready'))
    return null
  const { wordIndex, word, player } = p
  const previous = wordIndex === undefined ? null : p.take?.previousGrades?.[wordIndex]
  const playing = player.playing && player.mode === 'word'
  const Icon = playing ? Square : Play
  return (
    <section className="pronunciation" aria-label="Pronunciation">
      <div className="wordTools">
        <SectionHeading as="strong" title="Pronunciation" />
        {review?.status === 'ready' && (
          <>
            <label className="picker wordPicker">
              <b>
                {word?.text ?? 'Choose a word'}
                {word && hasUnsureSound(word) && <UnsureMark />}
              </b>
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
                        {hasUnsureSound(w) ? ' ?' : ''}
                      </option>
                    ),
                )}
              </select>
            </label>
            {word && (
              <span className="wordGrade" title="Estimated pronunciation grade for the whole word">
                Word grade {previous != null && <>· Last {previous.toFixed(1)} → </>}
                {word.grade.toFixed(1)}/10
              </span>
            )}
            <div className="wordActions">
              {word && <SaveWord p={p} />}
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
          </>
        )}
      </div>
      <PassageIPA p={p} />
      {review &&
        (review.status !== 'ready' ? (
          <p role="note">{messages[review.status]}</p>
        ) : (
          <div aria-live="polite">
            {review.sound_check && (
              <div className="noFlag">
                {review.sound_check === 'unavailable'
                  ? 'Spark was unavailable. This take uses local sound estimates.'
                  : review.words?.some((w) => w?.sounds?.some((s) => s.probable === 'spark'))
                    ? 'Spark helped identify probable matches on this take.'
                    : 'Spark checked this take and found no additional matches.'}
              </div>
            )}
            {review.focus === null && !p.hasContrast && (
              <div className="noFlag">
                No clear word to flag. Choose any underlined word to explore its sounds.
              </div>
            )}
            {word && <SoundComparison key={p.index + '-' + wordIndex} word={word} />}
          </div>
        ))}
    </section>
  )
}
