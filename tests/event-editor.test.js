import assert from 'node:assert/strict'
import { test } from 'node:test'
import { draftFor, eventRequest, shiftStart } from '../frontend/event-editor.js'
import { compoundInput, verifyCompoundPair } from '../frontend/compound.js'
import { serializeIncident, replayIncident } from '../frontend/incident-core.js'
import { incidentRunner } from '../experiments/incident-check.js'

test('dragging uses the measured plot, 20 ms resolution and bounded schedule', () => {
  assert.equal(shiftStart(100, 90, 900, 600), 160)
  assert.equal(shiftStart(100, 90, 900, 50), 105)
  assert.equal(shiftStart(100, -400, 900, 600), 50)
  assert.equal(shiftStart(100, 500, 900, 600), 200)
  const input = { events: [{ kind: 'push', forceN: 2, seed: 43 }], remove: 'push', horizon: 600 }
  for (const at of [49, 201, '101', NaN, 101.5, null])
    assert.throws(() => compoundInput({ ...input, at }))
  assert.deepEqual(compoundInput({ ...input, at: 100 }), input)
  assert.deepEqual(compoundInput({ ...input, at: 50 }), { ...input, at: 50 })
})

test('small edits preserve the worker contract unless a directed push is requested', () => {
  const original = { identity: { horizon: 600, at: 150 }, scenario: 'push' }
  const draft = draftFor({ original, levelKey: 'push-2' })
  assert.deepEqual(eventRequest(draft), { key: 'push-2', at: 150, length: 600 })
  draft.events[0].fromDeg = 24
  const input = compoundInput(eventRequest(draft).mix)
  assert.equal(input.events[0].fromDeg, 24)
  const copy = draftFor({ original, compound: input })
  copy.events[0].forceN = 5
  assert.equal(input.events[0].forceN, 2)
})

test('edited timing survives a real mixed walk, null control, removal and incident reload', async () => {
  const simulate = incidentRunner()
  const input = {
    events: [
      { kind: 'push', forceN: 2.5, fromDeg: 125 },
      { kind: 'slip', friction: 0.4 }
    ],
    remove: 'push',
    at: 143
  }
  const original = await simulate(null, 'run', { op: 'compound', input })
  const { control, alternative } = await simulate(null, 'run', { op: 'compound-branch', input })
  const first = await verifyCompoundPair(original, control, alternative)
  assert.equal(first, 144)
  assert.equal(original.traceHash, control.traceHash)
  assert.equal(original.identity.secondAt, 443)
  assert.deepEqual(
    original.rows.filter((r) => r.force).map((r) => r.tick),
    [143, 144, 145, 146, 147, 443, 444, 445, 446, 447]
  )
  assert.ok(alternative.rows.every((r) => !r.force))
  for (const arm of [original, control, alternative]) {
    assert.equal(arm.rows.find((r) => r.slick).tick, 143)
  }
  const packet = serializeIncident({ original, control, alternative, first })
  const { context } = await replayIncident(packet, { simulate })
  assert.deepEqual(context.compound, input)
  assert.equal(context.first, first)
})

test('at 525 px the visible third lag retains its own tick when the second label is hidden', async () => {
  const { drawing } = await import('../frontend/telemetry.js')
  const data = {
    start: 0,
    end: 600,
    at: 100,
    first: 102,
    signal: {},
    ticks: [0, 1],
    lines: [Array(601).fill(0)],
    event: 'Lag',
    delayPulses: [{ at: 250 }, { at: 400 }]
  }
  const { markup } = drawing(data, 525)
  assert.doesNotMatch(markup, /Lag 2/)
  assert.match(markup, /Lag 3/)
  const times = [...markup.matchAll(/data-event-tick="(\d+)"/g)].map((match) => Number(match[1]))
  assert.deepEqual(times, [100, 400])
})
