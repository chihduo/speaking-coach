import { CheckCircle2, X } from 'lucide-react'
import type { StopStatus } from './autoStop'

type Props = {
  smart: boolean
  live: boolean
  status: StopStatus
  close: () => void
}

export function RecordingStatus({ smart, live, status, close }: Props) {
  const { heard, hint, detail, confirmed, stopped } = status
  const showWords = smart && (heard || (live && !stopped && !detail))
  return (
    <div className={'autoStatus' + (smart ? ' smartStatus' : '')}>
      <div className="autoInfo">
        {showWords && (
          <div className="heard" aria-live="polite" aria-atomic="true">
            <strong>{live && !stopped ? 'Live transcript' : 'Heard'}</strong>{' '}
            {heard || <span>Words will appear here</span>}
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
        <button type="button" aria-label="Dismiss auto-stop result" onClick={close}>
          <X size={17} />
        </button>
      ) : (
        <button type="button" onClick={close} title="Turn off auto-stop for this take">
          Keep recording
        </button>
      )}
    </div>
  )
}
