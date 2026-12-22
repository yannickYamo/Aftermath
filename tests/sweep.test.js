import test from 'node:test'
import assert from 'node:assert/strict'
import { commonOrder, runSweep, sweepCSV, sweepPlan } from '../frontend/sweep.js'

test('sweeps use the available strengths, a fixed controller step and a declared duration', () => {
  assert.deepEqual(
    sweepPlan('push', 119, 300, false).map((p) => p.options),
    [2, 4, 6, 8].map((forceN) => ({ at: 119, forceN }))
  )
  assert.deepEqual(
    sweepPlan('delay', 100, 600, true).map((p) => p.options),
    [2, 4, 6, 8].map((lagTicks) => ({ at: 100, lagTicks, horizon: 600 }))
  )
  for (const args of [
    ['push', 110, 300, true],
    ['slip', 100, 500, false],
    ['combined', 100, 300, false],
    ['push', 120.5, 300, false]
  ])
    assert.throws(() => sweepPlan(...args))
})

test('a consistent difference is reported only when all settings agree on order and timing', () => {
  const row = { targetS: 2.02, splitS: 2.04 }
  assert.match(commonOrder([row, row]), /motor target differed.*20 ms before motion/)
  assert.match(
    commonOrder([{ targetS: 2.04, splitS: 2.02 }]),
    /motion differed.*20 ms before the motor/
  )
  for (const targetS of [null, 2.04, 2, 2.06]) {
    assert.equal(commonOrder([row, { ...row, targetS }]), undefined)
  }
})

// Check the aggregation contract in isolation. tests/archive.mjs and the
// production DOM exercises cover the real paired MuJoCo records and gates.
function fixture({ key, options }) {
  const identity = { ...options, lagSteps: 4, decimation: 4, weights: null }
  const rows = Array.from({ length: 301 }, (_, tick) => ({
    tick,
    qpos: [tick / 500, 0],
    tilt: 0,
    sensed: Array(34).fill(0),
    obs: Array(61).fill(0),
    ctrl: Array(56).fill(0),
    action: Array(14).fill(0)
  }))
  const original = { scenario: 'push', identity, rows, traceHash: 'original' }
  const alternative = { ...original, scenario: 'clean', traceHash: 'ref' }
  return { levelKey: key, source: 'recorded', original, control: original, alternative, first: 101 }
}

test('a different clean trajectory, swapped setting or partial set cannot become a result', async () => {
  const plan = sweepPlan('push', 100, 300, true)
  const noop = () => {}
  const active = () => true
  const { rows } = await runSweep(plan, fixture, noop, active)
  assert.equal(sweepCSV(rows).trim().split('\r\n').length, 5)
  await assert.rejects(runSweep(plan.slice(0, 3), fixture, noop, active), /Incomplete/)
  await assert.rejects(
    runSweep(plan, () => fixture(plan[0]), noop, active),
    /setting/
  )
  await assert.rejects(
    runSweep(
      plan,
      (item) => {
        const context = fixture(item)
        if (item.key === 'push-4') context.alternative.rows[137].tilt = 0.02
        return context
      },
      noop,
      active
    ),
    /Reference walk changed/
  )
  let starts = 0
  const result = await runSweep(
    plan,
    (item) => {
      starts++
      return fixture(item)
    },
    noop,
    () => !starts
  )
  assert.equal(result, undefined)
  assert.equal(starts, 1)
})
