import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { testFleet } from '../frontend/policy-lab-fleet.js'
import { exportSupervisor } from '../frontend/policy-lab-model.js'
import { ruleDecision } from '../frontend/rule-decision.js'
import early from '../reports/policy-lab-cautious.json' with { type: 'json' }
import gentle from '../reports/policy-lab-rule.json' with { type: 'json' }

const fixture = (n, examples = early, walk = null) => {
  const model = examples.evidence.model
  return testFleet({ bytes: exportSupervisor(model.gains), model, examples, walk }, n)
}

test('one development page carries every measured mission, both trace identities and the veto', async () => {
  const report = await fixture(80)
  const svg = await ruleDecision(report)
  const sample = new URL('../docs/rule-decision.svg', import.meta.url)
  assert.equal(svg, readFileSync(sample, 'utf8'))
  assert.doesNotMatch(svg, /<script|href=|NaN|Infinity|undefined/)
  assert.match(svg, /Early slowdown · Keep Current · Aftermath/)
  assert.match(svg, /Current finished 36, the rule finished 46. Lost finishes 21, 37, 50, 65, 77/)
  assert.match(svg, /Paired 95% interval \+3.75 to \+21.25/)
  assert.match(svg, /21 · Side push · 1.62 s/)
  assert.match(svg, /23 · Slick floor · 1.62 s/)
  assert.match(svg, /Side push · 4 flagged. Inspect mission 21/)
  assert.match(svg, /EXCLUDED FROM FLEET TOTALS/)
  assert.match(svg, /Current 3\/5 · Rule 5\/5/)
  assert.ok(svg.includes(early.evidence.model.sha256))
  assert.deepEqual(
    [...svg.matchAll(/data-mission="(\d+)" data-current="(\w+)" data-rule="(\w+)"/g)].map(
      ([, n, current, rule]) => [Number(n), current, rule]
    ),
    report.evidence.results.map((r, i) => [i + 1, r.base.hash, r.candidate.hash])
  )
})

test('unfinished stages show only observed starts and withhold the full confidence interval', async () => {
  for (const n of [4, 20]) {
    const svg = await ruleDecision(await fixture(n))
    assert.match(svg, /Test more starts/)
    assert.match(svg, /Interim result/)
    assert.doesNotMatch(svg, /95% interval|Advance to independent testing/)
    assert.ok(svg.includes('Test the next ' + (n === 4 ? 16 : 60)))
    assert.equal(svg.match(/data-mission=/g).length, n)
  }
})

test('a different rule uses its own evidence, including lost finishes on a tie', async () => {
  const svg = await ruleDecision(await fixture(80, gentle))
  assert.match(svg, /Gentler slowdown · Keep Current/)
  assert.match(svg, /Current finished 36, the rule finished 36. Lost finishes \d+, \d+\./)
  assert.ok(svg.includes(gentle.evidence.model.sha256))
})

test('the original walk can veto advancement without entering the fleet counts', async () => {
  // Use a recorded regression as a stand-in for an original walk. The
  // four-mission cohort below does not contain this start.
  const { evidence } = await fixture(80)
  const walk = {
    ...evidence.results[20],
    suite: 'aftermath-current-walk-v1',
    model: evidence.model,
    hz: evidence.hz,
    end: evidence.end
  }
  const report = await fixture(4, early, walk)
  const svg = await ruleDecision(report)
  assert.match(svg, /Keep Current/)
  assert.match(svg, /4 matched missions.*Lost finishes none/)
  assert.match(svg, /Side push · Current finished · Rule short/)
  assert.match(svg, /Repeat your original walk/)
  const bad = structuredClone(report)
  bad.original.candidate.x = NaN
  await assert.rejects(ruleDecision(bad))
})

test('a changed source, trace, model, summary or example cannot borrow a saved verdict', async () => {
  const report = await fixture(4)
  for (const change of [
    (r) => (r.source = 'live'),
    (r) => r.evidence.results[0].candidate.samples[6][1]++,
    (r) => (r.evidence.model.sha256 = '<script/>'),
    (r) => (r.decision.action = 'independent-test'),
    (r) => r.decision.rule++,
    (r) => (r.examples = gentle.evidence),
    (r) => (r.examples = null)
  ]) {
    const stale = structuredClone(report)
    change(stale)
    await assert.rejects(ruleDecision(stale))
  }
})
