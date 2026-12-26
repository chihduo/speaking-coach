import { test, expect } from '@playwright/test'
import { samples } from './samples.mjs'

const owner = { 'Tailscale-User-Login': 'demo@example.test' }
const button = (page, name) => page.getByRole('button', { name, exact: true })
const status = (page) => page.locator('.syncButton')
const saved = (page) => expect(status(page)).toHaveText('Saved', { timeout: 12000 })
const focus = (page) => page.evaluate(() => window.dispatchEvent(new Event('focus')))
const profileTakes = (page) =>
  page.evaluate(() => {
    const profiles = JSON.parse(localStorage.getItem('speaking-coach.sound-counts.v2'))
    return Object.values(profiles).map((p) => p.takes)
  })
async function currentTake(page, index) {
  return page.evaluate((i) => {
    const data = JSON.parse(localStorage.getItem('speaking-coach.practice.v1'))
    const session = data.sessions.find((s) => s.id === data.active)
    return session.history.find(([key]) => key === (i ?? session.index))?.[1].archiveId
  }, index)
}
const take = async (page, buffer) => {
  const previous = await currentTake(page)
  await page
    .locator('input[type=file]')
    .setInputFiles({ name: 'take.wav', mimeType: 'audio/wav', buffer })
  await expect.poll(() => currentTake(page), { timeout: 16000 }).not.toBe(previous)
  await expect(page.locator('.scorecard')).toBeVisible({ timeout: 16000 })
  await expect(page.locator('.passageWord:enabled').first()).toBeVisible()
}
async function enable(page) {
  await expect(status(page)).toHaveText('Sync')
  await status(page).click()
  await button(page, 'Turn on sync').click()
  await saved(page)
}

test('private sync migrates an existing movie, transfers a take, and reconciles offline edits', async ({
  page,
  browser,
  request,
}) => {
  test.setTimeout(90000)
  const phone = await browser.newPage({
    viewport: { width: 375, height: 812 },
    isMobile: true,
    hasTouch: true,
    extraHTTPHeaders: owner,
  })
  const files = [],
    uploads = []
  for (const p of [page, phone])
    p.on('request', (r) => {
      if (!r.url().includes('/api/sync')) return
      if (r.method() === 'PUT') uploads.push(r.url())
      if (p === phone) files.push(r)
    })
  try {
    await page.goto('/#studio')
    await expect(button(page, 'New script')).toBeVisible()
    await expect(status(page)).toHaveCount(0)
    await page.setExtraHTTPHeaders(owner)
    const { takes, movie } = await samples(request)
    await page.reload()
    await button(page, 'Original audio').click()
    await page
      .getByLabel('Choose audio or video')
      .setInputFiles({ name: 'Talk.mp4', mimeType: 'video/mp4', buffer: movie })
    await button(page, 'Transcribe').click()
    await expect(page.locator('.transcriptLine')).toHaveCount(2, { timeout: 15000 })
    await button(page, 'Start practice').click()
    await button(page, 'Next sentence').click()
    await expect(button(page, 'Play sentence')).toBeEnabled()
    await take(page, takes[1])
    await page.getByLabel('Sentence position').fill('0.85')
    await page.getByLabel('Video volume').selectOption('150')
    await button(page, 'Add to favorites').click()
    await page.getByLabel('Word to practice').selectOption('1')
    await button(page, 'Save word').click()
    await page.locator('.soundProfile summary').click()
    await page.getByLabel('Remember sound counts on this device').check()
    expect(await profileTakes(page)).toEqual([1])
    expect(uploads).toEqual([])
    await enable(page)
    expect(uploads.filter((u) => u.includes('/video-'))).toHaveLength(1)
    await phone.goto('/#studio')
    await expect(button(phone, 'New script')).toBeVisible()
    expect(files).toEqual([])
    await enable(phone)
    expect(await profileTakes(phone)).toEqual([1])
    await expect(phone.getByText('Sentence 2 of 2')).toBeVisible()
    await expect(button(phone, 'Replay my recording')).toBeEnabled()
    await expect(button(phone, 'Resume sentence')).toBeEnabled()
    await expect(phone.getByLabel('Video volume')).toHaveValue('150')
    expect(Number(await phone.getByLabel('Sentence position').inputValue())).toBeCloseTo(0.85, 2)
    await expect(phone.locator('.scorecard')).toBeVisible()
    await expect(phone.locator('.passageWord:enabled').first()).toBeVisible()
    await expect(phone.locator('.graph').first()).toBeVisible()
    await expect(phone.locator('video')).toHaveJSProperty('muted', true)
    await expect(phone.locator('video')).toHaveAttribute('src', /^\/api\/sync\/files\/video-/)
    // A preference change from the other device should leave the local
    // word selection, recording transport and video element undisturbed.
    const word = phone.getByLabel('Word to practice')
    const recording = phone.getByLabel('Recording position')
    const selected = (await word.inputValue()) === '1' ? '0' : '1'
    await word.selectOption(selected)
    await recording.fill('0.35')
    await expect(button(phone, 'Recorded')).toHaveAttribute('title', 'Resume my recording')
    await phone.evaluate(() => (window.movie = document.querySelector('video')))
    const fileCount = () => files.filter((r) => r.url().includes('/pair-')).length
    const before = fileCount()
    await page.getByLabel('Video volume').selectOption('200')
    await saved(page)
    await focus(phone)
    await expect(phone.getByLabel('Video volume')).toHaveValue('200')
    await saved(phone)
    await expect(word).toHaveValue(selected)
    await expect(button(phone, 'Recorded')).toHaveAttribute('title', 'Resume my recording')
    expect(Number(await recording.inputValue())).toBeCloseTo(0.35, 2)
    expect(await phone.evaluate(() => window.movie === document.querySelector('video'))).toBe(true)
    expect(fileCount()).toBe(before)

    await button(phone, 'My favorites (2)').click()
    await phone.getByRole('tab', { name: 'Words 1' }).click()
    await expect(phone.getByRole('article')).toContainText('Talk · Sentence 2 · Word 2')
    await expect(button(phone, 'Compare word')).toBeEnabled()
    await button(phone, 'Practice').click()
    await expect(phone.getByLabel('Word to practice')).toHaveValue('1')
    await expect(phone.locator('video')).toHaveJSProperty('muted', true)
    await expect(phone.locator('.practiceWord[data-target]')).toContainText('can')
    await button(phone, 'My favorites (2)').click()
    await phone.getByRole('tab', { name: 'Phrases 1' }).click()
    await expect(phone.getByRole('article')).toContainText('Talk')
    await button(phone, 'Practice').click()
    await expect(button(phone, 'Play sentence')).toBeEnabled()
    await expect(phone.locator('video')).toHaveJSProperty('muted', true)
    await phone.getByLabel('Sentence position').fill('0.4')
    await button(phone, 'Exit favorites').click()
    await expect(button(phone, 'Resume sentence')).toBeEnabled()
    expect(Number(await phone.getByLabel('Sentence position').inputValue())).toBeCloseTo(0.85, 2)
    await button(phone, 'Play together').click()
    await expect(phone.locator('video')).toHaveJSProperty('paused', false)
    await button(phone, 'Previous sentence').click()
    await expect(button(phone, 'Play sentence')).toBeEnabled()
    expect(files.some((r) => r.url().includes('/pcm-') && r.headers().range)).toBe(true)
    await saved(phone)
    await focus(page)
    await expect(page.getByText('Sentence 1 of 2')).toBeVisible()
    await saved(page)

    // A cached pair can be opened without the network. On reconnect,
    // merge this device's position with a recording on the other device.
    await phone.context().setOffline(true)
    await expect(status(phone)).toHaveText('Offline')
    await button(phone, 'Next sentence').click()
    await expect(button(phone, 'Replay my recording')).toBeEnabled()
    // Removing one bookmark offline and adding another on the desktop
    // should merge independently from the new recording.
    await button(phone, 'Remove from favorites').click()
    await phone.getByLabel('Word to practice').selectOption('1')
    await button(phone, 'Remove word from favorites').click()
    await button(page, 'Add to favorites').click()
    await take(page, takes[0])
    await page.getByLabel('Word to practice').selectOption('0')
    // The take may have finished uploading just before the word was added.
    // Wait for the revision containing the bookmark before reconnecting.
    const wordSaved = page.waitForResponse(
      async (r) =>
        r.url().endsWith('/api/sync') &&
        r.request().method() === 'POST' &&
        r.ok() &&
        r
          .request()
          .postDataJSON()
          .data.practice.sessions.at(-1)
          .wordFavorites?.some((w) => w.index === 0 && w.word === 0) &&
        !!(await r.json()).version,
    )
    await button(page, 'Save word').click()
    await wordSaved
    await saved(page)
    await phone.context().setOffline(false)
    await saved(phone)
    await expect(button(phone, 'My favorites (2)')).toBeVisible()
    await phone.getByLabel('Word to practice').selectOption('1')
    await expect(button(phone, 'Save word')).toBeEnabled()
    await expect(button(phone, 'Add to favorites')).toBeEnabled()
    await button(phone, 'Previous sentence').click()
    await expect(button(phone, 'Replay my recording')).toBeEnabled()
    await expect(button(phone, 'Remove from favorites')).toBeEnabled()
    await phone.getByLabel('Word to practice').selectOption('0')
    await expect(button(phone, 'Remove word from favorites')).toBeEnabled()
    await saved(phone)
    expect(uploads.filter((u) => u.includes('/video-'))).toHaveLength(1)

    // Keep the analysis API available and disconnect just the sync route.
    // Record independent retries before reconnecting.
    await phone.route('**/api/sync**', (route) => route.abort())
    await button(phone, 'Next sentence').click()
    await expect(button(phone, 'Replay my recording')).toBeEnabled()
    await take(phone, takes[1])
    await expect(status(phone)).toHaveText('Offline')
    const mobileTake = await currentTake(phone)
    await take(page, takes[0])
    await saved(page)
    const desktopTake = await currentTake(page)
    await phone.unroute('**/api/sync**')
    await focus(phone)
    await saved(phone)
    expect(await currentTake(phone)).toBe(mobileTake)
    expect(await profileTakes(phone)).toEqual([4])
    await button(phone, 'Previous sentence').click()
    await expect(button(phone, 'Replay my recording')).toBeEnabled()
    expect(await currentTake(phone)).toBe(desktopTake)
    await saved(phone)
    await focus(page)
    await expect.poll(() => currentTake(page, 1)).toBe(mobileTake)
    expect(await profileTakes(page)).toEqual([4])
    await saved(page)

    // A different retry of the same sentence needs an explicit choice.
    await status(phone).click()
    await button(phone, 'Pause sync').click()
    await take(phone, takes[0])
    const pendingTake = await currentTake(phone)
    await take(page, takes[0])
    await saved(page)
    await status(phone).click()
    await button(phone, 'Resume sync').click()
    await expect(status(phone)).toHaveText('Review')
    await status(phone).click()
    await expect(phone.getByRole('dialog')).toContainText('sentence 1')
    await button(phone, 'Keep this device').click()
    await saved(phone)
    await focus(page)
    await expect.poll(() => currentTake(page)).toBe(pendingTake)
    await saved(page)
    expect(uploads.filter((u) => u.includes('/video-'))).toHaveLength(1)

    await status(phone).click()
    await button(phone, 'Pause sync').click()
    await expect(status(phone)).toHaveText('Paused')
    await button(phone, 'Clear history for Talk').click()
    await button(phone, 'Clear history').click()
    await expect(button(phone, 'Replay my recording')).toHaveCount(0)
    await page.reload()
    await expect(button(page, 'Replay my recording')).toBeEnabled()
    await saved(page)
    await button(page, 'Edit').click()
    await button(page, 'Remove import').click()
    await button(page, 'Remove').click()
    await expect(page.locator('video')).toHaveCount(0)
    await saved(page)
    await status(phone).click()
    await button(phone, 'Resume sync').click()
    await expect(status(phone)).toHaveText('Review')
    await status(phone).click()
    await button(phone, 'Keep server changes').click()
    await saved(phone)
    await expect(phone.locator('video')).toHaveCount(0)
    await phone.reload()
    await saved(phone)
    await expect(button(phone, 'Talk')).toHaveCount(0)

    await button(phone, 'New script').click()
    await phone.getByLabel('Script title').fill('On the road')
    await phone.getByLabel('Practice text').fill('How are you? I am well.')
    await button(phone, 'Start practice').click()
    await phone.getByLabel('Speaking speed').selectOption('0.8')
    await saved(phone)
    await focus(page)
    await expect(button(page, 'On the road')).toBeVisible()
    await expect(page.getByLabel('Speaking speed')).toHaveValue('0.8')
    await saved(page)
    await button(page, 'Clear session').click()
    // Clearing also waits for the local archive transaction. Observe the
    // corresponding commit before asking the phone to pull the new revision.
    const cleared = page.waitForResponse(
      (r) =>
        r.url().endsWith('/api/sync') &&
        r.request().method() === 'POST' &&
        r.request().postDataJSON().data.practice.sessions.length === 2 &&
        r.ok(),
      { timeout: 8000 },
    )
    await page.getByRole('dialog').getByRole('button', { name: 'Clear session' }).click()
    await expect(button(page, 'On the road')).toHaveCount(0)
    expect((await cleared).ok()).toBe(true)
    await saved(page)
    await focus(phone)
    await expect(button(phone, 'On the road')).toHaveCount(0)
    await expect(phone.getByLabel('Speaking speed')).toHaveValue('1')
    await saved(phone)
  } finally {
    await phone.close()
  }
})

test('incoming sync and changes from another tab update bookmarks without restarting practice', async ({
  page,
}) => {
  await page.clock.install()
  const context = page.context()
  await context.setExtraHTTPHeaders(owner)
  let version = 0,
    data,
    writes = 0,
    reads = 0
  await context.route('**/api/sync**', (route) => {
    const req = route.request()
    if (req.method() === 'POST') {
      writes++
      data = req.postDataJSON().data
      return route.fulfill({ json: { version: ++version } })
    }
    reads++
    return Number(new URL(req.url()).searchParams.get('since')) === version
      ? route.fulfill({ status: 204 })
      : route.fulfill({ json: { version, data } })
  })
  const requests = []
  page.on('request', (req) => {
    if (req.url().endsWith('/api/reference')) requests.push(req.postDataJSON().text)
  })
  await page.goto('/')
  await enable(page)
  await button(page, 'Shadowing Studio').click()
  await expect(button(page, 'Listen')).toBeEnabled()
  await expect.poll(() => requests.length).toBe(2)
  await page.evaluate(() => {
    window.player = document.querySelector('.player')
    window.scripts = document.querySelector('.library')
  })
  const stillPracticing = async () => {
    expect(
      await page.evaluate(
        () =>
          window.player === document.querySelector('.player') &&
          window.scripts === document.querySelector('.library'),
      ),
    ).toBe(true)
    expect(requests).toHaveLength(2)
    await saved(page)
  }
  const remoteEdit = async (change, trigger = () => focus(page)) => {
    const next = structuredClone(data)
    change(next.practice)
    data = next
    version++
    const response = page.waitForResponse(
      (r) => r.url().includes('/api/sync?') && r.status() === 200,
    )
    await trigger()
    await response
  }
  // Let the normal 15-second poll discover the new bookmark with no click
  // or focus change. Repeated idle checks must not reload audio either.
  const tick = () => page.clock.fastForward(15000)
  await remoteEdit((practice) => {
    practice.sessions[1].favorites = [[0, Date.now()]]
  }, tick)
  await expect(button(page, 'My favorites (1)')).toBeVisible()
  await stillPracticing()
  // A different property order is not a new edit on this device.
  await remoteEdit((practice) => {
    const { sessions, ...rest } = practice
    for (const key of Object.keys(practice)) delete practice[key]
    Object.assign(practice, { sessions, ...rest })
  })
  const checkpoint = page.waitForResponse((r) => r.url().endsWith('/api/sync?since=' + version))
  await focus(page)
  await checkpoint
  await stillPracticing()
  const other = await context.newPage()
  await other.goto('/#studio')
  await saved(other)
  await button(other, 'Add to favorites').click()
  await expect(button(page, 'My favorites (2)')).toBeVisible()
  await saved(other)
  await stillPracticing()
  await expect.poll(() => writes).toBe(2)
  for (let i = 0; i < 2; i++) {
    const polls = reads
    await tick()
    await expect.poll(() => reads).toBeGreaterThan(polls)
    await stillPracticing()
    expect(writes).toBe(2)
  }

  // Both tabs share browser storage, even while server sync is paused.
  await status(other).click()
  await button(other, 'Pause sync').click()
  await expect(status(page)).toHaveText('Paused')
  await button(other, 'Remove from favorites').click()
  await status(other).click()
  await button(other, 'Resume sync').click()
  await saved(other)
  await expect(button(page, 'My favorites (1)')).toBeVisible()
  await stillPracticing()
  expect(writes).toBe(3)

  // An open dialog defers sync. Saving one slider from an older tab must
  // not undo the volume picked in the meantime in the other tab.
  await button(other, 'Settings').click()
  await button(page, 'Settings').click()
  await page.getByLabel('My recording volume').selectOption('300')
  await button(page, 'Save settings').click()
  await expect.poll(() => data.practice.takeVolume).toBe(300)
  await other.getByLabel('Video volume').selectOption('200')
  await button(other, 'Save settings').click()
  await expect.poll(() => data.practice.videoVolume).toBe(200)
  expect(data.practice.takeVolume).toBe(300)
  await stillPracticing()
})

test('sync repairs a stale take reference without losing a newer recording or pending edits', async ({
  page,
  request,
}) => {
  const { takes } = await samples(request)
  await page.setExtraHTTPHeaders(owner)
  await page.goto('/#studio')
  await expect(button(page, 'Listen')).toBeEnabled()
  await button(page, 'Add to favorites').click()
  await take(page, takes[0])
  await enable(page)
  const key = 'speaking-coach.practice.v1'
  const old = await page.evaluate(
    (key) => JSON.parse(localStorage.getItem(key)).sessions[0].history,
    key,
  )
  await take(page, takes[1])
  await saved(page)
  const latest = await currentTake(page)
  expect(latest).not.toBe(old[0][1].archiveId)

  // The shared index went back one attempt, but IndexedDB and the server
  // have already replaced that recording with its retry.
  await page.evaluate(
    ({ key, old }) => {
      const practice = JSON.parse(localStorage.getItem(key))
      practice.sessions[0].history = old
      practice.sessions[0].favorites.push([1, Date.now()])
      localStorage.setItem(key, JSON.stringify(practice))
    },
    { key, old },
  )
  await page.reload()
  await expect.poll(() => currentTake(page)).toBe(latest)
  await saved(page)
  await expect(button(page, 'Replay my recording')).toBeEnabled()
  const getLibrary = async () =>
    (await (await request.get('/api/sync', { headers: owner })).json()).data
  const updated = (await getLibrary()).practice.sessions[0]
  expect(updated.history[0][1].archiveId).toBe(latest)
  expect(updated.favorites).toHaveLength(2)
  await page.reload()
  await saved(page)
  await expect(button(page, 'Replay my recording')).toBeEnabled()
  await button(page, 'Clear session').click()
  await page.getByRole('dialog').getByRole('button', { name: 'Clear session' }).click()
  await saved(page)
})
