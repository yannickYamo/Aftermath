import test from 'node:test'
import assert from 'node:assert/strict'
import example from '../reports/warehouse.json' with { type: 'json' }
import { pairLabels, pairSummary } from '../frontend/warehouse-pairs.js'
import { routeSeeds } from '../frontend/warehouse.js'
import { pathDecision } from '../frontend/warehouse-decision.js'

test('recorded fleet counts each delivery once and times only paired docks', () => {
  const { prior, next, gained, lost, gaps, neither, repeats, valid } = pairSummary(example)
  assert.deepEqual(
    [prior, next, gained, lost, gaps.length, neither, repeats, valid],
    [2, 3, [0], [], 2, 0, 6, true]
  )
  assert.throws(() => pairSummary({ ...example, after: example.after.slice(1) }), /Incomplete/)
})

// Synthetic decisions, never displayed as simulated trajectories.
test('ten extra deliveries are preliminary even when all repeats match', () => {
  const trials = (outcome) =>
    routeSeeds(10).map((seed) => ({
      outcome,
      seed,
      prefix: 'p' + seed,
      hash: outcome + seed,
      repeat: outcome + seed
    }))
  const report = { before: trials('Timeout'), after: trials('Docked'), verified: true }
  const stats = pairSummary(report)
  assert.deepEqual([stats.prior, stats.next, stats.repeats, stats.matched], [0, 10, 20, 10])
  assert.equal(pathDecision(report).practice, true)
  assert.equal(pathDecision(report).promote, false)
  report.after[2].seed = report.before[2].seed = report.after[0].seed
  assert.equal(pairSummary(report).valid, false)
})

test('a new hazard can also be a lost delivery, never count it twice', () => {
  const after = example.after.map((t, i) => (i === 1 ? { ...t, outcome: 'Keep out' } : t))
  const s = pairSummary({ ...example, after })
  assert.deepEqual([s.unsafe, s.lost, s.gained], [[1], [1], [0]])
  assert.equal(s.lost.length + s.gained.length + s.neither + s.gaps.length, s.count)
})

test('a challenge checks the event prefix and labels the same controller on both sides', () => {
  const report = {
    ...example,
    trainedOn: 'none',
    before: example.before.map((t, i) => ({
      ...t,
      prefix: 'x',
      eventPrefix: example.after[i].eventPrefix
    }))
  }
  assert.deepEqual(pairLabels(report), ['Reference', 'Challenge'])
  assert.equal(pairSummary(report).valid, true)
  report.before[0].eventPrefix = 'changed'
  assert.equal(pairSummary(report).valid, false)
  assert.deepEqual(pairLabels({ startingFault: 'none' }), ['Saved', 'Retrained'])
})
