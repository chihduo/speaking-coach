import { practiceHistory, practiceOrder, sentenceNumber } from './sentenceCuts'
import { useLayoutEffect, useRef } from 'react'
import {
  ArrowRight,
  AudioLines,
  CalendarDays,
  GraduationCap,
  Headphones,
  House,
  Star,
} from 'lucide-react'
import { loadCatalog } from './DailyPractice'
import { latestLesson, lessonsFor, modes, type PracticeMode } from './practiceModes'
import type { Session } from './practiceStorage'
import type { Practice } from './usePractice'
import { lessonRoute, tabRoute, type Navigation } from './navigation'
import { HomeCoach } from './Coaching'
import { ModeCover } from './ModeCover'

type Props = {
  p: Practice
  navigation: Navigation
  visit: (route: string) => void
}

const tabIcons = {
  studio: AudioLines,
  conversation: CalendarDays,
  classroom: GraduationCap,
  podcast: Headphones,
  favorites: Star,
}

export function ModuleTabs({ p, navigation, visit, blocked }: Props & { blocked: boolean }) {
  const active = navigation.module
  const strip = useRef<HTMLDivElement>(null)
  // The tab strip can scroll horizontally as more courses are enabled.
  useLayoutEffect(() => {
    const tabs = strip.current!
    const current = tabs.querySelector<HTMLElement>('[aria-current]')
    if (current && tabs.scrollWidth > tabs.clientWidth) {
      const tab = current.getBoundingClientRect()
      const bounds = tabs.getBoundingClientRect()
      if (tab.left < bounds.left) tabs.scrollLeft += tab.left - bounds.left
      else if (tab.right > bounds.right) tabs.scrollLeft += tab.right - bounds.right
    }
  }, [active])
  return (
    <div className="modeTabs" ref={strip}>
      <button
        aria-current={!active ? 'page' : undefined}
        disabled={blocked}
        onClick={() => visit('')}
      >
        <House />
        <span>Home</span>
      </button>
      {modes.map((mode) => {
        const selected = active?.id === mode.id
        const favorites = mode.kind === 'favorites'
        const Icon = tabIcons[mode.cover]
        return (
          <button
            key={mode.id}
            aria-current={selected ? 'page' : undefined}
            className={favorites ? 'favoritesNav' : undefined}
            disabled={blocked}
            aria-label={mode.title + (favorites ? ' (' + p.favoriteCount + ')' : '')}
            onClick={() => visit(selected ? mode.id : tabRoute(mode))}
          >
            <Icon fill={favorites && p.favoriteCount ? 'currentColor' : 'none'} />
            <span className="tabTitle">{mode.title}</span>
            <span className="tabShort">{mode.shortTitle ?? mode.title}</span>
            {favorites && <b>{p.favoriteCount}</b>}
          </button>
        )
      })}
    </div>
  )
}

function plural(n: number, noun: string) {
  return n + ' ' + noun + (n === 1 ? '' : 's')
}

function lastPracticed(session: Session) {
  let latest = 0
  for (const take of practiceHistory(session).values())
    latest = Math.max(latest, take.recordedAt ?? 0)
  if (!latest || !Number.isFinite(new Date(latest).getTime())) return null
  return (
    <time dateTime={new Date(latest).toISOString()}>
      Last practiced{' '}
      {new Date(latest).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
    </time>
  )
}

function ModeCard({ mode, p, visit }: { mode: PracticeMode; p: Practice; visit: Props['visit'] }) {
  const playlist = mode.kind === 'playlist'
  const sessions = playlist
    ? lessonsFor(p.sessions, mode.id)
    : p.sessions.filter((s) => !s.script.original?.course)
  const list = playlist ? loadCatalog(mode) : []
  const session = playlist ? latestLesson(sessions) : p.studioSession
  const practiced = session ? practiceHistory(session).size : 0
  const hasProgress =
    session &&
    (playlist ||
      session.index > 0 ||
      practiced > 0 ||
      session.favorites.size > 0 ||
      session.id !== 'lecture' ||
      sessions.some(
        (s) =>
          s.history.size ||
          s.index ||
          s.favorites.size ||
          s.wordFavorites.size ||
          s.script.kind === 'custom' ||
          s.script.original,
      ))
  const lesson =
    playlist && session ? list.findIndex((l) => l.id === session.script.original?.youtube?.id) : -1
  const title =
    (lesson >= 0 ? 'Lesson ' + String(lesson + 1).padStart(2, '0') + ' · ' : '') +
    session?.script.title
  const sentence = !playlist || mode.strategy === 'sentences'
  const route = playlist && session ? lessonRoute(session) : mode.id
  const open = playlist ? 'Browse lessons' : 'Open studio'
  function browse() {
    visit(mode.id)
    if (!playlist)
      requestAnimationFrame(() => {
        const library = document.querySelector<HTMLElement>('.library')
        library
          ?.querySelector<HTMLButtonElement>('button[aria-pressed="true"]')
          ?.focus({ preventScroll: true })
        library?.scrollIntoView({ block: 'center' })
      })
  }
  return (
    <article className="modeCard" aria-labelledby={mode.id + '-title'}>
      <ModeCover cover={mode.cover} />
      <div className="modeBody">
        <h2 id={mode.id + '-title'}>{mode.title}</h2>
        <p>{mode.description}</p>
        {hasProgress && (
          <div className="modeProgress">
            <strong title={title}>{title}</strong>
            <div>
              <span>
                {sentence ? 'Sentence' : 'Exercise'} {sentenceNumber(session.script, session.index)}{' '}
                of {practiceOrder(session.script).length} · {practiced} practiced
              </span>
              {lastPracticed(session)}
            </div>
            <progress
              value={practiced}
              max={practiceOrder(session.script).length}
              aria-label={mode.title + ' practiced'}
            />
          </div>
        )}
        <div className="modeActions">
          <button className="solid" onClick={() => visit(route)}>
            {hasProgress ? 'Continue' : open}
            <ArrowRight size={17} />
          </button>
          {hasProgress ? (
            <button className="link" onClick={browse}>
              {playlist ? 'All lessons' : 'Browse scripts'}
            </button>
          ) : (
            <span>
              {playlist
                ? list.length
                  ? plural(list.length, 'lesson')
                  : mode.publisher
                : plural(sessions.length, 'script')}
            </span>
          )}
        </div>
      </div>
    </article>
  )
}

function FavoritesCard({
  mode,
  p,
  visit,
}: {
  mode: PracticeMode
  p: Practice
  visit: Props['visit']
}) {
  const review = p.savedReview
  const item = review?.items[review.cursor]
  const title = item && (item.target?.text ?? p.sessions[item.scriptIndex].script.lines[item.index])
  return (
    <article className="reviewCard" aria-labelledby="favorites-title">
      <ModeCover cover={mode.cover} />
      <div>
        <h2 id="favorites-title">{mode.title}</h2>
        <p>
          {p.favoriteCount
            ? plural(p.phraseCount, 'phrase') + ' · ' + plural(p.wordCount, 'word')
            : mode.description}
        </p>
        {review && (
          <strong className="reviewPosition" title={title}>
            {item?.target ? 'Word' : 'Phrase'} {review.cursor + 1} of {review.items.length} ·{' '}
            {title}
          </strong>
        )}
      </div>
      <div className="modeActions">
        {review && (
          <button className="solid" onClick={p.resumeFavorites}>
            Continue review <ArrowRight size={17} />
          </button>
        )}
        <button className={review ? 'link' : 'outline'} onClick={() => visit(mode.id)}>
          View favorites {!review && <ArrowRight size={17} />}
        </button>
      </div>
    </article>
  )
}

export function Home({ p, visit }: Omit<Props, 'navigation'>) {
  return (
    <main className="wrap practiceHome">
      <h1>Choose your practice</h1>
      <p>Each mode saves your place. Switch anytime and pick up where you left off.</p>
      {p.storageWarning && (
        <p role="alert" className="warning">
          {p.storageWarning}
        </p>
      )}
      {p.spark && <HomeCoach p={p} />}
      <div className="modeGrid">
        {modes.map((mode) =>
          mode.kind === 'favorites' ? (
            <FavoritesCard key={mode.id} mode={mode} p={p} visit={visit} />
          ) : (
            <ModeCard key={mode.id} mode={mode} p={p} visit={visit} />
          ),
        )}
      </div>
    </main>
  )
}
