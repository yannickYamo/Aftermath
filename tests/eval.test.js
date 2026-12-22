import test from 'node:test'
import assert from 'node:assert/strict'
import { score, summarize, gate, split, aggregate } from '../experiments/evaluate.js'

test('distinct disturbance onsets across training, validation and evaluation', () => {
  const ticks = Object.values(split).flat()
  assert.equal(new Set(ticks).size, ticks.length)
  assert.ok(ticks.every((t) => Number.isInteger(t) && t >= 65 && t <= 140))
})

test('stationary, lateral escape and sustained tilt fail independently', () => {
  const rows = Array.from({ length: 301 }, (_, tick) => ({ tick, tilt: 0, qpos: [0, 0] }))
  assert.equal(score(rows).success, false)
  rows[300].qpos = [0.45, -0.2]
  assert.equal(score(rows).success, false)
  rows[300].qpos = [0.45, 0]
  for (let i = 0; i < 4; i++) rows[i].tilt = 1.2
  assert.equal(score(rows).success, true)
  rows[4].tilt = 1.2
  assert.equal(score(rows).success, false)
  assert.equal(score(rows).fallAt, 0)
  assert.throws(() => score(rows.slice(1)), /Incomplete/)
})

test('paired counts expose regressions even with net improvement', () => {
  const base = split.locked.map((at, i) => ({
    at,
    scenario: 'slip',
    policy: 'base',
    fallAt: null,
    x: i,
    success: i === 0
  }))
  const learned = base.map((r) => ({ ...r, policy: 'learned', success: !r.success }))
  const cell = summarize(learned, base)
  assert.equal(cell.wins, 19)
  assert.equal(cell.losses, 1)
  assert.equal(cell.at, base[9].at)
  assert.ok(cell.low < 0.95 && cell.high > 0.95)
  assert.throws(() => summarize(learned, base.toReversed()), /Mismatched/)
})

function fixture() {
  const trials = report.trials.map((t) => {
    const success =
      t.scenario === 'clean' || t.policy === 'learned' || split.locked.indexOf(t.at) < 10
    return { ...t, success, fallAt: null, x: success ? 0.5 : 0, y: 0 }
  })
  return { trials, ...aggregate(trials) }
}

test('gate requires fully paired evidence and consistent metrics', () => {
  const { cells, trials, totals } = fixture()
  assert.equal(gate(cells, trials, totals), 'Review')
  assert.equal(gate(cells), 'Hold')
  assert.equal(gate(cells.slice(1), trials, totals), 'Hold')
  assert.equal(gate([...cells, cells[0]], trials, totals), 'Hold')
  assert.equal(gate(cells, trials, []), 'Hold')
  for (const change of [
    (d) => d.trials.pop(),
    (d) => (d.trials[2].at = d.trials[1].at),
    (d) => (d.trials[1].at = split.train[0]),
    (d) => (d.trials[0].x = NaN),
    (d) => (d.trials[0].success = false),
    (d) => (d.trials[0].fallAt = 297),
    (d) => d.cells[1].wins++,
    (d) => delete d.cells[1].losses,
    (d) => (d.cells[1].low = 2),
    (d) => d.totals[1].success++
  ]) {
    const d = fixture()
    change(d)
    assert.equal(gate(d.cells, d.trials, d.totals), 'Hold', String(change))
  }
})

test('a matched loss overrides aggregate gains', () => {
  const { trials } = fixture()
  const loss = trials.find((t) => t.policy === 'learned' && t.scenario === 'push')
  Object.assign(loss, { x: 0, success: false })
  const { cells, totals } = aggregate(trials)
  assert.ok(totals[2].success > totals[0].success)
  assert.equal(gate(cells, trials, totals), 'Hold')
})

import report from '../reports/robustness.json' with { type: 'json' }
import summary from '../frontend/results.json' with { type: 'json' }
test('published cells are backed by matched held-out trials', () => {
  assert.equal(report.trials.length, 243)
  assert.deepEqual(report.split, split)
  for (const key of Object.keys(summary)) assert.deepEqual(summary[key], report[key])
  for (const cell of summary.cells) {
    const rows = (p) => report.trials.filter((t) => t.policy === p && t.scenario === cell.scenario)
    const group = rows(cell.policy)
    assert.deepEqual(
      group.map((t) => t.at),
      cell.scenario === 'clean' ? [100] : split.locked
    )
    assert.deepEqual(summarize(group, rows('base')), cell)
  }
  assert.equal(gate(summary.cells, report.trials, summary.totals), summary.recommendation)
})
