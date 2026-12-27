import { encode, type Recording } from './audio'
import { api } from './session'

// Sending a partial take for an ending check is a choice on this browser.
// Do not copy it through practice sync or enable it by migrating old settings.
const key = 'speaking-coach.recording.v1'
export const quietTimes = [0.8, 1.2, 2, 3, 4]
export type RecordingPreferences = {
  enabled: boolean
  method: 'smart' | 'silence'
  quiet: number
  live: boolean
  sparkSounds: boolean
}

export function readRecordingPreferences(smart: boolean): RecordingPreferences {
  const defaults: RecordingPreferences = {
    enabled: false,
    method: smart ? 'smart' : 'silence',
    quiet: 2,
    live: false,
    sparkSounds: false,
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
    return {
      enabled: value.enabled,
      method: value.method,
      quiet: value.quiet,
      live: value.live === true,
      sparkSounds: value.sparkSounds === true,
    }
  } catch {
    return defaults
  }
}

export function saveRecordingPreferences(value: RecordingPreferences) {
  localStorage.setItem(key, JSON.stringify(value))
}

const decisions = {
  confirmed: 'Ending detected',
  pause: 'Pause not confirmed',
  sound: 'Final sound unclear',
  mismatch: 'Phrase not matched',
  empty: 'No clear words',
  unavailable: 'Check unavailable',
  timeout: 'Check timed out',
}

export type EndingCheck = {
  reason: keyof typeof decisions
  earlierPreview?: 'matched' | 'partial'
  mismatches?: [number, number][]
  pause?: { quietMs: number; requiredMs: number }
  timing?: {
    status: 'confirmed' | 'unaligned' | 'untimed' | 'late'
    gapMs?: number | null
    toleranceMs: number
  }
}

type Evidence = Pick<EndingCheck, 'pause' | 'timing' | 'mismatches'> & {
  speech: boolean
  complete: boolean
  heard: string
  matched: boolean
  quiet: boolean
}

export type StopStatus = {
  hint: string
  heard?: string
  detail?: string
  check?: EndingCheck
  stopped?: boolean
}

export class AutoStop {
  private levels: number[] = []
  private heard = 0
  private previous = 0
  private last = 0
  private pending?: AbortController
  private result?: Evidence
  private failed = false
  private preview?: AbortController
  private nextPreview = 0
  private words = ''
  private previewFailed = false
  private matched = false

  constructor(
    private choice: RecordingPreferences,
    private text: string,
    private available: boolean,
  ) {}

  private resetPause() {
    this.pending?.abort()
    this.pending = undefined
    this.result = undefined
    this.failed = false
  }

  cancel() {
    this.resetPause()
    this.preview?.abort()
    this.preview = undefined
  }

  private async check(recording: Recording, feedback: 'preview' | 'ending') {
    const request = new AbortController()
    const preview = feedback === 'preview'
    if (preview) this.preview = request
    else {
      // A pause takes priority over a live update, even over a slow connection.
      this.preview?.abort()
      this.pending = request
    }
    try {
      const buffer = await recording.snapshot()
      request.signal.throwIfAborted()
      const pcm = await encode(buffer)
      request.signal.throwIfAborted()
      const result = await api<Evidence>(
        'completion',
        { pcm, text: this.text, feedback },
        request.signal,
      )
      if (request.signal.aborted) return
      if (preview) {
        this.previewFailed = false
        this.words = result.heard
        this.matched = result.matched
      } else {
        this.result = result
        if (result.quiet) this.words = result.heard
      }
    } catch {
      // A failed preview must not disable the independent pause check.
      if (request.signal.aborted) return
      if (preview) this.previewFailed = true
      else this.failed = true
    } finally {
      if (this.preview === request) this.preview = undefined
    }
  }

  private verdict(): EndingCheck['reason'] {
    if (this.failed || !this.available) return 'unavailable'
    if (!this.result) return 'timeout'
    if (this.result.complete) return 'confirmed'
    if (!this.result.quiet) return 'pause'
    if (!this.result.heard) return 'empty'
    return this.result.matched ? 'sound' : 'mismatch'
  }

  private endingCheck(): EndingCheck {
    // A rejected pause has no new transcription. Identify any visible words
    // as an earlier preview, separate from the snapshot that made the decision.
    return {
      reason: this.verdict(),
      earlierPreview:
        !this.result?.quiet && this.words ? (this.matched ? 'matched' : 'partial') : undefined,
      mismatches: this.result?.mismatches,
      pause: this.result?.pause,
      timing: this.result?.timing,
    }
  }

  observe(rms: number, time: number, recording: Recording): StopStatus {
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
      if (this.pending) {
        this.words = ''
        this.resetPause()
        this.matched = false
        this.nextPreview = time + 0.45
      }
    }
    if (this.heard < 0.18) return { hint: 'Waiting for speech' }
    const quiet = time - this.last
    const smart = this.choice.method === 'smart'
    if (quiet < 0.4) {
      if (smart && this.available && this.choice.live && quiet < 0.1) {
        // Allow the first word to form. Never queue previews, and space out
        // snapshots for long takes as the amount of audio grows.
        if (!this.nextPreview) this.nextPreview = time + 0.45
        if (!this.preview && time >= this.nextPreview) {
          this.nextPreview = time + Math.max(0.9, time / 10)
          void this.check(recording, 'preview')
        }
      }
      if (this.matched && !this.previewFailed) {
        return { hint: 'Waiting for a pause', heard: this.words, detail: 'Possible ending' }
      }
      return {
        hint: 'Listening',
        heard: this.words,
        detail: this.previewFailed ? 'Live words unavailable' : undefined,
      }
    }
    if (smart && this.available && !this.pending) void this.check(recording, 'ending')
    if (this.result && !this.result.speech) {
      this.heard = 0
      this.nextPreview = 0
      this.words = ''
      this.matched = false
      this.resetPause()
      return { hint: 'Waiting for speech' }
    }
    const confirmed = this.result?.complete
    const delay = smart ? (confirmed ? 0.8 : 3) : this.choice.quiet
    const stopped = quiet >= delay
    if (smart && this.available && !stopped && !this.result && !this.failed)
      return { hint: 'Checking ending… ' + quiet.toFixed(1) + ' s of quiet', heard: this.words }
    const remaining = (Math.ceil((delay - quiet) * 10) / 10).toFixed(1)
    const fallback = smart && (this.failed || !this.available)
    const hint = stopped
      ? 'Stopped after ' + quiet.toFixed(1) + ' s of quiet'
      : (fallback ? 'Using silence · ' : '') + 'Stopping in ' + remaining + 's'
    const check = smart ? this.endingCheck() : undefined
    return {
      hint,
      stopped,
      heard: this.words,
      detail: check && decisions[check.reason],
      check,
    }
  }
}
