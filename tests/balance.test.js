import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import pilot from '../reports/balance.json' with { type: 'json' }
import { balance } from '../frontend/balance.js'

test('the exploratory pulse pilot binds every original to its null and pins source files', () => {
  for (const [file, hash] of Object.entries(pilot.hashes)) {
    assert.equal(createHash('sha256').update(readFileSync(file)).digest('hex'), hash, file)
  }
  assert.equal(pilot.forceN, 5)
  assert.equal(pilot.durationMs, 100)
  assert.deepEqual(
    pilot.trials.map((t) => t.at),
    Array.from({ length: 20 }, (_, i) => 141 + 2 * i)
  )
  for (const trial of pilot.trials) {
    assert.equal(trial.nullHash, trial.originalHash)
    assert.notEqual(trial.cleanHash, trial.originalHash)
    assert.equal(trial.first, trial.at + 1)
  }
})

test('stabilization after a lean stays separate from fall recovery and walking success', () => {
  const trials = pilot.trials
  const losses = trials.filter((t) => t.motion.lossTick !== null)
  const returns = losses
    .filter((t) => t.motion.stableTick !== null)
    .sort((a, b) => a.motion.stabilizationS - b.motion.stabilizationS)
  const falls = trials.filter((t) => t.motion.fallTick !== null)
  assert.deepEqual(pilot.summary, {
    n: trials.length,
    completed: trials.filter((t) => t.completed).length,
    balanceLoss: losses.length,
    stabilized: returns.length,
    fell: falls.length,
    stableAfterFall: falls.filter((t) => t.motion.fallRecoveryTick !== null).length
  })
  assert.equal(returns.length, 3)
  assert.ok(returns.every((t) => !t.completed && t.motion.falls === 0))
  assert.equal(returns[1].at, balance.options.at)
  assert.equal(returns[1].motion.stabilizationS, 0.82)
  assert.equal(falls.length, 2)
  assert.ok(falls.every((t) => t.motion.fallRecoveryS === null))
})
