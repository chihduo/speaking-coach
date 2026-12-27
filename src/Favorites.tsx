import { sentenceNumber } from './sentenceCuts'
import { useViewSetting } from './useViewSetting'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowLeft,
  AudioLines,
  ChevronDown,
  FileText,
  Film,
  History,
  Mic,
  Play,
  Search,
  Shuffle,
  Square,
  Star,
  Volume2,
} from 'lucide-react'
import { audio } from './audio'
import { Contours } from './PitchOverview'
import { HistoryTable } from './Report'
import { revealActive } from './ScriptPanel'
import { SectionHeading } from './SectionHelp'
import { differs, type Voice } from './session'
import type { Phrase } from './takeArchive'
import type { Session } from './practiceStorage'
import {
  Playing,
  useFavoriteReports,
  type PreviewProps,
  type FavoriteListProps,
} from './FavoriteAudio'
import { WordFavorites } from './WordFavorites'
import { MarkedSentence } from './WordMenu'
import type { Favorite, Practice } from './usePractice'

export function StarButton({
  marked,
  toggle,
  disabled,
}: {
  marked: boolean
  toggle: () => void
  disabled: boolean
}) {
  const label = marked ? 'Remove from favorites' : 'Add to favorites'
  return (
    <button
      className="starButton"
      aria-pressed={marked}
      aria-label={label}
      title={label}
      onClick={toggle}
      disabled={disabled}
    >
      <Star size={19} fill={marked ? 'currentColor' : 'none'} />
    </button>
  )
}

export function FavoriteQueue({ p, browse }: { p: Practice; browse: () => void }) {
  const list = useRef<HTMLOListElement>(null)
  const { items, cursor } = p.queue!
  useLayoutEffect(() => {
    const element = list.current!
    const reveal = () => revealActive(element, cursor)
    reveal()
    const observer = new ResizeObserver(reveal)
    observer.observe(element)
    return () => observer.disconnect()
  }, [items, cursor])
  return (
    <aside className="card script favoriteQueue" aria-label="Favorites practice order">
      <header className="row">
        <SectionHeading as="h2" title="My favorites">
          <Star size={19} />
        </SectionHeading>
        <button className="link" disabled={p.busy} onClick={browse}>
          View all
        </button>
      </header>
      <div className="progress">
        {p.target ? 'Word' : 'Favorite'} {cursor + 1} of {items.length}
        <progress max={items.length} value={cursor + 1} aria-label="Position in favorites" />
      </div>
      <ol ref={list}>
        {items.map(({ scriptIndex, index, target }, i) => {
          const { id, script } = p.sessions[scriptIndex]
          return (
            <li key={id + '-' + index + '-' + target?.word}>
              <button
                aria-current={i === cursor ? 'step' : undefined}
                className={i === cursor ? 'current' : ''}
                onClick={() => p.step(i - cursor)}
                disabled={p.busy}
              >
                <span className="number">{i + 1}</span>
                <span className="line">
                  <small>
                    {script.title} · {sentenceNumber(script, index)}
                  </small>
                  {target ? (
                    <MarkedSentence line={script.lines[index]} target={target} />
                  ) : (
                    script.lines[index]
                  )}
                </span>
                {i === cursor && <AudioLines size={18} />}
              </button>
            </li>
          )
        })}
      </ol>
      {p.storageWarning && (
        <p className="warning" role="alert">
          {p.storageWarning}
        </p>
      )}
    </aside>
  )
}

type Row = Favorite & {
  key: string
  session: Session
  added: number
  phrase?: Phrase
  recordedAt?: number
}
const date = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' })

function useFavoriteRows(sessions: Session[]) {
  const { reports, loading } = useFavoriteReports(sessions, 'phrases')
  const rows = useMemo(
    () =>
      sessions.flatMap((session, scriptIndex) =>
        Array.from(session.favorites, ([index, added]): Row => {
          const archiveId = session.history.get(index)?.archiveId
          const phrase =
            session.takes.get(index) ?? (archiveId ? reports.get(archiveId) : undefined)
          return {
            session,
            scriptIndex,
            index,
            added,
            key: session.id + '-' + index,
            phrase,
            recordedAt: phrase?.attempts.at(-1)?.recordedAt,
          }
        }),
      ),
    [sessions, reports],
  )
  return { rows, loading }
}

function Scores({ row }: { row: Row }) {
  const last = row.session.history.get(row.index)
  if (!last) return <span className="newFavorite">Not practiced yet</span>
  return (
    <dl className="favoriteScores">
      {(
        [
          ['overall', 'Overall'],
          ['accuracy', 'Pronunciation'],
          ['prosody', 'Rhythm'],
        ] as const
      ).map(([key, label]) => {
        const value = last.scores?.[key]
        const previous = row.phrase?.previousScores?.[key]
        const delta =
          value != null && previous != null ? Math.round(value * 10) - Math.round(previous * 10) : 0
        return (
          <div key={key}>
            <dt
              title={
                key === 'prosody' ? 'Prosody includes rhythm, stress and intonation' : undefined
              }
            >
              {label}
            </dt>
            <dd>
              {value?.toFixed(1) ?? '—'}
              {delta !== 0 && (
                <small
                  className={delta > 0 ? 'up' : 'down'}
                  title="Change since previous take at the same voice and speed"
                >
                  {delta > 0 ? '+' : ''}
                  {(delta / 10).toFixed(1)}
                </small>
              )}
            </dd>
          </div>
        )
      })}
    </dl>
  )
}

function HistoryPanel({ row, voices }: { row: Row; voices: Voice[] }) {
  const { phrase, session, index } = row
  const words = phrase?.pronunciation?.words
  const contrasts =
    words?.flatMap(
      (word) =>
        word?.sounds
          ?.filter(differs)
          .map(
            (sound) => word.text + ' · /' + sound.expected + '/ heard as /' + sound.detected + '/',
          ) ?? [],
    ) ?? []
  const tip = phrase?.tips.find((t) => t.word != null) ?? phrase?.tips[0]
  return (
    <div className="favoriteHistory">
      {phrase && (
        <div className="favoriteReview">
          <div>
            <div className="legend">
              <span>Reference</span>
              <span className="mine">You</span>
            </div>
            <div
              className="overviewPlot"
              role="img"
              aria-label="Pitch comparison for the latest take"
            >
              <Contours phrase={phrase} />
            </div>
          </div>
          <div className="favoriteTip">
            {contrasts.length > 0 && (
              <p>
                <strong>Sounds to check</strong>{' '}
                {Array.from(new Set(contrasts)).slice(0, 3).join(' • ')}
              </p>
            )}
            {tip && (
              <p>
                <strong>{tip.title}</strong> {tip.detail}
              </p>
            )}
          </div>
        </div>
      )}
      <p>
        {phrase
          ? 'Only your latest take keeps its audio and full report.'
          : 'The archived report is unavailable. Your latest scores are shown below.'}{' '}
        Scores are out of 10 except completeness. Pronunciation uses accuracy. Rhythm uses prosody,
        which also covers stress and intonation.
      </p>
      <HistoryTable
        attempts={phrase?.attempts ?? [session.history.get(index)!]}
        voiceNames={
          session.script.original
            ? [{ id: 'original', name: 'Original audio', locale: 'en-US' }]
            : voices
        }
      />
    </div>
  )
}

function FavoriteCard({
  p,
  row,
  voices,
  preview,
  setPreview,
  practice,
  loading,
}: PreviewProps & {
  p: Practice
  row: Row
  voices: Voice[]
  practice: () => void
  loading: boolean
}) {
  const { session, index, scriptIndex, recordedAt, phrase, key } = row
  const { script } = session
  const last = session.history.get(index)
  const [history, setHistory] = useState(false)
  const [error, setError] = useState('')
  const Source = script.original?.video ? Film : script.original ? AudioLines : FileText
  function play(part: 'reference' | 'take') {
    const own = part === 'take'
    const active = preview?.key === key && preview.part === part
    const Icon = own ? Mic : Volume2
    function report(message: string) {
      setError(message)
      setPreview()
    }
    return (
      <button
        className="listenFavorite"
        disabled={own ? !phrase : loading && !!last && !phrase}
        aria-pressed={active}
        aria-label={(active ? 'Stop ' : 'Play ') + (own ? 'my latest recording' : 'reference')}
        onClick={() => {
          setError('')
          if (active) {
            setPreview()
            return
          }
          void audio().catch(() => {})
          setPreview({ key, part })
        }}
      >
        {active ? (
          <Playing p={p} row={row} part={part} stop={() => setPreview()} report={report} />
        ) : (
          <Icon size={17} />
        )}
        {own ? 'My recording' : 'Reference'}
      </button>
    )
  }
  return (
    <article
      className="card favoriteCard"
      aria-label={script.title + ', sentence ' + sentenceNumber(script, index)}
    >
      <div className="favoriteMeta">
        <Source size={15} />
        <span>{script.title}</span> · Sentence {sentenceNumber(script, index)}
        <StarButton
          marked
          disabled={p.busy}
          toggle={() => {
            if (preview?.key === key) setPreview()
            p.toggleFavorite(scriptIndex, index)
          }}
        />
      </div>
      <div className="favoriteBody">
        <div>
          <h2>{script.lines[index]}</h2>
          {last && (
            <p>
              {last.attempt} {last.attempt === 1 ? 'take' : 'takes'} ·{' '}
              {recordedAt ? (
                <>
                  Last practiced{' '}
                  <time dateTime={new Date(recordedAt).toISOString()}>
                    {date.format(recordedAt)}
                  </time>
                </>
              ) : loading ? (
                'Loading history…'
              ) : (
                'Earlier practice'
              )}
            </p>
          )}
        </div>
        <Scores row={row} />
      </div>
      <div className="favoriteActions">
        {play('reference')}
        {play('take')}
        <button
          disabled={!last || loading}
          aria-expanded={history}
          onClick={() => setHistory(!history)}
        >
          <History size={16} />
          History <ChevronDown size={14} />
        </button>
        <button className="outline" disabled={p.busy || loading} onClick={practice}>
          <Play size={15} />
          Practice
        </button>
      </div>
      {error && (
        <p className="warning" role="alert">
          {error}
        </p>
      )}
      {history && <HistoryPanel row={row} voices={voices} />}
    </article>
  )
}

type ListProps = FavoriteListProps & { voices: Voice[]; back: () => void }

export function Favorites({
  initialWords,
  resume,
  ...props
}: ListProps & { initialWords: boolean; resume: () => void }) {
  const { p, back, setPreview } = props
  const [words, setWords] = useViewSetting<boolean>('favorites.words', initialWords)
  function start(items: Favorite[], cursor: number, shuffle = false) {
    // Keep only the practice positions. Do not retain stale reports after retries.
    const queue = items.map(({ scriptIndex, index, target }) => ({ scriptIndex, index, target }))
    if (shuffle) {
      for (let i = queue.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1))
        ;[queue[i], queue[j]] = [queue[j], queue[i]]
      }
    }
    props.start(queue, cursor)
  }
  function choose(value: boolean) {
    setPreview()
    setWords(value)
  }
  useEffect(() => {
    function stop() {
      setPreview()
    }
    function escape(e: KeyboardEvent) {
      if (e.key === 'Escape') stop()
    }
    window.addEventListener('keydown', escape)
    window.addEventListener('pagehide', stop)
    document.addEventListener('visibilitychange', stop)
    return () => {
      window.removeEventListener('keydown', escape)
      window.removeEventListener('pagehide', stop)
      document.removeEventListener('visibilitychange', stop)
    }
  }, [setPreview])
  return (
    <main className="wrap favorites">
      <div className="title row">
        <SectionHeading as="h1" title="My favorites" />
        <div className="favoriteActions">
          {p.savedReview && (
            <button className="solid" disabled={p.busy} onClick={resume}>
              Continue review · {p.savedReview.cursor + 1} of {p.savedReview.items.length}
            </button>
          )}
          <button className="outline returnStudio" onClick={back}>
            <ArrowLeft size={16} />
            Back to studio
          </button>
        </div>
      </div>
      {p.storageWarning && (
        <p role="alert" className="warning">
          {p.storageWarning}
        </p>
      )}

      <div className="favoriteTabs" role="tablist" aria-label="Favorites">
        {['Phrases', 'Words'].map((label, i) => {
          const active = words === !!i
          return (
            <button
              key={label}
              role="tab"
              id={'tab-' + label}
              aria-selected={active}
              aria-controls="favorites-panel"
              tabIndex={active ? 0 : -1}
              onClick={() => choose(!!i)}
              onKeyDown={(event) => {
                if (!['ArrowRight', 'ArrowLeft', 'Home', 'End'].includes(event.key)) return
                event.preventDefault()
                const useWords = event.key === 'Home' ? false : event.key === 'End' ? true : !words
                choose(useWords)
                document.getElementById('tab-' + (useWords ? 'Words' : 'Phrases'))?.focus()
              }}
            >
              {label} <b>{i ? p.wordCount : p.phraseCount}</b>
            </button>
          )
        })}
      </div>
      <div
        id="favorites-panel"
        role="tabpanel"
        aria-labelledby={words ? 'tab-Words' : 'tab-Phrases'}
      >
        {words ? (
          <WordFavorites {...props} start={start} />
        ) : (
          <PhraseFavorites {...props} start={start} />
        )}
      </div>
    </main>
  )
}

function PhraseFavorites({ p, voices, preview, setPreview, back, start }: ListProps) {
  const { rows, loading } = useFavoriteRows(p.sessions)
  const [search, setSearch] = useViewSetting<string>('favorites.phrases.search', '')
  const [source, setSource] = useViewSetting<string>('favorites.phrases.source', '')
  const [order, setOrder] = useViewSetting<string>('favorites.phrases.order', 'recent')
  const available = p.sessions.filter((s) => s.favorites.size)
  const selected = available.some((s) => s.id === source) ? source : ''
  const query = search.trim().toLowerCase()
  const score = (row: Row) => row.session.history.get(row.index)?.scores?.overall ?? Infinity
  const items = rows
    .filter(
      ({ session, index }) =>
        (!selected || selected === session.id) &&
        session.script.lines[index].toLowerCase().includes(query),
    )
    .sort((a, b) => {
      const difference =
        order === 'score'
          ? score(a) - score(b)
          : order === 'oldest'
            ? (a.recordedAt ?? 0) - (b.recordedAt ?? 0)
            : 0
      return difference || b.added - a.added
    })

  const disabled = p.busy || !items.length || loading
  return (
    <>
      {!rows.length ? (
        <div className="card favoritesEmpty">
          <Star size={30} />
          <h2>Save a phrase for later</h2>
          <p>
            Select the star beside a sentence number in the studio. You can save a phrase before you
            record it.
          </p>
          <button className="solid" onClick={back}>
            Open studio
          </button>
        </div>
      ) : (
        <>
          <div className="favoriteFilters">
            <label>
              <Search size={17} />
              <input
                type="search"
                aria-label="Search phrases"
                placeholder="Search phrases"
                value={search}
                onChange={(e) => {
                  setPreview()
                  setSearch(e.target.value)
                }}
              />
            </label>
            <select
              aria-label="Filter by source"
              value={selected}
              onChange={(e) => {
                setPreview()
                setSource(e.target.value)
              }}
            >
              <option value="">All sources</option>
              {available.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.script.title}
                </option>
              ))}
            </select>
            <select
              aria-label="Sort favorites"
              value={order}
              onChange={(e) => setOrder(e.target.value)}
            >
              <option value="recent">Recently bookmarked</option>
              <option value="score">Lowest score</option>
              <option value="oldest">Least recently practiced</option>
            </select>
          </div>
          <div className="row favoriteToolbar">
            <span aria-live="polite">
              {items.length === rows.length ? items.length : items.length + ' of ' + rows.length}{' '}
              {rows.length === 1 ? 'phrase' : 'phrases'}
            </span>
            <button className="outline" disabled={disabled} onClick={() => start(items, 0, true)}>
              <Shuffle size={16} />
              Shuffle
            </button>
            <button className="solid" disabled={disabled} onClick={() => start(items, 0)}>
              <Play size={15} fill="currentColor" />
              Practice all
            </button>
          </div>
          {!items.length && (
            <div className="card favoritesEmpty">
              <h2>No matching phrases</h2>
              <button
                className="link"
                onClick={() => {
                  setSearch('')
                  setSource('')
                }}
              >
                Clear filters
              </button>
            </div>
          )}
          {items.map((row, i) => (
            <FavoriteCard
              key={row.key}
              row={row}
              p={p}
              voices={voices}
              loading={loading}
              preview={preview}
              setPreview={setPreview}
              practice={() => start(items, i)}
            />
          ))}
        </>
      )}
    </>
  )
}
