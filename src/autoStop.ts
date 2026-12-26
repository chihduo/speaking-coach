import { encode, type Recording } from './audio'
import { api } from './session'

// Sending a partial take for an ending check is a choice on this browser.
// Do not copy it through practice sync or enable it by migrating old settings.
const key = 'speaking-coach.recording.v1'
export const quietTimes = [0.8, 1.2, 2, 3, 4]
export type RecordingPreferences = { enabled: boolean; method: 'smart' | 'silence'; quiet: number }

export function readRecordingPreferences(smart: boolean): RecordingPreferences {
  const defaults: RecordingPreferences = {
    enabled: false,
    method: smart ? 'smart' : 'silence',
    quiet: 2,
  }
  try {
    const raw = localStorage.getItem(key)
    if (!raw) return defaults
    const value = JSON.parse(raw)
    if (
      typeof value.enabled !== 'boolean' ||
      !['smart', 'silence'].includes(value.method) ||
      !quietTimes.includes(value.quiet)
    )
      return defaults
    return { enabled: value.enabled, method: value.method, quiet: value.quiet }
  } catch {
    return defaults
  }
}

export function saveRecordingPreferences(value: RecordingPreferences) {
  localStorage.setItem(key, JSON.stringify(value))
}

type Evidence = { speech: boolean; complete: boolean }

// The live level meter finds candidate pauses. Only Smart mode sends one
// snapshot per pause for speech detection, recognition and a final sound check.
export class AutoStop {
  private levels: number[] = []
  private heard = 0
  private previous = 0
  private last = 0
  private pending?: AbortController
  private result?: Evidence
  private failed = false

  constructor(
    private choice: RecordingPreferences,
    private text: string,
    private available: boolean,
  ) {}

  cancel() {
    this.pending?.abort()
    this.pending = undefined
    this.result = undefined
    this.failed = false
  }

  private async check(recording: Recording) {
    const request = new AbortController()
    this.pending = request
    try {
      if (!this.available) {
        this.failed = true
        return
      }
      const buffer = await recording.snapshot()
      request.signal.throwIfAborted()
      const pcm = await encode(buffer)
      request.signal.throwIfAborted()
      const result = await api<Evidence>('completion', { pcm, text: this.text }, request.signal)
      if (!request.signal.aborted) this.result = result
    } catch {
      // A missing model, incomplete media container or offline host must never
      // block manual Stop. Keep the patient timer on this pause.
      if (!request.signal.aborted) this.failed = true
    }
  }

  observe(rms: number, time: number, recording: Recording) {
    const step = Math.min(0.08, time - this.previous)
    this.previous = time
    // Estimate steady background sound from the quietest recent frames.
    this.levels.push(rms)
    if (this.levels.length > 60) this.levels.shift()
    const recent = [...this.levels].sort((a, b) => a - b)
    const floor = Math.min(0.012, recent[Math.floor(recent.length * 0.1)])
    if (rms > Math.max(0.0025, 2.2 * floor)) {
      if (time - this.last > 0.2 && this.heard < 0.18) this.heard = 0
      this.last = time
      this.heard += step
      this.cancel()
    }
    if (this.heard < 0.18) return 'Waiting for speech'
    const quiet = time - this.last
    if (quiet < 0.4) return 'Listening'
    const smart = this.choice.method === 'smart'
    if (smart && !this.pending) void this.check(recording)
    if (this.result && !this.result.speech) {
      this.heard = 0
      this.cancel()
      return 'Waiting for speech'
    }
    const delay = smart ? (this.result?.complete ? 0.8 : 3) : this.choice.quiet
    if (quiet >= delay) return 'stop'
    if (smart && !this.result && !this.failed) return 'Checking ending…'
    const remaining = (Math.ceil((delay - quiet) * 10) / 10).toFixed(1)
    return (this.failed ? 'Using silence · ' : '') + 'Stopping in ' + remaining + 's'
  }
}
