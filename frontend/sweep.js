import { extendedOptions } from './push-schedule.js'
// Development runs vary exactly one input at a fixed onset. The locked
// controller trials have their own schedules and never enter this path.
import { AT, END, HZ } from './contract.js'
import { LONG, horizon } from './horizon.js'
import { levels, atStep } from './levels.js'
import { describe } from './evidence.js'
import { responseEvidence } from './response.js'
import { sha256 } from './replay.js'

export function sweepPlan(scenario, at, length, recorded) {
  const settings = levels.filter((l) => l.scenario === scenario)
  if (settings.length !== 4 || ![END, LONG].includes(length) || (recorded && at !== AT))
    throw Error('Unavailable experiment settings')
  return settings.map(({ key, text, group }) => {
    const settings = atStep(key, at)
    const options = length === LONG ? extendedOptions(scenario, settings) : settings
    return { scenario, key, text, field: group.field, options }
  })
}

function outcome(record) {
  const { x, lateral, fall, completed, peak } = describe(record.rows)
  return {
    forwardM: x,
    lateralM: lateral,
    fallS: fall === null ? null : fall / HZ,
    completed,
    peakDeg: (peak.tilt * 180) / Math.PI
  }
}

// verifiedPair must go through the same null, prefix, effect and trace
// validators as the main comparison. Then check what is held fixed ACROSS
// comparisons. Inactive tape settings change the clean trace's identity,
// so compare the clean samples themselves as well as controller identity.
export async function runSweep(plan, verifiedPair, progress, active) {
  const rows = []
  const pairs = new Map()
  let reference
  for (const item of plan) {
    if (!active()) return
    const { scenario, field, key, options, text } = item
    progress(rows.length, text)
    const context = await verifiedPair(item, active)
    if (!active()) return
    const { original, control, alternative, first, levelKey, source } = context
    const { identity } = original
    if (
      scenario !== original.scenario ||
      levelKey !== key ||
      identity.weights !== null ||
      Object.entries(options).some(([name, value]) => identity[name] !== value) ||
      horizon(original) !== (options.horizon ?? END) ||
      !Number.isInteger(first) ||
      control.traceHash !== original.traceHash ||
      alternative.scenario !== 'clean' ||
      pairs.has(key)
    )
      throw Error('The verified walk does not match its experiment setting')
    const fixed = { ...identity }
    delete fixed[field]
    const clean = await sha256(new TextEncoder().encode(JSON.stringify(alternative.rows)))
    const signature = JSON.stringify({ fixed, clean, source, scenario, field })
    if (reference !== undefined && signature !== reference)
      throw Error('Reference walk changed across settings')
    reference = signature
    const response = responseEvidence(context)
    rows.push({
      key,
      text,
      scenario,
      source,
      onsetS: identity.at / HZ,
      secondPushS: identity.secondAt == null ? null : identity.secondAt / HZ,
      durationS: horizon(original) / HZ,
      ...outcome(original),
      base: outcome(alternative),
      splitS: first / HZ,
      inputS: response && response.input / HZ,
      targetS: response && response.target / HZ,
      hash: original.traceHash,
      controlHash: control.traceHash,
      baseHash: alternative.traceHash
    })
    pairs.set(key, context)
  }
  if (rows.length !== 4) throw Error('Incomplete sweep')
  return { rows, pairs }
}

export function commonOrder(rows) {
  if (!rows.length || rows.some((r) => r.targetS === null)) return
  const differences = rows.map((r) => Math.round((r.targetS - r.splitS) * 1000))
  const ms = differences[0]
  if (!ms || !differences.every((d) => ms === d)) return
  const [first, second] = ms > 0 ? ['motion', 'the motor target'] : ['the motor target', 'motion']
  return `At all ${rows.length} settings, ${first} differed from the clean walk ${Math.abs(ms)} ms before ${second} did.`
}

export function sweepCSV(rows) {
  const header = [
    'source',
    'scenario',
    'setting',
    'onset_s',
    'duration_s',
    'completed',
    'forward_m',
    'signed_lateral_m',
    'peak_tilt_deg',
    'fall_s',
    'first_input_difference_s',
    'first_target_difference_s',
    'first_motion_difference_s',
    'base_completed',
    'base_forward_m',
    'base_signed_lateral_m',
    'base_peak_tilt_deg',
    'base_fall_s',
    'second_push_s',
    'disturbed_sha256',
    'unchanged_sha256',
    'baseline_sha256'
  ]
  const entries = rows.map((r) => [
    r.source,
    r.scenario,
    r.text,
    r.onsetS,
    r.durationS,
    r.completed,
    r.forwardM,
    r.lateralM,
    r.peakDeg,
    r.fallS,
    r.inputS,
    r.targetS,
    r.splitS,
    r.base.completed,
    r.base.forwardM,
    r.base.lateralM,
    r.base.peakDeg,
    r.base.fallS,
    r.secondPushS,
    r.hash,
    r.controlHash,
    r.baseHash
  ])
  return [header, ...entries].map((r) => r.join(',')).join('\r\n') + '\r\n'
}
