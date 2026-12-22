import assert from 'node:assert/strict'
import { test } from 'node:test'
import { auditTrace } from '../experiments/audit-trace.js'
import { localModel } from '../experiments/long-local.js'
import { compoundTrial, compoundBranch, verifyCompoundPair } from '../frontend/compound.js'
import { traceHash } from '../frontend/replay.js'
import { exportTrial } from '../frontend/run-details.js'
import { investigationLog } from '../frontend/run-log.js'
import { runModel } from '../frontend/run-physics.js'

test('audit re-simulates compound exports and verifies the chosen removal and diagnostics', async () => {
  const { mj, files, infer } = await localModel()
  const model = await runModel(mj, files, infer)
  const compound = {
    events: [
      { kind: 'push', forceN: 6 },
      { kind: 'delay', lagTicks: 4 }
    ],
    remove: 'delay'
  }
  const original = await compoundTrial(model, compound)
  const { control, alternative } = await compoundBranch(model, compound)
  const first = await verifyCompoundPair(original, control, alternative)
  const trace = exportTrial({
    log: investigationLog(),
    source: 'worker',
    compound,
    original,
    control,
    alternative,
    first
  })
  const result = await auditTrace(JSON.parse(JSON.stringify(trace)))
  assert.deepEqual(
    result,
    ['original', 'control', 'alternative'].map((role) => ({
      role,
      scenario: 'compound',
      frames: 601,
      sha256: trace[role].traceHash
    }))
  )
  await assert.rejects(auditTrace({ ...trace, control: undefined }), /Incomplete comparison/)
  await assert.rejects(auditTrace({ ...trace, first: first + 1 }), /Wrong divergence/)
  await assert.rejects(
    auditTrace({
      ...trace,
      compound: { ...compound, remove: 'push' }
    }),
    /Compound disturbance label/
  )
  delete trace.diagnostics.runs.alternative
  await assert.rejects(auditTrace(trace), /Invalid motion report/)

  const { latency, ...recorded } = original
  const single = exportTrial({
    log: investigationLog(),
    source: 'recorded',
    compound,
    original: recorded
  })
  assert.equal((await auditTrace(single))[0].sha256, original.traceHash)
  await assert.rejects(auditTrace({ ...single, diagnostics: undefined }), /Invalid compound motion/)
  // The export is internally consistent after this edit, but a fresh
  // physics run can still detect a falsified solver state.
  recorded.rows[500].warm[0] += 1
  recorded.traceHash = await traceHash(recorded)
  const edited = exportTrial({
    log: investigationLog(),
    source: 'recorded',
    compound,
    original: recorded
  })
  await assert.rejects(auditTrace(edited), /Replay mismatch in compound original at tick 500/)
})
