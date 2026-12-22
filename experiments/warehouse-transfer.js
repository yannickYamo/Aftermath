// Freeze the exported clean controller. Retrain from that same incumbent
// independently for each disturbance. The first column of the matched
// evaluation also measures transfer without retraining.
import { localModel } from './long-local.js'
import { runModel } from '../frontend/run-physics.js'
import { trainFleet, FAULTS } from '../frontend/warehouse.js'
import { warehouseTrial } from '../frontend/warehouse-physics.js'
import clean from '../reports/warehouse.json' with { type: 'json' }
const { mj, files, infer } = await localModel()
const model = await runModel(mj, files, infer)
const run = (request) => warehouseTrial(model, request)
const checks = []
const brief = ({ outcome, seed, tick, hash, at, effective, repeat }) => ({
  outcome,
  seed,
  tick,
  hash,
  at,
  effective,
  repeat
})
for (const fault of Object.keys(FAULTS).filter((f) => f !== 'none')) {
  const { verified, epochs, policy, before, after } = await trainFleet({
    route: clean.route,
    initial: clean.policy,
    fault,
    run
  })
  const history = epochs.map(({ trials, policy, reward }) => ({
    policy,
    reward,
    outcomes: trials.map((t) => t.outcome)
  }))
  checks.push({
    fault,
    verified,
    history,
    policy,
    before: before.map(brief),
    after: after.map(brief)
  })
  console.error(
    fault,
    verified,
    policy,
    before.map((t) => t.outcome),
    after.map((t) => t.outcome)
  )
}
console.log(
  JSON.stringify(
    { version: clean.version, route: clean.route, initial: clean.policy, checks },
    null,
    2
  )
)
