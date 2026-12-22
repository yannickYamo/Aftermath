import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { startFleet, rehearse, orders } from '../frontend/fleet.js'
import { decisionRecord } from '../frontend/decision-record.js'

const advance = (state) => rehearse(state, 'advance')
const flagged = (svg) => Array.from(svg.matchAll(/data-mission="(\d+)"/g), (m) => Number(m[1]))

test('the handoff in the documentation matches the full study download', () => {
  assert.equal(decisionRecord(startFleet()), readFileSync('docs/release-decision.svg', 'utf8'))
})

test('decision page lists each lost finish, even after only one stopped the rehearsal', () => {
  const state = advance(advance(startFleet()))
  const page = decisionRecord(state)
  assert.match(page, /Keep the current controller/)
  assert.match(page, /41 of 80.*47 of 80/)
  assert.match(page, /13 gains · 7 losses/)
  assert.match(page, /Rolled back · 20 of 80 tested · Mission 08 flagged · Saved walks/)
  assert.deepEqual(flagged(page), [8, 22, 42, 54, 57, 58, 61])
  assert.match(page, /data-mission="08".*1.38 s.*19.4.*22.4/s)
  const nearLimit = page.match(/<g data-mission="58".*?<\/g>/s)[0]
  assert.match(nearLimit, />20\.0<.*>0\.14 mm outside \*</s)
  assert.match(page, /Scores use unrounded values/)
  assert.match(page, /Stop on any lost finish or new fall/)
  assert.equal(page.match(/<svg /g).length, 1)
  assert.doesNotMatch(page, /href=|<script|undefined|NaN|Infinity/)
})

test('all schedules use stable IDs and bind both trace hashes for every flag', () => {
  for (const study of ['moderate', 'followup'])
    for (const order of Object.keys(orders)) {
      const state = startFleet(study, order)
      const page = decisionRecord(state)
      const alerts = state.fleet.missions.filter((m) => m.alert)
      assert.match(page, /No staged test started/)
      assert.deepEqual(
        flagged(page),
        alerts.map((m) => m.number)
      )
      for (const m of alerts) {
        const row = page
          .split('data-mission="' + String(m.number).padStart(2, '0') + '"')[1]
          .split('</g>')[0]
        const cells = Array.from(row.matchAll(/<text [^>]+>(.*?)<\/text>/g), (match) => match[1])
        assert.deepEqual(
          cells.slice(3, 6),
          [Math.abs(m.base.y), Math.abs(m.run.y), m.run.x].map((metres) =>
            (metres * 100).toFixed(1)
          )
        )
        assert.ok(
          page.includes(
            'data-current="' + m.base.traceHash + '" data-update="' + m.run.traceHash + '"'
          )
        )
      }
      if (study === 'followup') {
        assert.match(page, /Separate stress test/)
        assert.match(page, /26 of 60.*14 of 60/)
        assert.equal(alerts.length, 24)
        assert.equal(page.match(/Fell at /g).length, 10)
        assert.equal(page.match(/ \*<\/text>/g).length, 19)
      }
    }
})

test('manual stop preserves the last tested group. Changed values and partial batches cannot print', () => {
  const trial = advance(startFleet())
  const stopped = rehearse(trial, 'withdraw')
  assert.match(decisionRecord(stopped), /Stopped manually · 4 of 80 tested/)
  const modified = structuredClone(trial)
  modified.fleet.missions[7].run.y = 0
  assert.throws(() => decisionRecord(modified), /study/)
  const stage = trial.history.at(-1)
  stage.source = 'verified'
  stage.verifiedAdded = [1, 2, 3]
  assert.throws(() => decisionRecord(trial), /rehearsal/)
  stage.verifiedAdded.push(4)
  assert.match(decisionRecord(trial), /Verified reruns/)
  stage.candidate++
  assert.throws(() => decisionRecord(trial), /rehearsal/)
})
