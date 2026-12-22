import { test } from 'node:test'
import assert from 'node:assert/strict'
import { localModel } from '../experiments/long-local.js'
import { recordedClaims } from '../frontend/claims.js'
import { plotData, drawing } from '../frontend/telemetry.js'
import { horizon } from '../frontend/horizon.js'
import { runModel } from '../frontend/run-physics.js'
import { traceHash } from '../frontend/replay.js'
import {
  compoundInput,
  compoundTrial,
  compoundBranch,
  verifyCompoundOriginal,
  verifyCompoundPair
} from '../frontend/compound.js'

const single = (fault, horizon = 600) => ({ events: [fault], remove: fault.kind, horizon })
const push = { kind: 'push', forceN: 3.5, fromDeg: 180 }
const delay = { kind: 'delay', lagTicks: 3, sensor: 'position' }
const program = { kind: 'push', forceN: 2, seed: 0 }

test('custom tapes admit one manual fault or one whole program with a bound duration', () => {
  for (const plan of [
    single(push, 300),
    single(delay),
    single(program),
    { events: [push, delay], remove: 'push' }
  ])
    assert.deepEqual(compoundInput(plan), plan)
  for (const bad of [
    { events: [push], remove: 'push' },
    { ...single(push), remove: 'delay' },
    { ...single(delay), events: [delay, push] },
    single(program, 300),
    single(push, 301),
    single({ kind: 'push', forceN: 4 }),
    single({ kind: 'delay', lagTicks: 2 }),
    single({ ...program, fromDeg: 0 }),
    single({ ...program, seed: -1 }),
    single({ ...delay, sensor: 'toString' }),
    single({ ...push, fromDeg: 360 }),
    { events: [program, delay], remove: 'delay' },
    { events: [push, { ...delay, seed: 1 }], remove: 'delay' }
  ])
    assert.throws(() => compoundInput(bad))
})

// A self-consistent digest alone must never certify a changed input tape.
async function rejectEdit(record, edit, reason) {
  const changed = structuredClone(record)
  edit(changed)
  changed.traceHash = await traceHash(changed)
  await assert.rejects(verifyCompoundOriginal(changed), reason)
}

test('MuJoCo reproduces directed force, selected channels, seeded sequences and retained inputs', async () => {
  const { mj, files, infer } = await localModel()
  const model = await runModel(mj, files, infer)
  async function compare(input) {
    const original = await compoundTrial(model, input)
    const { control, alternative } = await compoundBranch(model, input)
    const first = await verifyCompoundPair(original, control, alternative)
    assert.equal(first, input.remove === 'delay' ? 102 : 101)
    assert.equal(original.traceHash, control.traceHash)
    assert.equal(horizon(original), input.horizon ?? 600)
    return { original, control, alternative, first }
  }
  const short = await compare(single(push, 300))
  assert.equal(short.original.rows.length, 301)
  assert.equal(short.original.identity.secondAt, undefined)
  assert.deepEqual(
    short.original.rows.filter((r) => r.forceXY).map((r) => r.tick),
    [100, 101, 102, 103, 104]
  )
  assert.deepEqual(short.original.rows[100].forceXY, [3.5, 0])
  assert.ok(short.original.rows[101].qvel[0] > short.alternative.rows[101].qvel[0])
  await rejectEdit(
    short.original,
    (r) => {
      r.rows[101].forceXY[0] *= -1
    },
    /input tape/
  )
  await rejectEdit(
    short.original,
    (r) => {
      r.rows.pop()
    },
    /Incomplete/
  )

  const seeded = await compare(single(program))
  const pulses = seeded.original.rows.filter((r) => r.forceXY)
  assert.equal(pulses.length, 10)
  // Seed zero draws sources at 84° and 185° clockwise from forward.
  for (const [idx, bearing] of [
    [0, 84],
    [5, 185]
  ]) {
    const r = pulses[idx]
    assert.equal(r.tick, idx === 0 ? 100 : 400)
    const [x, y] = r.forceXY
    assert.ok(Math.abs(x + 2 * Math.cos((bearing * Math.PI) / 180)) < 1e-12)
    assert.ok(Math.abs(y - 2 * Math.sin((bearing * Math.PI) / 180)) < 1e-12)
  }
  assert.equal(
    seeded.alternative.rows.some((r) => r.force || r.forceXY),
    false
  )
  await rejectEdit(
    seeded.original,
    (r) => {
      r.rows[400].forceXY = r.rows[100].forceXY
    },
    /input tape/
  )

  const delayed = await compare(single({ kind: 'delay', lagTicks: 5, seed: 0 }))
  const timing = recordedClaims(delayed).filter((c) => c.code === 'source')
  assert.deepEqual(
    timing.map((c) => [c.tick, c.value, c.reference]),
    [
      [100, 95, 100],
      [250, 245, 250],
      [400, 395, 400]
    ]
  )
  const chart = plotData(delayed, 'tilt', false)
  assert.deepEqual(
    chart.delayPulses.map((p) => p.at),
    [250, 400]
  )
  assert.equal((drawing(chart, 960).markup.match(/class="onset repeat"/g) ?? []).length, 2)
  const rows = delayed.original.rows
  assert.equal(rows.filter((r) => r.lag).length, 90)
  for (const [at, sensor, lo, hi] of [
    [100, 'gyro', 0, 3],
    [250, 'gravity', 3, 6],
    [400, 'velocity', 20, 34]
  ]) {
    assert.equal(rows[at].sensor, sensor)
    assert.equal(rows[at + 29].lag, 5)
    assert.equal(rows[at + 30].lag, 0)
    for (let k = 0; k < 34; k++) {
      const source = k >= lo && k < hi ? at - 5 : at
      assert.equal(rows[at].obs[k], Math.fround(rows[source].sensed[k]))
    }
  }
  assert.ok(delayed.alternative.rows.every((r) => r.lag === 0 && r.sensor === undefined))
  await rejectEdit(
    delayed.original,
    (r) => {
      r.rows[250].sensor = 'gyro'
    },
    /observation mismatch/
  )
  await rejectEdit(
    delayed.original,
    (r) => {
      r.rows[100].obs[7] += 1
    },
    /observation mismatch/
  )

  const pair = await compare({ events: [push, delay], remove: 'push' })
  const isolated = await compoundTrial(model, single(delay))
  assert.deepEqual(pair.alternative.rows, isolated.rows)
  assert.deepEqual(
    isolated.rows[100].obs.slice(6, 20),
    isolated.rows[97].sensed.slice(6, 20).map(Math.fround)
  )
  assert.equal(pair.original.rows[400].forceXY[0], 3.5)
})
