import assert from 'node:assert/strict'
import { test } from 'node:test'
import { localModel } from '../experiments/long-local.js'
import { runModel } from '../frontend/run-physics.js'
import { traceHash } from '../frontend/replay.js'
import {
  compoundInput,
  compoundTrial,
  compoundBranch,
  verifyCompoundPair
} from '../frontend/compound.js'

const settings = [
  { kind: 'push', forceN: 3.5, fromDeg: 180 },
  { kind: 'sticky', adhesionN: 4 },
  { kind: 'slip', friction: 0.05 },
  { kind: 'delay', lagTicks: 3, sensor: 'gyro' },
  { kind: 'platform', yMm: 40, zMm: 15 }
]

test('every ordered selection of 2–5 manual conditions accepts exactly one removal', () => {
  let count = 0
  function visit(events) {
    if (events.length >= 2) {
      for (const { kind: remove } of events) {
        const plan = { events, remove }
        assert.deepEqual(compoundInput(plan), plan)
        count++
      }
    }
    for (const choice of settings) {
      if (!events.includes(choice)) visit([...events, choice])
    }
  }
  visit([])
  // Ordered selections times the number of possible removals for each.
  assert.equal(count, 20 * 2 + 60 * 3 + 120 * 4 + 120 * 5)

  const plan = { events: settings, remove: 'delay' }
  for (const invalid of [
    { ...plan, remove: ['push', 'delay'] },
    { ...plan, horizon: 600 },
    { ...plan, events: [...settings, settings[0]] },
    { ...plan, events: [...settings.slice(0, 4), { kind: 'slip', friction: 0.4 }] },
    { ...plan, events: [...settings.slice(0, 4), { kind: 'platform', yMm: 0, zMm: 0 }] },
    { ...plan, events: [...settings.slice(1), { kind: 'push', forceN: 3, seed: 0 }] },
    { ...plan, events: [...settings.slice(0, 3), { kind: 'delay', lagTicks: 3, seed: 1 }] }
  ])
    assert.throws(() => compoundInput(invalid))
})

test('MuJoCo combines low traction with adhesion and keeps every other input in replay', async () => {
  const { mj, files, infer } = await localModel()
  const model = await runModel(mj, files, infer)
  async function compare(input) {
    const original = await compoundTrial(model, input)
    const { control, alternative } = await compoundBranch(model, input)
    assert.equal(await verifyCompoundPair(original, control, alternative), 101)
    assert.equal(control.traceHash, original.traceHash)
    return { original, control, alternative }
  }

  const five = await compare({ events: settings, remove: 'platform' })
  const four = await compare({ events: settings.slice(0, 4).reverse(), remove: 'sticky' })
  // Removing deck motion must produce the same physics as building the
  // four-condition experiment independently, even in another selection order.
  assert.deepEqual(five.alternative.rows, four.original.rows)
  assert.deepEqual(five.original.rows[115].platform, [0.04, 0.015])
  assert.deepEqual(five.alternative.rows[115].platform, [0, 0])
  for (const record of [five.original, four.original, four.alternative]) {
    const { rows } = record
    assert.equal(rows.length, 601)
    assert.deepEqual(rows[100].forceXY, [3.5, 0])
    assert.deepEqual(rows[400].forceXY, [3.5, 0])
    assert.equal(rows[100].sensor, 'gyro')
    assert.deepEqual(rows[100].obs.slice(0, 3), rows[97].sensed.slice(0, 3).map(Math.fround))
    const load = record === four.alternative ? 0 : 4
    assert.ok(rows[100].contacts.some(([, , mu, force]) => mu === 0.05 && force === load))
  }
  assert.ok(four.alternative.rows.every((row) => row.adhesion.every((n) => n === 0)))

  // A second change to a retained input invalidates a rehashed alternative.
  four.alternative.rows[400].forceXY[0] = 0
  four.alternative.traceHash = await traceHash(four.alternative)
  await assert.rejects(
    verifyCompoundPair(four.original, four.control, four.alternative),
    /Changed compound input tape/
  )
})
