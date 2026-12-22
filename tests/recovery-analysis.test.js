import test from 'node:test'
import assert from 'node:assert/strict'
import { analyze } from '../experiments/recovery/analysis.js'
import protocol from '../experiments/recovery/protocol.json' with { type: 'json' }

function outcome(success, fallAt = null) {
  return { success, fallAt, x: success ? 0.45 : 0.1, y: 0 }
}

function sample(
  completes = (policy, scenario, i) => scenario === 'clean' || i < (policy === 'candidate' ? 12 : 8)
) {
  const trials = []
  for (const policy of ['base', 'rule', 'prior', 'candidate']) {
    for (const scenario of ['clean', 'push', 'slip', 'delay', 'combined']) {
      const ticks = scenario === 'clean' ? [100] : protocol.locked
      ticks.forEach((at, i) =>
        trials.push({
          policy,
          scenario,
          at,
          traceHash: (trials.length + 1).toString(16).padStart(64, '0'),
          ...outcome(completes(policy, scenario, i))
        })
      )
    }
  }
  return trials
}

test('recovery analysis pairs by task, including the single clean trial only in totals', () => {
  const trials = sample((policy, scenario, i) =>
    scenario === 'clean' ? policy === 'candidate' : policy === 'candidate' && i < 10
  )
  const report = analyze(trials)
  assert.deepEqual(analyze(trials.toReversed()), report)
  assert.equal(report.recommendation, 'Review')
  assert.equal(report.cells.length, 20)
  assert.deepEqual(report.totals.at(-1), { policy: 'candidate', n: 81, success: 41, worst: 0.5 })
  const combined = report.cells.at(-1)
  assert.equal(combined.at, protocol.locked[19])
  assert.equal(combined.n, 20)
  assert.ok(combined.low > 0.29 && combined.low < 0.3)
  assert.ok(combined.high > 0.7 && combined.high < 0.71)
  // Ten blocks with four wins each yield a much wider interval than 80 IID tasks.
  assert.deepEqual(
    report.comparisons,
    ['base', 'rule', 'prior'].map((policy) => ({
      policy,
      wins: 40,
      losses: 0,
      delta: 0.5,
      low: 0.3,
      high: 0.7
    }))
  )
})

test('bootstrap preserves equal and opposite paired outcomes within each timing', () => {
  const trials = sample(
    (policy, scenario) =>
      scenario === 'clean' || (policy === 'candidate' ? scenario === 'push' : scenario === 'delay')
  )
  const report = analyze(trials)
  assert.deepEqual(report.comparisons[0], {
    policy: 'base',
    wins: 20,
    losses: 20,
    delta: 0,
    low: 0,
    high: 0
  })
  assert.equal(report.recommendation, 'Hold')
})

test('one matched loss blocks review despite a gain in every disturbance slice', () => {
  const trials = sample()
  const candidate = trials.find((r) => r.policy === 'candidate' && r.scenario === 'slip')
  Object.assign(candidate, outcome(false))
  const { totals, comparisons, recommendation } = analyze(trials)
  assert.ok(totals.at(-1).success > totals[0].success)
  assert.equal(comparisons[0].losses, 1)
  assert.equal(recommendation, 'Hold')
})

test('an additional fall on a previously unsuccessful task also blocks review', () => {
  const trials = sample()
  trials.at(-1).fallAt = 296
  const report = analyze(trials)
  assert.equal(report.comparisons[0].losses, 0)
  assert.equal(report.cells.at(-1).falls, 1)
  assert.equal(report.recommendation, 'Hold')
})

test('ties with either non-baseline comparator and an empty success slice block review', () => {
  for (const opponent of ['rule', 'prior']) {
    const tie = sample(
      (policy, scenario) => scenario === 'clean' || policy === 'candidate' || policy === opponent
    )
    assert.equal(analyze(tie).recommendation, 'Hold')
  }
  const noCombined = sample(
    (policy, scenario) =>
      scenario === 'clean' || (policy === 'candidate' && scenario !== 'combined')
  )
  assert.equal(analyze(noCombined).recommendation, 'Hold')
})

test('invalid paired evidence cannot produce a recommendation', () => {
  assert.throws(() => analyze(sample().slice(1)), /Incomplete/)
  for (const [patch, reason] of [
    [{ at: protocol.train[0] }, /Off-schedule/],
    [{ at: protocol.locked[0] }, /Duplicate/],
    [{ policy: 'learned' }, /Off-schedule/],
    [{ scenario: 'other' }, /Off-schedule/],
    [{ traceHash: null }, /digest/],
    [{ traceHash: sample().at(-2).traceHash }, /reused/],
    [{ x: NaN }, /outcome/],
    [{ y: Infinity }, /outcome/],
    [{ fallAt: 297 }, /outcome/],
    [{ fallAt: -1 }, /outcome/],
    [{ success: true }, /outcome/],
    [{ x: 0.45, y: -0.2, success: true }, /outcome/]
  ]) {
    const trials = sample()
    Object.assign(trials.at(-1), patch)
    assert.throws(() => analyze(trials), reason)
  }
})
