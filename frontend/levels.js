import { onsetRange } from './onset.js'
import { balance, recovery } from './balance.js'
import { AT, HZ } from './contract.js'
import severity from '../reports/severity.json' with { type: 'json' }

// Keep playground settings independent of the ordering of the study report.
const presets = {
  push: { field: 'forceN', values: [2, 4, 6, 8], label: 'Side force' },
  slip: { field: 'friction', values: [0.8, 0.4, 0.2, 0.05], label: 'Friction' },
  delay: { field: 'lagTicks', values: [2, 4, 6, 8], label: 'Sensor lag' }
}

export const levels = Object.entries(presets).flatMap(([scenario, { field, values, label }]) =>
  values.map((value, i) => {
    const group = severity.groups.find(
      (g) => g.scenario === scenario && g.field === field && g.value === value
    )
    if (!group) throw Error('Missing severity group for ' + scenario + ' ' + value)
    const key = i === values.length - 1 ? scenario : scenario + '-' + value
    const text = {
      push: value + ' N',
      slip: value.toFixed(2),
      delay: (1000 * value) / HZ + ' ms'
    }[scenario]
    return {
      scenario,
      key,
      text,
      label,
      group,
      options: { at: AT, [field]: value },
      cleanKey: key === scenario ? 'clean' : key + '-clean'
    }
  })
)

export function levelFor(key) {
  if (key === recovery.key) return recovery
  if (key === balance.key) return balance
  const level = levels.find((level) => level.key === key)
  if (!level) throw Error('Unknown disturbance setting')
  return level
}

// The live workbench keeps >=1 second of lead-in and >=2 seconds of
// follow-through. Recorded examples and frozen studies retain their onsets.
export { onsetRange }
export function atStep(key, at) {
  const level = levels.find((item) => item.key === key)
  if (!level || !Number.isInteger(at) || at < onsetRange.min || at > onsetRange.max)
    throw Error('Choose a playground step between 1.00 and 4.00 seconds.')
  return { ...level.options, at }
}
