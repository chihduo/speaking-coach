import { useEffect, useRef, useState } from 'react'
import {
  AudioLines,
  FileVideo,
  LoaderCircle,
  Play,
  Scissors,
  Square,
  Trash2,
  X,
} from 'lucide-react'
import { audio, audioError } from './audio'
import { readSegment } from './syncMedia'
import { maxTranscriptChars } from './sentenceCuts'
import {
  clock,
  fromOriginal,
  rate,
  seconds,
  transcribe,
  youtubeId,
  youtubeMedia,
  type Draft,
  type Line,
} from './original'
import type { Practice } from './usePractice'

function issue(lines: Line[], i: number, duration: number) {
  const { text, start, end } = lines[i]
  if (!/[A-Za-z0-9]/.test(text)) return 'Enter the spoken English text.'
  if (text.trim().length > maxTranscriptChars) return 'Split this sentence into shorter lines.'
  if (!Number.isFinite(start + end) || start < 0 || end > duration || end - start < 0.2)
    return 'Check both times. Use at least 0.2 seconds within the source.'
  if (i && start < lines[i - 1].end) return 'This overlaps the preceding sentence.'
  if (end - start > 45) return 'Split this line into clips of 45 seconds or less.'
}

function splitLine(line: Line, caret: number, times: [number, number][]) {
  const { text, start, end } = line
  const middle = caret > 0 && caret < text.length ? caret : text.length / 2
  const gaps = Array.from(text.matchAll(/\s+/g), (m) => m.index!).filter(
    (i) => i > 0 && i < text.trimEnd().length,
  )
  if (!gaps.length) return [line]
  const gap = gaps.reduce((a, b) => (Math.abs(a - middle) < Math.abs(b - middle) ? a : b))
  // Keep splits between speech sounds, including after a merge. A corrected
  // transcript may have a different word count, so allow a manual adjustment.
  const words = times.filter(([a, b]) => (a + b) / 2 >= start && (a + b) / 2 < end)
  const index = text.slice(0, gap).trim().split(/\s+/).length
  const timed = words.length === text.trim().split(/\s+/).length
  const cut = seconds(
    timed
      ? (words[index - 1][1] + words[index][0]) / 2
      : start + ((end - start) * gap) / text.length,
  )
  return [
    { text: text.slice(0, gap).trim(), start, end: cut },
    { text: text.slice(gap).trim(), start: cut, end },
  ]
}

export function OriginalDialog({
  p,
  edit,
  close,
  youtube,
  linkedVideo,
  linked,
}: {
  linked: boolean
  p: Practice
  edit: boolean
  close: () => void
  youtube?: boolean
  linkedVideo?: string
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [file, setFile] = useState<File>()
  const [online, setOnline] = useState(!!linkedVideo)
  const [url, setUrl] = useState(
    linkedVideo ? 'https://www.youtube.com/watch?v=' + linkedVideo : '',
  )
  const id = online ? youtubeId(url) : undefined
  const existing = id
    ? p.sessions.findIndex(
        (s) => !s.script.original?.course && s.script.original?.youtube?.id === id,
      )
    : -1
  const [companion, setCompanion] = useState<File>()
  const [title, setTitle] = useState(edit ? p.script.title : '')
  const [draft, setDraft] = useState<Draft>()
  const [error, setError] = useState('')
  const [stage, setStage] = useState(edit ? 'Opening your source…' : '')
  const [progress, setProgress] = useState(0)
  const [deleting, setDeleting] = useState(false)
  const [playing, setPlaying] = useState<number>()
  const controller = useRef(new AbortController())
  const speaker = useRef<AudioBufferSourceNode | undefined>(undefined)
  const previewId = useRef(0)

  function stop() {
    previewId.current++
    if (speaker.current) {
      speaker.current.onended = null
      speaker.current.stop()
      speaker.current = undefined
    }
    setPlaying(undefined)
  }

  useEffect(() => {
    const node = dialog.current!
    node.showModal()
    const signal = controller.current.signal
    if (edit && p.source) {
      const source = p.source
      source
        .load()
        .then((media) => {
          if (!signal.aborted) setDraft(fromOriginal(source.metadata, p.lines, media))
        })
        .catch((e) => setError(audioError(e)))
        .finally(() => setStage(''))
    }
    return () => {
      controller.current.abort()
      stop()
      node.close()
    }
  }, [])

  async function prepare() {
    if (online && !id) return
    if (existing >= 0) {
      p.selectScript(existing)
      close()
      return
    }
    setError('')
    setProgress(0)
    setStage(id ? 'Looking for English captions…' : 'Reading the audio track…')
    const signal = controller.current.signal
    try {
      const video = id
        ? await youtubeMedia(id, signal, (bytes, total) => {
            setStage(
              'Getting audio and video · ' +
                (bytes / 1e6).toFixed(1) +
                (total ? ' of ' + (total / 1e6).toFixed(1) : '') +
                ' MB',
            )
            if (total > 0) setProgress(Math.min(1, bytes / total))
          })
        : undefined
      if (signal.aborted) return
      const input = video?.file ?? file
      if (!input) return
      if (video) {
        setTitle(video.title)
        setStage(video.words.length ? 'Matching captions to speech…' : 'Reading the audio track…')
      }
      const result = await transcribe(
        input,
        video ? video.companion : companion,
        signal,
        (done, total) => {
          setStage(
            done === total
              ? 'Checking short words…'
              : 'Transcribing English · ' + clock(done) + ' of ' + clock(total),
          )
          setProgress(done / total)
        },
        video?.words,
      )
      if (video && id) result.youtube = { id, source: video.source }
      if (!signal.aborted) setDraft(result)
    } catch (e) {
      if (!signal.aborted) setError(audioError(e))
    } finally {
      setStage('')
    }
  }

  async function listen(i: number) {
    stop()
    if (!draft || playing === i) return
    const { start, end } = draft.lines[i]
    const token = previewId.current
    try {
      const ctx = await audio()
      const samples = new Int16Array(
        await readSegment(draft.media.audio, start, end, controller.current.signal),
      )
      if (previewId.current !== token) return
      const buffer = ctx.createBuffer(1, samples.length, rate)
      const data = buffer.getChannelData(0)
      for (let j = 0; j < samples.length; j++) data[j] = samples[j] / 32768
      const node = ctx.createBufferSource()
      node.buffer = buffer
      node.connect(ctx.destination)
      speaker.current = node
      setPlaying(i)
      node.onended = () => {
        if (token === previewId.current) {
          speaker.current = undefined
          setPlaying(undefined)
        }
      }
      node.start()
    } catch (e) {
      setError(audioError(e))
    }
  }

  function replace(i: number, count: number, ...added: Line[]) {
    stop()
    if (!draft) return
    const lines = draft.lines.slice()
    lines.splice(i, count, ...added)
    setDraft({ ...draft, lines })
  }

  async function save() {
    if (!draft) return
    stop()
    setError('')
    try {
      await p.saveOriginal(
        title.trim() || draft.lines[0].text.slice(0, 80),
        draft.lines.map((l) => l.text.trim()),
        {
          duration: draft.duration,
          video: !!draft.media.video,
          youtube: draft.youtube,
          ranges: draft.lines.map((l) => [l.start, l.end]),
        },
        edit ? undefined : draft.media,
      )
      close()
    } catch (e) {
      setError(audioError(e))
    }
  }

  const issues = draft?.lines.map((_, i) => issue(draft.lines, i, draft.duration)) ?? []
  const bad = issues.findIndex(Boolean)
  return (
    <dialog
      ref={dialog}
      className="originalDialog"
      aria-labelledby="originalTitle"
      onCancel={(event) => {
        event.preventDefault()
        if (!p.storing) close()
      }}
    >
      <div className="dialogInner" inert={p.storing} aria-busy={p.storing}>
        <header className="row">
          <h2 id="originalTitle">
            {deleting ? 'Remove this import?' : draft ? 'Review transcript' : 'Original audio'}
          </h2>
          <button className="icon" aria-label="Close" onClick={close}>
            <X size={20} />
          </button>
        </header>
        {deleting ? (
          <p>
            Remove <b>{p.script.title}</b>, its media, transcript, favorites, recordings and history
            from this browser? Your original files stay on your device.{' '}
            {linked &&
              'This also removes the import and its history from the server and linked devices when they sync.'}
          </p>
        ) : stage ? (
          <div className="importStatus" role="status">
            <LoaderCircle className="spin" size={22} />
            <b>{stage}</b>
            <progress max={1} value={progress || undefined} />
            <small>
              {online
                ? 'You can cancel this import. Only the selected video will be added.'
                : 'Whisper runs on the computer hosting Speaking Coach. You can cancel at any time.'}
            </small>
          </div>
        ) : draft ? (
          <>
            <div className="sourceSummary">
              <AudioLines size={17} />
              {clock(draft.duration)} · {draft.lines.length}{' '}
              {draft.lines.length === 1 ? 'sentence' : 'sentences'}
              {draft.media.video ? ' · Muted video' : ''}
            </div>
            {draft.youtube && (
              <p className="captionInfo">
                <b>
                  {draft.youtube.source === 'Whisper'
                    ? 'Local Whisper transcript'
                    : draft.youtube.source}
                </b>{' '}
                ·{' '}
                <a
                  href={'https://www.youtube.com/watch?v=' + draft.youtube.id}
                  target="_blank"
                  rel="noreferrer"
                >
                  Watch on YouTube
                </a>
              </p>
            )}
            <input
              className="scriptTitle"
              aria-label="Script title"
              maxLength={80}
              placeholder="Script title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
            <p>
              Preview each line and correct the words or times in seconds. Place the cursor between
              words to split a line.
            </p>
            <div className="transcript">
              {draft.lines.map((line, i) => {
                const next = draft.lines[i + 1]
                return (
                  <div className="transcriptLine" key={i}>
                    <span className="lineNumber">{i + 1}</span>
                    <button
                      className="previewLine"
                      aria-label={(playing === i ? 'Stop preview ' : 'Preview sentence ') + (i + 1)}
                      disabled={!!issues[i]}
                      onClick={() => listen(i)}
                    >
                      {playing === i ? (
                        <Square size={14} fill="currentColor" />
                      ) : (
                        <Play size={14} fill="currentColor" />
                      )}
                    </button>
                    <textarea
                      rows={2}
                      aria-label={'Sentence ' + (i + 1)}
                      value={line.text}
                      onChange={(e) => replace(i, 1, { ...line, text: e.target.value })}
                    />
                    <div className="lineTools">
                      {(['start', 'end'] as const).map((key) => (
                        <label key={key}>
                          {key === 'start' ? 'From' : 'to'}{' '}
                          <input
                            type="number"
                            min={0}
                            step="0.001"
                            aria-label={
                              (key === 'start' ? 'Start' : 'End') + ' of sentence ' + (i + 1)
                            }
                            value={Number.isFinite(line[key]) ? line[key] : ''}
                            onChange={(e) =>
                              replace(i, 1, { ...line, [key]: e.target.valueAsNumber })
                            }
                          />
                        </label>
                      ))}
                      <button
                        className="link"
                        disabled={!/\S\s+\S/.test(line.text)}
                        onClick={(e) => {
                          const area = e.currentTarget
                            .closest('.transcriptLine')!
                            .querySelector('textarea')!
                          replace(
                            i,
                            1,
                            ...splitLine(line, area.selectionStart, draft.media.wordTimes),
                          )
                        }}
                      >
                        <Scissors size={14} /> Split
                      </button>
                      {next && (
                        <button
                          className="link"
                          onClick={() =>
                            replace(i, 2, {
                              ...line,
                              end: next.end,
                              text: line.text.trim() + ' ' + next.text.trim(),
                            })
                          }
                        >
                          Merge next
                        </button>
                      )}
                      <button
                        aria-label={'Remove sentence ' + (i + 1)}
                        className="link"
                        disabled={draft.lines.length === 1}
                        onClick={() => replace(i, 1)}
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                    {issues[i] && <small className="error">{issues[i]}</small>}
                  </div>
                )
              })}
            </div>
            {bad >= 0 && (
              <p className="error" role="alert">
                Check sentence {bad + 1} before saving.
              </p>
            )}
            {edit && (p.history.size > 0 || p.favorites.size > 0 || p.wordFavorites.size > 0) && (
              <p className="warning">
                Changing text or times clears this script’s practice history. Only unchanged
                sentences keep their stars. Renaming the script preserves history.{' '}
                {linked && 'These changes apply to all linked devices when they sync.'}
              </p>
            )}
          </>
        ) : (
          !edit && (
            <>
              {youtube && (
                <div className="importTabs" role="group" aria-label="Import source">
                  <button
                    aria-pressed={!online}
                    onClick={() => {
                      setOnline(false)
                      setError('')
                    }}
                  >
                    Local file
                  </button>
                  <button
                    aria-pressed={online}
                    onClick={() => {
                      setOnline(true)
                      setError('')
                    }}
                  >
                    YouTube
                  </button>
                </div>
              )}
              {online ? (
                <>
                  <p>
                    Use a public English video up to one hour long. We’ll use English captions when
                    available and local Whisper otherwise.
                  </p>
                  <label className="youtubeLink">
                    YouTube link
                    <input
                      type="url"
                      className="scriptTitle"
                      placeholder="https://www.youtube.com/watch?v=…"
                      value={url}
                      onChange={(e) => {
                        setUrl(e.target.value)
                        setError('')
                      }}
                    />
                  </label>
                  {url && !id && (
                    <p className="error" role="alert">
                      Paste a link to one YouTube video.
                    </p>
                  )}
                  {existing >= 0 ? (
                    <p className="notice">
                      Already saved as <b>{p.sessions[existing].script.title}</b>. Resume where you
                      left off.
                    </p>
                  ) : (
                    <p className="notice">
                      Import only videos you have permission to use. Your private host requests the
                      video and captions from YouTube. Starting practice saves a copy in this
                      browser. {linked && 'Sync also stores the import on your private server.'}
                    </p>
                  )}
                </>
              ) : (
                <>
                  <p>
                    Choose English speech to shadow. Whisper will turn it into timed sentences.
                    Videos play muted alongside the original audio.
                  </p>
                  <label className="chooseSource">
                    <AudioLines size={25} />
                    <b>{file?.name || 'Choose audio or video'}</b>
                    <span>WAV, MP3, M4A, MP4 or WebM · Up to 512 MB and one hour</span>
                    <input
                      type="file"
                      aria-label="Choose audio or video"
                      accept="audio/*,video/*,.m4a,.mp4,.webm"
                      onChange={(e) => {
                        const selected = e.target.files?.[0]
                        if (selected) {
                          setFile(selected)
                          setTitle(selected.name.replace(/\.[^.]+$/, '').slice(0, 80))
                          setError('')
                        }
                      }}
                    />
                  </label>
                  <div className="companion">
                    <label className="link">
                      <FileVideo size={17} />
                      {companion?.name || 'Attach separate video (optional)'}
                      <input
                        type="file"
                        aria-label="Attach separate video"
                        accept="video/*,.mp4,.webm"
                        onChange={(e) => {
                          setCompanion(e.target.files?.[0])
                          e.target.value = ''
                        }}
                      />
                    </label>
                    {companion && (
                      <button
                        aria-label="Remove attached video"
                        onClick={() => setCompanion(undefined)}
                      >
                        <X size={16} />
                      </button>
                    )}
                  </div>
                  {companion && (
                    <p>
                      Both files should start at the same moment. The attached video will play
                      muted.
                    </p>
                  )}
                  <p className="notice">
                    Only audio goes to your private host for transcription. This browser saves the
                    source and transcript.{' '}
                    {linked &&
                      'Sync also stores your imported audio, video and transcript on that server.'}{' '}
                    Use media you have permission to import.
                  </p>
                </>
              )}
            </>
          )
        )}
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <footer>
          {edit && !deleting && (
            <button
              className="removeSource"
              onClick={() => {
                stop()
                setDeleting(true)
              }}
            >
              Remove import
            </button>
          )}
          <button onClick={deleting ? () => setDeleting(false) : close}>Cancel</button>
          {deleting ? (
            <button
              className="solid stop"
              onClick={async () => {
                if (await p.removeOriginal()) close()
                else setError('Couldn’t remove the import. Check browser storage.')
              }}
            >
              Remove
            </button>
          ) : draft ? (
            <button className="solid" disabled={bad >= 0} onClick={save}>
              {edit ? 'Save changes' : 'Start practice'}
            </button>
          ) : (
            !stage &&
            !edit && (
              <button className="solid" disabled={online ? !id || p.busy : !file} onClick={prepare}>
                {online ? (existing >= 0 ? 'Resume practice' : 'Import video') : 'Transcribe'}
              </button>
            )
          )}
        </footer>
      </div>
    </dialog>
  )
}
