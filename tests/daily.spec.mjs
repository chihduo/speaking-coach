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

async function lessonSync(page, onSave) {
  let version = 0
  let data
  await page.route('**/api/sync**', (route) => {
    const req = route.request()
    if (req.method() === 'POST') {
      data = req.postDataJSON().data
      const restored = onSave?.(data.practice)
      return route.fulfill({ json: { version: ++version, restored } })
    }
    const since = Number(new URL(req.url()).searchParams.get('since'))
    return since === version
      ? route.fulfill({ status: 204 })
      : route.fulfill({ json: { version, data } })
  })
  return {
    get version() {
      return version
    },
    get data() {
      return data
    },
    async refresh(trigger = () => page.evaluate(() => window.dispatchEvent(new Event('focus')))) {
      version++
      await trigger()
    },
  }
}

test('a background update without lesson preferences keeps the chosen volumes', async ({
  page,
  request,
}) => {
  await page.clock.install()
  const { takes } = await fixture(page, request, { sync: 'volume-test' })
  const server = await lessonSync(page)
  await page.goto('/#daily')
  await button(page, 'Start lesson').click()
  await expect(button(page, 'Play sentence')).toBeEnabled()
  await page.locator('input[type=file]').setInputFiles({
    name: 'take.wav',
    mimeType: 'audio/wav',
    buffer: takes[0],
  })
  const mine = page.getByLabel('My volume')
  const video = page.getByLabel('Video volume')
  await mine.selectOption('300')
  await video.selectOption('200')
  await page.locator('.syncButton').click()
  await button(page, 'Turn on sync').click()
  await expect(page.locator('.syncButton')).toHaveText('Saved')
  const lesson = () => server.data.practice.sessions.find((s) => s.original?.course)
  expect(lesson().daily).toMatchObject({ takeVolume: 300, videoVolume: 200 })

  // A device with no per-lesson preferences saves an unrelated bookmark.
  delete lesson().daily
  server.data.practice.sessions[0].favorites = [[0, Date.now()]]
  const poll = () => page.clock.fastForward(15000)
  await server.refresh(poll)
  await expect(button(page, 'My favorites (1)')).toBeVisible()
  await expect(mine).toHaveValue('300')
  await expect(video).toHaveValue('200')
  expect(lesson().daily).toMatchObject({ takeVolume: 300, videoVolume: 200 })
  const repaired = server.version
  for (let i = 0; i < 2; i++) {
    const checked = page.waitForResponse(
      (r) => r.url().includes('/api/sync?') && r.status() === 204,
    )
    await poll()
    await checked
  }
  expect(server.version).toBe(repaired)
  await page.reload()
  await expect(mine).toHaveValue('300')
  await expect(video).toHaveValue('200')

  // Explicit volume choices, including going back to 100%, still sync.
  delete lesson().daily.videoVolume
  lesson().daily.takeVolume = 100
  await server.refresh()
  await expect(mine).toHaveValue('100')
  await expect(video).toHaveValue('200')
})

test('Daily Practice keeps explicit volume choices through incomplete and default browser saves', async ({
  page,
  request,
}) => {
  const { takes } = await fixture(page, request, { sync: 'shared-lesson' })
  let restoreVideo = false
  const server = await lessonSync(page, (practice) => {
    if (!restoreVideo) return
    const row = practice.sessions.find((s) => s.original?.course)
    row.daily.videoVolume = 200
    row.daily.videoVolumeRevision++
    return { [row.id]: row.daily }
  })
  await page.goto('/#daily')
  await button(page, 'Start lesson').click()
  await expect(button(page, 'Play sentence')).toBeEnabled()
  await page.locator('input[type=file]').setInputFiles({
    name: 'take.wav',
    mimeType: 'audio/wav',
    buffer: takes[0],
  })
  const mine = page.getByLabel('My volume')
  const video = page.getByLabel('Video volume')
  await expect(mine).toBeEnabled()
  const sync = page.locator('.syncButton')
  await sync.click()
  await button(page, 'Turn on sync').click()
  await expect(sync).toHaveText('Saved')
  await mine.selectOption('300')
  await video.selectOption('400')
  await expect(sync).toHaveText('Saved')
  const current = () => server.data.practice.sessions.find((s) => s.original?.course)
  expect(current().daily).toMatchObject({ takeVolume: 300, videoVolume: 400 })

  // Another tab can update both shared storage and the host before this
  // one wakes up. A later save can recreate the missing block with defaults.
  const other = await page.context().newPage()
  await other.goto('/mark.svg')
  for (const defaults of [false, true]) {
    const previous = server.version
    if (defaults)
      current().daily = {
        opened: Date.now(),
        speed: 1,
        takeVolume: 100,
        videoVolume: 100,
        showWords: true,
      }
    else delete current().daily
    const index = defaults ? 0 : 1
    server.data.practice.sessions[0].index = index
    await server.refresh(() =>
      other.evaluate((data) => {
        localStorage.setItem('speaking-coach.practice.v1', JSON.stringify(data))
      }, server.data.practice),
    )
    await expect.poll(() => server.version).toBeGreaterThan(previous + 1)
    expect(current().daily).toMatchObject({ takeVolume: 300, videoVolume: 400 })
    expect(server.data.practice.sessions[0].index).toBe(index)
    await expect(mine).toHaveValue('300')
    await expect(video).toHaveValue('400')
    await page.reload()
    await expect(mine).toHaveValue('300')
    await expect(video).toHaveValue('400')
  }
  await mine.selectOption('100')
  await expect(sync).toHaveText('Saved')
  expect(current().daily).toMatchObject({ takeVolume: 100, videoVolume: 400 })
  await other.close()

  // A progress-only upload can be the first time a browser learns about
  // a newer volume that the host retained for it.
  restoreVideo = true
  await page.getByLabel('Sentence position').fill('0.6')
  await expect(video).toHaveValue('200')
  restoreVideo = false
  await expect(sync).toHaveText('Saved')
  await page.reload()
  await expect(mine).toHaveValue('100')
  await expect(video).toHaveValue('200')
})

test('an older tab saving settings keeps a new podcast open and the latest retry intact', async ({
  page,
  request,
}) => {
  const { takes } = await fixture(page, request, { sync: 'podcast-tabs' })
  const server = await lessonSync(page)
  await page.goto('/#daily')
  await button(page, 'Start lesson').click()
  await expect(button(page, 'Play sentence')).toBeEnabled()
  const record = async () => {
    await page.locator('input[type=file]').setInputFiles({
      name: 'take.wav',
      mimeType: 'audio/wav',
      buffer: takes[0],
    })
    await expect(page.getByLabel('My volume')).toBeEnabled()
  }
  await record()
  await page.locator('.syncButton').click()
  await button(page, 'Turn on sync').click()
  await expect(page.locator('.syncButton')).toHaveText('Saved')
  const other = await page.context().newPage()
  await other.goto('/#studio')
  await button(other, 'Settings').click()
  await other.getByLabel('My recording volume').selectOption('200')
  await record()
  const attempt = (practice) =>
    practice.sessions.find((s) => s.original?.youtube?.id === lesson).history[0][1]
  await expect.poll(() => attempt(server.data.practice).attempt).toBe(2)
  const latest = attempt(server.data.practice).archiveId
  await page.goto('/#podcasts')
  await page.getByLabel('Find a lesson').fill('busy')
  await button(page, 'Start').click()
  await expect(page).toHaveURL(/#podcasts\/kMith574X74$/)
  await expect(button(page, 'Play sentence')).toBeEnabled()
  await button(other, 'Save settings').click()
  await expect.poll(() => server.data.practice.takeVolume).toBe(200)
  await expect(page).toHaveURL(/#podcasts\/kMith574X74$/)
  expect(attempt(server.data.practice).archiveId).toBe(latest)
  await page.reload()
  await expect(button(page, 'Play sentence')).toBeEnabled()
  await expect(page).toHaveURL(/#podcasts\/kMith574X74$/)
  await other.close()
})

test('a podcast link waits for the server before falling back to the list', async ({
  page,
  request,
}) => {
  await fixture(page, request, { sync: 'restoring' })
  const server = await lessonSync(page)
  await page.goto('/#podcasts')
  await page.locator('.syncButton').click()
  await button(page, 'Turn on sync').click()
  await expect(page.locator('.syncButton')).toHaveText('Saved')
  await page.goto('/mark.svg')
  const id = 'kMith574X74'
  const practice = server.data.practice
  practice.sessions.push({
    id: 'original-restored',
    index: 0,
    history: [],
    title: 'Restored podcast',
    lines: [first],
    original: {
      youtube: { id, source: 'Whisper' },
      duration: 4,
      video: true,
      ranges: [[0, 4]],
      course: {
        moduleId: 'podcasts',
        chapters: [{ title: 'Intro', start: 0 }],
        exercises: [{ chapter: 0, group: 'Intro', examples: [] }],
      },
    },
  })
  await page.route('**/api/sync/files/words-original-restored', (r) => r.fulfill({ json: [] }))
  await server.refresh(() => page.goto('/#podcasts/' + id))
  await expect(page.locator('.sentence p')).toHaveText(first)
  await expect(page).toHaveURL(/#podcasts\/kMith574X74$/)
  await page.goto('/mark.svg')
  await page.goto('/#podcasts/never-saved')
  await expect(page).toHaveURL(/#podcasts$/)
})

test('a Favorites review keeps incoming volume changes when advancing offline', async ({
  page,
  request,
}) => {
  await fixture(page, request, { sync: 'review-test' })
  const server = await lessonSync(page)
  await page.goto('/#daily')
  await button(page, 'Start lesson').click()
  await button(page, 'Add to favorites').click()
  await button(page, 'Next exercise').click()
  await button(page, 'Add to favorites').click()
  await page.locator('.favoritesNav').click()
  await button(page, 'Practice all').click()
  const sync = page.locator('.syncButton')
  await sync.click()
  await button(page, 'Turn on sync').click()
  await expect(sync).toHaveText('Saved')
  await sync.click()
  await button(page, 'Pause sync').click()
  await button(page, 'Next favorite').click()
  await page.getByLabel('Video volume').selectOption('200')
  server.data.practice.review.takeVolume = 300
  await server.refresh()
  await sync.click()
  await button(page, 'Resume sync').click()
  await expect(sync).toHaveText('Saved')
  expect(server.data.practice.review).toMatchObject({
    cursor: 1,
    videoVolume: 200,
    takeVolume: 300,
  })
  await button(page, 'Settings').click()
  await expect(page.getByLabel('My recording volume')).toHaveValue('300')
  await button(page, 'Cancel').click()
  await expect(page.getByLabel('Video volume')).toHaveValue('200')
})

test('Lesson 02 stays open through sync after Continue and Resume', async ({ page, request }) => {
  const { sent } = await fixture(page, request, { sync: 'daily-test' })
  const server = await lessonSync(page)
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
  const { refresh } = server
  async function reopen(action, volume) {
    const previous = server.version
    await button(page, action).click()
    await expect(page.locator('.sentence p')).toHaveText(second)
    await expect.poll(() => server.version).toBeGreaterThan(previous)
    await expect(page.locator('.syncButton')).toHaveText('Saved')
    await button(page, 'Review mistakes').click()
    const search = page.getByLabel('Find an exercise')
    await search.fill('phrase')
    await search.focus()
    await page.evaluate(() => {
      window.lessonVideo = document.querySelector('video')
      window.lessonInput = document.activeElement
    })
    server.data.practice.sessions.find((s) => s.original?.course).daily.videoVolume = volume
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
  const { data } = server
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
  const beforePractice = server.version
  await button(page, 'Previous exercise').click()
  await expect.poll(() => server.version).toBeGreaterThan(beforePractice)
  await expect(page.locator('.syncButton')).toHaveText('Saved')
  expect((await state(page)).sessions.find((s) => s.id === here.id).daily.opened).toBeGreaterThan(
    other.daily.opened,
  )
  server.data.practice.sessions = server.data.practice.sessions.filter((s) => !s.original?.course)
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

test('Full transcript removes one repeated line independently of a manually added exercise', async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 360, height: 780 })
  await fixture(page, request, { sync: 'lesson-removal' })
  const server = await lessonSync(page)
  await page.goto('/#daily')
  await button(page, 'Start lesson').click()
  await button(page, 'Full transcript').click()
  const dialog = page.getByRole('dialog')
  const rows = dialog.locator('.lessonTranscript .row')
  await expect(rows.locator('span')).toHaveText([first, first, second])
  const repeated = rows.nth(1)
  const stamp = await repeated.locator('.transcriptPreview').textContent()
  await page.getByLabel('Search transcript').fill('learned')
  await repeated.locator('[title="Remove from transcript"]').click()
  await expect(rows).toHaveCount(1)
  await expect(rows.locator('.transcriptPreview')).not.toHaveText(stamp)
  await rows.locator('[title="Add as exercise"]').click()
  const manual = 'A new exercise for later.'
  await page.getByLabel('Exercise text').fill(manual)
  await button(page, 'Add exercise').click()
  await expect(page.locator('.sentence p')).toHaveText(manual)
  const sidebar = page.locator('.dailySidebar')
  await expect(sidebar.locator('li button')).toHaveCount(3)
  await expect(sidebar.locator('.lucide-trash-2')).toHaveCount(0)
  await button(sidebar, 'Full transcript').click()
  await button(dialog, 'Exercises').click()
  await button(dialog, 'Remove exercise 3').click()
  await button(dialog, 'Close').click()
  await expect(page.locator('.sentence p')).toHaveText(second)
  await expect(sidebar.locator('li')).toHaveCount(2)
  await page.locator('.syncButton').click()
  await button(page, 'Turn on sync').click()
  await expect(page.locator('.syncButton')).toHaveText('Saved')
  const course = server.data.practice.sessions.find((s) => s.original?.course).original.course
  expect(course.removedTranscript).toEqual([1])
  expect(course.exercises[2].removed).toBe(true)
  await page.reload()
  await button(page, 'Full transcript').click()
  await expect(rows.locator('span')).toHaveText([first, second])
  await button(dialog, 'Removed (2)').click()
  await expect(rows.nth(1)).toContainText(manual)
  await button(dialog, 'Restore to transcript at ' + stamp).click()
  await dialog.locator('[title="Restore exercise"]').click()
  await expect(dialog).toContainText('No removed items')
  await button(dialog, 'Transcript').click()
  await expect(rows.locator('span')).toHaveText([first, first, second])
  await button(dialog, 'Close').click()
  await button(page, 'Next exercise').click()
  await expect(page.locator('.sentence p')).toHaveText(manual)
})

test('removing the current exercise preserves its take and bookmarks and recalculates progress', async ({
  page,
  request,
}) => {
  const { takes } = await fixture(page, request)
  await page.goto('/#daily')
  await button(page, 'Start lesson').click()
  await expect(button(page, 'Play sentence')).toBeEnabled()
  await page
    .locator('input[type=file]')
    .setInputFiles({ name: 'take.wav', mimeType: 'audio/wav', buffer: takes[0] })
  await expect(page.locator('.scorecard')).toBeVisible({ timeout: 15000 })
  await button(page, 'Add to favorites').click()
  await button(page, 'Save word').click()
  const session = async () => (await state(page)).sessions.find((s) => s.original?.course)
  const saved = await session()
  await button(page, 'Full transcript').click()
  const dialog = page.getByRole('dialog')
  await button(dialog, 'Exercises').click()
  await button(dialog, 'Remove exercise 1').click()
  await expect(button(dialog, 'Remove exercise 1')).toBeDisabled()
  await expect(dialog).toContainText('Keep one exercise')
  await button(dialog, 'Close').click()
  const sidebar = page.locator('.dailySidebar')
  await expect(sidebar.getByRole('button', { name: /^Remove exercise/ })).toHaveCount(0)
  await expect(sidebar).toContainText('0 of 1 practiced')
  await expect(page.locator('.sentence p')).toHaveText(second)
  await button(page, 'Home').click()
  const card = page.locator('.modeCard').filter({ hasText: 'Daily Practice' })
  await expect(card).toContainText('Exercise 1 of 1 · 0 practiced')
  await page.reload()
  await button(card, 'Continue').click()
  await expect(page.locator('.sentence p')).toHaveText(second)
  expect(await session()).toMatchObject({
    history: saved.history,
    favorites: saved.favorites,
    wordFavorites: saved.wordFavorites,
  })
  await button(page, 'Full transcript').click()
  await expect(dialog.locator('.lessonTranscript .row')).toHaveCount(3)
  await button(dialog, 'Removed (1)').click()
  await dialog.locator('[title="Restore exercise"]').click()
  await button(dialog, 'Close').click()
  await expect(sidebar).toContainText('1 of 2 practiced')
  await button(page, 'Previous exercise').click()
  await expect(page.locator('.sentence p')).toHaveText(first)
  await expect(button(page, 'Replay my recording')).toBeEnabled()
})

test('podcasts retain transcript lines when a sentence is removed from practice', async ({
  page,
  request,
}) => {
  await fixture(page, request)
  await page.goto('/#podcasts')
  await button(page, 'Start lesson').click()
  const sidebar = page.locator('.dailySidebar')
  await expect(button(page, 'Play sentence')).toBeEnabled()
  await page.getByLabel('Sentence position').fill('0.5')
  await expect(sidebar.locator('li button')).toHaveCount(3)
  await expect(sidebar.locator('.lucide-trash-2')).toHaveCount(0)
  await button(sidebar, 'Full transcript').click()
  const dialog = page.getByRole('dialog')
  await button(dialog, 'Practice').click()
  await button(dialog, 'Remove sentence from practice 2').click()
  await button(dialog, 'Close').click()
  await expect(button(page, 'Resume sentence')).toBeEnabled()
  expect(Number(await page.getByLabel('Sentence position').inputValue())).toBeCloseTo(0.5, 2)
  await button(page, 'Next sentence').click()
  await expect(page.locator('.sentence p')).toHaveText(second)
  await button(page, 'Full transcript').click()
  const rows = dialog.locator('.lessonTranscript .row')
  await expect(rows.locator('span')).toHaveText([first, first, second])
  await rows.last().locator('[title="Remove from transcript"]').click()
  await page.reload()
  await expect(page.locator('.sentenceLabel')).toContainText('Sentence 2 of 2')
  await expect(page.locator('.sentence p')).toHaveText(second)
  await button(page, 'Full transcript').click()
  await expect(rows.locator('span')).toHaveText([first, first])
  await button(dialog, 'Removed (2)').click()
  await dialog.locator('[title="Restore to practice"]').click()
  await button(dialog, 'Close').click()
  await expect(page.locator('.sentenceLabel')).toContainText('Sentence 3 of 3')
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
  const claire = "Claire's Lessons"
  const podcasts = 'English Podcast'
  const card = (name) => page.getByRole('article', { name, exact: true })
  const rows = page.locator('.dailyRow')
  await page.goto('/')
  await expect(card(claire)).toContainText('26 lessons')
  await expect(card(podcasts)).toContainText('9 lessons')
  await button(card(claire), 'Browse lessons').click()
  await expect(page).toHaveURL(/#claire$/)
  await expect(button(page, claire)).toHaveAttribute('aria-current', 'page')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(claire)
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
