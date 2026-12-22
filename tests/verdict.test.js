import test from 'node:test'
import assert from 'node:assert/strict'
import { verdictRows } from '../frontend/study.js'
import { studyData } from '../frontend/study-data.js'

test('verdict uses actual paired onset ticks and excludes the clean task from the timing matrix', () => {
  for (const [study, expectedNet, worst, losses] of [
    ['moderate', 6, 'delay', 4],
    ['severe', -1, 'slip', 1],
    ['followup', -12, 'slip', 11]
  ]) {
    const data = studyData(study)
    const { rows, ticks, clean } = verdictRows(data.at(-1))
    assert.equal(ticks.length, 20)
    assert.equal(rows.length * ticks.length + clean, data[0].n)
    assert.equal(
      rows.reduce((n, row) => n + row.net, 0),
      expectedNet
    )
    const largest = rows.toSorted((a, b) => b.losses - a.losses)[0]
    assert.equal(largest.scenario, worst)
    assert.equal(largest.losses, losses)
  }
})

test('timing matrix rejects misaligned schedules and inconsistent release totals', () => {
  const data = studyData('moderate').at(-1)
  assert.throws(() => verdictRows({ ...data, lost: 0 }), /matrix/)
  const changed = structuredClone(data)
  changed.pairs.at(-1).run.at++
  assert.throws(() => verdictRows(changed), /matrix/)
})
