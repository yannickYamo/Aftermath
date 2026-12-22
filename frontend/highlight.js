import { END, HZ } from './contract.js'

// The presentation clock addresses verified samples only. Slow the half
// second around the fork and hold its first differing pose long enough to
// inspect. Playback after the highlight continues on the ordinary clock.
const tickMs = 1000 / HZ
const holdMs = 600

export function highlight(at, first, gap, last = END) {
  if (
    ![at, first, gap].every(Number.isInteger) ||
    at < 0 ||
    first <= at ||
    gap < first ||
    gap > last
  )
    throw Error('Invalid comparison landmarks')
  const start = Math.max(0, at - HZ / 2)
  const slowFrom = Math.max(start, at - 5)
  const slowUntil = Math.min(gap, first + 20)
  const lead = (slowFrom - start) * tickMs
  const split = lead + (first - slowFrom) * 4 * tickMs
  const release = split + holdMs
  const normal = release + (slowUntil - first) * 4 * tickMs
  const duration = normal + (gap - slowUntil) * tickMs
  function frame(ms) {
    if (ms >= duration) return { tick: gap, phase: 'stop' }
    if (ms < lead) return { tick: start + Math.floor(Math.max(0, ms) / tickMs), phase: 'walk' }
    if (ms < split)
      return { tick: slowFrom + Math.floor((ms - lead) / (4 * tickMs)), phase: 'slow' }
    if (ms < release) return { tick: first, phase: 'split' }
    if (ms < normal)
      return { tick: first + Math.floor((ms - release) / (4 * tickMs)), phase: 'slow' }
    return { tick: slowUntil + Math.floor((ms - normal) / tickMs), phase: 'walk' }
  }
  return { start, duration, frame }
}
