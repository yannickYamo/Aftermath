import { test } from 'node:test'
import assert from 'node:assert/strict'
import { traceData } from '../frontend/warehouse-scope.js'
import report from '../reports/warehouse.json' with { type: 'json' }
import detail from '../reports/warehouse-detail.json' with { type: 'json' }
import { withDetail } from '../frontend/warehouse-detail.js'

const { before, after } = withDetail(report, detail)
const pair = [before[0], after[0]]
const names = ['Starting', 'Trained']
test('factory scope labels follow the selected duck and end on their own clocks', () => {
  const { series, x, y, end } = traceData(pair, 1, names, 'yaw')
  assert.equal(series[0].label, 'Trained')
  assert.equal(series[1].label, 'Starting')
  assert.equal(end, 600)
  assert.equal(series[0].end, 363)
  assert.equal(series[0].samples.at(-1).tick, 362)
  assert.equal(x(300), 50)
  assert.equal(y(0), 50)
  assert.equal(y(1.2), 0)
  assert.equal(y(-1.2), 100)
})
test('a training attempt shows its own speed and lean in display units', () => {
  const rows = report.epochs[0].trials
  const speed = traceData(rows, 2, ['A', 'B', 'C', 'D'], 'speed')
  assert.equal(speed.series.length, 1)
  assert.equal(speed.series[0].samples[0].value, 20)
  const tilt = traceData(rows, 2, ['A', 'B', 'C', 'D'], 'tilt')
  const last = rows[2].frames.at(-1)
  assert.deepEqual(tilt.series[0].samples.at(-1), {
    tick: last.tick,
    value: (last.tilt * 180) / Math.PI
  })
  assert.ok(tilt.series[0].samples.every((p) => tilt.y(p.value) >= 0 && tilt.y(p.value) <= 100))
})
test('motor scope uses physical positions and applied targets from the same trial', () => {
  for (let joint = 0; joint < 14; joint++) {
    const { series } = traceData(pair, 1, names, 'joint', joint)
    const last = after[0].frames.at(-1)
    assert.deepEqual(series[0].samples.at(-1), {
      tick: last.tick,
      value: (last.qpos[7 + 2 * joint] * 180) / Math.PI
    })
    assert.deepEqual(series[1].samples.at(-1), {
      tick: last.sensors.tick,
      value: (last.sensors.ctrl[joint] * 180) / Math.PI
    })
  }
})

test('a trace without commands has no samples, even when another controller ran', () => {
  const absent = { ...pair[0], frames: pair[0].frames.map(({ tick }) => ({ tick })) }
  for (const channel of ['speed', 'yaw', 'joint']) {
    const { series, end, high, low } = traceData([absent, pair[1]], 0, names, channel, 3)
    assert.deepEqual(series[0].samples, [])
    assert.equal(end, 600)
    assert.ok(Number.isFinite(high) && Number.isFinite(low))
    if (channel === 'joint') assert.deepEqual(series[1].samples, [])
    else assert.ok(series[1].samples.length > 0)
  }
})
