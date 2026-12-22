// Exploratory regression pair, selected while testing the live onset slider.
// Each push has its own unchanged control and clean trajectory. Comparing the
// two onset times is separate from the within-onset intervention test.
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { setup } from './local.js'
import { atStep } from '../frontend/levels.js'
import { compare } from '../frontend/lab-replay.js'
import { describe } from '../frontend/evidence.js'
import { HZ } from '../frontend/contract.js'

const { run } = await setup()
const report = {
  scope: 'Exploratory timing pair, excluded from controller scores',
  hz: HZ,
  trials: []
}
const pushed = []
let clean
for (const at of [100, 119]) {
  const options = atStep('push-4', at)
  const original = await run('push', options)
  const repeat = await run('push', options)
  const without = await run('clean', options)
  const first = await compare(original, repeat, without)
  assert.equal(first, at + 1)
  const forceTicks = original.rows.filter((row) => row.force !== 0)
  assert.deepEqual(
    forceTicks.map((r) => [r.tick, r.force]),
    Array.from({ length: 5 }, (_, i) => [at + i, 4])
  )
  if (clean) assert.deepEqual(without.rows, clean.rows)
  clean = without
  pushed.push(original)
  const outcome = (r) => {
    const { fall, completed, x, lateral } = describe(r.rows)
    return { hash: r.traceHash, fall, completed, forwardM: x, sidewaysM: lateral }
  }
  report.trials.push({
    at,
    first,
    forceN: options.forceN,
    durationMs: (forceTicks.length * 1000) / HZ,
    original: outcome(original),
    unchanged: repeat.traceHash,
    without: outcome(without)
  })
}
const [early, late] = pushed
assert.deepEqual({ ...early.identity, at: 119 }, late.identity)
assert.deepEqual(early.rows.slice(0, 100), late.rows.slice(0, 100))
assert.deepEqual(early.rows[100].qpos, late.rows[100].qpos)
assert.deepEqual(early.rows[100].qvel, late.rows[100].qvel)
assert.deepEqual(
  report.trials.map((t) => [t.original.fall, t.original.completed, t.without.completed]),
  [
    [null, true, true],
    [null, false, true]
  ]
)
const path = 'reports/timing.json'
if (process.argv.includes('--write')) writeFileSync(path, JSON.stringify(report, null, 2) + '\n')
assert.deepEqual(report, JSON.parse(readFileSync(path, 'utf8')))
console.log('Matched 4 N timing pair · two unchanged reruns and identical clean walks')
