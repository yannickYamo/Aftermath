import assert from 'node:assert/strict'
import plan from './protocol.json' with { type: 'json' }
import training from '../../reports/recovery-training.json' with { type: 'json' }
import { analyze } from './analysis.js'
import { studyInputs, verifyTraining } from './checkpoint.js'
import { tasks } from './method.js'
import { save, withPool } from './pool.js'

verifyTraining(training)
const hashes = studyInputs()
const policies = { ...plan.controls, candidate: training.weights }
const jobs = Object.entries(policies).flatMap(([policy, weights]) =>
  tasks('locked', policy, weights)
)
await withPool(async (batch) => {
  const trials = await batch(jobs)
  assert.deepEqual(studyInputs(), hashes, 'Study changed during evaluation')
  const result = { ...analyze(trials), weights: training.weights }
  save('reports/recovery.json', { node: process.version, hashes, ...result, trials })
  save('frontend/recovery.json', result)
  console.table(result.totals)
  console.table(result.comparisons)
  console.log(result.recommendation)
})
