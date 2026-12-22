import test from 'node:test'
import assert from 'node:assert/strict'
import { studyData, filterPairs, trialCSV, pairTrials, lossReplay } from '../frontend/study-data.js'
import { examples } from '../frontend/studies.js'
import locked from '../reports/recovery.json' with { type: 'json' }

test('historical trial explorer reconstructs all three cohorts independently', () => {
  for (const [key, counts] of [
    [
      'moderate',
      [
        [42, 0, 0],
        [40, 2, 4],
        [40, 6, 8],
        [48, 13, 7]
      ]
    ],
    [
      'severe',
      [
        [2, 0, 0],
        [2, 1, 1],
        [1, 0, 1]
      ]
    ],
    [
      'followup',
      [
        [26, 0, 0],
        [27, 3, 2],
        [14, 7, 19]
      ]
    ]
  ]) {
    const rows = studyData(key)
    assert.deepEqual(
      rows.map((d) => [d.completed, d.gained, d.lost]),
      counts
    )
    assert.ok(rows.every((d) => d.n === (key === 'followup' ? 60 : 81)))
  }
})
test('explorer rejects reused timings and incorrect outcomes and survives shuffled rows', () => {
  const rows = locked.trials
  assert.deepEqual(pairTrials(rows.toReversed(), 'candidate'), pairTrials(rows, 'candidate'))
  assert.throws(() => pairTrials([...rows, rows[0]], 'candidate'), /duplicate/)
  assert.throws(() => pairTrials(rows.slice(1), 'candidate'), /Unpaired/)
  assert.throws(
    () => pairTrials([{ ...rows[0], success: false }, ...rows.slice(1)], 'candidate'),
    /Inconsistent/
  )
})
test('every loss link maps to the exact paired replay and only the matching rows are exported', () => {
  for (const key of ['moderate', 'followup']) {
    const { pairs, lost } = studyData(key).at(-1)
    const losses = filterPairs(pairs, 'all', 'loss')
    assert.equal(losses.length, lost)
    for (const pair of losses) {
      const { at, scenario, policy, study } = examples[lossReplay(key, pair)]
      assert.deepEqual(
        [at, scenario, policy, study],
        [pair.run.at, pair.run.scenario, 'candidate', key]
      )
    }
    assert.equal(lossReplay(key, filterPairs(pairs, 'all', 'gain')[0]), undefined)
  }
  const rows = studyData('followup').at(-1).pairs
  const lag = filterPairs(rows, 'delay', 'fall')
  assert.ok(lag.length > 0)
  const lines = trialCSV('followup', lag).trim().split('\r\n')
  assert.equal(lines.length, lag.length + 1)
  assert.ok(lines.slice(1).every((l) => l.split(',').slice(4, 7).join(',') === '0,1,60'))
  assert.ok(lines[1].includes(lag[0].base.traceHash) && lines[1].includes(lag[0].run.traceHash))
  const severe = studyData('severe').at(-1).pairs
  assert.ok(trialCSV('severe', filterPairs(severe, 'combined', 'all')).includes(',8,0.05,160,'))
  assert.ok(trialCSV('severe', filterPairs(severe, 'clean', 'all')).includes(',clean,,0,1,0,'))
})
