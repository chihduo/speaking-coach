// Run against a local server with Chrome. Only synthetic audio is captured.
import { chromium } from '@playwright/test'
import { mkdtemp, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

const base = 'http://127.0.0.1:8765'
const text = 'Let’s walk down to the lake this morning and find a quiet spot near the water.'
const request = {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ text, voice: 'af_bella', speed: 1 }),
}
const start = performance.now()
const result = await (await fetch(base + '/api/reference', request)).json()
const wav = Buffer.from(result.audio, 'base64')
const directory = await mkdtemp(join(tmpdir(), 'speaking-coach-test-'))
const sample = join(directory, 'sample.wav')
const seconds = (wav.length - 44) / 2 / wav.readUInt32LE(24)
console.log(
  'Synthesis and reference analysis (ms):',
  Math.round(performance.now() - start),
  'clip (s):',
  seconds,
)
await writeFile(sample, wav)
let browser
try {
  browser = await chromium.launch({
    channel: 'chrome',
    args: [
      '--use-fake-device-for-media-stream',
      '--use-fake-ui-for-media-stream',
      '--use-file-for-fake-audio-capture=' + sample,
    ],
  })
  const page = await browser.newPage()
  const external = []
  await page.route('**/*', (route) => {
    const u = new URL(route.request().url())
    if (u.origin === base || u.protocol === 'file:') return route.continue()
    external.push(u.origin)
    return route.abort()
  })
  if (process.argv.includes('--desktop')) {
    const path = join(directory, 'studio.html')
    await writeFile(path, await (await fetch(base + '/microphone.html')).text())
    await page.goto(pathToFileURL(path).href)
  } else await page.goto(base)
  const action = (name) => page.getByRole('button', { name, exact: true })
  await action('New script').click()
  await page.getByLabel('Practice text').fill(text)
  await action('Start practice').click()
  await page.locator('.graph').waitFor()
  const elapsed = []
  let wordsReady = 0
  for (let i = 0; i < 30; i++) {
    await action(i === 0 ? 'Record' : 'Retry').click()
    await action('Stop').waitFor()
    await page.waitForTimeout(seconds * 1000 - 80)
    const t = performance.now()
    await action('Stop').click()
    await page.locator('.advice.hasCue').waitFor({ timeout: 5000 })
    elapsed.push(Math.round(performance.now() - t))
    if (await page.getByLabel('Word to practice').isVisible()) wordsReady++
  }
  elapsed.sort((a, b) => a - b)
  console.log({ times: elapsed, median: elapsed[14], p95: elapsed[28], wordsReady, external })
  if (external.length || elapsed[28] >= 2000) process.exitCode = 1
} finally {
  await browser?.close()
  await rm(directory, { recursive: true, force: true })
}
