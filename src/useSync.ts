import { useEffect, useRef, useState } from 'react'
import { standalone, type Settings } from './session'
import { Retry, synchronize } from './sync'
import { Conflict, type Choice } from './syncState'
import { storageKey } from './practiceStorage'

const preference = 'speaking-coach.sync.v1'
type Status = {
  label: 'Sync' | 'Paused' | 'Syncing' | 'Saved' | 'Offline' | 'Review' | 'Retry'
  detail?: string
  conflict?: Conflict
}

export function useSync(
  settings: Settings,
  blocked: boolean,
  warning: string,
  refresh: () => void,
) {
  const account = standalone ? undefined : settings.sync
  const [link, setLink] = useState(() => {
    try {
      return account && localStorage.getItem(preference)
    } catch {
      return null
    }
  })
  const enabled = !!account && link === account
  const paused = !!account && link === 'paused-' + account
  const [status, setStatus] = useState<Status>({
    label: enabled ? 'Syncing' : paused ? 'Paused' : 'Sync',
  })
  const current = useRef({ blocked, warning, refresh })
  current.current = { blocked, warning, refresh }
  const manual = useRef<(choice?: Choice) => void>(() => {})
  const resume = useRef(() => {})

  useEffect(() => {
    if (!enabled || !account) return
    const owner = account
    const controller = new AbortController()
    const { signal } = controller
    let timer = 0,
      running = false,
      queued = false,
      dirty = false,
      reload = false
    let resolution: Choice | undefined
    function progress(detail: string) {
      if (!signal.aborted) setStatus({ label: 'Syncing', detail })
    }
    function schedule(delay = 0) {
      queued = true
      window.clearTimeout(timer)
      timer = window.setTimeout(run, delay)
    }
    async function run() {
      if (signal.aborted || running || current.current.blocked) return
      if (reload) {
        current.current.refresh()
        return
      }
      queued = false
      if (current.current.warning) {
        queued = true
        setStatus({ label: 'Retry', detail: current.current.warning })
        return
      }
      if (!navigator.onLine) {
        setStatus({ label: 'Offline' })
        return
      }
      running = true
      const choice = resolution
      resolution = undefined
      dirty = false
      try {
        const sync = () =>
          synchronize(settings, owner, signal, () => current.current.blocked, progress, choice)
        const changed = navigator.locks
          ? await navigator.locks.request(preference, { signal }, sync)
          : await sync()
        if (signal.aborted) return
        if (changed) {
          current.current.refresh()
          return
        }
        if (!dirty) setStatus({ label: 'Saved' })
      } catch (error) {
        if (signal.aborted) return
        if (error instanceof Retry) schedule(500)
        else if (error instanceof Conflict)
          setStatus({ label: 'Review', detail: error.message, conflict: error })
        else if (error instanceof TypeError || !navigator.onLine) setStatus({ label: 'Offline' })
        else
          setStatus({
            label: 'Retry',
            detail: error instanceof Error ? error.message : 'Check your browser’s site storage.',
          })
      } finally {
        running = false
        if (queued && !signal.aborted) schedule(250)
      }
    }
    function save(choice?: Choice) {
      dirty = true
      resolution = choice
      setStatus({ label: navigator.onLine ? 'Syncing' : 'Offline' })
      schedule(180)
    }
    manual.current = save
    resume.current = () => {
      if (queued) schedule(150)
    }
    function edit() {
      save()
    }
    function check() {
      if (!document.hidden) schedule()
    }
    function offline() {
      setStatus({ label: 'Offline' })
    }
    function storage(e: StorageEvent) {
      if (e.key === preference || e.key === storageKey || e.key === null) {
        reload = true
        schedule()
      }
    }
    window.addEventListener('coach-change', edit)
    window.addEventListener('online', check)
    window.addEventListener('offline', offline)
    window.addEventListener('focus', check)
    window.addEventListener('storage', storage)
    document.addEventListener('visibilitychange', check)
    const poll = window.setInterval(check, 15000)
    schedule()
    return () => {
      controller.abort()
      window.clearTimeout(timer)
      window.clearInterval(poll)
      window.removeEventListener('coach-change', edit)
      window.removeEventListener('online', check)
      window.removeEventListener('offline', offline)
      window.removeEventListener('focus', check)
      window.removeEventListener('storage', storage)
      document.removeEventListener('visibilitychange', check)
    }
  }, [enabled, account, settings])
  useEffect(() => {
    if (!blocked && enabled) resume.current()
  }, [blocked, enabled, warning])
  function toggle() {
    if (!account) return
    try {
      const value = enabled ? 'paused-' + account : account
      localStorage.setItem(preference, value)
      setLink(value)
      setStatus({ label: enabled ? 'Paused' : 'Syncing' })
    } catch {
      setStatus({ label: 'Retry', detail: 'Enable browser storage to save this preference.' })
    }
  }
  return {
    available: !!account,
    enabled,
    linked: enabled || paused,
    status,
    toggle,
    sync: (choice?: Choice) => manual.current(choice),
  }
}
export type Sync = ReturnType<typeof useSync>
