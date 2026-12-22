import assert from 'node:assert/strict'
import { test } from 'node:test'
import { localModel } from '../experiments/long-local.js'
import {
  compoundTrial,
  verifyCompoundOriginal,
  verifyCompoundPolicy
} from '../frontend/compound.js'
import { speedCommand } from '../frontend/contract.js'
import { traceHash } from '../frontend/replay.js'
import { deckWeights, runModel } from '../frontend/run-physics.js'
import { runSession, verifyRunOriginal, verifySurfacePolicy } from '../frontend/run-session.js'

const weights = [1, 0.4, 0.03]

test('the deck worker enforces the same gain limits as the rule importer', async () => {
  assert.deepEqual(deckWeights([1, 0, 0]), [1, 0, 0])
  assert.deepEqual(deckWeights([1.35, 4, 0.12]), [1.35, 4, 0.12])
  const input = { kind: 'sticky', adhesionN: 4 }
  const send = runSession({})
  for (const invalid of [[], [1, 0, NaN], [0.9, 0, 0], [1, 5, 0], [1, 0, 0.13], [1, 0, 0, 0]]) {
    await assert.rejects(send({ op: 'surface', input, weights: invalid }), /Invalid speed rule/)
    await assert.rejects(
      compoundTrial(
        {},
        { events: [input, { kind: 'push', forceN: 4 }], remove: 'push' },
        null,
        invalid
      ),
      /Invalid speed rule/
    )
  }
  await assert.rejects(send({ op: 'surface-branch', input, weights }), /Only surface trials/)
})

test('a speed rule keeps both pushes, friction and the observed sensor delay', async () => {
  const { mj, files, infer } = await localModel()
  const model = await runModel(mj, files, infer)
  const input = {
    events: [
      { kind: 'slip', friction: 0.2 },
      { kind: 'push', forceN: 2.5, fromDeg: 270 },
      { kind: 'delay', lagTicks: 4, sensor: 'gyro' }
    ],
    remove: 'push'
  }
  const trial = await compoundTrial(model, input, undefined, weights)
  await verifyCompoundPolicy(trial, weights)
  await assert.rejects(verifyCompoundOriginal(trial), /identity mismatch/)
  await assert.rejects(verifyCompoundPolicy(trial, [1, 0, 0]), /identity mismatch/)
  assert.deepEqual(trial.identity.input, input)
  assert.equal(trial.identity.removed, null)
  for (const tick of [100, 400]) assert.deepEqual(trial.rows[tick].forceXY, [0, -2.5])
  assert.ok(trial.rows.some((r) => r.contacts.some((c) => c[2] === 0.2)))
  // Reject a rehashed speed computed using privileged, current gyro samples.
  const fresh = (r) =>
    speedCommand([...r.sensed.slice(0, 3).map(Math.fround), ...r.obs.slice(3)], 0.2, weights)
  const row = trial.rows.find((r) => r.lag && fresh(r) !== r.obs[48])
  assert.ok(row)
  row.obs[48] = fresh(row)
  trial.traceHash = await traceHash(trial)
  await assert.rejects(verifyCompoundPolicy(trial, weights), /observation mismatch/)
})

test('speed-rule surface walks cannot leak into fixed-speed repeats or pose as originals', async () => {
  const { mj, files, infer } = await localModel()
  const send = runSession(await runModel(mj, files, infer))
  for (const input of [
    { kind: 'sticky', adhesionN: 3.5 },
    { kind: 'platform', yMm: -20, zMm: 5 }
  ]) {
    const request = { op: 'surface', input }
    const original = await send(request)
    const trial = await send({ ...request, weights })
    await verifySurfacePolicy(trial, weights)
    assert.deepEqual(trial.identity, { ...original.identity, weights })
    assert.ok(trial.rows.some((r) => r.obs[48] < Math.fround(0.2)))
    await assert.rejects(verifyRunOriginal(trial), /runtime mismatch/)
    assert.equal((await send(request)).traceHash, original.traceHash)
    trial.rows.at(-1).obs[48] = -1
    trial.traceHash = await traceHash(trial)
    await assert.rejects(verifySurfacePolicy(trial, weights), /policy history/)
  }
})
