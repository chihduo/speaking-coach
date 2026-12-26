import type { Settings } from './session'
import type { Media } from './scripts'
import type { LastAttempt, LessonSettings, SavedSession } from './practiceStorage'
import { same } from './same'
import {
  blank,
  installLibrary,
  localLibrary,
  merge,
  type Choice,
  type Library,
  type Revision,
} from './syncState'
import { encodePair, fileURL } from './syncMedia'
import { read, readMedia, write, type AudioPair, type RemotePair, type Phrase } from './takeArchive'

const endpoint = '/api/sync'
const chunk = 4 * 1024 * 1024
type Checkpoint = Revision & { account: string }
type Key = [string, number]
export class Retry extends Error {}

async function request(path: string, signal: AbortSignal, init?: RequestInit) {
  // A broken connection on a sleeping phone must eventually release the sync lock.
  const timeout =
    typeof AbortSignal.any === 'function'
      ? AbortSignal.any([signal, AbortSignal.timeout(120_000)])
      : signal
  const response = await fetch(path, {
    ...init,
    signal: timeout,
    cache: 'no-store',
    mode: 'same-origin',
  })
  if (response.status === 409) throw new Retry()
  if (response.status === 403)
    throw new Error(
      'Reconnect through the private HTTPS address with the server owner’s Tailscale account.',
    )
  if (response.status === 413 || response.status === 422)
    throw new Error('The library or one of its files exceeds a sync limit or is invalid.')
  if (!response.ok)
    throw new Error('Sync could not finish (HTTP ' + response.status + '). Please retry.')
  return response
}

function files(data: Library) {
  const takes = new Map<string, Key>(),
    sources = new Map<string, boolean>()
  for (const session of data.practice.sessions) {
    if (session.original) sources.set(session.id, session.original.video)
    for (const [i, take] of session.history)
      if (take.archiveId) takes.set(take.archiveId, [session.id, i])
  }
  return { takes, sources }
}

async function uploadFile(name: string, local: ReturnType<typeof files>, data: Library) {
  const dash = name.indexOf('-'),
    kind = name.slice(0, dash),
    id = name.slice(dash + 1)
  const key = local.takes.get(id)
  if (key && kind === 'report') {
    const report = await read<Phrase>('reports', (s) => s.get(key))
    if (report?.archiveId === id) return new Blob([JSON.stringify(report)])
  } else if (key && kind === 'pair') {
    const pair = await read<AudioPair | RemotePair>('audio', (s) => s.get(key))
    if (pair?.archiveId === id && !('remote' in pair)) return encodePair(pair)
  } else if (local.sources.has(id)) {
    const media = await readMedia(id)
    if (kind === 'words')
      return new Blob([
        JSON.stringify(
          media.transcript
            ? { wordTimes: media.wordTimes, transcript: media.transcript }
            : media.wordTimes,
        ),
      ])
    const blob = kind === 'video' ? media.video : media.audio
    if (blob instanceof Blob) return blob
  }
  const session = data.practice.sessions.find((s) => s.id === (key?.[0] ?? id))
  const title = session?.title ?? session?.id ?? 'this lesson'
  const item = key
    ? (kind === 'report' ? 'report' : 'recording') + ' for sentence ' + (key[1] + 1)
    : kind === 'video'
      ? 'video'
      : 'original audio'
  throw new Error(
    'This browser is missing the ' +
      item +
      ' in “' +
      title +
      '”. Open the browser that saved it and sync there first. Your other changes are still on this device.',
  )
}

async function publish(
  version: number,
  data: Library,
  local: ReturnType<typeof files>,
  signal: AbortSignal,
  progress: (message: string) => void,
) {
  const body = JSON.stringify({ version, data })
  async function commit(): Promise<{
    version?: number
    missing?: Record<string, number>
    restored?: Record<string, LessonSettings>
  }> {
    return (
      await request(endpoint, signal, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body,
      })
    ).json()
  }
  let result = await commit()
  if (result.missing) {
    const entries = Object.entries(result.missing)
    for (const [i, [name, start]] of entries.entries()) {
      const blob = await uploadFile(name, local, data)
      for (let offset = start; offset < blob.size;) {
        progress(
          'Uploading file ' +
            (i + 1) +
            ' of ' +
            entries.length +
            ' · ' +
            Math.floor((100 * offset) / blob.size) +
            '%',
        )
        const res = await request(
          fileURL(name) + '?size=' + blob.size + '&offset=' + offset,
          signal,
          {
            method: 'PUT',
            headers: { 'Content-Type': 'application/octet-stream' },
            body: blob.slice(offset, offset + chunk),
          },
        )
        offset = (await res.json()).offset
      }
    }
    result = await commit()
  }
  if (result.version !== version + 1) throw new Error('Upload incomplete. Please retry.')
  return { version: result.version, restored: result.restored }
}

async function fetchReport(id: string, key: Key, signal: AbortSignal): Promise<Phrase> {
  const report = await (await request(fileURL('report-' + id), signal)).json()
  if (report.archiveId !== id || report.scriptId !== key[0] || report.sentence !== key[1])
    throw new Error('A report does not match its sentence.')
  return report
}

type Recovery = { report: Phrase; audio?: AudioPair }

function includesAttempt(report: Phrase, old: LastAttempt) {
  return report.attempts?.some(
    (entry) =>
      entry.attempt === old.attempt &&
      entry.voice === old.voice &&
      entry.speed === old.speed &&
      same(entry.summary, old.summary) &&
      same(entry.scores, old.scores) &&
      same(entry.grades, old.grades),
  )
}

// An old tab can leave localStorage pointing at a retry that IndexedDB and
// the host have already replaced. Verify the earlier score in the newer
// report. Two independent offline recordings can have similar timestamps.
async function recoverRetries(device: Library, server: Library, signal: AbortSignal) {
  const reports = new Map<string, Recovery>()
  const sessions: SavedSession[] = []
  const published = new Map(server.practice.sessions.map((s) => [s.id, s]))
  for (const row of device.practice.sessions) {
    const remote = published.get(row.id)
    const latest = new Map(remote?.history)
    const history: SavedSession['history'] = []
    for (const [i, old] of row.history) {
      const next = latest.get(i)
      if (
        old.archiveId &&
        next?.archiveId &&
        old.archiveId !== next.archiveId &&
        old.attempt < next.attempt &&
        row.lines?.[i] === remote?.lines?.[i] &&
        (!old.recordedAt || !next.recordedAt || old.recordedAt < next.recordedAt)
      ) {
        const key: Key = [row.id, i]
        const pair = await read<AudioPair | RemotePair | undefined>('audio', (s) => s.get(key))
        if (
          !pair ||
          pair.archiveId === next.archiveId ||
          ('remote' in pair && pair.archiveId === old.archiveId)
        ) {
          const report = await fetchReport(next.archiveId, key, signal)
          if (includesAttempt(report, old)) {
            reports.set(next.archiveId, {
              report,
              audio: pair && !('remote' in pair) ? pair : undefined,
            })
            history.push([i, next])
            continue
          }
        }
      }
      history.push([i, old])
    }
    sessions.push({ ...row, history })
  }
  const local = reports.size ? { ...device, practice: { ...device.practice, sessions } } : device
  return { local, reports }
}

// Fetch small analysis records, keeping the full video, PCM and recording
// pairs on the server until a sentence is opened.
async function prepare(
  local: ReturnType<typeof files>,
  next: ReturnType<typeof files>,
  recovered: Map<string, Recovery>,
  signal: AbortSignal,
  progress: (message: string) => void,
) {
  const sources = new Map<string, Media>(),
    reports = new Map<Key, Phrase>()
  for (const [id, video] of next.sources) {
    if (local.sources.has(id)) continue
    const data = await (await request(fileURL('words-' + id), signal)).json()
    const { wordTimes, transcript } = Array.isArray(data)
      ? { wordTimes: data, transcript: undefined }
      : data
    if (!Array.isArray(wordTimes)) throw new Error('Invalid word timings.')
    sources.set(id, {
      audio: fileURL('pcm-' + id),
      video: video ? fileURL('video-' + id) : undefined,
      wordTimes,
      transcript,
    })
  }
  const incoming = [...next.takes].filter(([id]) => !local.takes.has(id))
  // Bound parallel reads so a long script can restore over a mobile link
  // without exhausting the host's connection pool.
  for (let i = 0; i < incoming.length; i += 4) {
    progress('Restoring reports · ' + reports.size + ' of ' + incoming.length)
    await Promise.all(
      incoming.slice(i, i + 4).map(async ([id, key]) => {
        const report = recovered.get(id)?.report ?? (await fetchReport(id, key, signal))
        reports.set(key, report)
      }),
    )
  }
  return (info: IDBObjectStore, clips: IDBObjectStore) => {
    for (const [id, key] of local.takes)
      if (!next.takes.has(id)) {
        info.delete(key)
        clips.delete(key)
      }
    for (const id of local.sources.keys()) if (!next.sources.has(id)) clips.delete(id)
    for (const [id, media] of sources) {
      // A lost library entry can still have its downloaded source on disk.
      const existing = clips.get(id)
      existing.onsuccess = () => {
        const saved: Media | undefined = existing.result
        if (saved?.audio instanceof Blob) media.audio = saved.audio
        if (media.video && saved?.video instanceof Blob) media.video = saved.video
        clips.put(media, id)
      }
    }
    for (const [key, report] of reports) {
      info.put(report, key)
      const cached = recovered.get(report.archiveId)?.audio
      clips.put(cached ?? ({ archiveId: report.archiveId, remote: true } satisfies RemotePair), key)
    }
  }
}

export async function synchronize(
  settings: Settings,
  account: string,
  signal: AbortSignal,
  blocked: () => boolean,
  progress: (message: string) => void,
  choice?: Choice,
) {
  const previous = await read<Checkpoint | undefined>('reports', (s) => s.get('sync'))
  if (previous && previous.account !== account)
    throw new Error(
      'This browser was linked to a different account. Use a separate browser profile.',
    )
  const version = previous?.version ?? 0,
    base = previous?.data ?? blank(settings)
  const local = localLibrary(settings)
  const response = await request(endpoint + '?since=' + version, signal)
  const remote: Revision = response.status === 204 ? { version, data: base } : await response.json()
  if (remote.version < version)
    throw new Error(
      'The server library is older than this device’s saved copy. Check the server before syncing.',
    )
  if (remote.version === version && previous && same(base, local)) return false
  const recovered =
    remote.version && !same(local, base)
      ? await recoverRetries(local, remote.data, signal)
      : { local, reports: new Map<string, Recovery>() }
  const data = remote.version ? merge(base, recovered.local, remote, choice) : local
  let changed = !same(data, local)
  const localFiles = files(local)
  const apply = changed
    ? await prepare(localFiles, files(data), recovered.reports, signal, progress)
    : undefined
  const check = () => {
    if (signal.aborted || blocked() || !same(local, localLibrary(settings))) throw new Retry()
  }
  check()
  let nextVersion = remote.version
  if (!remote.version || !same(data, remote.data)) {
    const { version, restored } = await publish(remote.version, data, localFiles, signal, progress)
    nextVersion = version
    // The host may have retained a newer volume from a previous save.
    // Checkpoint exactly the preferences it stored, even on an upload alone.
    if (restored) {
      data.practice.sessions = data.practice.sessions.map((s) =>
        restored[s.id] ? { ...s, daily: restored[s.id] } : s,
      )
      changed = true
    }
  }
  // An upload can outlast several edits. Only install downloads over the exact
  // local snapshot that we merged, never over a newer recording or open editor.
  let installing = false
  try {
    await write((info, clips) => {
      if (changed) check()
      info.put({ account, version: nextVersion, data } satisfies Checkpoint, 'sync')
      if (changed) {
        apply?.(info, clips)
        installing = true
        installLibrary(data)
      }
    })
  } catch (error) {
    if (installing) installLibrary(local)
    throw error
  }
  return changed
}
