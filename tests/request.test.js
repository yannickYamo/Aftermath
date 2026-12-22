import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { latch, summarize } from '../experiments/request/study.js'
import plan from '../experiments/request/plan.json' with { type: 'json' }
import report from '../reports/requests.json' with { type: 'json' }
import curves from '../reports/request-curves.json' with { type: 'json' }
import followup from '../reports/followup.json' with { type: 'json' }
import { score } from '../experiments/evaluate.js'
import { END } from '../frontend/contract.js'

test('the deployable trigger uses the first exact zero, even a transient, without future data', () => {
  const s = latch('prospective', 181)
  assert.equal(s.next(0.00001), 0.00001)
  assert.equal(s.fork, null)
  assert.equal(s.next(0), Math.fround(0.2))
  assert.equal(s.next(0.1), Math.fround(0.2))
  assert.equal(s.fork, 1)
  assert.throws(() => latch('prospective', 158))
  assert.throws(() => latch('discovery', 188))
})

test('tick 298 is the last eligible control with a chance to move the body', () => {
  for (const t of [298, 299]) {
    const s = latch('prospective', 181)
    for (let i = 0; i < END; i++) s.next(i === t ? 0 : 0.1)
    assert.equal(s.fork, t === 298 ? 298 : null)
  }
})

test('the retrospective schedule binds all and only lag fall losses, including source revisions', () => {
  assert.deepEqual(report.plan, plan)
  assert.deepEqual(report.weights, followup.plan.weights.candidate)
  for (const [path, hash] of Object.entries(report.hashes)) {
    assert.equal(createHash('sha256').update(readFileSync(path)).digest('hex'), hash, path)
  }
  const failures = followup.rows.filter(
    (r) =>
      r.role === 'candidate' &&
      r.scenario === 'delay' &&
      r.fall !== null &&
      followup.rows.some(
        (b) => b.role === 'base' && b.scenario === r.scenario && b.at === r.at && b.success
      )
  )
  assert.deepEqual(
    failures.map((r) => r.at),
    plan.discovery.map((r) => r.at)
  )
  assert.deepEqual(
    failures.map((r) => r.original),
    curves.map((r) => r.original.traceHash)
  )
  assert.deepEqual(
    curves.map(({ at, fork }) => ({ at, fork })),
    plan.discovery
  )
  assert.ok(plan.prospective.every((t) => t > Math.max(...followup.plan.onsets)))
})

test('retain every paired timing including all no-trigger trials and the one new regression', () => {
  assert.deepEqual(summarize(report.rows), report.summary)
  assert.throws(() => summarize(report.rows.slice(0, -1)))
  assert.throws(() => summarize(report.rows.with(8, report.rows[7])))
  const { discovery, prospective } = report.summary
  assert.equal(discovery.falls.removed, 0)
  assert.equal(prospective.triggered, 13)
  assert.deepEqual(prospective.completion, {
    original: 15,
    alternative: 14,
    added: 0,
    removed: 1,
    deltaPp: -5,
    timingIntervalPp: [-15, 0]
  })
  for (const r of report.rows) {
    assert.deepEqual(r.control, r.original)
    assert.match(r.artifactSha256, /^[0-9a-f]{64}$/)
    if (r.fork === null) {
      assert.deepEqual(r.original, r.alternative)
      assert.equal(r.first, null)
    } else {
      assert.notEqual(r.original.traceHash, r.alternative.traceHash)
      assert.deepEqual([r.action, r.target, r.first], [r.fork, r.fork + 1, r.fork + 2])
    }
    assert.equal(r.original.success && !r.alternative.success, r.at === 195)
    if (r.fallShiftTicks !== null) assert.equal(r.fallShiftTicks, r.at === 200 ? 2 : 0)
  }
})

test('offline curves reproduce the issued request and tilt endpoint of each historical fork', () => {
  for (const [i, c] of curves.entries()) {
    const r = report.rows[i]
    for (const key of ['at', 'fork', 'first', 'artifactSha256']) assert.equal(c[key], r[key])
    for (const role of ['original', 'alternative']) {
      const arm = c[role]
      assert.equal(arm.traceHash, r[role].traceHash)
      assert.equal(arm.issuedMps.length, END)
      assert.equal(arm.fallAt, r[role].fallAt)
      assert.equal(
        score(arm.tiltRad.map((tilt, tick) => ({ tilt, tick, qpos: [0, 0] }))).fallAt,
        arm.fallAt
      )
    }
    const { original: a, alternative: b, fork } = c
    assert.deepEqual(a.issuedMps.slice(0, fork), b.issuedMps.slice(0, fork))
    assert.ok(a.issuedMps.slice(fork).every((v) => v === 0))
    assert.ok(b.issuedMps.slice(fork).every((v) => v === Math.fround(0.2)))
    assert.deepEqual(a.tiltRad.slice(0, c.first), b.tiltRad.slice(0, c.first))
    assert.notEqual(a.tiltRad[c.first], b.tiltRad[c.first])
  }
})
