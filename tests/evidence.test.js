import { test } from 'node:test'
import assert from 'node:assert/strict'
import { describe, findings } from '../frontend/evidence.js'
const rows = (tilts) => tilts.map((tilt, tick) => ({ tick, tilt, qpos: [0.1 * tick, 0] }))
test('brief wobble clears and sustained tilt links to onset even after standing up', () => {
  assert.equal(describe(rows([1.3, 1.3, 1.3, 1.3, 0, 0])).fall, null)
  const event = describe(rows([0, 1.3, 1.3, 1.3, 1.3, 1.3, 0]))
  assert.equal(event.fall, 1)
  assert.equal(event.completed, false)
  assert.throws(() => describe(rows([0, NaN])), /tilt/)
})
test('the explanation reflects either direction of outcome and cites measured friction', () => {
  const a = { scenario: 'slip', identity: { at: 1 }, rows: rows([0, 0, 0, 0, 0, 0]) }
  Object.assign(a.rows[2], { slick: true, contacts: [0.2] })
  const b = { rows: rows([0, 1.3, 1.3, 1.3, 1.3, 1.3]) }
  const report = findings(a, b, 3)
  assert.equal(report.title, 'Only the alternative fell')
  assert.deepEqual(
    report.facts.find(([, label]) => label.includes('friction')),
    [2, 'Foot friction 0.20']
  )
})
test('largest gap compares paired ticks and keeps earliest equal maximum', () => {
  const a = { scenario: 'delay', identity: { at: 1, lagTicks: 2 }, rows: rows([0, 1, 2, 1, 0]) }
  const b = { rows: rows([0, 1, 2, 0, 1]) }
  const report = findings(a, b, 3)
  assert.equal(report.before.peak.tick, 2)
  assert.deepEqual(report.gap, { tick: 3, tilt: 1 })
})
test('a walk can meet the distance target yet miss the lateral limit', () => {
  const original = {
    scenario: 'push',
    identity: { at: 1, forceN: 2 },
    rows: rows(Array(6).fill(0))
  }
  const clean = structuredClone(original)
  original.rows.at(-1).qpos[1] = -0.2
  assert.equal(findings(original).title, 'Drifted off course')
  assert.match(findings(original, clean, 2).explanation, /Microduck met the goal only with no push/)
  assert.match(findings(clean, clean, 2).explanation, /Both walks met the goal/)
})

import { investigation, responseTimes } from '../frontend/investigation.js'

test('an early wobble does not trigger the three-sample separation marker', () => {
  const make = (tilts) => ({
    scenario: 'delay',
    rows: rows(tilts).map((r) => ({ ...r, action: [0], ctrl: [0] }))
  })
  const threshold = Math.PI / 36
  const a = make([0, threshold, threshold, 0, threshold, threshold, threshold])
  const b = make(Array(7).fill(0))
  a.rows[1].action[0] = 1
  a.rows[2].ctrl[0] = 1
  assert.deepEqual(responseTimes(a, b), { action: 1, target: 2, tiltGap: 4 })
  assert.deepEqual(responseTimes(b, b), { action: null, target: null, tiltGap: null })
  const report = investigation(a, describe(a.rows), b, describe(b.rows))
  assert.deepEqual(
    report.events.map(([tick]) => tick),
    [1, 2, 4]
  )
  assert.match(report.interpretation, /same task outcome/)
  a.rows[1].tilt = NaN
  assert.throws(() => responseTimes(a, b), /Missing paired tilt/)
})

test('without a comparison the investigator offers a hypothesis only', () => {
  const before = { fall: 200, completed: false }
  const report = investigation({ scenario: 'slip' }, before)
  assert.match(report.interpretation, /may have/)
  assert.match(report.caveat, /might also/)
  assert.deepEqual(report.events, [])
  assert.throws(() => investigation({ scenario: 'combined' }, before), /one disturbance/)
})
