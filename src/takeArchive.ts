import { markOnset } from './phraseTiming'
import { guidance, rhythm, type Advice, type RhythmRow } from './assessment'
import type { Media } from './scripts'
import { fetchPair } from './syncMedia'
import type { LastAttempt } from './practiceStorage'
import type { Clip, Take } from './session'
import type { SoundProfile } from './useSoundProfile'

export type ScoreEntry = Omit<LastAttempt, 'archiveId'> & { recordedAt?: number }

// Small enough to restore the whole script's Passage IPA without reading any audio.
export type Phrase = Omit<Take, 'buffer' | 'reference'> & {
  reference: Omit<Clip, 'buffer'>
  scriptId: string
  sentence: number
  text: string
  archiveId: string
  attempts: ScoreEntry[]
  tips: Advice[]
  rows: RhythmRow[]
  // Only used for a take that couldn't be persisted.
  temporary?: { take: Take; previous?: LastAttempt }
}

export type Samples = { sampleRate: number; channels: Float32Array[] }
export type AudioPair = { archiveId: string; learner: Samples; reference: Samples }

export function describeTake(
  take: Take,
  scriptId: string,
  sentence: number,
  text: string,
  current: LastAttempt,
  earlier: ScoreEntry[],
  profile: Pick<SoundProfile, 'patterns'>,
): Phrase {
  const { buffer, reference, ...details } = take
  const analysis = rhythm(take)
  return {
    ...details,
    reference: { profile: reference.profile, words: reference.words },
    scriptId,
    sentence,
    text,
    archiveId: crypto.getRandomValues(new Uint32Array(4)).join('-'),
    attempts: [...earlier, { ...current, recordedAt: Date.now() }],
    tips: guidance(take, profile, analysis.focus),
    rows: analysis.rows,
  }
}

// IndexedDB clones the original float samples. Preserve the sample rate, all
// channels and the untrimmed clock used for pitch, alignment and word replay.
function pack(buffer: AudioBuffer): Samples {
  return {
    sampleRate: buffer.sampleRate,
    channels: Array.from({ length: buffer.numberOfChannels }, (_, i) => buffer.getChannelData(i)),
  }
}

function unpack({ sampleRate, channels }: Samples) {
  const buffer = new AudioBuffer({
    sampleRate,
    numberOfChannels: channels.length,
    length: channels[0].length,
  })
  channels.forEach((samples, i) => buffer.getChannelData(i).set(samples))
  return buffer
}

const reports = 'reports'
const audio = 'audio'
let pending: Promise<IDBDatabase> | undefined

function database() {
  pending ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('speaking-coach.takes', 1)
    let blocked = false
    request.onupgradeneeded = () => {
      request.result.createObjectStore(reports)
      request.result.createObjectStore(audio)
    }
    request.onblocked = () => {
      blocked = true
      reject(new Error('Archive blocked'))
    }
    request.onerror = () => reject(request.error)
    request.onsuccess = () => {
      const db = request.result
      if (blocked) {
        db.close()
        return
      }
      db.onversionchange = db.onclose = () => {
        db.close()
        pending = undefined
      }
      resolve(db)
    }
  }).catch((error) => {
    pending = undefined
    throw error
  })
  return pending
}

export async function read<T>(store: string, run: (s: IDBObjectStore) => IDBRequest<T>) {
  const db = await database()
  return new Promise<T>((resolve, reject) => {
    const req = run(db.transaction(store).objectStore(store))
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

// A retry replaces both clips and the report together or leaves all three alone.
export async function write(run: (info: IDBObjectStore, clips: IDBObjectStore) => void) {
  const db = await database()
  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction([reports, audio], 'readwrite')
    tx.oncomplete = () => resolve()
    tx.onabort = () => reject(tx.error ?? new Error('Archive write aborted'))
    try {
      run(tx.objectStore(reports), tx.objectStore(audio))
    } catch (error) {
      tx.abort()
      reject(error)
    }
  })
}

function scriptRange(id: string) {
  return IDBKeyRange.bound([id, 0], [id, Number.MAX_SAFE_INTEGER])
}

export function saveTake(phrase: Phrase, take: Take) {
  const key = [phrase.scriptId, phrase.sentence]
  return write((info, clips) => {
    info.put(phrase, key)
    clips.put(
      {
        archiveId: phrase.archiveId,
        learner: pack(take.buffer),
        reference: pack(take.reference.buffer),
      } satisfies AudioPair,
      key,
    )
  })
}

export async function readScript(id: string) {
  return read<Phrase[]>(reports, (store) => store.getAll(scriptRange(id)))
}

export async function readPhrase(id: string, index: number) {
  return read<Phrase | undefined>(reports, (store) => store.get([id, index]))
}

export type RemotePair = { archiveId: string; remote: true }

export async function readTake(phrase: Phrase): Promise<Take> {
  if (phrase.temporary) return phrase.temporary.take
  const key = [phrase.scriptId, phrase.sentence]
  const stored = await read<AudioPair | RemotePair | undefined>(audio, (store) => store.get(key))
  if (!stored || stored.archiveId !== phrase.archiveId) throw new Error('Saved audio unavailable')
  const pair = 'remote' in stored ? await fetchPair(phrase.archiveId) : stored
  if ('remote' in stored) {
    // Cache just the requested pair. A retry or a clear may have won the race.
    await write((_, clips) => {
      const check = clips.get(key)
      check.onsuccess = () => {
        if (check.result?.archiveId === pair.archiveId) clips.put(pair, key)
      }
    }).catch(() => {}) // Playback still works if the local cache is full.
  }
  // Older local and synced takes predate onset markers. Derive them on
  // demand without rewriting shared reports or changing any grades.
  const buffer = unpack(pair.learner)
  const reference = unpack(pair.reference)
  return {
    ...phrase,
    buffer,
    profile: markOnset(buffer, phrase.profile),
    reference: {
      ...phrase.reference,
      buffer: reference,
      profile: markOnset(reference, phrase.reference.profile),
    },
  }
}

// A source uses a string key. History uses [id, sentence], so restarting
// practice deletes the takes and keeps the source in the same database.
export function saveMedia(id: string, media: Media) {
  return write((_, clips) => {
    clips.put(media, id)
  })
}

export function eraseExercise(id: string, index: number) {
  return write((info, clips) => {
    info.delete([id, index])
    clips.delete([id, index])
  })
}

export async function readMedia(id: string) {
  const media = await read<Media | undefined>(audio, (store) => store.get(id))
  if (!media?.audio) throw new Error('Original media is missing. Please import the file again.')
  return media
}

export function eraseTakes(id?: string, removeMedia = false) {
  return write((info, clips) => {
    for (const store of [info, clips]) {
      if (id !== undefined) store.delete(scriptRange(id))
      else if (store === info)
        store.delete(IDBKeyRange.lowerBound([])) // Keep the sync checkpoint.
      else store.clear()
    }
    if (id && removeMedia) clips.delete(id)
  })
}
