import { useState } from 'react'

const prefix = 'speaking-coach.view.'

export function clearViewSettings() {
  try {
    for (const key of Object.keys(sessionStorage))
      if (key.startsWith(prefix)) sessionStorage.removeItem(key)
  } catch {
    // No stored view preferences are available in this browser.
  }
}

// Browsing filters belong to this browser tab. Keep them out of synced practice data.
export function useViewSetting<T extends string | number | boolean>(key: string, initial: T) {
  const name = prefix + key
  const [value, set] = useState<T>(() => {
    try {
      const saved = JSON.parse(sessionStorage.getItem(name) ?? 'null')
      if (typeof saved === typeof initial) return saved
    } catch {
      // Storage can be unavailable on the portable page.
    }
    return initial
  })
  return [
    value,
    (next: T) => {
      set(next)
      try {
        sessionStorage.setItem(name, JSON.stringify(next))
      } catch {
        // Filtering still works in memory.
      }
    },
  ] as const
}
