import { test, expect } from '@playwright/test'

const button = (page, name) => page.getByRole('button', { name, exact: true })
const action = 'Generate practice sentences'
const sentences = [
  'Good morning to you.',
  'The morning train left early.',
  'Would you like a morning walk?',
]
const exercise = {
  explanation: 'Softening the lips can make the first sound easier.',
  warmup: 'Say morning softly and slowly.',
  sentences,
  check: 'Play the word and listen to the first sound.',
}

async function setup(page, request, sparkSounds = false) {
  const checks = []
  // Intercept the optional service only. Recording, scoring, saving and
  // replay still go through the normal local implementation.
  const calls = []
  await page.route('**/api/settings', async (route) => {
    const response = await route.fetch()
    await route.fulfill({
      response,
      json: { ...(await response.json()), spark: true, sparkSounds },
    })
  })
  await page.route('**/api/coach', async (route) => {
    calls.push(route.request().postDataJSON())
    await route.fulfill({ json: exercise })
  })
  let grade = 6
  await page.route('**/api/take', async (route) => {
    const response = await route.fetch()
    const result = await response.json()
    const words = result.pronunciation.words
    const first = words.find((w) => w?.text.toLowerCase() === 'morning')
    first.sounds = [
      { expected: 'm', detected: 'n', tip: 'Close the lips gently.' },
      { expected: 'i', detected: null, tip: '' },
    ]
    if (sparkSounds) {
      const enabled = route.request().postDataJSON().sparkSounds
      checks.push(enabled)
      first.practice = 0
      first.sounds[0] = {
        expected: 'm',
        detected: null,
        probable: 'local',
        tip: 'Close your lips.',
      }
      if (enabled && checks.length === 2) {
        result.pronunciation.sound_check = 'checked'
        first.sounds[1].probable = 'spark'
      } else if (enabled) result.pronunciation.sound_check = 'unavailable'
    }
    result.pronunciation.scores.overall = grade++
    await route.fulfill({ response, json: result })
  })
  await page.goto('/#studio')
  const input = page.locator('input[type=file]')
  async function record(text, attempt) {
    const res = await request.post('/api/reference', {
      data: { voice: 'af_bella', speed: 1, text },
    })
    await expect(button(page, attempt === 1 ? 'Listen' : 'Reference')).toBeEnabled()
    await input.setInputFiles({
      name: 'sample.wav',
      mimeType: 'audio/wav',
      buffer: Buffer.from((await res.json()).audio, 'base64'),
    })
    await expect(page.locator('.practiceReport header')).toContainText('Take ' + attempt, {
      timeout: 15000,
    })
    await expect(page.locator('.takeCoach')).toBeVisible()
  }
  return { calls, record, checks }
}

test('probable matches stay separate from unknowns and Spark audio is opt-in per browser', async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 390, height: 760 })
  const { record, checks } = await setup(page, request, true)
  const line = 'Good morning, everyone.'
  await record(line, 1)
  expect(checks).toEqual([undefined])
  const morning = page.locator('.passageWord').filter({ hasText: /morning/i })
  await expect(morning.locator('.passageUnknown')).toHaveText('?')
  await expect(morning.locator('.unsureMark')).toHaveCount(1)
  await expect(morning.locator('.detected .probableSound')).toHaveText(/^ˈ?m$/)
  await expect(morning.locator('.expected .probableSound')).toHaveCount(0)
  await button(page, 'Settings').click()
  const toggle = page.getByRole('switch', { name: 'Check unclear sounds on Spark' })
  await expect(toggle).not.toBeChecked()
  await expect(page.getByText(/full finished recording/)).toBeVisible()
  await toggle.check()
  await button(page, 'Save settings').click()
  await page.reload()
  await button(page, 'Settings').click()
  await expect(toggle).toBeChecked()
  await button(page, 'Cancel').click()
  await record(line, 2)
  expect(checks).toEqual([undefined, true])
  await expect(morning.locator('.unsureMark, .passageUnknown')).toHaveCount(0)
  await expect(morning.locator('.detected .probableSound')).toHaveCount(2)
  await expect(morning).toHaveAccessibleDescription(/Probable matches include \/m\/, \/i\//)
  await morning.click()
  const comparison = page.getByRole('table', { name: /IPA comparison for morning/i })
  await comparison.locator('.ipaDetected .probableSoundCell button').last().click()
  await expect(page.locator('.soundLesson')).toContainText('Spark')
  await expect(page.locator('.ipaNote')).toContainText('probable match')
  await page.reload()
  await expect(morning.locator('.detected .probableSound')).toHaveCount(2)
  await record(line, 3)
  await expect(page.getByText(/Spark was unavailable/)).toBeVisible()
  await expect(morning.locator('.unsureMark')).toHaveCount(1)
  await expect(morning.locator('.detected .probableSound')).toHaveText(/^ˈ?m$/)
  await button(page, 'Settings').click()
  await toggle.uncheck()
  await button(page, 'Save settings').click()
  await record(line, 4)
  expect(checks).toEqual([undefined, true, true, undefined])
})

test('on-demand coach uses text only, recovers after errors, and saves drills as scripts', async ({
  page,
  request,
}) => {
  const { calls, record } = await setup(page, request)
  await record('Good morning, everyone.', 1)
  expect(calls).toEqual([])
  await page.route(
    '**/api/coach',
    (r) => r.fulfill({ status: 503, json: { detail: 'The Spark is offline.' } }),
    { times: 1 },
  )
  await page.getByLabel('Exercise setting').selectOption('presentation')
  await button(page, action).click()
  await expect(page.locator('.takeCoach [role=alert]')).toContainText('offline')
  await expect(page.locator('.scorecard')).toBeVisible()
  await page.locator('.takeCoach').getByRole('button', { name: 'Try again' }).click()
  await expect(page.locator('.drillLines li')).toHaveCount(3)
  expect(calls).toHaveLength(1)
  expect(Object.keys(calls[0]).sort()).toEqual([
    'context',
    'cue',
    'focus',
    'mode',
    'repeat',
    'sentence',
    'sessions',
    'target',
  ])
  expect(calls[0]).toMatchObject({
    mode: 'take',
    context: 'presentation',
    sentence: 'Good morning, everyone.',
    target: 'morning',
  })
  await button(page, 'Practice in Studio').click()
  await expect(page.getByText('Sentence 1 of 3')).toBeVisible()
  await expect(page.locator('.takeCoach, .scorecard')).toHaveCount(0)
  await page.reload()
  await expect(page.getByText('Sentence 1 of 3')).toBeVisible()
  await button(page, 'University classroom').click()
  await expect(button(page, 'Replay my recording')).toBeEnabled()
})

test('mobile daily plan compares matching retries and identifies recurring sounds across lessons', async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 375, height: 812 })
  const { record, calls } = await setup(page, request)
  await record('Good morning, everyone.', 1)
  await record('Good morning, everyone.', 2)
  await button(page, 'New script').click()
  const text = 'Good morning to all of you.'
  await page.getByLabel('Practice text').fill(text)
  await button(page, 'Start practice').click()
  await record(text, 1)
  await button(page, 'Speaking Coach home').click()
  await page.reload()
  await page.locator('.planToggle').click()
  await expect(page.locator('.practiceStats')).toContainText('across 1 line')
  await expect(page.locator('.practiceStats')).toContainText('+1.0')
  await expect(page.locator('.coachWeek > div')).toHaveCount(7)
  await expect(page.locator('.coachWeek > div').last()).toContainText('3')
  await expect(page.locator('.coachContrast')).toHaveCount(1)
  await expect(page.locator('.coachContrast')).toContainText('2 lines')
  expect(calls).toHaveLength(0)
  await button(page, action).click()
  await expect(page.locator('.drillLines li')).toHaveCount(3)
  expect(calls[0]).toMatchObject({
    mode: 'daily',
    target: 'morning',
    sentence: text,
    repeat: 2,
    sessions: 2,
  })
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(375)
  await button(page, 'Practice in Studio').click()
  await expect(page.getByText('Sentence 1 of 3')).toBeVisible()
  await expect(page).toHaveURL(/#studio$/)
  await button(page, 'Speaking Coach home').click()
  await page.locator('.planToggle').click()
  await button(page, 'Open original line').click()
  await expect(button(page, 'Replay my recording')).toBeEnabled()
  await expect(page.locator('.takeCoach')).toBeVisible()
})
