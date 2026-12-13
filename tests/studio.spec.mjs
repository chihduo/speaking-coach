import { test, expect, chromium } from '@playwright/test'
import { writeFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'

const button = (page, name) => page.getByRole('button', { name, exact: true })
async function example(request) {
  const res = await request.post('/api/reference', {
    data: { text: 'Let’s take the scenic route home.', voice: 'af_bella', speed: 1 },
  })
  expect(res.ok()).toBeTruthy()
  return Buffer.from((await res.json()).audio, 'base64')
}
test('script segmentation, manual corrections, playback and navigation', async ({ page }) => {
  await page.goto('/')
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
  await page.goto('/')
  await expect(page.locator('.graph')).toBeVisible()
  await page
    .locator('input[type=file]')
    .setInputFiles({ name: 'take.wav', mimeType: 'audio/wav', buffer: wav })
  await expect(page.getByText('1 of 6 practiced')).toBeVisible()
  await expect(page.locator('.advice strong')).toContainText('close')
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
  await page.goto('/')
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
        await page.goto(target)
        await button(page, 'Record').click()
        await expect(button(page, 'Stop')).toBeVisible()
        await page.waitForTimeout(1450)
        await button(page, 'Stop').click()
        await expect(page.locator('.advice.hasCue')).toBeVisible()
        await expect(button(page, 'Retry')).toBeEnabled()
        await button(page, 'Retry').click()
        await expect(button(page, 'Stop')).toBeVisible()
        await button(page, 'Discard').click()
        await expect(button(page, 'My take')).toBeEnabled()
        expect(await page.evaluate(() => window.testStream.active)).toBe(false)
      } finally {
        await browser.close()
      }
    },
  )
}

test('phone layout, help and a long sentence', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 760 })
  await page.goto('/')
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
