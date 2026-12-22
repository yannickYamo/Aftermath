// Exercise every pair and removal against the pinned WASM build.
// Run with node tests/compound-matrix.mjs after npm test.
import assert from 'node:assert/strict'
import { localModel } from '../experiments/long-local.js'
import { runModel } from '../frontend/run-physics.js'
import { compoundTrial, compoundBranch, verifyCompoundPair } from '../frontend/compound.js'
import { traceHash } from '../frontend/replay.js'

const { mj, files, infer } = await localModel()
const model = await runModel(mj, files, infer)
const settings = [
  { kind: 'push', forceN: 8 },
  { kind: 'sticky', adhesionN: 4 },
  { kind: 'slip', friction: 0.05 },
  { kind: 'platform', yMm: 40, zMm: 20 },
  { kind: 'delay', lagTicks: 4 }
]

// Changing the question must leave the original trajectory untouched.
// Each retained single input must also reproduce across all four partners.
const physical = new Map()
async function match(key, { rows }) {
  const digest = await traceHash({ rows })
  if (!physical.has(key)) physical.set(key, digest)
  assert.equal(digest, physical.get(key), key)
}

for (const [index, a] of settings.entries()) {
  for (const b of settings.slice(index + 1)) {
    for (const { kind: remove } of [a, b]) {
      const input = { events: [a, b], remove }
      const original = await compoundTrial(model, input)
      const { control, alternative } = await compoundBranch(model, input)
      const first = await verifyCompoundPair(original, control, alternative)
      assert.equal(first, remove === 'delay' ? 102 : 101)
      await match(a.kind + '+' + b.kind, original)
      await match(remove === a.kind ? b.kind : a.kind, alternative)
      console.log(
        JSON.stringify({
          input,
          first,
          original: original.traceHash,
          alternative: alternative.traceHash
        })
      )
    }
  }
}
assert.equal(physical.size, 15)
