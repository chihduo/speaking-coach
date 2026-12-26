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

test('a saved early noise marker is replaced by the sound connected to the first pitched frame', () => {
  const rate = 48000
  const input = new Float32Array(rate * 2)
  // The old detector accepted a noise lasting at least 60 ms even when
  // a much longer quiet stretch separated it from speech.
  input.fill(0.006, rate * 0.09, rate * 0.17)
  input.fill(0.0003, rate * 0.17, rate * 0.63)
  input.fill(0.009, rate * 0.63, rate * 0.65)
  input.fill(0.15, rate * 0.65, rate * 1.4)
  const old = { start: 0.09, onset: 0.09, points: [[0.655, 0]], summary: { duration: 1.31 } }
  const updated = markOnset(sound(input, rate), old)
  expect(updated.onset).toBeCloseTo(0.63, 3)
  expect(speechWindow(updated).duration).toBeCloseTo(0.77, 3)
  expect(old.onset).toBe(0.09)
  expect(markOnset(sound(input, rate), updated)).toBe(updated)
})

test('a short isolated sound before speech is skipped without dropping a sustained consonant', () => {
  const rate = 24000
  const input = new Float32Array(rate)
  input.fill(0.005, 0, rate * 0.02)
  input.fill(0.06, rate * 0.065)
  const old = { start: 0, onset: 0, points: [[0.075, 0]], summary: { duration: 1 } }
  expect(markOnset(sound(input, rate), old).onset).toBeCloseTo(0.065, 3)
  input.fill(0.005, 0, rate * 0.04)
  expect(markOnset(sound(input, rate), old).onset).toBe(0)
})
