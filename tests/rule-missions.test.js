import assert from 'node:assert/strict'
import test from 'node:test'
import { missionSummary, ruleMissions, savedMissions } from '../frontend/policy-lab-missions.js'
import { identify, exportSupervisor } from '../frontend/policy-lab-model.js'
import early from '../reports/policy-lab-cautious.json' with { type: 'json' }
import gentle from '../reports/policy-lab-rule.json' with { type: 'json' }

test('a preset can inspect only its own five paired development missions', async () => {
  for (const ref of [early, gentle]) {
    const { model } = ref.evidence
    const result = await ruleMissions(exportSupervisor(model.gains), model, () => assert.fail(), {
      active: () => true
    })
    assert.equal(result.recorded, true)
    assert.equal(result.report, ref)
    assert.deepEqual(result.summary, {
      current: 3,
      rule: ref === early ? 5 : 3,
      gained: ref === early ? ['delay', 'slip'] : [],
      lost: [],
      addedFalls: []
    })
  }
})
test('a wrong rule, altered mission, changed repeat or relabeled score cannot supply a result', async () => {
  const { model } = early.evidence
  const bytes = exportSupervisor([1, 0, 0])
  assert.equal(savedMissions(await identify(bytes)), undefined)
  await assert.rejects(
    ruleMissions(bytes, model, () => assert.fail(), { active: () => true }),
    /rule changed/
  )
  await assert.rejects(
    ruleMissions(bytes, await identify(bytes), () => assert.fail(), { active: () => false }),
    /cancelled/
  )
  for (const edit of [
    (e) => e.results.pop(),
    (e) => e.onsetTick++,
    (e) => e.model.gains[1]--,
    (e) => e.results[1].condition.forceN++,
    (e) => (e.results[0].base.repeat = 'x'),
    (e) => (e.results[2].candidate.x = 0),
    (e) => (e.results[1].change = 'gain'),
    (e) => e.outcome.candidate--
  ]) {
    const copy = structuredClone(early.evidence)
    edit(copy)
    assert.throws(() => missionSummary(copy, model))
  }
})
test('new falls and losses remain visible despite a net gain', () => {
  const copy = structuredClone(early.evidence)
  const row = copy.results[0]
  row.candidate.completed = false
  row.candidate.fall = 25
  row.change = 'loss'
  copy.outcome = {
    base: 3,
    candidate: 4,
    lost: ['clean'],
    addedFalls: ['clean'],
    status: 'Regression'
  }
  assert.deepEqual(missionSummary(copy, early.evidence.model), {
    current: 3,
    rule: 4,
    gained: ['delay', 'slip'],
    lost: ['clean'],
    addedFalls: ['clean']
  })
})
