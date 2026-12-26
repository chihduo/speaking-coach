import { useEffect, useState } from 'react'
import { courseModule, modeById, type PracticeMode } from './practiceModes'
import type { Session } from './practiceStorage'

export const lessonRoute = (s: Session) =>
  courseModule(s.script.original?.course) + '/' + s.script.original!.youtube!.id

const lastView = (id: string) => 'speaking-coach.view.' + id + '.route'

export function tabRoute(mode: PracticeMode) {
  try {
    const route = sessionStorage.getItem(lastView(mode.id))
    if (route?.startsWith(mode.id + '/')) return route
  } catch {
    // Storage can be disabled independently of navigation.
  }
  return mode.id
}

export function rememberView(id: string, route: string) {
  try {
    if (route === id) sessionStorage.removeItem(lastView(id))
    else sessionStorage.setItem(lastView(id), route)
  } catch {
    // The hash is still sufficient to restore the active screen.
  }
}

// URLs describe only what's open in this tab. Sync can replace the underlying
// library without switching the active mode or storing a global "last mode".
export function useNavigation() {
  const [route, setRoute] = useState(() => location.hash.slice(1))
  const [id, detail] = route.split('/')
  const linkedVideo = /^youtube=([\w-]{11})$/.exec(route)?.[1]
  const module = modeById(linkedVideo ? 'studio' : id)
  function navigate(to: string, replace = false) {
    if (location.hash.slice(1) !== to) {
      const url = location.pathname + location.search + (to ? '#' + to : '')
      if (replace) history.replaceState(null, '', url)
      else history.pushState(null, '', url)
    }
    if (to === route) return
    setRoute(to)
    window.scrollTo(0, 0)
  }
  useEffect(() => {
    if (module && !linkedVideo) rememberView(module.id, route)
    document.title = (module ? module.title + ' · ' : '') + 'Speaking Coach'
  }, [route])
  return { module, route, detail, linkedVideo, navigate }
}

export type Navigation = ReturnType<typeof useNavigation>
