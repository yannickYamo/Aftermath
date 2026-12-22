// Exploratory measurement pilot. These timings are spent after this run.
// One frozen policy, one 5 N pulse, 20 fixed later onset times, no model selection.
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { setup } from './local.js'
import { score, split } from './evaluate.js'
import { motionMetrics } from '../frontend/motion-metrics.js'
import { compare } from '../frontend/comparison.js'
import { AT, HZ } from '../frontend/contract.js'
import protocol from './recovery/protocol.json' with { type: 'json' }
import sweep from '../reports/severity.json' with { type: 'json' }

const onsets = Array.from({ length: 20 }, (_, i) => 141 + 2 * i)
const used = new Set([
  AT,
  ...Object.values(split).flat(),
  ...sweep.onsets,
  ...protocol.train,
  ...protocol.validation,
  ...protocol.locked
])
assert.ok(onsets.every((t) => !used.has(t)))
const forceN = 5
const sources = [
  'experiments/balance.js',
  'experiments/local.js',
  'experiments/evaluate.js',
  'frontend/motion-metrics.js',
  'frontend/runtime.js',
  'frontend/velstand.js',
  'frontend/contract.js',
  'frontend/comparison.js',
  'frontend/replay.js',
  'backend/runtime.lock.json',
  'backend/assets.lock.json'
]
const hashes = Object.fromEntries(
  sources.map((file) => [file, createHash('sha256').update(readFileSync(file)).digest('hex')])
)
const example = process.argv[2] ? Number(process.argv[2]) : null
if (example !== null) assert.ok(onsets.includes(example), 'Choose an odd tick from 141 to 179')
const trials = []
const { run } = await setup()
for (const at of onsets) {
  const options = { at, forceN }
  const original = await run('push', options)
  const control = await run('push', options)
  const clean = await run('clean', options)
  const first = await compare(original, control, clean)
  if (at === example) {
    writeFileSync(
      '.artifacts/balance-' + at + '.json',
      JSON.stringify({ original, control, alternative: clean, first })
    )
  }
  const task = score(original.rows)
  const motion = motionMetrics(original)
  assert.equal(task.fallAt, motion.fallTick)
  assert.equal(original.identity.weights, null)
  assert.ok(score(clean.rows).success)
  assert.equal(motionMetrics(clean).lossTick, null)
  assert.ok(motion.lossTick === null || motion.lossTick >= at)
  trials.push({
    at,
    first,
    originalHash: original.traceHash,
    nullHash: control.traceHash,
    cleanHash: clean.traceHash,
    completed: task.success,
    motion
  })
}
const count = (fn) => trials.filter(fn).length
const summary = {
  n: trials.length,
  completed: count((t) => t.completed),
  balanceLoss: count((t) => t.motion.lossTick !== null),
  stabilized: count((t) => t.motion.stableTick !== null),
  fell: count((t) => t.motion.fallTick !== null),
  stableAfterFall: count((t) => t.motion.fallRecoveryTick !== null)
}
const report = {
  scope:
    'Exploratory baseline only. Deterministic phase sweep. No independent seeds or candidate selection.',
  node: process.version,
  hz: HZ,
  forceN,
  durationMs: 100,
  onsets,
  hashes,
  summary,
  trials
}
writeFileSync('reports/balance.json', JSON.stringify(report, null, 2) + '\n')
console.table(summary)
