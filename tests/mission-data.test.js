import test from 'node:test'
import assert from 'node:assert/strict'
import { missionData, studyData, trialCSV } from '../frontend/study-data.js'
import { fleetStudy, cohort } from '../frontend/fleet.js'
import { verdictRows } from '../frontend/study.js'

test('the policy study and full fleet have identical mission IDs, endpoints and scores', () => {
  for (const study of ['moderate', 'followup']) {
    const data = missionData(study)
    const current = data.find((d) => d.policy === 'base')
    const update = data.find((d) => d.policy === 'candidate')
    const fleet = fleetStudy(study)
    const decisions = cohort(fleet, 0)
    assert.deepEqual(
      [current.completed, update.completed, update.n, update.gained, update.lost],
      [decisions.base, decisions.candidate, decisions.n, decisions.gains, decisions.losses]
    )
    const marks = verdictRows(update).rows.flatMap((row) => row.trials)
    assert.equal(marks.length, decisions.n)
    for (const { base, run, outcome } of fleet.missions)
      assert.deepEqual(
        marks.find((p) => p.run.scenario === run.scenario && p.run.at === run.at),
        { base, run, outcome }
      )
  }
})

test('the clean check is separate from both mission totals and the default CSV', () => {
  for (const [study, completed] of [
    ['moderate', [41, 39, 39, 47]],
    ['severe', [1, 1, 0]],
    ['followup', [26, 27, 14]]
  ]) {
    const historical = studyData(study)
    const snapshot = structuredClone(historical)
    const data = missionData(study, historical)
    assert.deepEqual(data.map((row) => row.completed), completed)
    for (const row of data) {
      assert.equal(row.n, study === 'followup' ? 60 : 80)
      assert.doesNotMatch(trialCSV(study, row.pairs), /,clean,/)
      if (study === 'followup') assert.equal(row.clean, undefined)
      else {
        assert.equal(row.clean.outcome, 'same')
        assert.match(trialCSV(study, [row.clean]), /,clean,,0,1,0,/)
      }
    }
    assert.deepEqual(historical, snapshot)
  }
})

test('a missing or failed clean check cannot be silently excluded from the comparison', () => {
  const records = studyData('moderate')
  const pairs = records.at(-1).pairs
  const clean = pairs.find((p) => p.run.scenario === 'clean')
  clean.run = { ...clean.run, success: false }
  assert.throws(() => missionData('moderate', records), /clean comparison/)
  pairs.splice(pairs.indexOf(clean), 1)
  assert.throws(() => missionData('moderate', records), /clean comparison/)
})
