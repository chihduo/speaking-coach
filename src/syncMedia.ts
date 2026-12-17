import type { Media } from './scripts'
import type { AudioPair, Samples } from './takeArchive'

export function fileURL(key: string) {
  if (!/^(report|pair|pcm|video|words)-[A-Za-z0-9_-]{1,128}$/.test(key))
    throw new Error('Invalid saved file name.')
  return '/api/sync/files/' + key
}

// Keep the speaker's original sample rates and channels. The first six
// integers describe the two untrimmed clips used by word replay.
export function encodePair(pair: AudioPair) {
  const clips = [pair.reference, pair.learner]
  const header = new Uint32Array(
    clips.flatMap((c) => [c.sampleRate, c.channels.length, c.channels[0].length]),
  )
  const buffers = clips.flatMap((c) => c.channels.map((ch) => ch.slice().buffer))
  return new Blob([header, ...buffers])
}

export async function fetchPair(archiveId: string): Promise<AudioPair> {
  const res = await fetch(fileURL('pair-' + archiveId))
  if (!res.ok) throw new Error('Could not load the synced recording.')
  const buffer = await res.arrayBuffer()
  const header = new Uint32Array(buffer, 0, 6)
  let start = header.byteLength
  function clip(i: number): Samples {
    const rate = header[i],
      count = header[i + 1],
      length = header[i + 2]
    if (!count || count > 32 || !length || start + count * length * 4 > buffer.byteLength)
      throw new Error('Incomplete audio.')
    const channels = Array.from({ length: count }, () => {
      const samples = new Float32Array(buffer, start, length)
      start += length * 4
      return samples
    })
    return { sampleRate: rate, channels }
  }
  const reference = clip(0),
    learner = clip(3)
  if (start !== buffer.byteLength) throw new Error('Invalid audio.')
  return { archiveId, reference, learner }
}

// A restored lesson can play immediately without first transferring the
// entire original soundtrack to the phone.
export async function readSegment(
  audio: Media['audio'],
  start: number,
  end: number,
  signal?: AbortSignal,
) {
  const left = Math.round(start * 16000) * 2
  const right = Math.round(end * 16000) * 2
  if (typeof audio !== 'string') return audio.slice(left, right).arrayBuffer()
  const response = await fetch(audio, {
    headers: { Range: 'bytes=' + left + '-' + (right - 1) },
    signal,
  })
  if (response.status !== 206)
    throw new Error('Could not load this sentence from the private server.')
  const bytes = await response.arrayBuffer()
  if (bytes.byteLength !== right - left) throw new Error('Incomplete sentence audio. Try again.')
  return bytes
}
