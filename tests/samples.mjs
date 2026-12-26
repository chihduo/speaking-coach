import { expect } from '@playwright/test'
import { execFileSync } from 'node:child_process'
const lines = [
  'Think about the last time you learned something new.',
  'How can we make this explanation easier to follow?',
]

export async function samples(request) {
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

export async function observePeaks(page) {
  // Monitor the signal Chrome actually sends to the speakers, including mixing.
  await page.addInitScript(() => {
    window.peaks = []
    const connect = AudioNode.prototype.connect
    AudioNode.prototype.connect = function (target, ...rest) {
      if (this.context instanceof AudioContext && target === this.context.destination) {
        const meter = this.context.createAnalyser()
        meter.fftSize = 16384
        connect.call(this, meter)
        const data = new Float32Array(meter.fftSize)
        const i = window.peaks.push(0) - 1
        const sample = () => {
          meter.getFloatTimeDomainData(data)
          let peak = window.peaks[i]
          for (const value of data) peak = Math.max(peak, Math.abs(value))
          window.peaks[i] = peak
          if (i === window.peaks.length - 1) requestAnimationFrame(sample)
        }
        sample()
      }
      return connect.call(this, target, ...rest)
    }
  })
}
