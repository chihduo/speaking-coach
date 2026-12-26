import { test, expect } from '@playwright/test'
import { prepareLesson } from '../src/exercises.ts'
import { latestLesson, lessonsFor, modes } from '../src/practiceModes.ts'

test('sentence courses retain the full Studio transcript and chapter boundaries', () => {
  const lines = [
    { start: 0, end: 2, text: 'Let me introduce myself.' },
    { start: 3, end: 5, text: 'How is your day going?' },
    { start: 6, end: 8, text: 'How is your day going?' },
  ]
  const result = prepareLesson({ id: 'podcasts', strategy: 'sentences' }, { lines, duration: 9 }, [
    { title: 'Conversation', start: 3 },
  ])
  expect(result.lines).toEqual(lines)
  expect(result.course.moduleId).toBe('podcasts')
  expect(result.course.exercises.map((e) => e.chapter)).toEqual([0, 1, 1])
  expect(result.course.exercises.every((e) => e.examples.length === 0)).toBe(true)
})

test('shadowing recognizes short replies, punctuation splits and longer repetitions in lesson order', () => {
  const lines = [
    'Repeat after me.',
    'Repeat after me.',
    'No way!',
    'No way.',
    'Wait, what happened?',
    'Wait.',
    'What happened?',
    'I have got to go.',
    'I have gotta go.',
    'Just a reminder.',
  ].map((text, i) => ({ text, start: i * 2, end: i * 2 + 1.8 }))
  const result = prepareLesson({ id: 'claire', strategy: 'shadowing' }, { lines, duration: 21 }, [])
  expect(result.lines.map((l) => l.text)).toEqual([
    'No way!',
    'Wait, what happened?',
    'I have got to go.',
  ])
  expect(result.course.exercises.map((e) => e.examples.length)).toEqual([2, 2, 2])
  expect(result.course.exercises[1].examples[1]).toEqual([10, 13.8])
  expect(result.course.moduleId).toBe('claire')
  const talk = prepareLesson(
    { id: 'claire', strategy: 'shadowing' },
    { lines: lines.slice(-2), duration: 21 },
    [],
  )
  expect(talk.lines).toEqual(lines.slice(-2))
})

test('legacy courses, other courses and studio copies of a video have separate resume points', () => {
  function session(course, opened) {
    return { script: { original: { course, youtube: { id: '123456789AB' } } }, daily: { opened } }
  }
  const older = session({}, 1)
  const current = session({ moduleId: 'daily' }, 2)
  const podcast = session({ moduleId: 'podcasts' }, 3)
  const sessions = [older, podcast, session(undefined, 4), current]
  expect(lessonsFor(sessions, 'daily')).toEqual([older, current])
  expect(latestLesson(lessonsFor(sessions, 'daily'))).toBe(current)
  expect(latestLesson(lessonsFor(sessions, 'podcasts'))).toBe(podcast)
  expect(latestLesson(lessonsFor(sessions, 'claire'))).toBeUndefined()
})

const button = (page, name) => page.getByRole('button', { name, exact: true })

test('Home lists enabled modes without preparing any speech, video or microphone', async ({
  page,
}) => {
  const requests = []
  page.on('request', (req) => {
    const path = new URL(req.url()).pathname
    if (path.startsWith('/api/')) requests.push(path)
  })
  await page.addInitScript(() => {
    window.mics = 0
    navigator.mediaDevices.getUserMedia = async () => {
      window.mics++
      throw new Error()
    }
  })
  await page.goto('/')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Choose your practice')
  await expect(page.locator('.modeGrid h2')).toHaveText(modes.map((m) => m.title))
  await expect(page.locator('.modeGrid svg.modeArt')).toHaveCount(
    modes.filter((m) => m.kind !== 'favorites').length,
  )
  await expect(button(page, 'Home')).toHaveAttribute('aria-current', 'page')
  await expect(page.locator('.modeTabs button')).toHaveCount(modes.length + 1)
  await page.keyboard.press('r')
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('Space')
  for (const width of [320, 390, 768, 1024, 1360]) {
    await page.setViewportSize({ width, height: 800 })
    expect(await page.evaluate(() => document.body.scrollWidth <= innerWidth)).toBe(true)
    if (modes.length <= 3)
      expect(
        await page.locator('.modeTabs').evaluate((el) => el.scrollWidth <= el.clientWidth),
      ).toBe(true)
  }
  expect(requests).toEqual(['/api/settings'])
  expect(await page.evaluate(() => window.mics)).toBe(0)
  expect(await page.evaluate(() => localStorage.getItem('speaking-coach.practice.v1'))).toBeNull()
  await button(page, 'Open studio').click()
  await expect(page).toHaveURL(/#studio$/)
  await expect(page.locator('.sentenceLabel')).toContainText('Sentence 1 of 80')
})

test('Studio and review positions survive Home, history navigation and removed bookmarks', async ({
  page,
}) => {
  await page.goto('/#studio')
  await button(page, 'Add to favorites').click()
  await button(page, 'Next sentence').click()
  await button(page, 'Add to favorites').click()
  await button(page, 'Next sentence').click()
  await button(page, 'My favorites (2)').click()
  await button(page, 'Practice all').click()
  await button(page, 'Next favorite').click()
  await page.getByLabel('Speaking speed').selectOption('0.7')
  await button(page, 'Settings').click()
  await expect(page.getByRole('dialog')).toContainText('Favorites')
  await page.getByLabel('Video volume').selectOption('300')
  await button(page, 'Save settings').click()
  await button(page, 'Home').click()
  await expect(page.getByRole('article', { name: 'Shadowing Studio' })).toContainText(
    'Sentence 3 of 80 · 0 practiced',
  )
  await expect(page.getByRole('article', { name: 'My favorites' })).toContainText(
    'Phrase 2 of 2 · Good morning',
  )
  await page.goBack()
  await expect(page.locator('.favoriteSource')).toContainText('Favorite 2 of 2')
  await page.goForward()
  await expect(page.locator('.practiceHome')).toBeVisible()
  await page.reload()
  await button(page, 'Continue review').click()
  await expect(page.getByLabel('Speaking speed')).toHaveValue('0.7')
  await button(page, 'Settings').click()
  await expect(page.getByLabel('Video volume')).toHaveValue('300')
  await button(page, 'Cancel').click()
  await button(page, 'Shadowing Studio').click()
  await button(page, 'Settings').click()
  await expect(page.getByLabel('Video volume')).toHaveValue('100')
  await button(page, 'Cancel').click()
  await expect(page.locator('.sentenceLabel')).toContainText('Sentence 3 of 80')
  await expect(page.getByLabel('Speaking speed')).toHaveValue('1')
  await button(page, 'My favorites (2)').click()
  await expect(page.locator('.favoriteSource')).toContainText('Favorite 2 of 2')
  await button(page, 'Home').click()
  await button(page, 'View favorites').click()
  await button(page.getByRole('article').last(), 'Remove from favorites').click()
  await button(page, 'Home').click()
  await expect(page.getByRole('article', { name: 'My favorites' })).toContainText(
    'Phrase 1 of 1 · Can you hear',
  )
  await button(page.getByRole('article', { name: 'Shadowing Studio' }), 'Continue').click()
  await expect(page.locator('.sentenceLabel')).toContainText('Sentence 3 of 80')
})

test('unavailable links safely fall back to the requested list or Home', async ({ page }) => {
  await page.route('**/api/playlists/thumbnail', (r) => r.fulfill({ status: 404 }))
  await page.goto('/#daily/missing')
  await expect(page).toHaveURL(/#daily$/)
  await expect(page.locator('.dailyList')).toBeVisible()
  await page.goto('/#favorites/review')
  await expect(page).toHaveURL(/#favorites$/)
  await expect(page.locator('.favorites')).toBeVisible()
  await page.goto('/#unknown')
  await expect(page.locator('.practiceHome')).toBeVisible()
  await button(page, 'Shadowing Studio').click()
  await expect(page.locator('.library')).toBeVisible()
})
