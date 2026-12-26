import { test, expect } from '@playwright/test'
import { markOnset, speechWindow } from '../src/phraseTiming.ts'

function sound(samples, rate) {
  return {
    numberOfChannels: 1,
    duration: samples.length / rate,
    sampleRate: rate,
    getChannelData: () => samples,
  }
}

test('the first sound includes a quiet consonant and ignores a separated tap and room tone', () => {
  for (const rate of [16000, 24000, 44100, 48000]) {
    const samples = new Float32Array(rate * 2).fill(0.003)
    const fill = (level, start, end) =>
      samples.fill(level, Math.round(rate * start), Math.round(rate * end))
    fill(0.08, 0.12, 0.16)
    fill(0.012, 0.92, 1)
    fill(0.2, 1, 1.6)
    const buffer = sound(samples, rate)
    const profile = { start: 0.12, points: [[1.03, 1]], summary: { duration: 1.48 } }
    const timed = markOnset(buffer, profile)
    expect(timed.onset).toBeCloseTo(0.92, 3)
    expect(speechWindow(timed).duration).toBeCloseTo(0.68, 3)
    expect(timed.summary).toBe(profile.summary)
    expect(timed.points).toBe(profile.points)
    expect(
      markOnset(
        {
          ...buffer,
          getChannelData: () => {
            throw new Error('unexpected rescan')
          },
        },
        timed,
      ),
    ).toBe(timed)
  }
})

test('a soft first sound before the analysis threshold and a clip with no lead-in are preserved', () => {
  const profile = { start: 0.9, points: [[0.93, 1]], summary: { duration: 1 } }
  const samples = new Float32Array(32000)
  samples.fill(0.0015, 12800, 14400)
  samples.fill(0.4, 14400)
  expect(markOnset(sound(samples, 16000), profile).onset).toBeCloseTo(0.8, 3)
  samples.fill(0.2)
  expect(
    markOnset(sound(samples, 16000), { ...profile, start: 0, points: [[0.03, 1]] }).onset,
  ).toBe(0)
})
