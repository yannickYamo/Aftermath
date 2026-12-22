import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import {
  evaluateVisitors,
  evaluateLocalVisitors,
  visitorBuild,
  visitorCLI,
  worksheet
} from '../experiments/visitors.js'

// Synthetic fixtures only. Never count these as observed visits.
const fingerprint = () => 'a'.repeat(64)
function fixture() {
  const sheet = worksheet(fingerprint())
  sheet.consecutive = true
  for (const row of sheet.visits)
    Object.assign(row, {
      firstVisit: true,
      device: row.slot <= 5 ? 'phone' : 'desktop',
      input: row.slot <= 5 ? 'touch' : row.slot === 10 ? 'keyboard' : 'pointer',
      mode: 'offline',
      walkMs: row.slot * 1000,
      startMs: 5000,
      comparisonMs: 15000,
      elapsedMs: 60000,
      end: 'explained',
      helped: false,
      firstObstacle: 'none',
      sharedStart: true,
      oneChange: true,
      originalOutcome: true,
      alternativeOutcome: true
    })
  return sheet
}

test('nine of ten on each measure passes, one fewer explanation holds even with nine starts', () => {
  const sheet = fixture()
  Object.assign(sheet.visits[0], { helped: true, firstObstacle: 'controls' })
  const pass = evaluateVisitors(sheet)
  assert.equal(pass.decision, 'PASS')
  assert.equal(pass.overall.started, 9)
  assert.equal(pass.overall.explained, 9)
  assert.equal(pass.overall.assisted, 1)
  assert.deepEqual(pass.overall.firstWalkingFrame, { n: 10, medianMs: 5500 })
  assert.equal(pass.byDevice.phone.started, 4)
  assert.equal(pass.byDevice.desktop.inputs.keyboard, 1)
  for (const key of ['sharedStart', 'oneChange', 'originalOutcome', 'alternativeOutcome']) {
    const miss = structuredClone(sheet)
    Object.assign(miss.visits[1], { [key]: false, firstObstacle: 'interpretation' })
    const result = evaluateVisitors(miss)
    assert.equal(result.decision, 'HOLD')
    assert.equal(result.overall.started, 9)
    assert.equal(result.overall.explained, 8)
  }
})

test('load failures, abandoned trials and timeouts stay in the denominator even without timings', () => {
  const sheet = fixture()
  const unseen = {
    comparisonMs: null,
    sharedStart: false,
    oneChange: false,
    originalOutcome: false,
    alternativeOutcome: false
  }
  Object.assign(sheet.visits[0], unseen, {
    walkMs: null,
    startMs: null,
    elapsedMs: null,
    end: 'loadFailure',
    firstObstacle: 'loading'
  })
  Object.assign(sheet.visits[1], unseen, {
    startMs: null,
    end: 'abandoned',
    firstObstacle: 'input'
  })
  Object.assign(sheet.visits[2], unseen, { end: 'timeout', firstObstacle: 'comparison' })
  const result = evaluateVisitors(sheet)
  assert.equal(result.decision, 'HOLD')
  assert.equal(result.overall.visits, 10)
  assert.equal(result.byDevice.phone.visits, 5)
  assert.equal(result.overall.started, 8)
  assert.equal(result.overall.explained, 7)
  assert.equal(result.overall.firstWalkingFrame.n, 9)
  assert.deepEqual(result.overall.correctExplanation, { n: 7, medianMs: 60000 })
  assert.equal(result.byDevice.phone.firstObstacles.loading, 1)
})

test('reject missing, reordered, additional or repeat visits and missing device/input coverage', () => {
  assert.throws(() => evaluateVisitors(worksheet()))
  for (const change of [
    (s) => (s.consecutive = false),
    (s) => s.visits.pop(),
    (s) => s.visits.push(s.visits[0]),
    (s) => s.visits.reverse(),
    (s) => (s.visits[2].slot = 1),
    (s) => (s.visits[1].firstVisit = false),
    (s) => s.visits.forEach((r) => (r.device = 'desktop')),
    (s) => s.visits.forEach((r) => (r.device = 'phone')),
    (s) => s.visits.forEach((r) => (r.input = 'pointer'))
  ]) {
    const sheet = fixture()
    change(sheet)
    assert.throws(() => evaluateVisitors(sheet))
  }
})

test('no implicit defaults, partial rubrics, free text or contradictory event order', () => {
  for (const invalid of [
    { helped: null },
    { sharedStart: 'yes' },
    { mode: null },
    { notes: 'unexpected' },
    { walkMs: null },
    { startMs: null },
    { startMs: 16000 },
    { comparisonMs: null },
    { elapsedMs: 14000 },
    { elapsedMs: 60001 },
    { end: 'timeout', elapsedMs: 30000 },
    { firstObstacle: 'free text' },
    { end: 'loadFailure' },
    { end: 'error', firstObstacle: 'none' }
  ]) {
    const sheet = fixture()
    Object.assign(sheet.visits[0], invalid)
    assert.throws(() => evaluateVisitors(sheet), /slot 1/)
  }
  const sheet = fixture()
  delete sheet.visits[0].comparisonMs
  assert.throws(() => evaluateVisitors(sheet), /slot 1/)
})

test('CLI creates a blank worksheet once, redacts invalid input and distinguishes incomplete from hold', (t) => {
  const dir = mkdtempSync('./.visitors-')
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const path = dir + '/sheet.json'
  const run = (...args) => {
    const result = { stdout: '', stderr: '' }
    result.status = visitorCLI(
      [...args, path],
      {
        log: (line) => (result.stdout += line),
        error: (line) => (result.stderr += line)
      },
      fingerprint
    )
    return result
  }
  assert.equal(run('--template').status, 0)
  assert.deepEqual(JSON.parse(readFileSync(path)), worksheet(fingerprint()))
  assert.equal(run().status, 2)
  writeFileSync(path, 'PRIVATE_VALUE')
  assert.equal(run('--template').status, 2)
  const invalid = run()
  assert.equal(invalid.status, 2)
  assert.doesNotMatch(invalid.stdout + invalid.stderr, /PRIVATE_VALUE/)
  const sheet = fixture()
  writeFileSync(path, JSON.stringify(sheet))
  assert.equal(run().status, 0)
  for (const row of sheet.visits) Object.assign(row, { helped: true, firstObstacle: 'controls' })
  writeFileSync(path, JSON.stringify(sheet))
  const hold = run()
  assert.equal(hold.status, 1)
  assert.deepEqual(JSON.parse(hold.stdout).overall.correctExplanation, { n: 0, medianMs: null })
})

test('the release check cannot reuse a cohort after a change of build or protocol', () => {
  const sheet = fixture()
  const baseline = () => visitorBuild((path) => path)
  sheet.build = baseline()
  assert.equal(evaluateLocalVisitors(sheet, baseline).decision, 'PASS')
  for (const changed of [
    'docs/visitors.md',
    'dist/index.html',
    'dist/worker.js',
    'backend/serve.py'
  ]) {
    const other = () => visitorBuild((path) => (path === changed ? 'changed' : path))
    assert.throws(() => evaluateLocalVisitors(sheet, other), /stale visitor/)
  }
  delete sheet.build
  assert.throws(() => evaluateLocalVisitors(sheet, baseline), /Missing/)
})
