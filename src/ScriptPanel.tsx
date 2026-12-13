import { useEffect, useRef } from 'react'
import {
  AudioLines,
  Check,
  ChevronDown,
  FileText,
  Footprints,
  GraduationCap,
  LibraryBig,
  Pencil,
  Presentation,
} from 'lucide-react'
import type { Section } from './scripts'
import type { Practice } from './usePractice'

const icons = { sample: Footprints, lecture: GraduationCap, paper: Presentation, custom: FileText }

function label(section: Section) {
  return section.role ? section.role + ' · ' + section.title : section.title
}

function revealActive(list: HTMLElement, index: number) {
  const current = list.children[index] as HTMLElement
  if (
    current.offsetTop < list.scrollTop ||
    current.offsetTop + current.offsetHeight > list.scrollTop + list.clientHeight
  ) {
    list.scrollTop = Math.max(0, current.offsetTop - 4)
  }
}

export function ScriptPanel({ p, edit }: { p: Practice; edit: () => void }) {
  const scripts = useRef<HTMLDivElement>(null)
  const list = useRef<HTMLOListElement>(null)
  useEffect(() => {
    revealActive(scripts.current!, p.activeScript)
    revealActive(list.current!, p.index)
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
        <h2>
          <LibraryBig size={20} />
          Practice scripts
        </h2>
        <button className="link" disabled={p.busy} onClick={edit}>
          <Pencil size={15} /> Edit
        </button>
      </header>
      <div ref={scripts} className="library" role="group" aria-label="Script library">
        {p.sessions.map(({ script }, i) => {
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
            {p.takes.size === p.lines.length
              ? 'All sentences practiced'
              : `${p.takes.size} of ${p.lines.length} practiced`}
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
        <progress max={p.lines.length} value={p.takes.size} aria-label="Sentences practiced" />
      </div>
      <ol ref={list} aria-label={p.script.title}>
        {p.lines.map((text, i) => {
          const section = p.script.sections.find((part) => part.start === i)
          return (
            <li key={i}>
              {section && <h3>{label(section)}</h3>}
              <button
                aria-current={i === p.index ? 'step' : undefined}
                className={(i === p.index ? 'current ' : '') + (p.takes.has(i) ? 'done' : '')}
                onClick={() => jump(i)}
                disabled={p.busy}
              >
                <span className="number">
                  {p.takes.has(i) ? <Check size={16} aria-label="Practiced" /> : i + 1}
                </span>
                <span className="line">{text}</span>
                {i === p.index && <AudioLines size={19} />}
              </button>
            </li>
          )
        })}
      </ol>
    </aside>
  )
}
