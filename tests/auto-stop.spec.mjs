import { test, expect } from '@playwright/test'

const button = (page, name) => page.getByRole('button', { name, exact: true })
const auto = (page) => page.getByRole('switch', { name: 'Auto-stop recording' })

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
async function practice(page, request, method) {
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
        window.speak = () => {
          const src = ctx.createBufferSource()
          src.buffer = audio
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
    return route.fulfill({ json: { speech: true, complete: ++checks === 2 } })
  })
  await page.evaluate(() => window.speak())
  await expect(page.getByText(/Stopping in/)).toBeVisible()
  await page.evaluate(() => window.speak())
  await expect(page.getByText(/Smart auto-stop · Listening/)).toBeVisible()
  await recorded(page, calls)
  expect(calls.checks).toBe(2)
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
  expect(calls.checks).toBe(1)
})
