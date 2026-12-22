import test from 'node:test'
import assert from 'node:assert/strict'
import example from '../reports/warehouse.json' with { type: 'json' }
import {
  trainingPlan,
  longerSearch,
  trainingContrast,
  contrastText,
  nextExperiment
} from '../frontend/warehouse-learning.js'
import { routeSeeds } from '../frontend/warehouse.js'
import { pathDecision } from '../frontend/warehouse-decision.js'

test('the plan separates search cost from repeated tests and hazard-only challenges', () => {
  assert.equal(trainingPlan(3, 20).total, 92)
  assert.equal(trainingPlan(1, 3).total, 16)
  assert.equal(trainingPlan(5, 10, true).total, 40)
  assert.match(trainingPlan(3, 20).help, /80 simulations/)
  assert.deepEqual([1, 3, 5].map(longerSearch), [3, 5, undefined])
})

// Synthetic metadata exercises the validation boundary only. Production
// trajectories and search winners are checked in the bundled walkthrough.
function fixture() {
  const current = { ...example, hazards: [] }
  const previous = {
    ...current,
    epochs: current.epochs.slice(0, 1),
    policy: current.epochs[0].policy,
    after: current.after.map((t) => ({
      ...t,
      hash: 'short' + t.seed,
      repeat: 'short' + t.seed,
      forkInput: 'earlier command',
      forkOutput: 'earlier action',
      tick: t.tick + 10
    }))
  }
  return { current, previous }
}
test('extra search counts the paired tradeoff and ignores misses for timing', () => {
  const { current, previous } = fixture()
  previous.after[0].outcome = 'Timeout'
  const result = trainingContrast(previous, current)
  assert.deepEqual(
    [result.from, result.to, result.gained, result.lost, result.shared],
    [1, 3, 1, 0, 2]
  )
  assert.match(contrastText(result), /0\.20 s faster/)
  assert.equal(result.previousRuns[0].frames, undefined)
  const mixed = {
    ...current,
    after: current.after.map((t, i) => (i === 1 ? { ...t, outcome: 'Fell' } : t))
  }
  assert.match(
    contrastText(trainingContrast(previous, mixed)),
    /1 gained.*1 lost.*1 new safety failure/
  )
})
test('the same winner needs identical runs and an ineffective fork cannot imply improvement', () => {
  const { current, previous } = fixture()
  delete previous.after[0].forkInput
  assert.equal(trainingContrast(previous, current).verified, false)
  previous.after[0].forkInput = current.after[0].forkInput
  assert.match(contrastText(trainingContrast(previous, current)), /could not be verified/)
  previous.policy = current.policy
  assert.throws(() => trainingContrast(previous, current), /did not repeat/)
  previous.after = current.after
  assert.match(contrastText(trainingContrast(previous, current)), /same settings/)
})
test('longer practice rejects a changed search, environment, baseline, seed or repeat', () => {
  for (const alter of [
    (r) => (r.route[1][0] += 0.01),
    (r) => r.hazards.push({ kind: 'push' }),
    (r) => r.searchSeed++,
    (r) => (r.initial.gain += 0.1),
    (r) => (r.epochs[0].trials[0].hash = 'mismatch'),
    (r) => (r.before[0].hash = r.before[0].repeat = 'mismatch'),
    (r) => r.after[0].seed++,
    (r) => (r.runtime.engine = 'different'),
    (r) => (r.after[1].repeat = null)
  ]) {
    const { previous, current } = fixture()
    const different = structuredClone(previous)
    alter(different)
    assert.throws(() => trainingContrast(different, current))
  }
})
test('guidance prioritizes a loss over more training and wider testing over a perfect small sample', () => {
  assert.match(nextExperiment(example, pathDecision(example)), /Test more starts/)
  const failed = { ...example, after: example.before }
  assert.match(nextExperiment(failed, pathDecision(failed)), /longer search/)
  const loss = { ...example, before: example.after, after: example.before }
  assert.match(nextExperiment(loss, pathDecision(loss)), /Inspect delivery 01/)
  assert.match(nextExperiment({ ...loss, program: true }, {}), /Several hazards/)
})

test('a completed hazard check never suggests more starts after the twentieth', () => {
  const starts = routeSeeds(20).map((seed) => ({
    seed,
    outcome: 'Docked',
    eventPrefix: 'shared',
    hash: 'same',
    repeat: 'same'
  }))
  const report = { before: starts, after: starts, trainedOn: 'none', verified: true }
  const advice = nextExperiment(report, { regression: false })
  assert.match(advice, /20 starts.*different hazard/)
  assert.doesNotMatch(advice, /more starts/)
})
