import test from 'node:test'
import assert from 'node:assert/strict'
import { cmLabel, positionScales, finishLabel } from '../frontend/sweep-plot.js'

test('sweep axes retain the zero, thresholds and clean reference across all rows', () => {
  const base = { forwardM: 1.32, lateralM: 0 }
  const { forward, side } = positionScales([
    { forwardM: -0.67, lateralM: -0.31, base },
    { forwardM: 0.43, lateralM: 0.23, base }
  ])
  assert.deepEqual([forward.low, forward.high, forward.goal], [-75, 150, 45])
  assert.equal(forward.at(0), '33.333333%')
  assert.deepEqual([side.low, side.high, side.goal, side.upper], [-50, 50, -20, 20])
  assert.equal(side.at(0), '50%')
  assert.equal(side.at(-20), '30%')
  assert.equal(side.at(20), '70%')
  const flat = { forwardM: 0, lateralM: 0 }
  const scales = positionScales([{ ...flat, base: flat }])
  assert.equal(scales.forward.at(45), '90%')
  assert.equal(scales.side.at(20), '90%')
  assert.throws(() => positionScales([{ ...flat, base, forwardM: NaN }]), /Missing/)
})

test('display keeps a near miss on the measured side of both limits', () => {
  assert.equal(cmLabel(-0.20014, 20), '−20.014')
  assert.equal(cmLabel(-0.199999, 20), '> −20')
  assert.equal(cmLabel(0.450001, 45), '> 45')
  assert.equal(cmLabel(0.45, 45), '45.0')
})

test('fall onset takes precedence even at a qualifying finish position', () => {
  const row = { forwardM: 0.6, lateralM: -0.03, fallS: null, completed: false }
  assert.equal(finishLabel({ ...row, fallS: 4.3 }), 'Fell · 4.30 s')
  assert.equal(finishLabel({ ...row, lateralM: -0.2 }), 'Wide')
  assert.equal(finishLabel({ ...row, lateralM: -0.2, forwardM: 0.4 }), 'Short + Wide')
  assert.equal(finishLabel({ ...row, completed: true }), 'Finished')
})
