import { markOnset } from './phraseTiming'
import { pcm64 } from './audio'
import { readSegment } from './syncMedia'
import type { Media, Original } from './scripts'

export type Voice = { id: string; name: string; locale: string }
export type Settings = {
  voices: Voice[]
  voice: string
  speed: number
  pronunciation?: boolean
  transcription?: boolean
  smartStop?: boolean
  spark?: boolean
  sparkSounds?: boolean
  youtube?: boolean
  sync?: string
}
export type Summary = { duration: number; pause: number; spread: number; ending: number | null }
export type Profile = {
  start: number
  onset?: number
  onsetVersion?: number
  summary: Summary
  points: [number, number][]
}
export type WordSpan = {
  text: string
  start: number
  end: number
  bounds?: [number, number] | null
}
export type Sound = {
  expected: string
  detected: string | null
  probable?: 'local' | 'spark' | null
  tip: string
}
export type ScoredWord = WordSpan & {
  grade: number
  sound: string | null
  tip: string
  sounds?: Sound[]
  practice?: number | null
  stress?: { syllable: number; total: number; ipa: string; match: boolean | null } | null
}
export function differs(sound: Sound) {
  return sound.detected !== null && sound.detected !== sound.expected
}
export function hasUnsureSound(word: ScoredWord) {
  return word.sounds?.some((s) => s.detected === null && !s.probable)
}

export type Scores = Partial<
  Record<'overall' | 'accuracy' | 'fluency' | 'prosody' | 'completeness', number>
>
export type Pronunciation = {
  sound_check?: 'checked' | 'unavailable' | null
  scores?: Scores | null
  omitted?: string[] | null
  issues?: string[] | null
  status: 'ready' | 'uncertain' | 'unsupported' | 'unavailable'
  words: (ScoredWord | null)[] | null
  focus: number | null
}
export type Clip = { buffer: AudioBuffer; profile: Profile; words?: (WordSpan | null)[] }
export type Cue = { title: string; text: string; focus: string; progress: string | null }
export type Result = { profile: Profile; cue: Cue; pronunciation?: Pronunciation }
export type WordPair = { reference: WordSpan; take: ScoredWord }
export type WordTarget = { word: number; text: string }

export function normalizeWord(text: string) {
  return text.toLowerCase().replaceAll('’', "'")
}

export function splitWords(line: string) {
  return line.split(/([\p{L}\p{M}\d]+(?:['’][\p{L}\p{M}\d]+)*)/gu)
}

export function matchesTarget(target: WordTarget, word?: { text: string } | null) {
  return !!word && normalizeWord(target.text) === normalizeWord(word.text)
}
export type Take = Result & {
  buffer: AudioBuffer
  reference: Clip
  pairs?: (WordPair | null)[]
  previousGrades?: (number | null)[]
  previousScores?: Scores | null
  attempt: number
}

// Preserve positions, including omissions. Repeated words have different playback ranges.
export function pairWords(reference: Clip, review?: Pronunciation) {
  const spans = reference.words
  const words = review?.words
  if (
    !spans ||
    !words ||
    spans.length !== words.length ||
    words.some((word, i) => word && spans[i] && word.text !== spans[i]?.text)
  )
    return
  return words.map((word, i) => {
    const span = spans[i]
    return span && word ? { reference: span, take: word } : null
  })
}

export function splitScript(input: string) {
  const segmenter = new Intl.Segmenter('en', { granularity: 'sentence' })
  return input.split(/\r?\n/).flatMap((line) => {
    const result: string[] = []
    for (const { segment } of segmenter.segment(line)) {
      const s = segment.trim()
      if (!s) continue
      const prev = result.at(-1)
      if (prev && /(?:\b(?:mr|ms|mrs|dr|prof|st|e\.g|i\.e)|\b[A-Z])\.$/i.test(prev)) {
        result[result.length - 1] += ' ' + s
      } else result.push(s)
    }
    return result
  })
}

const desktop = document.querySelector<HTMLMetaElement>('meta[name="coach"]')
export const standalone = !!desktop
export const logo = document.querySelector<HTMLLinkElement>('link[rel="icon"]')!.href

export async function request(url: string, body?: unknown, signal?: AbortSignal) {
  const headers = new Headers()
  if (desktop) headers.set('X-Coach-Client', desktop.dataset.client!)
  if (body !== undefined) headers.set('Content-Type', 'application/json')
  const res = await fetch((desktop?.content ?? '') + '/api/' + url, {
    signal,
    headers,
    credentials: 'omit',
    ...(body === undefined
      ? {}
      : {
          method: 'POST',
          body: JSON.stringify(body),
        }),
  })
  if (!res.ok) {
    const detail = (await res.json().catch(() => ({}))).detail
    throw new Error(
      typeof detail === 'string' ? detail : 'The coach is unavailable. Please try again.',
    )
  }
  return res
}

export async function api<T>(url: string, body?: unknown, signal?: AbortSignal): Promise<T> {
  return (await request(url, body, signal)).json()
}

// A cache belongs to one in-memory script and voice setting. No persistence.
export class References {
  private clips = new Map<number, Promise<Clip>>()
  private abort = new AbortController()
  constructor(
    private script: string[],
    private voice: string,
    private speed: number,
    private original?: { metadata: Original; load: () => Promise<Media> },
  ) {}
  private async request(index: number) {
    const body = { text: this.script[index], voice: this.voice, speed: this.speed }
    type Response = Omit<Clip, 'buffer'> & { audio: string }
    const signal = this.abort.signal
    if (!this.original) return api<Response>('reference', body, signal)
    const { audio } = await this.original.load()
    const [start, end] = this.original.metadata.ranges[index]
    signal.throwIfAborted()
    const pcm = pcm64(new Uint8Array(await readSegment(audio, start, end, signal)))
    return api<Response>('original', { ...body, pcm }, signal)
  }
  get(index: number): Promise<Clip> {
    const existing = this.clips.get(index)
    if (existing) return existing
    // A long recording needs only a few decoded sentences in memory.
    if (this.original && this.clips.size >= 6) this.clips.delete(this.clips.keys().next().value!)
    const result = this.request(index)
      .then(async ({ profile, audio, words }) => {
        // Decode once so the full timeline is available before the first user gesture.
        const bytes = Uint8Array.from(atob(audio), (x) => x.charCodeAt(0))
        const decoder = new OfflineAudioContext(1, 1, 24000)
        const buffer = await decoder.decodeAudioData(bytes.buffer)
        return { profile: markOnset(buffer, profile), words, buffer }
      })
      .catch((error) => {
        this.clips.delete(index)
        throw error
      })
    this.clips.set(index, result)
    return result
  }
  clear() {
    this.abort.abort()
    this.clips.clear()
  }
}
