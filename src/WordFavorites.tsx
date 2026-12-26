import { useViewSetting } from './useViewSetting'
import { useMemo, useState } from 'react'
import {
  AudioLines,
  ChevronDown,
  History,
  Mic,
  Play,
  Search,
  Shuffle,
  Star,
  Volume2,
} from 'lucide-react'
import { audio } from './audio'
import { Playing, useFavoriteReports, type FavoriteListProps } from './FavoriteAudio'
import { SoundComparison } from './Pronunciation'
import { SectionHeading } from './SectionHelp'
import { differs, normalizeWord, type ScoredWord } from './session'
import type { WordPlayback } from './usePlayback'
import { MarkedSentence } from './WordMenu'
import { collectWords, recordedAt, type WordRow } from './wordRecords'

const date = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' })
function WordIPA({ word }: { word: ScoredWord }) {
  if (!word.sounds?.length) return null
  return (
    <div className="wordIpa">
      {(['expected', 'detected'] as const).map((side) => (
        <div key={side}>
          {side === 'expected' ? 'Expected' : 'Detected'}{' '}
          <b>
            /
            {word.sounds?.map((sound, i) => {
              const symbol = sound[side]
              if (!symbol)
                return (
                  <span key={i} title="Model unsure">
                    ?
                  </span>
                )
              return differs(sound) ? <em key={i}>{symbol}</em> : symbol
            })}
            /
          </b>
        </div>
      ))}
    </div>
  )
}

function WordCard({
  rows,
  p,
  preview,
  setPreview,
  practice,
}: Omit<FavoriteListProps, 'start'> & {
  rows: WordRow[]
  practice: (row: WordRow) => void
}) {
  const [selected, setSelected] = useState('')
  const row = rows.find((r) => r.key === selected) ?? rows[0]
  const { key, index, target, review, phrase, session, scriptIndex } = row
  const [expanded, setExpanded] = useState(false)
  const [error, setError] = useState('')
  const saved = !!row.added
  const playable = !!review && !!phrase?.pairs?.[target.word]
  function play(part: WordPlayback, label: string) {
    const active = preview?.key === key && preview.part === part
    const Icon = part === 'word' ? AudioLines : part === 'referenceWord' ? Volume2 : Mic
    return (
      <button
        className="listenFavorite"
        disabled={!playable}
        aria-pressed={active}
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
          <Playing
            p={p}
            row={row}
            part={part}
            stop={() => setPreview()}
            report={(e) => {
              setPreview()
              setError(e)
            }}
          />
        ) : (
          <Icon size={16} />
        )}
        {label}
      </button>
    )
  }
  const title = (r: WordRow) =>
    r.session.script.title + ' · Sentence ' + (r.index + 1) + ' · Word ' + (r.target.word + 1)
  const attempts = phrase?.attempts ?? []
  const stamp = recordedAt(row)
  return (
    <article className="card favoriteCard wordCard" aria-label={target.text + ', ' + title(row)}>
      <div className="favoriteMeta">
        {rows.length > 1 ? (
          <label className="wordExample">
            {rows.length} examples
            <select
              aria-label={'Example for ' + target.text}
              value={key}
              onChange={(e) => {
                setPreview()
                setError('')
                setSelected(e.target.value)
              }}
            >
              {rows.map((r) => (
                <option key={r.key} value={r.key}>
                  {title(r)}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <span title={title(row)}>{title(row)}</span>
        )}
        <button
          className="starButton"
          disabled={p.busy}
          aria-pressed={saved}
          title={saved ? 'Remove word from favorites' : 'Save word'}
          aria-label={saved ? 'Remove word from favorites' : 'Save word'}
          onClick={() => {
            setPreview()
            p.toggleWordFavorite(target, scriptIndex, index)
          }}
        >
          <Star size={19} fill={saved ? 'currentColor' : 'none'} />
        </button>
      </div>
      <div className="wordSummary">
        <h2>{target.text}</h2>
        {review && <WordIPA word={review} />}
        {review && (
          <strong className="wordScore" aria-label="Word grade">
            {review.grade.toFixed(1)}
            <small>/10</small>
          </strong>
        )}
      </div>
      <p className="wordContext">
        <MarkedSentence line={session.script.lines[index]} target={target} />
      </p>
      <div className="wordInfo">
        {row.reason && <b>{row.reason}</b>}
        {attempts.length > 0 && (
          <span>
            {attempts.length} {attempts.length === 1 ? 'take' : 'takes'}
            {stamp ? ' · ' + date.format(stamp) : ''}
          </span>
        )}
        {!playable && (
          <span>
            {review
              ? 'Word timings unavailable.'
              : 'Record the full sentence to get a new word assessment.'}
          </span>
        )}
      </div>
      <div className="favoriteActions">
        {play('referenceWord', 'Listen')}
        {play('takeWord', 'My word')}
        {play('word', 'Compare word')}
        <button disabled={!phrase} aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
          <History size={16} />
          Details <ChevronDown size={14} />
        </button>
        <button className="outline" onClick={() => practice(row)} disabled={p.busy}>
          <Play size={15} />
          Practice
        </button>
      </div>
      {error && (
        <p role="alert" className="warning">
          {error}
        </p>
      )}
      {expanded && phrase && (
        <div className="wordDetails">
          {review && <SoundComparison key={key} word={review} />}
          <SectionHeading as="strong" title="Word grade history" />
          <div className="wordGrades">
            {attempts
              .slice()
              .reverse()
              .map((t) => {
                const score = t.grades?.[target.word]
                return (
                  <div key={t.attempt}>
                    <span>
                      #{t.attempt} · {t.recordedAt ? date.format(t.recordedAt) : 'Earlier practice'}
                    </span>
                    <b>{score == null ? '—' : score.toFixed(1) + '/10'}</b>
                  </div>
                )
              })}
          </div>
        </div>
      )}
    </article>
  )
}

export function WordFavorites({ p, preview, setPreview, start }: FavoriteListProps) {
  const [suggested, setSuggested] = useViewSetting<boolean>('favorites.words.suggested', false)
  const [query, setQuery] = useViewSetting<string>('favorites.words.query', '')
  const [source, setSource] = useViewSetting<string>('favorites.words.source', '')
  const [sound, setSound] = useViewSetting<string>('favorites.words.sound', '')
  const [sort, setSort] = useViewSetting<string>('favorites.words.sort', 'recent')
  const { reports, loading } = useFavoriteReports(p.sessions, suggested ? 'suggested' : 'words')
  const rows = useMemo(
    () => collectWords(p.sessions, reports, suggested, p.soundProfile.patterns),
    [p.sessions, reports, suggested, p.soundProfile.patterns],
  )
  const available = new Set(rows.map((row) => row.session))
  const sources = p.sessions.filter((s) => available.has(s))
  const sounds = [
    ...new Set(rows.flatMap((row) => row.review?.sounds?.map((s) => s.expected) ?? [])),
  ].sort()
  const activeSource = sources.some((s) => s.id === source) ? source : ''
  const activeSound = sounds.includes(sound) ? sound : ''
  const term = normalizeWord(query.trim())
  const items = rows
    .filter(
      (row) =>
        (!activeSource || row.session.id === activeSource) &&
        (!activeSound || row.review?.sounds?.some((s) => s.expected === activeSound)) &&
        normalizeWord(row.target.text).includes(term),
    )
    .sort((a, b) => {
      if (sort === 'score') {
        const delta = (a.review?.grade ?? Infinity) - (b.review?.grade ?? Infinity)
        if (delta) return delta
      }
      if (sort === 'oldest') return recordedAt(a) - recordedAt(b)
      if (sort === 'difficulty') {
        const low = (row: WordRow) =>
          row.phrase?.attempts.filter((t) => (t.grades?.[row.target.word] ?? Infinity) < 8)
            .length ?? 0
        const delta = low(b) - low(a)
        if (delta) return delta
      }
      return suggested ? recordedAt(b) - recordedAt(a) : b.added - a.added
    })
  const groups = new Map<string, WordRow[]>()
  for (const row of items) {
    const name = normalizeWord(row.target.text)
    if (!groups.has(name)) groups.set(name, [])
    groups.get(name)!.push(row)
  }
  function reset() {
    setPreview()
    setQuery('')
    setSound('')
    setSource('')
  }
  function show(value: boolean) {
    reset()
    setSuggested(value)
    setSort(value ? 'score' : 'recent')
  }
  return (
    <>
      <div className="wordView" role="group" aria-label="Choose words">
        <button aria-pressed={!suggested} onClick={() => show(false)}>
          Saved words
        </button>
        <button aria-pressed={suggested} onClick={() => show(true)}>
          Suggested words
        </button>
      </div>
      {suggested && (
        <p className="wordIntro">
          Look for grades below 7, repeated grades below 8, or recurring sound and stress
          differences. A question mark alone never flags a word.
        </p>
      )}
      {loading ? (
        <p role="status">Checking word history…</p>
      ) : !rows.length ? (
        <div className="card favoritesEmpty">
          <Star size={30} />
          <h2>{suggested ? 'No words flagged yet' : 'Save a word for later'}</h2>
          <p>
            {suggested
              ? 'Record a sentence to get pronunciation feedback and suggestions.'
              : 'After recording, right-click or hold an underlined word in the sentence. You can also select it and choose Save word under Pronunciation.'}
          </p>
          {!suggested && (
            <button className="link" onClick={() => show(true)}>
              See suggestions
            </button>
          )}
        </div>
      ) : (
        <>
          <div className="favoriteFilters wordFilters" onChange={() => setPreview()}>
            <label>
              <Search size={17} />
              <input
                type="search"
                aria-label="Search words"
                placeholder="Search words"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </label>
            <select
              aria-label="Filter by source"
              value={activeSource}
              onChange={(e) => setSource(e.target.value)}
            >
              <option value="">All sources</option>
              {sources.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.script.title}
                </option>
              ))}
            </select>
            <select
              aria-label="Filter by target sound"
              value={activeSound}
              onChange={(e) => setSound(e.target.value)}
            >
              <option value="">All sounds</option>
              {sounds.map((s) => (
                <option key={s} value={s}>
                  /{s}/
                </option>
              ))}
            </select>
            <select aria-label="Sort words" value={sort} onChange={(e) => setSort(e.target.value)}>
              <option value="recent">
                {suggested ? 'Recently practiced' : 'Recently bookmarked'}
              </option>
              <option value="score">Lowest grade</option>
              <option value="oldest">Least recently practiced</option>
              <option value="difficulty">Most grades below 8</option>
            </select>
          </div>
          <div className="row favoriteToolbar">
            <span aria-live="polite">
              {groups.size} {groups.size === 1 ? 'word' : 'words'}
              {groups.size !== items.length ? ' · ' + items.length + ' examples' : ''}
            </span>
            <button
              className="outline"
              disabled={!items.length || p.busy}
              onClick={() => start(items, 0, true)}
            >
              <Shuffle size={16} />
              Shuffle
            </button>
            <button
              className="solid"
              disabled={!items.length || p.busy}
              onClick={() => start(items, 0)}
            >
              <Play size={15} fill="currentColor" />
              Practice all
            </button>
          </div>
          {!items.length && (
            <div className="card favoritesEmpty">
              <h2>No matching words</h2>
              <button className="link" onClick={reset}>
                Clear filters
              </button>
            </div>
          )}
          {[...groups].map(([name, examples]) => (
            <WordCard
              key={name}
              rows={examples}
              p={p}
              preview={preview}
              setPreview={setPreview}
              practice={(row) => start(items, items.indexOf(row))}
            />
          ))}
        </>
      )}
    </>
  )
}
