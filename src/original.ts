import { pcm64 } from './audio'
import { api, request } from './session'
import { readSegment } from './syncMedia'
import { joinLeadIns, practiceOrder, maxSentenceSeconds, maxTranscriptChars } from './sentenceCuts'
import type { Chapter, Media, Original, PracticeScript } from './scripts'
import {
  confirmedGaps,
  optionalRead,
  sampleRate as rate,
  whisperTimeline,
  type Word,
  type ReadWords,
} from './whisper'

export type Line = Word
export type Draft = {
  media: Media
  duration: number
  lines: Line[]
  words?: Word[]
  youtube?: Original['youtube']
}
export { rate }
export const seconds = (n: number) => Math.round(n * 1000) / 1000

export function clock(time: number) {
  return Math.floor(time / 60) + ':' + String(Math.floor(time % 60)).padStart(2, '0')
}

export function fromOriginal(original: Original, lines: string[], media: Media): Draft {
  return {
    media,
    duration: original.duration,
    youtube: original.youtube,
    lines: lines.map((text, i) => ({
      text,
      start: original.ranges[i][0],
      end: original.ranges[i][1],
    })),
  }
}

// Caption onsets sometimes land inside a syllable. Among nearby 40 ms
// windows, favor a quiet one close to the supplied time. Move both edges
// together so a sound cannot be played twice or disappear between lines.
function settleCuts(lines: Line[], samples: Int16Array) {
  for (let i = 1; i < lines.length; i++) {
    const before = lines[i - 1],
      after = lines[i]
    if (before.end !== after.start) continue
    // Do not shorten already brief utterances such as a one-word reply.
    const left = Math.max(0, Math.min(0.2, before.end - before.start - 0.7))
    const right = Math.max(0, Math.min(0.2, after.end - after.start - 0.7))
    let best = Infinity,
      shift = 0
    for (let ms = -Math.floor((left * 1000) / 5) * 5; ms <= right * 1000; ms += 5) {
      const center = Math.round((after.start + ms / 1000) * rate)
      let energy = 0
      for (let j = center - 320; j < center + 320; j += 2) energy += samples[j] * samples[j]
      const cost = Math.sqrt(energy / 320) * (1 + Math.abs(ms) / 200) + Math.abs(ms) * 0.25
      if (cost < best) {
        best = cost
        shift = ms
      }
    }
    before.end = after.start = seconds(after.start + shift / 1000)
  }
}

// Group the continuous word timeline, including across Whisper request boundaries.
// Split runaway sentences before either the recording or text input limit.
function sentences(words: Word[], duration: number) {
  const lines: Line[] = []
  let current: Line | undefined
  for (const word of words) {
    const space = /^[,.;:?!'’]/.test(word.text) ? '' : ' '
    if (
      current &&
      (word.start - current.end >= 0.9 ||
        word.end - current.start > maxSentenceSeconds ||
        current.text.length + space.length + word.text.length > maxTranscriptChars ||
        (/[.?!…]["'’”)]*$/.test(current.text) &&
          !/\b(?:Mr|Mrs|Ms|Dr|Prof|St|[A-Z])\.$/.test(current.text)) ||
        (current.end - current.start > 12 && /[,;:]$/.test(current.text)))
    ) {
      current = undefined
    }
    if (!current) {
      current = { ...word }
      lines.push(current)
    } else {
      current.text += space + word.text
      current.end = Math.max(current.end, word.end)
    }
  }
  const spoken = lines.filter((line) => /[A-Za-z0-9]/.test(line.text))
  return spoken.map(({ text, start, end }, i) => {
    // Share short gaps and leave long silences out. Never play the adjacent line.
    const left = i ? (spoken[i - 1].end + start) / 2 : 0
    const right = i + 1 < spoken.length ? (end + spoken[i + 1].start) / 2 : duration
    return {
      text,
      start: seconds(Math.max(left, start - 0.14)),
      end: Math.min(duration, seconds(Math.min(right, end + 0.16))),
    }
  })
}

// Keep the wire format unchanged. A window is always at most 29 seconds.
export async function recognize(bytes: Uint8Array, start: number, signal: AbortSignal) {
  signal.throwIfAborted()
  const result = await api<{ words: Word[] }>('transcribe', { pcm: pcm64(bytes) }, signal)
  signal.throwIfAborted()
  return result.words.map((word) => ({
    ...word,
    start: word.start + start,
    end: word.end + start,
  }))
}

export async function inspectPodcast(
  script: PracticeScript,
  media: Media,
  signal: AbortSignal,
  canTranscribe: boolean,
) {
  const { transcript, wordTimes } = media
  if (!transcript) return
  const original = script.original!
  const visible = new Set(
    practiceOrder(script)
      .filter((i) => !original.course!.exercises[i].status)
      .map((i) => original.ranges[i][0]),
  )
  const read: ReadWords = async (from, to) => {
    const bytes = await readSegment(media.audio, from, to, signal)
    return recognize(new Uint8Array(bytes), from, signal)
  }
  const gaps =
    canTranscribe && original.youtube?.source === 'Whisper'
      ? await confirmedGaps(
          transcript,
          wordTimes,
          original.duration,
          optionalRead(read, signal, original.duration),
          (line) => visible.has(line.start),
        )
      : new Set<number>()
  return { transcript, gaps }
}

async function hasPicture(file: File) {
  const node = document.createElement('video')
  const url = URL.createObjectURL(file)
  try {
    node.preload = 'metadata'
    node.muted = true
    return await new Promise<boolean>((resolve) => {
      const timer = window.setTimeout(() => resolve(false), 10000)
      node.onloadedmetadata = () => {
        clearTimeout(timer)
        resolve(node.videoWidth > 0)
      }
      node.onerror = () => {
        clearTimeout(timer)
        resolve(false)
      }
      node.src = url
    })
  } finally {
    node.removeAttribute('src')
    node.load()
    URL.revokeObjectURL(url)
  }
}

async function decode(file: File, daily: boolean) {
  const ctx = new OfflineAudioContext(1, 1, rate)
  const buffer = await ctx.decodeAudioData(await file.arrayBuffer()).catch(() => {
    throw new Error('No readable audio track. Choose a WAV, MP3, M4A, MP4 or WebM with speech.')
  })
  if (buffer.duration > (daily ? 3900 : 3600))
    throw new Error(
      daily ? 'This lesson exceeds 65 minutes.' : 'Choose a recording of one hour or less.',
    )
  const channels = Array.from({ length: buffer.numberOfChannels }, (_, i) =>
    buffer.getChannelData(i),
  )
  const pcm = new Int16Array(buffer.length)
  for (let i = 0; i < pcm.length; i++) {
    let value = 0
    for (const channel of channels) value += channel[i]
    pcm[i] = Math.min(32767, Math.max(-32768, Math.round((value * 32768) / channels.length)))
  }
  return pcm
}

export function youtubeId(input: string) {
  try {
    const url = new URL(input.trim())
    if (!['https:', 'http:'].includes(url.protocol) || url.port || url.username || url.password)
      return
    let id
    if (url.hostname === 'youtu.be') id = url.pathname.slice(1)
    else if (
      ['www.youtube.com', 'youtube.com', 'm.youtube.com', 'music.youtube.com'].includes(
        url.hostname,
      )
    ) {
      id =
        url.pathname === '/watch'
          ? url.searchParams.get('v')
          : /^\/(?:shorts|embed|live)\/([\w-]+)\/?$/.exec(url.pathname)?.[1]
    }
    if (id && /^[\w-]{11}$/.test(id)) return id
  } catch {
    // Only a validated YouTube ID is ever sent to the server.
  }
}

export async function youtubeMedia(
  id: string,
  signal: AbortSignal,
  progress: (bytes: number, total: number) => void,
  daily = false,
) {
  const response = await request(daily ? 'playlists/lesson' : 'youtube', { id }, signal)
  const total = Number(response.headers.get('X-Media-Bytes'))
  let bytes = 0
  const body = response.body!.pipeThrough(
    new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, controller) {
        const before = Math.floor(bytes / 524288)
        bytes += chunk.length
        if (Math.floor(bytes / 524288) > before) progress(bytes, total)
        controller.enqueue(chunk)
      },
    }),
  )
  const form = await new Response(body, { headers: response.headers })
    .formData()
    .catch(() => undefined)
  const metadata = form?.get('transcript')
  const video = form?.get('video')
  const audio = form?.get('audio')
  if (typeof metadata !== 'string' || !(video instanceof File) || !video.size)
    throw new Error('The video transfer didn’t finish. Please retry or choose a local file.')
  const {
    title,
    source,
    words,
    chapters = [],
  } = JSON.parse(metadata) as {
    title: string
    source: string
    words: Word[]
    chapters?: Chapter[]
  }
  return {
    file: audio instanceof File ? audio : video,
    companion: audio instanceof File ? video : undefined,
    title,
    source,
    words,
    chapters,
  }
}

export async function transcribe(
  file: File,
  companion: File | undefined,
  signal: AbortSignal,
  progress: (done: number, total: number) => void,
  captions: Word[] = [],
  daily = false,
): Promise<Draft> {
  if (file.size > 512 * 1024 * 1024)
    throw new Error(
      'Choose a source up to 512 MB or use a smaller audio file and attach the picture separately.',
    )
  const picture = companion ?? file
  const video = (await hasPicture(picture)) ? picture : undefined
  if (companion && !video)
    throw new Error('The attached video could not be played. Try MP4 or WebM.')
  signal.throwIfAborted()
  const pcm = await decode(file, daily)
  signal.throwIfAborted()
  const duration = pcm.length / rate
  const timed = captions.filter((w) => w.start >= 0 && w.start < duration && w.end > w.start)
  const read = (from: number, to: number) => {
    const start = Math.round(from * rate)
    const count = Math.round(to * rate) - start
    return recognize(new Uint8Array(pcm.buffer, start * 2, count * 2), start / rate, signal)
  }
  let words = timed.length ? timed : await whisperTimeline(pcm, read, progress, signal)
  let lines = sentences(words, duration)
  if (timed.length) settleCuts(lines, pcm)
  else {
    const gaps = await confirmedGaps(
      lines,
      words.map((w) => [w.start, w.end]),
      duration,
      optionalRead(read, signal, duration),
    )
    if (gaps.size) {
      const pauses = [...gaps].map((i) => lines[i])
      words = words.filter(
        (w) => !pauses.some((p) => w.start >= p.start - 0.001 && w.end <= p.end + 0.001),
      )
      lines = sentences(words, duration)
    }
  }
  lines = joinLeadIns(lines)
  if (!lines.length)
    throw new Error(
      'Whisper couldn’t find English speech. Choose a clearer recording with one speaker.',
    )
  return {
    media: { audio: new Blob([pcm.buffer]), video, wordTimes: words.map((w) => [w.start, w.end]) },
    words: daily ? words : undefined,
    duration,
    lines,
  }
}
