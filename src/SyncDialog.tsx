import { useEffect, useRef } from 'react'
import { Cloud, CloudCheck, CloudOff, CloudAlert, LoaderCircle, X } from 'lucide-react'
import type { Sync } from './useSync'

export function SyncButton({
  sync,
  disabled,
  open,
}: {
  sync: Sync
  disabled: boolean
  open: () => void
}) {
  const { label, detail } = sync.status
  const alert = label === 'Review' || label === 'Retry'
  const Icon = alert
    ? CloudAlert
    : label === 'Syncing'
      ? LoaderCircle
      : label === 'Saved'
        ? CloudCheck
        : label === 'Offline'
          ? CloudOff
          : Cloud
  return (
    <button
      className={'syncButton' + (alert ? ' attention' : '')}
      disabled={disabled}
      onClick={open}
      title={detail || 'Sync practice across devices'}
      aria-label={'Device sync · ' + label}
    >
      <Icon className={label === 'Syncing' ? 'spin' : ''} />
      <span aria-live="polite">{label}</span>
    </button>
  )
}

export function SyncDialog({ sync, close }: { sync: Sync; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const el = dialog.current!
    el.showModal()
    return () => el.close()
  }, [])
  const { label, detail, conflict } = sync.status
  return (
    <dialog
      ref={dialog}
      aria-labelledby="sync-title"
      onCancel={close}
      onClick={(e) => {
        if (e.target === dialog.current) close()
      }}
    >
      <div className="dialogInner syncDialog">
        <header className="row">
          <h2 id="sync-title">Sync across devices</h2>
          <button className="icon" onClick={close} aria-label="Close">
            <X size={20} />
          </button>
        </header>
        {!sync.linked ? (
          <>
            <p>
              Continue on your phone at the same sentence. Turn on sync once in each browser using
              the same Tailscale account.
            </p>
            <p>
              This merges your existing practice with your private server. It saves scripts,
              favorites, progress, settings, scores, reports, saved sound counts, the latest
              recording per sentence, and imported audio and video.
            </p>
            <p className="notice">
              Start on the device with your practice history. Keep it open until you see{' '}
              <b>Saved</b>. Large videos may take a few minutes.
            </p>
          </>
        ) : !sync.enabled ? (
          <p>
            Sync is paused in this browser. Your server copy stays available. Changes here will
            merge when you resume.
          </p>
        ) : conflict ? (
          <p className="warning">
            {detail} Choose which changes to keep where edits overlap. Separate edits will still
            merge.
          </p>
        ) : label === 'Offline' ? (
          <p className="warning">
            The server is offline or unreachable. Your changes stay in this browser. Sync retries
            when you reconnect.
          </p>
        ) : label === 'Saved' ? (
          <p className="notice">
            <b>Saved to your private server.</b> Open this address on your other device and turn on
            sync there to continue.
          </p>
        ) : label === 'Syncing' ? (
          <p className="notice">
            {detail || 'Checking for changes…'} Keep this tab open until you see Saved.
          </p>
        ) : null}
        {label === 'Retry' && (
          <p className="warning" role="alert">
            {detail}
          </p>
        )}
        {!conflict && (
          <p>
            Clearing history, removing imports and clearing the session also remove that data from
            the server and linked devices when they sync.
          </p>
        )}
        <footer>
          {conflict ? (
            <>
              <button
                onClick={() => {
                  sync.sync({ version: conflict.version, keep: 'server' })
                  close()
                }}
              >
                Keep server changes
              </button>
              <button
                className="solid"
                onClick={() => {
                  sync.sync({ version: conflict.version, keep: 'device' })
                  close()
                }}
              >
                Keep this device
              </button>
            </>
          ) : (
            <>
              {!sync.enabled && <button onClick={close}>Cancel</button>}
              <button
                className={sync.enabled ? '' : 'solid'}
                onClick={() => {
                  sync.toggle()
                  close()
                }}
              >
                {sync.enabled ? 'Pause sync' : sync.linked ? 'Resume sync' : 'Turn on sync'}
              </button>
              {sync.enabled && (
                <button
                  className="solid"
                  onClick={() => {
                    if (label !== 'Syncing') sync.sync()
                    close()
                  }}
                >
                  {label === 'Syncing' ? 'Done' : 'Sync now'}
                </button>
              )}
            </>
          )}
        </footer>
      </div>
    </dialog>
  )
}
