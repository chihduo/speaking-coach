import { test, expect } from '@playwright/test'
import { heardParts } from '../src/heard.ts'

const button = (page, name) => page.getByRole('button', { name, exact: true })
const auto = (page) => page.getByRole('switch', { name: 'Auto-stop recording' })

test('Heard marks only different spoken tokens and preserves the original transcription', () => {
  const marked = (reference, heard) => {
    const parts = heardParts(reference, heard)
    expect(parts.map((part) => part.text).join('')).toBe(heard)
    return parts.filter((part) => part.mismatch).map((part) => part.text)
  }
  expect(
    marked(
      'Study for one hour or two hours, or life gets in the way.',
      'Study for 1 hour or 2 hours, or life  gets in a way.',
    ),
  ).toEqual(['1', '2', 'a'])
  expect(marked("Let's try that again.", 'LET’S try, that again!')).toEqual([])
  expect(marked("Don't leave.", "Don't just leave!")).toEqual(['just'])
  expect(marked('We are here.', 'We’re here.')).toEqual(['We’re'])
  expect(marked('Very, very good.', 'Very good.')).toEqual([])
  expect(marked('Try it again.', 'Try it it again.')).toEqual(['it'])
  expect(marked('Take a step and take a breath.', 'Take a step, take the breath.')).toEqual(['the'])
  expect(marked('Okay.', '')).toEqual([])
})

test('Settings is reachable on a phone, saves changes and discards drafts', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 })
  await page.goto('/#studio')
  const settings = page.getByRole('navigation').getByRole('button', { name: 'Settings' })
  await expect(settings).toBeInViewport()
  await settings.click()
  const dialog = page.getByRole('dialog', { name: 'Settings' })
  const volume = dialog.getByLabel('My recording volume')
  const words = dialog.getByRole('switch', { name: 'Show words on pitch chart' })
  await expect(auto(page)).not.toBeChecked()
  await auto(page).check()
  await expect(button(page, 'Save settings')).toBeInViewport({ ratio: 1 })
  await button(page, 'Cancel').click()
  await settings.click()
  await expect(auto(page)).not.toBeChecked()
  await auto(page).check()
  await dialog.getByRole('radio', { name: 'Silence' }).check()
  await dialog.getByLabel('Quiet time').selectOption('1.2')
  await volume.selectOption('150')
  await dialog.getByLabel('Video volume').selectOption('200')
  await words.uncheck()
  await button(page, 'Save settings').click()
  await page.reload()
  await settings.click()
  await expect(auto(page)).toBeChecked()
  await expect(dialog.getByRole('radio', { name: 'Silence' })).toBeChecked()
  await expect(dialog.getByLabel('Quiet time')).toHaveValue('1.2')
  await expect(volume).toHaveValue('150')
  await expect(dialog.getByLabel('Video volume')).toHaveValue('200')
  await expect(words).not.toBeChecked()
  await auto(page).uncheck()
  await button(page, 'Save settings').click()
  await page.reload()
  await settings.click()
  await expect(auto(page)).not.toBeChecked()
})

// Feed a reference through a real MediaStream and the recorder's AudioWorklet.
// The test controls when speech starts, resumes and trails into silence.
async function practice(page, request, method, live = false) {
  const res = await request.post('/api/reference', {
    data: { text: 'Good morning, everyone.', voice: 'af_bella', speed: 1 },
  })
  expect(res.ok()).toBeTruthy()
  await page.addInitScript(
    (wav) => {
      navigator.mediaDevices.getUserMedia = async () => {
        const ctx = new AudioContext()
        await ctx.resume()
        const audio = await ctx.decodeAudioData(
          Uint8Array.from(atob(wav), (c) => c.charCodeAt(0)).buffer,
        )
        const out = ctx.createMediaStreamDestination()
        window.stream = out.stream
        window.speak = (loop = false) => {
          const src = ctx.createBufferSource()
          src.buffer = audio
          src.loop = loop
          window.quiet = () => src.stop()
          src.connect(out)
          src.start()
        }
        return out.stream
      }
    },
    (await res.json()).audio,
  )
  const calls = { checks: 0, takes: 0 }
  page.on('request', (req) => {
    if (req.url().endsWith('/api/completion')) calls.checks++
    if (req.url().endsWith('/api/take')) calls.takes++
  })
  await page.goto('/#studio')
  await page.locator('.graph').waitFor()
  await button(page, 'Settings').click()
  await auto(page).check()
  await page.getByRole('radio', { name: method }).check()
  if (method === 'Silence') await page.getByLabel('Quiet time').selectOption('0.8')
  if (live) await page.getByRole('switch', { name: 'Live transcript' }).check()
  await button(page, 'Save settings').click()
  await button(page, 'Record').click()
  await expect(button(page, 'Stop')).toBeVisible()
  await expect(button(page, 'Settings')).toBeDisabled()
  return calls
}

async function recorded(page, calls) {
  await expect(button(page, 'Replay my recording')).toBeEnabled({ timeout: 8000 })
  expect(calls.takes).toBe(1)
  expect(await page.evaluate(() => window.stream.active)).toBe(false)
}

test('Silence waits for speech and finishes locally without partial uploads', async ({
  page,
  request,
}) => {
  const calls = await practice(page, request, 'Silence')
  await page.waitForTimeout(1100) // longer than the selected quiet interval
  await expect(page.getByText(/Waiting for speech/)).toBeVisible()
  await page.evaluate(() => window.speak())
  await recorded(page, calls)
  expect(calls.checks).toBe(0)
})

test('manual Stop wins while Smart is checking a pause', async ({ page, request }) => {
  let release
  const gate = new Promise((resolve) => {
    release = resolve
  })
  await page.route('**/api/completion', async (route) => {
    await gate
    await route.fulfill({ json: { speech: true, complete: true } })
  })
  const calls = await practice(page, request, 'Smart')
  await page.evaluate(() => window.speak())
  await expect.poll(() => calls.checks).toBe(1)
  await button(page, 'Stop').click()
  release()
  await recorded(page, calls)
  await expect(page.locator('.endingReview')).toHaveCount(0)
})

test('Keep recording overrides Smart for one take, R stops it and Discard cancels the next check', async ({
  page,
  request,
}) => {
  const calls = await practice(page, request, 'Smart')
  await page.route('**/api/completion', (route) =>
    route.fulfill({ json: { speech: true, complete: false } }),
  )
  await page.evaluate(() => window.speak())
  await expect(page.getByText(/Stopping in/)).toBeVisible()
  await button(page, 'Keep recording').click()
  await expect(button(page, 'Keep recording')).toHaveCount(0)
  await page.keyboard.press('r')
  await recorded(page, calls)
  await button(page, 'Retry').click()
  await expect(button(page, 'Keep recording')).toBeVisible()
  await page.evaluate(() => window.speak())
  await expect(page.getByText(/Stopping in/)).toBeVisible()
  await button(page, 'Discard').click()
  await recorded(page, calls)
})

test('Smart cancels an incomplete ending on resumed speech and finishes on a match', async ({
  page,
  request,
}) => {
  const calls = await practice(page, request, 'Smart')
  let checks = 0
  await page.route('**/api/completion', (route) => {
    expect(route.request().postDataJSON().text).toBe('Good morning, everyone.')
    expect(route.request().postDataJSON().feedback).toBe('ending')
    const matched = ++checks === 2
    return route.fulfill({
      json: {
        speech: true,
        quiet: true,
        complete: matched,
        matched,
        heard: matched ? 'Good morning, everyone.' : 'Good morning.',
      },
    })
  })
  await page.evaluate(() => window.speak())
  await expect(page.getByText(/Stopping in/)).toBeVisible()
  await expect(page.locator('.heard')).toContainText('Good morning.')
  await expect(page.getByText('Phrase not matched')).toBeVisible()
  await page.evaluate(() => window.speak())
  await expect(page.getByText(/Smart auto-stop · Listening/)).toBeVisible()
  await recorded(page, calls)
  expect(calls.checks).toBe(2)
  await expect(page.getByText('Ending detected')).toBeVisible()
})

test('Smart falls back to quiet time if the local speech provider fails', async ({
  page,
  request,
}) => {
  const calls = await practice(page, request, 'Smart')
  await page.route('**/api/completion', (route) =>
    route.fulfill({ status: 503, json: { detail: 'Unavailable' } }),
  )
  await page.evaluate(() => window.speak())
  await expect(page.getByText(/Using silence/)).toBeVisible()
  await recorded(page, calls)
  await expect(page.getByText('Check unavailable')).toBeVisible()
  await expect(page.getByText(/Stopped after 3/)).toBeVisible()
  expect(calls.checks).toBe(1)
})

test('earlier Smart preferences stay pause-only until live transcription is enabled on this browser', async ({
  page,
}) => {
  await page.goto('/#studio')
  await page.evaluate(() =>
    localStorage.setItem(
      'speaking-coach.recording.v1',
      JSON.stringify({ enabled: true, method: 'smart', quiet: 2 }),
    ),
  )
  await page.reload()
  await button(page, 'Settings').click()
  const live = page.getByRole('switch', { name: 'Live transcript' })
  await expect(auto(page)).toBeChecked()
  await expect(live).not.toBeChecked()
  await live.check()
  await expect(page.getByText(/while you speak and when you pause/)).toBeVisible()
  await button(page, 'Save settings').click()
  await page.reload()
  await button(page, 'Settings').click()
  await expect(live).toBeChecked()
  await page.getByRole('radio', { name: 'Silence' }).check()
  await expect(live).toHaveCount(0)
})

test('the final Heard text highlights the changed word without changing the stop result', async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 360, height: 720 })
  await page.route('**/api/completion', (route) =>
    route.fulfill({
      json: {
        speech: true,
        quiet: true,
        matched: false,
        complete: false,
        heard: 'Good evening, everyone!',
      },
    }),
  )
  const calls = await practice(page, request, 'Smart', true)
  await page.evaluate(() => window.speak())
  await recorded(page, calls)
  const heard = page.locator('.heard')
  await expect(heard).toHaveText('Heard Good evening, everyone!')
  await expect(heard.locator('mark')).toHaveText(['evening'])
  await expect(heard.locator('mark')).toBeVisible()
  await expect(page.getByText('Phrase not matched')).toBeVisible()
  await expect(page.locator('.sentence p')).toHaveText('Good morning, everyone.')
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await button(page, 'Retry').click()
  await expect(page.locator('.heard mark')).toHaveCount(0)
  await button(page, 'Discard').click()
})

test('live words update during speech, but a full preview cannot finish the take', async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 360, height: 720 })
  const calls = await practice(page, request, 'Smart', true)
  let previews = 0
  let endings = 0
  await page.route('**/api/completion', (route) => {
    const { feedback } = route.request().postDataJSON()
    const preview = feedback === 'preview'
    if (preview) previews++
    else endings++
    const partial = preview && previews === 1
    return route.fulfill({
      json: {
        speech: true,
        quiet: !preview,
        matched: !partial,
        complete: !preview,
        heard: partial
          ? 'Good evening'
          : preview
            ? 'Good morning everyone'
            : 'Good morning to everyone.',
      },
    })
  })
  await page.waitForTimeout(800)
  expect(calls.checks).toBe(0)
  await page.evaluate(() => window.speak(true))
  const heard = page.locator('.heard')
  await expect(heard).toContainText('Good evening')
  await expect(heard.locator('mark')).toHaveCount(0)
  await expect(heard).toContainText('Good morning everyone')
  await expect(page.getByText('Possible ending')).toBeVisible()
  await expect(button(page, 'Stop')).toBeEnabled()
  expect(endings).toBe(0)
  expect(calls.takes).toBe(0)
  await page.evaluate(() => window.quiet())
  await recorded(page, calls)
  expect(endings).toBe(1)
  await expect(heard).toContainText('Good morning to everyone.')
  await expect(heard.locator('mark')).toHaveText(['to'])
  await expect(page.getByText('Ending detected')).toBeVisible()
  await expect(page.locator('.endingReview dl')).not.toBeVisible()
  await page.locator('.endingReview summary').click()
  await expect(page.locator('.endingReview dd')).toHaveText(['Matched', 'Confirmed', 'Confirmed'])
  await expect(page.getByText(/Stopped after/)).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain(
    'Good morning to everyone.',
  )
  await button(page, 'Dismiss auto-stop result').click()
  await expect(heard).toHaveCount(0)
  await button(page, 'Retry').click()
  await expect(heard).toContainText('Words will appear here')
  await button(page, 'Discard').click()
  await expect(heard).toHaveCount(0)
})

test('a matching preview stays distinct from a rejected pause and the completed ending', async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 320, height: 700 })
  const calls = await practice(page, request, 'Smart', true)
  await page.route('**/api/completion', (route) => {
    const preview = route.request().postDataJSON().feedback === 'preview'
    return route.fulfill({
      json: {
        speech: true,
        quiet: false,
        complete: false,
        matched: preview,
        heard: preview ? 'Good morning, everyone.' : '',
        pause: preview ? undefined : { quietMs: 64, requiredMs: 192 },
      },
    })
  })
  await page.route('**/api/take', async (route) => {
    const response = await route.fetch()
    const json = await response.json()
    const sound = json.pronunciation.words.at(-1).sounds.at(-1)
    sound.detected = sound.expected
    await route.fulfill({ response, json })
  })
  await page.evaluate(() => window.speak())
  await expect(page.getByText('Possible ending')).toBeVisible()
  await expect(page.getByText('Pause not confirmed')).toBeVisible()
  await recorded(page, calls)
  await expect(page.locator('.heard strong')).toHaveText('Earlier preview')
  await expect(page.locator('.heard')).toContainText('Good morning, everyone.')
  const review = page.locator('.endingReview')
  await expect(review.locator('dd')).toHaveText(['Preview matched', '64 of 192 ms', 'Not checked'])
  await expect(review).toContainText('quiet beat')
  await expect(review.locator('.finalPhone b')).toHaveText(['/n/', '/n/'])
  await expect(review).toContainText('Keep it natural')
  await expect(review).not.toContainText('Try /')
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await button(review, 'Compare endings').click()
  await expect(page.getByLabel('Playback source')).toHaveValue('endings')
  await button(review, 'Stop comparison').click()
  await review.locator('summary').click()
  await expect(review.locator('dl')).not.toBeVisible()
  await button(page, 'Dismiss auto-stop result').click()
  await expect(review).toHaveCount(0)
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain('quietMs')
})

test('a late preview cannot replace a pause check or keep the mic open', async ({
  page,
  request,
}) => {
  const calls = await practice(page, request, 'Smart', true)
  let release
  const gate = new Promise((resolve) => {
    release = resolve
  })
  await page.route('**/api/completion', async (route) => {
    const preview = route.request().postDataJSON().feedback === 'preview'
    if (preview) await gate
    await route.fulfill({
      json: {
        speech: true,
        quiet: true,
        matched: true,
        complete: false,
        heard: preview ? 'Stale words' : 'Good morning, everyone.',
        timing: { status: 'late', gapMs: 140, toleranceMs: 60 },
      },
    })
  })
  await page.route('**/api/take', async (route) => {
    const response = await route.fetch()
    const json = await response.json()
    const last = json.pronunciation.words.at(-1)
    last.practice = 0 // The review should use the last phone, not the word's suggested one.
    Object.assign(last.sounds.at(-1), { detected: 'ŋ', tip: 'Touch the ridge behind your teeth.' })
    await route.fulfill({ response, json })
  })
  await page.evaluate(() => window.speak())
  await expect(page.getByText('Final sound unclear')).toBeVisible()
  release()
  await recorded(page, calls)
  await expect(page.locator('.heard')).toContainText('Good morning, everyone.')
  await expect(page.getByText(/Stale words/)).toHaveCount(0)
  const report = page.locator('.endingReview')
  await expect(report.locator('dd')).toHaveText(['Matched', 'Confirmed', 'Unconfirmed'])
  await expect(report).toContainText('140 ms')
  await expect(report).toContainText('60 ms')
  await expect(report.locator('.finalPhone b')).toHaveText(['/n/', '/ŋ/'])
  await expect(report).toContainText('Try /n/ Touch the ridge behind your teeth.')
  await expect(page.locator('.heard strong')).toHaveText('Heard')
  await expect(page.getByText(/Stopped after 3/)).toBeVisible()
  await button(page, 'Next sentence').click()
  await expect(page.locator('.autoStatus')).toHaveCount(0)
})

test('a failed live preview still allows the real pause check and Keep recording cancels live updates', async ({
  page,
  request,
}) => {
  const calls = await practice(page, request, 'Smart', true)
  await page.route('**/api/completion', (route) =>
    route.request().postDataJSON().feedback === 'preview'
      ? route.fulfill({ status: 503, json: { detail: 'Preview unavailable' } })
      : route.fulfill({
          json: {
            speech: true,
            quiet: true,
            matched: true,
            complete: true,
            heard: 'Good morning, everyone.',
          },
        }),
  )
  await page.evaluate(() => window.speak())
  await expect(page.getByText('Live words unavailable')).toBeVisible()
  await recorded(page, calls)
  await expect(page.getByText('Ending detected')).toBeVisible()
  await button(page, 'Retry').click()
  // Wait for the new MediaStream before playing into it.
  await expect(button(page, 'Stop')).toBeEnabled()
  await page.evaluate(() => window.speak(true))
  await expect(page.getByText('Live words unavailable')).toBeVisible()
  await button(page, 'Keep recording').click()
  const count = calls.checks
  await page.waitForTimeout(1100)
  expect(calls.checks).toBe(count)
  await expect(page.locator('.autoStatus')).toHaveCount(0)
  await button(page, 'Discard').click()
})

test('Stop during a countdown keeps the latest check and a retry never borrows an earlier sound', async ({
  page,
  request,
}) => {
  const calls = await practice(page, request, 'Smart', true)
  let attempt = 0
  let resume
  const wait = new Promise((resolve) => {
    resume = resolve
  })
  await page.route('**/api/completion', (route) =>
    route.fulfill({
      json: {
        speech: true,
        quiet: true,
        matched: true,
        complete: false,
        heard: 'Good morning, everyone.',
        timing: { status: 'unaligned', gapMs: null, toleranceMs: 60 },
      },
    }),
  )
  await page.route('**/api/take', async (route) => {
    const response = await route.fetch()
    const json = await response.json()
    const words = json.pronunciation.words
    if (++attempt === 1) words.at(-1).sounds.at(-1).detected = null
    else {
      await wait
      words[words.length - 1] = null
    }
    await route.fulfill({ response, json })
  })
  const report = page.locator('.endingReview')
  await page.evaluate(() => window.speak())
  await expect(page.getByText('Final sound unclear')).toBeVisible()
  await button(page, 'Stop').click()
  await recorded(page, calls)
  await expect(report).toContainText('couldn’t locate the last word')
  await expect(report.locator('.finalPhone b')).toHaveText(['/n/', 'Unsure'])
  await expect(report).toContainText('Try /n/')
  await button(page, 'Retry').click()
  await expect(button(page, 'Stop')).toBeEnabled()
  await expect(report).toHaveCount(0)
  await page.evaluate(() => window.speak())
  await expect(page.getByText('Final sound unclear')).toBeVisible()
  await page.keyboard.press('r')
  await expect.poll(() => calls.takes).toBe(2)
  await expect(report).toBeVisible()
  await expect(report.locator('.completedEnding')).toHaveCount(0)
  resume()
  await expect(report).toContainText('No reliable final sound estimate')
  await expect(report.locator('.finalPhone')).toHaveCount(0)
  await expect(button(report, 'Compare endings')).toBeEnabled()
})
