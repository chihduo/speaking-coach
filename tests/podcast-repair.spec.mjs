import { test, expect } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { samples } from './samples.mjs'

// Simulate a podcast saved by an older browser. Its original media still has
// the precise word times. Use a real recording to exercise the IndexedDB keys.
test('a paused podcast resumes on speech and the earlier take still replays after joining', async ({
  page,
  request,
}) => {
  const { takes } = await samples(request)
  const pcm = Buffer.alloc(14 * 32000)
  const speech = takes.map((input) =>
    execFileSync(
      'ffmpeg',
      ['-loglevel', 'error', '-i', 'pipe:0', '-ar', '16000', '-f', 's16le', 'pipe:1'],
      { input },
    ),
  )
  speech[0].copy(pcm, 0, 0, 32000)
  speech[0].copy(pcm, 2 * 32000)
  speech[1].copy(pcm, 7.4 * 32000)
  const button = (name) => page.getByRole('button', { name, exact: true })
  const snapshot = () =>
    page.evaluate(() =>
      JSON.parse(localStorage.getItem('speaking-coach.practice.v1')).sessions.find(
        (s) => s.id === 'original-legacy',
      ),
    )
  const current = page.locator('.sentence p')
  const lead = 'For example,'
  const clause = 'think about the last time you learned something new.'
  const next = 'How can we make this explanation easier to follow?'
  const lines = [lead, clause, 'Thanks for watching!', next]
  await page.setViewportSize({ width: 390, height: 840 })
  await page.route('**/legacy.pcm', (r) => {
    const [a, b] = r.request().headers().range.slice(6).split('-').map(Number)
    return r.fulfill({ status: 206, body: pcm.subarray(a, b + 1) })
  })
  let reads = 0
  await page.route('**/api/transcribe', (r) => {
    const seconds = Buffer.from(r.request().postDataJSON().pcm, 'base64').length / 32000
    reads++
    const start = 7 - seconds / 2
    return r.fulfill({
      json: {
        words: [
          { text: 'new.', start: 6.1 - start, end: 6.6 - start },
          { text: 'How', start: 7.4 - start, end: 7.7 - start },
        ],
      },
    })
  })
  await page.goto('/#studio')
  await expect(button('Original audio')).toBeEnabled()
  await page.evaluate(async (lines) => {
    const id = 'original-legacy'
    const ranges = [
      [0, 1],
      [2, 6.6],
      [6.6, 7.4],
      [7.4, 14],
    ]
    const transcript = lines.map((text, i) => ({ text, start: ranges[i][0], end: ranges[i][1] }))
    const wordTimes = transcript.flatMap(({ text, start, end }, i) => {
      if (i === 2)
        return [
          [6.6, 7.3],
          [7.3, 7.3],
          [7.3, 7.3],
        ]
      const words = text.split(' ')
      const step = (end - start) / words.length
      return words.map((_, k) => [start + k * step, start + (k + 1) * step])
    })
    const open = indexedDB.open('speaking-coach.takes', 1)
    open.onupgradeneeded = () => {
      open.result.createObjectStore('reports')
      open.result.createObjectStore('audio')
    }
    const db = await new Promise((resolve, reject) => {
      open.onsuccess = () => resolve(open.result)
      open.onerror = () => reject(open.error)
    })
    const tx = db.transaction('audio', 'readwrite')
    tx.objectStore('audio').put({ audio: '/legacy.pcm', wordTimes, transcript }, id)
    await new Promise((resolve, reject) => {
      tx.oncomplete = resolve
      tx.onerror = () => reject(tx.error)
    })
    db.close()
    const course = {
      moduleId: 'podcasts',
      chapters: [{ title: 'Opening', start: 0 }],
      exercises: lines.map(() => ({ group: 'Opening', chapter: 0, examples: [] })),
    }
    const original = {
      ranges,
      video: false,
      duration: 14,
      course,
      youtube: { id: 'testPodcast', source: 'Captions' },
    }
    // First save a take on the clause, before restoring the original cuts.
    const session = {
      id,
      original,
      lines: ['A different line.', ...lines.slice(1)],
      index: 1,
      title: 'Podcast',
      history: [],
    }
    localStorage.setItem('speaking-coach.practice.v1', JSON.stringify({ sessions: [session] }))
    history.replaceState(null, '', '/#podcasts/testPodcast')
  }, lines)
  await page.reload()
  await expect(current).toHaveText(clause)
  await expect(button('Listen')).toBeEnabled()
  await page
    .locator('input[type=file]')
    .setInputFiles({ name: 'take.wav', mimeType: 'audio/wav', buffer: takes[0] })
  await expect(page.locator('.scorecard')).toBeVisible({ timeout: 15000 })
  await button('Save word').click()
  const before = await snapshot()
  expect(before.history[0][0]).toBe(1)
  expect(before.wordFavorites[0].index).toBe(1)
  await page.evaluate((lead) => {
    const key = 'speaking-coach.practice.v1'
    const saved = JSON.parse(localStorage.getItem(key))
    const old = saved.sessions.find((s) => s.id === 'original-legacy')
    old.lines[0] = lead
    old.index = 2
    old.original.youtube.source = 'Whisper'
    localStorage.setItem(key, JSON.stringify(saved))
  }, lead)
  await page.reload()
  await expect(current).toHaveText(next)
  await expect(button('Listen')).toBeEnabled()
  await expect(page.locator('.sentenceLabel')).toContainText('Sentence 2 of 3')
  await button('Previous sentence').click()
  await expect(current).toHaveText(lead + ' ' + clause)
  await expect(button('Listen')).toBeEnabled()
  await button('Next sentence').click()
  await expect(current).toHaveText(next)
  await button('Full transcript').click()
  await expect(page.locator('.lessonTranscript .row span')).toHaveText([lead + ' ' + clause, next])
  await page.getByRole('dialog').getByRole('button', { name: 'Close', exact: true }).click()
  await page
    .locator('.dailySidebar li')
    .filter({ hasText: 'Earlier clips' })
    .getByRole('button')
    .filter({ hasText: clause })
    .click()
  await expect(current).toHaveText(clause)
  await expect(button('Replay my recording')).toBeEnabled()
  await page.reload()
  await expect(button('Replay my recording')).toBeEnabled()
  await expect(page.locator('.sentenceLabel')).toContainText('Sentence 3 of 3')
  const after = await snapshot()
  expect(after.history).toEqual(before.history)
  expect(after.wordFavorites).toEqual(before.wordFavorites)
  expect(after.original.ranges[0]).toEqual([0, 6.6])
  expect(reads).toBe(2)
})

test('a new audio import joins a comma introduction and omits only the confirmed empty line', async ({
  page,
  request,
}) => {
  const { wav } = await samples(request)
  const clip = Buffer.concat([wav, Buffer.alloc(14 * wav.readUInt32LE(24) * 2)])
  clip.writeUInt32LE(clip.length - 8, 4)
  clip.writeUInt32LE(clip.length - 44, 40)
  const words = [
    ['For', 0.1, 0.3],
    ['example,', 0.3, 0.9],
    ['if', 1.84, 2.13],
    ['you', 2.13, 2.55],
    ['practice', 2.55, 2.95],
    ['every', 2.95, 3.35],
    ['day,', 3.35, 3.65],
    ['you', 3.65, 4.1],
    ['can', 4.1, 4.45],
    ['speak', 4.45, 5.25],
    ['English.', 5.25, 6.6],
    ['Thanks', 6.6, 7.3],
    ['for', 7.3, 7.3],
    ['watching!', 7.3, 7.3],
    ['I', 7.4, 7.7],
    ['know.', 7.7, 8.4],
  ]
  const checks = []
  await page.route('**/api/transcribe', async (r) => {
    const length = Buffer.from(r.request().postDataJSON().pcm, 'base64').length / 32000
    const offset = length > 14 ? 0 : 7 - length / 2
    if (offset) checks.push(length)
    const heard = offset ? [words[10], words[14], words[15]] : words
    await r.fulfill({
      json: {
        words: heard.map(([text, start, end]) => ({
          text,
          start: start - offset,
          end: end - offset,
        })),
      },
    })
  })
  await page.goto('/#studio')
  await page.getByRole('button', { name: 'Original audio', exact: true }).click()
  await page
    .getByLabel('Choose audio or video')
    .setInputFiles({ name: 'lesson.wav', mimeType: 'audio/wav', buffer: clip })
  await page.getByRole('button', { name: 'Transcribe', exact: true }).click()
  const rows = page.locator('.transcriptLine textarea')
  await expect(rows).toHaveCount(2)
  await expect(rows.first()).toHaveValue(
    'For example, if you practice every day, you can speak English.',
  )
  await expect(rows.last()).toHaveValue('I know.')
  expect(checks.slice(-2)).toEqual([6, 10])
})
