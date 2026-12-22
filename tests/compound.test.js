import assert from 'node:assert/strict'
import { test } from 'node:test'
import { localModel } from '../experiments/long-local.js'
import { runModel } from '../frontend/run-physics.js'
import { traceHash } from '../frontend/replay.js'
import {
  compoundInput,
  compoundTrial,
  compoundBranch,
  verifyCompoundOriginal,
  verifyCompoundPair
} from '../frontend/compound.js'

const push = { kind: 'push', forceN: 6 }
const delay = { kind: 'delay', lagTicks: 4 }
const input = { events: [push, delay], remove: 'delay' }

test('compound inputs are closed and allow exactly one distinct disturbance to change', () => {
  assert.deepEqual(compoundInput(input), input)
  for (const bad of [
    null,
    { ...input, at: 0 },
    { ...input, remove: 'slip' },
    { ...input, remove: null },
    { events: [delay, delay], remove: 'delay' },
    { ...input, events: [delay] },
    { ...input, events: [push, delay, { kind: 'sticky', adhesionN: 4 }, push] }
  ])
    assert.throws(() => compoundInput(bad))
  for (const bad of [
    { ...push, forceN: 0 },
    { ...push, secondAt: 50 },
    { ...delay, lagTicks: 0 },
    { kind: 'platform', yMm: 0, zMm: 0 },
    { kind: 'sticky', adhesionN: 10 },
    { kind: 'slip', friction: 1 },
    { kind: 'clean' },
    { kind: '__proto__' }
  ]) {
    const other = bad.kind === 'delay' ? push : delay
    assert.throws(() => compoundInput({ events: [bad, other], remove: other.kind }))
  }
})

test('removing sensor delay retains both pushes and changes motion only after the queued target', async () => {
  const { mj, files, infer } = await localModel()
  const model = await runModel(mj, files, infer)
  const starts = []
  const preview = (rows) => {
    assert.equal(rows.length, 10)
    starts.push(rows[0].tick)
  }
  const original = await compoundTrial(model, input, preview)
  const { control, alternative } = await compoundBranch(model, input, preview)
  const sequence = Array.from({ length: 60 }, (_, i) => i * 10)
  assert.deepEqual(starts, [...sequence, ...sequence])
  assert.equal(await verifyCompoundOriginal(original), original)
  assert.equal(await verifyCompoundPair(original, control, alternative), 102)
  assert.equal(original.traceHash, control.traceHash)
  assert.equal(alternative.identity.lagTicks, undefined)
  for (const { rows } of [original, alternative]) {
    assert.deepEqual(
      rows.filter((row) => row.force).map((row) => row.tick),
      [100, 101, 102, 103, 104, 400, 401, 402, 403, 404]
    )
  }
  assert.deepEqual(original.rows[100].obs.slice(0, 34), original.rows[96].sensed.map(Math.fround))
  assert.notDeepEqual(original.rows[100].action, alternative.rows[100].action)
  assert.deepEqual(original.rows[100].ctrl, alternative.rows[100].ctrl)
  assert.notDeepEqual(original.rows[101].ctrl, alternative.rows[101].ctrl)

  // Even a newly computed digest cannot legitimize a pre-fork change.
  const altered = structuredClone(alternative)
  altered.rows[99].qvel[0] += 0.001
  altered.traceHash = await traceHash(altered)
  await assert.rejects(verifyCompoundPair(original, control, altered), /Divergence before/)
  altered.rows[99] = alternative.rows[99]
  altered.rows[101].qvel[0] += 0.001
  altered.traceHash = await traceHash(altered)
  await assert.rejects(
    verifyCompoundPair(original, control, altered),
    /before the intervention took effect/
  )
  control.rows[200].warm[0] += 0.001
  await assert.rejects(verifyCompoundOriginal(control), /digest mismatch/)
  control.traceHash = await traceHash(control)
  await assert.rejects(verifyCompoundPair(original, control, alternative), /Unchanged/)
  original.rows[400].force = 0
  await assert.rejects(verifyCompoundOriginal(original), /input tape/)
  original.rows[400].force = push.forceN
  const forged = structuredClone(original)
  forged.rows[100].sensed[0] += 0.5
  forged.rows[104].obs[0] = Math.fround(forged.rows[100].sensed[0])
  forged.traceHash = await traceHash(forged)
  await assert.rejects(verifyCompoundOriginal(forged), /sensors disagree/)
  original.rows[110].obs[0] = NaN
  await assert.rejects(verifyCompoundOriginal(original), /Nonfinite/)
  original.identity.policy = 'different'
  await assert.rejects(verifyCompoundOriginal(original), /identity mismatch/)
})
