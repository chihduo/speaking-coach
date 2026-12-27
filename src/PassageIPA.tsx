import { useLayoutEffect, useMemo, useRef } from 'react'
import { Volume2 } from 'lucide-react'
import { SectionHeading } from './SectionHelp'
import { hasUnsureSound } from './session'
import { ipaRows, probableNote } from './ipa'
import { IPAText } from './WordSounds'
import type { Phrase } from './takeArchive'
import type { Practice } from './usePractice'
import { isWordPlayback } from './usePlayback'

export function UnsureMark() {
  return (
    <sup className="unsureMark" aria-hidden="true">
      ?
    </sup>
  )
}

function recordedLines(takes: Phrase[]) {
  return takes.filter(
    (take) =>
      take.pronunciation?.status === 'ready' &&
      take.pronunciation.words?.some((w) => w?.sounds?.length),
  )
}

// Switching sentences can resize the banner above the passage. Chrome usually
// anchors the focused button, except at the top of the page where it can't
// scroll any farther up. Keep just enough banner height in that case.
function holdWord(button: HTMLElement, top: number) {
  const shift = button.getBoundingClientRect().top - top
  if (Math.abs(shift) < 1) return
  const shortage = -shift - window.scrollY
  const banner =
    shortage > 0 ? button.closest('.player')?.querySelector<HTMLElement>('.scene') : null
  if (banner) banner.style.minHeight = banner.getBoundingClientRect().height + shortage + 'px'
  const delta = button.getBoundingClientRect().top - top
  if (Math.abs(delta) >= 1) window.scrollBy({ top: delta, behavior: 'instant' })
  if (!banner) return
  const release = () => banner.style.removeProperty('min-height')
  window.addEventListener('resize', release, { once: true })
  return () => {
    window.removeEventListener('resize', release)
    release()
  }
}

export function PassageIPA({ p }: { p: Practice }) {
  const { index, wordIndex, takesByRecency, player } = p
  const list = useRef<HTMLDivElement>(null)
  const clicked = useRef<{ button: HTMLButtonElement; top: number } | null>(null)
  const compare = useRef(p.compareWord)
  useLayoutEffect(() => {
    compare.current = p.compareWord
  })
  // Playback updates the cursor every frame. Keep the passage markup stable.
  const lines = useMemo(
    () =>
      recordedLines(takesByRecency).map(({ sentence, pronunciation, reference, pairs }) => (
        <div
          className="passageLine"
          key={sentence}
          role="group"
          aria-label={'Sentence ' + p.lineNumber(sentence)}
        >
          <div className="passageLabels" aria-hidden="true">
            <span>Line {p.lineNumber(sentence)}</span>
            <span className="expected">Expected</span>
            <span className="detected">Detected</span>
          </div>
          <div className="passageWords">
            {pronunciation?.words?.map((word, position) => {
              const ipa = word?.sounds?.length ? ipaRows(word) : null
              const label = word?.text ?? reference.words?.[position]?.text ?? '…'
              const playable = !!ipa && !!pairs?.[position]
              const selected = sentence === index && position === wordIndex
              const name =
                label + ', sentence ' + p.lineNumber(sentence) + ', word ' + (position + 1)
              return (
                <button
                  type="button"
                  className="passageWord"
                  key={position}
                  aria-label={(playable ? 'Compare ' : 'Cannot compare ') + name}
                  aria-description={
                    ipa
                      ? 'Expected /' +
                        ipa.expected.join('') +
                        '/, detected /' +
                        ipa.detected.join('') +
                        '/' +
                        (word ? probableNote(word) : '')
                      : 'Sounds unavailable'
                  }
                  aria-current={selected || undefined}
                  title={
                    playable
                      ? 'Play the reference word, then your take'
                      : 'Word comparison unavailable'
                  }
                  disabled={!playable}
                  onClick={(event) => {
                    const button = event.currentTarget
                    clicked.current = { button, top: button.getBoundingClientRect().top }
                    compare.current(sentence, position)
                  }}
                >
                  <span className="passageText">
                    {label}
                    {word && hasUnsureSound(word) && <UnsureMark />}
                  </span>
                  {ipa && word ? (
                    <>
                      <span className="passageSounds expected">
                        <IPAText word={word} symbols={ipa.expected} />
                      </span>
                      <span className="passageSounds detected">
                        <IPAText word={word} symbols={ipa.detected} detected />
                      </span>
                    </>
                  ) : (
                    <>
                      <span>—</span>
                      <span>—</span>
                    </>
                  )}
                </button>
              )
            })}
          </div>
        </div>
      )),
    [takesByRecency, index, wordIndex, p.order],
  )

  useLayoutEffect(() => {
    const box = list.current
    const current = box?.querySelector<HTMLElement>('[aria-current]')
    const pick = clicked.current
    clicked.current = null
    if (!box || !current) return
    const pickedHere = pick?.button === current
    const release = pickedHere ? holdWord(current, pick.top) : undefined
    const line = current.closest<HTMLElement>('.passageLine')!
    let width = box.clientWidth
    const reveal = () => {
      // On rotation the navigation can wrap onto another row. Keep the
      // focused passage on screen without moving it during word comparisons.
      if (box.clientWidth !== width) {
        width = box.clientWidth
        const { top, bottom } = box.getBoundingClientRect()
        if (box.contains(document.activeElement) && top < innerHeight && bottom > 0)
          box.scrollIntoView({ block: 'nearest', behavior: 'instant' })
      }
      // Keep even a partially visible button under the pointer. The picker and
      // other panels still reveal their selection, as does a resize that hides it.
      if (
        pickedHere &&
        current.offsetTop < box.scrollTop + box.clientHeight &&
        current.offsetTop + current.offsetHeight > box.scrollTop
      )
        return
      const target = line.offsetHeight <= box.clientHeight ? line : current
      const top = target.offsetTop
      const bottom = top + target.offsetHeight
      if (top < box.scrollTop) box.scrollTop = top
      else if (bottom > box.scrollTop + box.clientHeight) box.scrollTop = bottom - box.clientHeight
    }
    reveal()
    const observer = new ResizeObserver(reveal)
    observer.observe(box)
    observer.observe(line)
    return () => {
      observer.disconnect()
      release?.()
    }
  }, [lines])

  const hasProbable = useMemo(
    () =>
      takesByRecency.some((t) =>
        t.pronunciation?.words?.some((word) => word?.sounds?.some((s) => s.probable)),
      ),
    [takesByRecency],
  )
  if (!lines.length) return null
  const playing = player.playing && isWordPlayback(player.mode)
  const part =
    playing &&
    (player.positions.reference != null
      ? 'expected'
      : player.positions.take != null
        ? 'detected'
        : undefined)
  return (
    <section className="passageIPA" aria-label="Passage IPA">
      <div className="passageHeading">
        <SectionHeading as="strong" title="Passage IPA" />
        {hasProbable && (
          <small>
            <span className="probableSound">Dotted underline</span> = probable match
          </small>
        )}
        <span>
          <Volume2 size={15} /> Select a word to hear the reference, then your take.
        </span>
      </div>
      <div className="passageList" ref={list} data-playing={part || undefined}>
        {lines}
      </div>
    </section>
  )
}
