import test from 'node:test'
import assert from 'node:assert/strict'
import { assertStudyTrace, examples } from '../frontend/studies.js'
import severe from '../reports/severe-examples.json' with { type: 'json' }
import followup from '../reports/followup.json' with { type: 'json' }
import moderate from '../reports/recovery.json' with { type: 'json' }

test('study examples require the reference digest even when the replay settings match', () => {
  const references = examples.filter((cell) => cell.partner == null)
  assert.equal(references.length, 35)
  assert.equal(Object.keys(severe).length, 15)
  for (const [index, cell] of examples.entries()) {
    const { study, scenario, policy, at } = cell
    const traceHash =
      study === 'severe'
        ? severe[`${scenario}/${policy}/${at}`]
        : study === 'followup'
          ? followup.rows.find((t) => t.scenario === scenario && t.role === policy && t.at === at)
              .original
          : moderate.trials.find(
              (t) => t.scenario === scenario && t.policy === policy && t.at === at
            ).traceHash
    assert.match(traceHash, /^[0-9a-f]{64}$/)
    const record = { scenario, identity: { at }, traceHash }
    assertStudyTrace(index, record)
    for (const change of [
      { traceHash: '0'.repeat(64) },
      { traceHash: undefined },
      { scenario: 'other' },
      { identity: { at: at + 1 } }
    ]) {
      assert.throws(
        () => assertStudyTrace(index, { ...record, ...change }),
        /differs from the study/
      )
    }
  }
})
