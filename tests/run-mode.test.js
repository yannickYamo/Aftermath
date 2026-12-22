import { test } from 'node:test'
import assert from 'node:assert/strict'
import { PULSE, acceleration, inputEvent, platform } from '../frontend/run-physics.js'
import { outcome } from '../frontend/run-session.js'

test('Run accepts one bounded condition at any available control step', () => {
  const sticky = { kind: 'sticky', adhesionN: 4.5 }
  assert.deepEqual(inputEvent(sticky, 599), { ...sticky, at: 599 })
  for (const bad of [null, {}, {kind:'other'}, {kind:'push', forceN: -8}, {kind:'slip',friction: 1},
    { ...sticky, forceN: 8 }, { ...sticky, at: 1 }, { ...sticky, adhesionN: 0.51 },
    { ...sticky, adhesionN: 9 }, { kind:'platform', yMm: 0, zMm: 0 },
    { kind:'platform', yMm: 1, zMm: 5 }, { kind:'platform', yMm: 65, zMm: -10 },
    { kind:'platform', yMm: 45, zMm: 35 }]) assert.throws(() => inputEvent(bad, 0))
  for (const at of [-1, 100.1, 600]) assert.throws(() => inputEvent(sticky, at))
})

test('translated frame is stationary before and after, including the final velocity correction', () => {
  for (const [yMm, zMm] of [[60, 0], [0, -30], [-40, 15]]) {
    const spec = inputEvent({ kind: 'platform', yMm, zMm }, 10)
    const p = [0,0], v = [0,0]
    for (let i = 0; i < 180; i++) {
      const expected = platform(spec, i)
      for (let j = 0; j < 2; j++) {
        assert.ok(Math.abs(p[j] - expected[j]) < 1e-12)
        v[j] += acceleration(spec, i)[j] * .005
        p[j] += v[j] * .005
      }
    }
    assert.deepEqual(platform(spec, 100), [yMm * .001, zMm * .001])
    assert.ok(v.every((n) => Math.abs(n) < 1e-12))
    assert.ok(p.every((n) => Math.abs(n) < 1e-12))
  }
})

test('run outcomes separate four-second balance from net displacement', () => {
  const rows = Array.from({length: 12}, (_, i) => ({
    tilt: i < 5 || i >= 7 ? 1.2 : 0, xpos: [0,0,0,.25 * i,-.125 * i,0]
  }))
  const result = outcome(rows, 5)
  assert.equal(result.fallTick, 7)
  assert.equal(result.lateralCm, 137.5)
  assert.equal(result.forwardCm, 275)
  assert.equal(outcome(rows.slice(0,-1), 5).fell, false)
})

test('the stored platform pulse follows sin^4 on every engine', () => {
  assert.equal(PULSE.length, 119)
  PULSE.forEach((value, k) => {
    const s = Math.sin((Math.PI * (k + 1)) / 120)
    assert.ok(Math.abs(value - s * s * s * s) <= 4 * Number.EPSILON * value)
  })
  assert.deepEqual(platform({ kind: 'platform', at: 100, yMm: 35, zMm: 0 }, 460), [0.035, 0])
})
