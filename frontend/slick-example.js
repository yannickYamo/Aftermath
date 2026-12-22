import sample from '../reports/slick-walk.json' with { type: 'json' }
import { recording } from './archive.js'
import { exportSupervisor } from './policy-lab-model.js'
import { testWalk } from './policy-lab-walk.js'

// The archive can only replay the exact tape used to select the rule.
export const featuredWalk = (original) => original?.traceHash === sample.base.hash

// On a verified live walk we offer a hypothesis based on the inputs.
// testWalk must still reproduce the local baseline and run the rule twice.
export function offerSlick(original, live) {
  if (!live) return featuredWalk(original)
  const id = original?.identity
  const settings = Object.keys(sample.identity)
  return (
    original?.scenario === sample.scenario &&
    original.end === 'horizon' &&
    original.rows?.length === sample.end + 1 &&
    !!id &&
    Object.keys(id).length === settings.length &&
    settings.every(
      (key) =>
        Object.hasOwn(id, key) && JSON.stringify(id[key]) === JSON.stringify(sample.identity[key])
    )
  )
}

export const slickModel = sample.model
export async function replaySlick(current, archive, options) {
  if (!featuredWalk(current.original)) throw Error('Different slick-floor walk')
  const keys = ['long-slip-control', 'slick-rule', 'slick-rule-control']
  const result = await testWalk(
    current,
    exportSupervisor(slickModel.gains),
    () => recording(archive, keys.shift()),
    options
  )
  if (JSON.stringify(result) !== JSON.stringify(sample))
    throw Error('Unexpected slick-floor result')
  return result
}
