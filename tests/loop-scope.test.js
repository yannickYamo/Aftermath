import assert from 'node:assert/strict'
import { test } from 'node:test'
import { HOME } from '../frontend/contract.js'
import { loopStrips, jointOverview } from '../frontend/loop-scope.js'
import { feedbackChart } from '../frontend/feedback.js'

test('four strips use the same angle scale and only the held target extends to the end', () => {
  const points = loopStrips([
    { observed: 0, requested: 1, applied: 0, actual: 0 },
    { observed: 0, requested: 2, applied: 1, actual: 1 },
    { observed: null, requested: null, applied: null, actual: 2 }
  ])
  assert.deepEqual(
    points.map((p) => p.points),
    ['0,31 100,31', '0,17 100,3', '0,31 100,31 100,17 200,17', '0,31 100,17 200,3']
  )
  for (const p of points) assert.equal(p.x(1), 100)
})

test('all 14 channels use driven angles on a single walk and matched requests on a pair', () => {
  const data = {
    ctrl: Array.from(HOME),
    qpos: Array(35).fill(999),
    action: Array(14).fill(0)
  }
  for (const [j, home] of HOME.entries()) data.qpos[7 + 2 * j] = home - (j * Math.PI) / 180
  const original = { rows: [data, {}] }
  const single = jointOverview(original)
  assert.deepEqual(
    single.values[0].map(Math.round),
    Array.from({ length: 14 }, (_, i) => i)
  )
  assert.equal(Math.round(single.peak), 13)
  const other = structuredClone(original)
  other.rows[0].action[11] = Math.PI / 4
  const pair = jointOverview(original, other)
  assert.equal(pair.values[0][13], 0)
  assert.equal(Math.round(pair.values[0][11]), 45)
  assert.equal(pair.values.length, 1)
  delete other.rows[0].action[10]
  assert.throws(() => jointOverview(original, other), /Missing/)
})

test('a zoomed control chart keeps absolute ticks and ends on the real next target', () => {
  const rows = Array.from({ length: 201 }, (_, tick) => ({
    tick,
    lag: 0,
    sensed: Array(34).fill(0),
    obs: Array(61).fill(0),
    action: Array(14).fill(0),
    ctrl: Array.from({ length: 56 }, (_, i) => HOME[i % 14]),
    qpos: Array(35).fill(1)
  }))
  const record = { scenario: 'push', identity: { lagSteps: 4, decimation: 4, at: 100 }, rows }
  const chart = feedbackChart(record, 'right_ankle', 390, 90, 150)
  assert.equal(chart.x(90), 38)
  assert.equal(chart.x(150), 376)
  assert.match(chart.markup, /2.00 s/)
  assert.doesNotMatch(chart.path + chart.markup, /undefined|NaN|Infinity/)
  assert.equal(chart.samples[150].applied, HOME[13])
  assert.throws(() => feedbackChart(record, 'right_ankle', 390, 90, 201), /window/)
})
