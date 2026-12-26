import { useEffect, useMemo, useState } from 'react'
import {
  ChevronDown,
  FileText,
  ListVideo,
  LoaderCircle,
  MessageCircle,
  Pause,
  Play,
} from 'lucide-react'
import { commentText, commentsFor, type CommentClip } from './instructorComments'
import { clock } from './original'
import { SectionHeading } from './SectionHelp'
import type { Practice } from './usePractice'

export function InstructorComments({ p }: { p: Practice }) {
  const { source, comments, index } = p
  const clips = useMemo(() => (source ? commentsFor(source.metadata, index) : []), [source, index])
  const [expanded, setExpanded] = useState(true)
  const [showText, setShowText] = useState(false)
  const [selected, setSelected] = useState<CommentClip>()
  const [text, setText] = useState<string>()
  const current = comments.clip ?? (selected && clips.includes(selected) ? selected : clips[0])
  useEffect(() => {
    if (comments.clip) setSelected(comments.clip)
  }, [comments.clip])
  useEffect(() => {
    if (!showText || !source || !current) return
    let live = true
    setText(undefined)
    source.load().then(
      (media) => {
        if (live) setText(commentText(media, current))
      },
      () => {
        if (live) setText('')
      },
    )
    return () => {
      live = false
    }
  }, [current, source, showText])
  if (!clips.length || !source) return null

  return (
    <section className="instructor" aria-label="Instructor's comments">
      <header>
        <SectionHeading as="strong" title="Instructor's comments">
          <MessageCircle size={16} />
        </SectionHeading>
        <div className="commentActions">
          {expanded && clips.length > 1 && (
            <button
              type="button"
              disabled={p.busy}
              onClick={() => p.listenToComments(clips)}
              aria-label="Play all comments"
            >
              <ListVideo size={16} /> Play all
            </button>
          )}
          {expanded && (
            <button
              type="button"
              aria-expanded={showText}
              aria-label={showText ? 'Hide transcript' : 'Show transcript'}
              onClick={() => setShowText(!showText)}
            >
              <FileText size={15} /> {showText ? 'Hide' : 'Show'} transcript
            </button>
          )}
          <button
            type="button"
            className="commentExpand"
            aria-expanded={expanded}
            aria-label={expanded ? 'Collapse comments' : 'Expand comments'}
            onClick={() => setExpanded(!expanded)}
          >
            <ChevronDown size={17} />
          </button>
        </div>
      </header>
      {expanded && (
        <>
          <div className="commentClips">
            {clips.map((clip) => {
              const active = comments.clip === clip
              const Icon = active && comments.playing ? Pause : Play
              return (
                <button
                  key={clip.start}
                  disabled={p.busy || (active && comments.loading)}
                  aria-pressed={active}
                  title={clock(clip.start) + ' – ' + clock(clip.end)}
                  onClick={() => (active ? comments.toggle() : p.listenToComments([clip]))}
                >
                  {active && comments.loading ? (
                    <LoaderCircle size={14} className="spin" />
                  ) : (
                    <Icon size={12} fill="currentColor" />
                  )}
                  <span>{clip.title}</span>
                  <small>{clock(Math.round(clip.end - clip.start))}</small>
                </button>
              )
            })}
          </div>
          {showText && (
            <div className="commentText">
              <strong>
                {current.title} · {clock(current.start)}
              </strong>
              <p>
                {text === undefined
                  ? 'Loading transcript…'
                  : text || 'Transcript unavailable for this clip.'}
              </p>
            </div>
          )}
        </>
      )}
      {comments.error && <p role="alert">{comments.error}</p>}
    </section>
  )
}
