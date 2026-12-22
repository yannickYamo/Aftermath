import test from 'node:test'
import assert from 'node:assert/strict'
import { centimetres, lastExit, matchedPair, finalZero } from '../frontend/paired.js'
import { regressions } from '../frontend/studies.js'
import { groundTrail } from '../frontend/scene.js'
import { HZ, END } from '../frontend/contract.js'

test('the exit marker begins the last out-of-band stretch, including equality', () => {
  const rows = (...ys) => ys.map((y, tick) => ({ tick, qpos: [0, y] }))
  assert.equal(lastExit(rows(0, 0.25, -0.05, -0.2, -0.24)), 3)
  assert.equal(lastExit(rows(0, 0.25, -0.05)), null)
  assert.equal(lastExit(rows(-0.2)), 0)
  assert.equal(centimetres(0.2001352661), '20.014')
  assert.equal(centimetres(0.1998647339), '19.986')
})

test('paired summaries require both locked digests and matching endpoints', () => {
  const first = regressions[0]
  function example(r) {
    return {
      scenario: r.scenario,
      identity: { at: r.at },
      traceHash: r.traceHash,
      rows: [
        { tilt: 0, qpos: [0, 0] },
        { tilt: 0, qpos: [r.x, r.y] }
      ]
    }
  }
  const a = example(first.base),
    b = example(first.candidate)
  const pair = matchedPair(first.index, a, b)
  assert.equal(pair.number, 1)
  assert.ok(pair.scale > Math.abs(first.candidate.y))
  assert.throws(() => matchedPair(first.index, b, a), /locked study/)
  assert.throws(() => matchedPair(first.index, a, { ...b, traceHash: 'unmatched' }), /locked study/)
  a.rows.at(-1).qpos[1] += 0.01
  assert.throws(() => matchedPair(first.index, a, b), /locked study/)
  assert.throws(() => matchedPair(-1, a, b), /Missing/)
})

test('floor trails seek by tick, stay behind the cursor and clear on reset', () => {
  const record = {
    rows: Array.from({ length: END + 1 }, (_, tick) => ({ tick, qpos: [tick / 100, -tick / 200] }))
  }
  const trail = groundTrail(true)
  const [line, ring] = trail.group.children
  trail.seek(record, 96, 101)
  assert.equal(trail.group.visible, false)
  trail.seek(record, 200, 101)
  assert.equal(trail.group.visible, true)
  assert.deepEqual(line.geometry.drawRange, { start: 200 - HZ, count: HZ + 1 })
  assert.equal(ring.position.x, 2)
  assert.equal(ring.position.z, 1)
  trail.seek(record, 103, 101)
  assert.deepEqual(line.geometry.drawRange, { start: 101, count: 3 })
  assert.equal(ring.position.x, Math.fround(1.03))
  trail.seek(record, 90, 101)
  assert.equal(trail.group.visible, false)
  trail.seek(undefined, undefined, undefined)
  assert.equal(trail.group.visible, false)
  const other = structuredClone(record)
  other.rows[103].qpos[0] = 0.5
  trail.seek(other, 103, 101)
  assert.equal(ring.position.x, 0.5)
})

test('only an uninterrupted zero request through the last control interval qualifies', () => {
  const rows = Array.from({ length: END + 1 }, () => ({ obs: { 48: 0.2 } }))
  rows[END].obs[48] = 0
  rows[97].obs[48] = 0
  assert.equal(finalZero(rows), null)
  rows[END].obs[48] = 0.2
  rows[END - 1].obs[48] = 0
  rows[END - 2].obs[48] = 0
  assert.equal(finalZero(rows), END - 2)
})
