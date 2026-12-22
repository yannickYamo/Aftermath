// One denominator per route. A repeat validates a run and never adds a
// delivery. Only mutual finishes can be timed against one another.
import { routeSeeds } from './warehouse.js'

export const docked = (trial) => trial.outcome === 'Docked'
const hazard = new Set(['Off map', 'Fell', 'Keep out'])
const schedule = routeSeeds(20)

export function pairLabels({ trainedOn, startingFault }) {
  if (trainedOn != null) return ['Reference', 'Challenge']
  return startingFault ? ['Saved', 'Retrained'] : ['Starting', 'Trained']
}

export function pairSummary({ before, after, trainedOn }) {
  const count = before.length
  if (!count || count !== after.length) throw Error('Incomplete route pairs')
  const unsafe = [],
    lost = [],
    gained = [],
    gaps = []
  // With a fixed controller, the shared prefix ends at the first hazard.
  const prefix = trainedOn != null ? 'eventPrefix' : 'prefix'
  let matched = 0,
    repeats = 0
  for (const [i, b] of after.entries()) {
    const a = before[i]
    if (a[prefix] && a[prefix] === b[prefix] && a.seed === schedule[i] && a.seed === b.seed)
      matched++
    for (const t of [a, b]) if (t.hash && t.hash === t.repeat) repeats++
    // Safety flags can overlap lost deliveries. Never add these to the partition.
    if (hazard.has(b.outcome) && a.outcome !== b.outcome) unsafe.push(i)
    if (docked(a) && !docked(b)) lost.push(i)
    if (!docked(a) && docked(b)) gained.push(i)
    if (docked(a) && docked(b)) gaps.push(a.tick - b.tick)
  }
  const prior = gaps.length + lost.length
  const next = gaps.length + gained.length
  const valid = matched === count && repeats === 2 * count
  return {
    count,
    prior,
    next,
    gained,
    lost,
    unsafe,
    gaps,
    neither: count - prior - gained.length,
    matched,
    repeats,
    valid,
    full: count === schedule.length
  }
}
