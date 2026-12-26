import { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  AudioLines,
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
  Speech,
  Square,
  Upload,
  Volume2,
  X,
} from 'lucide-react'
import { Dialog, type Panel } from './Dialogs'
import { SyncButton, SyncDialog } from './SyncDialog'
import { useSync } from './useSync'
import { OriginalDialog } from './OriginalDialog'
import { SyncedVideo } from './SyncedVideo'
import { Landscape } from './Landscape'
import { Pitch } from './Pitch'
import { PitchOverview } from './PitchOverview'
import { PracticeSentence, WordFeedback } from './Pronunciation'
import { usePractice, type Practice } from './usePractice'
import { ScriptPanel } from './ScriptPanel'
import { speeds, volumeLevels } from './practiceStorage'
import { Report, ReportLinks } from './Report'
import { api, logo, standalone, type Settings } from './session'
import './studio.css'
import './original.css'

function Studio({ settings, refresh }: { settings: Settings; refresh: () => void }) {
  const p = usePractice(settings)
  const [linkedVideo, setLinkedVideo] = useState(() =>
    settings.youtube ? /^#youtube=([\w-]{11})$/.exec(location.hash)?.[1] : undefined,
  )
  const [panel, setPanel] = useState<Panel | 'import' | 'transcript' | 'sync' | undefined>(
    linkedVideo ? 'import' : undefined,
  )
  const sync = useSync(
    settings,
    p.busy || p.player.playing || !!panel,
    p.syncWarning || p.soundProfile.warning,
    refresh,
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
  const isPlaying = p.player.playing && p.player.mode === 'reference'
  const replayingTake = p.player.playing && p.player.mode === 'take'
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
        e.metaKey ||
        e.ctrlKey ||
        e.altKey ||
        e.repeat ||
        panel ||
        e.target instanceof HTMLSelectElement
      )
        return
      const app = actions.current
      if (e.code === 'Escape') {
        if (app.busy || app.error) app.cancel()
        else app.player.stop()
        return
      }
      if (e.code === 'KeyR' && canRecord) {
        e.preventDefault()
        void app.toggleRecording()
        return
      }
      if (app.busy) return
      if (e.code === 'ArrowRight' && app.index + 1 < app.lines.length)
        app.change({ index: app.index + 1 })
      if (e.code === 'ArrowLeft' && app.index > 0) app.change({ index: app.index - 1 })
      if (
        e.code === 'Space' &&
        e.target !== keyboardButton &&
        !(e.target instanceof HTMLElement && e.target.tagName === 'SUMMARY')
      ) {
        e.preventDefault()
        void app.player.toggle()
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
  }, [panel, canRecord])
  function show(which: Panel | 'import' | 'transcript' | 'sync') {
    p.player.pause()
    setPanel(which)
  }
  function choose(next: { voice: string } | { speed: number }) {
    if (!p.sessions.some((session) => session.takes.size)) p.change(next)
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
  return (
    <>
      <div className="top">
        <div className="wrap row">
          <div className="brand">
            <img src={logo} alt="" width="37" height="37" />
            Speaking Coach
          </div>
          <nav>
            {sync.available && <SyncButton sync={sync} disabled={busy} open={() => show('sync')} />}
            <button className="shortcuts" disabled={busy} onClick={() => show('keys')}>
              <Keyboard />
              Shortcuts
            </button>
            <button disabled={busy} onClick={() => show('help')} aria-label="How to practice">
              <CircleHelp />
              <span>How to practice</span>
            </button>
          </nav>
        </div>
      </div>
      <main className="wrap">
        <div className="title row">
          <h1>Shadowing studio</h1>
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
        </div>
        <div className="workspace">
          <div className="practice">
            <section className={'card player' + (p.video ? ' withVideo' : '')}>
              {p.video && <SyncedVideo p={p} file={p.video} />}
              <div className="scene">
                <div className="art">
                  <Landscape />
                </div>
                <button
                  className="arrow"
                  disabled={busy || index === 0}
                  onClick={() => p.change({ index: index - 1 })}
                  aria-label="Previous sentence"
                >
                  <ChevronLeft />
                </button>
                <div className="sentence" aria-live="polite">
                  <span>
                    {p.section?.role && p.section.role + ' · '}
                    Sentence {index + 1} of {lines.length}
                  </span>
                  <p
                    className={current.length > 108 ? 'long' : current.length > 53 ? 'medium' : ''}
                  >
                    <PracticeSentence p={p} />
                  </p>
                </div>
                <button
                  className="arrow"
                  disabled={busy || index === lines.length - 1}
                  onClick={() => p.change({ index: index + 1 })}
                  aria-label="Next sentence"
                >
                  <ChevronRight />
                </button>
              </div>
              <div className="controls">
                {p.source ? (
                  <button
                    className="picker sourceName"
                    onClick={() => show('transcript')}
                    disabled={busy}
                    title="Review transcript"
                  >
                    <AudioLines size={18} /> Original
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
                )}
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
                      <button
                        className="solid record"
                        disabled={!p.clip}
                        onClick={canRecord ? p.toggleRecording : upload}
                      >
                        {canRecord ? <Mic size={19} /> : <Upload size={18} />}
                        {canRecord ? (take ? 'Retry' : 'Record') : 'Upload'}
                      </button>
                      {take && (
                        <button
                          className="outline"
                          aria-label={replayingTake ? 'Stop replay' : 'Replay my recording'}
                          title={
                            replayingTake ? 'Stop playback' : 'Hear your recording from the start'
                          }
                          onClick={replayingTake ? p.player.stop : () => p.player.replay('take')}
                        >
                          {replayingTake ? (
                            <Square size={15} fill="currentColor" />
                          ) : (
                            <RotateCcw size={17} />
                          )}
                          {replayingTake ? 'Stop' : 'Replay'}
                        </button>
                      )}
                    </>
                  )}
                </div>
                {take && (
                  <label
                    className="picker takeVolume"
                    title="My volume · 100% is the original level"
                  >
                    <Volume2 size={18} />
                    {p.takeVolume}%<ChevronDown size={14} />
                    <select
                      aria-label="My volume"
                      disabled={busy}
                      value={p.takeVolume}
                      onChange={(event) => p.setTakeVolume(Number(event.target.value))}
                    >
                      {volumeLevels.map((level) => (
                        <option key={level} value={level}>
                          {level}%
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                <label className="picker speed">
                  <Gauge size={18} />
                  {speed.toFixed(2).replace(/0$/, '')}×<ChevronDown size={14} />
                  <select
                    disabled={busy}
                    value={speed}
                    aria-label="Speaking speed"
                    onChange={(e) => choose({ speed: Number(e.target.value) })}
                  >
                    {speeds.map((n) => (
                      <option key={n} value={n}>
                        {n.toFixed(1)}×
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              {take && !p.error && !p.busy && <ReportLinks take={take} />}
              {p.takes.size > 0 && !p.error && !p.busy && (
                <>
                  <PitchOverview p={p} />
                  <WordFeedback p={p} />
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
            <Pitch p={p} help={() => show('help')} upload={upload} />
          </div>
          <ScriptPanel
            p={p}
            edit={() => show(p.source ? 'transcript' : 'edit')}
            reset={() => show('history')}
          />
        </div>
        <div className="bottom">
          <button onClick={() => show('clear')} disabled={busy}>
            <RotateCcw size={15} />
            Clear session
          </button>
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
            panel={panel}
            linked={sync.linked}
            script={p.script}
            hasHistory={p.history.size > 0}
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
    </>
  )
}

function App() {
  const [generation, refresh] = useState(0)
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
  return <Studio key={generation} settings={settings} refresh={() => refresh((n) => n + 1)} />
}
createRoot(document.getElementById('root')!).render(<App />)
