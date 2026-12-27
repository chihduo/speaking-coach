import { memo, useMemo } from 'react'
import {
  AudioLines,
  ChartNoAxesColumn,
  ChartSpline,
  ChevronDown,
  Ear,
  History,
  NotebookPen,
  Play,
  Speech,
  Square,
  Target,
  Volume2,
} from 'lucide-react'
import type { Advice, RhythmRow } from './assessment'
import type { Scores, Take } from './session'
import type { Practice } from './usePractice'
import type { SoundProfile } from './useSoundProfile'
import { TakeCoach } from './Coaching'
import { SectionHeading } from './SectionHelp'
import './Report.css'

const measures = [
  ['overall', 'Overall'],
  ['accuracy', 'Accuracy'],
  ['fluency', 'Fluency'],
  ['prosody', 'Prosody'],
  ['completeness', 'Completeness'],
] as const

export function visitPanel(id: string) {
  const panel = document.getElementById(id)
  if (!panel) return
  if (panel instanceof HTMLDetailsElement) panel.open = true
  const focus = panel instanceof HTMLDetailsElement ? panel.querySelector('summary') : panel
  focus?.focus({ preventScroll: true })
  panel.scrollIntoView({ block: 'start' })
}

export function ReportLinks({ take, hasIPA }: { take: Take; hasIPA: boolean }) {
  const ready = take.pronunciation?.status === 'ready'
  const grade = ready ? take.pronunciation?.scores?.overall : undefined
  return (
    <div className="reportLinks" role="navigation" aria-label="Review this take">
      <button aria-label="View practice report" onClick={() => visitPanel('practice-report')}>
        <NotebookPen size={16} />
        Report{' '}
        {grade != null && (
          <b>
            {grade.toFixed(1)}
            <span>/10</span>
          </b>
        )}
      </button>
      {hasIPA && (
        <button
          aria-controls="passage-ipa"
          title="View Passage IPA"
          onClick={() => visitPanel('passage-ipa')}
        >
          <Ear size={16} />
          Pronunciation
        </button>
      )}
      {ready && (
        <>
          <button aria-label="View rhythm and stress" onClick={() => visitPanel('rhythm')}>
            <AudioLines size={16} />
            Rhythm<span> &amp; stress</span>
          </button>
          <button
            aria-label="View pronunciation profile"
            onClick={() => visitPanel('sound-profile')}
          >
            <Speech size={16} />
            Profile
          </button>
        </>
      )}
      <button aria-label="View pitch comparison" onClick={() => visitPanel('pitch-comparison')}>
        <ChartSpline size={16} />
        Pitch<span> chart</span>
      </button>
    </div>
  )
}

function Scorecard({ scores, previous }: { scores: Scores; previous?: Scores | null }) {
  return (
    <section aria-label="Sentence assessment" className="scorecard">
      <div className="reportLabel">
        <ChartNoAxesColumn size={16} />
        <SectionHeading title="Sentence assessment" />
      </div>
      <dl>
        {measures.map(([key, label]) => {
          const score = scores[key]
          const before = previous?.[key]
          const percent = key === 'completeness'
          const delta =
            score != null && before != null
              ? Number(score.toFixed(1)) - Number(before.toFixed(1))
              : null
          return (
            <div key={key}>
              <dt>{label}</dt>
              <dd>
                {score == null ? (
                  '—'
                ) : (
                  <>
                    {percent ? Number(score.toFixed(1)) : score.toFixed(1)}
                    <small>{percent ? '%' : '/10'}</small>
                  </>
                )}
                <div className="scoreTrack" aria-hidden="true">
                  <i style={{ width: (score ?? 0) * (percent ? 1 : 10) + '%' }} />
                </div>
                {delta != null && (
                  <span className={delta > 0 ? 'better' : delta < 0 ? 'lower' : ''}>
                    {delta === 0
                      ? 'Same'
                      : (delta > 0 ? '+' : '') + delta.toFixed(1) + (percent ? ' pp' : '')}
                  </span>
                )}
              </dd>
            </div>
          )
        })}
      </dl>
      <p>
        Model estimates
        {previous && Object.keys(previous).length > 0
          ? ' · Changes since your last take. Completeness changes are in percentage points.'
          : ' · Prosody covers rhythm, stress and intonation.'}
      </p>
    </section>
  )
}

function Listen({
  p,
  tip,
  sentence = p.index,
}: {
  p: Practice
  tip: Pick<Advice, 'word' | 'listen'>
  sentence?: number
}) {
  const { word, listen } = tip
  const focus = word != null && p.takes.get(sentence)?.pairs?.[word]
  const mode = focus ? 'word' : (listen ?? 'both')
  const playing =
    p.player.playing &&
    p.player.mode === mode &&
    (!focus || (sentence === p.index && word === p.wordIndex))
  const label = focus
    ? 'Hear “' + focus.take.text + '”'
    : mode === 'reference'
      ? 'Hear reference'
      : mode === 'endings'
        ? 'Hear endings'
        : 'Hear both'
  return (
    <button
      className="reportListen"
      onClick={() => {
        if (playing) p.player.stop()
        else if (focus) p.compareWord(sentence, word)
        else void p.player.replay(mode)
      }}
    >
      {playing ? (
        <>
          <Square size={12} fill="currentColor" /> Stop example
        </>
      ) : (
        <>
          <Play size={13} fill="currentColor" /> {label}
        </>
      )}
    </button>
  )
}

function NextTake({ p, tips }: { p: Practice; tips: Advice[] }) {
  return (
    <section className="nextTake" aria-label="Personalized feedback">
      <div className="reportLabel">
        <Target size={16} />
        <SectionHeading title="For your next take" />
      </div>
      {tips.map((tip, i) => (
        <div className="reportTip" key={i}>
          <div>
            <strong>{tip.title}</strong>
            <p>{tip.detail}</p>
          </div>
          {(tip.word == null || !tips.slice(0, i).some((t) => t.word === tip.word)) && (
            <Listen p={p} tip={tip} />
          )}
        </div>
      ))}
      {p.take?.cue.progress && <b className="progressCue">{p.take.cue.progress}</b>}
    </section>
  )
}

function difference(value: number | null) {
  if (value == null) return '—'
  const n = Number(value.toFixed(1))
  return (n > 0 ? '+' : '') + n
}

function RhythmPanel({ rows, p }: { rows: RhythmRow[]; p: Practice }) {
  const limit = Math.max(...rows.flatMap((row) => [row.take.ms, row.reference.ms]), 1)
  const nudges = rows.filter((r) => r.cue).length
  return (
    <details id="rhythm" className="reportGroup rhythmPanel">
      <summary>
        <AudioLines size={18} />
        <SectionHeading title="Rhythm & stress" />
        <small>{nudges ? nudges + (nudges === 1 ? ' cue' : ' cues') : 'Word comparison'}</small>
        <ChevronDown size={17} />
      </summary>
      {!rows.length ? (
        <p className="reportAside">
          No matching word timings for this take.{' '}
          {p.source
            ? 'Check the transcript and sentence times.'
            : 'Try the full sentence with a US voice.'}
        </p>
      ) : (
        <>
          <div className="rhythmKey">
            <span>Reference</span>
            <span>You</span>
            <small>Choose a word to hear both versions.</small>
          </div>
          <div className="rhythmList">
            <div className="rhythmGrid rhythmHeading" aria-hidden="true">
              <span>Word</span>
              <span>
                Time <small>ms</small>
              </span>
              <span>
                Pitch <small>st</small>
              </span>
              <span>
                Level <small>dB</small>
              </span>
            </div>
            {rows.map(({ word, text, cue, reference, take, emphasis }) => {
              const active = p.wordIndex === word && p.player.mode === 'word'
              return (
                <button
                  key={word}
                  className="rhythmGrid beat"
                  aria-current={active || undefined}
                  aria-label={'Compare rhythm of ' + text + ', word ' + (word + 1)}
                  aria-description={
                    (
                      [
                        ['Reference', reference],
                        ['You', take],
                      ] as const
                    )
                      .map(([name, m]) => {
                        return (
                          name +
                          ' ' +
                          m.ms +
                          ' milliseconds, pitch ' +
                          difference(m.pitch) +
                          ' semitones, level ' +
                          difference(m.level) +
                          ' decibels'
                        )
                      })
                      .join('. ') +
                    '. ' +
                    (emphasis ?? '') +
                    ' ' +
                    cue
                  }
                  onClick={() => p.compareWord(p.index, word)}
                >
                  <span className="beatText">
                    <b>
                      <Volume2 size={14} />
                      {text}
                    </b>
                    {emphasis && <small>{emphasis}</small>}
                    {cue && <em>{cue}</em>}
                  </span>
                  {[reference, take].map((m, i) => (
                    <span key={i} className={'beatMeasurements ' + (i ? 'mine' : 'example')}>
                      <span className="beatTime">
                        <i style={{ width: (100 * m.ms) / limit + '%' }} />
                        {m.ms}
                      </span>
                      <span>{difference(m.pitch)}</span>
                      <span>{difference(m.level)}</span>
                    </span>
                  ))}
                </button>
              )
            })}
          </div>
          <p className="reportAside">
            Time is word length in milliseconds. Pitch is in semitones (st) relative to each voice’s
            median. Level is volume in decibels (dB) relative to the typical word in each clip. A
            dash means there was too little evidence. Cues are suggestions for matching this
            example.
          </p>
        </>
      )}
    </details>
  )
}

function ProfilePanel({
  profile,
  p,
  linked,
}: {
  profile: SoundProfile
  p: Practice
  linked: boolean
}) {
  const { takes, patterns, matched, total } = profile
  // Audio never comes from saved counts. Look for an example in this open script.
  const examples = useMemo(() => {
    const order = [p.index, ...Array.from(p.takes.keys()).filter((i) => i !== p.index)]
    return patterns.slice(0, 4).map((pattern) => {
      for (const sentence of order) {
        const word = p.takes
          .get(sentence)
          ?.pairs?.findIndex((pair) =>
            pair?.take.sounds?.some(
              (s) => s.expected === pattern.expected && s.detected === pattern.detected,
            ),
          )
        if (word != null && word >= 0) return { pattern, clip: { sentence, word } }
      }
      return { pattern }
    })
  }, [patterns, p.index, p.takes])
  return (
    <details id="sound-profile" className="reportGroup soundProfile">
      <summary>
        <Speech size={18} />
        <SectionHeading title="Pronunciation profile" />
        <small>{takes + (takes === 1 ? ' take' : ' takes')}</small>
        <ChevronDown size={17} />
      </summary>
      <p className="reportAside">
        {total > 0 && (
          <>
            <strong>
              {matched} of {total}
            </strong>{' '}
            confident sound estimates matched the target.{' '}
          </>
        )}
        Counts include retries across scripts. Uncertain sounds are excluded.
      </p>
      {patterns.length ? (
        <div className="patterns">
          {examples.map(({ pattern, clip }) => {
            const { expected, detected, count, takes, total } = pattern
            return (
              <div className="pattern" key={expected + '/' + detected}>
                <span>
                  <b>/{expected}/</b> sounded closer to <b>/{detected}/</b>
                  <small>
                    {count} of {total} clear estimates for /{expected}/ · {takes} takes
                    {clip &&
                      clip.sentence !== p.index &&
                      ' · Sentence ' + p.lineNumber(clip.sentence)}
                  </small>
                </span>
                {clip && <Listen p={p} sentence={clip.sentence} tip={{ word: clip.word }} />}
              </div>
            )
          })}
        </div>
      ) : (
        <p className="noPattern">
          A sound difference will appear here when it happens in at least two takes.
        </p>
      )}
      <div className="saveCounts">
        <label>
          <input
            type="checkbox"
            checked={profile.saving}
            onChange={(e) => profile.remember(e.target.checked)}
          />
          {linked
            ? 'Remember sound counts across linked devices'
            : 'Remember sound counts on this device'}
        </label>
        <p>
          {profile.saving
            ? 'Sound counts are saved by script. Turn this off to remove the saved counts.'
            : 'Sound counts stay in this tab unless you opt in. Each saved report keeps its own feedback.'}
        </p>
        {profile.warning && <p role="alert">{profile.warning}</p>}
      </div>
    </details>
  )
}

// Playback moves the pitch cursor every frame. Rebuild the table only when the take changes.
const ScoreHistory = memo(function ScoreHistory({
  savedPhrase,
  voiceNames,
}: Pick<Practice, 'savedPhrase' | 'voiceNames'>) {
  const attempts = savedPhrase?.attempts
  if (!attempts || attempts.length < 2) return null
  return (
    <details className="reportGroup scoreHistory">
      <summary>
        <History size={18} />
        <SectionHeading title="Score history" />
        <small>{attempts.length} takes</small>
        <ChevronDown size={17} />
      </summary>
      <p className="reportAside">
        Audio and the full report are saved for the latest take. Scores are out of 10, except
        completeness.
      </p>
      <HistoryTable attempts={attempts} voiceNames={voiceNames} />
    </details>
  )
})

export function HistoryTable({
  attempts,
  voiceNames,
}: {
  attempts: NonNullable<Practice['savedPhrase']>['attempts']
  voiceNames: Practice['voiceNames']
}) {
  const date = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' })
  return (
    <div className="historyTable">
      <table aria-label="Scores for this sentence">
        <thead>
          <tr>
            <th scope="col">Take</th>
            {measures.map(([key, label]) => (
              <th key={key} scope="col">
                {label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {attempts
            .slice()
            .reverse()
            .map(({ attempt, voice, speed, summary, recordedAt, scores }) => (
              <tr key={attempt}>
                <th scope="row">
                  #{attempt} · {voiceNames.find((v) => v.id === voice)?.name ?? voice} · {speed}× ·{' '}
                  {summary.duration.toFixed(1)}s
                  <small>{recordedAt ? date.format(recordedAt) : 'Earlier practice'}</small>
                </th>
                {measures.map(([key, label]) => {
                  const score = scores?.[key]
                  return (
                    <td key={key} data-label={label}>
                      {score == null
                        ? '—'
                        : key === 'completeness'
                          ? Number(score.toFixed(1)) + '%'
                          : score.toFixed(1)}
                    </td>
                  )
                })}
              </tr>
            ))}
        </tbody>
      </table>
    </div>
  )
}

export function Report({ p, linked }: { p: Practice; linked: boolean }) {
  const { take, soundProfile, phrase } = p
  const ready = take?.pronunciation?.status === 'ready'
  const scores = ready ? take?.pronunciation?.scores : undefined
  if (
    !take &&
    (p.savedPhrase?.attempts.length ?? 0) < 2 &&
    !soundProfile.takes &&
    !soundProfile.saving &&
    !soundProfile.warning
  )
    return null
  return (
    <section
      className="card practiceReport"
      id="practice-report"
      aria-label="Practice report"
      tabIndex={-1}
    >
      {take && phrase && (
        <>
          <header className="row">
            <SectionHeading as="h2" title="Practice report">
              <NotebookPen size={19} />
            </SectionHeading>
            <small>
              Sentence {p.lineNumber(p.index)} · Take {take.attempt}
            </small>
          </header>
          {scores && Object.keys(scores).length > 0 && (
            <Scorecard scores={scores} previous={take.previousScores} />
          )}
          <NextTake p={p} tips={phrase.tips} />
          {p.spark && <TakeCoach key={phrase.archiveId} p={p} phrase={phrase} />}
          {ready && <RhythmPanel rows={phrase.rows} p={p} />}
        </>
      )}
      <ScoreHistory savedPhrase={p.savedPhrase} voiceNames={p.voiceNames} />
      {(ready || soundProfile.takes > 0 || soundProfile.saving || soundProfile.warning) && (
        <ProfilePanel p={p} profile={soundProfile} linked={linked} />
      )}
    </section>
  )
}
