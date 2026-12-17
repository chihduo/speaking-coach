import { memo, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { visitPanel } from './Report'
import { pitchPaths } from './pitchPaths'
import type { Phrase } from './takeArchive'
import type { Practice } from './usePractice'
import './PitchOverview.css'

// Each recording has its own speech boundaries. Keep the detailed chart's
// relative time, shared pitch scale and breaks between voiced sounds.
const Contours = memo(function Contours({ phrase }: { phrase: Phrase }) {
  const { ref, own } = pitchPaths(phrase.reference.profile, phrase.profile)
  return (
    <svg viewBox="0 0 1000 120" preserveAspectRatio="none" aria-hidden="true">
      <path d="M0 12H1000 M0 108H1000" className="pitchGuide" />
      <path d="M0 60H1000" className="pitchGuide middle" />
      <path className="curve reference" d={ref.map((p) => p.d).join(' ')} stroke="#079587" />
      <path className="curve take" d={own?.map((p) => p.d).join(' ')} stroke="#ee8055" />
    </svg>
  )
})

function fraction(button: HTMLButtonElement, x: number) {
  const plot = button.querySelector('svg')!.getBoundingClientRect()
  return Math.min(1, Math.max(0, (x - plot.left) / plot.width))
}

export function PitchOverview({ p }: { p: Practice }) {
  const list = useRef<HTMLDivElement>(null)
  const [target, setTarget] = useState<{ phrase: Phrase; at: number }>()
  const [expanded, setExpanded] = useState(false)
  const [clipped, setClipped] = useState(false)
  const recorded = useMemo(
    () => Array.from(p.takes.values()).sort((a, b) => a.sentence - b.sentence),
    [p.takes],
  )

  useLayoutEffect(() => {
    const box = list.current!
    const current = box.querySelector<HTMLElement>('[aria-current]')
    function reveal() {
      setClipped(box.scrollHeight > box.clientHeight)
      if (!current) return
      const top = current.offsetTop
      const bottom = top + current.offsetHeight
      if (top < box.scrollTop) box.scrollTop = top
      else if (bottom > box.scrollTop + box.clientHeight) box.scrollTop = bottom - box.clientHeight
    }
    reveal()
    const observer = new ResizeObserver(reveal)
    observer.observe(box)
    return () => observer.disconnect()
  }, [p.index, recorded, expanded])

  // Opening another sentence first restores its exact reference and take from
  // the archive. Wait for that pair before positioning the detailed chart.
  useLayoutEffect(() => {
    if (!target) return
    if (target.phrase === p.phrase) {
      if (!p.take && p.loading) return
      if (p.take) p.player.cueReference(target.at)
      visitPanel('pitch-comparison')
    }
    setTarget(undefined)
  }, [target, p])

  return (
    <section className="pitchOverview" aria-label="Passage pitch overview">
      <header className="row">
        <strong>Pitch overview</strong>
        <div className="legend">
          <span>Reference</span>
          <span className="mine">You</span>
        </div>
      </header>
      <div
        className="overviewLines"
        id="pitch-overview-lines"
        data-expanded={expanded || undefined}
        ref={list}
      >
        {recorded.map((phrase) => {
          const { sentence, text } = phrase
          const current = sentence === p.index
          return (
            <button
              key={sentence}
              type="button"
              aria-label={'Inspect pitch for sentence ' + (sentence + 1) + ', ' + text}
              aria-current={current || undefined}
              title={'Line ' + (sentence + 1) + ' · ' + text}
              onPointerMove={(event) => {
                if (event.pointerType !== 'mouse') return
                const at = fraction(event.currentTarget, event.clientX)
                event.currentTarget.style.setProperty('--at', at * 100 + '%')
              }}
              onPointerLeave={(event) => event.currentTarget.style.removeProperty('--at')}
              onClick={(event) => {
                const at = event.detail ? fraction(event.currentTarget, event.clientX) : 0
                if (!current) p.change({ index: sentence })
                setTarget({ phrase, at })
              }}
            >
              <span className="overviewPlot">
                <Contours phrase={phrase} />
                {current &&
                  Object.entries(p.player.positions).map(([part, position]) => (
                    <i key={part} className={part} style={{ left: position * 100 + '%' }} />
                  ))}
              </span>
              <span className="overviewLine">
                <b>Line {sentence + 1}</b>
                <span>{text}</span>
              </span>
            </button>
          )
        })}
      </div>
      <div className="overviewActions">
        <span>Select a point to open the pitch chart.</span>
        {(clipped || expanded) && (
          <button
            type="button"
            aria-controls="pitch-overview-lines"
            aria-expanded={expanded}
            onClick={() => setExpanded(!expanded)}
          >
            {expanded ? 'Show fewer lines' : 'Show all ' + recorded.length + ' lines'}
          </button>
        )}
      </div>
    </section>
  )
}
