import assert from 'node:assert/strict'
import { test } from 'node:test'
import { disturbance } from '../.artifacts/long/frontend/contract.js'
import { extendedOptions, checkSchedule } from '../frontend/push-schedule.js'
import { sweepPlan } from '../frontend/sweep.js'
import { responseSummary } from '../frontend/response.js'

test('long push moves both 100 ms pulses as a unit and the zero-force arm removes both', () => {
  for (const at of [50, 100, 119, 200]) {
    for (const { options } of sweepPlan('push', at, 600, false)) {
      assert.equal(options.secondAt, at + 300)
      for (const scenario of ['push', 'clean']) {
        checkSchedule(scenario, options, 600)
        for (let i = 0; i <= 600; i++) {
          const active = [at, at + 300].some((t) => i >= t && i < t + 5)
          assert.equal(
            disturbance(scenario, i, options).force,
            scenario === 'push' && active ? options.forceN : 0
          )
        }
      }
    }
  }
})

test('a second pulse cannot drift, overrun or enter another scenario or the locked study', () => {
  const options = extendedOptions('push', { forceN: 8, at: 100 })
  for (const scenario of ['delay', 'combined', 'slip'])
    assert.throws(() => checkSchedule(scenario, options, 600))
  assert.throws(() => checkSchedule('push', options, 300))
  for (const override of [
    { secondAt: 399 },
    { secondAt: NaN },
    { at: 300, secondAt: 600 },
    { forceN: 0 }
  ])
    assert.throws(() => checkSchedule('push', { ...options, ...override }, 600))
})

test('shared delay is still visible when the other condition is removed', () => {
  assert.match(
    responseSummary({ motion: 101, input: 105, target: 106, sourceTicks: [101, 101] }).samples,
    /80 ms old/
  )
})
