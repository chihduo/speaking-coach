import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  Check,
  ClipboardList,
  FileText,
  LoaderCircle,
  Pause,
  Pencil,
  Play,
  Plus,
  Repeat,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react'
import { audio, audioError } from './audio'
import { readSegment } from './syncMedia'
import { useViewSetting } from './useViewSetting'
import { reviewTake } from './DailyPractice'
import { SectionHeading } from './SectionHelp'
import { chapterAt } from './exercises'
import { maxTranscriptChars } from './sentenceCuts'
import { clock, rate, recognize, seconds, type Line } from './original'
import { checkSavedLine } from './whisper'
import type { Span } from './scripts'
import type { Practice } from './usePractice'

const titles = {
  explanation: 'Explanation',
  edit: 'Edit exercise',
  transcript: 'Full transcript',
  remove: 'Remove lesson?',
}
export type LessonPanel = keyof typeof titles
type Props = { p: Practice; show: (panel: LessonPanel) => void }

export function LessonTools({ p, show, dialogOpen }: Props & { dialogOpen: boolean }) {
  const [loop, setLoop] = useState(false)
  const { player, busy } = p
  const repeat = loop && !dialogOpen && !busy && player.ended && player.mode === 'reference'
  useEffect(() => {
    if (!repeat) return
    const timer = window.setTimeout(() => player.replay('reference'), 650)
    return () => clearTimeout(timer)
  }, [repeat])
  useEffect(() => {
    if (dialogOpen || busy || player.mode !== 'reference') setLoop(false)
  }, [dialogOpen, busy, player.mode])
  useEffect(() => {
    function stop() {
      if (document.hidden) setLoop(false)
    }
    document.addEventListener('visibilitychange', stop)
    return () => document.removeEventListener('visibilitychange', stop)
  }, [])
  const count = p.course!.exercises[p.index].examples.length
  return (
    <div className="lessonTools">
      {!p.source?.metadata.video && (
        <button disabled={busy} onClick={() => show('explanation')}>
          Explanation
        </button>
      )}
      <button disabled={busy || !p.clip} onClick={() => player.replay('reference')}>
        <Play size={15} />
        Demonstration
      </button>
      <button
        disabled={busy || !p.clip}
        aria-pressed={loop}
        onClick={() => {
          setLoop(!loop)
          if (!loop && !player.reference.playing) player.replay('reference')
        }}
      >
        <Repeat size={16} />
        Loop
      </button>
      <button disabled={busy} onClick={() => show('edit')} aria-label="Edit exercise">
        <Pencil size={14} />
        Edit{count > 1 && <span> · {count} examples</span>}
      </button>
    </div>
  )
}

const keepOne = 'Keep one exercise. Add or restore another first.'

function RemoveExercise({
  p,
  index,
  onRemove,
}: {
  p: Practice
  index: number
  onRemove?: () => void
}) {
  const label = p.guided ? 'Remove exercise' : 'Remove sentence from practice'
  const last = p.order.length === 1
  return (
    <button
      className="icon removeLine"
      aria-label={label + ' ' + p.lineNumber(index)}
      title={last ? keepOne : label}
      disabled={p.busy || last}
      onClick={() => {
        onRemove?.()
        p.setLessonRemoved('exercise', index, true)
      }}
    >
      <Trash2 size={16} />
    </button>
  )
}

export function LessonSidebar({ p, show }: Props) {
  const { reviewCourse: review, setReviewCourse: setReview } = p
  const [query, setQuery] = useViewSetting<string>(p.sessions[p.activeScript].id + '.find', '')
  const label = p.guided ? 'Exercises' : 'Sentences'
  const find = p.guided ? 'Find an exercise' : 'Find a sentence'
  const exercises = p.course!.exercises
  const rows = p.order
    .map((index) => ({
      text: p.lines[index],
      index,
      group: exercises[index].status === 'earlier' ? 'Earlier clips' : exercises[index].group,
      attempt: p.history.get(index),
    }))
    .filter(
      (row) =>
        (!review || reviewTake(row.attempt)) &&
        row.text.toLowerCase().includes(query.trim().toLowerCase()),
    )
  const list = useRef<HTMLOListElement>(null)
  useLayoutEffect(() => {
    const box = list.current!
    const active = box.querySelector<HTMLElement>('[aria-current="step"]')?.closest('li')
    if (
      active &&
      (active.offsetTop < box.scrollTop ||
        active.offsetTop + active.offsetHeight > box.scrollTop + box.clientHeight)
    )
      box.scrollTop = Math.max(0, active.offsetTop - 4)
  }, [p.index, p.order, review, query])
  return (
    <aside className="card script dailySidebar" aria-label="Lesson exercises">
      <header className="row">
        <SectionHeading as="h2" title={label}>
          <ClipboardList size={19} />
        </SectionHeading>
        <button className="link" disabled={p.busy} onClick={() => show('transcript')}>
          <FileText size={15} />
          Full transcript
        </button>
      </header>
      <div className="progress">
        {p.history.size} of {p.order.length} practiced
        <progress max={p.order.length} value={p.history.size} aria-label={label + ' practiced'} />
      </div>
      <div className="dailyTabs">
        <button aria-pressed={!review} onClick={() => setReview(false)}>
          {label}
        </button>
        <button aria-pressed={review} onClick={() => setReview(true)}>
          Review mistakes
        </button>
      </div>
      <label className="lessonFind">
        <Search size={16} />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label={find}
          placeholder={find}
        />
      </label>
      <ol ref={list}>
        {rows.map(({ text, index, group, attempt }, j) => (
          <li key={index}>
            {group !== rows[j - 1]?.group && <h3>{group}</h3>}
            <div className="lessonExerciseRow">
              <button
                aria-current={p.index === index ? 'step' : undefined}
                disabled={p.busy}
                className={(p.index === index ? 'current ' : '') + (attempt ? 'done' : '')}
                onClick={() => {
                  if (p.index !== index) p.change({ index })
                  if (matchMedia('(max-width:850px)').matches)
                    document.querySelector('.dailyHeading')?.scrollIntoView({ block: 'start' })
                }}
              >
                <span className="number">
                  {attempt ? <Check size={15} /> : p.lineNumber(index)}
                </span>
                <span className="line">{text}</span>
                {attempt?.scores?.overall != null && (
                  <strong className={reviewTake(attempt) ? 'dailyWeak' : ''}>
                    {attempt.scores.overall.toFixed(1)}
                  </strong>
                )}
              </button>
              <RemoveExercise p={p} index={index} />
            </div>
          </li>
        ))}
        {!rows.length && (
          <li className="dailyEmpty">
            No matching {label.toLowerCase()}
            {review ? ' to review' : ''}.
          </li>
        )}
      </ol>
      {exercises.some((e) => e.removed) && (
        <small className="lessonRestoreHint">Restore from Full transcript → Removed.</small>
      )}
      <div className="dailyFooter">
        <span>{p.script.original?.youtube?.source}</span>
        <button className="link" disabled={p.busy} onClick={() => show('remove')}>
          <Trash2 size={14} />
          Remove lesson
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

// An explanation can be much longer than a scored exercise. Read only the
// selected interval and keep its transport independent of the learner's take.
function Preview({ p, range: [from, to] }: { p: Practice; range: Span }) {
  const video = useRef<HTMLVideoElement>(null)
  const [error, setError] = useState('')
  const [ready, setReady] = useState(false)
  const [playing, setPlaying] = useState(false)
  const [position, setPosition] = useState(0)
  const transport = useRef<{ play: (at: number) => void; pause: () => void } | undefined>(undefined)
  const length = to - from
  useEffect(() => {
    const node = video.current
    const file = p.video
    if (!node || !file) return
    const url = typeof file === 'string' ? file : URL.createObjectURL(file)
    node.src = url
    return () => {
      node.pause()
      node.removeAttribute('src')
      node.load()
      if (typeof file !== 'string') URL.revokeObjectURL(url)
    }
  }, [p.video])
  useEffect(() => {
    const work = new AbortController()
    const { signal } = work
    const node = video.current
    let source: AudioBufferSourceNode | undefined
    let frame = 0
    function pause() {
      if (source) {
        source.onended = null
        source.stop()
        source.disconnect()
        source = undefined
      }
      cancelAnimationFrame(frame)
      node?.pause()
      setPlaying(false)
    }
    async function load() {
      const ctx = await audio()
      const media = await p.source!.load()
      const raw = await readSegment(media.audio, from, to, signal)
      if (signal.aborted) return
      const samples = new Int16Array(raw)
      const buffer = ctx.createBuffer(1, samples.length, rate)
      const data = buffer.getChannelData(0)
      for (let i = 0; i < samples.length; i++) data[i] = samples[i] / 32768
      function play(at: number) {
        pause()
        if (at >= length - 0.01) at = 0
        source = ctx.createBufferSource()
        source.buffer = buffer
        const gain = ctx.createGain()
        gain.gain.value = p.videoVolume / 100
        source.connect(gain).connect(ctx.destination)
        source.onended = () => {
          pause()
          setPosition(length)
        }
        if (node) {
          node.currentTime = from + at
          void node.play().catch(() => {})
        }
        const start = ctx.currentTime - at
        function tick() {
          const elapsed = Math.min(length, ctx.currentTime - start)
          setPosition(elapsed)
          if (node && !node.seeking && Math.abs(node.currentTime - from - elapsed) > 0.15)
            node.currentTime = from + elapsed
          frame = requestAnimationFrame(tick)
        }
        setPlaying(true)
        source.start(0, at)
        tick()
      }
      transport.current = { play, pause }
      setReady(true)
      play(0)
    }
    load().catch((e) => {
      if (!signal.aborted) setError(audioError(e))
    })
    const hide = () => {
      if (document.hidden) pause()
    }
    document.addEventListener('visibilitychange', hide)
    return () => {
      work.abort()
      pause()
      document.removeEventListener('visibilitychange', hide)
    }
  }, [from, to])
  return (
    <div className="lessonPreview">
      {p.video && <video muted playsInline ref={video} aria-label="Lesson preview" />}
      {error ? (
        <p role="alert">{error}</p>
      ) : (
        <div className="row">
          <button
            className="solid"
            aria-label={playing ? 'Pause preview' : 'Play preview'}
            disabled={!ready}
            onClick={() =>
              playing ? transport.current?.pause() : transport.current?.play(position)
            }
          >
            {!ready ? (
              <LoaderCircle className="spin" size={16} />
            ) : playing ? (
              <Pause size={16} />
            ) : (
              <Play size={16} />
            )}
          </button>
          {clock(from + position)}
          <input
            type="range"
            min={0}
            max={length}
            step="any"
            value={position}
            aria-label="Preview position"
            disabled={!ready}
            onChange={(e) => {
              const at = e.target.valueAsNumber
              if (playing) transport.current?.play(at)
              else {
                setPosition(at)
                if (video.current) video.current.currentTime = from + at
              }
            }}
          />
          {clock(to)}
        </div>
      )}
    </div>
  )
}

type TranscriptLine = Line & { index: number }
type ListView = 'transcript' | 'exercise' | 'removed'

function LessonLines({
  p,
  transcript,
  query,
  search,
  preview,
  add,
}: {
  p: Practice
  transcript?: TranscriptLine[]
  query: string
  search: (query: string) => void
  preview: (range?: Span) => void
  add: (line: Line) => void
}) {
  const [view, setView] = useState<ListView>('transcript')
  const { exercises, removedTranscript } = p.course!
  const hidden = new Set(removedTranscript)
  const removed = exercises.flatMap((exercise, index) => (exercise.removed ? [index] : []))
  const count = hidden.size + removed.length
  const tabs = {
    transcript: 'Transcript',
    exercise: p.guided ? 'Exercises' : 'Practice',
    removed: 'Removed' + (count ? ' (' + count + ')' : ''),
  }
  const exerciseRows = (indices: number[]) =>
    indices.map((index) => {
      const [start, end] = p.script.original!.ranges[index]
      return { index, start, end, text: p.lines[index], kind: 'exercise' as const }
    })
  const transcriptRows = (transcript ?? [])
    .filter((line) => hidden.has(line.index) === (view === 'removed'))
    .map((line) => ({ ...line, kind: 'transcript' as const }))
  const rows =
    view === 'exercise'
      ? exerciseRows(p.order)
      : view === 'removed'
        ? [...transcriptRows, ...exerciseRows(removed)]
        : transcriptRows
  const term = query.trim().toLowerCase()
  const results = rows.filter((row) => row.text.toLowerCase().includes(term))
  const searchLabel = 'Search ' + (view === 'removed' ? 'removed items' : tabs[view].toLowerCase())
  return (
    <>
      <div className="dailyTabs lessonLists" role="group" aria-label="Lesson lists">
        {(Object.keys(tabs) as ListView[]).map((tab) => (
          <button
            key={tab}
            aria-pressed={view === tab}
            onClick={() => {
              if (tab === view) return
              preview()
              search('')
              setView(tab)
            }}
          >
            {tabs[tab]}
          </button>
        ))}
      </div>
      <p className="lessonListHint">
        {view === 'transcript'
          ? 'Use + to add an exercise. The trash button removes the line from the transcript only.'
          : view === 'removed'
            ? 'Restore items to their original positions. Recordings and favorites are kept.'
            : p.order.length === 1
              ? keepOne
              : 'Removing an item from practice keeps the transcript, recordings and favorites.'}
      </p>
      <label className="lessonFind">
        <Search size={17} />
        <input
          type="search"
          aria-label={searchLabel}
          placeholder={searchLabel}
          value={query}
          onChange={(e) => search(e.target.value)}
        />
      </label>
      <div className="lessonTranscript" key={view}>
        {!transcript && view !== 'exercise' && 'Loading transcript…'}
        {results.map((line) => {
          const { index, start, end, text, kind } = line
          const source = kind === 'transcript'
          const label = source ? 'Transcript' : p.guided ? 'Exercise' : 'Practice'
          const restore = source
            ? 'Restore to transcript'
            : p.guided
              ? 'Restore exercise'
              : 'Restore to practice'
          return (
            <div className="row" key={kind + index}>
              <button
                className="transcriptPreview"
                aria-label={'Play at ' + clock(start)}
                onClick={() => preview([start, end])}
              >
                <Play size={13} />
                {clock(start)}
              </button>
              <span>
                {view === 'removed' && <small>{label}</small>}
                {view === 'exercise' && (
                  <small>
                    {label} {p.lineNumber(index)} · {exercises[index].group}
                  </small>
                )}
                {text}
              </span>
              <div className="lessonLineActions">
                {view === 'removed' ? (
                  <button
                    className="link"
                    title={restore}
                    aria-label={restore + ' at ' + clock(start)}
                    disabled={p.busy}
                    onClick={() => {
                      preview()
                      p.setLessonRemoved(kind, index, false)
                    }}
                  >
                    <RotateCcw size={15} /> Restore
                  </button>
                ) : source ? (
                  <>
                    <button
                      className="icon"
                      title="Add as exercise"
                      aria-label={'Add exercise at ' + clock(start)}
                      disabled={p.busy}
                      onClick={() => add(line)}
                    >
                      <Plus size={17} />
                    </button>
                    <button
                      className="icon removeLine"
                      title="Remove from transcript"
                      aria-label={'Remove from transcript at ' + clock(start)}
                      disabled={p.busy}
                      onClick={() => {
                        preview()
                        p.setLessonRemoved('transcript', index, true)
                      }}
                    >
                      <Trash2 size={16} />
                    </button>
                  </>
                ) : (
                  <RemoveExercise p={p} index={index} onRemove={() => preview()} />
                )}
              </div>
            </div>
          )
        })}
        {!results.length && (transcript || view === 'exercise') && (
          <p role="status">
            {term
              ? 'No matching lines.'
              : view === 'removed'
                ? 'No removed items.'
                : 'No transcript lines. Check Removed to restore a line.'}
          </p>
        )}
      </div>
    </>
  )
}

export function LessonDialog({
  p,
  panel,
  close,
  linked,
}: {
  p: Practice
  panel: LessonPanel
  close: () => void
  linked: boolean
}) {
  const modal = useRef<HTMLDialogElement>(null)
  const { chapters, exercises } = p.course!
  const exercise = exercises[p.index]
  const title = panel === 'edit' && !p.guided ? 'Edit sentence' : titles[panel]
  const source = p.script.original!
  const current = source.ranges[p.index]
  const chapter = chapters[exercise.chapter]
  const end = chapters[exercise.chapter + 1]?.start ?? source.duration
  const context: Span =
    end - chapter.start <= 210
      ? [chapter.start, end]
      : [Math.max(chapter.start, current[0] - 60), Math.min(end, current[1] + 40)]
  const [preview, setPreview] = useState<Span | undefined>(
    panel === 'explanation' ? context : undefined,
  )
  const [error, setError] = useState('')
  const [query, setQuery] = useState('')
  const [transcript, setTranscript] = useState<TranscriptLine[]>()
  const [added, setAdded] = useState(false)
  const [suggestion, setSuggestion] = useState('')
  const [checking, setChecking] = useState(false)
  const [text, setText] = useState(p.lines[p.index])
  const [from, setFrom] = useState(String(current[0]))
  const [to, setTo] = useState(String(current[1]))
  const range: Span = [Number(from), Number(to)]
  const editing = panel === 'edit' || added
  const changed = added || text.trim() !== p.lines[p.index] || String(range) !== String(current)
  const valid =
    !!from &&
    !!to &&
    range[0] >= 0 &&
    range[1] <= source.duration &&
    range[1] - range[0] >= 0.2 &&
    range[1] - range[0] <= 45
  const problem = !valid
    ? 'Choose a clip between 0.2 and 45 seconds within the video.'
    : !/[a-z0-9]/i.test(text) || text.trim().length > maxTranscriptChars
      ? 'Enter up to ' + maxTranscriptChars + ' characters of spoken English.'
      : ''
  useEffect(() => {
    const node = modal.current!
    node.showModal()
    // For podcasts the practice lines are the transcript. An older media
    // file may still have the pre-repair cuts. Guided lessons need the full
    // source, including the instructor's explanations.
    if (panel === 'transcript' && !p.guided) {
      setTranscript(
        p.lines.flatMap((text, i) => {
          if (p.course!.exercises[i].status || p.course!.exercises[i].group === 'My exercises')
            return []
          const [start, end] = source.ranges[i]
          return [{ text, start, end, index: i }]
        }),
      )
    } else if (panel === 'transcript')
      p.source!.load()
        .then((m) => setTranscript((m.transcript ?? []).map((line, index) => ({ ...line, index }))))
        .catch((e) => {
          setTranscript([])
          setError(audioError(e))
        })
    return () => node.close()
  }, [])
  const originalText = p.lines[p.index]
  const protect =
    p.history.has(p.index) || Array.from(p.wordFavorites.values()).some((w) => w.index === p.index)
  useEffect(() => {
    if (
      panel !== 'edit' ||
      p.guided ||
      !p.canTranscribe ||
      source.youtube?.source !== 'Whisper' ||
      exercise.status ||
      exercise.group === 'My exercises' ||
      !p.source
    )
      return
    const controller = new AbortController()
    const { signal } = controller
    const [start, end] = current
    const load = p.source.load
    async function check() {
      const media = await load()
      if (!media.transcript || signal.aborted) return
      const proposal = await checkSavedLine(
        { text: originalText, start, end },
        media.transcript,
        media.wordTimes,
        source.duration,
        async (from, to) => {
          signal.throwIfAborted()
          setChecking(true)
          const bytes = await readSegment(media.audio, from, to, signal)
          return recognize(new Uint8Array(bytes), from, signal)
        },
      )
      if (!signal.aborted && proposal && proposal.length <= maxTranscriptChars)
        setSuggestion(proposal)
    }
    void check()
      .catch(() => {
        if (!signal.aborted)
          setError('Couldn’t check this line. You can still preview and edit it.')
      })
      .finally(() => {
        if (!signal.aborted) setChecking(false)
      })
    return () => controller.abort()
  }, [panel, p.guided, p.canTranscribe, p.source, current, originalText, exercise.group])
  function select([start, end]: Span) {
    setPreview(undefined)
    setFrom(String(seconds(start)))
    setTo(String(Math.min(source.duration, seconds(end))))
  }
  async function save(copy = false) {
    try {
      const c = chapterAt(chapters, range[0])
      const updated =
        added || copy
          ? { group: 'My exercises', chapter: c, examples: [] }
          : {
              ...exercise,
              chapter: c,
              examples: text.trim() === p.lines[p.index] ? exercise.examples : [],
            }
      await p.saveExercise(copy ? suggestion : text.trim(), range, updated, added || copy)
      close()
    } catch (e) {
      setError(audioError(e))
    }
  }
  return (
    <dialog
      className="lessonModal"
      aria-label={title}
      ref={modal}
      onCancel={(e) => {
        e.preventDefault()
        if (!p.storing) close()
      }}
    >
      <header className="row">
        <h2>{added ? 'Add exercise' : title}</h2>
        <button className="icon" aria-label="Close" disabled={p.storing} onClick={close}>
          <X size={19} />
        </button>
      </header>
      {panel === 'explanation' && (
        <p>
          {chapter.title} · {clock(context[0])} – {clock(context[1])}
        </p>
      )}
      {preview && <Preview key={String(preview)} p={p} range={preview} />}
      {panel === 'explanation' && (
        <footer>
          <button className="solid" onClick={close}>
            Back to exercise
          </button>
        </footer>
      )}
      {editing && (
        <>
          {!added && exercise.examples.length > 1 && (
            <label>
              Demonstration
              <select
                aria-label="Choose demonstration"
                value={exercise.examples.findIndex((s) => String(s) === String(range))}
                onChange={(e) => {
                  const example = exercise.examples[Number(e.target.value)]
                  select(example)
                  setPreview(example)
                }}
              >
                <option value={-1} disabled>
                  Custom timing
                </option>
                {exercise.examples.map((s, i) => (
                  <option key={i} value={i}>
                    Example {i + 1} · {clock(s[0])} · {(s[1] - s[0]).toFixed(2)}s
                  </option>
                ))}
              </select>
            </label>
          )}
          <label>
            Exercise text
            <textarea rows={2} value={text} onChange={(e) => setText(e.target.value)} />
          </label>
          <div className="lessonTimes">
            <label>
              From (s)
              <input
                type="number"
                step=".01"
                value={from}
                onChange={(e) => {
                  setPreview(undefined)
                  setFrom(e.target.value)
                }}
              />
            </label>
            <label>
              To (s)
              <input
                type="number"
                step=".01"
                value={to}
                onChange={(e) => {
                  setPreview(undefined)
                  setTo(e.target.value)
                }}
              />
            </label>
            <button
              className="outline"
              disabled={!valid}
              onClick={() => setPreview(preview ? undefined : range)}
            >
              {preview ? 'Stop preview' : 'Preview'}
            </button>
          </div>
          {!changed && checking && <p role="status">Checking short words with local Whisper…</p>}
          {!changed && suggestion && (
            <div className="transcriptSuggestion" role="status">
              <strong>Whisper suggests</strong>
              <p>{suggestion}</p>
              {protect && (
                <p>Practice a copy to keep your original recording, scores and bookmarks.</p>
              )}
              <button
                className="outline"
                disabled={p.busy}
                onClick={() => (protect ? void save(true) : setText(suggestion))}
              >
                {protect ? 'Practice corrected copy' : 'Use suggestion'}
              </button>
            </div>
          )}
          {problem ? (
            <p role="alert">{problem}</p>
          ) : (
            !added &&
            changed && (
              <p className="notice">
                Saving resets this exercise’s recording and scores. Changing its text also removes
                its word bookmarks. Other exercises stay intact.
              </p>
            )
          )}
          <footer>
            {added && (
              <button
                className="link"
                disabled={p.storing}
                onClick={() => {
                  setAdded(false)
                  setPreview(undefined)
                }}
              >
                Transcript
              </button>
            )}
            <button
              className="solid"
              disabled={!!problem || !changed || p.storing}
              onClick={() => save()}
            >
              {added ? 'Add exercise' : 'Save changes'}
            </button>
          </footer>
        </>
      )}
      {panel === 'transcript' && !editing && (
        <LessonLines
          p={p}
          transcript={transcript}
          preview={setPreview}
          query={query}
          search={setQuery}
          add={(line) => {
            setText(line.text)
            select([line.start, line.end])
            setAdded(true)
          }}
        />
      )}
      {panel === 'remove' && (
        <>
          <p>
            Remove “{p.script.title}” and its saved media, recordings, scores and bookmarks{' '}
            {linked ? 'from your linked devices' : 'from this browser'}? Other lessons and your
            studio stay intact.
          </p>
          <footer>
            <button className="outline" disabled={p.storing} onClick={close}>
              Cancel
            </button>
            <button
              className="solid stop"
              disabled={p.storing}
              onClick={async () => {
                if (await p.removeOriginal()) {
                  close()
                  window.scrollTo(0, 0)
                } else setError('Couldn’t remove this lesson. Try again.')
              }}
            >
              Remove
            </button>
          </footer>
        </>
      )}
      {error && (
        <p className="warning" role="alert">
          {error}
        </p>
      )}
    </dialog>
  )
}
