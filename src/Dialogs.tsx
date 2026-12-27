import { useLayoutEffect, useRef, useState } from 'react'
import { Preferences } from './Preferences'
import type { Practice } from './usePractice'
import { X, Scissors } from 'lucide-react'
import { SectionHelp, type HelpTopic } from './SectionHelp'
import { splitScript } from './session'
import { maxLines, type PracticeScript } from './scripts'

const titles = {
  settings: 'Settings',
  new: 'New script',
  edit: 'Edit script',
  help: 'How to practice',
  keys: 'Keyboard shortcuts',
  clear: 'Clear this session?',
  history: 'Clear script history?',
  voice: 'Change voice?',
  speed: 'Change speed?',
}

export type Panel = keyof typeof titles | { help: HelpTopic }
type DialogProps = {
  practice: Practice
  panel: Panel
  script: PracticeScript
  close: () => void
  apply: (title: string, lines: string[]) => void
  confirm: () => void
  hasHistory: boolean
  saving: boolean
  storageWarning: string
  linked: boolean
}

function Editor({
  panel,
  script,
  close,
  apply,
  hasHistory,
  saving,
  storageWarning,
  linked,
}: DialogProps) {
  const copying = panel === 'edit' && script.kind !== 'custom'
  const [title, setTitle] = useState(
    panel === 'new' ? '' : script.title + (copying ? ' (copy)' : ''),
  )
  const [text, setText] = useState(panel === 'edit' ? script.lines.join('\n') : '')
  const [automatic, setAutomatic] = useState(panel !== 'edit')
  const entries = automatic
    ? splitScript(text)
    : text
        .split(/\r?\n/)
        .map((s) => s.trim())
        .filter(Boolean)
  const problem =
    entries.length > maxLines
      ? 'Use up to ' + maxLines + ' sentences per script.'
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
      <input
        className="scriptTitle"
        aria-label="Script title"
        value={title}
        onChange={(event) => setTitle(event.target.value)}
        placeholder="Script title (optional)"
        maxLength={80}
      />
      <textarea
        ref={area}
        aria-label="Practice text"
        maxLength={maxLines * 241}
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
      {problem && (
        <p className="error" role="alert">
          {problem}
        </p>
      )}
      {panel === 'edit' && !copying && hasHistory && (
        <p className="warning">
          Changing the sentences clears the practice history for this script. Only unchanged
          sentences keep their stars.
          {linked && ' This change applies to all linked devices when they sync.'}
        </p>
      )}
      {panel === 'edit' && storageWarning && (
        <p className="warning" role="alert">
          {storageWarning}
        </p>
      )}
      {copying && (
        <p className="notice">Your changes will be saved as a separate script in this browser.</p>
      )}
      {panel === 'new' && (
        <p>
          {linked
            ? 'Scripts and progress also go to your private server when you sync.'
            : 'This browser saves your scripts and progress on this device. Clear session removes them.'}
        </p>
      )}
      <footer>
        <button onClick={close}>Cancel</button>
        <button
          className="solid"
          disabled={saving || !entries.length || !!problem}
          onClick={() => apply(title.trim() || entries[0].slice(0, 80), entries)}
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
  // Close before unmount so the browser can return focus to the opener.
  useLayoutEffect(() => {
    const el = dialog.current!
    el.showModal()
    el.querySelector('textarea')?.focus()
    return () => el.close()
  }, [])
  return (
    <dialog
      ref={dialog}
      onCancel={(event) => {
        event.preventDefault()
        close()
      }}
      onClick={(e) => {
        if (e.target === dialog.current) close()
      }}
      aria-labelledby="dialogTitle"
    >
      <div className="dialogInner" inert={props.saving} aria-busy={props.saving}>
        <header className="row">
          <h2 id="dialogTitle">{typeof panel === 'object' ? panel.help : titles[panel]}</h2>
          <button className="icon" aria-label="Close" onClick={close}>
            <X size={20} />
          </button>
        </header>
        {typeof panel === 'object' ? (
          <SectionHelp topic={panel.help} />
        ) : panel === 'settings' ? (
          <Preferences p={props.practice} close={close} />
        ) : panel === 'new' || panel === 'edit' ? (
          <Editor {...props} />
        ) : panel === 'help' ? (
          <>
            <p>
              <b>Home</b> shows your place in each practice mode. Choose <b>Continue</b> to reopen a
              script or lesson, or <b>Continue review</b> to return to a Favorites queue. Use the
              tabs to switch modes. Selecting the current course tab again opens its lesson list.
            </p>
            <p>
              <b>1. Listen.</b> In <b>Shadowing Studio</b>, choose a script under{' '}
              <b>Practice scripts</b>. Use <b>Sections</b>
              to jump to a classroom activity or a host or presenter role. This browser remembers
              your place in each script, practiced sentences, latest scores and custom scripts. Use{' '}
              <b>Clear history</b> to restart the selected script. Choose a voice and speed. Play
              the AI example as often as you like. Drag the slider below the chart to start at a
              word you want to practice.
            </p>
            <p>
              Select the star beside a sentence number to save a phrase. Open <b>My favorites</b>
              to review your recordings or practice saved phrases across scripts and videos.
              Removing a star keeps your history.
            </p>
            <p>
              For guided exercises, choose <b>Daily Practice</b> or <b>Claire's Lessons</b>. Listen
              to a demonstration, loop it, or choose <b>Explanation</b> to hear the surrounding
              lesson. For continuous speech, <b>English Podcast</b> combines both BeeLikeNative
              playlists and keeps each episode in sentence order. Each course has its own place to
              resume.
            </p>
            <p>
              Use <b>Original audio</b> to import speech from a file or a YouTube video you can use.
              The YouTube option tries English captions first and falls back to Whisper. Preview the
              words and times before starting. The picture plays silently while you listen and
              record. <b>Edit</b> reopens the transcript.
            </p>
            <p>
              Use <b>Play</b>, <b>Pause</b> and <b>Resume</b> below the video, or press Space. Drag
              the slider or jump five seconds within the sentence. The circular arrow restarts the
              sentence. Your place is saved for each video, even when you replay a take or close the
              app. Use <b>Video volume</b> beside the speed selector to boost the original speaker
              from 100% to 400%. You can adjust it while listening.
            </p>
            <p>
              <b>2. Repeat.</b> Use <b>Listen</b> beside <b>Record</b> to hear the sentence. Press
              Record, speak the line, then press Stop. You can turn on
              <b> auto-stop</b> in Settings. With Smart, enable <b>Live transcript</b> to see the
              words the coach hears as you speak. They may change. <b>Ending detected</b> means the
              coach confirmed both the words and the final sound after a pause. Stop and R always
              work. Choose Keep recording to disable auto-stop for just this take. If you see
              Upload, choose an audio file or open the downloadable microphone version. Each take
              can be up to 45 seconds.
            </p>
            <p>
              <b>Ending review</b> explains why Smart waited. <b>Earlier preview</b> shows words
              heard before the pause. A timing warning carries no grade penalty. Use{' '}
              <b>Compare endings</b> to hear the reference and your recording, then check the final
              sound tip from your completed take.
            </p>
            <p>
              In <b>My recording</b>, press <b>Recorded</b> to hear yourself or <b>Reference</b> to
              hear the speaker. Press the same button to pause or resume. Press <b>Together</b> to
              hear both voices at once and press it again to stop. Drag the orange slider to find a
              word in your recording or use the circular arrow to replay it from the start. Press{' '}
              <b>Retry</b> to record again. You can switch to the video and back without losing your
              place in either clip. Playback and the pitch chart start with the first sound of each
              voice and keep pauses inside the sentence. Use <b>My volume</b> to boost your voice
              during replay and comparisons. Choose 100% for the original volume. Your recording, AI
              voice and scores stay unchanged.
            </p>
            <p>
              <b>3. Compare.</b> The lines show how each voice rises and falls relative to its usual
              pitch in that clip. Both run from start to end, even if you speak at different speeds.
              Gaps mean no reliable pitch was detected. <b>Pitch overview</b> shows the current
              reference in green before you press Play. Recording adds your orange curve to the same
              chart. Select a point to open that part of the detailed pitch chart. Press <b>Play</b>{' '}
              to hear the reference from there.
            </p>
            <p>
              With US voices, <b>Show words</b>
              places the reference words above the curves and your aligned words below. Hover over a
              word to highlight both sections. Tap it to compare recordings or, before recording, to
              listen from that word. Scroll sideways on longer sentences.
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
              <b>4. Practice a word.</b> Tap an underlined word in your recorded sentence to see its
              IPA and a practice tip. In the popup, tap <b>Expected</b> to hear the reference or{' '}
              <b>Detected</b> to hear yourself. <b>Compare word</b> plays both in order. Choose{' '}
              <b>Passage IPA</b> to open the full comparison and explore individual sounds.
            </p>
            <p>
              Select the star to save the word. Open <b>My favorites → Words</b> to review examples,
              check suggested words or practice a particular sound.
            </p>
            <p>
              <b>Expected</b> shows the US English target. <b>Detected</b> estimates which sound
              your recording was closer to at each position. Orange marks a possible difference. A{' '}
              raised <b>?</b> marks a word with one or more sounds the model couldn’t identify
              confidently. Tap the word to see which sounds. The whole word can still earn a high
              grade. A question mark carries no extra penalty.
            </p>
            <p>
              For longer words, the large dot marks the syllable to emphasize. The IPA mark <b>ˈ</b>{' '}
              comes before it, as in /əˈɡɛn/ (again). <b>Detected</b> shows the mark only when the
              model confidently hears stress there.
            </p>
            <p>
              <b>5. Review your take.</b> Choose <b>Report</b> below the recording controls for
              sentence scores and a focused exercise. Play the example, try the change, then use
              Retry to see how the scores changed. A missing word is an estimate. Listen to confirm
              it.
            </p>
            <p>
              In <b>Rhythm &amp; stress</b>, the first row is the reference and the second is your
              take. Tap a word to compare the two. The stress number shows which syllable to
              emphasize. Pitch and volume are relative to each voice.
            </p>
            <p>
              Open <b>Profile</b> for sound differences that recur across takes. To keep your
              profile after reloading, enable{' '}
              <b>
                {props.linked
                  ? 'Remember sound counts across linked devices'
                  : 'Remember sound counts on this device'}
              </b>
              . Turning it off deletes the saved counts.
            </p>
            <p className="notice">
              Audio and text go to the computer hosting this app for local processing. No paid
              services are used. This browser keeps your latest recording, the matching reference
              and the report for each sentence. Recording again replaces that audio and report and
              keeps earlier scores. Use <b>Clear history</b> to remove a script’s practice data.{' '}
              {props.linked &&
                'When you sync, your practice, recordings, saved counts and imported media are also stored on your private server.'}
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
              'Shift + F10': 'Open actions on a focused practice word',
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
              {panel === 'history' ? (
                <>
                  Restart <b>{props.script.title}</b> at sentence one and remove its practiced
                  marks, scores, recordings, reports and sound counts. Your script, favorites and
                  other scripts’ progress stay in place.
                </>
              ) : panel === 'clear' ? (
                'This removes all imported media, course lessons, custom scripts, favorites, saved practice history, recordings, reports and pronunciation counts from this browser and restores the default voice and speed.'
              ) : (
                'This changes the reference across all scripts. You can review saved takes at their original voice and speed until you record those sentences again.'
              )}
            </p>
            {props.linked && (panel === 'history' || panel === 'clear') && (
              <p className="warning">
                This also removes the data from your private server and other linked devices when
                they sync.
              </p>
            )}
            <footer>
              <button onClick={close}>Cancel</button>
              <button className="solid" onClick={confirm}>
                {props.saving
                  ? 'Clearing…'
                  : panel === 'history'
                    ? 'Clear history'
                    : panel === 'clear'
                      ? 'Clear session'
                      : 'Continue'}
              </button>
            </footer>
          </>
        )}
      </div>
    </dialog>
  )
}
