import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { summarizeFollowup } from '../experiments/recovery/followup-summary.js'
import { driftFigure, shareFromPosition } from '../frontend/drift-view.js'
import study from '../reports/followup.json' with { type: 'json' }
import plan from '../experiments/recovery/followup.json' with { type: 'json' }
import prior from '../experiments/recovery/protocol.json' with { type: 'json' }
import pilot from '../reports/balance.json' with { type: 'json' }

test('follow-up binds inputs, unique onsets, matched controls and the held candidate', () => {
  assert.deepEqual(study.plan, plan)
  for (const [file, digest] of Object.entries(study.hashes))
    assert.equal(createHash('sha256').update(readFileSync(file)).digest('hex'), digest, file)
  assert.equal(new Set(plan.onsets).size, 20)
  const previous = new Set([...prior.train, ...prior.validation, ...prior.locked, ...pilot.onsets])
  assert.ok(plan.onsets.every((t) => !previous.has(t) && t > 140 && t <= 180))
  assert.equal(study.rows.length, 180)
  assert.deepEqual(summarizeFollowup(study.rows.toReversed()), study.summary)
  assert.deepEqual(
    study.summary.overall.map((r) => [r.completed, r.wins, r.losses, r.stableAndCompleted]),
    [
      [26, 0, 0, 0],
      [27, 3, 2, 0],
      [14, 7, 19, 0]
    ]
  )
  assert.deepEqual(
    study.rows
      .filter((r) => r.afterFall !== null)
      .map((r) => [r.role, r.at, r.fall, r.afterFall, r.success]),
    [['base', 166, 197, 273, false]]
  )
})

test('follow-up rejects bad pairs, missing trials, impossible scores and false recoveries', () => {
  const [r, ...rest] = study.rows
  for (const change of [
    { control: r.clean },
    { clean: r.control },
    { first: r.at },
    { x: NaN },
    { success: !r.success },
    { loss: null, stable: 200 },
    { fall: null, afterFall: 250 }
  ])
    assert.throws(() => summarizeFollowup([{ ...r, ...change }, ...rest]))
  assert.throws(() => summarizeFollowup(rest))
  assert.throws(() => summarizeFollowup([rest[0], ...rest]))
})

test('the portfolio graph uses the same two measured lines as the slider', () => {
  const svg = driftFigure(70)
  assert.equal(svg + '\n', readFileSync('docs/drift.svg', 'utf8'))
  assert.match(svg, /Current completes 41.5% and Update 38.5%/)
  for (const share of [0, 25, 70, 100]) {
    const fig = driftFigure(share)
    assert.doesNotMatch(fig, /undefined|NaN|Infinity/)
    assert.match(fig, /stroke="#006f68"/)
    assert.match(fig, /stroke="#955000"/)
  }
})

test('direct manipulation hits each plotted share and clamps both margins', () => {
  for (let n = 0; n <= 100; n++) assert.equal(shareFromPosition((48 + 4.12 * n) / 480), n)
  assert.equal(shareFromPosition(0), 0)
  assert.equal(shareFromPosition(1), 100)
  assert.throws(() => shareFromPosition(NaN))
})

test('follow-up rejects recycled physical evidence and pre-actuation delay effects', () => {
  const [r, other, ...rest] = study.rows
  assert.throws(
    () =>
      summarizeFollowup([
        { ...r, original: other.original, control: other.control },
        other,
        ...rest
      ]),
    /Reused disturbed/
  )
  assert.throws(
    () => summarizeFollowup([{ ...r, clean: 'a'.repeat(64) }, other, ...rest]),
    /Inconsistent clean/
  )
  const rows = structuredClone(study.rows)
  const delayed = rows.find((row) => row.scenario === 'delay')
  delayed.first = delayed.at + 1
  assert.throws(() => summarizeFollowup(rows))
})
