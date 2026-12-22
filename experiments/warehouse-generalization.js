// Freeze the clear-floor winners before testing any hazard. This is a
// development screen, never an input to training or a route switch.
import assert from 'node:assert/strict'
import { localModel } from './long-local.js'
import { runModel } from '../frontend/run-physics.js'
import {
  DEFAULT_ROUTE,
  FAULTS,
  epochSeeds,
  routeSeeds,
  startingPolicy,
  timedOnset
} from '../frontend/warehouse.js'
import { warehouseTrial } from '../frontend/warehouse-physics.js'
import budgets from '../reports/warehouse-budgets.json' with { type: 'json' }

const seeds = [0, 10, 20, 30, 40].map((offset, i) => 41 * (200 + i) + offset)
const policies = [startingPolicy, ...budgets.budgets.map((b) => b.policy)]
const used = new Set([...epochSeeds(5), ...routeSeeds(20)])
assert.ok(seeds.every((seed) => !used.has(seed)))
const { mj, files, infer } = await localModel()
const model = await runModel(mj, files, infer)
// Count reads on both integrations. Only the onset needs a second read
// to locate a new delay. A read is a snapshot, never a physics step.
let reads = 0
const counted = {
  ...model,
  sample(...args) {
    reads++
    return model.sample(...args)
  }
}
let savedReads = 0

async function delivery(fault, seed, policy) {
  const request = { op: 'warehouse', route: DEFAULT_ROUTE, fault, seed, policy }
  reads = 0
  const run = await warehouseTrial(counted, request)
  const repeat = await warehouseTrial(counted, request)
  const delayed = fault === 'delay'
  assert.equal(reads, 2 * (run.tick + 1 + Number(delayed)))
  if (delayed) savedReads += 2 * (run.tick - run.at)
  assert.equal(run.hash, repeat.hash)
  if (fault !== 'none') assert.ok(run.effective)
  return run
}

async function checkStart(fault, seed) {
  const runs = []
  for (const policy of policies) runs.push(await delivery(fault, seed, policy))
  assert.equal(new Set(runs.map((t) => t.prefix)).size, 1)
  for (const field of ['forkInput', 'forkOutput']) {
    assert.equal(new Set(runs.map((t) => t[field])).size, runs.length)
  }
  return {
    seed,
    onset: fault === 'none' ? null : timedOnset(seed),
    outcomes: runs.map((t) => t.outcome),
    ticks: runs.map((t) => t.tick),
    hashes: runs.map((t) => t.hash)
  }
}

const slices = []
for (const fault of Object.keys(FAULTS)) {
  const starts = []
  for (const seed of seeds) starts.push(await checkStart(fault, seed))
  const docks = policies.map((_, i) => starts.filter((t) => t.outcomes[i] === 'Docked').length)
  slices.push({ fault, docks, starts })
  console.error(fault, docks)
}
console.error('Duplicate sensor snapshots avoided', savedReads)
console.log(
  JSON.stringify(
    { route: DEFAULT_ROUTE, training: 'Clear floor', rounds: [0, 1, 3, 5], policies, slices },
    null,
    2
  )
)
