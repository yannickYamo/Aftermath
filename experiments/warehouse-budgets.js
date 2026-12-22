// Keep the reference recipe unchanged. Compare two training budgets on the
// same development tapes and check that their shared attempts really match.
import assert from 'node:assert/strict'
import { localModel } from './long-local.js'
import { runModel } from '../frontend/run-physics.js'
import { trainFleet, DEFAULT_ROUTE, searchSeed } from '../frontend/warehouse.js'
import { warehouseTrial } from '../frontend/warehouse-physics.js'
import { pathDecision } from '../frontend/warehouse-decision.js'
import reference from '../reports/warehouse.json' with { type: 'json' }

const { mj, files, infer } = await localModel()
const model = await runModel(mj, files, infer)
const run = (request) => warehouseTrial(model, request)
const hashes = (trials) => trials.map((t) => t.hash)
const budgets = []
for (const epochCount of [1, 3, 5]) {
  // warehouse:check separately reproduces the full default JSON.
  const report =
    epochCount === 3
      ? reference
      : await trainFleet({
          route: DEFAULT_ROUTE,
          fault: 'none',
          epochCount,
          run
        })
  assert.deepEqual(hashes(report.before), hashes(reference.before))
  for (const [i, epoch] of report.epochs.slice(0, 3).entries())
    assert.deepEqual(hashes(epoch.trials), hashes(reference.epochs[i].trials))
  for (const t of [...report.before, ...report.after]) assert.equal(t.hash, t.repeat)
  assert.ok(report.verified)
  budgets.push({
    epochCount,
    integrations: epochCount * 4 + report.after.length * 4,
    trainingSeeds: report.epochs.map((e) => e.trials[0].seed),
    policy: report.policy,
    decision: pathDecision(report),
    deliveries: report.after.map(({ seed, outcome, tick, hash }) => ({ seed, outcome, tick, hash }))
  })
}
console.log(JSON.stringify({ reference: 'reports/warehouse.json', searchSeed, budgets }, null, 2))
