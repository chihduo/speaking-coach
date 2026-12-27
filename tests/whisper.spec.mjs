import { test, expect } from '@playwright/test'
import { samples } from './samples.mjs'
import { confirmedGaps, checkSavedLine, sampleRate, whisperTimeline } from '../src/whisper.ts'

const word = (text, start, end = start + 0.2) => ({ text, start, end })
const audio = (seconds) => new Int16Array(Math.round(seconds * sampleRate))
const text = (words) => words.map((w) => w.text).join(' ')

function simulate(seconds, readings, signal = new AbortController().signal) {
  const calls = []
  const progress = []
  const result = whisperTimeline(
    audio(seconds),
    async (from, to) => {
      const response = readings[calls.length]
      calls.push([from, to])
      if (response instanceof Error) throw response
      return response ?? []
    },
    (done, total) => progress.push([done, total]),
    signal,
  )
  return { result, calls, progress }
}

test('long imports overlap by four seconds, stay within Whisper limits and keep source times', async () => {
  const all = [
    word('This', 0),
    word('is', 24.8, 25.1),
    word('a', 25.1),
    word('complete', 49.8, 50.1),
    word('sentence.', 52),
  ]
  const { result, calls, progress } = simulate(60, [all.slice(0, 3), all.slice(1, 4), all.slice(3)])
  expect(await result).toEqual(all)
  expect(calls).toEqual([
    [0, 27],
    [23, 52],
    [48, 60],
  ])
  expect(progress).toEqual([
    [0, 60],
    [25, 60],
    [50, 60],
  ])
  for (const seconds of [2, 29, 29.01, 52, 52.01, 3900]) {
    const trial = simulate(seconds, [])
    expect(await trial.result).toEqual([])
    expect(trial.calls.at(-1)[1]).toBe(seconds)
    expect(trial.calls.every(([from, to]) => from >= 0 && to - from <= 29.00001)).toBe(true)
    for (let i = 1; i < trial.calls.length; i++)
      expect(trial.calls[i - 1][1] - trial.calls[i][0]).toBeCloseTo(4, 4)
  }
})

test('a shifted window settles a conflicting word and false punctuation at a quiet break', async () => {
  const a = word('pace,', 24.15, 24.65)
  const ghost = word('Please.', 24.65, 24.73)
  const b = word("it's", 25.08, 25.36)
  const full = [word('comfortable', 23.6), a, b, word('better.', 25.4, 25.9)]
  const wrong = [full[0], a, ghost, ...full.slice(2)]
  for (const pair of [
    [wrong, full],
    [full, wrong],
  ]) {
    const { result, calls } = simulate(45, [...pair, full])
    expect(text(await result)).toBe("comfortable pace, it's better.")
    expect(calls).toEqual([
      [0, 27],
      [23, 45],
      [21, 29],
    ])
  }
  const punctuation = [full[0], { ...a, text: 'pace.' }, ...full.slice(2)]
  expect(text(await simulate(45, [punctuation, full, full]).result)).toBe(text(full))
  const changed = [full[0], { ...a, text: 'place,' }, ...full.slice(2)]
  expect(text(await simulate(45, [changed, full, full]).result)).toBe(text(full))
})

test('a real repeated word survives overlap and drifting timestamps share a single edge', async () => {
  const first = [word('I', 24.5), word('I', 24.83, 25.04), word('think.', 25.04)]
  const second = [word('I', 24.52), word('I', 24.79, 24.98), word('think.', 24.98)]
  const { result, calls } = simulate(42, [first, second])
  const combined = await result
  expect(text(combined)).toBe('I I think.')
  expect(combined[1].end).toBe(combined[2].start)
  expect(combined[1].end).toBeCloseTo(25.01)
  expect(calls).toHaveLength(2)
})

test('brief words require agreement from two distinct contexts and matching neighbors', async () => {
  const left = word('pace,', 5.4, 5.8)
  const target = word('Please.', 5.8, 5.88)
  const right = word("it's", 6.2, 6.45)
  const original = [left, target, right]
  const omitted = [left, right]
  const replace = [left, word('then', 5.8, 6.08), right]
  const run = simulate(12, [original, omitted, omitted])
  expect(await run.result).toEqual(omitted)
  expect(run.calls).toHaveLength(3)
  expect(run.calls[1][1] - run.calls[1][0]).toBeCloseTo(6)
  expect(run.calls[2][1] - run.calls[2][0]).toBeCloseTo(10)
  expect(run.progress.at(-1)).toEqual([12, 12])
  expect(await simulate(12, [original, replace, replace]).result).toEqual(replace)
  const repeated = [word('please,', 5.4, 5.8), target, right]
  const single = [repeated[0], right]
  expect(await simulate(12, [repeated, single, single]).result).toEqual(repeated)
  for (const readings of [
    [original],
    [omitted, original],
    [omitted, replace],
    [[], []],
    [[right], [right]],
    [new Error('unavailable')],
    [omitted, new Error('busy')],
  ]) {
    expect(await simulate(12, [original, ...readings]).result).toEqual(original)
  }
  const spoken = [left, word('Please.', 5.8, 6.2), right]
  const normal = simulate(12, [spoken])
  expect(await normal.result).toEqual(spoken)
  expect(normal.calls).toHaveLength(1)
})

test('a failed tie-breaker keeps the normal cut and a repeated reading is not independent', async () => {
  const before = word('This', 24.5)
  const left = [before, word('fits.', 25.2)]
  const right = [before, word('works.', 25.2)]
  expect(await simulate(36, [left, right, new Error('offline')]).result).toEqual(right)
  const short = [word('say', 1), word('please', 1.3, 1.38), word('now', 1.5)]
  const { result, calls } = simulate(4, [short])
  expect(await result).toEqual(short)
  expect(calls).toHaveLength(1)
})

test('optional reads honor cancellation and required transcription failures propagate', async () => {
  const controller = new AbortController()
  let calls = 0
  const read = async () => {
    if (++calls === 2) controller.abort()
    return [word('speak', 4), word('clearly', 4.25, 4.33), word('now.', 4.45)]
  }
  await expect(whisperTimeline(audio(14), read, () => {}, controller.signal)).rejects.toMatchObject(
    { name: 'AbortError' },
  )
  expect(calls).toBe(2)
  await expect(simulate(14, [new Error('offline')]).result).rejects.toThrow('offline')
})

test('a whole line with collapsed times needs the same two neighbors in both rechecks', async () => {
  const lines = [
    word('Speak English.', 192, 199.23),
    word('Thanks for watching!', 199.23, 199.935),
    word('I know.', 199.935, 201),
  ]
  const times = [
    [192.1, 198.87],
    [198.87, 199.23],
    [199.23, 199.87],
    [199.87, 199.87],
    [199.87, 199.87],
    [200, 200.24],
    [200.24, 200.44],
  ]
  const clean = [word('English.', 198.88, 199.22), word('I', 200.18, 200.22)]
  const actual = [clean[0], word('Thanks!', 199.35, 199.8), clean[1]]
  const check = async (answers, stamps = times) => {
    const calls = []
    const gaps = await confirmedGaps(lines, stamps, 399, async (a, b) => {
      calls.push(b - a)
      return answers.shift() ?? []
    })
    return { gaps: [...gaps], calls }
  }
  expect(await check([clean, clean])).toEqual({ gaps: [1], calls: [6, 10] })
  for (const answers of [
    [clean, actual],
    [actual, clean],
    [clean, []],
    [clean, [clean[1]]],
    [[], []],
    [clean, [word('English.', 197), clean[1]]],
  ])
    expect((await check(answers)).gaps).toEqual([])
  const real = times.slice()
  real[2] = [199.23, 199.5]
  real[3] = [199.5, 199.7]
  real[4] = [199.7, 199.87]
  expect(await check([clean, clean], real)).toEqual({ gaps: [], calls: [] })
  expect(await check([clean, clean], times.slice(1))).toEqual({ gaps: [], calls: [] })
})

test('a saved line can use the following sentence for evidence without changing old edits or times', async () => {
  const line = { text: 'A comfortable pace, Please.', start: 3.1, end: 5.94 }
  const transcript = [line, { text: "it's better.", start: 6.05, end: 7 }]
  const times = [
    [3.2, 3.5],
    [3.6, 4.7],
    [4.8, 5.7],
    [5.7, 5.78],
    [6.1, 6.45],
    [6.5, 6.8],
  ]
  const check = async () => [word('pace,', 4.8, 5.7), word("it's", 6.1, 6.45)]
  const verify = (target, stamps = times) => checkSavedLine(target, transcript, stamps, 12, check)
  expect(await verify(line)).toBe('A comfortable pace,')
  expect(await verify({ ...line, text: 'An edited line.' })).toBeUndefined()
  expect(await verify({ ...line, end: 6 })).toBeUndefined()
  expect(await verify(line, times.slice(1))).toBeUndefined()
  expect(transcript[0].text).toBe('A comfortable pace, Please.')
})

test('a corrected copy of a saved podcast keeps its original recording and word marks', async ({
  page,
  request,
}) => {
  const { wav, movie, takes } = await samples(request)
  const extended = Buffer.concat([wav, Buffer.alloc(5 * wav.readUInt32LE(24) * 2)])
  extended.writeUInt32LE(extended.length - 8, 4)
  extended.writeUInt32LE(extended.length - 44, 40)
  const options = await (await request.get('/api/settings')).json()
  const label = (name) => page.getByRole('button', { name, exact: true })
  const snapshot = () =>
    page.evaluate(() =>
      JSON.parse(localStorage.getItem('speaking-coach.practice.v1')).sessions.find(
        (s) => s.original?.youtube?.id === 'kMith574X74',
      ),
    )
  await page.setViewportSize({ width: 390, height: 800 })
  await page.route('**/api/settings', (r) => r.fulfill({ json: { ...options, youtube: true } }))
  await page.route('**/api/playlists/lesson', async (r) => {
    const form = new FormData()
    form.set('video', new Blob([movie], { type: 'video/mp4' }), 'clip.mp4')
    form.set('audio', new Blob([extended], { type: 'audio/wav' }), 'talk.wav')
    form.set('transcript', JSON.stringify({ title: 'Sample', source: 'Whisper', words: [] }))
    const response = new Response(form)
    await r.fulfill({
      contentType: response.headers.get('Content-Type'),
      body: Buffer.from(await response.arrayBuffer()),
    })
  })
  const corrected = 'Think about the last time you learned something new,'
  const saved = corrected + ' Please.'
  const before = corrected.split(' ').map((text, i) => word(text, 0.2 + 0.35 * i, 0.55 + 0.35 * i))
  const extra = word('Please.', 3.35, 3.43)
  const after = [word('How', 3.9, 4.2), word('can', 4.2, 4.4), word('we?', 4.4, 4.6)]
  let recheck = false
  let checks = 0
  await page.route('**/api/transcribe', async (r) => {
    const seconds = Buffer.from(r.request().postDataJSON().pcm, 'base64').length / 32000
    const start = seconds <= 6.01 ? 0.39 : 0
    const words = recheck ? [...before, ...after] : [...before, extra, ...after]
    if (recheck) checks++
    await r.fulfill({
      json: {
        words: words
          .filter((w) => w.start >= start)
          .map((w) => ({ ...w, start: w.start - start, end: w.end - start })),
      },
    })
  })
  await page.goto('/#podcasts')
  await page.getByLabel('Find a lesson').fill('busy')
  await label('Start').click()
  await expect(page.locator('.sentence p')).toHaveText(saved)
  await expect(label('Play sentence')).toBeEnabled()
  recheck = true
  await label('Edit sentence').click()
  await expect(label('Use suggestion')).toBeVisible()
  await label('Use suggestion').click()
  await expect(page.getByLabel('Exercise text')).toHaveValue(corrected)
  await page.getByRole('dialog').getByRole('button', { name: 'Close', exact: true }).click()
  await expect(page.locator('.sentence p')).toHaveText(saved)
  await page
    .locator('input[type=file]')
    .setInputFiles({ name: 'take.wav', mimeType: 'audio/wav', buffer: takes[0] })
  await expect(label('Replay my recording')).toBeEnabled()
  await expect(page.locator('.scorecard')).toBeVisible({ timeout: 15000 })
  await label('Save word').click()
  const original = await snapshot()
  expect(original.history).toHaveLength(1)
  expect(original.wordFavorites).toHaveLength(1)
  await label('Edit sentence').click()
  await expect(page.locator('.transcriptSuggestion')).toContainText(corrected)
  await label('Practice corrected copy').click()
  await expect(page.locator('.sentence p')).toHaveText(corrected)
  await page.reload()
  await expect(label('Play sentence')).toBeEnabled()
  const edited = await snapshot()
  expect(edited.lines).toEqual([...original.lines, corrected])
  expect(edited.original.ranges.at(-1)).toEqual(original.original.ranges[0])
  expect(edited.history).toEqual(original.history)
  expect(edited.wordFavorites).toEqual(original.wordFavorites)
  expect(checks).toBe(4)
  expect(await page.evaluate(() => document.body.scrollWidth)).toBeLessThanOrEqual(390)
})
