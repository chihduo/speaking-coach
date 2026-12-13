import { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  AudioLines,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  FileText,
  Gauge,
  Keyboard,
  LoaderCircle,
  Mic,
  Pencil,
  Play,
  Plus,
  RotateCcw,
  Square,
  Upload,
  Volume2,
  X,
} from 'lucide-react'
import { Dialog, type Panel } from './Dialogs'
import { Landscape } from './Landscape'
import { Pitch } from './Pitch'
import { PracticeSentence, WordFeedback } from './Pronunciation'
import { usePractice, type Practice } from './usePractice'
import { api, logo, standalone, starter, type Settings } from './session'
import './studio.css'

function Script({ p, edit }: { p: Practice; edit: () => void }) {
  const list = useRef<HTMLOListElement>(null)
  useEffect(() => {
    const el = list.current!
    const current = el.children[p.index] as HTMLElement
    if (
      current.offsetTop < el.scrollTop ||
      current.offsetTop + current.clientHeight > el.scrollTop + el.clientHeight
    )
      el.scrollTop = Math.max(0, current.offsetTop - 20)
  }, [p.index, p.lines])
  return (
    <aside className="card script">
      <header className="row">
        <h2>
          <FileText size={20} />
          Practice script
        </h2>
        <button className="link" disabled={p.busy} onClick={edit}>
          <Pencil size={15} /> Edit
        </button>
      </header>
      <div className="progress">
        <span>
          {p.takes.size === p.lines.length
            ? 'All sentences practiced'
            : `${p.takes.size} of ${p.lines.length} practiced`}
        </span>
        <progress max={p.lines.length} value={p.takes.size} aria-label="Sentences practiced" />
      </div>
      <ol ref={list}>
        {p.lines.map((text, i) => (
          <li key={i}>
            <button
              aria-current={i === p.index ? 'step' : undefined}
              className={(i === p.index ? 'current ' : '') + (p.takes.has(i) ? 'done' : '')}
              onClick={() => {
                if (i !== p.index) p.change({ index: i })
              }}
              disabled={p.busy}
            >
              <span className="number">
                {p.takes.has(i) ? <Check size={16} aria-label="Practiced" /> : i + 1}
              </span>
              <span className="line">{text}</span>
              {i === p.index && <AudioLines size={19} />}
            </button>
          </li>
        ))}
      </ol>
    </aside>
  )
}

function Studio({ settings }: { settings: Settings }) {
  const p = usePractice(settings)
  const [panel, setPanel] = useState<Panel>()
  const [pending, setPending] = useState<{ voice: string } | { speed: number }>()
  const file = useRef<HTMLInputElement>(null)
  const { index, lines, take, mode, loading, busy, voice, speed } = p
  const current = lines[index]
  const selected = settings.voices.find((v) => v.id === voice)!
  const isPlaying = p.player.playing && p.player.mode === 'reference'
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
  function show(which: Panel) {
    p.player.pause()
    setPanel(which)
  }
  function choose(next: { voice: string } | { speed: number }) {
    if (!p.takes.size) p.change(next)
    else {
      setPending(next)
      show('voice' in next ? 'voice' : 'speed')
    }
  }
  function apply(entries: string[]) {
    p.change({ lines: [...entries], index: 0 })
    setPanel(undefined)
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
          <button className="solid new" onClick={() => show('new')} disabled={busy}>
            <Plus size={19} /> New script
          </button>
        </div>
        <div className="workspace">
          <div className="practice">
            <section className="card player">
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
                <label className="picker">
                  <Volume2 size={18} />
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
                <div className="transport">
                  {busy ? (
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
                    </>
                  )}
                </div>
                <label className="picker speed">
                  <Gauge size={18} />
                  {speed.toFixed(2).replace(/0$/, '')}×<ChevronDown size={14} />
                  <select
                    disabled={busy}
                    value={speed}
                    aria-label="Speaking speed"
                    onChange={(e) => choose({ speed: Number(e.target.value) })}
                  >
                    {[0.7, 0.8, 0.9, 1, 1.1, 1.2].map((n) => (
                      <option key={n} value={n}>
                        {n.toFixed(1)}×
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              {take && !p.error && !p.busy && <WordFeedback p={p} />}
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
            <Pitch p={p} help={() => show('help')} upload={upload} />
          </div>
          <Script p={p} edit={() => show('edit')} />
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
      {panel && (
        <Dialog
          panel={panel}
          lines={lines}
          hasTakes={p.takes.size > 0}
          close={() => setPanel(undefined)}
          apply={apply}
          confirm={() => {
            if (panel === 'clear') apply(starter)
            else if (pending) {
              p.change(pending)
              setPending(undefined)
              setPanel(undefined)
            }
          }}
        />
      )}
    </>
  )
}

function App() {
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
  return <Studio settings={settings} />
}
createRoot(document.getElementById('root')!).render(<App />)
