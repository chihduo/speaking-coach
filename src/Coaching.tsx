import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowRight, ChevronDown, LoaderCircle, Sparkles, CalendarDays } from 'lucide-react'
import { api } from './session'
import { recent, focusFor, loadProgress, type Progress, type Focus, type Drill } from './coaching'
import type { Practice } from './usePractice'
import type { Phrase } from './takeArchive'
import './Coaching.css'

function Exercise({
  p,
  focus,
  source,
}: {
  p: Practice
  focus: Focus
  source?: Progress['source']
}) {
  const daily = !!source
  const [context, setContext] = useState('everyday')
  const [drill, setDrill] = useState<Drill>()
  const [waiting, setWaiting] = useState(false)
  const [slow, setSlow] = useState(false)
  useEffect(() => {
    if (!waiting) return
    const timer = window.setTimeout(() => setSlow(true), 12000)
    return () => window.clearTimeout(timer)
  }, [waiting])
  const [problem, setProblem] = useState('')
  const active = useRef<AbortController | undefined>(undefined)
  useEffect(() => () => active.current?.abort(), [])
  async function generate() {
    const control = new AbortController()
    active.current = control
    setProblem('')
    setSlow(false)
    setWaiting(true)
    try {
      const result = await api<Drill>(
        'coach',
        { ...focus, context, mode: daily ? 'daily' : 'take' },
        control.signal,
      )
      if (!control.signal.aborted) setDrill(result)
    } catch (e) {
      if (!control.signal.aborted)
        setProblem(
          e instanceof Error && !(e instanceof TypeError)
            ? e.message
            : 'Could not reach the private coach. Check your connection.',
        )
    } finally {
      if (!control.signal.aborted) setWaiting(false)
    }
  }
  function cancel() {
    active.current?.abort()
    setWaiting(false)
  }
  return (
    <div className="exerciseBody">
      {daily && (
        <>
          <h3>{focus.focus}</h3>
          {focus.repeat > 1 && (
            <p>
              This possible sound difference appeared in {focus.repeat} lines across{' '}
              {focus.sessions === 1 ? 'one lesson' : focus.sessions + ' lessons'}.
            </p>
          )}
          <blockquote>{focus.sentence}</blockquote>
          <button
            className="link"
            disabled={p.busy}
            onClick={() => p.reviewCoachLine(source.id, source.line)}
          >
            Open original line <ArrowRight size={14} />
          </button>
        </>
      )}
      {!drill && daily && (
        <ol className="daySteps">
          <li>
            <b>1 min · Warm up</b>
            {focus.cue}
          </li>
          <li>
            <b>3 min · Shadow</b>Repeat the line slowly, then at the speaker’s pace. Try it once
            without reading.
          </li>
          <li>
            <b>1 min · Check</b>Record the original line again and compare the same part by ear.
          </li>
        </ol>
      )}
      <label className="focusChoice">
        Exercise setting
        <select
          value={context}
          disabled={waiting}
          onChange={(e) => {
            setContext(e.target.value)
            setDrill(undefined)
            setProblem('')
          }}
        >
          <option value="everyday">Everyday conversation</option>
          <option value="classroom">Teaching a class</option>
          <option value="presentation">Academic presentation</option>
        </select>
      </label>
      {drill && (
        <div className="drillResult" aria-live="polite">
          <p>{drill.explanation}</p>
          <h4>{daily ? '1 min · Warm up' : 'Warm up'}</h4>
          <p>{drill.warmup}</p>
          <h4>{daily ? '3 min · Shadow these lines' : 'Shadow these lines'}</h4>
          <ol className="drillLines">
            {drill.sentences.map((sentence, i) => (
              <li key={i}>
                <span aria-hidden="true">{i + 1}</span>
                {sentence}
              </li>
            ))}
          </ol>
          <h4>{daily ? '1 min · Check' : 'Listen on your next take'}</h4>
          <p>{drill.check}</p>
        </div>
      )}
      {problem && (
        <p role="alert" className="warning">
          {problem}
        </p>
      )}
      <div className="drillButtons">
        {waiting ? (
          <>
            <span role="status">
              <LoaderCircle className="spin" size={17} />
              {slow
                ? 'Still preparing your drill. The first request can take a minute or two.'
                : 'Preparing your drill…'}
            </span>
            <button className="link" onClick={cancel}>
              Cancel
            </button>
          </>
        ) : (
          <>
            {drill && (
              <button
                className="solid"
                disabled={p.busy}
                onClick={() => p.startDrill(focus.target, drill.sentences)}
              >
                Practice in Studio <ArrowRight size={16} />
              </button>
            )}
            <button className={drill ? 'link' : 'outline'} onClick={generate}>
              {!drill && <Sparkles size={16} />}
              {problem
                ? 'Try again'
                : drill
                  ? 'Generate another drill'
                  : 'Generate practice sentences'}
            </button>
          </>
        )}
      </div>
      <p className="coachFine">
        {drill
          ? 'Practice in Studio saves these three lines as a new script. Your current lesson stays available.'
          : 'Your private Spark receives this line, its cue, the exercise setting and recurrence counts. Audio stays off the Spark.'}
      </p>
    </div>
  )
}

export function TakeCoach({ p, phrase }: { p: Practice; phrase: Phrase }) {
  const [choice, setChoice] = useState(0)
  if (phrase.pronunciation?.status === 'uncertain' || !phrase.tips.length) return null
  const focus = focusFor(phrase, phrase.tips[choice])
  return (
    <section className="takeCoach" aria-label="AI coach">
      <div className="coachHeading">
        <Sparkles size={17} />
        <h3>AI coach</h3>
      </div>
      {phrase.tips.length > 1 ? (
        <label className="focusChoice">
          Practice focus
          <select value={choice} onChange={(e) => setChoice(Number(e.target.value))}>
            {phrase.tips.map((t, i) => (
              <option value={i} key={i}>
                {t.title}
              </option>
            ))}
          </select>
        </label>
      ) : (
        <p>{focus.focus}</p>
      )}
      <Exercise key={choice} p={p} focus={focus} />
    </section>
  )
}

function ProgressSummary({ data }: { data: Progress }) {
  const signed = Number(data.delta.toFixed(1)).toFixed(1)
  const max = Math.max(1, ...data.week.map((d) => d.count))
  return (
    <div className="practiceStats">
      <h3>Recent progress</h3>
      <dl>
        {[
          [data.attempts, 'Takes'],
          [data.lines, 'Lines'],
          [data.lessons, 'Lessons'],
          [data.days, 'Days'],
        ].map(([n, label]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{n}</dd>
          </div>
        ))}
      </dl>
      <h4>Takes in the last seven days</h4>
      <div className="coachWeek">
        {data.week.map((day) => (
          <div key={day.label}>
            <span>{day.count}</span>
            <div aria-hidden="true">
              <i style={{ height: (day.count / max) * 100 + '%' }} />
            </div>
            <span>{day.label}</span>
          </div>
        ))}
      </div>
      {data.compared > 0 ? (
        <p>
          Average overall change{' '}
          <b>
            {Number(signed) > 0 ? '+' : ''}
            {signed}
          </b>{' '}
          out of 10 across {data.compared} {data.compared === 1 ? 'line' : 'lines'}. Compares the
          first and latest scored takes at the same voice and speed.
        </p>
      ) : (
        <p>Retry a line with the same voice and speed to see how your score changes.</p>
      )}
      {!!data.patterns.length && (
        <>
          <h4>Recurring sound differences</h4>
          {data.patterns.map((item) => (
            <div className="coachContrast" key={item.expected + ' ' + item.detected}>
              <span>
                /{item.expected}/ heard as /{item.detected}/
              </span>
              <b>{item.lines} lines</b>
            </div>
          ))}
        </>
      )}
      <p className="coachFine">
        Based on up to 60 recently practiced lines. Sound estimates use the latest report per line
        and exclude unclear sounds.
      </p>
    </div>
  )
}

function DailyPlan({ p, items }: { p: Practice; items: ReturnType<typeof recent> }) {
  const [data, setData] = useState<Progress>()
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let mounted = true
    loadProgress(items)
      .then((value) => {
        if (mounted) setData(value)
      })
      .catch(() => {
        if (mounted) setFailed(true)
      })
    return () => {
      mounted = false
    }
  }, [items])
  if (failed || data?.lines === 0)
    return (
      <p className="warning">Couldn’t open the recent reports. Check this browser’s storage.</p>
    )
  if (!data) return <p role="status">Reading recent reports…</p>
  return (
    <div className="dayGrid">
      <ProgressSummary data={data} />
      {data.focus ? (
        <Exercise p={p} focus={data.focus} source={data.source} />
      ) : (
        <p>Record a clearer take to get an exercise based on it.</p>
      )}
    </div>
  )
}

export function HomeCoach({ p }: { p: Practice }) {
  const [open, setOpen] = useState(false)
  const items = useMemo(() => recent(p.sessions), [p.sessions])
  if (!items.length) return null
  return (
    <section className="homeCoach" aria-label="Personal practice">
      <button
        className="planToggle"
        aria-expanded={open}
        aria-controls="planBody"
        onClick={() => setOpen(!open)}
      >
        <CalendarDays size={21} />
        <span>Progress &amp; daily plan</span>
        <small>5 min</small>
        <ChevronDown size={19} />
      </button>
      <div id="planBody" hidden={!open}>
        {open && <DailyPlan key={items.map((s) => s.archiveId).join('.')} items={items} p={p} />}
      </div>
    </section>
  )
}
