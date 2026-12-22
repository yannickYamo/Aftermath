import test from 'node:test'
import assert from 'node:assert/strict'
import { matchesReport, releaseReport } from '../experiments/release-decision.js'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { releaseDecision } from '../frontend/release-decision.js'
import { trial } from '../frontend/studies.js'
import locked from '../reports/recovery.json' with { type: 'json' }
import later from '../reports/followup.json' with { type: 'json' }

test('the offline contract matches the published file and independently checked CLI byte for byte', () => {
  const report = readFileSync('reports/release-decision.json', 'utf8')
  assert.equal(releaseReport(), report)
  assert.equal(report, JSON.stringify(releaseDecision(), null, 2) + '\n')
})

test('a higher total and a higher worst-slice rate still cannot excuse lost tasks', () => {
  const { version, gates, reasons, decision, studies: { moderate, followup } } = releaseDecision()
  assert.equal(version, 1)
  assert.equal(decision, 'Hold')
  assert.match(reasons[1], /side push and sensor lag/)
  assert.deepEqual(gates.filter((g) => !g.passed).map((g) => g.id), ['preserved', 'completion'])
  assert.deepEqual([moderate.base.completed, moderate.candidate.completed, moderate.n], [42, 48, 81])
  assert.deepEqual(moderate.worst, { base: ['slip'], candidate: ['delay'] })
  assert.deepEqual(moderate.interval, { n: 80, deltaPp: 7.5, lowPp: -2.5, highPp: 16.25 })
  assert.deepEqual(moderate.controls, { matched: null, total: 324 })
  const combined = moderate.slices.find((s) => s.scenario === 'combined')
  assert.equal(combined.base.completed, 19)
  assert.equal(combined.candidate.completed, 19)
  assert.equal(combined.wins, 1)
  assert.equal(combined.losses, 1)
  assert.deepEqual(followup.controls, { matched: 180, total: 180 })
  assert.deepEqual(followup.worst.candidate, ['push', 'delay'])
  assert.deepEqual([followup.wins, followup.losses, followup.n], [7, 19, 60])
  assert.deepEqual([followup.base.falls, followup.candidate.falls], [10, 14])
  assert.equal(followup.interval.deltaPp, -20)
})

test('shuffling both inputs preserves the exact link for every lost walk', () => {
  const report = releaseDecision({ ...locked, trials: locked.trials.toReversed() },
    { ...later, rows: later.rows.toReversed() })
  assert.deepEqual(report, releaseDecision())
  for (const [study, data] of Object.entries(report.studies)) {
    assert.equal(data.replays.length, data.losses)
    assert.equal(new Set(data.replays.map((r) => r.index)).size, data.losses)
    for (const { scenario, at, index } of data.replays) {
      const base = trial(index).cell
      const candidate = trial(base.partner).cell
      assert.deepEqual([base.study, base.scenario, base.at, base.policy], [study, scenario, at, 'base'])
      assert.deepEqual(candidate, { study, scenario, at, partner: index, policy: 'candidate' })
    }
  }
})

test('fail closed on changed policy, split, control, score, or recommendation', () => {
  for (const mutate of [
    (m) => m.weights[0]++,
    (m) => { m.recommendation = 'Review' },
    (m) => { m.trials[0].success = false },
    (m) => { m.trials[0].fallAt = 299 },
    (m) => { m.trials[1].at = 100 },
    (m) => { m.trials[1].traceHash = m.trials[0].traceHash },
    (m, f) => { f.rows[0].first = f.rows[0].at },
    (m, f) => { f.rows[0].control = null },
    (m, f) => { f.rows[0].control = f.rows[1].control },
    (m, f) => { f.rows[0].clean = f.rows[0].original },
    (m, f) => { f.plan.settings.forceN++ },
    (m, f) => { f.rows[1].x = Infinity }
  ]) {
    const m = structuredClone(locked), f = structuredClone(later)
    mutate(m, f)
    assert.throws(() => releaseDecision(m, f), String(mutate))
  }
})

test('reject jointly missing or duplicated timings, even if policy counts agree', () => {
  const m = structuredClone(locked)
  m.trials = m.trials.filter((r) => r.scenario !== 'combined' || r.at !== 69)
  assert.throws(() => releaseDecision(m, later), /Incomplete/)
  const f = structuredClone(later)
  for (const row of f.rows) if (row.at === 142) row.at = 144
  assert.throws(() => releaseDecision(locked, f), /control|duplicate/i)
})

test('the CLI verifier accepts a downloaded report and rejects a same-size edit or truncation', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'aftermath-review-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const path = join(dir, 'aftermath-release-decision-v1.json')
  const json = readFileSync('reports/release-decision.json', 'utf8')
  writeFileSync(path, json)
  assert.ok(matchesReport(path, json))
  writeFileSync(path, json.replace('"Hold"', '"Ship"'))
  assert.equal(matchesReport(path, json), false)
  writeFileSync(path, json.slice(0, -1))
  assert.equal(matchesReport(path, json), false)
})
