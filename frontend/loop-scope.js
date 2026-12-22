import { servoTarget, supportedServo } from './servo.js'
import { HOME } from './contract.js'

// Angles on all four strips share a vertical scale and one simulation clock.
// Each strip is drawn once per joint. Playback only moves its cursor.
const channels = ['observed', 'requested', 'applied', 'actual']
export function loopStrips(samples) {
  const last = samples.length - 1
  const values = samples.flatMap((p) => channels.map((key) => p[key])).filter((x) => x !== null)
  const min = Math.min(...values)
  const extent = Math.max(...values) - min || 1
  const x = (i) => +((i * 200) / last).toFixed(2)
  const y = (value) => +(31 - ((value - min) * 28) / extent).toFixed(2)
  return channels.map((key) => {
    // Only the motor target is held through the interval. There is no
    // controller decision or sensor sample sent to VelStand at the final pose.
    const points = samples.flatMap((p, i) => {
      if (p[key] === null) return []
      const row = y(p[key])
      return key === 'applied' && i < last
        ? [x(i) + ',' + row, x(i + 1) + ',' + row]
        : [x(i) + ',' + row]
    })
    return { key, points: points.join(' '), x }
  })
}

// Keep the scale fixed even while the selected joint or cursor moves. On a
// matched pair compare controller requests. A single run has no reference,
// so show the absolute gap between the applied target and driven hinge.
export function jointOverview(original, alternative) {
  const reviewed = supportedServo(original.identity)
  const values = original.rows.slice(0, -1).map((row, tick) =>
    Array.from(HOME, (home, j) => {
      const gap = alternative
        ? Math.fround(home + row.action[j]) - Math.fround(home + alternative.rows[tick].action[j])
        : (reviewed ? servoTarget(row.ctrl[j]) : row.ctrl[j]) - row.qpos[7 + 2 * j]
      if (!Number.isFinite(gap)) throw Error('Missing joint sample')
      return Math.abs((gap * 180) / Math.PI)
    })
  )
  const peak = Math.max(...values.map((row) => Math.max(...row)))
  return { values, peak }
}
