import assert from 'node:assert/strict'
import test from 'node:test'
import { digest } from '../backend/inspect.js'
import { report, summarizeSlices } from '../experiments/drift.js'
import { END } from '../frontend/contract.js'
import { effects, pairedInterval, project, sliceRate } from '../frontend/drift-analysis.js'
import { examples, regressions } from '../frontend/studies.js'
import drift from '../reports/drift.json' with { type: 'json' }
import benchmark from '../reports/drift-benchmark.json' with { type: 'json' }
import study from '../reports/recovery.json' with { type: 'json' }

const { slices, reference } = drift
const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-7)

test('drift report reproduces the locked matches without relying on order or repeating clean', () => {
  assert.deepEqual(report(), drift)
  assert.deepEqual(summarizeSlices(study.trials.toReversed()), slices)
  assert.deepEqual([drift.n, drift.wins, drift.losses], [80, 13, 7])
  assert.equal(reference.base.rate, 41 / 80)
  assert.equal(reference.candidate.rate, 47 / 80)
  for (const slice of slices) {
    const lost = regressions.filter((r) => r.scenario === slice.scenario).map((r) => r.at)
    assert.deepEqual(lost.toSorted(), slice.lossTicks.toSorted())
    for (const tick of slice.winTicks) {
      const matches = study.trials.filter((t) => t.scenario === slice.scenario && t.at === tick)
      assert.equal(matches.find((t) => t.policy === 'base').success, false)
      assert.equal(matches.find((t) => t.policy === 'candidate').success, true)
    }
  }
})

test('an incomplete, duplicated or mislabeled sample cannot enter the drift report', () => {
  const [first, second, ...rest] = study.trials
  assert.throws(() => summarizeSlices(rest), /Incomplete/)
  assert.throws(() => summarizeSlices([second, second, ...rest]), /Duplicate/)
  assert.throws(
    () => summarizeSlices([{ ...first, success: !first.success }, second, ...rest]),
    /outcome/
  )
})

test('mix first, then controller accounts for the change with no leftover term', () => {
  assert.deepEqual(drift.effects, { mixPp: -9.75, policyPp: -3, totalPp: -12.75 })
  assert.deepEqual(effects(reference, reference), { mixPp: 0, policyPp: 7.5, totalPp: 7.5 })
  const onlyLag = project(slices, 100)
  assert.deepEqual(onlyLag.weights, { push: 0, slip: 0, delay: 1, combined: 0 })
  assert.equal(onlyLag.base.rate, 7 / 20)
  assert.equal(onlyLag.candidate.rate, 5 / 20)
  assert.equal(project(slices, 0).weights.delay, 0)
  for (let share = 0; share <= 100; share++) {
    const next = project(slices, share)
    const { mixPp, policyPp, totalPp } = effects(reference, next)
    const other = (100 - share) / 3
    close(next.base.rate * 100, (34 * other + 7 * share) / 20)
    close(next.candidate.rate * 100, (42 * other + 5 * share) / 20)
    close(mixPp + policyPp, totalPp)
    close(totalPp, 100 * (next.candidate.rate - 41 / 80))
  }
})

test('extra compute doubles work including failed attempts and cannot change completion', () => {
  for (const share of [0, 25, 57.1, 70, 100]) {
    const usual = project(slices, share)
    const extra = project(slices, share, true)
    assert.deepEqual(effects(reference, extra), effects(reference, usual))
    assert.equal(extra.callsPerAttempt, END * 2)
    for (const policy of ['base', 'candidate']) {
      assert.equal(extra[policy].rate, usual[policy].rate)
      close(extra[policy].callsPerSuccess, 2 * usual[policy].callsPerSuccess)
      close(usual[policy].callsPerSuccess * usual[policy].rate, END)
    }
  }
  const failed = slices.map((s) => ({ ...s, candidate: 0 }))
  assert.deepEqual(project(failed, 50).candidate, { rate: 0, callsPerSuccess: null })
})

test('paired onset resampling reproduces the original interval and includes the shifted uncertainty', () => {
  const { low, high } = study.comparisons.find((c) => c.policy === 'base')
  assert.deepEqual(pairedInterval(slices, 25), { lowPp: low * 100, highPp: high * 100 })
  assert.deepEqual(pairedInterval(slices, 70), { lowPp: -20, highPp: 13 })
  const ties = slices.map((s) => ({
    ...s,
    candidate: s.base,
    wins: 0,
    losses: 0,
    winTicks: [],
    lossTicks: []
  }))
  assert.deepEqual(pairedInterval(ties, 70), { lowPp: 0, highPp: 0 })
})

test('invalid shares, missing strata and impossible matched outcomes are rejected', () => {
  for (const share of [-1, 101, NaN, Infinity, '70'])
    assert.throws(() => project(slices, share), /percentage/)
  assert.throws(() => project(slices, 25, 1), /boolean/)
  assert.throws(() => project(slices.slice(1), 25), /slice/)
  assert.throws(() => project(slices.with(0, slices[1]), 25), /slice/)
  assert.throws(() => sliceRate(slices[0], 'unknown'), /count/)
  const first = slices[0]
  for (const mutation of [
    { lossTicks: [129, 129] },
    { lossTicks: [129, 0] },
    { base: 0 },
    { n: 0 },
    { candidate: 30 }
  ])
    assert.throws(() => pairedInterval(slices.with(0, { ...first, ...mutation }), 70))
})

test('timing archive pins the five baseline examples and charges all verified decisions', () => {
  const { traces, rounds, episodesPerRound, completedPerRound, normal, redundant } = benchmark
  assert.equal(benchmark.sha256, digest)
  const selected = examples.filter(
    (c) => c.study === 'moderate' && c.policy === 'base' && c.partner == null
  )
  assert.equal(traces.length, episodesPerRound)
  assert.equal(episodesPerRound, selected.length)
  for (const [index, trace] of traces.entries()) {
    const { scenario, at } = selected[index]
    const trial = study.trials.find(
      (t) => t.policy === 'base' && t.scenario === scenario && t.at === at
    )
    assert.deepEqual(trace, { scenario, at, traceHash: trial.traceHash, success: trial.success })
  }
  assert.equal(completedPerRound, traces.filter((t) => t.success).length)
  for (const [sample, count] of [
    [normal, 1],
    [redundant, 2]
  ]) {
    assert.equal(sample.decisions, END * rounds * episodesPerRound)
    assert.equal(sample.verifiedOutputs, sample.decisions * count)
    assert.equal(sample.callsPerAttempt, END * count)
    assert.equal(sample.roundMs.length, rounds)
    assert.ok(sample.p50Ms > 0 && sample.p50Ms <= sample.p95Ms && sample.p95Ms <= sample.p99Ms)
    close(
      sample.msPerSuccess,
      sample.roundMs.reduce((a, b) => a + b, 0) / (rounds * completedPerRound)
    )
  }
})
