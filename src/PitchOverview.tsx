import { memo, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { visitPanel } from './Report'
import { SectionHeading } from './SectionHelp'
import { pitchPaths } from './pitchPaths'
import type { Profile } from './session'
import type { Phrase } from './takeArchive'
import type { Practice } from './usePractice'
import './PitchOverview.css'

type PitchLine = Pick<Phrase, 'sentence' | 'text' | 'reference'> & { profile?: Profile }

// Each recording has its own speech boundaries. Keep the detailed chart's
// relative time, shared pitch scale and breaks between voiced sounds.
export const Contours = memo(function Contours({
  phrase,
}: {
  phrase: Pick<PitchLine, 'reference' | 'profile'>
}) {
  const { ref, own } = pitchPaths(phrase.reference.profile, phrase.profile)
  return (
    <svg viewBox="0 0 1000 120" preserveAspectRatio="none" aria-hidden="true">
      <path d="M0 12H1000 M0 108H1000" className="pitchGuide" />
      <path d="M0 60H1000" className="pitchGuide middle" />
      <path className="curve reference" d={ref.map((p) => p.d).join(' ')} stroke="#079587" />
      {own && <path className="curve take" d={own.map((p) => p.d).join(' ')} stroke="#ee8055" />}
    </svg>
  )
})

function fraction(button: HTMLButtonElement, x: number) {
  const plot = button.querySelector('svg')!.getBoundingClientRect()
  return Math.min(1, Math.max(0, (x - plot.left) / plot.width))
}

export function PitchOverview({ p }: { p: Practice }) {
  const list = useRef<HTMLDivElement>(null)
  const [target, setTarget] = useState<{ phrase: PitchLine; at: number }>()
  const [expanded, setExpanded] = useState(false)
  const [clipped, setClipped] = useState(false)
  // Preview only the selected reference. A saved take already includes its
  // exact reference, and the preview never counts as practice.
  const preview = useMemo(() => {
    if (!p.phrase && p.clip) return { sentence: p.index, text: p.lines[p.index], reference: p.clip }
  }, [p.phrase, p.clip, p.index, p.lines])
  const plots = useMemo(() => {
    const recordedAt = (take: Phrase) => take.attempts.at(-1)?.recordedAt ?? 0
    const saved = Array.from(p.takes.values()).sort(
      (a, b) => recordedAt(b) - recordedAt(a) || a.sentence - b.sentence,
    )
    return preview ? [preview, ...saved] : saved
  }, [p.takes, preview])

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
  }, [p.index, plots, expanded])

  // A preview is ready immediately. Other lines may need their archived audio.
  useLayoutEffect(() => {
    if (!target) return
    if (target.phrase === (p.phrase ?? preview)) {
      if (!p.clip && p.loading) return
      if (p.clip) p.player.cueReference(target.at)
      visitPanel('pitch-comparison')
    }
    setTarget(undefined)
  }, [target, p, preview])

  return (
    <section className="pitchOverview" aria-label="Passage pitch overview">
      <header className="row">
        <SectionHeading as="strong" title="Pitch overview" />
        <div className="legend">
          <span>Reference</span>
          {p.takes.size > 0 && <span className="mine">You</span>}
        </div>
      </header>
      <div
        className="overviewLines"
        id="pitch-overview-lines"
        data-expanded={expanded || undefined}
        ref={list}
      >
        {plots.map((phrase) => {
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
                <Contours phrase={current && p.take ? p.take : phrase} />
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
            {expanded ? 'Show fewer lines' : 'Show all ' + plots.length + ' lines'}
          </button>
        )}
      </div>
    </section>
  )
}
