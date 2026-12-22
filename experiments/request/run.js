import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync, mkdirSync, writeFileSync, renameSync } from 'node:fs'
import { inspect, digest } from '../../backend/inspect.js'
import assets from '../../backend/assets.lock.json' with { type: 'json' }
import runtime from '../../backend/runtime.lock.json' with { type: 'json' }
import { simulator } from '../../frontend/runtime.js'
import { network } from '../../frontend/velstand.js'
import prior from '../../reports/followup.json' with { type: 'json' }
import plan from './plan.json' with { type: 'json' }
import { schedule, latch, options, audit, summarize } from './study.js'

const sha = (bytes) => createHash('sha256').update(bytes).digest('hex')
const paths = [
  ...Object.keys(prior.hashes),
  'reports/followup.json',
  'backend/inspect.js',
  'experiments/recovery/method.js',
  ...['plan.json', 'protocol.md', 'study.js', 'run.js'].map((name) => 'experiments/request/' + name)
]
const hashes = Object.fromEntries(paths.map((path) => [path, sha(readFileSync(path))]))
for (const [path, expected] of Object.entries(prior.hashes))
  assert.equal(hashes[path], expected, path)
assert.deepEqual(plan.settings, prior.plan.settings)
assert.ok(plan.prospective.every((t) => t > Math.max(...prior.plan.onsets)))
assert.equal(new Set(plan.prospective).size, 20)
const dir = '.artifacts/requests'
mkdirSync(dir, { recursive: true })
function checked(path, expected) {
  const data = readFileSync('.artifacts/' + path)
  assert.equal(sha(data), expected, 'Changed dependency ' + path)
  return new Uint8Array(data)
}

async function setup() {
  const files = new Map()
  for (const [name, hash] of Object.entries(assets.sha256)) {
    const bytes = checked('rl/' + name, hash)
    if (name.startsWith('src/')) files.set(name.split('/microduck/')[1], bytes)
  }
  checked('mujoco.js', runtime['mujoco.js'][1])
  const wasmBinary = checked('mujoco.wasm', runtime['mujoco.wasm'][1])
  const { default: load } = await import('../../.artifacts/mujoco.js')
  const mj = await load({ wasmBinary })
  const { tensors } = inspect()
  const infer = network(tensors)
  // runtime.js records obs before inference. Preserve that proposal and
  // capture the separate input passed to VelStand, before any physics step.
  let active = null
  const run = simulator(
    mj,
    files,
    61,
    (proposal) => {
      const input = proposal.slice()
      if (active.rule) input[48] = active.rule.next(proposal[48])
      active.issued.push(input[48])
      return infer(input)
    },
    digest,
    'velstand-js-1'
  )
  async function arm(at, rule = null) {
    assert.equal(active, null, 'Concurrent trials are unsupported')
    active = { rule, issued: [] }
    try {
      const { latency, ...record } = await run(plan.scenario, options(at))
      return { record, issued: active.issued }
    } finally {
      active = null
    }
  }
  return { arm, verifyNetwork: network(tensors) }
}

const { arm, verifyNetwork } = await setup()
const rows = []
for (const { cohort, at } of schedule) {
  const original = await arm(at)
  const control = await arm(at)
  const rule = latch(cohort, at)
  const alternative = await arm(at, rule)
  assert.deepEqual(rule.issued, alternative.issued)
  const triplet = { cohort, at, fork: rule.fork, original, control, alternative }
  const row = await audit(triplet, verifyNetwork)
  const json = JSON.stringify(triplet)
  const file = dir + '/' + cohort + '-' + at + '.json'
  writeFileSync(file + '.tmp', json)
  renameSync(file + '.tmp', file)
  rows.push({ ...row, artifactSha256: sha(json) })
  console.log(
    cohort,
    at,
    'trigger',
    row.fork,
    'fall',
    row.original.fallAt,
    '→',
    row.alternative.fallAt
  )
}
const summary = summarize(rows)
const report = {
  node: process.version,
  hashes,
  plan,
  weights: prior.plan.weights.candidate,
  summary,
  rows
}
const path = 'reports/requests.json'
if (process.argv.includes('--check')) assert.deepEqual(report, JSON.parse(readFileSync(path)))
else {
  writeFileSync(path + '.tmp', JSON.stringify(report, null, 2) + '\n')
  renameSync(path + '.tmp', path)
}
console.log(JSON.stringify(summary))
