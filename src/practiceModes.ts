import registry from '../config/practice-modes.json' with { type: 'json' }
import type { Session } from './practiceStorage'
import type { Course } from './scripts'

type BaseMode = {
  enabled?: boolean
  id: string
  title: string
  shortTitle?: string
  description: string
  cover: 'studio' | 'conversation' | 'classroom' | 'podcast' | 'favorites'
}
export type PlaylistMode = BaseMode & {
  kind: 'playlist'
  playlists: { id: string; title: string }[]
  publisher: string
  strategy: 'demonstrations' | 'shadowing' | 'sentences'
  firstLesson?: string
}
export type PracticeMode = PlaylistMode | (BaseMode & { kind: 'studio' | 'favorites' })
export const modes = (registry as PracticeMode[]).filter((mode) => mode.enabled !== false)
export const modeById = (id: string) => modes.find((mode) => mode.id === id)

// Saved lessons predating the registry all belong to Daily Practice.
export function courseModule(course?: Course) {
  return course ? (course.moduleId ?? 'daily') : undefined
}

export function lessonsFor(sessions: Session[], moduleId: string) {
  return sessions.filter((s) => courseModule(s.script.original?.course) === moduleId)
}

export function latestLesson(sessions: Session[]) {
  // A retry in My favorites updates the original take but must not move Continue.
  return sessions.reduce<Session | undefined>(
    (latest, s) => (!latest || (s.daily?.opened ?? 0) > (latest.daily?.opened ?? 0) ? s : latest),
    undefined,
  )
}
