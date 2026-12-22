import { sampleTick } from './faults.js'
import { HOME, HZ } from './contract.js'
import joints from './joints.json' with { type: 'json' }

// Only called with physically verified comparisons. Compare channels in
// matching units and take the first index on ties, never the largest value
// across a mixed observation vector.
function strongest(left, right, count) {
  let best = -1,
    difference = 0
  for (let i = 0; i < count; i++) {
    const d = Math.abs(left[i] - right[i])
    if (!Number.isFinite(d)) throw Error('Invalid response sample')
    if (d > difference) {
      best = i
      difference = d
    }
  }
  return best
}

export function responseEvidence({ original, control, alternative, first }) {
  const { identity } = original
  const { lagSteps, decimation } = identity
  // Run mode saves a held target once per interval. The lab expands it
  // into four substeps and carries an explicit observation queue.
  const lap = identity.version === 'run-1' && identity.at == null
  const at = lap ? identity.event.at : identity.at
  if (
    !control ||
    control.traceHash !== original.traceHash ||
    !alternative ||
    lagSteps !== 4 ||
    decimation !== 4 ||
    !Number.isInteger(first)
  )
    throw Error('Expected a matched comparison with a one-tick command queue')
  const a = original.rows,
    b = alternative.rows
  function changed(field, size) {
    const last = a.length - (field === 'sensed' ? 1 : 2)
    for (let i = at; i <= last; i++) if (strongest(a[i][field], b[i][field], size) !== -1) return i
    return null
  }
  const sensed = changed('sensed', 34)
  const input = changed('obs', 34)
  const action = changed('action', joints.length)
  const target = changed('ctrl', joints.length * (lap ? 1 : decimation))
  // A physical difference need not produce a different action inside the
  // horizon. Absence of an observable response is not evidence of one.
  if ([sensed, input, action, target].includes(null)) return null
  const k = strongest(a[action].action, b[action].action, joints.length)
  // Prefer gyro for the historical comparison. When the first change is
  // isolated to another group, compare only readings with matching units.
  const axis = strongest(a[input].obs, b[input].obs, 3)
  let channel = axis
  if (channel < 0 && a[input].sensor) {
    for (const [start, stop] of [
      [3, 6],
      [6, 20],
      [20, 34]
    ]) {
      const i = strongest(
        a[input].obs.slice(start, stop),
        b[input].obs.slice(start, stop),
        stop - start
      )
      if (i >= 0) {
        channel = start + i
        break
      }
    }
  }
  if (channel < 0 || target !== action + 1) return null
  const pair = (fn) => [fn(a), fn(b)]
  const sourceTicks = pair((rows) => sampleTick(rows[input], channel))
  const readings = pair((rows) => rows[input].obs[channel])
  const offset = pair((rows) => rows[action].action[k])
  const applied = pair((rows) => rows[target].ctrl[k])
  if (applied[0] === applied[1]) return null
  for (const [i, rows] of [a, b].entries()) {
    if (
      readings[i] !== Math.fround(rows[sourceTicks[i]].sensed[channel]) ||
      applied[i] !== Math.fround(HOME[k] + offset[i])
    )
      throw Error('Response readings disagree with the recorded queues')
  }
  return {
    originalHash: original.traceHash,
    alternativeHash: alternative.traceHash,
    at,
    motion: first,
    sensed,
    input,
    action,
    target,
    joint: joints[k],
    ...(axis < 0 ? { channel, readings } : { axis }),
    sourceTicks,
    ...(axis >= 0 && { gyro: readings }),
    offset,
    applied
  }
}

export function inputSignal({ channel, axis }) {
  if (channel == null)
    return { index: axis, name: 'Gyro ' + 'XYZ'[axis], unit: '°/s', scale: 180 / Math.PI }
  if (channel < 6)
    return { index: channel, name: 'Gravity ' + 'XYZ'[channel - 3], unit: ' g', scale: 1 }
  const velocity = channel >= 20
  const joint = joints[channel - (velocity ? 20 : 6)].replaceAll('_', ' ')
  return {
    index: channel,
    name: joint + (velocity ? ' speed' : ' offset'),
    unit: velocity ? '°/s' : '°',
    scale: 180 / Math.PI
  }
}

export function responseSummary({ motion, input, target, sourceTicks }) {
  const stale = sourceTicks[0] < sourceTicks[1]
  const age = ((sourceTicks[1] - sourceTicks[0]) * 1000) / HZ
  const lead = (Math.abs(motion - target) * 1000) / HZ
  const samples = stale
    ? `The original used sensor readings ${age} ms older than the comparison.`
    : input > sourceTicks[0]
      ? `Both walks used readings ${((input - sourceTicks[0]) * 1000) / HZ} ms old.`
      : 'Both walks used current sensor readings.'
  const order =
    motion === target
      ? 'Motion and the motor target first differed in the same sample.'
      : motion < target
        ? `Motion changed ${lead} ms before the motor target.`
        : `The motor target changed ${lead} ms before motion.`
  return { order, samples }
}
