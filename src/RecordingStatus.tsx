import { memo } from 'react'
import { AudioLines, CheckCircle2, ChevronDown, Square, X } from 'lucide-react'
import { recordingTip } from './assessment'
import { heardParts } from './heard'
import type { EndingCheck, StopStatus } from './autoStop'
import type { Practice } from './usePractice'

function explanation({ reason, timing }: EndingCheck) {
  switch (reason) {
    case 'pause':
      return 'The speech detector still sensed activity when the mic level dropped. Leave a quiet beat after the last word and avoid brushing the mic.'
    case 'sound':
      if (timing?.status === 'late' && timing.gapMs != null)
        return (
          'The words matched. The model placed the last sound ' +
          (timing.gapMs === timing.toleranceMs ? 'just over ' : 'about ') +
          timing.gapMs +
          ' ms after the audio seemed to fade. Smart allows ' +
          timing.toleranceMs +
          ' ms.'
        )
      if (timing?.status === 'unaligned')
        return 'The words matched, but Smart couldn’t locate the last word in the audio at the pause.'
      return 'The words matched, but Smart couldn’t verify when the final sound ended at the pause.'
    case 'mismatch':
      return 'Smart looks for the last two words and at least 80% of the phrase in order. Listen to the ending, then repeat the full line.'
    case 'empty':
      return 'The pause was clear, but the speech recognizer returned no words. Listen back to check the microphone level.'
    case 'timeout':
      return 'The early check took too long. Smart used the quiet timer.'
    case 'unavailable':
      return 'The early check was unavailable. Smart used the quiet timer.'
    case 'confirmed':
      return 'Smart matched the words and verified the timing of the last sound at the pause.'
  }
}

function CompletedEnding({ p }: { p: Practice }) {
  // A retry can leave the preceding take on screen until analysis finishes.
  if (p.busy || p.error || !p.take) return null
  const review = p.take.pronunciation
  // Preserve a missing final word. Never coach the previous word in its place.
  const word = review?.status === 'ready' ? review.words?.at(-1) : undefined
  const sound = word?.sounds?.at(-1)
  const playing = p.player.playing && p.player.mode === 'endings'
  return (
    <div className="completedEnding">
      <div className="endingTitle">
        <strong>Completed take{word && ' · “' + word.text + '”'}</strong>
        <button
          type="button"
          onClick={() => (playing ? p.player.stop() : p.player.replay('endings'))}
        >
          {playing ? <Square size={13} /> : <AudioLines size={15} />}
          {playing ? 'Stop comparison' : 'Compare endings'}
        </button>
      </div>
      {sound ? (
        <>
          <div className="finalPhone">
            <span>
              Expected <b>/{sound.expected}/</b>
            </span>
            <span>
              Detected <b>{sound.detected ? '/' + sound.detected + '/' : 'Unsure'}</b>
            </span>
          </div>
          <p>
            {sound.detected === sound.expected ? (
              'The final sound seems close to the target in the full take. Keep it natural.'
            ) : (
              <>
                {sound.detected
                  ? 'The ending may sound closer to /' + sound.detected + '/. '
                  : 'The model couldn’t identify the last sound confidently. '}
                <b>Try /{sound.expected}/ </b>
                {sound.tip}
              </>
            )}
          </p>
        </>
      ) : (
        <p>
          {recordingTip(review) ??
            'No reliable final sound estimate for this take. Compare the two endings, then practice the last few words together.'}
        </p>
      )}
    </div>
  )
}

function checkedWords({ reason, earlierPreview }: EndingCheck) {
  if (earlierPreview) return earlierPreview === 'matched' ? 'Preview matched' : 'Preview only'
  if (reason === 'pause' || reason === 'timeout' || reason === 'unavailable') return 'Not checked'
  if (reason === 'mismatch') return 'No match'
  if (reason === 'empty') return 'None heard'
  return 'Matched'
}

function checkedPause({ reason, pause }: EndingCheck) {
  if (reason === 'timeout' || reason === 'unavailable') return 'Not checked'
  if (reason !== 'pause') return 'Confirmed'
  return pause ? pause.quietMs + ' of ' + pause.requiredMs + ' ms' : 'Unconfirmed'
}

function EndingReview({ p, check }: { p: Practice; check: EndingCheck }) {
  const { reason } = check
  const timing =
    reason === 'confirmed' ? 'Confirmed' : reason === 'sound' ? 'Unconfirmed' : 'Not checked'
  return (
    <details className="endingReview" open={reason === 'pause' || reason === 'sound'}>
      <summary>
        <ChevronDown size={15} /> Ending review
        <span>Auto-stop doesn’t affect your grade</span>
      </summary>
      <dl>
        <div>
          <dt>Words</dt>
          <dd>{checkedWords(check)}</dd>
        </div>
        <div>
          <dt>Quiet at check</dt>
          <dd>{checkedPause(check)}</dd>
        </div>
        <div>
          <dt>Final timing</dt>
          <dd>{timing}</dd>
        </div>
      </dl>
      <p>{explanation(check)}</p>
      <CompletedEnding p={p} />
    </details>
  )
}

const Heard = memo(function Heard({
  text,
  ranges,
}: {
  text: string
  ranges: EndingCheck['mismatches']
}) {
  return heardParts(text, ranges).map(({ text, mismatch }, i) =>
    mismatch ? <mark key={i}>{text}</mark> : text,
  )
})

export function RecordingStatus({ p, status }: { p: Practice; status: StopStatus }) {
  const { heard, hint, detail, check, stopped } = status
  const smart = !!check || p.recordingPrefs.method === 'smart'
  const live = p.recordingPrefs.live && p.smartAvailable
  const confirmed = check?.reason === 'confirmed'
  const showWords = smart && (heard || (live && !stopped && !detail))
  const preview = check?.earlierPreview
    ? 'Earlier preview'
    : live && !stopped
      ? 'Live transcript'
      : null
  return (
    <div className={'autoStatus' + (smart ? ' smartStatus' : '')}>
      <div className="autoInfo">
        {showWords && (
          <div className="heard" aria-live="polite" aria-atomic="true">
            <strong>{preview ?? 'Heard'}</strong>{' '}
            {!heard ? (
              <span>Words will appear here</span>
            ) : preview ? (
              heard
            ) : (
              <Heard text={heard} ranges={check?.mismatches} />
            )}
          </div>
        )}
        <div className="autoDecision">
          <span className={confirmed ? 'confirmed' : undefined} role="status">
            {confirmed && <CheckCircle2 size={15} />}
            {detail}
          </span>
          <span>
            {!detail && (smart ? 'Smart auto-stop · ' : 'Auto-stop · ')}
            {hint}
          </span>
        </div>
      </div>
      {stopped ? (
        <button type="button" aria-label="Dismiss auto-stop result" onClick={p.keepRecording}>
          <X size={17} />
        </button>
      ) : (
        <button type="button" onClick={p.keepRecording} title="Turn off auto-stop for this take">
          Keep recording
        </button>
      )}
      {stopped && check && <EndingReview p={p} check={check} />}
    </div>
  )
}
