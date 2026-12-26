import { useEffect, useState } from 'react'
import { LoaderCircle, Square } from 'lucide-react'
import { audioError } from './audio'
import { References, type Clip, type Take } from './session'
import { readMedia, readScript, readTake, readPhrase, type Phrase } from './takeArchive'
import type { Session } from './practiceStorage'
import { usePlayback, type WordPlayback } from './usePlayback'
import type { Favorite, Practice } from './usePractice'

// Other scripts may not have been opened since the last reload. Fetch just
// their starred reports for dates and history, leaving audio on demand.
export function useFavoriteReports(sessions: Session[], view: 'phrases' | 'words' | 'suggested') {
  const [reports, setReports] = useState(new Map<string, Phrase>())
  const [loaded, setLoaded] = useState<string>()
  useEffect(() => {
    let active = true
    const result = new Map<string, Phrase>()
    const requests = sessions.flatMap((session) => {
      if (session.restored) return []
      if (view === 'suggested')
        return [
          readScript(session.id).then((rows) => {
            for (const phrase of rows) {
              const index = phrase.sentence
              if (
                phrase.scriptId === session.id &&
                phrase.archiveId === session.history.get(index)?.archiveId &&
                phrase.text === session.script.lines[index]
              )
                result.set(phrase.archiveId, phrase)
            }
          }),
        ]
      const indexes =
        view === 'phrases'
          ? session.favorites.keys()
          : new Set([...session.wordFavorites.values()].map((item) => item.index))
      return Array.from(indexes, async (index) => {
        const archiveId = session.history.get(index)?.archiveId
        if (!archiveId) return
        const phrase = await readPhrase(session.id, index)
        if (
          phrase?.archiveId === archiveId &&
          phrase.scriptId === session.id &&
          phrase.sentence === index &&
          phrase.text === session.script.lines[index]
        )
          result.set(archiveId, phrase)
      })
    })
    void Promise.allSettled(requests).then(() => {
      if (active) {
        setReports(result)
        setLoaded(view)
      }
    })
    return () => {
      active = false
    }
  }, [sessions, view])
  return { reports, loading: loaded !== view }
}

export type Preview = { key: string; part: 'reference' | 'take' | WordPlayback }
export type PreviewProps = { preview?: Preview; setPreview: (value?: Preview) => void }

export type FavoriteListProps = PreviewProps & {
  p: Practice
  start: (items: Favorite[], cursor: number, shuffle?: boolean) => void
}

export function Playing({
  p,
  row,
  part,
  stop,
  report,
}: {
  p: Practice
  row: Favorite & { session: Session; phrase?: Phrase }
  part: Preview['part']
  stop: () => void
  report: (error: string) => void
}) {
  const {
    session: { id, script },
    index,
    phrase,
  } = row
  const [clips, setClips] = useState<{ reference: Clip; take?: Take }>()
  const player = usePlayback(
    clips?.reference,
    clips?.take,
    { take: p.takeVolume, reference: script.original?.video ? p.videoVolume : undefined },
    false,
    report,
    row.target ? (phrase?.pairs?.[row.target.word] ?? undefined) : undefined,
  )
  useEffect(() => {
    let active = true
    let refs: References | undefined
    async function load() {
      const selected = p.activeScript === row.scriptIndex && p.index === index
      if (phrase) {
        try {
          const take = selected && p.take && p.phrase === phrase ? p.take : await readTake(phrase)
          return { reference: take.reference, take }
        } catch (e) {
          if (part !== 'reference' || !active) throw e
        }
      }
      if (selected && p.clip) return { reference: p.clip }
      const original = script.original
      refs = new References(
        script.lines,
        original ? 'original' : p.defaultVoice,
        p.speed,
        original ? { metadata: original, load: () => readMedia(id) } : undefined,
      )
      return { reference: await refs.get(index) }
    }
    void load()
      .then((result) => {
        if (active) setClips(result)
      })
      .catch((e) => {
        if (active) report(audioError(e))
      })
    return () => {
      active = false
      refs?.clear()
    }
  }, [])
  useEffect(() => {
    if (clips) void player.replay(part)
  }, [clips])
  useEffect(() => {
    if (player.ended) stop()
  }, [player.ended])
  return clips ? (
    <Square size={14} fill="currentColor" />
  ) : (
    <LoaderCircle size={16} className="spin" />
  )
}
