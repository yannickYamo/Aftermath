// Attack copies of a private triplet after a full replication. This is a
// consistency test of the review gate, independent of the artifact manifest.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { inspect } from '../backend/inspect.js'
import { network } from '../frontend/velstand.js'
import { traceHash } from '../frontend/replay.js'
import { audit } from '../experiments/request/study.js'
const infer = network(inspect().tensors)
const read = (name) => JSON.parse(readFileSync('.artifacts/requests/' + name + '.json'))
const example = read('discovery-158')
await audit(example, infer)
async function reject(change, reason, fixture = example) {
  const t = structuredClone(fixture)
  change(t)
  for (const arm of [t.original, t.control, t.alternative])
    arm.record.traceHash = await traceHash(arm.record)
  await assert.rejects(audit(t, infer), reason)
}
await reject((t) => t.control.record.rows[222].warm[0]++, /Unchanged control/)
await reject((t) => t.alternative.record.rows[248].warm[0]++, /Early divergence/)
await reject((t) => t.alternative.record.rows[249].warm[0]++, /Fork state mismatch/)
await reject((t) => t.fork++, /Unexpected trigger/)
await reject((t) => (t.alternative.issued[250] = 0), /Wrong issued speed/)
await reject((t) => (t.alternative.record.rows[299].action[0] += 0.1), /Previous action mismatch/)
await reject((t) => t.alternative.record.identity.forceN++, /Wrong trial/)
await reject(
  (t) => t.alternative.record.rows[299].warm[0]++,
  /Unexpected change without trigger/,
  read('prospective-181')
)
console.log(
  'Rejected eight altered triplets, including resealed controls, fork state and no-trigger changes'
)
