import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  designStudy,
  defaults,
  designEvidence,
  designWalk
} from '../frontend/design-space-model.js'
import severity from '../reports/severity.json' with { type: 'json' }
import { levelFor, atStep } from '../frontend/levels.js'

test('design study preserves every measured walk and separates mutually exclusive exposures', () => {
  const s = designStudy()
  assert.equal(s.points.length, 16)
  assert.equal(s.points.filter((p) => p.eligible).length, 3)
  assert.deepEqual(
    s.points.filter((p) => p.frontier).map((p) => p.spend),
    [7, 11]
  )
  assert.equal(s.pick, 11)
  assert.equal(s.unrestricted, 8)
  assert.equal(s.points[11].totalPerWalk, 19)
  assert.equal(s.points[11].completionPct, 60)
  assert.equal(s.points[11].falls, 0)
  assert.equal(s.points[8].totalPerWalk, 18)
  assert.equal(s.points[8].completionPct, 50)
  assert.equal(s.points[8].falls, 5)
  const records = Object.values(s.evidence).flat()
  assert.equal(records.flatMap((r) => r.trials).length, 40)
  for (const row of records) {
    assert.deepEqual(row.trials, levelFor(row.key).group.trials)
    for (const { at } of row.trials) {
      const link = designWalk(row, at, true)
      assert.equal(link.length, 300)
      assert.equal(atStep(link.key, link.at)[row.field], row.value)
      assert.throws(() => designWalk(row, at, false), /Unavailable/)
    }
    assert.deepEqual(designWalk(row, 100, false), { key: row.key, at: 100, length: 300 })
    assert.throws(() => designWalk(row, 104, true), /Unavailable/)
  }
})

test('tradeoffs respond to mix, price and exclusion. No dominated choice wins', () => {
  const study = (overrides) => designStudy({ ...defaults, ...overrides })
  assert.equal(study({ gripShare: 10 }).pick, 7)
  assert.equal(study({ missCost: 10 }).pick, 7) // Equal burden, lower assumed spend wins.
  assert.equal(study({ missCost: 11 }).pick, 11)
  assert.equal(study({ excludeFalls: false }).pick, 8)
  assert.equal(study({ excludeFalls: false, missCost: 40 }).pick, 11)
  assert.equal(study({ excludeFalls: false, missCost: 0 }).pick, 0)
  assert.equal(study({ gripShare: 0 }).points[11].completionPct, 20)
  assert.equal(study({ gripShare: 100 }).points[11].completionPct, 100)
  for (const excludeFalls of [true, false]) {
    for (const gripShare of [0, 10, 30, 75, 100]) {
      for (const missCost of [0, 1, 12, 20, 60]) {
        const { pick, points } = study({ excludeFalls, gripShare, missCost })
        assert.ok(points[pick].frontier)
        for (const [index, p] of points.entries()) {
          assert.equal(p.spend, index)
          assert.equal(
            p.frontier,
            p.eligible &&
              !points.some(
                (other) =>
                  other.eligible && other.spend < p.spend && other.completionPct >= p.completionPct
              )
          )
          if (p.eligible) assert.ok(points[pick].totalPerWalk <= p.totalPerWalk)
        }
      }
    }
  }
  for (const overrides of [
    { gripShare: -1 },
    { gripShare: 101 },
    { missCost: Infinity },
    { missCost: NaN },
    { missCost: -1 },
    { missCost: 61 },
    { excludeFalls: 0 }
  ])
    assert.throws(() => study(overrides), /Invalid design/)
})

test('incomplete sweeps, mismatched starts and incorrect outcome labels stop the explorer', () => {
  for (const change of [
    (r) => r.groups.pop(),
    (r) => {
      r.groups[5].field = 'forceN'
    },
    (r) => {
      r.groups[6].falls++
    },
    (r) => {
      r.groups[5].trials[0].x = 0.44
    },
    (r) => {
      r.groups[5].trials[1].contactAt = null
    },
    (r) => {
      r.groups[5].trials[1].measuredAt++
    },
    (r) => {
      r.groups[7].trials[0].at++
    },
    (r) => {
      r.groups[8].trials[1].y = NaN
    },
    (r) => {
      r.groups[9].trials[1].fallAt = 297
    },
    (r) => {
      r.policy = 'candidate'
    }
  ]) {
    const fixture = structuredClone(severity)
    change(fixture)
    assert.throws(() => designEvidence(fixture), /Inconsistent design sweep/)
  }
})

test('sensitivity drops the same onset from all eight settings before re-ranking', () => {
  const base = designStudy()
  assert.deepEqual(
    base.sensitivity.map((r) => r.omitted),
    [65, 84, 103, 122, 139]
  )
  assert.ok(base.sensitivity.every((r) => r.pick === 11))
  assert.deepEqual(
    base.sensitivity.map((r) => r.completionPct),
    [62.5, 62.5, 62.5, 62.5, 50]
  )
  const tie = designStudy({ ...defaults, missCost: 10 })
  assert.equal(tie.pick, 7)
  assert.deepEqual(
    tie.sensitivity.filter((r) => r.pick !== tie.pick),
    [{ omitted: 103, pick: 11, completionPct: 62.5 }]
  )
})
