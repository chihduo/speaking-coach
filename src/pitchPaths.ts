import { speechWindow } from './phraseTiming'
import type { Profile } from './session'

function line(profile: Profile, limit: number) {
  const { points } = profile
  const { start, duration } = speechWindow(profile)
  const segments: number[][][] = []
  // A small symmetric smoothing window reduces jitter without bridging silent gaps.
  points.forEach(([time, pitch], i) => {
    const x = ((time - start) / duration) * 1000
    if (i === 0 || time - points[i - 1][0] > 0.105) segments.push([])
    let total = pitch * 3,
      count = 3
    for (const j of [i - 2, i - 1, i + 1, i + 2]) {
      if (points[j] && Math.abs(points[j][0] - time) <= 0.065) {
        total += points[j][1]
        count++
      }
    }
    segments.at(-1)!.push([x, 60 - ((total / count) * 54) / limit])
  })
  return segments.map((path) => {
    let d = 'M' + path[0].join(' ')
    for (let i = 1; i < path.length - 1; i++) {
      const [x, y] = path[i],
        [nx, ny] = path[i + 1]
      d += ' Q' + x + ' ' + y + ' ' + (x + nx) / 2 + ' ' + (y + ny) / 2
    }
    const last = path.at(-1)!
    return {
      d: d + ' L' + last.join(' '),
      area: d + ' L' + last.join(' ') + ' V120 H' + path[0][0] + ' Z',
    }
  })
}

export function pitchPaths(reference: Profile, take?: Profile) {
  const max = (clip: Profile) => clip.points.reduce((m, [, v]) => Math.max(m, Math.abs(v)), 4)
  const limit = Math.max(max(reference), take ? max(take) : 0)
  return { ref: line(reference, limit), own: take && line(take, limit) }
}
