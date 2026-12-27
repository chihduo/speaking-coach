import { test, expect, chromium } from '@playwright/test'
import { writeFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { observePeaks } from './samples.mjs'

const button = (page, name) => page.getByRole('button', { name, exact: true })
async function example(request, text = 'Good morning, everyone.') {
  const res = await request.post('/api/reference', {
    data: { text, voice: 'af_bella', speed: 1 },
  })
  expect(res.ok()).toBeTruthy()
  return Buffer.from((await res.json()).audio, 'base64')
}
test('script segmentation, manual corrections, playback and navigation', async ({ page }) => {
  await page.goto('/#studio')
  await button(page, 'New script').click()
  await page.getByLabel('Practice text').fill('Dr. Lee brought $2.50. “Shall we go?”\nCome on in!')
  await button(page, 'Review split').click()
  const editor = page.getByLabel('Practice text')
  expect((await editor.inputValue()).split('\n')).toHaveLength(3)
  await editor.fill('Dr. Lee brought $2.50.\n“Shall we go?” Come on in!')
  await button(page, 'Start practice').click()
  await expect(page.getByText('Sentence 1 of 2')).toBeVisible()
  await button(page, 'Listen').click()
  await expect(button(page, 'Stop')).toBeVisible()
  await page.keyboard.press('ArrowRight')
  await expect(page.getByText('Sentence 2 of 2')).toBeVisible()
  await expect(button(page, 'Next sentence')).toBeDisabled()
  await expect(page.locator('.graph')).toBeVisible()
  await expect(page.locator('.cursor')).toHaveCount(0)
  await page.getByLabel('AI voice').selectOption('bf_emma')
  await page.getByLabel('Speaking speed').selectOption('0.8')
  await expect(page.locator('.graph')).toBeVisible()
  await expect(page.getByLabel('AI voice')).toHaveValue('bf_emma')
})

test('a good take stays available through replay and navigation, then clears on demand', async ({
  page,
  request,
}) => {
  const wav = await example(request)
  const network = []
  await page.route('**/*', (route) => {
    const target = new URL(route.request().url())
    if (target.hostname === '127.0.0.1') return route.continue()
    network.push(target.origin)
    return route.abort()
  })
  await page.goto('/#studio')
  await expect(page.locator('.graph')).toBeVisible()
  await page
    .locator('input[type=file]')
    .setInputFiles({ name: 'take.wav', mimeType: 'audio/wav', buffer: wav })
  await expect(page.getByText('1 of 80 practiced')).toBeVisible()
  await expect(page.locator('.advice strong')).toContainText('close')
  await expect(page.locator('.pronunciation')).toContainText('No clear word to flag')
  await expect(page.locator('.practiceWord[data-focus]')).toHaveCount(0)
  await expect(page.locator('.ipaTable')).toBeVisible()
  await expect(page.locator('.differentSound')).toHaveCount(0)
  await button(page, 'Play endings').click()
  await expect(page.locator('.cursor.take')).toBeVisible()
  await button(page, 'Stop endings').click()
  await page.locator('.stats summary').click()
  await expect(page.getByText('Final pitch change')).toBeVisible()
  await button(page, 'Play both').click()
  await expect(page.locator('.cursor.take')).toBeVisible()
  await button(page, 'Next sentence').click()
  await button(page, 'Previous sentence').click()
  await expect(button(page, 'My take')).toBeEnabled()
  await page.getByLabel('Speaking speed').selectOption('1.2')
  await button(page, 'Cancel').click()
  await expect(page.getByLabel('Speaking speed')).toHaveValue('1')
  await expect(button(page, 'My take')).toBeEnabled()
  await button(page, 'Clear session').click()
  await page.getByRole('dialog').getByRole('button', { name: 'Clear session' }).click()
  await expect(button(page, 'My take')).toHaveCount(0)
  expect(await page.evaluate(() => [localStorage.length, sessionStorage.length])).toEqual([0, 0])
  expect(network).toEqual([])
})

test('denied recording permission recovers and provides a file option', async ({ page }) => {
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = async () => {
      throw new DOMException('test denial', 'NotAllowedError')
    }
  })
  await page.goto('/#studio')
  await button(page, 'Record').click()
  await expect(page.getByRole('status')).toContainText('Allow microphone access')
  await expect(button(page, 'Record')).toBeEnabled()
  await expect(button(page, 'Upload a take')).toBeEnabled()
})

for (const portable of [false, true]) {
  test(
    'record, retry and release the microphone in ' + (portable ? 'downloaded file' : 'localhost'),
    async ({ request, baseURL }, testInfo) => {
      const path = testInfo.outputPath('example.wav')
      await writeFile(path, await example(request))
      const browser = await chromium.launch({
        channel: 'chrome',
        args: [
          '--use-fake-device-for-media-stream',
          '--use-fake-ui-for-media-stream',
          '--use-file-for-fake-audio-capture=' + path,
        ],
      })
      try {
        const page = await browser.newPage()
        let target = baseURL
        if (portable) {
          const file = testInfo.outputPath('studio.html')
          const response = await request.get('/microphone.html')
          expect(response.headers()['content-disposition']).toContain('attachment')
          await writeFile(file, await response.text())
          target = pathToFileURL(file).href
        }
        await page.addInitScript(() => {
          const devices = navigator.mediaDevices
          const get = devices.getUserMedia.bind(devices)
          devices.getUserMedia = async (opts) => {
            window.testStream = await get(opts)
            return window.testStream
          }
        })
        await page.goto(target + '#studio')
        const replay = button(page, 'Replay my recording')
        await expect(replay).toHaveCount(0)
        await button(page, 'Record').click()
        await expect(button(page, 'Stop')).toBeVisible()
        await page.waitForTimeout(1450)
        await button(page, 'Stop').click()
        await expect(page.locator('.advice.hasCue')).toBeVisible()
        await expect(button(page, 'Retry')).toBeEnabled()
        await expect(button(page, 'Listen')).toHaveCount(0)
        await expect(button(page, 'Reference')).toBeEnabled()
        await expect(replay).toHaveText('')
        await expect(replay.locator('svg.lucide-rotate-ccw')).toBeVisible()
        await replay.click()
        await expect(page.getByLabel('Playback source')).toHaveValue('take')
        await button(page, 'Recorded').click()
        await expect(button(page, 'Recorded')).toHaveAttribute('title', 'Resume my recording')
        await button(page, 'Retry').click()
        await expect(button(page, 'Stop')).toBeVisible()
        await expect(replay).toHaveCount(0)
        await expect(page.getByLabel('Recording position')).toHaveCount(0)
        await button(page, 'Discard').click()
        await expect(replay).toBeEnabled()
        await expect(button(page, 'My take')).toBeEnabled()
        expect(await page.evaluate(() => window.testStream.active)).toBe(false)
        if (!portable) {
          await page.reload()
          await expect(replay).toBeEnabled()
          await replay.click()
          await expect(page.getByLabel('Playback source')).toHaveValue('take')
        }
      } finally {
        await browser.close()
      }
    },
  )
}

test('phone layout, help and a long sentence', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 760 })
  await page.goto('/#studio')
  await button(page, 'How to practice').click()
  await page.keyboard.press('Escape')
  await button(page, 'Edit').click()
  await page
    .getByLabel('Practice text')
    .fill(
      'What a beautiful day for a long walk along the river with a few friends from school, a picnic and a book to read while the sun sets over the mountains.',
    )
  await button(page, 'Start practice').click()
  await expect(page.locator('.graph')).toBeVisible()
  expect(await page.evaluate(() => document.body.scrollWidth <= innerWidth)).toBeTruthy()
})

test('section help explains the selected panel and keeps the current practice in place', async ({
  page,
  request,
}) => {
  await page.goto('/#studio')
  await expect(button(page, 'Listen')).toBeEnabled()
  const pitch = button(page, 'Help for Pitch comparison')
  await button(page, 'Listen').click()
  await pitch.click()
  const chartHelp = page.getByRole('dialog', { name: 'Pitch comparison', exact: true })
  await expect(chartHelp).toContainText('Show words')
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('Escape')
  await expect(pitch).toBeFocused()
  await expect(button(page, 'Resume')).toBeEnabled()
  await expect(page.getByText('Sentence 1 of 80')).toBeVisible()

  const file = { name: 'take.wav', mimeType: 'audio/wav', buffer: await example(request) }
  for (const i of [1, 2]) {
    await page.locator('input[type=file]').setInputFiles(file)
    await expect(page.locator('.practiceReport header')).toContainText('Take ' + i)
  }
  await page.getByLabel('Word to practice').selectOption('1')
  await page.setViewportSize({ width: 320, height: 740 })
  const topics = {
    'Shadowing studio': 'repeating',
    'Practice scripts': 'check mark',
    'Pitch overview': 'small chart',
    Pronunciation: 'whole word',
    'Passage IPA': 'International Phonetic Alphabet',
    'Word stress': 'syllable',
    'Practice report': 'take number',
    'Sentence assessment': 'Completeness',
    'For your next take': 'suggestion',
    'Rhythm & stress': 'milliseconds',
    'Score history': 'newest attempt',
    'Pronunciation profile': 'two takes',
    'Timing and pitch details': 'semitones',
  }
  for (const [title, text] of Object.entries(topics)) {
    const opener = button(page, 'Help for ' + title)
    await opener.click()
    const dialog = page.getByRole('dialog', { name: title, exact: true })
    await expect(dialog).toContainText(text)
    await expect(dialog.locator('.helpTip')).toBeVisible()
    expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
    await button(dialog, 'Close').click()
    await expect(opener).toBeFocused()
  }
  await expect(page.locator('details[open]')).toHaveCount(0)
  await page.locator('.rhythmPanel summary').click()
  await button(page, 'Help for Rhythm & stress').press('Enter')
  await expect(page.getByRole('dialog', { name: 'Rhythm & stress' })).toBeVisible()
  await page.mouse.click(4, 4)
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.locator('.rhythmPanel[open]')).toBeVisible()
  await expect(page.getByLabel('Word to practice')).toHaveValue('1')
  expect(await page.evaluate(() => document.body.scrollWidth <= innerWidth)).toBe(true)
})

async function observePlayback(page) {
  await page.addInitScript(() => {
    // Observe the real Web Audio scheduler without replacing playback.
    window.starts = []
    const start = AudioBufferSourceNode.prototype.start
    AudioBufferSourceNode.prototype.start = function (when, offset, duration) {
      // Upload conversion uses an OfflineAudioContext before the review starts.
      if (this.context instanceof OfflineAudioContext) return start.apply(this, arguments)
      const rate = this.buffer.sampleRate
      const from = Math.round(offset * rate)
      const delay = this.buffer
        .getChannelData(0)
        .subarray(from)
        .findIndex((x) => Math.abs(x) > 0.002)
      const event = { when, offset, duration, firstSound: delay < 0 ? Infinity : delay / rate }
      window.starts.push(event)
      this.addEventListener('ended', () => {
        event.finished = this.context.currentTime
      })
      return start.call(this, when, offset, duration)
    }
  })
}

test('My take and Play both skip outer silence and keep a pause mid-sentence', async ({
  page,
  request,
}) => {
  const wav = await example(request)
  const rate = wav.readUInt32LE(24)
  const middle = 44 + 2 * Math.floor((wav.length - 44) / 4)
  // Mono 16-bit samples, with 0.5 s before, 0.5 s inside and 1 s after the sentence.
  const take = Buffer.concat([
    wav.subarray(0, 44),
    Buffer.alloc(rate),
    wav.subarray(44, middle),
    Buffer.alloc(rate),
    wav.subarray(middle),
    Buffer.alloc(rate * 2),
  ])
  take.writeUInt32LE(take.length - 8, 4)
  take.writeUInt32LE(take.length - 44, 40)

  await observePlayback(page)
  await page.goto('/#studio')
  await expect(page.locator('.graph')).toBeVisible()
  const result = page.waitForResponse('**/api/take')
  await page
    .locator('input[type=file]')
    .setInputFiles({ name: 'paused.wav', mimeType: 'audio/wav', buffer: take })
  const { profile } = await (await result).json()
  expect(profile.summary.pause).toBeGreaterThanOrEqual(0.49)

  await button(page, 'My take').click()
  await expect(page.locator('.cursor.take')).toBeVisible()
  const [solo] = await page.evaluate(() => window.starts)
  const recorded = (take.length - 44) / (2 * rate)
  expect(solo.offset).toBeGreaterThan(0.4)
  expect(recorded - solo.offset - solo.duration).toBeGreaterThan(0.85)
  expect(solo.offset).toBeLessThan(profile.start)
  expect(solo.offset + solo.duration).toBeGreaterThan(profile.start + profile.summary.duration)

  await button(page, 'Play both').click()
  await expect.poll(() => page.evaluate(() => window.starts.length)).toBe(3)
  const [, reference, own] = await page.evaluate(() => window.starts)
  expect(solo.offset - reference.offset).toBeCloseTo(0.5, 2)
  for (const clip of [reference, own, solo]) {
    expect(clip.firstSound).toBeGreaterThanOrEqual(0)
    expect(clip.firstSound).toBeLessThan(0.025)
  }
  expect(own.offset).toBe(solo.offset)
  expect(own.duration).toBe(solo.duration)

  // Replay always starts the full, trimmed take, even after a comparison or pause.
  const replay = button(page, 'Replay my recording')
  await replay.click()
  await expect(page.getByLabel('Playback source')).toHaveValue('take')
  await expect.poll(() => page.evaluate(() => window.starts.length)).toBe(4)
  await button(page, 'Recorded').click()
  const position = page.getByLabel('Recording position')
  expect(Number(await position.getAttribute('max'))).toBeCloseTo(solo.duration, 4)
  await position.fill('0.4')
  await expect(page.getByLabel('Playback position')).toHaveValue('0.4')
  await replay.click()
  await expect.poll(() => page.evaluate(() => window.starts.length)).toBe(5)
  for (const event of await page.evaluate(() => window.starts.slice(3))) {
    expect(event.offset).toBe(solo.offset)
    expect(event.duration).toBe(solo.duration)
  }
})

test('speech starts stay aligned across a reload and when opening a legacy audio pair', async ({
  page,
  request,
}) => {
  await observePlayback(page)
  const response = await request.post('/api/reference', {
    data: { text: 'Good morning, everyone.', voice: 'af_bella', speed: 1 },
  })
  const ref = await response.json()
  const wav = Buffer.from(ref.audio, 'base64')
  const rate = wav.readUInt32LE(24)
  const padded = (seconds) => {
    const file = Buffer.concat([
      wav.subarray(0, 44),
      Buffer.alloc(Math.round(rate * seconds) * 2),
      wav.subarray(44),
    ])
    file.writeUInt32LE(file.length - 8, 4)
    file.writeUInt32LE(file.length - 44, 40)
    return file
  }
  const shift = 0.8
  // Preserve the absolute word ranges of an imported clip with a long lead-in.
  await page.route('**/api/reference', (route) =>
    route.fulfill({
      json: {
        audio: padded(shift).toString('base64'),
        profile: {
          ...ref.profile,
          start: ref.profile.start + shift,
          points: ref.profile.points.map(([t, y]) => [t + shift, y]),
        },
        words: ref.words.map(
          (word) =>
            word && {
              ...word,
              start: word.start + shift,
              end: word.end + shift,
              bounds: word.bounds?.map((t) => t + shift),
            },
        ),
      },
    }),
  )
  await page.goto('/#studio')
  await button(page, 'Listen').click()
  await expect.poll(() => page.evaluate(() => window.starts.length)).toBe(1)
  const [original] = await page.evaluate(() => window.starts)
  expect(original.offset).toBeGreaterThan(shift)
  expect(original.firstSound).toBeLessThan(0.025)
  await button(page, 'Stop playback').click()
  await page
    .locator('input[type=file]')
    .setInputFiles({ name: 'late.wav', mimeType: 'audio/wav', buffer: padded(1.7) })
  await expect(button(page, 'Together')).toBeEnabled()
  const saved = async (legacy = false) =>
    page.evaluate(async (legacy) => {
      const result = (request) =>
        new Promise((ok, fail) => {
          request.onsuccess = () => ok(request.result)
          request.onerror = () => fail(request.error)
        })
      const db = await result(indexedDB.open('speaking-coach.takes'))
      try {
        const reports = db
          .transaction('reports', legacy ? 'readwrite' : 'readonly')
          .objectStore('reports')
        const key = ['lecture', 0]
        const report = await result(reports.get(key))
        if (legacy) {
          // A previous release saved premature starts. Other takes have no marker.
          delete report.profile.onsetVersion
          const profile = report.profile
          profile.onset = 0.09
          profile.summary.duration += profile.start - profile.onset
          profile.summary.pause = profile.start - profile.onset - 0.04
          profile.start = profile.onset
          report.cue.focus = 'pause'
          delete report.reference.profile.onset
          delete report.reference.profile.onsetVersion
          await result(reports.put(report, key))
        }
        return [report.reference.profile.onset, report.profile.onset]
      } finally {
        db.close()
      }
    }, legacy)
  const [reference, take] = await saved()
  expect(reference).toBeCloseTo(original.offset + 0.01, 3)
  expect(take - reference).toBeCloseTo(0.9, 2)
  for (const legacy of [false, true]) {
    if (legacy) await saved(true)
    await page.reload()
    await button(page, 'Together').click()
    await expect.poll(() => page.evaluate(() => window.starts.length)).toBe(2)
    const [a, b] = await page.evaluate(() => window.starts)
    expect(a.when).toBe(b.when)
    expect(a.offset).toBeCloseTo(original.offset, 4)
    expect(b.offset - a.offset).toBeCloseTo(0.9, 2)
    expect(a.firstSound).toBeLessThan(0.025)
    expect(b.firstSound).toBeLessThan(0.025)
    await button(page, 'Stop playback').click()
    await page.getByLabel('Playback position').fill('0.3')
    const cursors = await page
      .locator('.cursor')
      .evaluateAll((els) => els.map((el) => parseFloat(el.style.left)))
    expect(cursors).toHaveLength(2)
    expect(cursors[0]).toBeCloseTo(cursors[1], 0)
    expect(cursors[0]).toBeGreaterThan(10)
    if (legacy) {
      await expect(page.locator('.advice')).toContainText('Opening noise skipped')
      await expect(page.locator('.stats')).toContainText('Uncertain')
    }
    await button(page, 'Reference, word 2, morning').click()
    await expect.poll(() => page.evaluate(() => window.starts.length)).toBe(4)
    expect(await page.evaluate(() => window.starts[2].offset)).toBeCloseTo(
      ref.words[1].start + shift,
      3,
    )
  }
})

test('recording controls seek, pause, resume and replay just the current take', async ({
  page,
  request,
}) => {
  await observePlayback(page)
  const text =
    'I like to practice speaking English every morning before I leave the house, and again in the evening when I get home from work.'
  const file = { name: 'phrase.wav', mimeType: 'audio/wav', buffer: await example(request, text) }
  await page.goto('/#studio')
  await button(page, 'New script').click()
  await page.getByLabel('Practice text').fill(text)
  await button(page, 'Review split').click()
  await button(page, 'Start practice').click()
  await expect(button(page, 'Record')).toBeEnabled()
  const controls = page.getByRole('group', { name: 'Recording playback' })
  const slider = controls.getByRole('slider', { name: 'Recording position' })
  const time = async () => Number(await slider.inputValue())
  await expect(controls).toHaveCount(0)
  const listen = button(page, 'Listen')
  const style = (control) =>
    control.evaluate((node) => {
      const { backgroundColor, color, borderColor } = getComputedStyle(node)
      return { backgroundColor, color, borderColor }
    })
  const expected = await style(listen)
  expect(expected.backgroundColor).toBe('rgb(255, 255, 255)')
  const input = page.locator('input[type=file]')
  await input.setInputFiles(file)
  const recordedButton = button(controls, 'Recorded')
  const reference = button(controls, 'Reference')
  async function checkRecordingActions(action) {
    await expect(recordedButton).toBeEnabled()
    await expect(recordedButton).toHaveAttribute('title', action + ' my recording')
    await expect(recordedButton).toHaveAttribute('aria-pressed', String(action === 'Pause'))
    await expect(controls.locator('.sentenceTransport button:not(.restart)')).toHaveText([
      'Recorded',
      'Reference',
      'Together',
      'Retry',
    ])
  }
  await checkRecordingActions('Play')
  const pitch = page.getByRole('group', { name: 'Playback controls' })
  await expect(listen).toHaveCount(0)
  for (const control of [
    recordedButton,
    reference,
    button(controls, 'Together'),
    button(pitch, 'Play'),
  ])
    expect(await style(control)).toEqual(expected)
  await expect(controls.getByRole('button', { name: /5 seconds/i })).toHaveCount(0)
  await expect(controls.getByText('5s')).toHaveCount(0)
  await slider.fill('0.4')
  await slider.press('ArrowRight')
  expect(await time()).toBeCloseTo(0.45, 3)
  await expect(page.getByLabel('Playback source')).toHaveValue('take')
  expect(await page.evaluate(() => window.starts)).toHaveLength(0)

  await recordedButton.click()
  await expect.poll(time).toBeGreaterThan(0.6)
  await checkRecordingActions('Pause')
  await recordedButton.click()
  await checkRecordingActions('Resume')
  const paused = await time()
  await expect(page.locator('.cursor.take')).toBeVisible()
  await page.keyboard.press('Space')
  await expect.poll(time).toBeGreaterThan(paused + 0.1)
  const box = await slider.boundingBox()
  const move = (fraction) =>
    page.mouse.move(box.x + 8 + (box.width - 16) * fraction, box.y + box.height / 2, { steps: 4 })
  await move(0.1)
  await page.mouse.down()
  await move(0.6)
  const destination = await time()
  const length = Number(await slider.getAttribute('max'))
  expect(destination / length).toBeCloseTo(0.6, 2)
  expect(await page.evaluate(() => window.starts)).toHaveLength(2)
  await page.mouse.up()
  await checkRecordingActions('Pause')
  await button(controls, 'Replay my recording').click()
  await expect.poll(() => page.evaluate(() => window.starts.length)).toBe(4)
  const [first, resumed, moved, replay] = await page.evaluate(() => window.starts)
  expect(first.offset).toBeCloseTo(replay.offset + 0.45, 4)
  expect(resumed.offset).toBeCloseTo(replay.offset + paused, 4)
  expect(moved.offset).toBeCloseTo(replay.offset + destination, 4)
  expect(replay.duration).toBeCloseTo(length, 4)
  await slider.press('End')
  expect(await time()).toBeCloseTo(length, 3)
  await recordedButton.click()
  await expect.poll(() => page.evaluate(() => window.starts.length)).toBe(5)
  expect(await page.evaluate(() => window.starts.at(-1).offset)).toBe(replay.offset)
  await expect.poll(time).toBeGreaterThan(0.1)
  await reference.click()
  await expect(page.getByLabel('Playback source')).toHaveValue('reference')
  await expect(reference).toHaveAttribute('aria-pressed', 'true')
  await checkRecordingActions('Resume')
  const held = await time()
  const playback = page.getByLabel('Playback position')
  await expect.poll(async () => Number(await playback.inputValue())).toBeGreaterThan(0.15)
  await reference.click()
  await expect(reference).toHaveAttribute('title', 'Resume reference')
  const refPosition = Number(await playback.inputValue())
  await reference.click()
  await expect.poll(async () => Number(await playback.inputValue())).toBeGreaterThan(refPosition)
  expect(await time()).toBe(held)
  await recordedButton.click()
  await expect(reference).toHaveAttribute('aria-pressed', 'false')
  await expect(page.getByLabel('Playback source')).toHaveValue('take')
  await expect.poll(time).toBeGreaterThan(held)
  await recordedButton.click()
  await slider.fill('2.2')
  await input.setInputFiles(file)
  await expect(page.locator('.practiceReport header')).toContainText('Take 2')
  await expect(slider).toHaveValue('0')
})

test('My volume boosts only recorded playback, without changing the take or assessment', async ({
  page,
  request,
}) => {
  await observePeaks(page)
  const wav = await example(request)
  // Give the learner track enough headroom for a clean 2x gain.
  for (let i = 44; i < wav.length; i += 2) wav.writeInt16LE(Math.round(wav.readInt16LE(i) / 5), i)
  await page.goto('/#studio')
  await expect(page.locator('.graph')).toBeVisible()
  const volume = page.getByLabel('My volume')
  await expect(volume).toHaveCount(0)
  await page
    .locator('input[type=file]')
    .setInputFiles({ name: 'quiet.wav', mimeType: 'audio/wav', buffer: wav })
  await expect(volume).toHaveValue('100')
  const before = await page.locator('.nextTake').innerText()
  async function measure(target) {
    await button(page, target).click()
    await expect(button(page, 'Pause')).toBeVisible()
    await expect(button(page, 'Play')).toBeVisible()
    return page.evaluate(() => window.peaks.at(-1))
  }
  const recording = await measure('Replay my recording')
  const reference = await measure('Reference')
  expect(recording).toBeGreaterThan(0)
  expect(reference).toBeGreaterThan(recording)
  await volume.selectOption('200')
  expect(await measure('Replay my recording')).toBeCloseTo(2 * recording, 4)
  expect(await measure('Reference')).toBeCloseTo(reference, 4)
  await page.reload()
  await expect(volume).toHaveValue('200')
  await volume.selectOption('100')
  expect(await measure('My take')).toBeCloseTo(recording, 4)
  expect(await page.locator('.nextTake').innerText()).toBe(before)
  await expect(page.locator('.practiceReport header')).toContainText('Take 1')
})

test('Play together aligns speech starts, lets the longer clip finish and stops both on demand', async ({
  page,
  request,
}) => {
  // Give the take a half-second of lead-in and make it shorter than the reference.
  const wav = await example(request)
  const rate = wav.readUInt32LE(24)
  const take = Buffer.concat([
    wav.subarray(0, 44),
    Buffer.alloc(rate),
    wav.subarray(44, 44 + Math.floor(rate * 0.8) * 2),
  ])
  take.writeUInt32LE(take.length - 8, 4)
  take.writeUInt32LE(take.length - 44, 40)

  await observePlayback(page)
  await page.goto('/#studio')
  await expect(page.locator('.graph')).toBeVisible()
  const recording = page.getByRole('group', { name: 'Recording playback' })
  const together = button(recording, 'Together')
  await expect(together).toHaveCount(0)
  await expect(button(page, 'Play together')).toHaveCount(0)
  await page
    .locator('input[type=file]')
    .setInputFiles({ name: 'short.wav', mimeType: 'audio/wav', buffer: take })
  await expect(together).toBeEnabled()
  const icon = (control) => control.locator('svg').evaluate((svg) => svg.innerHTML)
  expect(await icon(together)).toBe(await icon(button(page, 'Play together')))
  await together.click()
  await expect(button(page, 'Stop together')).toBeVisible()
  await expect(page.locator('.cursor')).toHaveCount(2)
  const [ref, own] = await page.evaluate(() => window.starts)
  expect(ref.when).toBe(own.when)
  expect(own.offset - ref.offset).toBeCloseTo(0.5, 1)
  expect(ref.duration).toBeGreaterThan(own.duration)
  await expect(button(page, 'Play together')).toBeVisible()
  const [long, short] = await page.evaluate(() => window.starts)
  expect(long.finished - long.when).toBeGreaterThan(ref.duration - 0.05)
  expect(long.finished).toBeGreaterThan(short.finished)
  await expect(page.locator('.cursor')).toHaveCount(0)

  await page.setViewportSize({ width: 360, height: 800 })
  await page.getByLabel('My volume').selectOption('150')
  await page.keyboard.press('t')
  await expect(page.locator('.cursor')).toHaveCount(2)
  // Changing the gain in flight must not restart either source.
  await page.getByLabel('My volume').selectOption('300')
  await button(page, 'Stop together').click()
  expect(await page.evaluate(() => window.starts.length)).toBe(4)
  await expect(page.locator('.cursor')).toHaveCount(0)
  await expect
    .poll(() => page.evaluate(() => window.starts.filter((s) => s.finished !== undefined).length))
    .toBe(4)
  expect(await page.evaluate(() => document.body.scrollWidth <= innerWidth)).toBeTruthy()

  const slider = page.getByRole('slider', { name: 'Playback position' })
  await slider.fill('0.25')
  await button(page, 'Play').click()
  await expect(page.locator('.cursor')).toHaveCount(2)
  await button(page, 'Pause').click()
  const [r, t] = await page.evaluate(() => window.starts.slice(-2))
  expect(r.when).toBe(t.when)
  expect(r.offset).toBeCloseTo(ref.offset + 0.25, 4)
  expect(t.offset).toBeCloseTo(own.offset + 0.25, 4)
  await slider.fill(String(own.duration + 0.05))
  await expect(page.locator('.cursor.take')).toHaveCount(0)
  await button(page, 'Resume').click()
  await expect.poll(() => page.evaluate(() => window.starts.length)).toBe(7)
  const remaining = await page.evaluate(() => window.starts.at(-1))
  expect(remaining.offset).toBeCloseTo(ref.offset + own.duration + 0.05, 4)
  await expect(button(page, 'Play')).toBeVisible()
  expect(Number(await slider.inputValue())).toBeCloseTo(ref.duration, 4)

  await page.getByLabel('Recording position').fill('0.3')
  await button(page, 'Play together').click()
  await expect(together).toHaveAttribute('aria-pressed', 'true')
  await together.click()
  await expect(together).toHaveAttribute('aria-pressed', 'false')
  await expect(button(page, 'Play together')).toBeEnabled()
  await expect(together).toBeEnabled()
  await expect(page.locator('.cursor')).toHaveCount(0)
  await expect(page.getByLabel('Recording position')).toHaveValue('0.3')
})

test('seek before listening, pause precisely, resume and replay the reference', async ({
  page,
}) => {
  await observePlayback(page)
  await page.goto('/#studio')
  const slider = page.getByRole('slider', { name: 'Playback position' })
  await slider.fill('0.4')
  await slider.press('ArrowRight')
  await slider.press('Shift+ArrowLeft')
  expect(Number(await slider.inputValue())).toBeCloseTo(0.44, 4)
  await expect(page.getByText('Sentence 1 of 80')).toBeVisible()
  await expect(page.locator('.cursor.reference')).toHaveCount(1)
  expect(await page.evaluate(() => window.starts)).toHaveLength(0)

  await button(page, 'Listen').click()
  await expect.poll(async () => Number(await slider.inputValue())).toBeGreaterThan(0.55)
  await page.keyboard.press('Space')
  await expect(button(page, 'Resume')).toBeVisible()
  const paused = Number(await slider.inputValue())
  const cursor = page.locator('.cursor.reference')
  const frozen = await cursor.getAttribute('style')
  await page.waitForTimeout(150)
  expect(Number(await slider.inputValue())).toBe(paused)
  await expect(cursor).toHaveAttribute('style', frozen)

  await button(page, 'Resume').click()
  await expect.poll(() => page.evaluate(() => window.starts.length)).toBe(2)
  await button(page, 'Replay').click()
  await expect.poll(() => page.evaluate(() => window.starts.length)).toBe(3)
  const [first, resumed, replay] = await page.evaluate(() => window.starts)
  expect(first.offset).toBeCloseTo(replay.offset + 0.44, 4)
  expect(resumed.offset).toBeCloseTo(replay.offset + paused, 4)
  expect(resumed.duration + paused).toBeCloseTo(replay.duration, 4)
  expect(replay.offset).toBeGreaterThan(0)
  expect(replay.firstSound).toBeLessThan(0.025)
  await button(page, 'Stop playback').click()
  await expect(slider).toHaveValue('0')
  await expect(page.locator('.cursor')).toHaveCount(0)
  await slider.press('End')
  await button(page, 'Play').click()
  await expect.poll(() => page.evaluate(() => window.starts.length)).toBe(4)
  expect(await page.evaluate(() => window.starts.at(-1).offset)).toBe(replay.offset)
  await button(page, 'Pause').click()
  await button(page, 'Next sentence').click()
  await expect(slider).toHaveValue('0')
  await expect(button(page, 'Play')).toBeVisible()
  await expect(page.locator('.cursor')).toHaveCount(0)
})

test('scrub a take while paused or playing and seek directly into the second voice', async ({
  page,
  request,
}) => {
  await observePlayback(page)
  const wav = await example(request)
  await page.goto('/#studio')
  await expect(page.locator('.graph')).toBeVisible()
  await page
    .locator('input[type=file]')
    .setInputFiles({ name: 'take.wav', mimeType: 'audio/wav', buffer: wav })
  const source = page.getByLabel('Playback source')
  const slider = page.getByRole('slider', { name: 'Playback position' })
  await source.selectOption('take')
  await slider.fill('0.22')
  await button(page, 'Resume').click()
  await expect(page.locator('.cursor.take')).toBeVisible()
  await button(page, 'Pause').click()
  await slider.fill('0.38')
  await expect(button(page, 'Resume')).toBeVisible()
  expect(await page.evaluate(() => window.starts)).toHaveLength(1)
  await button(page, 'Resume').click()
  await expect.poll(() => page.evaluate(() => window.starts.length)).toBe(2)
  const box = await slider.boundingBox()
  const move = (fraction) =>
    page.mouse.move(box.x + box.width * fraction, box.y + box.height / 2, { steps: 3 })
  await move(0.25)
  await page.mouse.down()
  await move(0.55)
  const seekTime = Number(await slider.inputValue())
  expect(seekTime / Number(await slider.getAttribute('max'))).toBeCloseTo(0.55, 1)
  expect(await page.evaluate(() => window.starts)).toHaveLength(2)
  await page.mouse.up()
  await expect.poll(() => page.evaluate(() => window.starts.length)).toBe(3)
  await expect(button(page, 'Pause')).toBeVisible()
  await button(page, 'Replay').click()
  await expect.poll(() => page.evaluate(() => window.starts.length)).toBe(4)
  const [first, resumed, moved, replay] = await page.evaluate(() => window.starts)
  for (const [start, position] of [
    [first, 0.22],
    [resumed, 0.38],
    [moved, seekTime],
  ]) {
    expect(start.offset).toBeCloseTo(replay.offset + position, 4)
    expect(start.duration).toBeCloseTo(replay.duration - position, 4)
  }

  await button(page, 'Play both').click()
  await expect(source).toHaveValue('both')
  await expect.poll(() => page.evaluate(() => window.starts.length)).toBe(6)
  const [reference, own] = await page.evaluate(() => window.starts.slice(-2))
  const secondStart = own.when - reference.when
  await slider.fill(String(secondStart + 0.25))
  await expect(page.locator('.cursor.take')).toBeVisible()
  await expect(page.locator('.cursor.reference')).toHaveCount(0)
  const starts = await page.evaluate(() => window.starts)
  expect(starts).toHaveLength(7)
  expect(starts.at(-1).offset).toBeCloseTo(own.offset + 0.25, 4)
  expect(starts.at(-1).duration).toBeCloseTo(own.duration - 0.25, 4)

  await source.selectOption('endings')
  await expect(slider).toHaveValue('0')
  await expect(button(page, 'Play')).toBeVisible()
  await slider.fill('1.2') // 100 ms into the gap between the two 1.1 s endings.
  await button(page, 'Play').click()
  await expect(page.locator('.cursor.take')).toBeVisible()
  const endings = await page.evaluate(() => window.starts.slice(7))
  expect(endings).toHaveLength(1)
  expect(endings[0].duration).toBeCloseTo(1.1, 3)
  expect(endings[0].offset).toBeCloseTo(own.offset + own.duration - 1.1, 3)
})

test('word grade selects a practice word, compares both clips and tracks a retry', async ({
  page,
  request,
}) => {
  await observePlayback(page)
  const prompt = 'Let’s take the peaceful route home.'
  const ref = await (
    await request.post('/api/reference', { data: { text: prompt, voice: 'af_bella', speed: 1 } })
  ).json()
  await page.goto('/#studio')
  await button(page, 'New script').click()
  await page.getByLabel('Practice text').fill(prompt)
  await button(page, 'Start practice').click()
  await expect(page.locator('.graph')).toBeVisible()
  const upload = async (buffer) =>
    page
      .locator('input[type=file]')
      .setInputFiles({ name: 'take.wav', mimeType: 'audio/wav', buffer })
  // The synthetic take says "scenic" in place of "peaceful".
  // Leave half a second of silence so double-trimming would replay the wrong word.
  const wav = await example(request, 'Let’s take the scenic route home.')
  const padded = Buffer.concat([
    wav.subarray(0, 44),
    Buffer.alloc(wav.readUInt32LE(24)),
    wav.subarray(44),
  ])
  padded.writeUInt32LE(padded.length - 8, 4)
  padded.writeUInt32LE(padded.length - 44, 40)
  const response = page.waitForResponse('**/api/take')
  await upload(padded)
  const { pronunciation } = await (await response).json()
  expect(pronunciation.focus).toBe(3)
  const target = pronunciation.words[3]
  expect(target.grade).toBeLessThan(6.8)
  const grade = page.locator('.wordGrade')
  await expect(grade).toContainText(target.grade.toFixed(1) + '/10')
  const script = await page.locator('.sentence p').evaluate((el) => {
    const copy = el.cloneNode(true)
    copy.querySelectorAll('sup').forEach((mark) => mark.remove())
    return copy.textContent
  })
  expect(script).toBe(prompt)
  await expect(page.locator('.practiceWord[aria-pressed=true]')).toHaveAccessibleName(
    'Practice peaceful, word 4',
  )
  await expect(page.locator('.pronunciation p')).toContainText('Try /')
  await button(page, 'Compare word').click()
  await expect.poll(() => page.evaluate(() => window.starts.length)).toBe(2)
  const [reference, own] = await page.evaluate(() => window.starts)
  expect(reference.offset).toBeCloseTo(ref.words[3].start, 3)
  expect(reference.duration).toBeCloseTo(ref.words[3].end - ref.words[3].start, 3)
  expect(own.offset - reference.offset).toBeGreaterThan(0.35)
  expect(own.offset).toBeCloseTo(target.start, 3)
  expect(own.duration).toBeCloseTo(target.end - target.start, 3)
  expect(own.when - reference.when).toBeCloseTo(reference.duration + 0.3, 3)
  await expect(page.getByLabel('Playback source')).toHaveValue('word')
  await button(page, 'Replay my recording').click()
  await expect(page.getByLabel('Playback source')).toHaveValue('take')
  await expect.poll(() => page.evaluate(() => window.starts.length)).toBe(3)
  expect(await page.evaluate(() => window.starts[2].duration)).toBeGreaterThan(own.duration)
  await button(page, 'Practice take, word 2').click()
  await button(page.getByRole('dialog', { name: 'Word actions for take' }), 'Close').click()
  await expect(page.getByLabel('Playback source')).toHaveValue('reference')
  await expect(page.getByLabel('Word to practice')).toHaveValue('1')
  await page.getByLabel('Word to practice').selectOption('3')
  const retry = page.waitForResponse('**/api/take')
  await upload(Buffer.from(ref.audio, 'base64'))
  const updated = (await (await retry).json()).pronunciation
  expect(updated.focus).toBeNull()
  expect(updated.words[3].grade).toBeGreaterThan(target.grade)
  await expect(grade).toContainText(
    'Word grade · Last ' +
      target.grade.toFixed(1) +
      ' → ' +
      updated.words[3].grade.toFixed(1) +
      '/10',
  )
  await expect(page.locator('.practiceWord[aria-pressed=true]')).toHaveAccessibleName(
    'Practice peaceful, word 4',
  )
  await page.setViewportSize({ width: 320, height: 740 })
  const controls = page.getByRole('group', { name: 'Recording playback' })
  const first = await button(controls, 'Recorded').boundingBox()
  let right = first.x + first.width
  for (const name of ['Reference', 'Together', 'Retry', 'Replay my recording']) {
    const control = button(controls, name)
    const box = await control.boundingBox()
    expect(box.y).toBe(first.y)
    expect(box.x).toBeGreaterThan(right)
    expect(await control.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true)
    right = box.x + box.width
  }
  expect(right).toBeLessThanOrEqual(320)
  expect(await page.evaluate(() => document.body.scrollWidth <= innerWidth)).toBeTruthy()
})

test('word feedback stays optional on UK voices', async ({ page, request }) => {
  await page.goto('/#studio')
  await page.getByLabel('AI voice').selectOption('bf_emma')
  await expect(page.locator('.graph')).toBeVisible()
  await page
    .locator('input[type=file]')
    .setInputFiles({ name: 'uk.wav', mimeType: 'audio/wav', buffer: await example(request) })
  await expect(page.locator('.advice.hasCue')).toBeVisible()
  await expect(page.locator('.pronunciation')).toContainText('US voice')
  await expect(page.locator('.overviewPlot .curve')).toHaveCount(2)
  await expect(page.locator('.nextTake')).toBeVisible()
  await expect(page.locator('.scorecard,.rhythmPanel,.soundProfile')).toHaveCount(0)
  await expect(page.getByLabel('Show words')).toHaveCount(0)
  await expect(page.locator('.pitchWords')).toHaveCount(0)
  await expect(page.locator('.passageIPA')).toHaveCount(0)
  await expect(button(page, 'Pronunciation')).toHaveCount(0)
  await expect(page.locator('.wordGrade')).toHaveCount(0)
  await expect(page.getByLabel('Playback source').locator('option[value=word]')).toHaveCount(0)
})

test('academic scripts support section jumps, role labels and separate positions', async ({
  page,
}) => {
  const spoken = []
  page.on('request', (request) => {
    if (request.url().endsWith('/api/reference')) spoken.push(request.postDataJSON().text)
  })
  await page.goto('/#studio')
  const sections = page.getByLabel('Jump to section')
  const sentence = page.locator('.sentence p')
  const lines = page.locator('.script li .line')
  await button(page, 'University classroom').click()
  await expect(lines).toHaveCount(80)
  await expect(sentence).toHaveText('Good morning, everyone.')
  await sections.selectOption({ label: 'Leading a discussion' })
  await expect(sentence).toHaveText('Turn to the person next to you and compare your answers.')
  await expect(page.locator('.graph')).toBeVisible()
  await button(page, 'Next sentence').click()
  await button(page, 'Paper presentation session').click()
  await expect(lines).toHaveCount(92)
  await expect(page.locator('.sentence span')).toHaveText('Host · Sentence 1 of 92')
  await sections.selectOption({ label: 'Presenter · Presenting the findings' })
  await expect(page.locator('.sentence span')).toHaveText('Presenter · Sentence 36 of 92')
  await expect(sentence).toHaveText('Let’s turn to the results.')
  await expect(page.locator('.graph')).toBeVisible()
  expect(spoken).toContain('Let’s turn to the results.')
  expect(spoken.some((line) => /^(Host|Presenter) · /.test(line))).toBe(false)
  await page.locator('.script ol').evaluate((el) => (el.scrollTop = 0))
  await sections.selectOption({ label: 'Presenter · Presenting the findings' })
  await expect(page.locator('.script li .current')).toBeInViewport()
  await sections.selectOption({ label: 'Host · Keeping time and closing' })
  await expect(sentence).toHaveText('We have time for one last question.')
  await button(page, 'University classroom').click()
  await expect(sentence).toHaveText('Try to come up with another possible explanation.')
  await button(page, 'Paper presentation session').click()
  await expect(sentence).toHaveText('We have time for one last question.')
  await page.setViewportSize({ width: 320, height: 760 })
  await expect(page.locator('.graph')).toBeVisible()
  expect(await page.evaluate(() => document.body.scrollWidth <= innerWidth)).toBeTruthy()
})

test('switching scripts preserves takes and edits to built-ins create separate copies', async ({
  page,
  request,
}) => {
  await page.goto('/#studio')
  await expect(page.locator('.graph')).toBeVisible()
  await page
    .locator('input[type=file]')
    .setInputFiles({ name: 'sample.wav', mimeType: 'audio/wav', buffer: await example(request) })
  await expect(page.getByText('1 of 80 practiced')).toBeVisible()
  await button(page, 'Paper presentation session').click()
  await expect(page.getByText('0 of 92 practiced')).toBeVisible()
  await expect(button(page, 'My take')).toHaveCount(0)
  await page.getByLabel('Speaking speed').selectOption('0.8')
  await expect(page.getByRole('dialog')).toContainText('across all scripts')
  await button(page, 'Cancel').click()
  await button(page, 'University classroom').click()
  await button(page, 'Edit').click()
  await expect(page.getByLabel('Practice text')).toHaveValue(/^Good morning, everyone\./)
  await page.getByLabel('Script title').fill('My lecture')
  await page.getByLabel('Practice text').fill('Welcome to class.\nToday we’ll discuss memory.')
  await button(page, 'Start practice').click()
  await expect(button(page, 'My lecture')).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByText('0 of 2 practiced')).toBeVisible()
  await button(page, 'Edit').click()
  await page.getByLabel('Practice text').fill('Welcome to the seminar.')
  await button(page, 'Start practice').click()
  await expect(button(page, 'My lecture')).toHaveCount(1)
  await button(page, 'University classroom').click()
  await expect(page.locator('.sentence p')).toHaveText('Good morning, everyone.')
  await expect(page.getByText('1 of 80 practiced')).toBeVisible()
  await expect(button(page, 'My take')).toBeEnabled()
  await button(page, 'Clear session').click()
  await page.getByRole('dialog').getByRole('button', { name: 'Clear session' }).click()
  await expect(button(page, 'My lecture')).toHaveCount(0)
  await expect(page.getByText('0 of 80 practiced')).toBeVisible()
  await expect(button(page, 'University classroom')).toBeVisible()
  expect(await page.evaluate(() => [localStorage.length, sessionStorage.length])).toEqual([0, 0])
})

test('passage IPA compares the chosen occurrence across recorded sentences', async ({
  page,
  request,
}) => {
  const lines = ['Please say the word think again.', 'I think we should think about it.']
  await observePlayback(page)
  await page.goto('/#studio')
  await button(page, 'New script').click()
  await page.getByLabel('Script title').fill('IPA practice')
  await page.getByLabel('Practice text').fill(lines.join('\n'))
  await button(page, 'Start practice').click()
  const passage = page.getByRole('region', { name: 'Passage IPA' })
  await expect(passage).toHaveCount(0)

  async function recordLine(i) {
    await expect(page.locator('.graph')).toBeVisible()
    const raw = await request.post('/api/reference', {
      data: { text: lines[i], voice: 'af_bella', speed: 1 },
    })
    const reference = await raw.json()
    const response = page.waitForResponse('**/api/take')
    await page.locator('input[type=file]').setInputFiles({
      name: 'line.wav',
      mimeType: 'audio/wav',
      buffer: Buffer.from(reference.audio, 'base64'),
    })
    const { pronunciation } = await (await response).json()
    await expect(page.locator('.wordGrade')).toBeVisible()
    return { reference: reference.words, take: pronunciation.words }
  }

  // Recording line 1 last puts it first, even after a reload.
  await button(page, 'Next sentence').click()
  const second = await recordLine(1)
  await button(page, 'Previous sentence').click()
  await expect(passage.locator('.passageLine')).toHaveCount(1)
  await expect(passage.locator('.passageWord')).toHaveCount(7)
  const first = await recordLine(0)
  await page.reload()
  await expect(passage.locator('.passageLabels > :first-child')).toHaveText(['Line 1', 'Line 2'])
  await expect(passage.locator('.passageWord')).toHaveCount(13)
  const links = page.getByRole('navigation', { name: 'Review this take' })
  const shortcut = button(links, 'Pronunciation')
  await shortcut.click()
  await expect(passage).toBeFocused()
  await expect(passage.locator('.passageHeading')).toBeInViewport()
  const repeated = button(page, 'Compare think, sentence 2, word 5')
  await repeated.locator('.detected').click()
  await expect(repeated).toHaveAttribute('aria-current', 'true')
  await expect(page.getByLabel('Word to practice')).toHaveValue('4')
  await expect(page.getByLabel('Playback source')).toHaveValue('word')
  await expect.poll(() => page.evaluate(() => window.starts.length)).toBe(2)
  await button(page, 'Compare think, sentence 2, word 2').locator('.expected').click()
  await expect(page.getByLabel('Word to practice')).toHaveValue('1')
  await expect.poll(() => page.evaluate(() => window.starts.length)).toBe(4)
  await button(page, 'Compare think, sentence 1, word 5').press('Enter')
  await expect.poll(() => page.evaluate(() => window.starts.length)).toBe(6)
  const starts = await page.evaluate(() => window.starts)
  for (const [i, line, word] of [
    [0, second, 4],
    [2, second, 1],
    [4, first, 4],
  ]) {
    const reference = starts[i]
    const own = starts[i + 1]
    for (const [event, span] of [
      [reference, line.reference[word]],
      [own, line.take[word]],
    ]) {
      expect(event.offset).toBeCloseTo(span.start, 3)
      expect(event.duration).toBeCloseTo(span.end - span.start, 3)
    }
    expect(own.when - reference.when).toBeCloseTo(reference.duration + 0.3, 3)
  }

  await page.setViewportSize({ width: 320, height: 740 })
  await expect(links.getByRole('button')).toHaveCount(5)
  expect(await links.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
  await shortcut.press('Enter')
  await expect(passage).toBeFocused()
  await expect(passage.locator('.passageHeading')).toBeInViewport()
  await repeated.locator('.expected').click()
  await expect(passage.getByRole('group', { name: 'Sentence 2' })).toBeInViewport({ ratio: 0.99 })
  expect(
    await passage.locator('.passageList').evaluate((el) => el.scrollWidth <= el.clientWidth),
  ).toBe(true)
  await button(page, 'University classroom').click()
  await expect(passage).toHaveCount(0)
  await button(page, 'IPA practice').click()
  await expect(passage.locator('.passageLine')).toHaveCount(2)
  await button(page, 'Clear session').click()
  await page.getByRole('dialog').getByRole('button', { name: 'Clear session' }).click()
  await expect(passage).toHaveCount(0)
})

test('practice words open feedback in place and only navigate to Passage IPA on request', async ({
  page,
  request,
}) => {
  const line =
    'I think we should take a short walk around the park before dinner, and then I think we can talk about it.'
  await page.setViewportSize({ width: 360, height: 640 })
  await observePlayback(page)
  await page.goto('/#studio')
  await button(page, 'New script').click()
  await page.getByLabel('Practice text').fill('A short conversation.\n' + line)
  await button(page, 'Start practice').click()
  await button(page, 'Next sentence').click()
  await expect(button(page, 'Listen')).toBeEnabled()
  await page.locator('input[type=file]').setInputFiles({
    name: 'line.wav',
    mimeType: 'audio/wav',
    buffer: await example(request, line),
  })
  await expect(page.locator('.pitchOverview')).toBeVisible()
  const passage = page.getByRole('region', { name: 'Passage IPA' })
  const list = passage.locator('.passageList')
  const selected = button(page, 'Compare think, sentence 2, word 17')
  const word = button(page, 'Practice think, word 17')
  const popup = page.getByRole('dialog', { name: 'Word actions for think' })
  for (const repeat of [false, true]) {
    await list.evaluate((box) => (box.scrollTop = 0))
    await word.scrollIntoViewIfNeeded()
    const top = await page.evaluate(() => scrollY)
    await expect(selected).not.toBeInViewport()
    if (repeat) await word.press('Enter')
    else await word.click()
    await expect(popup).toBeInViewport({ ratio: 0.99 })
    await expect(popup.locator('.expected')).toContainText('/θɪŋk/')
    expect(await page.evaluate(() => scrollY)).toBe(top)
    if (repeat) await page.mouse.click(4, 4)
    else await page.keyboard.press('Escape')
    await expect(popup).toHaveCount(0)
    await expect(word).toBeFocused()
    await expect(selected).toHaveAttribute('aria-current', 'true')
    await expect(selected).not.toBeInViewport()
    await expect(page.getByLabel('Word to practice')).toHaveValue('16')
    expect(await page.evaluate(() => scrollY)).toBe(top)
  }
  await button(page, 'Practice think, word 2').click()
  await button(popup, 'Passage IPA').click()
  const first = button(page, 'Compare think, sentence 2, word 2')
  await expect(first).toBeFocused()
  await expect(first).toHaveAttribute('aria-current', 'true')
  await expect(first).toBeInViewport({ ratio: 0.99 })
  expect(await page.evaluate(() => window.starts)).toEqual([])
  await first.click()
  await expect.poll(() => page.evaluate(() => window.starts.length)).toBe(2)
})

test('long Passage IPA lines keep the clicked word under the pointer during comparisons', async ({
  page,
  request,
}) => {
  const short = 'I think we should think about it.'
  const long =
    'By the end of this presentation, you should be able to explain how an international research collaboration can improve the accuracy of our memory and help us remember new information for a long time.'
  await observePlayback(page)
  await page.goto('/#studio')
  await button(page, 'New script').click()
  await page.getByLabel('Practice text').fill(short + '\n' + long)
  await button(page, 'Start practice').click()
  for (const line of [short, long]) {
    if (line === long) await button(page, 'Next sentence').click()
    await expect(page.locator('.graph')).toBeVisible()
    await page.locator('input[type=file]').setInputFiles({
      name: 'line.wav',
      mimeType: 'audio/wav',
      buffer: await example(request, line),
    })
    await expect(page.locator('.wordGrade')).toBeVisible()
  }
  await page.evaluate(() => document.fonts.ready)

  // Use real pointer coordinates. Locator.click() can re-scroll a moving element.
  const list = page.locator('.passageList')
  async function hit(name, position, crop) {
    const target = button(page, name)
    await target.evaluate((word, crop) => {
      const box = word.closest('.passageList')
      // Leave the top of the word clipped, with its detected sounds accessible.
      box.scrollTop = word.offsetTop + (crop ? 16 : -30)
    }, crop)
    const before = await target.boundingBox()
    const row = await target.locator('.detected').boundingBox()
    const point = { x: row.x + row.width / 2, y: row.y + row.height / 2 }
    const scroll = await list.evaluate((box) => box.scrollTop)
    await page.mouse.click(point.x, point.y)
    await expect(target).toHaveAttribute('aria-current', 'true')
    await expect(page.getByLabel('Word to practice')).toHaveValue(String(position))
    await expect(page.getByLabel('Playback source')).toHaveValue('word')
    const still = async () => {
      const after = await target.boundingBox()
      expect(Math.abs(after.x - before.x)).toBeLessThan(1)
      expect(Math.abs(after.y - before.y)).toBeLessThan(1)
      expect(await list.evaluate((box) => box.scrollTop)).toBe(scroll)
      expect(
        await target.evaluate(
          (word, { x, y }) => word.contains(document.elementFromPoint(x, y)),
          point,
        ),
      ).toBe(true)
    }
    await still()
    return still
  }
  for (const width of [920, 411]) {
    await page.setViewportSize({ width, height: 815 })
    await list.evaluate((box) => box.scrollIntoView({ block: 'center' }))
    await hit('Compare international, sentence 2, word 15', 14, true)
    const still = await hit('Compare of, sentence 2, word 22', 21, true)
    await expect(button(page, 'Compare word')).toBeVisible()
    await still()
    await page.getByLabel('Word to practice').selectOption('33')
    await expect(button(page, 'Compare time, sentence 2, word 34')).toBeInViewport({ ratio: 0.99 })
  }
  // Show the entire IPA panel at scroll position zero. The shorter sentence
  // is now last, and selecting it reduces the banner height above the panel.
  await page.setViewportSize({ width: 920, height: 1600 })
  await page.evaluate(() => window.scrollTo(0, 0))
  await hit('Compare about, sentence 1, word 6', 5, false)
  await hit('Compare end, sentence 2, word 3', 2, false)
  await expect.poll(() => page.evaluate(() => window.starts.length)).toBe(12)
})

test('IPA shows a likely substitution, offers a drill and refreshes on retry', async ({
  page,
  request,
}) => {
  const prompt = 'Please say the word think again.'
  await page.goto('/#studio')
  await button(page, 'New script').click()
  await page.getByLabel('Practice text').fill(prompt)
  await button(page, 'Start practice').click()
  await expect(page.locator('.graph')).toBeVisible()
  async function speak(text) {
    const raw = await request.post('/api/reference', {
      data: { text, voice: 'af_bella', speed: 1 },
    })
    const response = page.waitForResponse('**/api/take')
    await page.locator('input[type=file]').setInputFiles({
      name: 'sample.wav',
      mimeType: 'audio/wav',
      buffer: Buffer.from((await raw.json()).audio, 'base64'),
    })
    return (await (await response).json()).pronunciation
  }
  const review = await speak('Please say the word sink again.')
  expect(review.focus).toBeNull()
  expect(review.words[4].sounds[0]).toMatchObject({ expected: 'θ', detected: 's' })
  const passageWord = button(page, 'Compare think, sentence 1, word 5')
  await expect(passageWord.locator('.expected')).toHaveText('/θɪŋk/')
  await expect(passageWord.locator('.detected')).toHaveText('/sɪŋk/')
  await expect(passageWord.locator('em')).toHaveText(['θ', 's'])
  const table = page.getByRole('table', { name: 'IPA comparison for think' })
  await expect(table.locator('.ipaExpected button')).toHaveText(['θ', 'ɪ', 'ŋ', 'k'])
  await expect(table.locator('.ipaDetected button')).toHaveText(['s', 'ɪ', 'ŋ', 'k'])
  await expect(table.locator('.differentSound')).toHaveCount(2)
  await expect(page.locator('.soundLesson')).toContainText('Alternate sink and think')
  await table.locator('.ipaDetected button').nth(1).click()
  await expect(page.locator('.soundLesson')).toContainText('Try /ɪ/')
  await expect(page.locator('.contrastHint')).toHaveCount(0)
  await table.locator('.ipaExpected button').nth(2).press('Enter')
  await expect(page.locator('.soundLesson')).toContainText('Try /ŋ/')
  await button(page, 'Practice think, word 5').click()
  const popup = page.locator('.wordMenu')
  await expect(popup.locator('.passageSounds')).toHaveText(['/θɪŋk/', '/sɪŋk/'])
  await expect(popup.locator('em')).toHaveText(['θ', 's'])
  await expect(popup.locator('.wordHint')).toContainText('Alternate sink and think')
  await expect(popup.locator('.wordStress')).toHaveCount(0)
  await button(popup, 'Close').click()
  await button(page, 'Practice again, word 6').click()
  await expect(popup.locator('.expected .passageSounds')).toHaveText('/əˈɡɛn/')
  await expect(popup.locator('.wordStress')).toContainText('syllable 2 of 2')
  await page.keyboard.press('Escape')
  await expect(button(page, 'Compare again, sentence 1, word 6').locator('.expected')).toHaveText(
    '/əˈɡɛn/',
  )
  await expect(page.locator('.ipaExpected button')).toHaveText(['ə', 'ˈɡ', 'ɛ', 'n'])
  await expect(page.locator('.stressCue')).toContainText('Syllable 2 of 2')
  await expect(page.locator('.primaryBeat')).toHaveCount(1)
  await page.getByLabel('Word to practice').selectOption('4')
  await expect(page.locator('.soundLesson')).toContainText('Try /θ/')
  await speak(prompt)
  await expect(page.locator('.wordGrade')).toContainText('Last')
  await expect(passageWord.locator('.detected')).toHaveText('/θɪŋk/')
  await expect(passageWord.locator('em')).toHaveCount(0)
  await expect(table.locator('.ipaDetected button').first()).toHaveText('θ')
  await expect(table.locator('.differentSound')).toHaveCount(0)
  await expect(page.locator('.contrastHint')).toHaveCount(0)
})

test('a high word grade and uncertain IPA stay distinct on a phone', async ({ page, request }) => {
  await page.setViewportSize({ width: 320, height: 760 })
  const text = 'We practice pronunciation every day.'
  const raw = await request.post('/api/reference', { data: { text, voice: 'af_bella', speed: 1 } })
  await page.goto('/#studio')
  await button(page, 'New script').click()
  await page.getByLabel('Practice text').fill(text)
  await button(page, 'Start practice').click()
  await expect(page.locator('.graph')).toBeVisible()
  let retry = false
  await page.route('**/api/take', async (route) => {
    const response = await route.fetch()
    const json = await response.json()
    // Two uncertain sounds in one word, plus another immediately before punctuation.
    const words = json.pronunciation.words
    for (const w of words) for (const s of w.sounds) s.detected = s.expected
    words[2].grade = 9.91
    words[2].stress.match = retry
    if (!retry) {
      words[1] = null // No aligned take for this word. Preserve its place.
      words[2].sounds[0].detected = null
      words[2].sounds.at(-1).detected = null
      words[4].sounds[0].detected = null
    }
    await route.fulfill({ response, json })
  })
  const file = {
    name: 'long.wav',
    mimeType: 'audio/wav',
    buffer: Buffer.from((await raw.json()).audio, 'base64'),
  }
  const marks = page.locator('.practiceWord sup')
  await expect(marks).toHaveCount(0)
  await page.locator('input[type=file]').setInputFiles(file)
  await expect(marks).toHaveText(['?', '?'])
  await expect(page.locator('.passageText sup')).toHaveText(['?', '?'])
  await expect(page.locator('.passageUnknown')).toHaveCount(3)
  await button(page, 'View pronunciation profile').click()
  const estimates = await page.locator('.soundProfile strong').textContent()
  const [matched, total] = estimates.split(' of ').map(Number)
  expect(matched).toBe(total)
  expect(total).toBeGreaterThan(0)
  const missing = button(page, 'Cannot compare practice, sentence 1, word 2')
  await expect(missing).toBeDisabled()
  await expect(missing).toHaveText('practice——')
  await expect(button(page, 'Reference, word 2, practice')).toHaveCount(1)
  await expect(button(page, 'Your take, word 2, practice')).toHaveCount(0)
  await expect(button(page, 'Your take, word 3, pronunciation')).toHaveCount(1)
  await expect(button(page, 'Compare pronunciation, sentence 1, word 3')).toBeEnabled()
  const marked = button(page, 'Practice pronunciation, word 3')
  await expect(marked).toHaveAccessibleDescription(/model is unsure/)
  await expect(marked.locator('sup')).toHaveCount(1)
  await expect(page.locator('.sentence p')).toHaveText('We practice pronunciation? every day?.')
  await marked.click()
  const popup = page.locator('.wordMenu')
  await expect(popup).toBeInViewport({ ratio: 0.99 })
  await expect(popup).toContainText('9.9/10')
  await expect(popup.locator('.expected')).toContainText('ˈeɪ')
  await expect(popup.locator('.detected')).not.toContainText('ˈ')
  await expect(popup.locator('.passageUnknown')).toHaveCount(2)
  await expect(popup).toContainText('? = model unsure')
  await expect(popup.locator('.wordStress')).toContainText('stand out')
  expect(await popup.evaluate((box) => box.scrollWidth <= box.clientWidth)).toBe(true)
  await button(popup, 'Close').click()
  await expect(page.locator('.wordPicker sup')).toHaveText('?')
  const table = page.getByRole('table', { name: 'IPA comparison for pronunciation' })
  await expect(table.locator('.ipaExpected button')).toHaveCount(12)
  await expect.poll(() => table.locator('tbody').count()).toBeGreaterThan(1)
  await expect(table.locator('.ipaDetected button').last()).toHaveText('?')
  await table.locator('.ipaDetected button').last().click()
  await expect(page.locator('.wordGrade')).toHaveText('Word grade 9.9/10')
  await expect(page.locator('.ipaNote')).toContainText('? = model unsure')
  await expect(page.locator('.unclearHint')).toContainText('The grade covers the whole word')
  await expect(table.locator('.ipaDetected button').last()).toHaveAccessibleName(/model unsure/)
  await expect(table.locator('.currentSound.differentSound')).toHaveCount(0)
  await expect(page.locator('.contrastHint')).toHaveCount(0)
  await expect(page.locator('.ipaExpected .currentSound')).toHaveText('n')
  await expect(page.locator('.stressCue')).toContainText('Syllable 4 of 5')
  expect(
    await table.evaluate((el) => {
      const columns = (row) =>
        Array.from(row.querySelectorAll('button'), (b) => b.getBoundingClientRect().x)
      return (
        [...el.tBodies].every(
          (body) => JSON.stringify(columns(body.rows[0])) === JSON.stringify(columns(body.rows[1])),
        ) &&
        el.parentElement.scrollWidth <= el.parentElement.clientWidth &&
        document.body.scrollWidth <= innerWidth
      )
    }),
  ).toBe(true)
  await button(page, 'Practice We, word 1').click()
  await page.keyboard.press('Escape')
  await expect(page.locator('.wordPicker sup')).toHaveCount(0)
  await expect(marks).toHaveCount(2)
  retry = true
  await page.locator('input[type=file]').setInputFiles(file)
  await expect(page.locator('.wordGrade')).toContainText('Last')
  await expect(marks).toHaveCount(0)
  await expect(page.locator('.passageUnknown, .passageText sup')).toHaveCount(0)
  await expect(button(page, 'Compare practice, sentence 1, word 2')).toBeEnabled()
  await expect(page.locator('.sentence p')).toHaveText(text)
  await marked.click()
  await expect(popup.locator('.detected')).toContainText('ˈeɪ')
  await expect(popup.locator('.wordStress')).toContainText('sounds close')
})

test('the report pairs sentence scores with specific omissions, pauses and retry changes', async ({
  page,
  request,
}) => {
  const line = 'I think we should take the train tomorrow.'
  await page.goto('/#studio')
  await button(page, 'New script').click()
  await page.getByLabel('Practice text').fill(line)
  await button(page, 'Start practice').click()
  await expect(page.locator('.graph')).toBeVisible()
  const report = page.getByRole('region', { name: 'Practice report' })
  const scores = page.getByRole('region', { name: 'Sentence assessment' })
  await expect(report).toHaveCount(0)
  async function reference(text) {
    return (
      await request.post('/api/reference', { data: { text, voice: 'af_bella', speed: 1 } })
    ).json()
  }
  async function upload(buffer, number) {
    const ready = page.waitForResponse('**/api/take')
    await page
      .locator('input[type=file]')
      .setInputFiles({ name: 'test.wav', mimeType: 'audio/wav', buffer })
    const { pronunciation } = await (await ready).json()
    await expect(report.locator('header')).toContainText('Take ' + number)
    return pronunciation
  }
  const omitted = await reference(line.replace(' should', ''))
  const result = await upload(Buffer.from(omitted.audio, 'base64'), 1)
  expect(result.omitted).toEqual(['should'])
  await expect(scores.locator('dt')).toHaveText([
    'Overall',
    'Accuracy',
    'Fluency',
    'Prosody',
    'Completeness',
  ])
  await expect(scores.locator('dd').last()).toHaveText('87.5%')
  await expect(report.locator('.nextTake')).toContainText('Listen for “should”')
  await button(page, 'Hear reference').click()
  await expect(page.getByLabel('Playback source')).toHaveValue('reference')
  await report.locator('.rhythmPanel summary').click()
  await expect(report.locator('.beat')).toHaveCount(7)
  await expect(button(page, 'Compare rhythm of should, word 4')).toHaveCount(0)

  const original = await reference(line)
  const wav = Buffer.from(original.audio, 'base64')
  const rate = wav.readUInt32LE(24)
  const cut = 44 + Math.round(rate * original.words[2].bounds[1]) * 2
  const paused = Buffer.concat([wav.subarray(0, cut), Buffer.alloc(rate * 2), wav.subarray(cut)])
  paused.writeUInt32LE(paused.length - 8, 4)
  paused.writeUInt32LE(paused.length - 44, 40)
  const gap = await upload(paused, 2)
  await expect(report.locator('.nextTake')).toContainText('Between “we” and “should”')
  await expect(scores).toContainText('+12.5 pp')
  await expect(scores.locator('dd').first()).toContainText(gap.scores.overall.toFixed(1))
  await report.locator('.rhythmPanel summary').click()
  const train = button(page, 'Compare rhythm of train, word 7')
  const ms = ([a, b]) => String(Math.round((b - a) * 1000))
  await expect(train.locator('.beatTime')).toHaveText([
    ms(original.words[6].bounds),
    ms(gap.words[6].bounds),
  ])
  await train.click()
  await expect(page.getByLabel('Playback source')).toHaveValue('word')
  await expect(page.getByLabel('Word to practice')).toHaveValue('6')

  await upload(wav, 3)
  await expect(report.locator('.nextTake')).toContainText('Keep this rhythm')
  await expect(report.locator('.nextTake')).toContainText('Pause length is closer')
  await expect(report.locator('.beatText em')).toHaveCount(0)
  await page.setViewportSize({ width: 320, height: 740 })
  await report.locator('.rhythmPanel summary').click()
  await report.locator('.soundProfile summary').click()
  expect(
    await report.evaluate((el) =>
      [el, ...el.querySelectorAll('dl,summary,button,.rhythmList')].every(
        (node) => node.scrollWidth <= node.clientWidth + 1,
      ),
    ),
  ).toBe(true)
})

test('the pronunciation profile counts distinct takes and saves only opt-in sound counts', async ({
  page,
  request,
}) => {
  const text = 'Please say the word think again.'
  await page.goto('/#studio')
  await button(page, 'New script').click()
  await page.getByLabel('Practice text').fill(text)
  await button(page, 'Start practice').click()
  await expect(page.locator('.graph')).toBeVisible()
  const raw = await request.post('/api/reference', {
    data: { text: text.replace('think', 'sink'), voice: 'af_bella', speed: 1 },
  })
  const file = {
    name: 'sample.wav',
    mimeType: 'audio/wav',
    buffer: Buffer.from((await raw.json()).audio, 'base64'),
  }
  const profile = page.locator('.soundProfile')
  const save = page.getByRole('checkbox', { name: 'Remember sound counts on this device' })
  const storage = () =>
    page.evaluate(() => {
      const raw = localStorage.getItem('speaking-coach.sound-counts.v2')
      return raw ? Object.values(JSON.parse(raw)).map((v) => JSON.stringify(v)) : []
    })
  for (let i = 1; i <= 2; i++) {
    await page.locator('input[type=file]').setInputFiles(file)
    await expect(profile.locator('summary')).toContainText(i + ' take')
    await profile.locator('summary').click()
    await expect(profile.locator('.pattern')).toHaveCount(i - 1)
  }
  await expect(profile.locator('.pattern')).toContainText('/θ/ sounded closer to /s/')
  await expect(page.locator('.nextTake')).toContainText('This pattern came up in 2 takes')
  await page.locator('.nextTake').getByRole('button', { name: 'Hear “think”' }).click()
  await expect(page.getByLabel('Playback source')).toHaveValue('word')
  await expect(page.getByLabel('Word to practice')).toHaveValue('4')
  expect(await storage()).toEqual([])
  await save.check()
  const [stored] = await storage()
  const data = JSON.parse(stored)
  expect(Object.keys(data).sort()).toEqual(['pairs', 'takes'])
  expect(data.takes).toBe(2)
  for (const pair of data.pairs)
    expect(Object.keys(pair).sort()).toEqual(['count', 'detected', 'expected', 'takes'])
  expect(stored).not.toContain('think')
  await page.reload()
  await profile.locator('summary').click()
  await expect(profile.locator('.pattern')).toContainText('2 takes')
  await expect(page.locator('.scorecard')).toBeVisible()
  await save.uncheck()
  expect(await storage()).toEqual([])
  await save.check()
  await button(page, 'Clear session').click()
  await page.getByRole('dialog').getByRole('button', { name: 'Clear session' }).click()
  await expect(profile).toHaveCount(0)
  await expect(button(page, 'Clear session')).toBeEnabled()
  expect(await storage()).toEqual([])
})

test('rhythm separates word emphasis from microphone gain and handles insufficient evidence', async ({
  page,
  request,
}) => {
  await page.goto('/#studio')
  const text = 'Let’s take the scenic route home.'
  await button(page, 'New script').click()
  await page.getByLabel('Practice text').fill(text)
  await button(page, 'Start practice').click()
  await expect(page.locator('.graph')).toBeVisible()
  const raw = await request.post('/api/reference', {
    data: { text, voice: 'af_bella', speed: 1 },
  })
  const reference = await raw.json()
  const wav = Buffer.from(reference.audio, 'base64')
  const rate = wav.readUInt32LE(24)
  const [start, end] = reference.words[3].bounds
  const report = page.locator('.practiceReport')
  async function upload(buffer, number) {
    await page
      .locator('input[type=file]')
      .setInputFiles({ name: 'controlled.wav', mimeType: 'audio/wav', buffer })
    await expect(report.locator('header')).toContainText('Take ' + number)
  }
  // Hold word boundaries and pitch fixed while changing only the audio level.
  const response = page.waitForResponse('**/api/take')
  await upload(wav, 1)
  const result = await (await response).json()
  await page.route('**/api/take', (route) => route.fulfill({ json: result }))
  const quieter = Buffer.from(wav)
  for (let i = 44; i < quieter.length; i += 2)
    quieter.writeInt16LE(Math.round(wav.readInt16LE(i) * 0.5), i)
  await upload(quieter, 2)
  await button(page, 'View rhythm and stress').click()
  await expect(report.locator('.rhythmPanel')).toHaveAttribute('open', '')
  await expect(report.locator('.beatText em')).toHaveCount(0)
  const changed = Buffer.from(quieter)
  for (let j = Math.round(start * rate); j < Math.round(end * rate); j++) {
    const offset = 44 + j * 2
    changed.writeInt16LE(Math.round(quieter.readInt16LE(offset) * 0.45), offset)
  }
  await upload(changed, 3)
  await button(page, 'View practice report').click()
  await expect(report).toBeFocused()
  await expect(report.locator('.nextTake')).toContainText('Bring out “scenic”')
  await expect(report.locator('.nextTake')).toContainText('dB quieter')
  for (const point of result.profile.points) if (point[0] >= start && point[0] < end) point[1] += 4
  await upload(wav, 4)
  await expect(report.locator('.nextTake')).toContainText('Lower your pitch on “scenic”')
  result.profile.points = []
  result.pronunciation.words[3].bounds = null
  await upload(wav, 5)
  await button(page, 'View rhythm and stress').click()
  await expect(button(page, 'Compare rhythm of scenic, word 4')).toHaveCount(0)
  await expect(report.locator('.beatText em')).toHaveCount(0)
  result.pronunciation = { status: 'uncertain', issues: ['too_noisy'] }
  await upload(wav, 6)
  await expect(report.locator('.nextTake')).toContainText('quieter spot')
  await expect(report.locator('.scorecard,.rhythmPanel')).toHaveCount(0)
  await expect(report.locator('.soundProfile summary')).toContainText('5 takes')
  await button(page, 'View pitch comparison').click()
  await expect(page.locator('#pitch-comparison')).toBeFocused()
})

test('pitch overview previews the reference before listening and follows the selected sentence', async ({
  page,
}) => {
  await observePlayback(page)
  await page.goto('/#studio')
  const overview = page.getByRole('region', { name: 'Passage pitch overview' })
  const plot = overview.locator('.overviewPlot')
  const reference = plot.locator('path.reference')
  await expect(reference).toHaveAttribute('stroke', '#079587')
  await expect(overview.locator('.legend span')).toHaveText(['Reference'])
  await expect(overview.locator('[aria-current]')).toContainText('Line 1')
  await expect(overview.locator('path.take')).toHaveCount(0)
  await expect(page.locator('.reportLinks, .pronunciation')).toHaveCount(0)
  const detailed = page.locator('.plot g > path.curve:not(.emphasized)')
  const path = () => detailed.evaluateAll((els) => els.map((el) => el.getAttribute('d')).join(' '))
  const first = await path()
  expect(first).toMatch(/^M/)
  await expect(reference).toHaveAttribute('d', first)
  expect(await page.evaluate(() => window.starts)).toEqual([])

  const bounds = await plot.boundingBox()
  await plot.click({ position: { x: bounds.width * 0.4, y: 25 } })
  await expect(page.locator('#pitch-comparison')).toBeFocused()
  const cursor = plot.locator('i.reference')
  expect(await cursor.evaluate((el) => parseFloat(el.style.left))).toBeCloseTo(40, 0)
  expect(await page.evaluate(() => window.starts)).toEqual([])
  await button(page, 'Play').click()
  await expect.poll(() => cursor.evaluate((el) => parseFloat(el.style.left))).toBeGreaterThan(45)
  await expect(button(page, 'Play')).toBeVisible()
  await expect(reference).toHaveAttribute('d', first)
  await expect(page.getByText('0 of 80 practiced')).toBeVisible()

  await button(page, 'Next sentence').click()
  await expect(overview.locator('[aria-current]')).toContainText('Line 2')
  await expect(plot).toHaveCount(1)
  expect(await path()).not.toBe(first)
  await expect(reference).toHaveAttribute('d', await path())
  await expect(overview.locator('path.take')).toHaveCount(0)
})

test('pitch overview shows newest recordings first and opens the requested point silently', async ({
  page,
  request,
}) => {
  const lines = [
    'What a beautiful day for a long walk along the river with a few friends from school, a picnic and a book to read while the sun sets over the mountains.',
    'I think we should think about it.',
    'Is that the right answer?',
  ]
  await observePlayback(page)
  await page.goto('/#studio')
  await button(page, 'New script').click()
  await page.getByLabel('Practice text').fill(lines.join('\n'))
  await button(page, 'Start practice').click()
  const overview = page.getByRole('region', { name: 'Passage pitch overview' })
  const plots = overview.locator('.overviewPlot')
  const labels = overview.locator('.overviewLine b')
  await expect(labels).toHaveText(['Line 1'])

  for (const [count, i] of [1, 0, 2].entries()) {
    await page.locator('.script ol button').nth(i).click()
    await expect(button(page, 'Listen')).toBeEnabled()
    await expect(plots).toHaveCount(count + 1)
    await expect(plots.locator('path.take')).toHaveCount(count)
    await expect(labels.first()).toHaveText('Line ' + (i + 1))
    await expect(overview.locator('[aria-current] path.take')).toHaveCount(0)
    await page.locator('input[type=file]').setInputFiles({
      name: 'line.wav',
      mimeType: 'audio/wav',
      buffer: await example(request, lines[i]),
    })
    await expect(button(page, 'Replay my recording')).toBeEnabled()
    await expect(plots).toHaveCount(count + 1)
    await expect(plots.locator('path.take')).toHaveCount(count + 1)
    await expect(page.locator('.reportLinks + .pitchOverview + .pronunciation')).toBeVisible()
    const active = overview.locator('[aria-current]')
    await expect(active).toContainText('Line ' + (i + 1))
    // The overview must have the same curves and gaps as the word chart.
    for (const [part, selector] of [
      ['reference', 'g > path.curve'],
      ['take', 'svg > path.curve'],
    ]) {
      const paths = page.locator('.plot ' + selector + ':not(.emphasized)')
      const segments = await paths.evaluateAll((els) => els.map((el) => el.getAttribute('d')))
      expect(segments.length).toBeGreaterThan(0)
      await expect(active.locator('path.' + part)).toHaveAttribute('d', segments.join(' '))
    }
  }
  const ipaLabels = page.locator('.passageLabels > :first-child')
  const newestFirst = ['Line 3', 'Line 1', 'Line 2']
  await expect(labels).toHaveText(newestFirst)
  await expect(ipaLabels).toHaveText(newestFirst)
  await page.setViewportSize({ width: 320, height: 740 })
  const grid = overview.locator('.overviewLines')
  await expect.poll(() => grid.evaluate((e) => e.scrollTop)).toBe(0)
  // Selecting an older take reveals its chart without changing recency.
  await page.locator('.script ol button').nth(1).click()
  await expect.poll(() => grid.evaluate((e) => e.scrollTop)).toBeGreaterThan(0)
  await expect(labels).toHaveText(newestFirst)
  await expect(ipaLabels).toHaveText(newestFirst)
  await button(page, 'Show all 3 lines').click()
  expect(
    await grid.evaluate((e) => e.scrollHeight <= e.clientHeight && e.scrollWidth <= e.clientWidth),
  ).toBe(true)
  const lineOne = overview
    .getByRole('button', { name: /Inspect pitch for sentence 1/ })
    .locator('.overviewPlot')
  const bounds = await lineOne.boundingBox()
  await lineOne.click({ position: { x: bounds.width * 0.86, y: 30 } })
  await expect(page.locator('#pitch-comparison')).toBeFocused()
  await expect(page.locator('.sentence')).toContainText('Sentence 1 of 3')
  await expect(page.locator('.cursor.reference')).toBeInViewport()
  const cursor = (locator) => locator.evaluate((el) => parseFloat(el.style.left) / 100)
  expect(await cursor(page.locator('.cursor.reference'))).toBeCloseTo(0.86, 2)
  expect(await cursor(lineOne.locator('i.reference'))).toBeCloseTo(0.86, 2)
  expect(await page.locator('.pitchWindow').evaluate((el) => el.scrollLeft)).toBeGreaterThan(0)
  expect(await page.evaluate(() => window.starts)).toEqual([])
  await button(page, 'Play').click()
  await expect.poll(() => page.evaluate(() => window.starts[0]?.offset)).toBeGreaterThan(1)
  await page.keyboard.press('Escape')
  await overview.getByRole('button', { name: /Inspect pitch for sentence 2/ }).press('Enter')
  await expect(page.locator('#pitch-comparison')).toBeFocused()
  await expect(page.locator('.sentence')).toContainText('Sentence 2 of 3')
  await expect(button(page, 'Replay my recording')).toBeEnabled()
  await page.locator('input[type=file]').setInputFiles({
    name: 'retry.wav',
    mimeType: 'audio/wav',
    buffer: await example(request, lines[1]),
  })
  const afterRetry = ['Line 2', 'Line 3', 'Line 1']
  await expect(labels).toHaveText(afterRetry)
  await expect(ipaLabels).toHaveText(afterRetry)
  await page.reload()
  await expect(labels).toHaveText(afterRetry)
  await expect(ipaLabels).toHaveText(afterRetry)
  await expect(plots.locator('path.take')).toHaveCount(3)
  expect(await page.pageErrors()).toEqual([])
})

test('pitch words follow each voice independently and compare the right repeated word', async ({
  page,
  request,
}) => {
  const text = 'I think we should think about it again tomorrow.'
  const raw = await request.post('/api/reference', { data: { text, voice: 'af_bella', speed: 1 } })
  const reference = await raw.json()
  await observePlayback(page)
  await page.goto('/#studio')
  await button(page, 'New script').click()
  await page.getByLabel('Practice text').fill(text)
  await button(page, 'Start practice').click()
  const top = button(page, 'Reference, word 5, think')
  const bottom = button(page, 'Your take, word 5, think')
  const toggle = page.getByLabel('Show words')
  await expect(toggle).toBeChecked()
  await expect(page.locator('.pitchWords.reference button')).toHaveCount(9)
  await expect(page.locator('.pitchWords.take')).toHaveCount(0)
  await top.click()
  await expect.poll(() => page.evaluate(() => window.starts.length)).toBe(1)
  expect(await page.evaluate(() => window.starts[0].offset)).toBeCloseTo(
    reference.words[4].start,
    3,
  )
  await button(page, 'Stop playback').click()

  // Insert a pause before the second "think" without altering either occurrence.
  const wav = Buffer.from(reference.audio, 'base64')
  const rate = wav.readUInt32LE(24)
  const cut = 44 + 2 * Math.round(rate * reference.words[3].bounds[1])
  const delayed = Buffer.concat([wav.subarray(0, cut), Buffer.alloc(rate * 2), wav.subarray(cut)])
  delayed.writeUInt32LE(delayed.length - 8, 4)
  delayed.writeUInt32LE(delayed.length - 44, 40)
  const ready = page.waitForResponse('**/api/take')
  await page
    .locator('input[type=file]')
    .setInputFiles({ name: 'delayed.wav', mimeType: 'audio/wav', buffer: delayed })
  const take = await (await ready).json()
  await button(page, 'View pitch comparison').click()
  await bottom.hover()
  const current = (part) => page.locator('.pitchWords.' + part + ' [aria-current]')
  await expect(current('reference')).toHaveAccessibleName('Reference, word 5, think')
  await expect(current('take')).toHaveAccessibleName('Your take, word 5, think')
  const fractions = ([a, b], profile) => [
    (a - profile.start) / profile.summary.duration,
    (b - a) / profile.summary.duration,
  ]
  const [rl, rw] = fractions(reference.words[4].bounds, reference.profile)
  const [tl, tw] = fractions(take.pronunciation.words[4].bounds, take.profile)
  expect(tl - rl).toBeGreaterThan(0.08)
  for (const [part, left, width] of [
    ['reference', rl, rw],
    ['take', tl, tw],
  ]) {
    const rect = page.locator('.pitchHighlight.' + part + ' clipPath rect')
    expect(Number(await rect.getAttribute('x')) / 1000).toBeCloseTo(left, 4)
    expect(Number(await rect.getAttribute('width')) / 1000).toBeCloseTo(width, 4)
  }
  await bottom.click()
  await expect(page.getByLabel('Word to practice')).toHaveValue('4')
  await expect(page.getByLabel('Playback source')).toHaveValue('word')
  await expect.poll(() => page.evaluate(() => window.starts.length)).toBe(3)
  const [, a, b] = await page.evaluate(() => window.starts)
  expect(a.offset).toBeCloseTo(reference.words[4].start, 3)
  expect(b.offset).toBeCloseTo(take.pronunciation.words[4].start, 3)

  await page.mouse.move(0, 0)
  await page.getByLabel('Playback source').selectOption('together')
  const lead = Math.min(0.01, reference.profile.start, take.profile.start)
  const seek = page.getByRole('slider', { name: 'Playback position' })
  await seek.fill(String(lead + (rl + rw / 2) * reference.profile.summary.duration))
  await expect(top).toHaveAttribute('aria-current', 'true')
  await expect(current('take')).toHaveCount(0)
  await seek.fill(String(lead + (tl + tw / 2) * take.profile.summary.duration))
  await expect(bottom).toHaveAttribute('aria-current', 'true')
  await expect(top).not.toHaveAttribute('aria-current', 'true')
  await toggle.uncheck()
  await expect(page.locator('.pitchWords, .pitchHighlight')).toHaveCount(0)
  await expect(page.locator('.cursor')).toHaveCount(2)
  await toggle.check()
  await expect(bottom).toHaveAttribute('aria-current', 'true')
  await button(page, 'Stop playback').click()
  await button(page, 'Reference, word 2, think').press('Enter')
  await expect(page.getByLabel('Word to practice')).toHaveValue('1')
})

test('dense pitch labels remain readable on a phone and follow a seek within the chart', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 760 })
  await page.goto('/#studio')
  await button(page, 'New script').click()
  await page
    .getByLabel('Practice text')
    .fill(
      'What a beautiful day for a long walk along the river with a few friends from school, a picnic and a book to read while the sun sets over the mountains.',
    )
  await button(page, 'Start practice').click()
  const row = page.locator('.pitchWords.reference')
  await expect(row).toBeVisible()
  await page.evaluate(() => document.fonts.ready)
  await expect
    .poll(() =>
      row.evaluate((el) => {
        const boxes = [...el.querySelectorAll('button')].map((b) => b.getBoundingClientRect())
        return boxes.length > 20 && boxes.every((b, i) => !i || b.left >= boxes[i - 1].right)
      }),
    )
    .toBe(true)
  const window = page.locator('.pitchWindow')
  const slider = page.getByRole('slider', { name: 'Playback position' })
  await slider.fill(String(0.85 * Number(await slider.getAttribute('max'))))
  await expect.poll(() => window.evaluate((el) => el.scrollLeft)).toBeGreaterThan(0)
  await expect(page.locator('.cursor')).toBeInViewport()
  await page.getByLabel('Show words').uncheck()
  expect(
    await window.evaluate(
      (el) => el.scrollWidth <= el.clientWidth + 2 && document.body.scrollWidth <= innerWidth,
    ),
  ).toBe(true)
})

test('local progress survives reload and reopening, and clearing a script isolates history', async ({
  page,
  request,
  context,
}) => {
  await page.goto('/#studio')
  await expect(page.locator('.library button')).toHaveCount(2)
  const lecture = 'University classroom'
  const paper = 'Paper presentation session'
  const record = async (target, text, number) => {
    await expect(target.locator('.graph')).toBeVisible()
    await target.locator('input[type=file]').setInputFiles({
      name: 'practice.wav',
      mimeType: 'audio/wav',
      buffer: await example(request, text),
    })
    await expect(target.locator('.practiceReport header')).toContainText('Take ' + number)
  }
  await record(page, 'Good morning, everyone.', 1)
  await page.locator('.soundProfile summary').click()
  await page.getByLabel('Remember sound counts on this device').check()
  await button(page, 'Next sentence').click()
  await button(page, paper).click()
  await record(page, 'Welcome to this afternoon’s session on teaching and learning.', 1)
  await page
    .getByLabel('Jump to section')
    .selectOption({ label: 'Host · Keeping time and closing' })
  await expect(page.locator('.sentence p')).toHaveText('We have time for one last question.')
  await page.reload()
  await expect(button(page, paper)).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('.sentence p')).toHaveText('We have time for one last question.')
  await expect(page.locator('.progress')).toContainText('1 of 92 practiced')
  await expect(page.locator('.script li:first-child button')).toHaveClass(/done/)
  await expect(page.locator('.soundProfile summary')).toContainText('2 takes')
  expect(await context.cookies()).toEqual([])
  const persisted = await page.evaluate(() => localStorage.getItem('speaking-coach.practice.v1'))
  expect(persisted).not.toMatch(/"audio"|"pcm"|"buffer"|"points"|Good morning/)
  await button(page, 'Clear history for ' + paper).click()
  await expect(page.getByRole('dialog')).toContainText(paper)
  await button(page, 'Cancel').click()
  await expect(page.locator('.progress')).toContainText('1 of 92 practiced')
  await button(page, 'Clear history for ' + paper).click()
  await button(page, 'Clear history').click()
  await expect(page.locator('.progress')).toContainText('0 of 92 practiced')
  expect(await archivedKeys(page)).toEqual([[['lecture', 0]], [['lecture', 0]]])
  await expect(page.locator('.sentence span')).toHaveText('Host · Sentence 1 of 92')
  await expect(page.locator('.soundProfile summary')).toContainText('1 take')
  await page.close()
  const again = await context.newPage()
  await again.goto('/#studio')
  await expect(again.locator('.progress')).toContainText('0 of 92 practiced')
  await expect(again.locator('.soundProfile summary')).toContainText('1 take')
  await button(again, lecture).click()
  await expect(again.locator('.sentence span')).toHaveText('Sentence 2 of 80')
  await expect(again.locator('.progress')).toContainText('1 of 80 practiced')
  await button(again, 'Previous sentence').click()
  await expect(again.locator('.practiceReport header')).toContainText('Take 1')
  await expect(button(again, 'Replay my recording')).toBeEnabled()
  await record(again, 'Good morning, everyone.', 2)
  await expect(again.locator('.scorecard')).toContainText('Changes since your last take')
  await button(again, 'Clear history for ' + lecture).click()
  await button(again, 'Clear history').click()
  await expect(button(again, 'Replay my recording')).toHaveCount(0)
  await expect(again.locator('.progress')).toContainText('0 of 80 practiced')
  await expect(again.locator('.soundProfile summary')).toContainText('0 takes')
  expect(await archivedKeys(again)).toEqual([[], []])
})

test('long scripts are editable, custom scripts and settings persist, and a reset keeps the text', async ({
  page,
}) => {
  await page.goto('/#studio')
  await page.getByLabel('Show words').uncheck()
  await page.getByLabel('AI voice').selectOption('am_michael')
  await page.getByLabel('Speaking speed').selectOption('0.8')
  await button(page, 'Paper presentation session').click()
  await button(page, 'Edit').click()
  await expect(button(page, 'Start practice')).toBeEnabled()
  const text = await page.getByLabel('Practice text').inputValue()
  expect(text.split('\n')).toHaveLength(92)
  await page.getByLabel('Script title').fill('My next talk')
  await button(page, 'Start practice').click()
  await button(page, 'Next sentence').click()
  await page.reload()
  await expect(button(page, 'My next talk')).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('.sentence span')).toHaveText('Sentence 2 of 92')
  await expect(page.getByLabel('Show words')).not.toBeChecked()
  await expect(page.getByLabel('AI voice')).toHaveValue('am_michael')
  await expect(page.getByLabel('Speaking speed')).toHaveValue('0.8')
  await button(page, 'Clear history for My next talk').click()
  await button(page, 'Clear history').click()
  await expect(page.locator('.sentence span')).toHaveText('Sentence 1 of 92')
  await page.reload()
  await expect(page.locator('.sentence span')).toHaveText('Sentence 1 of 92')
  await button(page, 'Edit').click()
  await expect(page.getByLabel('Practice text')).toHaveValue(text)
  await button(page, 'Cancel').click()
  await page.evaluate(() => localStorage.setItem('unrelated', 'keep'))
  await button(page, 'Clear session').click()
  await page.getByRole('dialog').getByRole('button', { name: 'Clear session' }).click()
  await expect(page.locator('.library button')).toHaveCount(2)
  await page.reload()
  await expect(page.locator('.library button')).toHaveCount(2)
  await expect(page.locator('.sentence span')).toHaveText('Sentence 1 of 80')
  await expect(page.getByLabel('Show words')).toBeChecked()
  expect(await page.evaluate(() => Object.keys(localStorage))).toEqual(['unrelated'])
})

test('blocked or invalid browser storage does not prevent practicing', async ({ page }) => {
  await page.goto('/#studio')
  await page.evaluate(() => localStorage.setItem('speaking-coach.practice.v1', '{broken'))
  await page.reload()
  await expect(page.locator('.sentence span')).toHaveText('Sentence 1 of 80')
  await page.addInitScript(() =>
    Object.defineProperty(window, 'localStorage', {
      get() {
        throw new Error('no storage')
      },
    }),
  )
  await page.reload()
  await expect(page.getByRole('alert')).toContainText('Couldn’t update')
  await button(page, 'Next sentence').click()
  await expect(page.locator('.sentence span')).toHaveText('Sentence 2 of 80')
  await expect(button(page, 'Listen')).toBeEnabled()
})

test('older aggregate sound counts survive a single script reset and clear with the full session', async ({
  page,
}) => {
  await page.goto('/#studio')
  await page.evaluate(() =>
    localStorage.setItem(
      'speaking-coach.sound-counts.v1',
      JSON.stringify({
        takes: 3,
        pairs: [{ expected: 'θ', detected: 's', count: 4, takes: 2 }],
      }),
    ),
  )
  await page.reload()
  await expect(page.locator('.soundProfile summary')).toContainText('3 takes')
  await button(page, 'Clear history for University classroom').click()
  await button(page, 'Clear history').click()
  await expect(button(page, 'Clear session')).toBeEnabled()
  await page.reload()
  await expect(page.locator('.soundProfile summary')).toContainText('3 takes')
  expect(
    await page.evaluate(() => localStorage.getItem('speaking-coach.sound-counts.v1')),
  ).toBeNull()
  await button(page, 'Clear session').click()
  await page.getByRole('dialog').getByRole('button', { name: 'Clear session' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.reload()
  await expect(page.locator('.graph')).toBeVisible()
  await expect(page.locator('.soundProfile')).toHaveCount(0)
  expect(await page.evaluate(() => localStorage.length)).toBe(0)
})

// Inspect keys in both stores. Removing a mark alone must never count as erasing audio.
async function archivedKeys(page) {
  return page.evaluate(async () => {
    const result = (request) =>
      new Promise((resolve, reject) => {
        request.onsuccess = () => resolve(request.result)
        request.onerror = () => reject(request.error)
      })
    const db = await result(indexedDB.open('speaking-coach.takes'))
    try {
      const stores = ['reports', 'audio']
      const tx = db.transaction(stores)
      return await Promise.all(stores.map((name) => result(tx.objectStore(name).getAllKeys())))
    } finally {
      db.close()
    }
  })
}

test('the current report, pitch, reference and both scores survive a retry and reload', async ({
  page,
  request,
}) => {
  await observePlayback(page)
  await page.goto('/#studio')
  const text = 'Good morning, everyone.'
  const file = { name: 'example.wav', mimeType: 'audio/wav', buffer: await example(request, text) }
  await expect(page.locator('.graph')).toBeVisible()
  const report = page.locator('.practiceReport')
  const history = report.locator('.scoreHistory')
  for (const number of [1, 2]) {
    await page.locator('input[type=file]').setInputFiles(file)
    await expect(report.locator('header')).toContainText('Take ' + number)
  }
  const snapshot = () =>
    page.evaluate(() => ({
      overview: Array.from(document.querySelectorAll('.overviewPlot path.curve'), (el) =>
        el.getAttribute('d'),
      ),
      curves: Array.from(document.querySelectorAll('.plot path.curve'), (el) =>
        el.getAttribute('d'),
      ),
      report: Array.from(
        document.querySelectorAll('.scorecard,.nextTake,.rhythmPanel,.scoreHistory,.passageIPA'),
        (el) => el.textContent,
      ),
    }))
  const original = await snapshot()
  expect(original.overview).toHaveLength(2)
  expect(original.curves.length).toBeGreaterThan(1)
  expect(original.report).toHaveLength(5)
  const keys = [['lecture', 0]]
  expect(await archivedKeys(page)).toEqual([keys, keys])
  const requests = []
  page.on('request', (req) => {
    if (
      req.url().endsWith('/api/take') ||
      (req.url().endsWith('/api/reference') && req.postDataJSON().text === text)
    )
      requests.push(req.url())
  })
  await page.reload()
  await expect(report.locator('header')).toContainText('Take 2')
  expect(await snapshot()).toEqual(original)
  await button(page, 'Play together').click()
  await expect.poll(() => page.evaluate(() => window.starts.length)).toBe(2)
  await page.keyboard.press('Escape')
  expect(requests).toEqual([])
  await history.locator('summary').click()
  await expect(history.locator('tbody th')).toHaveText([/#2 · Bella/, /#1 · Bella/])
  await expect(history.locator('tbody td')).toHaveCount(10)
  await page.setViewportSize({ width: 320, height: 740 })
  expect(
    await history
      .locator('.historyTable')
      .evaluate(
        (el) => el.scrollWidth <= el.clientWidth && document.body.scrollWidth <= innerWidth,
      ),
  ).toBe(true)
  await page.getByLabel('Speaking speed').selectOption('0.8')
  await button(page, 'Continue').click()
  await expect(button(page, 'Replay my recording')).toHaveCount(0)
  await page.reload()
  await button(page, 'Review saved take').click()
  await expect(page.getByLabel('Speaking speed')).toHaveValue('1')
  await expect(button(page, 'Replay my recording')).toBeEnabled()
  await expect(report.locator('header')).toContainText('Take 2')
})

test('a script rename keeps the archive, editing sentences and clearing the session erase it', async ({
  page,
  request,
}) => {
  await page.goto('/#studio')
  const text = 'Good morning, everyone.'
  const file = { name: 'sample.wav', mimeType: 'audio/wav', buffer: await example(request, text) }
  async function record() {
    await expect(page.locator('.graph')).toBeVisible()
    await page.locator('input[type=file]').setInputFiles(file)
    await expect(button(page, 'Replay my recording')).toBeEnabled()
  }
  await record()
  await button(page, 'New script').click()
  await page.getByLabel('Practice text').fill(text)
  await button(page, 'Start practice').click()
  await record()
  const keys = await archivedKeys(page)
  expect(keys[0]).toHaveLength(2)
  await button(page, 'Edit').click()
  await page.getByLabel('Script title').fill('My greeting')
  await button(page, 'Start practice').click()
  await expect(button(page, 'My greeting')).toBeVisible()
  await page.reload()
  await expect(button(page, 'Replay my recording')).toBeEnabled()
  expect(await archivedKeys(page)).toEqual(keys)
  await button(page, 'Edit').click()
  await page.getByLabel('Practice text').fill('Good afternoon, everyone.')
  await button(page, 'Start practice').click()
  await expect(page.locator('.sentence p')).toHaveText('Good afternoon, everyone.')
  await expect(button(page, 'Replay my recording')).toHaveCount(0)
  expect(await archivedKeys(page)).toEqual([[['lecture', 0]], [['lecture', 0]]])
  await button(page, 'Clear session').click()
  await page.getByRole('dialog').getByRole('button', { name: 'Clear session' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  expect(await archivedKeys(page)).toEqual([[], []])
})

test('a failed audio write keeps the previous report and recording together', async ({
  page,
  request,
}) => {
  await page.goto('/#studio')
  const file = { name: 'sample.wav', mimeType: 'audio/wav', buffer: await example(request) }
  await expect(page.locator('.graph')).toBeVisible()
  const header = page.locator('.practiceReport header')
  const upload = () => page.locator('input[type=file]').setInputFiles(file)
  await upload()
  await expect(header).toContainText('Take 1')
  await page.evaluate(() => {
    const put = IDBObjectStore.prototype.put
    IDBObjectStore.prototype.put = function (...args) {
      if (this.name === 'audio') throw new DOMException('Out of space', 'QuotaExceededError')
      return put.apply(this, args)
    }
  })
  await upload()
  await expect(header).toContainText('Take 2')
  await expect(page.getByRole('alert')).toContainText('this tab only')
  await expect(button(page, 'Replay my recording')).toBeEnabled()
  await page.reload()
  await expect(header).toContainText('Take 1')
  await expect(button(page, 'Replay my recording')).toBeEnabled()
  await expect(page.locator('.scoreHistory')).toHaveCount(0)
})

test('with IndexedDB blocked the tab can replay audio and the saved numeric result migrates on retry', async ({
  page,
  request,
}) => {
  await page.goto('/#studio')
  await expect(page.locator('.graph')).toBeVisible()
  const file = { name: 'sample.wav', mimeType: 'audio/wav', buffer: await example(request) }
  await page.evaluate(() => {
    Object.defineProperty(window, 'indexedDB', {
      get() {
        throw new DOMException('Disabled', 'SecurityError')
      },
    })
  })
  const upload = () => page.locator('input[type=file]').setInputFiles(file)
  await upload()
  await expect(page.getByRole('alert')).toContainText('this tab only')
  await button(page, 'Next sentence').click()
  await button(page, 'Previous sentence').click()
  await expect(button(page, 'Replay my recording')).toBeEnabled()
  // New summaries include a date for Home. Simulate an older undated Studio
  // summary to retain coverage for migration of numeric-only attempts.
  const date = await page.evaluate(() => {
    const key = 'speaking-coach.practice.v1'
    const state = JSON.parse(localStorage.getItem(key))
    const attempt = state.sessions[0].history[0][1]
    const date = attempt.recordedAt
    delete attempt.recordedAt
    localStorage.setItem(key, JSON.stringify(state))
    return date
  })
  expect(date).toBeGreaterThan(0)
  await page.reload()
  await expect(page.locator('.advice')).toContainText('Last practice · Take 1')
  await expect(button(page, 'Replay my recording')).toHaveCount(0)
  await expect(page.locator('.graph')).toBeVisible()
  await upload()
  await expect(page.locator('.practiceReport header')).toContainText('Take 2')
  await page.reload()
  await page.locator('.scoreHistory summary').click()
  await expect(page.locator('.historyTable tbody th').last()).toContainText('Earlier practice')
  await expect(page.locator('.scorecard')).toContainText('Changes since your last take')
})

test('favorites work before recording and practice a filtered queue across scripts', async ({
  page,
}) => {
  await observePlayback(page)
  await page.goto('/#studio')
  const favorite = button(page, 'Add to favorites')
  const myFavorites = page.locator('.favoritesNav')
  await myFavorites.click()
  await expect(page.getByText('Save a phrase for later')).toBeVisible()
  await button(page, 'Back to studio').click()
  await favorite.click()
  await page.reload()
  await expect(myFavorites).toHaveAccessibleName('My favorites (1)')
  await expect(page.locator('.script .current .savedStar')).toBeVisible()
  await button(page, 'Next sentence').click()
  await favorite.click()
  await button(page, 'Paper presentation session').click()
  await favorite.click()
  await button(page, 'Next sentence').click()
  await page.getByLabel('Speaking speed').selectOption('0.8')
  await myFavorites.click()
  const cards = page.getByRole('article')
  await expect(cards).toHaveCount(3)
  await expect(cards.first()).toContainText('Paper presentation session')
  await expect(button(cards.first(), 'Play my latest recording')).toBeDisabled()
  const search = page.getByLabel('Search phrases')
  await search.pressSequentially('HEAR ME')
  await expect(cards).toHaveCount(1)
  await button(cards, 'Play reference').click()
  await expect.poll(() => page.evaluate(() => window.starts.length)).toBe(1)
  await button(cards, 'Stop reference').click()
  await page.getByLabel('Filter by source').selectOption('paper')
  await expect(cards).toHaveCount(0)
  await button(page, 'Clear filters').click()
  await page.getByLabel('Filter by source').selectOption('lecture')
  await button(page, 'Shuffle').click()
  await expect(page.locator('.favoriteQueue li')).toHaveCount(2)
  await expect(page.locator('.favoriteQueue')).not.toContainText('Paper presentation session')
  await myFavorites.click()
  await expect(page.getByLabel('Filter by source')).toHaveValue('lecture')
  await page.getByLabel('Filter by source').selectOption('')
  await button(page, 'Practice all').click()
  await expect(page.locator('.favoriteSource')).toContainText('Favorite 1 of 3')
  await page.keyboard.press('ArrowRight')
  await expect(page.locator('.sentence p')).toHaveText('Can you hear me at the back?')
  await button(page, 'Next favorite').click()
  await expect(page.locator('.sentence p')).toHaveText('Good morning, everyone.')
  await expect(button(page, 'Next favorite')).toBeDisabled()
  await page.getByLabel('Speaking speed').selectOption('1.1')
  await button(page, 'Previous favorite').click()
  await button(page, 'Remove from favorites').click()
  await expect(myFavorites).toHaveAccessibleName('My favorites (2)')
  await expect(page.locator('.sentence p')).toHaveText('Good morning, everyone.')
  await button(page, 'Exit favorites').click()
  await expect(page.locator('.sentence span')).toHaveText('Host · Sentence 2 of 92')
  await expect(page.getByLabel('Speaking speed')).toHaveValue('0.8')
  await button(page, 'University classroom').click()
  await expect(page.locator('.sentence span')).toHaveText('Sentence 2 of 80')
  await expect(favorite).toBeEnabled()
})

test('a shuffled review has its own saved position, controls and order after reload', async ({
  page,
}) => {
  await page.goto('/#studio')
  await button(page, 'Add to favorites').click()
  await button(page, 'Next sentence').click()
  await button(page, 'Add to favorites').click()
  await button(page, 'Next sentence').click()
  await page.locator('.favoritesNav').click()
  await button(page, 'Shuffle').click()
  await button(page, 'Next favorite').click()
  await page.getByLabel('Speaking speed').selectOption('0.8')
  const queue = await page.locator('.favoriteQueue li').allTextContents()
  const current = await page.locator('.sentence p').textContent()
  await button(page, 'Exit favorites').click()
  await expect(page.locator('.sentenceLabel')).toContainText('Sentence 3 of')
  await expect(page.getByLabel('Speaking speed')).toHaveValue('1')
  await page.reload()
  await page.locator('.favoritesNav').click()
  await button(page, 'Continue review · 2 of 2').click()
  await expect(page.locator('.sentence p')).toHaveText(current)
  await expect(page.locator('.favoriteQueue li')).toHaveText(queue)
  await expect(page.getByLabel('Speaking speed')).toHaveValue('0.8')
})

test('favorite history shares the original take, pitch, scores and retry across reloads', async ({
  page,
  request,
}) => {
  test.setTimeout(45000)
  await observePlayback(page)
  const file = { name: 'practice.wav', mimeType: 'audio/wav', buffer: await example(request) }
  await page.goto('/#studio')
  await expect(button(page, 'Listen')).toBeEnabled()
  await page.locator('input[type=file]').setInputFiles(file)
  await expect(page.locator('.scorecard')).toBeVisible()
  await button(page, 'Add to favorites').click()
  await button(page, 'Paper presentation session').click()
  await button(page, 'Add to favorites').click()
  await page.getByLabel('Speaking speed').selectOption('1.1')
  await button(page, 'Continue').click()
  await page.reload()
  await page.locator('.favoritesNav').click()
  const first = page.getByRole('article').first()
  await page.getByLabel('Sort favorites').selectOption('oldest')
  await expect(first).toContainText('Not practiced yet')
  await page.getByLabel('Sort favorites').selectOption('score')
  await expect(first).toContainText('1 take · Last practiced')
  await expect(first.locator('dd')).toHaveCount(3)
  await button(first, 'Play my latest recording').click()
  await expect.poll(() => page.evaluate(() => window.starts.length)).toBe(1)
  await button(first, 'Play reference').click()
  await expect.poll(() => page.evaluate(() => window.starts.length)).toBe(2)
  await button(first, 'Practice').click()
  await expect(page.getByLabel('Speaking speed')).toHaveValue('1')
  await expect(button(page, 'Replay my recording')).toBeEnabled()
  await page.locator('input[type=file]').setInputFiles(file)
  await expect(page.locator('.practiceReport header')).toContainText('Take 2')
  await button(page, 'Exit favorites').click()
  await expect(page.getByLabel('Speaking speed')).toHaveValue('1.1')
  await page.reload()
  await page.locator('.favoritesNav').click()
  const card = page.getByRole('article', { name: 'University classroom, sentence 1' })
  await button(card, 'History').click()
  await expect(card.locator('tbody tr')).toHaveCount(2)
  await expect(card.locator('tbody tr').first()).toContainText('#2')
  await expect(card.locator('.curve')).toHaveCount(2)
  await expect(card.locator('.favoriteTip')).not.toBeEmpty()
  for (const width of [320, 375, 768, 1280]) {
    await page.setViewportSize({ width, height: 800 })
    expect(await page.evaluate(() => document.body.scrollWidth <= innerWidth)).toBeTruthy()
    expect(await card.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBeTruthy()
  }
  await button(card, 'Remove from favorites').click()
  await button(page, 'Back to studio').click()
  await button(page, 'University classroom').click()
  await button(page, 'Review saved take').click()
  await expect(button(page, 'Replay my recording')).toBeEnabled()
  await expect(page.locator('.scoreHistory tbody tr')).toHaveCount(2)
  await button(page, 'Add to favorites').click()
  await button(page, 'Clear history for University classroom').click()
  await button(page, 'Clear history').click()
  await expect(button(page, 'Remove from favorites')).toBeEnabled()
  await expect(button(page, 'Replay my recording')).toHaveCount(0)
})

test('favorite bookmarks follow unchanged custom sentences across edits', async ({ page }) => {
  await page.goto('/#studio')
  await button(page, 'New script').click()
  await page.getByLabel('Script title').fill('Reordered')
  await page.getByLabel('Practice text').fill('A simple phrase. The next phrase.')
  await button(page, 'Start practice').click()
  await button(page, 'Add to favorites').click()
  await button(page, 'Next sentence').click()
  await button(page, 'Add to favorites').click()
  await button(page, 'Edit').click()
  await page.getByLabel('Practice text').fill('Changed phrase.\nA simple phrase.')
  await button(page, 'Start practice').click()
  await expect(page.locator('.sentence p')).toHaveText('Changed phrase.')
  await page.reload()
  await page.locator('.favoritesNav').click()
  await expect(page.getByRole('article')).toHaveCount(1)
  await expect(page.getByRole('article')).toContainText('A simple phrase.')
  await expect(page.getByRole('article')).toContainText('Sentence 2')
  await button(page, 'Remove from favorites').click()
  await expect(page.getByText('Save a phrase for later')).toBeVisible()
})

test('word bookmarks preserve the selected occurrence, audio and grades across scripts and retries', async ({
  page,
  request,
}) => {
  test.setTimeout(45000)
  const line = 'I think we should think again.'
  const ref = await (
    await request.post('/api/reference', { data: { text: line, voice: 'af_bella', speed: 1 } })
  ).json()
  const file = {
    name: 'example.wav',
    mimeType: 'audio/wav',
    buffer: Buffer.from(ref.audio, 'base64'),
  }
  await observePlayback(page)
  await page.goto('/#studio')
  await button(page, 'New script').click()
  await page.getByLabel('Script title').fill('Word practice')
  await page.getByLabel('Practice text').fill(line)
  await button(page, 'Start practice').click()
  await expect(button(page, 'Listen')).toBeEnabled()
  const response = page.waitForResponse('**/api/take')
  await page.locator('input[type=file]').setInputFiles(file)
  const result = (await (await response).json()).pronunciation
  const first = button(page, 'Practice think, word 2')
  const second = button(page, 'Practice think, word 5')
  await first.click()
  await page.keyboard.press('Escape')
  await expect(first).toBeFocused()
  await button(page, 'Save word').click()
  await expect(first).toHaveAttribute('data-saved', 'true')
  await expect(second).not.toHaveAttribute('data-saved', 'true')
  await second.click({ button: 'right' })
  const popup = page.getByRole('dialog', { name: 'Word actions for think' })
  await expect(popup).toContainText('/θɪŋk/')
  await button(popup, 'Listen').click()
  await expect.poll(() => page.evaluate(() => window.starts.length)).toBe(1)
  await button(popup, 'Compare word').click()
  await expect.poll(() => page.evaluate(() => window.starts.length)).toBe(3)
  const starts = await page.evaluate(() => window.starts)
  for (const s of starts.slice(0, 2)) {
    expect(s.offset).toBeCloseTo(ref.words[4].start, 3)
    expect(s.duration).toBeCloseTo(ref.words[4].end - ref.words[4].start, 3)
  }
  expect(starts[2].offset).toBeCloseTo(result.words[4].start, 3)
  await button(popup, 'Play my word').click()
  await expect.poll(() => page.evaluate(() => window.starts.length)).toBe(4)
  const takeOnly = await page.evaluate(() => window.starts[3])
  expect(takeOnly.offset).toBeCloseTo(result.words[4].start, 3)
  expect(takeOnly.duration).toBeCloseTo(result.words[4].end - result.words[4].start, 3)
  await button(popup, 'Add to favorites').click()
  await expect(popup).toHaveCount(0)
  await expect(second).toHaveAttribute('data-saved', 'true')
  await expect(page.locator('.sentenceLabel .starButton')).toHaveAttribute('aria-pressed', 'false')
  await second.press('Shift+F10')
  await expect(button(popup, 'Remove word from favorites')).toBeEnabled()
  await page.keyboard.press('Escape')
  await expect(popup).toHaveCount(0)
  await button(page, 'University classroom').click()
  await page.reload()
  await button(page, 'My favorites (2)').click()
  await expect(page.getByRole('tab', { name: 'Words 2' })).toHaveAttribute('aria-selected', 'true')
  const card = page.getByRole('article')
  await expect(card).toHaveCount(1)
  await expect(page.getByLabel('Example for think').locator('option')).toHaveCount(2)
  await expect(card.locator('mark')).toHaveText('think')
  await button(card, 'My word').click()
  await expect.poll(() => page.evaluate(() => window.starts.length)).toBe(1)
  expect((await page.evaluate(() => window.starts[0])).offset).toBeCloseTo(result.words[4].start, 3)
  await page.getByLabel('Example for think').selectOption({ index: 1 })
  await button(card, 'Compare word').click()
  await expect.poll(() => page.evaluate(() => window.starts.length)).toBe(3)
  const clips = await page.evaluate(() => window.starts.slice(1))
  expect(clips[0].offset).toBeCloseTo(ref.words[1].start, 3)
  expect(clips[1].offset).toBeCloseTo(result.words[1].start, 3)
  await button(card, 'Details').click()
  await expect(card.locator('.wordGrades>div')).toHaveCount(1)
  await expect(card.locator('.ipaTable')).toBeVisible()
  await button(card, 'Practice').click()
  await expect(page.getByLabel('Word to practice')).toHaveValue('1')
  await expect(first).toHaveAttribute('data-target', 'true')
  await expect(page.locator('.favoriteQueue li')).toHaveCount(2)
  await button(page, 'Home').click()
  await page.reload()
  await expect(page.getByRole('article', { name: 'My favorites' })).toContainText('Word 2 of 2')
  await button(page, 'Continue review').click()
  await expect(page.getByLabel('Word to practice')).toHaveValue('1')
  await button(page, 'Previous favorite').click()
  await expect(page.getByLabel('Word to practice')).toHaveValue('4')
  await page.locator('input[type=file]').setInputFiles(file)
  await expect(page.locator('.practiceReport header')).toContainText('Take 2')
  await expect(page.getByLabel('Word to practice')).toHaveValue('4')
  await button(page, 'Exit favorites').click()
  await expect(page.locator('.sentence p')).toHaveText('Good morning, everyone.')
  await page.locator('.favoritesNav').click()
  await button(card, 'Details').click()
  await expect(card.locator('.wordGrades>div')).toHaveCount(2)
  await button(card, 'Remove word from favorites').click()
  await expect(card).toHaveCount(1)
  await expect(card).toContainText('Word 2')
  await button(card, 'Remove word from favorites').click()
  await expect(page.getByText('Save a word for later')).toBeVisible()
  await button(page, 'Back to studio').click()
  await button(page, 'Word practice').click()
  await expect(page.locator('.practiceReport header')).toContainText('Take 2')
})

test('long press and tap open word feedback on a phone without moving the sentence', async ({
  browser,
  request,
}) => {
  const page = await browser.newPage({
    viewport: { width: 320, height: 680 },
    isMobile: true,
    hasTouch: true,
  })
  try {
    await page.goto('/#studio')
    await expect(button(page, 'Listen')).toBeEnabled()
    await page
      .locator('input[type=file]')
      .setInputFiles({ name: 'take.wav', mimeType: 'audio/wav', buffer: await example(request) })
    const word = button(page, 'Practice morning, word 2')
    await expect(word).toBeVisible()
    await word.scrollIntoViewIfNeeded()
    const bounds = await word.boundingBox()
    const cdp = await page.context().newCDPSession(page)
    const point = { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 }
    const before = await page.evaluate(() => scrollY)
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] })
    const menu = page.getByRole('dialog', { name: 'Word actions for morning' })
    await expect(menu).toBeVisible()
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await expect(menu).toBeInViewport({ ratio: 0.99 })
    await button(menu, 'Add to favorites').tap()
    await expect(word).toHaveAttribute('data-saved', 'true')
    expect(await page.evaluate(() => scrollY)).toBeCloseTo(before, 0)
    await word.tap()
    await expect(menu).toBeInViewport({ ratio: 0.99 })
    await expect(menu.locator('.expected')).toContainText('/ˈmɔɹnɪŋ/')
    await expect(button(menu, 'Remove word from favorites')).toBeVisible()
    expect(await page.evaluate(() => scrollY)).toBeCloseTo(before, 0)
    await button(menu, 'Close').tap()
    await expect(word).toBeFocused()
    await page.locator('.favoritesNav').tap()
    await button(page, 'Details').tap()
    await expect(page.locator('.wordIpa')).toContainText('/ˈmɔɹnɪŋ/')
    expect(await page.evaluate(() => document.body.scrollWidth <= innerWidth)).toBeTruthy()
    expect(
      await page.locator('.wordCard').evaluate((el) => el.scrollWidth <= el.clientWidth),
    ).toBeTruthy()
  } finally {
    await page.close()
  }
})

test('suggested words use low grades and recurring contrasts and ignore uncertain sounds', async ({
  page,
  request,
}) => {
  const file = { name: 'sample.wav', mimeType: 'audio/wav', buffer: await example(request) }
  await page.route('**/api/take', async (route) => {
    const response = await route.fetch()
    const json = await response.json()
    const words = json.pronunciation.words
    for (const word of words) {
      word.grade = 9.6
      for (const s of word.sounds) s.detected = s.expected
    }
    words[0].sounds[0].detected = null
    words[1].grade = 6.4
    words[2].sounds[0].detected = 's'
    await route.fulfill({ response, json })
  })
  await page.goto('/#studio')
  await expect(button(page, 'Listen')).toBeEnabled()
  for (const n of [1, 2]) {
    await page.locator('input[type=file]').setInputFiles(file)
    await expect(page.locator('.practiceReport header')).toContainText('Take ' + n)
  }
  await page.locator('.favoritesNav').click()
  await page.getByRole('tab', { name: 'Words 0' }).click()
  await button(page, 'Suggested words').click()
  const cards = page.getByRole('article')
  await expect(cards).toHaveCount(2)
  await expect(cards.first()).toContainText('Below 8 on two consecutive takes')
  await expect(cards.last()).toContainText('Recurring difference')
  await expect(cards.locator('h2')).toHaveText(['morning', 'everyone'])
  await page.getByLabel('Filter by target sound').selectOption('m')
  await expect(cards).toHaveCount(1)
  await button(cards, 'Save word').click()
  await button(page, 'Saved words').click()
  await expect(cards).toHaveCount(1)
  await page.getByLabel('Search words').pressSequentially('GOOd')
  await expect(cards).toHaveCount(0)
  await button(page, 'Clear filters').click()
  await expect(cards).toContainText('morning')
  await button(page, 'Back to studio').click()
  await button(page, 'Clear history for University classroom').click()
  await button(page, 'Clear history').click()
  await expect(page.locator('.scorecard')).toHaveCount(0)
  await button(page, 'My favorites (1)').click()
  await expect(button(cards, 'Compare word')).toBeDisabled()
  await expect(button(cards, 'Practice')).toBeEnabled()
  await button(cards, 'Practice').click()
  await expect(page.locator('.sentence mark')).toHaveText('morning')
})

test('word favorites follow an unchanged sentence through edits and expire with a rewritten line', async ({
  page,
  request,
}) => {
  await page.goto('/#studio')
  await button(page, 'New script').click()
  await page.getByLabel('Practice text').fill('Good morning, everyone.')
  await button(page, 'Start practice').click()
  await expect(button(page, 'Listen')).toBeEnabled()
  await page
    .locator('input[type=file]')
    .setInputFiles({ name: 'take.wav', mimeType: 'audio/wav', buffer: await example(request) })
  await page.getByLabel('Word to practice').selectOption('1')
  await button(page, 'Save word').click()
  await button(page, 'Edit').click()
  await page.getByLabel('Practice text').fill('A different line.\nGood morning, everyone.')
  await button(page, 'Start practice').click()
  await expect(page.locator('.sentence p')).toHaveText('A different line.')
  await page.reload()
  await button(page, 'My favorites (1)').click()
  await expect(page.getByRole('article')).toContainText('Sentence 2 · Word 2')
  await expect(page.locator('.wordContext mark')).toHaveText('morning')
  await button(page, 'Back to studio').click()
  await button(page, 'Edit').click()
  await page.getByLabel('Practice text').fill('A different line.\nGood afternoon, everyone.')
  await button(page, 'Start practice').click()
  await expect(button(page, 'My favorites (0)')).toBeVisible()
})
