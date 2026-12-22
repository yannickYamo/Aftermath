import test from 'node:test'
import assert from 'node:assert/strict'
import { setup } from '../experiments/local.js'
import { longSetup } from '../experiments/long-local.js'
import { physicalPair, verifyCinemaPair } from '../frontend/rule-cinema.js'
import { exportSupervisor } from '../frontend/policy-lab-model.js'
import { testWalk, walkPair } from '../frontend/policy-lab-walk.js'
import fleet from '../reports/rule-fleet.json' with { type: 'json' }

const { model, results } = fleet[0]
const gain = results[42]

test('the two real 3D walks reproduce the gain on development mission 43', async () => {
  const { run } = await setup()
  const pair = await physicalPair(gain, model, run)
  assert.equal(gain.scenario, 'slip')
  assert.equal(gain.change, 'gain')
  assert.equal(gain.base.fall, null)
  assert.ok(gain.base.x < 0.45 && gain.candidate.x >= 0.45)
  for (const role of ['base', 'candidate']) {
    assert.equal(pair[role].rows.length, 301)
    assert.equal(pair[role].traceHash, gain[role].hash)
    assert.equal(pair[role].identity.at, gain.at)
  }
  for (const mutate of [
    (r) => r.at++,
    (r) => r.firstMotion++,
    (r) => (r.candidate.repeat = r.base.hash),
    (r) => r.base.samples.at(-1)[0]++,
    (r) => (r.candidate.completed = false)
  ]) {
    const bad = structuredClone(gain)
    mutate(bad)
    await assert.rejects(verifyCinemaPair(bad, model, pair))
  }
  await assert.rejects(verifyCinemaPair(gain, fleet[1].model, pair))
  pair.candidate.rows[204].xpos[12] += 0.001
  await assert.rejects(verifyCinemaPair(gain, model, pair), /digest/)
})

test('cancelling a replay prevents starting the second integration', async () => {
  let calls = 0
  await assert.rejects(
    physicalPair(
      gain,
      model,
      () => calls++,
      () => calls === 0
    ),
    /cancelled/
  )
  assert.equal(calls, 1)
})

test('the personal comparison retains both pushes and all 601 verified poses', async () => {
  const run = await longSetup()
  const original = await run('push', { at: 119, forceN: 4, secondAt: 419 })
  const report = await testWalk({ original }, exportSupervisor(model.gains), run)
  const pair = await verifyCinemaPair(report, model, walkPair(report))
  assert.equal(pair.base.rows.length, 601)
  assert.equal(pair.candidate.rows[419].force, 4)
  await assert.rejects(verifyCinemaPair(report, model, { ...pair, candidate: pair.base }))
})
