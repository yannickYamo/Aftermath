import { test } from 'node:test'
import assert from 'node:assert/strict'
import { localModel } from '../experiments/long-local.js'
import { runModel } from '../frontend/run-physics.js'
import { runSession, verifyRunOriginal } from '../frontend/run-session.js'
import { traceHash } from '../frontend/replay.js'
import { forceVector, schedule, sampleTick } from '../frontend/faults.js'
import { responseEvidence } from '../frontend/response.js'

test('source-bearing convention, distinct draws and fixed 50 Hz schedule', () => {
  assert.deepEqual(
    [0, 90, 180, 270].map((d) => forceVector(2, d)),
    [
      [-2, 0],
      [0, 2],
      [2, 0],
      [0, -2]
    ]
  )
  for (const seed of [0, 1, 100, 12345, 0xffffffff]) {
    const pushes = schedule({ kind: 'push', seed, at: 17 })
    const delays = schedule({ kind: 'delay', seed, at: 17 })
    assert.deepEqual(
      pushes.map((p) => p.at),
      [17, 317]
    )
    assert.deepEqual(
      delays.map((p) => p.at),
      [17, 167, 317]
    )
    assert.equal(new Set(pushes.map((p) => p.fromDeg)).size, 2)
    assert.equal(new Set(delays.map((p) => p.sensor)).size, 3)
    assert.ok(delays.every((p) => p.sensor !== 'all'))
  }
})

test('Run recomputes seeded and manual controls, rejects forged vectors and channel masks', async () => {
  const { mj, files, infer } = await localModel()
  const send = runSession(await runModel(mj, files, infer))
  await send({ op: 'start' })
  for (const input of [
    { kind: 'push', forceN: 3.5, seed: 0 },
    { kind: 'delay', lagTicks: 4, seed: 0 },
    { kind: 'delay', lagTicks: 3, sensor: 'position' }
  ]) {
    await send({ op: 'align' })
    let p = await send({ op: 'step', steps: 1, input })
    while (!p.done) p = await send({ op: 'step', steps: 5 })
    const proof = await send({ op: 'review' })
    const { original, control, first } = proof
    const { rows } = original
    assert.equal(first, input.kind === 'push' ? 101 : 102)
    assert.equal(original.traceHash, control.traceHash)
    const response = responseEvidence(proof)
    assert.equal(response.target, response.action + 1)
    if (input.kind === 'push') {
      assert.equal(rows.filter((r) => r.force).length, 10)
      for (const pulse of schedule(p.event))
        assert.deepEqual(rows[pulse.at].forceXY, forceVector(3.5, pulse.fromDeg))
      rows[100].forceXY.reverse()
    } else {
      if (input.sensor === 'position') {
        assert.ok(response.channel >= 6 && response.channel < 20)
        assert.deepEqual(response.sourceTicks, [97, 100])
        assert.equal(sampleTick(rows[100], 0), 100)
      } else {
        assert.equal(rows.filter((r) => r.lag).length, 90)
        for (const pulse of schedule(p.event)) {
          assert.equal(rows[pulse.at].sensor, pulse.sensor)
          assert.equal(rows[pulse.at + 30].sensor, undefined)
        }
      }
      rows[100].sensor = 'all'
    }
    original.traceHash = await traceHash(original)
    await assert.rejects(
      verifyRunOriginal(original),
      /Unexpected disturbance|Incorrect policy history/
    )
  }
  await send({ op: 'next' })
  const early = await send({
    op: 'step',
    steps: 5,
    input: { kind: 'delay', sensor: 'velocity', lagTicks: 4 }
  })
  assert.equal(early.event.at, 4)
  assert.equal(sampleTick(early.rows[4], 20), 0)
  assert.equal(sampleTick(early.rows[4], 6), 4)
})
