// Reproduce the live four-condition example and its moving-platform variant.
// Compare physical rows separately from the recipe hash, which also binds
// the intervention question. Every change requires a fresh unchanged trial.
import assert from 'node:assert/strict'
import { localModel } from './long-local.js'
import { compoundTrial, compoundBranch, verifyCompoundPair } from '../frontend/compound.js'
import { examples } from '../frontend/mixes.js'
import { surfacePresets } from '../frontend/surface-trials.js'
import { runModel } from '../frontend/run-physics.js'
import { traceHash } from '../frontend/replay.js'
import { describe } from '../frontend/evidence.js'
import { HZ } from '../frontend/contract.js'

const { mj, files, infer } = await localModel()
const model = await runModel(mj, files, infer)
const four = examples.find((e) => e.key === 'four-conditions').input.events
const platform = surfacePresets.find((e) => e.key === 'platform').input
const report = []
function result({ rows }) {
  const { completed, fall, x, lateral } = describe(rows)
  return {
    completed,
    fallTick: fall,
    forwardCm: +(x * 100).toFixed(1),
    offCenterCm: +(Math.abs(lateral) * 100).toFixed(1)
  }
}
for (const events of [four, [...four, platform]]) {
  const comparisons = []
  let reference
  for (const { kind: remove } of events) {
    const input = { events, remove }
    const original = await compoundTrial(model, input)
    const { control, alternative } = await compoundBranch(model, input)
    const first = await verifyCompoundPair(original, control, alternative)
    const originalRows = await traceHash({ rows: original.rows })
    const replayRows = await traceHash({ rows: alternative.rows })
    reference ??= { rows: originalRows, ...result(original) }
    assert.equal(originalRows, reference.rows)
    if (remove === 'platform') assert.equal(replayRows, report[0].reference.rows)
    comparisons.push({
      remove,
      unchangedMatched: original.traceHash === control.traceHash,
      firstSplitTick: first,
      replay: { rows: replayRows, ...result(alternative) }
    })
  }
  report.push({ events, reference, comparisons })
}
console.log(JSON.stringify({ hz: HZ, trials: report }, null, 2))
