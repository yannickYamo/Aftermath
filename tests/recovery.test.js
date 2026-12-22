import test from 'node:test'
import assert from 'node:assert/strict'
import { AT, END, speedCommand } from '../frontend/contract.js'
import { split, score } from '../experiments/evaluate.js'
import { verifyTraining, studyInputs } from '../experiments/recovery/checkpoint.js'
import { random, tasks, trainingReturn } from '../experiments/recovery/method.js'
import { analyze } from '../experiments/recovery/analysis.js'
import plan from '../experiments/recovery/protocol.json' with { type: 'json' }
import training from '../reports/recovery-training.json' with { type: 'json' }
import report from '../reports/recovery.json' with { type: 'json' }
import display from '../frontend/recovery.json' with { type: 'json' }
import severity from '../reports/severity.json' with { type: 'json' }
import { examples, regressions, trial, followupLosses } from '../frontend/studies.js'

test('the locked schedule is reproducible and independent of all earlier onsets', () => {
  const prior = new Set([...Object.values(split).flat(), ...severity.onsets, AT])
  const ticks = Array.from({ length: 76 }, (_, i) => 65 + i).filter((t) => !prior.has(t))
  const draw = random(plan.scheduleSeed)
  for (let i = ticks.length - 1; i > 0; i--) {
    const j = Math.floor(draw() * (i + 1))
    ;[ticks[i], ticks[j]] = [ticks[j], ticks[i]]
  }
  assert.deepEqual(plan.train, ticks.slice(0, 4))
  assert.deepEqual(plan.validation, ticks.slice(4, 9))
  assert.deepEqual(plan.locked, ticks.slice(9, 29))
  assert.notEqual(plan.searchSeed, plan.scheduleSeed)
  for (const stage of ['train', 'validation']) {
    const selection = tasks(stage, 0, training.weights)
    assert.ok(selection.every((t) => t.scenario !== 'combined'))
    assert.equal(selection.length, 1 + 3 * plan[stage].length)
  }
})

test('the frozen candidate can be reconstructed only from training and validation records', () => {
  verifyTraining(training)
  assert.deepEqual(report.hashes, studyInputs())
  assert.deepEqual({ ...analyze(report.trials), weights: training.weights }, display)
  for (const [key, value] of Object.entries(display)) assert.deepEqual(report[key], value)
  for (const change of [
    (r) => (r.validation[0].episodes[1].at = plan.locked[0]),
    (r) => (r.weights[2] = 0.6),
    (r) => r.validation.reverse(),
    (r) => (r.training[1].reward += 1),
    (r) => r.training[0].episodes.pop()
  ]) {
    const copy = structuredClone(training)
    change(copy)
    assert.throws(() => verifyTraining(copy))
  }
})

test('speed control stays bounded and stationary episodes fail both objectives', () => {
  const obs = Array(61).fill(0)
  obs[5] = -1
  for (const c of training.training) {
    for (const rate of [0, 1, 10, 100]) {
      obs[0] = rate
      const speed = speedCommand(obs, 0.2, c.weights)
      assert.ok(speed >= 0 && speed <= Math.fround(0.2))
    }
  }
  const rows = Array.from({ length: END + 1 }, (_, tick) => ({
    tick,
    tilt: 0,
    qpos: [0, 0],
    obs: Array(61).fill(0)
  }))
  assert.equal(trainingReturn(rows), -0.5)
  assert.equal(score(rows).success, false)
  rows.at(-1).qpos[0] = 0.5
  rows.forEach((r) => (r.obs[48] = Math.fround(0.2)))
  assert.equal(trainingReturn(rows), 0.5)
  assert.equal(score(rows).success, true)
})

test('all baseline losses are inspectable as paired tasks with the recorded condition', () => {
  assert.equal(regressions.length, report.comparisons.find((c) => c.policy === 'base').losses)
  assert.equal(examples.length, 35 + 2 * (regressions.length + followupLosses.length))
  for (const { index, scenario, at, base, candidate } of regressions) {
    const left = trial(index),
      right = trial(index + 1)
    assert.equal(left.cell.partner, index + 1)
    assert.equal(right.cell.partner, index)
    assert.equal(base.success, true)
    assert.equal(candidate.success, false)
    assert.deepEqual(left.options, { at, weights: null, ...plan.conditions[scenario] })
    assert.deepEqual(right.options, { ...left.options, weights: training.weights })
  }
})

test('follow-up preserves every lost walk, including its inactive settings and null match', () => {
  assert.equal(followupLosses.length, 19)
  assert.equal(followupLosses.filter((r) => r.candidate.fallAt !== null).length, 5)
  assert.equal(new Set(followupLosses.map((r) => [r.scenario, r.at].join('/'))).size, 19)
  for (const { index, at, base, candidate } of followupLosses) {
    const left = trial(index),
      right = trial(index + 1)
    assert.equal(left.cell.study, 'followup')
    assert.equal(right.cell.partner, index)
    assert.equal(left.cell.partner, index + 1)
    assert.equal(base.success, true)
    assert.equal(candidate.success, false)
    for (const episode of [base, candidate]) assert.equal(episode.traceHash, episode.control)
    assert.deepEqual(left.options, { at, weights: null, forceN: 5, lagTicks: 3, friction: 0.3 })
    assert.deepEqual(right.options, { ...left.options, weights: training.weights })
  }
})
