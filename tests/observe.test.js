import assert from 'node:assert/strict'
import test from 'node:test'
import { mkdtempSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { nextSlot, worksheet, evaluateLocalVisitors } from '../experiments/visitors.js'
import { observe, openStudy, sessionFor, timedTask } from '../experiments/observe.js'

// All synthetic. No test opens the readiness worksheet.
const build = 'c'.repeat(64)
function session(keys, save = () => {}) {
  let clock = 0
  const ask = async (label, allowed) => {
    const key = keys[0]
    assert.ok(key && allowed.includes(key), 'Expected another valid choice for ' + label)
    keys = keys.slice(1)
    clock += 1000
    return key
  }
  return { ask, build, save, now: () => clock }
}
const success = '\rw\rscenyyyy1'
test('practice never opens a real worksheet and mistyped flags fail closed', async () => {
  const absent = './missing-study-dir/secret.json'
  const { sheet, save, practice } = sessionFor(['--practice'], build, absent)
  assert.equal(practice, true)
  await observe(sheet, session('ydkl' + success, save))
  assert.equal(nextSlot(sheet, build), 1)
  assert.throws(() => sessionFor(['--practise'], build, absent), /Use npm run observe/)
})
test('operator marks load and prompt separately on a single task clock', async () => {
  const sheet = worksheet(build)
  await observe(sheet, session('ydkl' + success))
  assert.deepEqual(sheet.visits[0], {
    slot: 1,
    device: 'desktop',
    input: 'keyboard',
    mode: 'live',
    firstVisit: true,
    walkMs: 1000,
    startMs: 1000,
    comparisonMs: 2000,
    elapsedMs: 3000,
    end: 'explained',
    helped: false,
    sharedStart: true,
    oneChange: true,
    originalOutcome: true,
    alternativeOutcome: true,
    firstObstacle: 'none'
  })
  assert.equal(nextSlot(sheet, build), 1)
  assert.throws(() => nextSlot(sheet, 'b'.repeat(64)), /another build/)
  assert.throws(() => evaluateLocalVisitors(sheet, () => build), /ten consecutive/)
})
test('ten consecutive visits require confirmation and keep a load failure in both denominators', async () => {
  const sheet = worksheet(build)
  await observe(sheet, session('ypto\rf'))
  for (let i = 1; i < 10; i++) await observe(sheet, session('ydkl' + success + 'n'))
  assert.equal(sheet.consecutive, null)
  const { overall, decision } = await observe(sheet, session('y'))
  assert.equal(decision, 'PASS')
  assert.equal(overall.ends.loadFailure, 1)
  assert.equal(overall.firstWalkingFrame.n, 9)
  assert.deepEqual([overall.visits, overall.started, overall.explained], [10, 9, 9])
  assert.throws(() => nextSlot(sheet, build), /Closed/)
})
test('a delayed event loop cannot credit a comparison or explanation after 60 seconds', async () => {
  for (const [stop, elapsed, end] of [
    ['e', 60000, 'explained'],
    ['e', 60000.01, 'timeout'],
    [null, 60001, 'timeout']
  ]) {
    const row = worksheet(build).visits[0]
    let now = 0
    const deadlines = []
    const events = [
      ['w', 1000],
      ['\r', 5000],
      ['s', 6000],
      ['c', 9000],
      [stop, 5000 + elapsed]
    ]
    await timedTask(
      row,
      async (_label, _keys, deadline) => {
        if (deadline) deadlines.push(deadline)
        const [key, time] = events.shift()
        now = time
        return key
      },
      () => now
    )
    assert.deepEqual(deadlines, [65000, 65000, 65000])
    assert.equal(row.end, end)
    assert.equal(row.elapsedMs, 60000)
  }
  const late = worksheet(build).visits[0]
  const input = session('w\rs')
  let clock = 0
  await timedTask(late, input.ask, () => (clock += 61000))
  assert.equal(late.startMs, null)
  assert.equal(late.end, 'timeout')
})
test('no consent leaves no worksheet and an abandoned task keeps only observed milestones', async () => {
  const sheet = worksheet(build)
  await observe(
    sheet,
    session('n', () => assert.fail('unexpected write'))
  )
  assert.deepEqual(sheet, worksheet(build))
  await observe(sheet, session('ydpl\rw\rsan2'))
  assert.equal(sheet.visits[0].end, 'abandoned')
  assert.equal(sheet.visits[0].firstObstacle, 'controls')
  assert.equal(sheet.visits[0].comparisonMs, null)
  assert.equal(sheet.visits[0].oneChange, false)
})
test('interrupted slots, out-of-order rows and competing writes cannot silently discard a visit', async (t) => {
  const dir = mkdtempSync('./.observer-')
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const file = dir + '/study.json'
  const first = openStudy(file, build)
  const second = openStudy(file, build)
  await assert.rejects(observe(first.sheet, session('ydkl\r', first.save)), /Expected/)
  assert.equal(statSync(file).mode & 0o777, 0o600)
  assert.throws(() => nextSlot(openStudy(file, build).sheet, build), /slot 1/)
  assert.throws(() => second.save(second.sheet), /changed/)
  const gap = worksheet(build)
  gap.visits[1].firstVisit = true
  assert.throws(() => nextSlot(gap, build), /earlier/)
  writeFileSync(file, 'PRIVATE')
  assert.throws(() => openStudy(file, build), /Unreadable worksheet/)
})
