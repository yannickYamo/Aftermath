import assert from 'node:assert/strict'
import { test } from 'node:test'
import { localModel } from '../experiments/long-local.js'
import { decodeBlock, encodeBlock } from '../frontend/codec.js'
import { runModel } from '../frontend/run-physics.js'
import { runSession } from '../frontend/run-session.js'
import { surfaceTrial, surfaceBranch, surfacePresets } from '../frontend/surface-trials.js'
import reference from '../reports/run-pairs.json' with { type: 'json' }

test('the menu exposes six reproducible surface events and validates custom inputs before dispatch', async () => {
  const surfaces = reference.pairs.filter(({ event }) => ['sticky', 'platform'].includes(event.kind))
  assert.equal(new Set(surfacePresets.map((p) => p.key)).size, 6)
  assert.deepEqual(surfacePresets.map(({ input }) => ({ ...input, at: 100 })), surfaces.map((p) => p.event))
  const send = () => assert.fail('Unexpected worker request')
  for (const input of [
    { kind: 'sticky', adhesionN: 2, forceN: 8 }, { kind: 'push', forceN: 8 },
    { kind: 'platform', zMm: 0, yMm: 0 }, { kind: 'sticky', adhesionN: 4, at: 40 }
  ]) await assert.rejects(surfaceTrial(null, send, input), /Choose/)
  await assert.rejects(surfaceTrial({}, send, { kind: 'sticky', adhesionN: 1.5 }), /requires live/)
})

test('surface contact tuples round-trip without changing legacy flat contacts', () => {
  const rows = [
    { contacts: [] }, { contacts: [1, 1] },
    { contacts: [[0, 0, 1, 2.5], [0, 1, 1, 2.5]], action: [Math.PI] }
  ]
  const bytes = encodeBlock(rows)
  assert.deepEqual(decodeBlock(bytes), rows)
  for (const bad of [[[1, 1, 1]], [[0, 1, 1, NaN]], [[1, 0, 1, 2.5], 1]]) {
    assert.throws(() => encodeBlock([{ contacts: bad }]), /Invalid recording block/)
  }
  const location = Buffer.from(bytes).indexOf('[8,4]')
  assert.ok(location > 0)
  bytes[location + 3] = '3'.charCodeAt(0)
  assert.throws(() => decodeBlock(bytes), /Invalid recording block/)
})

test('a custom menu intervention survives an intervening Run mode start and rejects a mismatched replay', async () => {
  const { mj, files, infer } = await localModel()
  const send = runSession(await runModel(mj, files, infer))
  const input = { kind: 'platform', yMm: -15, zMm: 20 }
  const original = await surfaceTrial(null, send, input)
  assert.deepEqual(original.rows[115].platform, [-.015, .020])
  assert.equal(original.rows.length, 301)
  await send({ op: 'start' })
  await send({ op: 'step', steps: 1, input: { kind: 'sticky', adhesionN: 2 } })
  const { control, alternative, first } = await surfaceBranch(null, send, original)
  assert.equal(control.traceHash, original.traceHash)
  assert.notEqual(alternative.traceHash, original.traceHash)
  assert.equal(first, 101)
  const swapped = async () => original
  await assert.rejects(surfaceTrial(null, swapped, { ...input, zMm: 10 }), /requested setting/)
  original.rows[0].qvel[0] += 0.01
  await assert.rejects(surfaceBranch(null, async () => ({ control, alternative }), original), /digest mismatch/)
})
