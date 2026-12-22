// A testable single-variable prompt. Never infer a physical cause from an
// endpoint, or estimate a new trajectory from the previous controller's tape.
import { speedCommand } from './contract.js'
import { names } from './evidence.js'
import { regression } from './policy-lab-fleet.js'

const knobs = ['Bias', 'Tilt gain', 'Turn gain']
export function preview(gains, degrees, rate) {
  const obs = [rate, 0, 0, 0, 0, -Math.cos((degrees * Math.PI) / 180)]
  return (100 * speedCommand(obs, 0.2, gains)).toFixed(1)
}

export function suggestion(gains, side) {
  const [bias, tilt, turn] = gains
  // If a walk fell, isolate angular speed feedback. A short walk tests
  // preserving pace. An off-center walk tests stronger tilt feedback.
  const round = (x) => +x.toFixed(5)
  let index, value, question
  if (side?.fall != null && turn > 0) {
    index = 2
    value = turn / 2
    question = 'Can less braking during turns keep the duck upright?'
  } else if (side?.fall != null && turn === 0) {
    index = 2
    value = 0.06
    question = 'Does slowing down during turns prevent the fall?'
  } else if (side?.x < 0.45 && bias < 1.35 && (turn || tilt)) {
    index = 0
    value = Math.min(1.35, round(bias + 0.05))
    question = 'Can holding full speed longer close the distance?'
  } else if (tilt < 4) {
    index = 1
    value = Math.min(4, round(tilt + 0.5))
    question = 'Does slowing down more as the body tilts help?'
  } else {
    index = 1
    value = 3.5
    question = 'Does keeping more speed as the body tilts help?'
  }
  return {
    index,
    gains: gains.with(index, value),
    question,
    label: knobs[index] + ' ' + gains[index] + ' → ' + value
  }
}

export function diagnose(results, gains) {
  const failures = results.filter(regression)
  if (!failures.length) return null
  const counts = new Map()
  for (const { scenario } of failures) counts.set(scenario, (counts.get(scenario) ?? 0) + 1)
  const [key, n] = [...counts].sort((a, b) => b[1] - a[1])[0]
  const first = failures.find((row) => row.scenario === key)
  const total = failures.length
  return {
    text: names[key] + ' · ' + n + ' of ' + total + (total === 1 ? ' regression' : ' regressions'),
    mission: results.indexOf(first),
    ...suggestion(gains, first.candidate)
  }
}
