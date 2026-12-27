import { test, expect } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { samples, observePeaks } from './samples.mjs'

const button = (page, name) => page.getByRole('button', { name, exact: true })
async function importFile(page, file) {
  await page.goto('/#studio')
  await button(page, 'Original audio').click()
  await page.getByLabel('Choose audio or video').setInputFiles(file)
}

test('Whisper imports a movie and keeps silent video in sync through practice, speed and reload', async ({
  page,
  request,
}) => {
  const { takes, movie } = await samples(request)
  const posted = []
  page.on('request', (r) => {
    if (r.method() === 'POST') posted.push([new URL(r.url()).pathname, r.postDataJSON()])
  })
  await importFile(page, { name: 'Talk.mp4', mimeType: 'video/mp4', buffer: movie })
  await button(page, 'Transcribe').click()
  const rows = page.locator('.transcriptLine')
  await expect(rows).toHaveCount(2, { timeout: 15000 })
  await expect(rows.first().locator('textarea')).toHaveValue(/Think about the last time/i)
  await expect(rows.last().locator('textarea')).toHaveValue(/easier to follow/i)
  const start = Number(await page.getByLabel('Start of sentence 2').inputValue())
  expect(start).toBeGreaterThan(2)
  await button(page, 'Preview sentence 2').click()
  await button(page, 'Stop preview 2').click()
  await button(page, 'Start practice').click()
  await expect(page.getByLabel('AI voice')).toHaveCount(0)
  await expect(button(page, 'Play sentence')).toBeEnabled()
  const video = page.locator('video')
  await expect(video).toHaveJSProperty('muted', true)
  await button(page, 'Next sentence').click()
  await expect(button(page, 'Play sentence')).toBeEnabled()
  await expect.poll(() => video.evaluate((el) => el.currentTime)).toBeCloseTo(start, 1)
  await page.getByLabel('Speaking speed').selectOption('0.8')
  const listen = button(page, 'Listen')
  await expect(page.locator('.controls .transport button')).toHaveText(['Listen', 'Record'])
  await expect(listen).toBeEnabled()
  await expect(listen).toHaveCSS('background-color', 'rgb(255, 255, 255)')
  await listen.click()
  await expect(button(page, 'Pause sentence')).toBeVisible()
  await expect.poll(() => video.evaluate((el) => el.currentTime)).toBeGreaterThan(start + 0.25)
  expect(await video.evaluate((el) => el.playbackRate)).toBeCloseTo(0.8, 1)
  await button(page, 'Pause').click()
  await expect(video).toHaveJSProperty('paused', true)
  const seek = page.getByLabel('Playback position')
  const length = Number(await seek.getAttribute('max'))
  const end = JSON.parse(
    await page.evaluate(() => localStorage.getItem('speaking-coach.practice.v1')),
  ).sessions.at(-1).original.ranges[1][1]
  const at = Number(await seek.inputValue())
  expect(
    Math.abs(
      (await video.evaluate((el) => el.currentTime)) - start - (at * (end - start)) / length,
    ),
  ).toBeLessThan(0.1)
  await seek.press('End')
  await expect.poll(() => video.evaluate((el) => el.currentTime)).toBeCloseTo(end, 1)
  await button(page, 'Replay').click()
  await expect.poll(() => video.evaluate((el) => el.currentTime)).toBeLessThan(start + 1)
  await button(page, 'Pause sentence').click()
  const position = page.getByLabel('Sentence position')
  await position.fill('0.8')
  await page
    .locator('input[type=file]')
    .setInputFiles({ name: 'take.wav', mimeType: 'audio/wav', buffer: takes[1] })
  await expect(page.locator('.scorecard')).toBeVisible()
  await expect(listen).toHaveCount(0)
  await expect(page.locator('.passageWord:enabled').first()).toBeVisible()
  await button(page, 'Replay my recording').click()
  await expect(video).toHaveJSProperty('paused', false)
  const recording = page.getByRole('group', { name: 'Recording playback' })
  const recordedButton = button(recording, 'Recorded')
  const reference = button(recording, 'Reference')
  await recordedButton.click()
  await expect(video).toHaveJSProperty('paused', true)
  const recorded = page.getByLabel('Recording position')
  await recorded.fill('1.25')
  await expect(page.getByLabel('Playback position')).toHaveValue('1.25')
  expect(Number(await position.inputValue())).toBeCloseTo(0.8, 3)
  await expect.poll(() => video.evaluate((el) => el.currentTime)).toBeGreaterThan(start + 1)
  await button(page, 'Stop playback').click()
  await expect(recorded).toHaveValue('0')
  await expect.poll(() => video.evaluate((el) => el.currentTime)).toBeCloseTo(start + 0.8, 1)
  await button(page, 'Resume sentence').click()
  await expect.poll(async () => Number(await position.inputValue())).toBeGreaterThan(0.9)
  // Seeking the recording interrupts the video and preserves its current time.
  await recorded.fill('0.4')
  await expect(button(page, 'Resume sentence')).toBeEnabled()
  const savedPosition = Number(await position.inputValue())
  expect(savedPosition).toBeGreaterThan(0.9)
  await recordedButton.click()
  await expect.poll(async () => Number(await recorded.inputValue())).toBeGreaterThan(0.5)
  await reference.click()
  await expect(button(page, 'Pause sentence')).toBeEnabled()
  await expect(video).toHaveJSProperty('paused', false)
  await expect(recordedButton).toHaveAttribute('aria-pressed', 'false')
  const held = Number(await recorded.inputValue())
  expect(held).toBeGreaterThan(0.5)
  await expect
    .poll(async () => Number(await position.inputValue()))
    .toBeGreaterThan(savedPosition + 0.05)
  await reference.click()
  await expect(button(page, 'Resume sentence')).toBeEnabled()
  await expect(video).toHaveJSProperty('paused', true)
  const finalPosition = Number(await position.inputValue())
  await button(page, 'Play together').click()
  await expect(video).toHaveJSProperty('paused', false)
  await page.locator('.passageWord:enabled').last().click()
  await expect(page.getByLabel('Playback source')).toHaveValue('word')
  await expect.poll(() => video.evaluate((el) => el.currentTime)).toBeGreaterThan(start + 1)
  await expect(video).toHaveJSProperty('muted', true)
  expect(Number(await recorded.inputValue())).toBeCloseTo(held, 3)
  expect(Number(await position.inputValue())).toBeCloseTo(finalPosition, 3)
  await expect(button(page, 'Compare word')).toBeVisible()
  await expect
    .poll(() => video.evaluate((el) => el.currentTime))
    .toBeCloseTo(start + finalPosition, 1)
  const original = posted.filter(([url]) => url === '/api/original')
  expect(original.length).toBeGreaterThan(1)
  expect(original.every(([, body]) => body.pcm && body.voice === 'original')).toBe(true)
  expect(
    posted.filter(([url]) => url === '/api/transcribe').map(([, data]) => Object.keys(data)),
  ).toEqual([['pcm']])
  expect(
    posted.some(
      ([url, data]) => url === '/api/reference' && data.text.includes('easier to follow'),
    ),
  ).toBe(false)
  expect(posted.find(([url]) => url === '/api/take')[1].sentence.voice).toBe('original')
  await page.reload()
  await expect(button(page, 'Replay my recording')).toBeEnabled()
  await expect(listen).toHaveCount(0)
  await expect(button(page, 'Resume sentence')).toBeEnabled()
  await expect
    .poll(() => video.evaluate((el) => el.currentTime))
    .toBeCloseTo(start + finalPosition, 1)
  await button(page, 'Clear history for Talk').click()
  await button(page, 'Clear history').click()
  await expect(button(page, 'Replay my recording')).toHaveCount(0)
  await expect(listen).toBeEnabled()
  await expect(video).toBeVisible()
  await expect(button(page, 'Play sentence')).toBeEnabled()
  await button(page, 'Edit').click()
  await button(page, 'Remove import').click()
  await button(page, 'Remove').click()
  await expect(video).toHaveCount(0)
  await expect(page.getByLabel('AI voice')).toBeVisible()
  await page.reload()
  await expect(button(page, 'Talk')).toHaveCount(0)
})

test('Video volume boosts the soundtrack independently and keeps playback running', async ({
  page,
  request,
}) => {
  await observePeaks(page)
  const { wav, movie, takes } = await samples(request)
  // Leave headroom so doubling the soundtrack stays below the peak limiter.
  for (let i = 44; i < wav.length; i += 2) wav.writeInt16LE(Math.round(wav.readInt16LE(i) / 5), i)
  await importFile(page, { name: 'Quiet.wav', mimeType: 'audio/wav', buffer: wav })
  await page.getByLabel('Attach separate video').setInputFiles({
    name: 'Picture.mp4',
    mimeType: 'video/mp4',
    buffer: movie,
  })
  await button(page, 'Transcribe').click()
  await button(page, 'Start practice').click()
  const video = page.getByLabel('Video volume')
  const mine = page.getByLabel('My volume')
  await expect(video).toHaveValue('100')
  await expect(mine).toHaveCount(0)
  await expect(video.locator('option')).toHaveText(['100%', '125%', '150%', '200%', '300%', '400%'])
  const peaks = () => page.evaluate(() => window.peaks)
  async function measure(name) {
    await button(page, name).click()
    await expect(button(page, 'Pause')).toBeVisible()
    await expect(button(page, 'Play')).toBeVisible()
    return (await peaks()).at(-1)
  }
  const original = await measure('Play sentence')
  expect(original).toBeGreaterThan(0)
  await expect(button(page, 'Play sentence')).toBeEnabled()
  await expect(button(page, 'Forward 5 seconds')).toBeDisabled()
  await video.selectOption('200')
  expect(await measure('Play sentence')).toBeCloseTo(2 * original, 4)
  await page.locator('input[type=file]').setInputFiles({
    name: 'take.wav',
    mimeType: 'audio/wav',
    buffer: takes[0],
  })
  await expect(mine).toHaveValue('100')
  const report = await page.locator('.nextTake').innerText()
  const take = await measure('Replay my recording')
  await video.selectOption('100')
  expect(await measure('Replay my recording')).toBeCloseTo(take, 4)
  await mine.selectOption('125')
  await button(page, 'Play together').click()
  await expect(button(page, 'Stop together')).toBeVisible()
  const count = (await peaks()).length
  await video.selectOption('300')
  await expect(button(page, 'Stop together')).toBeVisible()
  expect(await peaks()).toHaveLength(count)
  await expect(page.locator('video')).toHaveJSProperty('muted', true)
  await page.reload()
  await expect(video).toHaveValue('300')
  await expect(mine).toHaveValue('125')
  await expect(page.locator('.nextTake')).toHaveText(report, { useInnerText: true })
  await button(page, 'University classroom').click()
  await expect(video).toHaveCount(0)
})

test('video controls pause, seek and restore the original position across speeds and visits', async ({
  page,
  request,
}) => {
  const { movie } = await samples(request)
  await page.route('**/api/transcribe', (route) =>
    route.fulfill({
      json: {
        words: [
          {
            text: 'Think about the last time you learned something new. How can we make this explanation easier to follow?',
            start: 0,
            end: 6.2,
          },
        ],
      },
    }),
  )
  await importFile(page, { name: 'A long passage.mp4', mimeType: 'video/mp4', buffer: movie })
  await button(page, 'Transcribe').click()
  await button(page, 'Start practice').click()
  const bar = page.getByRole('group', { name: 'Video playback' })
  const slider = bar.getByRole('slider', { name: 'Sentence position' })
  const time = async () => Number(await slider.inputValue())
  const frame = () => page.locator('video').evaluate((video) => video.currentTime)
  await expect(button(bar, 'Play sentence')).toBeEnabled()
  await expect(button(bar, 'Play sentence')).toHaveCSS('background-color', 'rgb(255, 255, 255)')
  await expect(page.locator('.picture + .videoControls + .scene')).toBeVisible()
  await expect(page.locator('.controls')).toContainText('Record')
  const preview = page.locator('.pitchOverview [aria-current] .overviewPlot')
  await expect(preview.locator('path.reference')).toHaveAttribute('d', /^M/)
  await expect(preview.locator('path.take')).toHaveCount(0)
  await expect(button(bar, 'Back 5 seconds')).toBeDisabled()
  await button(bar, 'Play sentence').click()
  await expect.poll(time).toBeGreaterThan(0.15)
  await page.keyboard.press('Space')
  await expect(button(bar, 'Resume sentence')).toBeEnabled()
  await expect(preview.locator('i.reference')).toBeVisible()
  const paused = await time()
  await expect.poll(frame).toBeCloseTo(paused, 1)
  await page.keyboard.press('Space')
  await expect.poll(time).toBeGreaterThan(paused + 0.1)
  await button(bar, 'Pause sentence').click()
  await slider.fill('0.65')
  await button(bar, 'Forward 5 seconds').click()
  expect(await time()).toBeCloseTo(5.65, 2)
  await expect.poll(frame).toBeCloseTo(5.65, 1)
  await button(bar, 'Back 5 seconds').click()
  expect(await time()).toBeCloseTo(0.65, 2)

  // Scrubbing previews the video continuously but saves a single position.
  await page.evaluate(() => {
    window.changes = 0
    window.addEventListener('coach-change', () => window.changes++)
  })
  const box = await slider.boundingBox()
  const move = (fraction) =>
    page.mouse.move(box.x + 8 + (box.width - 16) * fraction, box.y + box.height / 2, { steps: 6 })
  await move(0.1)
  await page.mouse.down()
  await move(0.7)
  expect(await time()).toBeCloseTo(Number(await slider.getAttribute('max')) * 0.7, 1)
  expect(await page.evaluate(() => window.changes)).toBe(0)
  await page.mouse.up()
  await expect.poll(() => page.evaluate(() => window.changes)).toBe(1)
  await expect(page.locator('video')).toHaveJSProperty('paused', true)

  await slider.fill('2.15')
  await page.getByLabel('Speaking speed').selectOption('0.8')
  await expect(button(bar, 'Resume sentence')).toBeEnabled()
  await expect(button(bar, 'Resume sentence')).toHaveCSS('background-color', 'rgb(255, 255, 255)')
  expect(await time()).toBeCloseTo(2.15, 2)
  await expect.poll(frame).toBeCloseTo(2.15, 1)
  // The video clock includes the silent intro. The comparison clock starts
  // at speech. Both must have the same time left, adjusted for speed.
  const comparison = page.getByLabel('Playback position')
  const heard = Number(await comparison.inputValue())
  const remaining = Number(await comparison.getAttribute('max')) - heard
  expect(heard * 0.8).toBeLessThan(2.15 - 0.2)
  expect(remaining * 0.8).toBeCloseTo(Number(await slider.getAttribute('max')) - 2.15, 1)
  await button(bar, 'Back 5 seconds').click()
  expect(await time()).toBe(0)
  await button(bar, 'Forward 5 seconds').click()
  await button(bar, 'Forward 5 seconds').click()
  expect(await time()).toBeCloseTo(Number(await slider.getAttribute('max')), 2)
  await expect(button(bar, 'Play sentence')).toBeEnabled()
  await slider.fill('1.75')
  await button(page, 'University classroom').click()
  await expect(bar).toHaveCount(0)
  await button(page, 'A long passage').click()
  await expect(button(bar, 'Resume sentence')).toBeEnabled()
  await expect.poll(frame).toBeCloseTo(1.75, 1)
  await button(bar, 'Resume sentence').click()
  await expect.poll(time).toBeGreaterThan(2)
  const last = await time()
  await page.reload()
  await expect(button(bar, 'Resume sentence')).toBeEnabled()
  expect(await time()).toBeGreaterThanOrEqual(last - 0.02)
  expect(await time()).toBeLessThan(last + 0.5)
  await expect(page.locator('video')).toHaveJSProperty('paused', true)
  await page.setViewportSize({ width: 320, height: 740 })
  await button(bar, 'Restart sentence').click()
  await expect(button(bar, 'Pause sentence')).toBeEnabled()
  await expect.poll(time).toBeLessThan(1)
  await button(bar, 'Pause sentence').click()
  expect(await bar.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
  await button(page, 'Stop playback').click()
  await page.reload()
  await expect(button(bar, 'Play sentence')).toBeEnabled()
  expect(await time()).toBe(0)
})

test('audio and a separate silent video support timing edits, split, merge and source switching', async ({
  page,
  request,
}) => {
  const { wav, movie } = await samples(request)
  const silent = execFileSync(
    'ffmpeg',
    [
      '-loglevel',
      'error',
      '-i',
      'pipe:0',
      '-an',
      '-c:v',
      'copy',
      '-movflags',
      'frag_keyframe+empty_moov',
      '-f',
      'mp4',
      'pipe:1',
    ],
    { input: movie },
  )
  await page.setViewportSize({ width: 390, height: 840 })
  await importFile(page, { name: 'Lecture.wav', mimeType: 'audio/wav', buffer: wav })
  await page
    .getByLabel('Attach separate video')
    .setInputFiles({ name: 'Silent.mp4', mimeType: 'video/mp4', buffer: silent })
  const recognition = page.waitForResponse((r) => r.url().endsWith('/api/transcribe'))
  await button(page, 'Transcribe').click()
  const { words } = await (await recognition).json()
  const text = page.locator('.transcriptLine textarea')
  await expect(text).toHaveCount(2)
  await text.first().evaluate((el) => el.setSelectionRange(15, 15))
  await button(page, 'Split').first().click()
  await expect(text).toHaveCount(3)
  await expect(text.first()).toHaveValue('Think about the')
  const cut = Number(await page.getByLabel('End of sentence 1').inputValue())
  expect(cut).toBeCloseTo((words[2].end + words[3].start) / 2, 2)
  expect(Number(await page.getByLabel('Start of sentence 2').inputValue())).toBe(cut)
  await button(page, 'Merge next').first().click()
  await expect(text).toHaveCount(2)
  await page.getByLabel('End of sentence 1').fill('4')
  await expect(button(page, 'Start practice')).toBeDisabled()
  await page.getByLabel('End of sentence 1').fill('3')
  await text.first().fill('Think about the last time you learned something new!')
  await button(page, 'Start practice').click()
  await expect(button(page, 'Play sentence')).toBeEnabled()
  await expect(page.locator('video')).toHaveJSProperty('muted', true)
  await expect(page.locator('.sentence p')).toHaveText(/new!$/)
  expect(await page.evaluate(() => document.body.scrollWidth)).toBeLessThanOrEqual(390)
  await button(page, 'University classroom').click()
  await expect(page.locator('video')).toHaveCount(0)
  await expect(page.getByLabel('AI voice')).toBeVisible()
  await button(page, 'Lecture').click()
  await expect(page.locator('video')).toBeVisible()
  await button(page, 'Clear session').click()
  await page.getByRole('dialog').getByRole('button', { name: 'Clear session' }).click()
  await expect(page.locator('video')).toHaveCount(0)
  expect(await page.evaluate(() => localStorage.length)).toBe(0)
})

test('audio only keeps a sentence across recognition chunks and rejects empty speech', async ({
  page,
  request,
}) => {
  const { wav } = await samples(request)
  const long = Buffer.concat([wav.subarray(0, 44), ...Array(6).fill(wav.subarray(44))])
  long.writeUInt32LE(long.length - 8, 4)
  long.writeUInt32LE(long.length - 44, 40)
  const silence = Buffer.alloc(wav.length)
  wav.copy(silence, 0, 0, 44)
  await importFile(page, { name: 'Quiet.wav', mimeType: 'audio/wav', buffer: silence })
  await button(page, 'Transcribe').click()
  await expect(page.getByRole('alert')).toContainText('English speech')
  let call = 0
  await page.route('**/api/transcribe', async (route) => {
    const duration = Buffer.from(route.request().postDataJSON().pcm, 'base64').length / 32000
    // Both passes now include two seconds of context on each side of the seam.
    const seam = call++ === 0 ? duration - 2 : 2
    const words = [
      { text: 'Think', start: seam - 1, end: seam },
      { text: 'again.', start: seam, end: seam + 1 },
    ]
    if (call === 2)
      words.push(
        { text: 'Take a moment', start: 3.1, end: 5 },
        { text: 'Listen', start: 6.5, end: 8 },
      )
    await route.fulfill({ json: { words } })
  })
  await page
    .getByLabel('Choose audio or video')
    .setInputFiles({ name: 'Long.wav', mimeType: 'audio/wav', buffer: long })
  await button(page, 'Transcribe').click()
  await expect(page.locator('.transcriptLine')).toHaveCount(3)
  await expect(page.locator('.transcriptLine textarea').first()).toHaveValue('Think again.')
  expect(call).toBe(2)
  await button(page, 'Start practice').click()
  await expect(button(page, 'Listen')).toBeEnabled()
  await expect(page.locator('video')).toHaveCount(0)
})

test('YouTube imports one ID with timed English captions and opens an existing lesson without fetching it again', async ({
  page,
  request,
}) => {
  const { movie } = await samples(request)
  const video = 'Ab3-cd_Ef01'
  const settings = await (await request.get('/api/settings')).json()
  await page.route('**/api/settings', (route) =>
    route.fulfill({ json: { ...settings, youtube: true } }),
  )
  const sent = []
  let whisper = 0
  page.on('request', (r) => {
    if (r.url().endsWith('/api/transcribe')) whisper++
  })
  await page.route('**/api/youtube', async (route) => {
    sent.push(route.request().postDataJSON())
    const form = new FormData()
    form.set('video', new Blob([movie], { type: 'video/mp4' }), 'clip.mp4')
    form.set(
      'transcript',
      JSON.stringify({
        title: 'My podcast',
        source: 'Auto-generated English captions',
        words: [
          { text: 'Think about', start: 0.25, end: 1.2 },
          { text: 'the last time you learned something new.', start: 1.2, end: 3.15 },
          { text: 'How can we make this explanation easier to follow?', start: 3.15, end: 6.2 },
        ],
      }),
    )
    const response = new Response(form)
    await route.fulfill({
      contentType: response.headers.get('Content-Type'),
      body: Buffer.from(await response.arrayBuffer()),
    })
  })
  await page.goto('/#youtube=' + video)
  const url = page.getByLabel('YouTube link')
  await expect(url).toHaveValue('https://www.youtube.com/watch?v=' + video)
  expect(sent).toEqual([])
  await url.fill('https://invalid.example/watch?v=' + video)
  const submit = button(page, 'Import video')
  await expect(submit).toBeDisabled()
  await url.fill('https://www.youtube.com/watch?v=' + video + '&list=other')
  await submit.click()
  await expect(page.locator('.captionInfo')).toContainText('Auto-generated English captions')
  await expect(page.locator('.transcriptLine')).toHaveCount(2)
  const boundary = Number(await page.getByLabel('Start of sentence 2').inputValue())
  expect(Math.abs(boundary - 3.15)).toBeLessThanOrEqual(0.201)
  expect(Number(await page.getByLabel('End of sentence 1').inputValue())).toBe(boundary)
  await button(page, 'Start practice').click()
  await expect(page.locator('video')).toHaveJSProperty('muted', true)
  await button(page, 'Next sentence').click()
  await expect(button(page, 'Play sentence')).toBeEnabled()
  await page.reload()
  await button(page, 'Original audio').click()
  await button(page, 'YouTube').click()
  await url.fill('https://youtu.be/' + video + '?t=30')
  await button(page, 'Resume practice').click()
  await expect(page.locator('.sentence')).toContainText('Sentence 2 of 2')
  expect(whisper).toBe(0)
  expect(sent).toEqual([{ id: video }])

  await button(page, 'Edit').click()
  await button(page, 'Remove import').click()
  await button(page, 'Remove').click()
  await expect(page.getByLabel('AI voice')).toBeVisible()
  await expect(button(page, 'My podcast')).toHaveCount(0)
  expect(await page.pageErrors()).toEqual([])
})
