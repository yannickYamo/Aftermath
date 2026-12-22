import assert from 'node:assert/strict'
import { test } from 'node:test'
import { incidentRunner } from '../experiments/incident-check.js'
import { replayIncident, serializeIncident } from '../frontend/incident-core.js'
import { exportSupervisor } from '../frontend/policy-lab-model.js'
import { testWalk } from '../frontend/policy-lab-walk.js'
import { runSession, verifyRunOriginal } from '../frontend/run-session.js'
import { surfaceTrial, surfaceBranch } from '../frontend/surface-trials.js'
import { surfaceView } from '../frontend/surface-view.js'
import { traceHash } from '../frontend/replay.js'

const platform = { kind: 'platform', yMm: 40, zMm: 15 }
const simulate = incidentRunner()
const send = (request) => simulate(null, 'run', request)

test('surface timing must fit the six-second walk and cannot retime a recording', async () => {
  const never = () => assert.fail('Unexpected worker request')
  for (const at of [49, 200.01, 201, null, NaN, '50', 99.5]) {
    await assert.rejects(surfaceTrial(null, never, platform, at), /onset/)
    await assert.rejects(runSession({})({ op: 'surface', input: platform, at }), /onset/)
  }
  await assert.rejects(surfaceTrial({}, never, platform, 150), /live lab/)
})

test('moving the platform onset to 4 s preserves the horizon, control and incident', async () => {
  const original = await surfaceTrial(null, send, platform, 200)
  assert.equal(original.rows.length, 301)
  assert.deepEqual(original.rows[215].platform, [0.04, 0.015])
  const proof = await surfaceBranch(null, send, original)
  assert.equal(proof.first, 201)
  assert.equal(original.traceHash, proof.control.traceHash)
  const text = serializeIncident(surfaceView(proof))
  const { context } = await replayIncident(text, { simulate })
  assert.equal(context.original.identity.at, 200)
  assert.equal(context.original.traceHash, original.traceHash)
  await assert.rejects(replayIncident(text, { archive: {} }), /live lab/)
  await assert.rejects(
    surfaceTrial(null, async () => original, platform, 100),
    /requested setting/
  )
  delete original.identity.surfaceTicks
  original.traceHash = await traceHash(original)
  await assert.rejects(verifyRunOriginal(original), /digest mismatch/)
})

test('a speed rule preserves adhesion edited to 1 s on both local repeats', async () => {
  const original = await surfaceTrial(null, send, { kind: 'sticky', adhesionN: 2 }, 50)
  const report = await testWalk(
    surfaceView({ original }),
    exportSupervisor([1, 0.4, 0.03]),
    (scenario, options) => simulate(null, scenario, options)
  )
  assert.equal(report.onsetTick, 50)
  assert.equal(report.end, 300)
  assert.equal(report.base.hash, original.traceHash)
  assert.equal(report.base.hash, report.base.repeat)
  assert.equal(report.candidate.hash, report.candidate.repeat)
})
