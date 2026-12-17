import { test, expect } from '@playwright/test'
import { execFileSync } from 'node:child_process'

const button = (page, name) => page.getByRole('button', { name, exact: true })
const lines = [
  'Think about the last time you learned something new.',
  'How can we make this explanation easier to follow?',
]

async function samples(request) {
  const takes = []
  for (const text of lines) {
    const res = await request.post('/api/reference', {
      data: { voice: 'am_michael', speed: 1, text },
    })
    expect(res.ok()).toBeTruthy()
    takes.push(Buffer.from((await res.json()).audio, 'base64'))
  }
  const rate = takes[0].readUInt32LE(24)
  const pcm = Buffer.concat(
    takes.flatMap((take) => [Buffer.alloc(rate / 2), take.subarray(44), Buffer.alloc(rate / 2)]),
  )
  const wav = Buffer.concat([takes[0].subarray(0, 44), pcm])
  wav.writeUInt32LE(wav.length - 8, 4)
  wav.writeUInt32LE(pcm.length, 40)
  // Synthetic picture with no external media dependency.
  const movie = execFileSync(
    'ffmpeg',
    [
      '-loglevel',
      'error',
      '-f',
      'wav',
      '-i',
      'pipe:0',
      '-f',
      'lavfi',
      '-i',
      'testsrc2=duration=10:size=240x150:rate=25',
      '-c:v',
      'libx264',
      '-threads',
      '2',
      '-g',
      '10',
      '-c:a',
      'aac',
      '-shortest',
      '-movflags',
      'frag_keyframe+empty_moov',
      '-f',
      'mp4',
      'pipe:1',
    ],
    { input: wav },
  )
  return { takes, wav, movie }
}

async function importFile(page, file) {
  await page.goto('/')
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
  await expect(button(page, 'Listen')).toBeEnabled()
  const video = page.locator('video')
  await expect(video).toHaveJSProperty('muted', true)
  await button(page, 'Next sentence').click()
  await expect(button(page, 'Listen')).toBeEnabled()
  await expect.poll(() => video.evaluate((el) => el.currentTime)).toBeCloseTo(start, 1)
  await page.getByLabel('Speaking speed').selectOption('0.8')
  await button(page, 'Listen').click()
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
  await page
    .locator('input[type=file]')
    .setInputFiles({ name: 'take.wav', mimeType: 'audio/wav', buffer: takes[1] })
  await expect(page.locator('.scorecard')).toBeVisible()
  await expect(page.locator('.passageWord:enabled').first()).toBeVisible()
  await button(page, 'Play together').click()
  await expect(video).toHaveJSProperty('paused', false)
  await page.locator('.passageWord:enabled').last().click()
  await expect(page.getByLabel('Playback source')).toHaveValue('word')
  await expect.poll(() => video.evaluate((el) => el.currentTime)).toBeGreaterThan(start + 1)
  await expect(video).toHaveJSProperty('muted', true)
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
  await expect.poll(() => video.evaluate((el) => el.currentTime)).toBeCloseTo(start, 1)
  await button(page, 'Clear history for Talk').click()
  await button(page, 'Clear history').click()
  await expect(button(page, 'Replay my recording')).toHaveCount(0)
  await expect(video).toBeVisible()
  await expect(button(page, 'Listen')).toBeEnabled()
  await button(page, 'Edit').click()
  await button(page, 'Remove import').click()
  await button(page, 'Remove').click()
  await expect(video).toHaveCount(0)
  await expect(page.getByLabel('AI voice')).toBeVisible()
  await page.reload()
  await expect(button(page, 'Talk')).toHaveCount(0)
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
  await expect(button(page, 'Listen')).toBeEnabled()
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
    const words =
      call++ === 0
        ? [{ text: 'Think', start: duration - 1, end: duration }]
        : [
            { text: 'again.', start: 0, end: 1 },
            { text: 'Take a moment', start: 1.1, end: 3 },
            { text: 'Listen', start: 4.5, end: 6 },
          ]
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
  await expect(button(page, 'Listen')).toBeEnabled()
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
