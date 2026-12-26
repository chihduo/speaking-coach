import { useLayoutEffect, useRef } from 'react'
import {
  AudioLines,
  FileAudio2,
  Check,
  ChevronDown,
  FileText,
  RotateCcw,
  GraduationCap,
  LibraryBig,
  Pencil,
  Presentation,
  Star,
} from 'lucide-react'
import type { Section } from './scripts'
import { SectionHeading } from './SectionHelp'
import type { Practice } from './usePractice'

const icons = {
  lecture: GraduationCap,
  paper: Presentation,
  custom: FileText,
  original: FileAudio2,
}

function label(section: Section) {
  return section.role ? section.role + ' · ' + section.title : section.title
}

export function revealActive(list: HTMLElement, index: number) {
  const current = list.children[index] as HTMLElement
  if (
    current.offsetTop < list.scrollTop ||
    current.offsetTop + current.offsetHeight > list.scrollTop + list.clientHeight
  ) {
    list.scrollTop = Math.max(0, current.offsetTop - 4)
  }
}

export function ScriptPanel({
  p,
  edit,
  reset,
}: {
  p: Practice
  edit: () => void
  reset: () => void
}) {
  const scripts = useRef<HTMLDivElement>(null)
  const list = useRef<HTMLOListElement>(null)
  // Retire the old resize observer before the browser measures a shorter list.
  useLayoutEffect(() => {
    const choices = scripts.current!
    const sentences = list.current!
    const reveal = () => {
      revealActive(
        choices,
        p.sessions.slice(0, p.activeScript).filter((s) => !s.script.original?.course).length,
      )
      revealActive(sentences, p.index)
    }
    reveal()
    const observer = new ResizeObserver(reveal)
    observer.observe(sentences)
    return () => observer.disconnect()
  }, [p.activeScript, p.index, p.lines])

  function jump(index: number) {
    if (index !== p.index) p.change({ index })
  }

  function jumpToSection(index: number) {
    // Put the heading at the top, even when the section is already selected.
    const el = list.current!
    el.scrollTop = (el.children[index] as HTMLElement).offsetTop
    jump(index)
  }

  return (
    <aside className="card script" aria-label="Practice scripts">
      <header className="row">
        <SectionHeading as="h2" title="Practice scripts">
          <LibraryBig size={20} />
        </SectionHeading>
        <button className="link" disabled={p.busy} onClick={edit}>
          <Pencil size={15} /> Edit
        </button>
      </header>
      <div ref={scripts} className="library" role="group" aria-label="Script library">
        {p.sessions.map(({ script }, i) => {
          if (script.original?.course) return null
          const Icon = icons[script.kind]
          return (
            <button
              key={i}
              aria-pressed={i === p.activeScript}
              disabled={p.busy}
              onClick={() => p.selectScript(i)}
              title={script.title}
            >
              <Icon size={17} />
              <span>{script.title}</span>
              <small aria-hidden="true">{script.lines.length}</small>
            </button>
          )
        })}
      </div>
      <div className="progress">
        <div className="row">
          <span>
            {p.history.size === p.lines.length
              ? 'All sentences practiced'
              : `${p.history.size} of ${p.lines.length} practiced`}
          </span>
          {p.script.sections.length > 0 && (
            <label className="picker sectionPicker">
              Sections <ChevronDown size={14} />
              <select
                aria-label="Jump to section"
                disabled={p.busy}
                value=""
                onChange={(e) => jumpToSection(Number(e.target.value))}
              >
                <option value="" disabled>
                  Jump to section
                </option>
                {p.script.sections.map((part) => (
                  <option key={part.start} value={part.start}>
                    {label(part)}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
        <progress max={p.lines.length} value={p.history.size} aria-label="Sentences practiced" />
      </div>
      <ol
        ref={list}
        aria-label={p.script.title}
        className={p.script.kind === 'custom' || p.source ? undefined : 'builtIn'}
      >
        {p.lines.map((text, i) => {
          const section = p.script.sections.find((part) => part.start === i)
          return (
            <li key={i}>
              {section && <h3>{label(section)}</h3>}
              <button
                aria-current={i === p.index ? 'step' : undefined}
                className={(i === p.index ? 'current ' : '') + (p.history.has(i) ? 'done' : '')}
                onClick={() => jump(i)}
                disabled={p.busy}
              >
                <span className="number">
                  {p.history.has(i) ? <Check size={16} aria-label="Practiced" /> : i + 1}
                </span>
                <span className="line">{text}</span>
                {p.favorites.has(i) && (
                  <Star size={16} className="savedStar" fill="currentColor" aria-label="Favorite" />
                )}
                {i === p.index && <AudioLines size={19} />}
              </button>
            </li>
          )
        })}
      </ol>
      <div className="historyActions">
        <span>
          {p.storageWarning
            ? 'Storage issue'
            : 'This browser saves your latest take for each sentence.'}
        </span>
        <button
          className="link"
          disabled={p.busy}
          onClick={reset}
          aria-label={'Clear history for ' + p.script.title}
        >
          <RotateCcw size={14} /> Clear history
        </button>
      </div>
      {p.storageWarning && (
        <p className="warning" role="alert">
          {p.storageWarning}
        </p>
      )}
    </aside>
  )
}
