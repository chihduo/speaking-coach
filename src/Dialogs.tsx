import { useEffect, useRef, useState } from 'react'
import { X, ListRestart, Scissors } from 'lucide-react'
import { splitScript, starter } from './session'

export type Panel = 'help' | 'keys' | 'new' | 'edit' | 'clear' | 'voice' | 'speed'
type DialogProps = {
  panel: Panel
  lines: string[]
  close: () => void
  apply: (lines: string[]) => void
  confirm: () => void
  hasTakes: boolean
}

function Editor({ panel, lines, close, apply, hasTakes }: DialogProps) {
  const [text, setText] = useState(panel === 'edit' ? lines.join('\n') : '')
  const [automatic, setAutomatic] = useState(panel !== 'edit')
  const entries = automatic
    ? splitScript(text)
    : text
        .split(/\r?\n/)
        .map((s) => s.trim())
        .filter(Boolean)
  const problem =
    entries.length > 60
      ? 'Use up to 60 sentences per session.'
      : entries.find((s) => s.length > 240)
        ? 'Split lines longer than 240 characters.'
        : entries.find((s) => !/[A-Za-z0-9]/.test(s))
          ? 'Each sentence needs English text.'
          : ''
  const area = useRef<HTMLTextAreaElement>(null)
  return (
    <>
      <p>
        {automatic
          ? 'Paste English text. We’ll split it into sentences for you.'
          : 'Use one sentence per line. Add or remove line breaks to adjust the split.'}
      </p>
      <textarea
        ref={area}
        aria-label="Practice text"
        maxLength={14400}
        value={text}
        rows={8}
        spellCheck={false}
        placeholder="Paste or type your script here…"
        onChange={(event) => setText(event.target.value)}
      />
      <div className="editorTools">
        <button
          className="link"
          disabled={!text.trim()}
          onClick={() => {
            setText(splitScript(text).join('\n'))
            setAutomatic(false)
            area.current?.focus()
          }}
        >
          <Scissors size={15} />
          {automatic ? 'Review split' : 'Split sentences'}
        </button>
        <span>
          {entries.length} sentence{entries.length === 1 ? '' : 's'}
        </span>
      </div>
      {panel === 'new' && (
        <button
          className="link"
          onClick={() => {
            setText(starter.join('\n'))
            setAutomatic(false)
          }}
        >
          <ListRestart size={16} /> Use sample script
        </button>
      )}
      {problem && (
        <p className="error" role="alert">
          {problem}
        </p>
      )}
      {hasTakes && <p className="warning">Starting this script clears your current recordings.</p>}
      <footer>
        <button onClick={close}>Cancel</button>
        <button
          className="solid"
          disabled={!entries.length || !!problem}
          onClick={() => apply(entries)}
        >
          Start practice
        </button>
      </footer>
    </>
  )
}

export function Dialog(props: DialogProps) {
  const { panel, close, confirm } = props
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const el = dialog.current!
    el.showModal()
    el.querySelector('textarea')?.focus()
    return () => el.close()
  }, [])
  return (
    <dialog
      ref={dialog}
      onCancel={close}
      onClick={(e) => {
        if (e.target === dialog.current) close()
      }}
      aria-labelledby="dialogTitle"
    >
      <div className="dialogInner">
        <header className="row">
          <h2 id="dialogTitle">
            {
              {
                new: 'New script',
                edit: 'Edit script',
                help: 'How to practice',
                keys: 'Keyboard shortcuts',
                clear: 'Clear this session?',
                voice: 'Change voice?',
                speed: 'Change speed?',
              }[panel]
            }
          </h2>
          <button className="icon" aria-label="Close" onClick={close}>
            <X size={20} />
          </button>
        </header>
        {panel === 'new' || panel === 'edit' ? (
          <Editor {...props} />
        ) : panel === 'help' ? (
          <>
            <p>
              <b>1. Listen.</b> Pick a sentence, voice and speed. Play the AI example as often as
              you like. Drag the slider below the chart to start at a word you want to practice.
            </p>
            <p>
              <b>2. Repeat.</b> Press Record, speak the line, then press Stop. If you see Upload,
              choose an audio file or open the downloadable microphone version. Each take can be up
              to 45 seconds. Playback skips silence before and after you speak and keeps pauses
              within the sentence.
            </p>
            <p>
              <b>3. Compare.</b> The lines show how each voice rises and falls relative to its usual
              pitch in that clip. Both run from start to end, even if you speak at different speeds.
              Gaps mean no reliable pitch was detected.
            </p>
            <p>
              Choose <b>Reference</b> or <b>My take</b> in the player. Press <b>Pause</b> to hold
              your place and <b>Resume</b> to continue. The circular arrow replays from the start.
              The square stops playback and returns the slider to zero.
            </p>
            <p>
              Use <b>Play both</b> to hear the clips in sequence or <b>Play together</b> to hear
              them simultaneously. The slider controls both voices.
            </p>
            <p>
              <b>4. Practice a word.</b> With a US voice, look for a highlighted word or choose one
              yourself. <b>Compare word</b> plays the example first, then your voice. Try the sound
              cue and record the whole sentence again. Grades are estimates. A sound cue is a
              practice suggestion, and natural accents can vary.
            </p>
            <p className="notice">
              Audio and text go to the computer hosting this app for local processing. No paid
              services are used. Takes stay in this tab until you clear or reload it.
            </p>
          </>
        ) : panel === 'keys' ? (
          <div className="keys">
            {Object.entries({
              Space: 'Play, pause or resume',
              R: 'Record or stop recording',
              P: 'Play both clips in sequence',
              T: 'Play both clips together',
              '← →': 'Change sentences or seek 0.05 s on the slider',
              'Shift + ← →': 'Seek 0.01 s on the slider',
              Esc: 'Stop playback, discard recording or close dialog',
            }).map(([key, label]) => (
              <div key={key}>
                <span>{label}</span>
                <kbd>{key}</kbd>
              </div>
            ))}
          </div>
        ) : (
          <>
            <p>
              {panel === 'clear'
                ? 'Your script and takes will be removed and the sample script restored.'
                : 'Changing this setting clears the current takes so comparisons use the new reference.'}
            </p>
            <footer>
              <button onClick={close}>Cancel</button>
              <button className="solid" onClick={confirm}>
                {panel === 'clear' ? 'Clear session' : 'Continue'}
              </button>
            </footer>
          </>
        )}
      </div>
    </dialog>
  )
}
