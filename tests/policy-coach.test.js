import { test } from 'node:test'
import assert from 'node:assert/strict'
import { diagnose, preview, suggestion } from '../frontend/policy-lab-coach.js'
import { exportSupervisor } from '../frontend/policy-lab-model.js'
import { featuredWalk, offerSlick, replaySlick } from '../frontend/slick-example.js'
import walk from '../reports/slick-walk.json' with { type: 'json' }
import fleet from '../reports/rule-fleet.json' with { type: 'json' }

test('editor computes a bounded requested speed on identical sample inputs', () => {
  assert.equal(preview([1, 4, 0.12], 5, 1), '10.6')
  assert.equal(preview([1, 0.25, 0.12], 5, 1), '17.2')
  assert.equal(preview([1.35, 0, 0], 10, 2), '20.0')
  assert.equal(preview([1, 4, 0.12], 25, 2), '0.0')
})
test('a prompt changes exactly one bounded coefficient across failure types', () => {
  for (const gains of [
    [1, 4, 0.12],
    [1.35, 0, 0],
    [1, 0, 0],
    [1.349999, 3.9999, 0.00001]
  ]) {
    for (const side of [{ fall: 0 }, { fall: null, x: 0.26 }, { fall: null, x: 0.8 }]) {
      const trial = suggestion(gains, side)
      assert.equal(trial.gains.filter((v, i) => v !== gains[i]).length, 1)
      assert.notEqual(trial.gains[trial.index], gains[trial.index])
      assert.doesNotThrow(() => exportSupervisor(trial.gains))
    }
  }
})
test('diagnosis counts a new fall and a lost finish in the same mission once', () => {
  const { model, results } = fleet[0]
  const sample = structuredClone(results)
  sample[20].candidate.fall = 190
  const result = diagnose(sample, model.gains)
  assert.equal(result.text, 'Side push · 4 of 5 regressions')
  assert.equal(result.mission, 20)
  assert.equal(diagnose(results.slice(0, 4), model.gains), null)
})
test('live offers the rule for the default setup independently of the measured outcome', async () => {
  const original = {
    scenario: walk.scenario,
    identity: Object.fromEntries(Object.entries(walk.identity).reverse()),
    end: 'horizon',
    rows: Array(walk.end + 1),
    traceHash: 'a'.repeat(64)
  }
  assert.equal(offerSlick(original, true), true)
  assert.equal(offerSlick(original, false), false)
  await assert.rejects(replaySlick({ original }, {}), /Different/)
  for (const change of [
    { scenario: 'compound' },
    { end: 'timeout' },
    { rows: [] },
    ...[
      { friction: 0.06 },
      { at: 101 },
      { command: [0.1, 0, 0] },
      { weights: [1, 4, 0.12] },
      { engine: 'other' },
      { policySHA256: 'other' },
      { horizon: 300 },
      { extra: 1 }
    ].map((fields) => ({ identity: { ...original.identity, ...fields } }))
  ]) {
    assert.equal(offerSlick({ ...original, ...change }, true), false)
  }
})
test('the selected success cannot be applied to a different slick-floor walk', async () => {
  assert.equal(featuredWalk({ traceHash: walk.base.hash }), true)
  await assert.rejects(
    replaySlick({ original: { traceHash: walk.candidate.hash } }, {}),
    /Different/
  )
})

import screen from '../reports/slick-screen.json' with { type: 'json' }
import examples from '../reports/policy-lab-slick.json' with { type: 'json' }
import { testFleet } from '../frontend/policy-lab-fleet.js'
import { ruleDecision } from '../frontend/rule-decision.js'
import { readFileSync } from 'node:fs'

test('the worked success is labelled as selected and follows the same model to a held decision', async () => {
  const { model } = walk
  assert.equal(screen.results.length, 209)
  assert.equal(screen.results.filter((r) => !r.fall).length, 18)
  assert.deepEqual(
    screen.results.filter((r) => r.completed).map((r) => r.trace),
    [walk.candidate.hash]
  )
  assert.equal(walk.base.hash, screen.results[0].trace)
  assert.equal(walk.firstMotion, 4)
  assert.equal(walk.onsetTick, 100)
  const report = await testFleet(
    { model, bytes: exportSupervisor(model.gains), walk, examples },
    80
  )
  const { decision: d } = report
  assert.equal(d.current, 36)
  assert.equal(d.rule, 33)
  assert.equal(d.action, 'hold')
  assert.equal(d.gains.length, 6)
  assert.equal(d.losses.length, 9)
  assert.equal(d.falls.length, 0)
  assert.deepEqual(
    d.byCondition.find((r) => r.scenario === 'slip'),
    { scenario: 'slip', current: 1, rule: 0, n: 20, regressions: 1 }
  )
  assert.equal(await ruleDecision(report), readFileSync('docs/slick-decision.svg', 'utf8'))
})

test('the development screen documents every loss witness or no-gain case', () => {
  const audit = JSON.parse(readFileSync('reports/rule-example.json', 'utf8'))
  assert.equal(audit.cases.length, 76)
  assert.equal(audit.cases.filter((row) => row.reason === 'lost-finish').length, 66)
  assert.equal(audit.cases.filter((row) => row.reason === 'no-gain').length, 10)
})
