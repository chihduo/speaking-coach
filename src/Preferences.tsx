import { useState } from 'react'
import { Mic, SlidersHorizontal } from 'lucide-react'
import { quietTimes } from './autoStop'
import { volumeLevels } from './practiceStorage'
import type { Practice } from './usePractice'

export function Preferences({ p, close }: { p: Practice; close: () => void }) {
  const [recording, setRecording] = useState(p.recordingPrefs)
  const [playback, setPlayback] = useState({
    takeVolume: p.takeVolume,
    videoVolume: p.videoVolume,
    showWords: p.showWords,
  })
  const [error, setError] = useState('')
  const smart = recording.method === 'smart'
  return (
    <form
      className="preferences"
      onSubmit={(event) => {
        event.preventDefault()
        try {
          p.saveSettings(recording, playback)
          close()
        } catch {
          setError('Couldn’t save settings. Allow site storage in this browser and try again.')
        }
      }}
    >
      <div className="preferenceFields">
        <h3>
          <Mic size={17} /> Recording <small>This browser</small>
        </h3>
        <label className="preferenceRow">
          <span>Auto-stop recording</span>
          <input
            type="checkbox"
            role="switch"
            checked={recording.enabled}
            onChange={(e) => setRecording({ ...recording, enabled: e.target.checked })}
          />
        </label>
        <p>
          Press <b>Stop</b> or <kbd>R</kbd> at any time. Each take can last up to 45 seconds.
        </p>
        {recording.enabled && (
          <fieldset>
            <legend>When to stop</legend>
            <label className="method">
              <input
                type="radio"
                name="method"
                aria-label="Smart"
                aria-describedby="smartDescription"
                value="smart"
                checked={smart}
                disabled={!p.smartAvailable}
                onChange={() => setRecording({ ...recording, method: 'smart' })}
              />
              <span id="smartDescription">
                <strong>Smart</strong>
                {p.smartAvailable
                  ? 'Stop about a second after a clear ending. Wait for 3 seconds of quiet if unsure.'
                  : 'Phrase checking is unavailable on this host. Smart uses 3 seconds of quiet.'}
              </span>
            </label>
            <label className="method">
              <input
                type="radio"
                name="method"
                aria-label="Silence"
                aria-describedby="silenceDescription"
                value="silence"
                checked={!smart}
                onChange={() => setRecording({ ...recording, method: 'silence' })}
              />
              <span id="silenceDescription">
                <strong>Silence</strong>Stop after a pause of your chosen length.
              </span>
            </label>
            {smart ? (
              <p className="snapshotNotice">
                Smart checks the words you’ve said against the script. It sends partial audio and
                text to your private server during pauses, even if you discard the take. These
                checks aren’t saved.
              </p>
            ) : (
              <label className="preferenceRow">
                <span>Quiet time</span>
                <select
                  value={recording.quiet}
                  onChange={(e) => setRecording({ ...recording, quiet: Number(e.target.value) })}
                >
                  {quietTimes.map((seconds) => (
                    <option value={seconds} key={seconds}>
                      {seconds} seconds
                    </option>
                  ))}
                </select>
              </label>
            )}
          </fieldset>
        )}
        <h3>
          <SlidersHorizontal size={17} /> Playback &amp; pitch{' '}
          <small>{p.course ? 'This lesson' : p.queue ? 'Favorites' : 'Studio'}</small>
        </h3>
        {(['takeVolume', 'videoVolume'] as const).map((field) => (
          <label className="preferenceRow" key={field}>
            <span>{field === 'takeVolume' ? 'My recording volume' : 'Video volume'}</span>
            <select
              value={playback[field]}
              onChange={(e) => setPlayback({ ...playback, [field]: Number(e.target.value) })}
            >
              {volumeLevels.map((level) => (
                <option key={level} value={level}>
                  {level}%
                </option>
              ))}
            </select>
          </label>
        ))}
        <label className="preferenceRow">
          <span>Show words on pitch chart</span>
          <input
            type="checkbox"
            role="switch"
            checked={playback.showWords}
            onChange={(e) => setPlayback({ ...playback, showWords: e.target.checked })}
          />
        </label>
      </div>
      {error && (
        <p role="alert" className="warning">
          {error}
        </p>
      )}
      <footer>
        <button type="button" onClick={close}>
          Cancel
        </button>
        <button className="solid" type="submit">
          Save settings
        </button>
      </footer>
    </form>
  )
}
