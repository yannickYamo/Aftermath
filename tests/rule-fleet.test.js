import assert from 'node:assert/strict'
import test from 'node:test'
import { decideFleet, testFleet } from '../frontend/policy-lab-fleet.js'
import { schedule, starts } from '../frontend/policy-lab-schedule.js'
import { exportSupervisor } from '../frontend/policy-lab-model.js'
import samples from '../reports/rule-fleet.json' with { type: 'json' }
import early from '../reports/policy-lab-cautious.json' with { type: 'json' }
import gentle from '../reports/policy-lab-rule.json' with { type: 'json' }
import protocol from '../experiments/recovery/protocol.json' with { type: 'json' }
import followup from '../reports/followup.json' with { type: 'json' }
import severe from '../reports/robustness.json' with { type: 'json' }

const [first, second] = samples
const proposal = { examples: early, bytes: exportSupervisor(first.model.gains), model: first.model }
test('development timings are disjoint from training, validation, severe, moderate and follow-up schedules', () => {
  const used = new Set([
    ...protocol.train,
    ...protocol.validation,
    ...protocol.locked,
    ...followup.rows.map((r) => r.at),
    ...severe.trials.map((r) => r.at)
  ])
  assert.equal(new Set(starts).size, 20)
  assert.ok(starts.every((n) => !used.has(n)))
  assert.equal(schedule.length, 80)
  assert.deepEqual(
    first.results.map((r) => r.base),
    second.results.map((r) => r.base)
  )
})
test('the same five-example rule receives its own decision and matched failure IDs', async () => {
  const saved = await testFleet(proposal, 80, () => assert.fail())
  const { current, rule, gains, losses, falls, action } = saved.decision
  assert.equal(saved.source, 'recorded')
  assert.deepEqual(saved.decision.interval, { lowPp: 3.75, highPp: 21.25 })
  assert.deepEqual(
    [current, rule, gains.length, losses, falls, action],
    [36, 46, 15, [21, 37, 50, 65, 77], [], 'hold']
  )
  const tie = decideFleet(second, second.model)
  assert.deepEqual([tie.current, tie.rule, tie.losses, tie.action], [36, 36, [4, 46], 'hold'])
  await assert.rejects(testFleet({ ...proposal, examples: gentle }, 80))
  await assert.rejects(testFleet({ ...proposal, bytes: exportSupervisor(second.model.gains) }, 80))
  await assert.rejects(testFleet(proposal, 80, null, { active: () => false }), /cancelled/)
})
test('the originating loss remains a blocker even when the opening fleet cohort passes', async () => {
  const firstFour = await testFleet(proposal, 4)
  assert.equal(firstFour.decision.action, 'continue')
  assert.equal(firstFour.decision.interval, null)
  const walk = { model: first.model, ...first.results[20] }
  const review = decideFleet(firstFour.evidence, first.model, walk)
  assert.equal(review.action, 'hold')
  assert.equal(review.personalLoss, true)
  assert.deepEqual(review.losses, [])
})
test('incomplete or mixed groups, incorrect outcome flags and broken repeats fail closed', () => {
  for (const mutate of [
    (r) => r.results.pop(),
    (r) => r.results.reverse(),
    (r) => (r.results[0].base.repeat = 'f'.repeat(64)),
    (r) => (r.results[0].candidate.x = Infinity),
    (r) => (r.results[0].candidate.completed = !r.results[0].candidate.completed),
    (r) => (r.results[0].condition.forceN = 2),
    (r) => (r.results[0].firstMotion = 0),
    (r) => r.results[0].base.samples.at(-1)[0]++,
    (r) => (r.results[1].change = 'loss'),
    (r) => (r.model.sha256 = second.model.sha256)
  ]) {
    const bad = structuredClone(first)
    mutate(bad)
    assert.throws(() => decideFleet(bad, first.model), /evidence/)
  }
})

test('no recommendation can silently discard a failed example or a new fall', () => {
  const examples = structuredClone(early.evidence)
  const lost = examples.results.find((row) => row.base.completed)
  lost.candidate.completed = false
  lost.candidate.x = 0
  lost.change = 'loss'
  examples.outcome.candidate--
  examples.outcome.lost = [lost.scenario]
  const input = { ...first, results: first.results.slice(0, 4) }
  const blocked = decideFleet(input, first.model, null, examples)
  assert.equal(blocked.exampleLoss, true)
  assert.equal(blocked.action, 'hold')
  const changed = structuredClone(input)
  const gain = changed.results[1]
  gain.candidate.fall = 210
  gain.candidate.completed = false
  gain.change = 'same'
  const fall = decideFleet(changed, first.model)
  assert.deepEqual(fall.falls, [2])
  assert.deepEqual(fall.losses, [])
  assert.equal(fall.action, 'hold')
})
