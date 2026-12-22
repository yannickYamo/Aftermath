import test from 'node:test'
import assert from 'node:assert/strict'
import { distribution, instrument } from '../experiments/benchmark.js'
import { END } from '../frontend/contract.js'

test('benchmark uses nearest ranks and counts strict budget misses before rounding', () => {
  const samples = Array.from({ length: 100 }, (_, i) => 100 - i)
  assert.deepEqual(distribution(samples, 95), {
    n: 100,
    p50: 50,
    p95: 95,
    p99: 99,
    max: 100,
    budget: 95,
    atOrAboveBudget: 6
  })
  assert.equal(distribution([9.99999, 10], 10).atOrAboveBudget, 1)
  assert.throws(() => distribution([]), /Invalid samples/)
  assert.throws(() => distribution([NaN]), /Invalid samples/)
})

test('control timing excludes reset gaps but includes workload outside physics', () => {
  let clock = 0
  const mj = {
    mj_step: () => {
      clock += 1
    },
    mj_forward: () => {
      clock += 2
    }
  }
  const d = { qpos: new Float64Array(35) }
  const take = instrument(mj, () => clock)
  for (let reset = 0; reset < 2; reset++) {
    clock += 1000
    mj.mj_forward(null, d)
    for (let tick = 0; tick < END; tick++) {
      clock += 3
      for (let step = 0; step < 4; step++) mj.mj_step(null, d)
      mj.mj_forward(null, d)
    }
    const timing = take()
    assert.deepEqual(timing.control, Array(END).fill(9))
    assert.deepEqual(timing.physics, Array(END).fill(6))
    assert.equal(timing.wasmBytes, d.qpos.byteLength)
  }
  assert.throws(() => take(), /Incomplete timing trace/)
  mj.mj_forward(null, d)
  assert.throws(() => mj.mj_forward(null, d), /Unexpected substep count/)
})
