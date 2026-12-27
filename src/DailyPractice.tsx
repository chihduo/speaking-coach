import { practiceHistory, practiceOrder, sentenceNumber } from './sentenceCuts'
import { useEffect, useRef, useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  CalendarCheck,
  Check,
  Clock3,
  ExternalLink,
  ListVideo,
  LoaderCircle,
  Play,
  RefreshCw,
  Search,
  X,
} from 'lucide-react'
import { api, request } from './session'
import { audioError } from './audio'
import type { Practice } from './usePractice'
import type { LastAttempt, Session } from './practiceStorage'
import { catalog } from './dailyCatalog'
import courses from './courseCatalogs.json'
import { latestLesson, lessonsFor, type PlaylistMode } from './practiceModes'
import { useViewSetting } from './useViewSetting'
import { CourseHeading } from './SectionHelp'
import { clock, transcribe, youtubeMedia } from './original'
import { prepareLesson } from './exercises'

type Lesson = (typeof catalog)[number]
const catalogs: Record<string, Lesson[]> = { daily: catalog, ...courses }
const cacheKey = (mode: PlaylistMode) =>
  'speaking-coach.' +
  mode.id +
  '.catalog.' +
  (mode.id === 'daily' ? 'v1' : mode.playlists.map((p) => p.id).join('.'))
const label = (n: number) => String(n).padStart(2, '0')
const time = (n: number) =>
  n < 3600 ? clock(n) : Math.floor(n / 3600) + ':' + clock(n % 3600).padStart(5, '0')
const date = (n: number) =>
  new Date(n).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
export function reviewTake(take?: LastAttempt) {
  return (take?.scores?.overall ?? 10) < 8 || !!take?.grades?.some((v) => v != null && v < 7)
}
export function loadCatalog(mode: PlaylistMode): Lesson[] {
  try {
    const saved = JSON.parse(localStorage.getItem(cacheKey(mode)) ?? 'null')
    if (
      Array.isArray(saved) &&
      saved.length &&
      saved.every((e) => /^[\w-]{11}$/.test(e?.id) && typeof e.title === 'string' && e.duration > 0)
    )
      return saved
  } catch {
    /* The built-in list remains available without storage. */
  }
  return catalogs[mode.id] ?? []
}

function Cover({ lesson }: { lesson: Lesson }) {
  const el = useRef<HTMLDivElement>(null)
  const [image, setImage] = useState('')
  useEffect(() => {
    const controller = new AbortController()
    const watch = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return
      watch.disconnect()
      request('playlists/thumbnail', { id: lesson.id }, controller.signal)
        .then((res) => res.blob())
        .then((blob) => {
          if (controller.signal.aborted) return
          const reader = new FileReader()
          reader.onload = () => {
            if (!controller.signal.aborted) setImage(String(reader.result))
          }
          reader.readAsDataURL(blob)
        })
        .catch(() => {})
    })
    watch.observe(el.current!)
    return () => {
      controller.abort()
      watch.disconnect()
    }
  }, [lesson.id])
  return (
    <div className="dailyCover" ref={el}>
      {image ? <img src={image} alt="" /> : <ListVideo size={29} />}
      <span>{time(lesson.duration)}</span>
    </div>
  )
}

function summary(lesson: Lesson, i: number, sessions: Session[]) {
  const session = sessions.find(
    (s) => s.script.original?.course && s.script.original.youtube?.id === lesson.id,
  )
  const takes = session ? Array.from(practiceHistory(session).values()) : []
  const scores = takes.flatMap((t) => (t.scores?.overall == null ? [] : [t.scores.overall]))
  const average = scores.length
    ? (scores.reduce((a, b) => a + b, 0) / scores.length).toFixed(1)
    : undefined
  const total = session ? practiceOrder(session.script).length : 0
  const practiced = takes.length
  const last = Math.max(0, ...takes.map((t) => t.recordedAt ?? 0))
  return {
    lesson,
    session,
    total,
    practiced,
    last,
    average,
    num: label(i + 1),
    review: takes.filter(reviewTake).length,
    completed: !!total && practiced === total,
  }
}

const filters = ['All lessons', 'In progress', 'Completed', 'Review']
export function PlaylistPractice({
  mode,
  p,
  back,
  available,
  linked,
  block,
}: {
  mode: PlaylistMode
  p: Practice
  back: () => void
  available: boolean
  linked: boolean
  block: (value: boolean) => void
}) {
  const [list, setList] = useState(() => loadCatalog(mode))
  const [filter, setFilter] = useViewSetting<number>(mode.id + '.filter', 0)
  const [search, setSearch] = useViewSetting<string>(mode.id + '.search', '')
  const [error, setError] = useState('')
  const [refreshing, setRefreshing] = useState(false)
  const [importing, setImporting] = useState<Lesson>()
  const [stage, setStage] = useState('')
  const [progress, setProgress] = useState(0)
  const controller = useRef<AbortController | undefined>(undefined)
  const modal = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    if (!list.length && available) void refresh()
    return () => controller.current?.abort()
  }, [available])
  useEffect(() => {
    if (importing) modal.current?.showModal()
    else modal.current?.close()
  }, [importing])
  async function refresh() {
    setError('')
    setRefreshing(true)
    const work = new AbortController()
    controller.current = work
    try {
      const entries = await api<Lesson[]>(
        'playlists?module=' + encodeURIComponent(mode.id),
        undefined,
        work.signal,
      )
      setList(entries)
      try {
        localStorage.setItem(cacheKey(mode), JSON.stringify(entries))
      } catch {
        // The refreshed index can still be used without local storage.
      }
    } catch (e) {
      if (!work.signal.aborted) setError(audioError(e))
    } finally {
      setRefreshing(false)
    }
  }
  // Keep an imported lesson accessible if the channel later removes it.
  const all = [...list]
  const saved = lessonsFor(p.sessions, mode.id)
  for (const { script } of saved) {
    const video = script.original?.youtube
    if (video && script.original?.course && !all.some((e) => e.id === video.id))
      all.push({ id: video.id, title: script.title, duration: script.original.duration })
  }
  const rows = all.map((l, i) => summary(l, i, saved))
  const latest = latestLesson(saved)
  const featured =
    (latest && rows.find((r) => r.session === latest)) ??
    rows.find((r) => r.lesson.id === mode.firstLesson) ??
    rows[0]
  const sentences = mode.strategy === 'sentences'
  const shown = rows.filter(
    (r) =>
      [true, r.session && !r.completed, r.completed, r.review > 0][filter] &&
      (r.num + ' ' + r.lesson.title).toLowerCase().includes(search.toLowerCase().trim()),
  )
  const disabled = p.busy || refreshing || !!importing

  async function open({ lesson, session }: ReturnType<typeof summary>, review = false) {
    if (disabled) return
    if (session) {
      const index = review
        ? (practiceOrder(session.script).find((i) => reviewTake(session.history.get(i))) ?? -1)
        : -1
      p.openCourse(session.id, index >= 0 ? index : undefined)
      window.scrollTo(0, 0)
      return
    }
    const work = new AbortController()
    controller.current = work
    const { signal } = work
    setError('')
    block(true)
    setImporting(lesson)
    setStage('Looking for English captions…')
    setProgress(0)
    try {
      const video = await youtubeMedia(
        lesson.id,
        signal,
        (bytes, total) => {
          setStage(
            'Downloading · ' +
              (bytes / 1e6).toFixed(1) +
              (total ? ' of ' + (total / 1e6).toFixed(1) : '') +
              ' MB',
          )
          if (total) setProgress(Math.min(1, bytes / total))
        },
        true,
      )
      signal.throwIfAborted()
      setStage('Matching the transcript to the audio…')
      setProgress(0)
      const draft = await transcribe(
        video.file,
        video.companion,
        signal,
        (done, total) => {
          setStage(
            done === total
              ? 'Checking short words…'
              : 'Transcribing · ' + clock(done) + ' of ' + clock(total),
          )
          setProgress(done / total)
        },
        video.words,
        true,
      )
      signal.throwIfAborted()
      const { course, lines } = prepareLesson(mode, draft, video.chapters)
      setStage('Saving ' + lines.length + (sentences ? ' sentences…' : ' exercises…'))
      await p.saveOriginal(
        lesson.title.slice(0, 80),
        lines.map((l) => l.text),
        {
          youtube: { id: lesson.id, source: video.words.length ? video.source : 'Whisper' },
          video: !!draft.media.video,
          duration: draft.duration,
          course,
          ranges: lines.map((l) => [l.start, l.end]),
        },
        { ...draft.media, transcript: draft.lines },
      )
      window.scrollTo(0, 0)
    } catch (e) {
      if (!signal.aborted) {
        setError(audioError(e))
        window.scrollTo(0, 0)
      }
    } finally {
      block(false)
      setImporting(undefined)
    }
  }

  return (
    <main className="wrap daily">
      <div className="row title">
        <CourseHeading title={mode.title} />
        <button className="outline returnStudio" onClick={back} disabled={p.busy}>
          <ArrowLeft size={16} />
          Back to studio
        </button>
      </div>
      {featured && (
        <section className="dailyFeature">
          <div>
            <div className="dailyKicker">
              <CalendarCheck size={18} />
              {latest ? 'Continue your practice' : 'Suggested first lesson'} · Lesson {featured.num}
            </div>
            <h2>{featured.lesson.title}</h2>
            {featured.session ? (
              <>
                <p>
                  {sentences ? 'Sentence' : 'Exercise'}{' '}
                  {sentenceNumber(featured.session.script, featured.session.index)} of{' '}
                  {featured.total} · {featured.practiced} practiced
                </p>
                <progress
                  max={featured.total}
                  value={featured.practiced}
                  aria-label="Lesson progress"
                />
              </>
            ) : (
              <p>
                {sentences
                  ? 'Shadow the original speaker one sentence at a time.'
                  : featured.lesson.id === 'YLQs4n1grAQ'
                    ? 'Start with ten short sentences, then practice longer variations.'
                    : 'Practice the instructor’s examples one at a time.'}
              </p>
            )}
          </div>
          <button
            className="solid"
            disabled={
              disabled || ((!available || featured.lesson.duration > 3900) && !featured.session)
            }
            onClick={() => open(featured)}
          >
            {latest ? 'Continue' : 'Start lesson'} <ArrowRight size={18} />
          </button>
        </section>
      )}
      <div className="dailyIntro row">
        <div>
          {mode.playlists.length > 1 && <strong>{mode.publisher}</strong>}
          {mode.playlists.map((source) => (
            <a
              key={source.id}
              href={'https://www.youtube.com/playlist?list=' + source.id}
              target="_blank"
              rel="noreferrer"
            >
              {mode.playlists.length === 1 ? mode.publisher : source.title}{' '}
              <ExternalLink size={15} />
            </a>
          ))}
          <span>
            {rows.length} lessons · {rows.filter((r) => r.completed).length} completed
          </span>
        </div>
        <button className="link" onClick={refresh} disabled={disabled || !available}>
          <RefreshCw className={refreshing ? 'spin' : ''} size={15} />
          {mode.playlists.length === 1 ? 'Refresh playlist' : 'Refresh playlists'}
        </button>
      </div>
      <div className="dailyFilters">
        <div className="dailyTabs">
          {filters.map((name, i) => (
            <button key={name} onClick={() => setFilter(i)} aria-pressed={filter === i}>
              {name}
            </button>
          ))}
        </div>
        <label>
          <Search size={17} />
          <input
            type="search"
            placeholder="Find a lesson"
            aria-label="Find a lesson"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </label>
      </div>
      <p className="dailyHint">
        {available
          ? 'Start imports only the selected lesson. Use videos you have permission to import. ' +
            (linked
              ? 'Private sync includes imported lessons.'
              : 'This browser saves your lessons.')
          : 'New lessons need yt-dlp and Whisper enabled on the host. Saved lessons remain available.'}
      </p>
      {(error || p.storageWarning) && (
        <p className="warning" role="alert">
          {error || p.storageWarning}
        </p>
      )}
      <section className="card dailyList" aria-label="Course lessons">
        {shown.map((r) => (
          <article key={r.lesson.id} className="dailyRow">
            <strong className="dailyIndex">{r.completed ? <Check size={20} /> : r.num}</strong>
            <Cover lesson={r.lesson} />
            <div className="dailyName">
              <h3>{r.lesson.title}</h3>
              <div>
                {r.session ? (
                  <>
                    <span>
                      {r.practiced} of {r.total} practiced
                    </span>
                    {r.average && <span>Avg. {r.average}/10</span>}
                    {!!r.last && (
                      <span>
                        <Clock3 size={13} /> {date(r.last)}
                      </span>
                    )}
                    {!!r.review && <span className="dailyWeak">{r.review} to review</span>}
                  </>
                ) : (
                  <span>{r.lesson.duration > 3900 ? 'Over 65 minutes' : 'Not started'}</span>
                )}
              </div>
              {r.session && (
                <progress
                  aria-label={'Lesson ' + r.num + ' practiced'}
                  value={r.practiced}
                  max={r.total}
                />
              )}
            </div>
            <button
              className="outline"
              disabled={disabled || (!r.session && (!available || r.lesson.duration > 3900))}
              onClick={() => open(r, filter === 3)}
            >
              {!r.session && <Play size={14} />}
              {filter === 3 || r.completed ? 'Review' : r.session ? 'Resume' : 'Start'}
            </button>
          </article>
        ))}
        {refreshing && !shown.length ? (
          <p className="dailyEmpty" role="status">
            Loading lessons…
          </p>
        ) : (
          !shown.length && (
            <p className="dailyEmpty">
              {filter === 3
                ? sentences
                  ? 'No matching sentences to review yet.'
                  : 'No matching exercises to review yet.'
                : 'No lessons match this filter.'}
            </p>
          )
        )}
      </section>
      <dialog
        className="dailyLoading"
        ref={modal}
        aria-label="Import lesson"
        onCancel={(e) => {
          e.preventDefault()
          if (!p.storing) controller.current?.abort()
        }}
      >
        <h2>
          <LoaderCircle className="spin" size={19} />
          Preparing your lesson
        </h2>
        <p>{importing?.title}</p>
        <span role="status">{stage}</span>
        <progress value={progress || undefined} max={1} />
        <button
          className="outline"
          disabled={p.storing}
          onClick={() => controller.current?.abort()}
        >
          <X size={15} />
          Cancel
        </button>
      </dialog>
    </main>
  )
}
