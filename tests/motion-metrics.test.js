import test from 'node:test'
import assert from 'node:assert/strict'
import { END, HZ } from '../frontend/contract.js'
import { motionMetrics } from '../frontend/motion-metrics.js'
import { describe } from '../frontend/evidence.js'
import { score } from '../experiments/evaluate.js'

// Signal fixtures for the diagnostic rules only. These are not robot trials.
function fixture(speed = 0.2) {
  const rows = Array.from({ length: END + 1 }, (_, tick) => ({
    tick,
    tilt: 0,
    qpos: [(speed * tick) / HZ, 0],
    qvel: [speed]
  }))
  return { identity: { command: [0.2, 0, 0] }, rows }
}

function incline({ rows }, first, last, tilt = 1.2) {
  for (let i = first; i <= last; i++) rows[i].tilt = tilt
}

test('motion uses the original request and excludes the terminal velocity', () => {
  const r = fixture(0.1)
  for (const row of r.rows) row.obs = { 48: 0.1 }
  r.rows[END].qvel[0] = 10
  const m = motionMetrics(r)
  assert.equal(m.requestedM, 1.2)
  assert.equal(m.forwardM, 0.6)
  assert.equal(m.progressRatio, 0.5)
  assert.ok(Math.abs(m.velocityRmseMps - 0.1) < 1e-12)
  assert.equal(m.fallsPerM, 0)
  assert.equal(m.lossTick, null)
  assert.equal(m.stableTick, null)
  assert.equal(m.fallRecoveryS, null)
})

test('unsigned planar path and signed progress stay distinct on a reversal', () => {
  const r = fixture(0)
  r.rows[1].qpos = [3, 4]
  r.rows[END].qpos = [-0.6, 0]
  incline(r, 10, 14)
  const m = motionMetrics(r)
  assert.equal(m.pathM, 10.6)
  assert.equal(m.fallsPerM, 1 / 10.6)
  assert.equal(m.progressRatio, -0.5)
})

test('an upright stationary controller earns neither progress nor recovery', () => {
  const r = fixture(0)
  incline(r, 20, 24)
  const m = motionMetrics(r)
  assert.equal(m.falls, 1)
  assert.equal(m.fallsPerM, null)
  assert.equal(m.progressRatio, 0)
  assert.equal(m.stabilizationS, null)
  assert.equal(m.fallRecoveryTick, null)
  r.identity.command[0] = 0
  assert.equal(motionMetrics(r).progressRatio, null)
})

test('a brief lean is ignored and a sustained wobble can settle without a fall', () => {
  const r = fixture()
  incline(r, 1, 4)
  assert.equal(motionMetrics(r).lossTick, null)
  incline(r, 20, 24, (20 * Math.PI) / 180)
  // A single sample outside the stable band restarts the half-second window.
  incline(r, 49, 49, 0.2)
  const m = motionMetrics(r)
  assert.equal(m.lossTick, 20)
  assert.equal(m.stableTick, 75)
  assert.equal(m.stabilizationS, 1.1)
  assert.equal(m.falls, 0)
  assert.equal(m.fallTick, null)
  assert.equal(m.fallRecoveryTick, null)
})

test('group repeated tilts until progress resumes, then count another fall', () => {
  const r = fixture()
  incline(r, 10, 14, 0.4)
  incline(r, 50, 56)
  incline(r, 60, 64)
  incline(r, 120, 124)
  const m = motionMetrics(r)
  assert.equal(m.lossTick, 10)
  assert.equal(m.stableTick, 40)
  assert.equal(m.fallTick, 50)
  assert.equal(m.falls, 2)
  assert.equal(m.fallRecoveryTick, 90)
  assert.equal(m.fallRecoveryS, 0.8)
  assert.equal(m.fallTick, score(r.rows).fallAt)
  assert.equal(m.fallTick, describe(r.rows).fall)
  assert.equal(score(r.rows).success, false)
})

test('a fall at the horizon has a valid onset and no observed recovery', () => {
  const r = fixture()
  incline(r, END - 4, END)
  const m = motionMetrics(r)
  assert.equal(m.fallTick, END - 4)
  assert.equal(m.fallTick, score(r.rows).fallAt)
  assert.equal(m.fallRecoveryS, null)
})

test('reject missing samples, invalid evidence and numeric overflow', () => {
  const r = fixture()
  r.rows[2].qvel[0] = NaN
  assert.throws(() => motionMetrics(r), /tick 2/)
  r.rows[2].qvel[0] = Number.MAX_VALUE
  assert.throws(() => motionMetrics(r), /overflow/)
  r.rows.pop()
  assert.throws(() => motionMetrics(r), /complete/)
})
