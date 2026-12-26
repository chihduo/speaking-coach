import type { Profile } from './session'

// Version 1 could keep a sustained microphone noise separated from speech
// by a long gap. Recheck older markers in memory when their audio is loaded.
const onsetVersion = 2

// Keep original seconds for word clips, analysis and video. Store the first
// sustained sound separately so a replay needs no audio scan or server call.
export function markOnset(buffer: AudioBuffer, profile: Profile): Profile {
  if (profile.onsetVersion === onsetVersion && profile.onset !== undefined) return profile
  return { ...profile, onset: findOnset(buffer, profile), onsetVersion }
}

function findOnset(buffer: AudioBuffer, profile: Profile) {
  // The analysis gate can miss a soft consonant or open on a stray click.
  // Look back from that gate and include the first pitched sound for context.
  const voiced = profile.points[0]?.[0] ?? profile.start
  const first = Math.max(0, profile.start - 0.18)
  const last = Math.min(buffer.duration, voiced + 0.08)
  const channels = Array.from({ length: buffer.numberOfChannels }, (_, i) =>
    buffer.getChannelData(i),
  )
  const levels: number[] = []
  const step = 0.005
  for (let i = 0; first + (i + 1) * step <= last; i++) {
    const from = Math.round((first + i * step) * buffer.sampleRate)
    const to = Math.round((first + (i + 1) * step) * buffer.sampleRate)
    let power = 0
    for (const samples of channels) {
      for (let j = from; j < to; j++) power += samples[j] ** 2
    }
    levels.push(Math.sqrt(power / ((to - from) * channels.length)))
  }
  if (!levels.length) return profile.start
  const sorted = [...levels].sort((a, b) => a - b)
  const floor = sorted[Math.floor(sorted.length * 0.05)]
  const voice = Math.max(...levels.slice(-16))
  // Use the quietest 5% of frames to estimate room tone. A loud vowel
  // after a quiet "th" must not raise the gate and cut off the consonant.
  const threshold = Math.max(0.001, Math.min(2.5 * floor, voice * 0.15))
  const active = levels.map((level) => level > threshold)
  // Follow the sound into the first pitched frame. A quiet gap of 120 ms
  // separates even a sustained opening noise from speech. A short tap needs
  // only 30 ms of separation. Never skip a pause after the voice has begun.
  let start = -1
  let previous = -1
  for (let i = 0; i < levels.length && first + i * step <= voiced; i++) {
    if (!active[i] || active.slice(i, i + 5).filter(Boolean).length < 3) continue
    const gap = i - previous
    if (start < 0 || gap >= 24 || (gap >= 6 && previous - start < 5)) start = i
    previous = i
  }
  if (start < 0) return profile.start
  return first + start * step
}

export function speechWindow(profile: Profile) {
  const start = profile.onset ?? profile.start
  const end = profile.start + profile.summary.duration
  return { start, end, duration: end - start }
}

// A small safety margin protects the first attack even at a frame boundary.
export const leadIn = 0.01
