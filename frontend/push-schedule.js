// The long playground varies a single input, pulse amplitude. Timing is
// fixed relative to the first pulse. The zero-force arm keeps the schedule.
import { AT, END, HZ } from './contract.js'

export const pulseTicks = HZ / 10
export function extendedOptions(scenario, options = {}) {
  const horizon = 2 * END
  if (scenario !== 'push') return { ...options, horizon }
  return { ...options, secondAt: (options.at ?? AT) + END, horizon }
}

export function checkSchedule(scenario, identity, end) {
  if (!Object.hasOwn(identity, 'secondAt')) return
  if (
    end !== 2 * END ||
    !['push', 'clean'].includes(scenario) ||
    !Number.isInteger(identity.secondAt) ||
    identity.secondAt !== identity.at + END ||
    identity.secondAt + pulseTicks > end ||
    !(identity.forceN > 0)
  )
    throw Error('Invalid second push schedule')
}

// Wrap only the generated long contract. The published six-second contract
// and historical long records without a secondAt retain their original tape.
export function repeatedTape(single) {
  return (scenario, tick, identity) => {
    const sample = single(scenario, tick, identity)
    if (scenario === 'push' && tick >= identity.secondAt && tick < identity.secondAt + pulseTicks)
      sample.force = identity.forceN
    return sample
  }
}

export function referenceKey(key, cleanKey, long) {
  return long && key === 'push' ? 'push-clean' : cleanKey
}

export function pushLabel({ forceN, secondAt }) {
  return (secondAt == null ? '' : '2 × ') + forceN + ' N for 100 ms'
}
