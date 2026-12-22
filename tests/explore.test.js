import assert from 'node:assert/strict'
import test from 'node:test'
import { explainWalk, decisiveMoment } from '../frontend/explore.js'
import { plotData } from '../frontend/telemetry.js'

// Presentation fixtures only. Every sample has the same index in both walks.
function record(tilts, x, y = 0) {
  const rows = tilts.map((tilt, tick) => ({
    tick,
    tilt,
    qpos: tick ? [x, y] : [0, 0],
    obs: { 48: 0.2 }
  }))
  return { scenario: 'push', identity: { at: 1 }, rows }
}

function guide(context, signal, tick = 1) {
  return explainWalk(context, { data: plotData(context, signal, false), tick })
}

test('one yellow trace distinguishes a short wobble from five consecutive fall samples', () => {
  const original = record([0, 1.2, 1.2, 1.2, 1.2, 0], 0.45)
  const walk = guide({ original }, 'tilt')
  assert.equal(walk.title, 'Walk completed')
  assert.equal(walk.lines.length, 1)
  assert.equal(walk.lines[0].color, 'Yellow · solid')
  assert.equal(walk.lines[0].value, '68.8°')
  original.rows.at(-1).tilt = 1.2
  assert.equal(guide({ original }, 'tilt').title, 'Fell at 0.02 s')
})

test('gap uses synchronized samples and earliest tie, independent of cursor position', () => {
  const original = record([0, 0.3, 1, 0, 1], 0.3)
  const alternative = record([0, 0.3, 0, 1, 0], 0.6)
  const walk = guide({ original, alternative }, 'tilt')
  assert.equal(walk.title, 'Only the replay completed')
  assert.equal(walk.jump.tick, 2)
  assert.match(walk.jump.text, /57.3° at 0.04 s/)
  assert.equal(walk.lines[0].color, 'Blue-green · dashed')
  assert.equal(walk.lines[1].color, 'Yellow · solid')
  assert.equal(walk.lines[0].value, walk.lines[1].value)
  assert.equal(guide({ original, alternative }, 'side').jump, null)
})

test('swapping the selected controller preserves colors, terminal request and outcome margins', () => {
  const base = record([0, 0, 0], 0.6)
  const candidate = record([0, 0, 0], 0.5, -0.20014)
  candidate.rows[1].obs[48] = 0.07
  const pair = { base, candidate }
  for (const original of [base, candidate]) {
    const walk = guide({ original, pair }, 'speed', 2)
    assert.equal(walk.title, 'Only Current completed')
    assert.deepEqual(
      walk.lines.map((l) => l.value),
      ['20.0 cm/s', '7.0 cm/s']
    )
    assert.deepEqual(
      walk.lines.map((l) => l.visible),
      [original === base, original === candidate]
    )
    assert.match(walk.lines[1].result, /20.014 cm off center/)
    assert.equal(walk.jump.tick, 1)
  }
})

test('compound explanation identifies exactly which input is retained', () => {
  const original = record([0, 0, 0], 0.2)
  original.scenario = 'compound'
  original.identity.input = { events: [{ kind: 'slip' }, { kind: 'platform' }], remove: 'slip' }
  const solo = guide({ original }, 'travel')
  assert.equal(solo.lines[0].label, 'Slick floor + Moving platform')
  assert.match(solo.question, /keeping the platform motion/)
  const alternative = record([0, 0, 0], 0.4)
  assert.match(guide({ original, alternative }, 'travel').question, /removes only the loss of grip/)
})

test('outcome jump follows the failed constraint even when the biggest graph gap is elsewhere', () => {
  const clean = record([0, 0, 0, 0, 0, 0], 0.7)
  const point = (original) => decisiveMoment([{ record: original }, { record: clean }])
  assert.equal(point(record([0, 0.6, 0, 0, 0, 0], 0.8, 0.21)).key, 'side')
  assert.equal(point(record([0, 0.7, 0, 0, 0, 0], 0.41)).key, 'travel')
  const fall = point(record([0, 1.4, 1.4, 1.4, 1.4, 1.4], 0.12))
  assert.equal(fall.key, 'tilt')
  assert.equal(fall.tick, 1)
})

test('multi-condition exploration names every retained input and the chosen comparison', () => {
  const original = record([0, 0.2, 0.4], 0.3)
  original.scenario = 'compound'
  original.identity.secondAt = 400
  const kinds = ['push', 'sticky', 'slip', 'delay', 'platform']
  original.identity.input = { events: kinds.map((kind) => ({ kind })), remove: 'delay' }
  const alternative = record([0, 0.2, 0.25], 0.6)
  const walk = guide({ original, alternative }, 'travel')
  assert.deepEqual(
    walk.lines.map((line) => line.label),
    ['5 conditions', 'No lag']
  )
  assert.match(
    walk.question,
    /both pushes, the foot adhesion, the loss of grip, and the platform motion/
  )
  assert.match(walk.question, /removes only the added sensor lag/)
  assert.equal(walk.title, 'Only the replay completed')
})
