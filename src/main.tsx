import { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  AudioLines,
  ArrowLeft,
  CalendarDays,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  Gauge,
  Keyboard,
  LoaderCircle,
  Mic,
  Play,
  Plus,
  RotateCcw,
  Settings as SettingsIcon,
  Speech,
  Square,
  Star,
  Upload,
  X,
} from 'lucide-react'
import { Dialog, type Panel } from './Dialogs'
import { SectionHeading, SectionHelpContext } from './SectionHelp'
import { SyncButton, SyncDialog } from './SyncDialog'
import { useSync } from './useSync'
import { OriginalDialog } from './OriginalDialog'
import { SyncedVideo } from './SyncedVideo'
import { Landscape } from './Landscape'
import { Pitch } from './Pitch'
import { PhraseControls } from './Playback'
import { PitchOverview } from './PitchOverview'
import { PracticeSentence, WordFeedback } from './Pronunciation'
import { usePractice, type LessonView, type Practice } from './usePractice'
import { ScriptPanel } from './ScriptPanel'
import type { Preview } from './FavoriteAudio'
import { Favorites, FavoriteQueue, StarButton } from './Favorites'
import { PlaylistPractice } from './DailyPractice'
import { modeById, type PlaylistMode } from './practiceModes'
import { InstructorComments } from './InstructorComments'
import { LessonTools, LessonSidebar, LessonDialog, type LessonPanel } from './Lesson'
import { speeds } from './practiceStorage'
import { Report, ReportLinks } from './Report'
import { api, logo, standalone, type Settings } from './session'
import './studio.css'
import './original.css'
import './Favorites.css'
import './WordFavorites.css'
import './DailyPractice.css'
import './preferences.css'

function Studio({
  settings,
  initialLesson,
  refresh,
}: {
  settings: Settings
  initialLesson?: LessonView
  refresh: (lesson?: LessonView) => void
}) {
  const p = usePractice(settings, initialLesson)
  const [favoritesOpen, setFavoritesOpen] = useState(false)
  const [dailyOpen, setDailyOpen] = useState(() => location.hash === '#daily')
  const [dailyImport, setDailyImport] = useState(false)
  const [lessonPanel, setLessonPanel] = useState<LessonPanel>()
  const dashboard = dailyOpen && !p.course
  function daily(open: boolean) {
    setPreview(undefined)
    p.player.pause()
    p.openCourse()
    setDailyOpen(open)
    history.replaceState(null, '', location.pathname + location.search + (open ? '#daily' : ''))
    window.scrollTo(0, 0)
  }
  function lessonDialog(panel: LessonPanel) {
    p.player.pause()
    setLessonPanel(panel)
  }
  const [initialWords, setInitialWords] = useState(false)
  const [preview, setPreview] = useState<Preview>()
  function switchPage(open: boolean) {
    setPreview(undefined)
    p.player.pause()
    p.exitFavorites()
    if (open) setInitialWords(!!p.target || (!p.phraseCount && p.wordCount > 0))
    setFavoritesOpen(open)
    window.scrollTo(0, 0)
  }
  const [linkedVideo, setLinkedVideo] = useState(() =>
    settings.youtube ? /^#youtube=([\w-]{11})$/.exec(location.hash)?.[1] : undefined,
  )
  const [panel, setPanel] = useState<Panel | 'import' | 'transcript' | 'sync' | undefined>(
    linkedVideo ? 'import' : undefined,
  )
  const sync = useSync(
    settings,
    p.busy ||
      p.player.playing ||
      !!p.comments.clip ||
      !!preview ||
      !!panel ||
      dailyImport ||
      !!lessonPanel,
    p.syncWarning || p.soundProfile.warning,
    () => refresh(p.lessonView),
  )
  function closeImport() {
    if (linkedVideo) history.replaceState(null, '', location.pathname + location.search)
    setLinkedVideo(undefined)
    setPanel(undefined)
  }
  const [pending, setPending] = useState<{ voice: string } | { speed: number }>()
  const file = useRef<HTMLInputElement>(null)
  const { index, lines, take, mode, loading, busy, voice, speed } = p
  const current = lines[index]
  const selected = settings.voices.find((v) => v.id === voice)!
  const commenting = !!p.comments.clip
  const videoLesson = p.source?.metadata.video || commenting
  const isPlaying = p.player.reference.playing
  const showRecording = take && !busy
  const canRecord =
    window.isSecureContext &&
    !!navigator.mediaDevices?.getUserMedia &&
    (!!window.MediaRecorder || !!window.AudioWorkletNode)
  const actions = useRef(p)
  actions.current = p
  useEffect(() => {
    // Chrome makes a clicked button :focus-visible on the next keydown.
    // Remember keyboard focus early so Space after a click controls the player.
    let keyboardButton: EventTarget | null = null
    function focusChanged(e: FocusEvent) {
      keyboardButton =
        e.target instanceof HTMLButtonElement && e.target.matches(':focus-visible')
          ? e.target
          : null
    }
    function shortcuts(e: KeyboardEvent) {
      if (
        e.defaultPrevented ||
        document.querySelector('.wordMenu[open]') ||
        e.metaKey ||
        e.ctrlKey ||
        e.altKey ||
        e.repeat ||
        panel ||
        (dailyOpen ? dashboard : favoritesOpen) ||
        lessonPanel ||
        dailyImport ||
        (e.target instanceof HTMLInputElement && e.target.type === 'search') ||
        e.target instanceof HTMLSelectElement
      )
        return
      const app = actions.current
      if (e.code === 'Escape') {
        if (app.comments.clip) app.comments.close()
        else if (app.busy || app.error) app.cancel()
        else app.player.stop()
        return
      }
      if (e.code === 'KeyR' && canRecord) {
        e.preventDefault()
        void app.toggleRecording()
        return
      }
      if (app.busy) return
      if (e.code === 'ArrowRight') app.step(1)
      if (e.code === 'ArrowLeft') app.step(-1)
      if (
        e.code === 'Space' &&
        e.target !== keyboardButton &&
        !(e.target instanceof HTMLElement && e.target.tagName === 'SUMMARY')
      ) {
        e.preventDefault()
        // After a word or take finishes, Space returns to the paused video.
        if (app.comments.clip) app.comments.toggle()
        else if (
          app.source?.metadata.video &&
          !app.player.playing &&
          !app.player.paused &&
          app.player.reference.time > 0
        )
          app.player.reference.toggle()
        else void app.player.toggle()
      }
      if (e.code === 'KeyP' && app.take) app.player.play('both')
      if (e.code === 'KeyT' && app.take) app.player.play('together')
    }
    window.addEventListener('focusin', focusChanged)
    window.addEventListener('keydown', shortcuts)
    return () => {
      window.removeEventListener('focusin', focusChanged)
      window.removeEventListener('keydown', shortcuts)
    }
  }, [panel, canRecord, favoritesOpen, dailyOpen, dashboard, lessonPanel, dailyImport])
  function show(which: Panel | 'import' | 'transcript' | 'sync') {
    setPreview(undefined)
    p.player.pause()
    setPanel(which)
  }
  function choose(next: { voice: string } | { speed: number }) {
    if (
      p.queue ||
      p.course ||
      !p.sessions.some((session) => !session.script.original?.course && session.takes.size)
    )
      p.change(next)
    else {
      setPending(next)
      show('voice' in next ? 'voice' : 'speed')
    }
  }
  async function apply(title: string, entries: string[]) {
    if (await p.saveScript(title, entries, panel === 'edit')) setPanel(undefined)
  }
  function upload() {
    file.current?.click()
  }
  const recordButton = (
    <button
      className="solid record"
      disabled={!p.clip}
      onClick={canRecord ? p.toggleRecording : upload}
    >
      {canRecord ? <Mic size={19} /> : <Upload size={18} />}
      {canRecord ? (take ? 'Retry' : 'Record') : 'Upload'}
    </button>
  )
  const sourcePicker = commenting ? (
    <button
      className="picker sourceName"
      aria-label="Back to exercise"
      title="Back to exercise (Esc)"
      onClick={p.comments.close}
    >
      <ArrowLeft size={18} />
      <span>Exercise</span>
    </button>
  ) : p.course ? (
    <button
      className="picker sourceName"
      disabled={busy}
      onClick={() => lessonDialog('explanation')}
      title="Watch explanation"
      aria-label="Explanation"
    >
      <AudioLines size={18} />
      <span>Explanation</span>
    </button>
  ) : p.source ? (
    <button
      className="picker sourceName"
      onClick={() => show('transcript')}
      disabled={busy || !!p.queue}
      title={p.queue ? p.script.title : 'Review transcript'}
      aria-label="Original"
    >
      <AudioLines size={18} /> <span>Original</span>
    </button>
  ) : (
    <label className="picker">
      <Speech size={18} />
      {selected.name} <span>{selected.locale === 'en-US' ? 'US' : 'UK'}</span>
      <ChevronDown size={14} />
      <select
        disabled={busy}
        value={voice}
        aria-label="AI voice"
        onChange={(e) => choose({ voice: e.target.value })}
      >
        {settings.voices.map((v) => (
          <option key={v.id} value={v.id}>
            {v.name} · {v.locale === 'en-US' ? 'US' : 'UK'} English
          </option>
        ))}
      </select>
    </label>
  )
  const playbackSpeed = commenting ? p.comments.speed : speed
  const speedPicker = (
    <label className="picker speed">
      <Gauge size={18} />
      {playbackSpeed.toFixed(2).replace(/0$/, '')}×<ChevronDown size={14} />
      <select
        disabled={busy}
        value={playbackSpeed}
        aria-label={commenting ? 'Comment speed' : 'Speaking speed'}
        onChange={(e) =>
          commenting
            ? p.comments.changeSpeed(Number(e.target.value))
            : choose({ speed: Number(e.target.value) })
        }
      >
        {speeds.map((n) => (
          <option key={n} value={n}>
            {n.toFixed(1)}×
          </option>
        ))}
      </select>
    </label>
  )
  return (
    <SectionHelpContext value={busy ? null : (topic) => show({ help: topic })}>
      <div className="top">
        <div className="wrap row">
          <div className="brand">
            <img src={logo} alt="" width="37" height="37" />
            Speaking Coach
          </div>
          <nav>
            <button
              className="dailyNav"
              aria-pressed={dailyOpen}
              aria-label="Daily Practice"
              title="Daily Practice"
              disabled={busy || dailyImport}
              onClick={() => daily(!dailyOpen)}
            >
              <CalendarDays />
              <span>Daily Practice</span>
            </button>
            {!dailyOpen && (
              <button
                className="favoritesNav"
                disabled={busy}
                onClick={() => switchPage(!favoritesOpen)}
                aria-pressed={favoritesOpen}
                aria-label={'My favorites (' + p.favoriteCount + ')'}
                title="My favorites"
              >
                <Star fill={p.favoriteCount ? 'currentColor' : 'none'} />
                <span>My favorites</span>
                <b>{p.favoriteCount}</b>
              </button>
            )}
            {sync.available && <SyncButton sync={sync} disabled={busy} open={() => show('sync')} />}
            {!(dailyOpen ? dashboard : favoritesOpen) && (
              <button className="shortcuts" disabled={busy} onClick={() => show('keys')}>
                <Keyboard />
                Shortcuts
              </button>
            )}
            <button
              className="settingsNav"
              disabled={busy || dailyImport}
              onClick={() => show('settings')}
              aria-label="Settings"
              title="Settings"
              aria-haspopup="dialog"
            >
              <SettingsIcon />
              <span>Settings</span>
            </button>
            <button disabled={busy} onClick={() => show('help')} aria-label="How to practice">
              <CircleHelp />
              <span>How to practice</span>
            </button>
          </nav>
        </div>
      </div>
      {dashboard ? (
        <PlaylistPractice
          mode={modeById('daily') as PlaylistMode}
          p={p}
          back={() => daily(false)}
          available={!!settings.youtube && !!settings.transcription}
          linked={sync.linked}
          block={setDailyImport}
        />
      ) : !dailyOpen && favoritesOpen ? (
        <Favorites
          initialWords={initialWords}
          resume={() => {
            setPreview(undefined)
            p.resumeFavorites()
            setFavoritesOpen(false)
            window.scrollTo(0, 0)
          }}
          p={p}
          voices={settings.voices}
          preview={preview}
          setPreview={setPreview}
          back={() => switchPage(false)}
          start={(items, cursor) => {
            setPreview(undefined)
            p.practiceFavorites(items, cursor)
            setFavoritesOpen(false)
            window.scrollTo(0, 0)
          }}
        />
      ) : (
        <main className={'wrap' + (p.course ? ' dailyLesson' : '')}>
          <div className="title row">
            {p.course ? (
              <>
                <div className="dailyHeading">
                  <button className="link" disabled={busy} onClick={() => daily(true)}>
                    <ArrowLeft size={15} />
                    All lessons
                  </button>
                  <button
                    className="link dailyJump"
                    disabled={busy}
                    onClick={() =>
                      document.querySelector('.dailySidebar')?.scrollIntoView({ block: 'start' })
                    }
                  >
                    Exercises
                  </button>
                  <h1>{p.script.title}</h1>
                </div>
                <button
                  className="outline returnStudio"
                  disabled={busy}
                  onClick={() => daily(false)}
                >
                  Exit lesson
                </button>
              </>
            ) : p.queue ? (
              <>
                <SectionHeading as="h1" title="Practice favorites" />
                <button className="outline returnStudio" onClick={p.exitFavorites} disabled={busy}>
                  <ArrowLeft size={16} />
                  Exit favorites
                </button>
              </>
            ) : (
              <>
                <SectionHeading as="h1" title="Shadowing studio" />
                <div className="sourceActions">
                  {settings.transcription && (
                    <button className="outline new" onClick={() => show('import')} disabled={busy}>
                      <AudioLines size={19} /> Original audio
                    </button>
                  )}
                  <button className="solid new" onClick={() => show('new')} disabled={busy}>
                    <Plus size={19} /> New script
                  </button>
                </div>
              </>
            )}
          </div>
          <div className="workspace">
            <div className="practice">
              <section className={'card player' + (videoLesson ? ' withVideo' : '')}>
                {p.video && <SyncedVideo p={p} file={p.video} />}
                {videoLesson && <PhraseControls p={p} source={sourcePicker} speed={speedPicker} />}
                {p.course && (
                  <LessonTools
                    key={index}
                    p={p}
                    show={lessonDialog}
                    dialogOpen={!!lessonPanel || !!panel || commenting}
                  />
                )}
                {p.course && <InstructorComments p={p} />}
                <div className="scene">
                  <div className="art">
                    <Landscape />
                  </div>
                  <button
                    className="arrow"
                    disabled={busy || p.position === 0}
                    onClick={() => p.step(-1)}
                    aria-label={
                      p.course
                        ? 'Previous exercise'
                        : p.queue
                          ? 'Previous favorite'
                          : 'Previous sentence'
                    }
                  >
                    <ChevronLeft />
                  </button>
                  <div className="sentence" aria-live="polite">
                    <div className="sentenceLabel">
                      <span>
                        {p.section?.role && p.section.role + ' · '}
                        {p.course ? 'Exercise' : 'Sentence'} {index + 1} of {lines.length}
                      </span>
                      <StarButton
                        marked={p.favorites.has(index)}
                        toggle={() => p.toggleFavorite()}
                        disabled={busy}
                      />
                    </div>
                    {p.queue && (
                      <div className="favoriteSource">
                        {p.target ? 'Word' : 'Favorite'} {p.position + 1} of {p.length} ·{' '}
                        {p.script.title}
                        {p.target && (
                          <strong>Practice “{p.target.text}” in the full sentence</strong>
                        )}
                      </div>
                    )}
                    <p
                      className={
                        current.length > 108 ? 'long' : current.length > 53 ? 'medium' : ''
                      }
                    >
                      <PracticeSentence key={p.activeScript + '-' + index} p={p} />
                    </p>
                  </div>
                  <button
                    className="arrow"
                    disabled={busy || p.position === p.length - 1}
                    onClick={() => p.step(1)}
                    aria-label={
                      p.course ? 'Next exercise' : p.queue ? 'Next favorite' : 'Next sentence'
                    }
                  >
                    <ChevronRight />
                  </button>
                </div>
                {(!videoLesson || !showRecording) && (
                  <div className="controls">
                    {!videoLesson && sourcePicker}
                    <div className="transport">
                      {p.storing ? (
                        <button className="outline" disabled>
                          <LoaderCircle className="spin" size={17} />{' '}
                          {mode === 'analyzing' ? 'Saving' : 'Updating'}
                        </button>
                      ) : busy ? (
                        <>
                          <button className="outline" onClick={p.cancel}>
                            <X size={18} />
                            Discard
                          </button>
                          <button
                            className="solid stop"
                            disabled={mode !== 'recording'}
                            onClick={p.toggleRecording}
                          >
                            {mode === 'recording' ? (
                              <>
                                <Square size={15} fill="currentColor" />
                                Stop
                              </>
                            ) : (
                              <>
                                <LoaderCircle className="spin" size={17} />
                                {mode === 'analyzing' ? 'Checking' : 'Mic…'}
                              </>
                            )}
                          </button>
                        </>
                      ) : (
                        <>
                          {!videoLesson && (
                            <button
                              className="outline"
                              disabled={!p.clip}
                              onClick={() => p.player.play('reference')}
                            >
                              {loading ? (
                                <LoaderCircle className="spin" size={17} />
                              ) : isPlaying ? (
                                <Square size={15} fill="currentColor" />
                              ) : (
                                <Play size={17} fill="currentColor" />
                              )}
                              {isPlaying ? 'Stop' : 'Listen'}
                            </button>
                          )}
                          {!showRecording && recordButton}
                        </>
                      )}
                    </div>
                    {!videoLesson && speedPicker}
                  </div>
                )}
                {mode === 'recording' && p.stopHint && (
                  <div className="autoStatus">
                    <span>
                      {p.recordingPrefs.method === 'smart' ? 'Smart auto-stop' : 'Auto-stop'} ·{' '}
                      {p.stopHint}
                    </span>
                    <button
                      type="button"
                      onClick={p.keepRecording}
                      title="Turn off auto-stop for this take"
                    >
                      Keep recording
                    </button>
                  </div>
                )}
                {showRecording && <PhraseControls p={p} retry={recordButton} />}
                {!p.error && !p.busy && (
                  <>
                    {take && <ReportLinks take={take} />}
                    {(p.clip || p.takes.size > 0) && <PitchOverview p={p} />}
                    {p.takes.size > 0 && <WordFeedback p={p} />}
                  </>
                )}
              </section>
              {!canRecord && (
                <div className="access">
                  <Mic size={18} />
                  <div>
                    {!standalone && !window.isSecureContext ? (
                      <>
                        <a download href="/microphone.html">
                          Download the microphone version
                        </a>{' '}
                        and open the file in Chrome to record directly. Keep Tailscale connected.
                      </>
                    ) : (
                      'This browser can’t record. Try Chrome on your computer, or upload a short take.'
                    )}
                  </div>
                </div>
              )}
              {!p.busy && !p.error && <Report p={p} linked={sync.linked} />}
              <Pitch p={p} upload={upload} />
            </div>
            {p.course ? (
              <LessonSidebar p={p} show={lessonDialog} />
            ) : p.queue ? (
              <FavoriteQueue p={p} browse={() => switchPage(true)} />
            ) : (
              <ScriptPanel
                p={p}
                edit={() => show(p.source ? 'transcript' : 'edit')}
                reset={() => show('history')}
              />
            )}
          </div>
          <div className="bottom">
            {!p.queue && !p.course && (
              <button onClick={() => show('clear')} disabled={busy}>
                <RotateCcw size={15} />
                Clear session
              </button>
            )}
          </div>
          <input
            type="file"
            accept="audio/*,.wav,.m4a,.ogg,.mp3,.webm"
            hidden
            ref={file}
            onChange={(e) => {
              const selected = e.target.files?.[0]
              e.target.value = ''
              if (selected) p.upload(selected)
            }}
          />
        </main>
      )}
      {lessonPanel && p.course && (
        <LessonDialog
          p={p}
          panel={lessonPanel}
          linked={sync.linked}
          close={() => setLessonPanel(undefined)}
        />
      )}
      {panel === 'sync' ? (
        <SyncDialog sync={sync} close={() => setPanel(undefined)} />
      ) : panel === 'import' || panel === 'transcript' ? (
        <OriginalDialog
          p={p}
          linked={sync.linked}
          edit={panel === 'transcript'}
          close={closeImport}
          youtube={settings.youtube}
          linkedVideo={linkedVideo}
        />
      ) : (
        panel && (
          <Dialog
            practice={p}
            panel={panel}
            linked={sync.linked}
            script={p.script}
            hasHistory={p.history.size > 0 || p.favorites.size > 0 || p.wordFavorites.size > 0}
            saving={p.storing}
            storageWarning={p.storageWarning}
            close={() => {
              if (!p.storing) setPanel(undefined)
            }}
            apply={apply}
            confirm={async () => {
              if (panel === 'history') await p.clearHistory()
              else if (panel === 'clear') await p.clearSession()
              else if (pending) {
                p.change(pending)
                setPending(undefined)
              }
              setPanel(undefined)
            }}
          />
        )
      )}
    </SectionHelpContext>
  )
}

function App() {
  // Sync remounts Studio to read the replaced library. Carry this tab's view
  // across that remount without changing the saved studio script or opening
  // the lesson on other devices.
  const [view, refresh] = useState<{ generation: number; lesson?: LessonView }>({ generation: 0 })
  const [settings, setSettings] = useState<Settings>()
  const [error, setError] = useState(false)
  useEffect(() => {
    api<Settings>('settings')
      .then(setSettings)
      .catch(() => setError(true))
  }, [])
  if (!settings)
    return (
      <div className="boot">
        <img width="42" height="42" src={logo} alt="" />
        {error ? (
          <>
            <p>
              Couldn’t connect to Speaking Coach.{' '}
              {standalone && 'Check Tailscale or download the latest microphone version.'}
            </p>
            <button className="solid" onClick={() => location.reload()}>
              Reconnect
            </button>
          </>
        ) : (
          'Opening your studio…'
        )}
      </div>
    )
  return (
    <Studio
      key={view.generation}
      settings={settings}
      initialLesson={view.lesson}
      refresh={(lesson) => refresh((previous) => ({ generation: previous.generation + 1, lesson }))}
    />
  )
}
createRoot(document.getElementById('root')!).render(<App />)
