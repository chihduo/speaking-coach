import { test, expect } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { samples, observePeaks } from './samples.mjs'
import { extractExercises } from '../src/exercises.ts'

test('Chapter matching groups reductions, keeps extended examples and falls back to the transcript', () => {
  const words = []
  function say(text, start) {
    for (const token of text.split(' ')) {
      words.push({ text: token, start, end: start + 0.24 })
      start += 0.25
    }
  }
  say('Please repeat after me.', 0)
  say('I am gonna go home.', 3)
  say('I am going to go home.', 6)
  say('I am gonna go home after work.', 10)
  say('I am gonna go home after work.', 14)
  say('I am gonna go home after work.', 18)
  const chapters = [
    { title: 'Intro', start: 0 },
    { title: 'Sentence #1 - I am going to go home.', start: 2 },
    { title: 'Sentence #1 with additional phrases', start: 9 },
  ]
  const { course, lines } = extractExercises(words, [], chapters, 22)
  expect(lines.map((l) => l.text)).toEqual([
    'I am going to go home.',
    'I am gonna go home after work.',
  ])
  expect(course.exercises.map((e) => e.examples.length)).toEqual([2, 3])
  const plain = [{ text: 'Just one example.', start: 0, end: 2 }]
  expect(extractExercises(plain, plain, [], 3).lines).toEqual(plain)
})

const button = (page, name) => page.getByRole('button', { name, exact: true })
const state = (page) =>
  page.evaluate(() => JSON.parse(localStorage.getItem('speaking-coach.practice.v1')))
const first = 'Think about the last time you learned something new.'
const second = 'How can we make this explanation easier to follow?'
const lesson = 'YLQs4n1grAQ'

async function fixture(page, request, options = {}, withComments = false) {
  const settings = await (await request.get('/api/settings')).json()
  await page.route('**/api/settings', (route) =>
    route.fulfill({ json: { ...settings, youtube: true, ...options } }),
  )
  await page.route('**/api/playlists/thumbnail', (route) => route.fulfill({ status: 404 }))
  const { movie, takes } = await samples(request)
  const clips = [takes[0], takes[0], takes[1]]
  const rate = takes[0].readUInt32LE(24)
  // Position synthetic media at real Lesson 02 timestamps. This tests the
  // bundled cues with no network access or copyrighted media in the fixture.
  const offset = withComments ? 334 : 0
  let at = offset
  const chapters = [],
    words = []
  const intro = Buffer.alloc(offset * rate * 2)
  let picture = movie
  if (withComments) {
    chapters.push({ start: 0, title: 'Intro' })
    words.push({ text: 'Listen for the reduction.', start: 316, end: 318 })
    takes[0].subarray(44).copy(intro, 316 * rate * 2)
    picture = execFileSync('ffmpeg', [
      '-loglevel',
      'error',
      '-f',
      'lavfi',
      '-i',
      'color=duration=360:size=160x90:rate=5',
      '-c:v',
      'libx264',
      '-threads',
      '2',
      '-g',
      '5',
      '-movflags',
      'frag_keyframe+empty_moov',
      '-f',
      'mp4',
      'pipe:1',
    ])
  }
  for (const [i, take] of clips.entries()) {
    const sentence = i === 2 ? second : first
    if (i !== 1)
      chapters.push({ start: at, title: 'Sentence #' + (i === 2 ? 2 : 1) + ' - ' + sentence })
    at += 0.25
    const tokens = sentence.split(' ')
    const length = (take.length - 44) / rate / 2 / tokens.length
    for (const text of tokens) {
      words.push({ text, start: at, end: at + length })
      at += length
    }
    at += 0.25
  }
  const wav = Buffer.concat([
    takes[0].subarray(0, 44),
    intro,
    ...clips.flatMap((t) => [Buffer.alloc(rate / 2), t.subarray(44), Buffer.alloc(rate / 2)]),
  ])
  wav.writeUInt32LE(wav.length - 8, 4)
  wav.writeUInt32LE(wav.length - 44, 40)
  const sent = []
  await page.route('**/api/playlists/lesson', async (route) => {
    sent.push(route.request().postDataJSON())
    const form = new FormData()
    form.set('video', new Blob([picture], { type: 'video/mp4' }), 'clip.mp4')
    form.set('audio', new Blob([wav], { type: 'audio/wav' }), 'talk.wav')
    form.set(
      'transcript',
      JSON.stringify({ title: 'Demo', source: 'English captions', words, chapters }),
    )
    const response = new Response(form)
    await route.fulfill({
      contentType: response.headers.get('Content-Type'),
      body: Buffer.from(await response.arrayBuffer()),
    })
  })
  return { sent, takes }
}

test('Instructor comments follow the selected exercise, play in sequence and preserve a saved take', async ({
  page,
  request,
}) => {
  test.setTimeout(60000)
  await observePeaks(page)
  const { sent, takes } = await fixture(page, request, {}, true)
  await page.goto('/#daily')
  await button(page, 'Start lesson').click()
  await expect(button(page, 'Play sentence')).toBeEnabled({ timeout: 15000 })
  await page
    .locator('input[type=file]')
    .setInputFiles({ name: 'take.wav', mimeType: 'audio/wav', buffer: takes[0] })
  await expect(page.locator('.scorecard')).toBeVisible({ timeout: 15000 })
  await page.getByLabel('Sentence position').fill('0.6')
  await page.reload()
  await expect(button(page, 'Resume sentence')).toBeEnabled()
  const clips = page.locator('.commentClips button')
  const position = page.getByLabel('Comment position')
  const video = page.getByLabel('Muted practice video')
  const count = await clips.count()
  expect(count).toBeGreaterThan(1)
  await button(page, 'Show transcript').click()
  await expect(page.locator('.commentText')).toContainText('Listen for the reduction.')
  await button(page, 'Play all comments').click()
  await expect(button(page, 'Pause comment')).toBeVisible()
  await expect(clips.first()).toHaveAttribute('aria-pressed', 'true')
  await expect.poll(() => video.evaluate((v) => v.currentTime)).toBeLessThan(329)
  await expect.poll(() => page.evaluate(() => window.peaks.at(-1) ?? 0)).toBeGreaterThan(0.01)
  await button(page, 'Pause comment').click()
  await position.fill('0.85')
  await page.getByLabel('Comment speed').selectOption('0.8')
  await page.getByLabel('Video volume').selectOption('150')
  await expect.poll(() => video.evaluate((v) => v.playbackRate)).toBeCloseTo(0.8)
  await expect(button(page, 'Resume comment')).toBeVisible()
  await page.locator('.commentText').click()
  await page.keyboard.press('Space')
  await expect(button(page, 'Pause comment')).toBeVisible()
  await button(page, 'Restart comment').click()
  expect(Number(await position.inputValue())).toBeLessThan(0.8)
  for (let i = 0; i < count; i++) {
    await expect(clips.nth(i)).toHaveAttribute('aria-pressed', 'true')
    await expect(button(page, 'Pause comment')).toBeVisible()
    const end = Number(await position.getAttribute('max'))
    await position.fill(String(end - 0.2))
  }
  await expect(button(page, 'Resume sentence')).toBeEnabled()
  expect(Number(await page.getByLabel('Sentence position').inputValue())).toBeCloseTo(0.6, 2)
  await expect(page.getByLabel('Speaking speed')).toHaveValue('1')
  await expect(page.getByLabel('Video volume')).toHaveValue('150')
  await expect(button(page, 'Replay my recording')).toBeEnabled()
  await expect.poll(() => video.evaluate((v) => v.currentTime)).toBeGreaterThan(334)
  await clips.last().click()
  await expect(button(page, 'Pause comment')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(button(page, 'Resume sentence')).toBeEnabled()
  await clips.first().click()
  await button(page, 'Replay my recording').click()
  await expect(position).toHaveCount(0)
  await expect(button(page, 'Recorded')).toHaveAttribute('aria-pressed', 'true')
  await clips.first().click()
  await button(page, 'Next exercise').click()
  await expect(position).toHaveCount(0)
  await expect(page.locator('.sentence p')).toHaveText(second)
  await page.setViewportSize({ width: 375, height: 780 })
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
    .toBeLessThanOrEqual(375)
  await button(page, 'Collapse comments').click()
  await expect(clips).toHaveCount(0)
  await button(page, 'Expand comments').click()
  await expect(clips.first()).toBeVisible()
  expect(sent).toEqual([{ id: lesson }])
})

test('Lesson 02 stays open through sync after Continue and Resume', async ({ page, request }) => {
  const { sent } = await fixture(page, request, { sync: 'daily-test' })
  // Keep this library private to the test. Publish a change from a second
  // device after the local browser saves the new last-opened time.
  let version = 0
  let data
  await page.route('**/api/sync**', (route) => {
    const req = route.request()
    if (req.method() === 'POST') {
      data = req.postDataJSON().data
      return route.fulfill({ json: { version: ++version } })
    }
    const since = Number(new URL(req.url()).searchParams.get('since'))
    return since === version
      ? route.fulfill({ status: 204 })
      : route.fulfill({ json: { version, data } })
  })
  await page.goto('/#daily')
  await button(page, 'Start lesson').click()
  await button(page, 'Next exercise').click()
  await expect(button(page, 'Play sentence')).toBeEnabled()
  await page.getByLabel('Sentence position').fill('0.6')
  await button(page, 'All lessons').click()
  await page.locator('.syncButton').click()
  await button(page, 'Turn on sync').click()
  await expect(page.locator('.syncButton')).toHaveText('Saved')
  expect(await page.locator('.syncButton').evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(
    true,
  )
  const refresh = async () => {
    version++
    await page.evaluate(() => window.dispatchEvent(new Event('focus')))
  }
  async function reopen(action, volume) {
    const previous = version
    await button(page, action).click()
    await expect(page.locator('.sentence p')).toHaveText(second)
    await expect.poll(() => version).toBeGreaterThan(previous)
    await expect(page.locator('.syncButton')).toHaveText('Saved')
    await button(page, 'Review mistakes').click()
    const search = page.getByLabel('Find an exercise')
    await search.fill('phrase')
    await search.focus()
    await page.evaluate(() => {
      window.lessonVideo = document.querySelector('video')
      window.lessonInput = document.activeElement
    })
    data.practice.sessions.find((s) => s.original?.course).daily.videoVolume = volume
    await refresh()
    await expect(page.getByLabel('Video volume')).toHaveValue(String(volume))
    expect(await page.evaluate(() => window.lessonVideo === document.querySelector('video'))).toBe(
      true,
    )
    expect(await page.evaluate(() => window.lessonInput === document.activeElement)).toBe(true)
    await expect(search).toHaveValue('phrase')
    await expect(page.locator('.sentence p')).toHaveText(second)
    await expect(button(page, 'Review mistakes')).toHaveAttribute('aria-pressed', 'true')
    await expect(button(page, 'Resume sentence')).toBeEnabled()
    expect(Number(await page.getByLabel('Sentence position').inputValue())).toBeCloseTo(0.6, 2)
    await expect(page.locator('.syncButton')).toHaveText('Saved')
  }
  await reopen('Continue', 150)
  await button(page, 'All lessons').click()
  await reopen('Resume', 200)

  // The other device opens a different lesson. Applying its revision must
  // leave this tab open without writing back a competing last-opened time.
  await page.route('**/api/sync/files/words-original-other', (r) => r.fulfill({ json: [] }))
  const here = data.practice.sessions.find((s) => s.original?.course)
  const other = structuredClone(here)
  other.id = 'original-other'
  other.original.youtube.id = 'rjCwER1Cy7Y'
  other.daily.opened = Date.now()
  data.practice.sessions.push(other)
  await refresh()
  await expect.poll(async () => (await state(page)).sessions.at(-1).id).toBe('original-other')
  await expect(page.locator('.syncButton')).toHaveText('Saved')
  await expect(page.locator('.sentence p')).toHaveText(second)
  const saved = (await state(page)).sessions.find((s) => s.id === here.id)
  expect(saved.daily.opened).toBe(here.daily.opened)
  const beforePractice = version
  await button(page, 'Previous exercise').click()
  await expect.poll(() => version).toBeGreaterThan(beforePractice)
  await expect(page.locator('.syncButton')).toHaveText('Saved')
  expect((await state(page)).sessions.find((s) => s.id === here.id).daily.opened).toBeGreaterThan(
    other.daily.opened,
  )
  data.practice.sessions = data.practice.sessions.filter((s) => !s.original?.course)
  await refresh()
  await expect(button(page, 'Start lesson')).toBeVisible()
  expect(sent).toEqual([{ id: lesson }])
})

test('Daily Practice keeps the studio isolated and restores course progress, speed, favorites and recordings', async ({
  page,
  request,
}) => {
  test.setTimeout(45000)
  const { sent, takes } = await fixture(page, request)
  await page.goto('/#studio')
  await button(page, 'Next sentence').click()
  await page.getByLabel('Speaking speed').selectOption('0.9')
  const studio = await state(page)
  await button(page, 'Daily Practice').click()
  await expect(page.locator('.dailyRow')).toHaveCount(21)
  await page.getByLabel('Find a lesson').fill('repeat these sentences')
  await expect(page.locator('.dailyRow')).toHaveCount(1)
  await page.keyboard.press('ArrowRight')
  expect(sent).toEqual([])
  await button(page, 'Start').click()
  await expect(button(page, 'Play sentence')).toBeEnabled()
  await expect(page.locator('.dailySidebar li')).toHaveCount(2)
  const search = page.getByLabel('Find an exercise')
  await search.pressSequentially('learned something')
  await search.press('ArrowRight')
  await expect(search).toHaveValue('learned something')
  await expect(page.locator('.dailySidebar li')).toHaveCount(1)
  await search.clear()
  await expect(page.locator('.sentence p')).toHaveText(first)
  await button(page, 'Loop').click()
  await expect(button(page, 'Loop')).toHaveAttribute('aria-pressed', 'true')
  await expect(button(page, 'Pause sentence')).toBeVisible()
  await button(page, 'Explanation').click()
  await expect
    .poll(async () => Number(await page.getByLabel('Preview position').inputValue()))
    .toBeGreaterThan(0.1)
  await button(page, 'Back to exercise').click()
  await expect(button(page, 'Loop')).toHaveAttribute('aria-pressed', 'false')
  await button(page, 'Edit exercise').click()
  const examples = page.getByLabel('Choose demonstration')
  await expect(examples.locator('option:enabled')).toHaveCount(2)
  await examples.selectOption('1')
  await button(page, 'Save changes').click()
  await expect(button(page, 'Play sentence')).toBeEnabled()
  await button(page, 'Next exercise').click()
  await page.getByLabel('Speaking speed').selectOption('0.8')
  await page.getByLabel('Video volume').selectOption('150')
  await expect(button(page, 'Play sentence')).toBeEnabled()
  await page
    .locator('input[type=file]')
    .setInputFiles({ name: 'take.wav', mimeType: 'audio/wav', buffer: takes[1] })
  await expect(page.locator('.scorecard')).toBeVisible({ timeout: 15000 })
  await expect(page.locator('.passageWord:enabled').first()).toBeVisible()
  await button(page, 'Add to favorites').click()
  await button(page, 'Save word').click()
  await page.getByLabel('Sentence position').fill('0.6')
  await button(page, 'All lessons').click()
  await expect(page.locator('.dailyFeature')).toContainText('1 practiced')
  await button(page, 'In progress').click()
  await expect(page.locator('.dailyRow')).toHaveCount(1)
  await expect(page.locator('.dailyName')).toContainText('Avg.')
  const data = await state(page)
  expect(data.active).toBe(studio.active)
  expect(data.speed).toBe(studio.speed)
  expect(data.videoVolume).toBe(studio.videoVolume)
  expect(data.sessions.slice(0, 2)).toEqual(studio.sessions)
  await page.reload()
  await button(page, 'Continue').click()
  await expect(page.locator('.sentence p')).toHaveText(second)
  await expect(button(page, 'Replay my recording')).toBeEnabled()
  await expect(button(page, 'Resume sentence')).toBeEnabled()
  await expect(page.getByLabel('Speaking speed')).toHaveValue('0.8')
  await expect(page.getByLabel('Video volume')).toHaveValue('150')
  await button(page, 'Exit lesson').click()
  await expect(page.locator('.sentenceLabel')).toContainText('Sentence 2 of')
  await expect(page.getByLabel('Speaking speed')).toHaveValue('0.9')
  await expect(page.locator('.library button')).toHaveCount(2)
  await expect(button(page, 'My favorites (2)')).toBeVisible()
  await button(page, 'Original audio').click()
  await button(page, 'YouTube').click()
  await page.getByRole('textbox', { name: 'YouTube link' }).fill('https://youtu.be/' + lesson)
  await expect(button(page, 'Import video')).toBeEnabled()
  expect(sent).toEqual([{ id: lesson }])
})

test('Daily Practice transcript adds an exercise, permits edits and removes only its own lesson', async ({
  page,
  request,
}) => {
  const { sent } = await fixture(page, request)
  await page.goto('/#daily')
  await button(page, 'Start lesson').click()
  await expect(button(page, 'Play sentence')).toBeEnabled()
  await button(page, 'Full transcript').click()
  await page.getByLabel('Search transcript').fill('explanation')
  await page.locator('.lessonTranscript button[title="Add as exercise"]').click()
  await page.getByLabel('Exercise text').fill('How can we make that clearer?')
  await button(page, 'Add exercise').click()
  await expect(page.locator('.sentenceLabel')).toContainText('Exercise 3 of 3')
  await button(page, 'Edit exercise').click()
  await page.getByLabel('From (s)').fill('-1')
  await expect(button(page, 'Save changes')).toBeDisabled()
  await button(page, 'Close').click()
  await page.reload()
  await expect(page.locator('.sentence p')).toHaveText('How can we make that clearer?')
  await button(page, 'Remove lesson').click()
  await button(page, 'Remove').click()
  await expect(button(page, 'Start lesson')).toBeVisible()
  await button(page, 'Back to studio').click()
  await expect(page.locator('.library button')).toHaveCount(2)
  expect(sent).toEqual([{ id: lesson }])
})

test('Daily Practice can cancel imports, retain the playlist on errors and return to the studio', async ({
  page,
  request,
}) => {
  await fixture(page, request)
  await page.route('**/api/playlists?module=daily', (route) =>
    route.fulfill({ status: 502, json: { detail: 'Playlist unavailable' } }),
  )
  await page.route('**/api/playlists/lesson', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 600))
    await route.abort()
  })
  await page.goto('/#daily')
  await button(page, 'Refresh playlist').click()
  await expect(page.getByRole('alert')).toHaveText('Playlist unavailable')
  await expect(page.locator('.dailyRow')).toHaveCount(21)
  await button(page, 'Start lesson').click()
  await button(page, 'Cancel').click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await button(page, 'Back to studio').click()
  await expect(page.locator('.library button')).toHaveCount(2)
})

test('Home continues each mode independently including pre-registry lessons and saved playback', async ({
  page,
  request,
}) => {
  const { sent } = await fixture(page, request)
  await page.goto('/')
  await button(page, 'Open studio').click()
  await button(page, 'Next sentence').click()
  await page.getByLabel('Speaking speed').selectOption('0.9')
  await button(page, 'Home').click()
  await button(page.getByRole('article', { name: 'Daily Practice' }), 'Browse lessons').click()
  await page.getByLabel('Find a lesson').fill('Workout')
  await button(page, 'Start lesson').click()
  await expect(page).toHaveURL(new RegExp('#daily/' + lesson + '$'))
  await button(page, 'Next exercise').click()
  await page.getByLabel('Speaking speed').selectOption('0.8')
  await expect(button(page, 'Play sentence')).toBeEnabled()
  await page.getByLabel('Sentence position').fill('0.6')
  await button(page, 'Review mistakes').click()
  await button(page, 'Add to favorites').click()
  await button(page, 'Home').click()
  const daily = page.getByRole('article', { name: 'Daily Practice' })
  const studio = page.getByRole('article', { name: 'Shadowing Studio' })
  await expect(daily).toContainText('Lesson 02')
  await expect(daily).toContainText('Exercise 2 of 2 · 0 practiced')
  await expect(studio).toContainText('Sentence 2 of 80 · 0 practiced')
  await page.evaluate(() => {
    const key = 'speaking-coach.practice.v1'
    const data = JSON.parse(localStorage.getItem(key))
    delete data.sessions.at(-1).original.course.moduleId
    localStorage.setItem(key, JSON.stringify(data))
  })
  await page.reload()
  await button(daily, 'Continue').click()
  await expect(page.locator('.sentence p')).toHaveText(second)
  await expect(button(page, 'Resume sentence')).toBeEnabled()
  await expect(page.getByLabel('Speaking speed')).toHaveValue('0.8')
  await expect(button(page, 'Review mistakes')).toHaveAttribute('aria-pressed', 'true')
  await button(page, 'Home').click()
  await button(studio, 'Continue').click()
  await expect(page.getByLabel('Speaking speed')).toHaveValue('0.9')
  await expect(page.locator('.sentenceLabel')).toContainText('Sentence 2 of 80')
  await button(page, 'Daily Practice').click()
  await expect(button(page, 'Resume sentence')).toBeEnabled()
  expect(Number(await page.getByLabel('Sentence position').inputValue())).toBeCloseTo(0.6, 2)
  await button(page, 'Home').click()
  await button(daily, 'All lessons').click()
  await expect(page.getByLabel('Find a lesson')).toHaveValue('Workout')
  expect(sent).toEqual([{ id: lesson }])
})

test("Claire's guided course and the combined English Podcast resume separately", async ({
  page,
  request,
}) => {
  const { sent } = await fixture(page, request)
  const claire = "Claire's Shadowing Practice"
  const podcasts = 'English Podcast'
  const card = (name) => page.getByRole('article', { name, exact: true })
  const rows = page.locator('.dailyRow')
  await page.goto('/')
  await expect(card(claire)).toContainText('26 lessons')
  await expect(card(podcasts)).toContainText('9 lessons')
  await button(card(claire), 'Browse lessons').click()
  await expect(page).toHaveURL(/#claire$/)
  await expect(rows).toHaveCount(26)
  await button(page, 'Help for ' + claire).click()
  await expect(page.getByRole('dialog')).toContainText('repeated phrases')
  await page.keyboard.press('Escape')
  await button(page, 'Start lesson').click()
  await expect(page).toHaveURL(/#claire\/rWgzINPEq_0$/)
  await expect(page.locator('.lessonTools')).toBeVisible()
  await button(page, 'Next exercise').click()
  await page.getByLabel('Speaking speed').selectOption('0.8')
  await expect(button(page, 'Play sentence')).toBeEnabled()
  await page.getByLabel('Sentence position').fill('0.5')
  await button(page, podcasts).click()
  await expect(rows).toHaveCount(9)
  await expect(page.locator('.dailyIntro a')).toHaveText(['English Podcast', 'How To…'])
  await expect(page.locator('.dailyIntro a').first()).toHaveAttribute('href', /list=PLbBGtioDdd3U$/)
  await expect(page.locator('.dailyIntro a').last()).toHaveAttribute('href', /list=PLUAaYG4y3cyw$/)
  await expect(rows.first()).toContainText('Learning Languages')
  await expect(rows.nth(5)).toContainText('When You’re Busy')
  await page.route('**/api/playlists?module=podcasts', (route) =>
    route.fulfill({ status: 502, json: { detail: 'Could not refresh' } }),
  )
  await button(page, 'Refresh playlists').click()
  await expect(page.getByRole('alert')).toContainText('Could not refresh')
  await expect(rows).toHaveCount(9)
  await button(page, 'Start lesson').click()
  await expect(page).toHaveURL(/#podcasts\/797i57sGhEY$/)
  await expect(page.locator('.lessonTools')).toHaveCount(0)
  await expect(page.locator('.dailySidebar li')).toHaveCount(3)
  await button(page, 'Next sentence').click()
  await expect(page.locator('.sentence p')).toHaveText(first)
  await button(page, 'All lessons').click()
  await page.getByLabel('Find a lesson').fill('busy')
  await expect(rows).toHaveCount(1)
  await button(rows, 'Start').click()
  await expect(page).toHaveURL(/#podcasts\/kMith574X74$/)
  await button(page, 'Next sentence').click()
  await button(page, 'Next sentence').click()
  await expect(page.locator('.sentence p')).toHaveText(second)
  await page.getByLabel('Speaking speed').selectOption('0.9')
  await button(page, 'Home').click()
  await page.reload()
  await expect(card(claire)).toContainText('Exercise 2 of 2')
  await expect(card(podcasts)).toContainText('Sentence 3 of 3')
  await button(card(claire), 'Continue').click()
  await expect(button(page, 'Resume sentence')).toBeEnabled()
  await expect(page.getByLabel('Speaking speed')).toHaveValue('0.8')
  expect(Number(await page.getByLabel('Sentence position').inputValue())).toBeCloseTo(0.5, 2)
  await button(page, 'Home').click()
  await button(card(podcasts), 'Continue').click()
  await expect(page).toHaveURL(/#podcasts\/kMith574X74$/)
  await expect(page.getByLabel('Speaking speed')).toHaveValue('0.9')
  await expect(page.locator('.sentenceLabel')).toContainText('Sentence 3 of 3')
  await button(page, 'All lessons').click()
  await page.getByLabel('Find a lesson').clear()
  await button(rows.first(), 'Resume').click()
  await expect(page.locator('.sentenceLabel')).toContainText('Sentence 2 of 3')
  await button(page, 'Shadowing Studio').click()
  await expect(page.locator('.library button')).toHaveCount(2)
  expect(sent).toEqual([{ id: 'rWgzINPEq_0' }, { id: '797i57sGhEY' }, { id: 'kMith574X74' }])
})
