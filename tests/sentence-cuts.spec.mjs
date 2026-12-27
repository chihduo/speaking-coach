import { test, expect } from '@playwright/test'
import {
  joinLeadIns,
  practiceOrder,
  repairPodcast,
  repairSentenceCuts,
  sentenceNumber,
} from '../src/sentenceCuts.ts'
import { samples } from './samples.mjs'

const first =
  'When my work schedule gets busy I still try to make time for a regular walk in the park before breakfast because the paths are quiet and it gives me a chance to think through what I want to do that day and to make room for'
const second = 'learning something new on my way back to the office.'
const whole = first + ' ' + second

function podcast() {
  const lines = ['Good morning.', first, second, 'Shall we start?']
  return {
    index: 2,
    videoProgress: 0.5,
    script: {
      lines,
      original: {
        ranges: [
          [0, 2],
          [2, 17.4],
          [17.4, 20.64],
          [21, 23],
        ],
        course: { exercises: lines.map(() => ({ chapter: 0, group: 'Opening', examples: [] })) },
      },
    },
    favorites: new Map(),
    wordFavorites: new Map(),
    history: new Map([[0, { attempt: 2 }]]),
  }
}

test('only short comma lead-ins within the lesson limits carry across a pause', () => {
  const a = { text: 'For example,', start: 115.87, end: 116.79 }
  const b = { text: 'if you set yourself a target, keep it practical.', start: 117.43, end: 132 }
  expect(joinLeadIns([a, b])).toEqual([{ text: a.text + ' ' + b.text, start: a.start, end: b.end }])
  for (const pair of [
    [{ ...a, text: 'For example.' }, b],
    [{ ...a, start: 110 }, b],
    [a, { ...b, text: 'We can try.' }],
    [a, { ...b, start: 120 }],
    [a, { ...b, end: 147 }],
    [a, { ...b, text: 'x'.repeat(480) }],
  ])
    expect(joinLeadIns(pair)).toEqual(pair)
})

test('saved podcasts keep the recording behind a joined line and skip a confirmed gap on resume', () => {
  const rows = [
    { text: 'For example,', start: 115.87, end: 116.79 },
    { text: 'if you set a goal, start small.', start: 117.43, end: 132 },
    { text: 'Speak English.', start: 193.55, end: 199.23 },
    { text: 'Thanks for watching!', start: 199.23, end: 199.935 },
    { text: 'I know how it feels.', start: 199.935, end: 214.68 },
  ]
  const saved = () => {
    const s = podcast()
    s.index = 3
    s.history = new Map([
      [1, { attempt: 2 }],
      [4, { attempt: 3 }],
    ])
    s.wordFavorites.set('2:1', { index: 2, word: 1 })
    s.script.lines = rows.map((r) => r.text)
    s.script.original.ranges = rows.map((r) => [r.start, r.end])
    s.script.original.course.exercises = rows.map(() => ({
      chapter: 0,
      group: 'Practice',
      examples: [],
    }))
    return s
  }
  const session = saved()
  const next = repairPodcast(session, rows, new Set([3]))
  expect(next).toMatchObject({ index: 4, videoProgress: 0 })
  expect(practiceOrder(next.script)).toEqual([0, 2, 4, 1])
  expect(sentenceNumber(next.script, 4)).toBe(3)
  expect(next.script.original.ranges[0]).toEqual([115.87, 132])
  expect(next.script.lines[0]).toBe(rows[0].text + ' ' + rows[1].text)
  expect(next.script.lines.slice(1)).toEqual(session.script.lines.slice(1))
  expect(next.script.original.ranges.slice(1)).toEqual(session.script.original.ranges.slice(1))
  expect(next.script.original.course.exercises[1].status).toBe('earlier')
  expect(session.script.lines[0]).toBe('For example,')
  expect(repairPodcast({ ...session, ...next }, rows, new Set([3]))).toBeUndefined()
  const unpracticed = saved()
  unpracticed.history.delete(1)
  unpracticed.index = 1
  const merged = repairPodcast(unpracticed, rows, new Set())
  expect(merged.index).toBe(0)
  expect(practiceOrder(merged.script)).toEqual([0, 2, 3, 4])
  for (const protect of [
    (s) => s.history.set(0, { attempt: 1 }),
    (s) => s.favorites.set(0, 1),
    (s) => s.wordFavorites.set('0:0', { index: 0 }),
    (s) => (s.script.lines[0] = 'Another example,'),
    (s) => (s.script.original.ranges[1][0] += 0.1),
    (s) => (s.script.original.course.exercises[1].chapter = 1),
    (s) => (s.script.original.course.exercises[1].group = 'My exercises'),
  ]) {
    const s = saved()
    protect(s)
    s.favorites.set(3, 1)
    expect(repairPodcast(s, rows, new Set([3]))).toBeUndefined()
  }
})

test('a legacy cutoff rejoins text, timing and navigation without moving saved takes', () => {
  const session = podcast()
  const update = repairSentenceCuts(session)
  expect(update.script.lines).toEqual(['Good morning.', whole, 'Shall we start?'])
  expect(update.script.original.ranges).toEqual([
    [0, 2],
    [2, 20.64],
    [21, 23],
  ])
  expect(update.script.original.course.exercises).toHaveLength(3)
  expect(update.index).toBe(1)
  expect(update.videoProgress).toBe(0)
  expect(repairSentenceCuts({ ...session, ...update })).toBeUndefined()
  expect(session.script.lines).toHaveLength(4)
  session.index = 3
  expect(repairSentenceCuts(session)).toMatchObject({ index: 2, videoProgress: 0.5 })
})

test('keep real pauses, chapters, endings, long clips and bookmarked or recorded indices', () => {
  for (const protect of [
    (s) => s.history.set(1, { attempt: 1 }),
    (s) => s.history.set(3, { attempt: 1 }),
    (s) => s.favorites.set(2, 1),
    (s) => s.wordFavorites.set('3:0', { index: 3 }),
    (s) => (s.script.original.ranges[2][0] += 1),
    (s) => s.script.original.course.exercises[2].chapter++,
    (s) => (s.script.original.ranges[2][1] = 33),
    (s) => (s.script.lines[1] += '.'),
    (s) => (s.script.lines[1] = 'A short phrase'),
    (s) => (s.script.lines[2] = 'A new sentence.'),
  ]) {
    const session = podcast()
    protect(session)
    expect(repairSentenceCuts(session)).toBeUndefined()
  }
})

test('an imported sentence can exceed the old text limit and survive a podcast reload', async ({
  page,
  request,
}) => {
  const { wav } = await samples(request)
  const button = (name) => page.getByRole('button', { name, exact: true })
  const tokens = whole.split(' ')
  const duration = (wav.length - 44) / 2 / wav.readUInt32LE(24)
  const step = (duration - 0.3) / tokens.length
  const words = tokens.map((text, i) => ({
    text,
    start: 0.1 + i * step,
    end: 0.1 + (i + 1) * step,
  }))
  await page.route('**/api/transcribe', (r) => r.fulfill({ json: { words } }))
  await page.goto('/#studio')
  await button('Original audio').click()
  await page
    .getByLabel('Choose audio or video')
    .setInputFiles({ name: 'Long.wav', mimeType: 'audio/wav', buffer: wav })
  await button('Transcribe').click()
  const rows = page.locator('.transcriptLine')
  await expect(rows).toHaveCount(1)
  await expect(rows.locator('textarea')).toHaveValue(whole)
  const clip = page.waitForResponse('**/api/original')
  await button('Start practice').click()
  expect((await clip).ok()).toBe(true)
  await expect(button('Listen')).toBeEnabled()
  await page.reload()
  await expect(button('Listen')).toBeEnabled()
  await expect(page.locator('.sentence')).toContainText('back to the office.')
  // Reopen this audio with the exact layout an older podcast import saved.
  await page.evaluate(
    ({ first, second }) => {
      const key = 'speaking-coach.practice.v1'
      const saved = JSON.parse(localStorage.getItem(key))
      const row = saved.sessions.find((s) => s.id === saved.active)
      const original = row.original
      const [start, end] = original.ranges[0]
      const cut = start + (end - start) * 0.8
      row.lines = [first, second]
      row.index = 1
      original.ranges = [
        [start, cut],
        [cut, end],
      ]
      original.youtube = { id: 'testPodcast', source: 'Whisper' }
      original.course = {
        moduleId: 'podcasts',
        chapters: [{ title: 'Introduction', start: 0 }],
        exercises: row.lines.map(() => ({ chapter: 0, group: 'Introduction', examples: [] })),
      }
      localStorage.setItem(key, JSON.stringify(saved))
      history.replaceState(null, '', '/#podcasts/testPodcast')
    },
    { first, second },
  )
  await page.reload()
  await expect(page.locator('.sentence')).toContainText('Sentence 1 of 1')
  await expect(page.locator('.sentence')).toContainText('back to the office.')
  await expect(button('Listen')).toBeEnabled()
  await button('Full transcript').click()
  await expect(page.locator('.lessonTranscript .row')).toHaveCount(1)
  await expect(page.locator('.lessonTranscript .row span')).toHaveText(whole)
  await page.reload()
  await expect(page.locator('.sentence')).toContainText('Sentence 1 of 1')
  await expect(button('Listen')).toBeEnabled()
})
