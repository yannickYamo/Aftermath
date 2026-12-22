import training from '../reports/recovery-training.json' with { type: 'json' }
import locked from '../reports/recovery.json' with { type: 'json' }
import recovery from '../frontend/recovery.json' with { type: 'json' }
import protocol from './recovery/protocol.json' with { type: 'json' }
import { verifyTraining, studyInputs } from './recovery/checkpoint.js'
import { analyze } from './recovery/analysis.js'
import { AT } from '../frontend/contract.js'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { aggregate, gate } from './evaluate.js'
import study from '../reports/robustness.json' with { type: 'json' }
import severity from '../reports/severity.json' with { type: 'json' }
import results from '../frontend/results.json' with { type: 'json' }

for (const report of [study, severity]) {
  for (const [path, expected] of Object.entries(report.hashes)) {
    const actual = createHash('sha256').update(readFileSync(path)).digest('hex')
    assert.equal(
      actual,
      expected,
      'Stale simulation report for ' + path + '. Regenerate the study and severity sweep.'
    )
  }
}
const { cells, totals } = aggregate(study.trials)
assert.deepEqual(results, {
  cells,
  totals,
  weights: study.weights,
  rule: study.rule,
  recommendation: gate(cells, study.trials, totals)
})
for (const key of Object.keys(results)) assert.deepEqual(results[key], study[key])

// These counts appear beside the selected experiment. Check the underlying
// outcomes and ensure none includes the fixed playground onset.
assert.equal(severity.policy, 'base')
assert.equal(new Set(severity.onsets).size, 5)
assert.ok(!severity.onsets.includes(AT))
for (const g of severity.groups) {
  assert.deepEqual(
    g.trials.map((t) => t.at),
    severity.onsets
  )
  assert.equal(g.n, g.trials.length)
  assert.equal(g.success, g.trials.filter((t) => t.success).length)
  for (const t of g.trials) {
    assert.equal(t.success, t.x >= 0.45 && Math.abs(t.y) < 0.2 && t.fallAt === null)
  }
}

verifyTraining(training)
assert.deepEqual(protocol.controls, { base: null, rule: results.rule, prior: results.weights })
assert.deepEqual(locked.hashes, studyInputs(), 'Recovery evaluation source mismatch')
assert.deepEqual(recovery, { ...analyze(locked.trials), weights: training.weights })
for (const key of Object.keys(recovery)) assert.deepEqual(locked[key], recovery[key])
