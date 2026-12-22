import { contrast } from '../frontend/contrast.js'
import { responseSteps } from '../frontend/loop-strip.js'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { END, HOME } from '../frontend/contract.js'
import { responseEvidence, responseSummary } from '../frontend/response.js'
import { responsePlots, drawing, sensorTimes } from '../frontend/telemetry.js'
import { graphFile } from '../frontend/graph-file.js'
import reports from '../reports/responses.json' with { type: 'json' }

// Channel selection and display unit fixtures only. Physical agreement with
// regenerated episodes is covered by archive.mjs and response_reference.py.
function fixture() {
  const rows = Array.from({ length: END + 1 }, (_, tick) => ({
    tick,
    lag: 0,
    qpos: Array(35).fill(0),
    obs: Array(61).fill(0),
    sensed: Array(34).fill(0),
    ...(tick === END
      ? {}
      : { action: Array(14).fill(0), ctrl: Array.from({ length: 4 }, () => [...HOME]).flat() })
  }))
  const original = {
    scenario: 'delay',
    identity: { at: 100, lagTicks: 8, lagSteps: 4, decimation: 4 },
    traceHash: 'a'.repeat(64),
    rows
  }
  const alternative = { ...structuredClone(original), scenario: 'clean', traceHash: 'b'.repeat(64) }
  rows[92].sensed[0] = alternative.rows[92].sensed[0] = 0.25
  rows[100].lag = 8
  rows[100].obs[0] = 0.25
  rows[100].obs[1] = -0.25
  rows[100].obs[20] = 9
  rows[100].action[3] = 0.5
  rows[100].action[4] = -0.5
  for (let i = 0; i < 4; i++) {
    rows[101].ctrl[14 * i + 3] = Math.fround(HOME[3] + 0.5)
    rows[101].ctrl[14 * i + 4] = Math.fround(HOME[4] - 0.5)
  }
  rows[102].sensed[1] = 1
  rows[102].qpos[13] = 0.05
  return { original, control: structuredClone(original), alternative, first: 102 }
}

test('response order comes from paired samples and preserves ties within each unit', () => {
  const context = fixture()
  const r = responseEvidence(context)
  assert.equal(r.axis, 0)
  assert.equal(r.joint, 'left_knee')
  assert.deepEqual(
    [r.at, r.sensed, r.input, r.action, r.target, r.motion],
    [100, 102, 100, 100, 101, 102]
  )
  assert.deepEqual(r.sourceTicks, [92, 100])
  assert.deepEqual(r.offset, [0.5, 0])
  assert.deepEqual(r.applied, [Math.fround(HOME[3] + 0.5), HOME[3]])
  assert.equal(sensorTimes(context, 100), '1.84 s / 2.00 s')
  assert.match(responseSummary(r).samples, /160 ms/)
  assert.match(responseSummary({ ...r, motion: r.target }).order, /same sample/)
})

test('missing channel differences stay unknown and inconsistent queue evidence fails closed', () => {
  const a = fixture()
  a.original.rows[100].obs[0] = a.original.rows[100].obs[1] = 0
  assert.equal(responseEvidence(a), null)
  const b = fixture()
  b.original.rows[101].ctrl[3] += 1
  assert.throws(() => responseEvidence(b), /queues/)
  const c = fixture()
  c.original.rows[92].sensed[0] = 0.2
  assert.throws(() => responseEvidence(c), /queues/)
  const d = fixture()
  d.original.rows[100].action[2] = NaN
  assert.throws(() => responseEvidence(d), /Invalid response/)
  assert.throws(() => responseEvidence({ ...fixture(), control: null }), /matched/)
  const e = fixture()
  e.original.rows[100].action.fill(0)
  assert.equal(responseEvidence(e), null)
})

test('step plots align to the shared cursor, never invent a terminal command and use the driven hinge', () => {
  const context = fixture()
  const panels = responsePlots(context, responseEvidence(context))
  assert.equal(panels.length, 4)
  for (const p of panels) {
    assert.equal(p.start, 90)
    assert.equal(p.end, 140)
    assert.equal(p.lines[0].length, END)
  }
  assert.deepEqual(panels[2].ticks, panels[3].ticks)
  assert.equal(panels[3].lines[0][102], (0.05 * 180) / Math.PI)
  const { markup, x, y } = drawing(panels[1], 400)
  assert.ok(markup.includes(x(100) + ',' + y(0) + ' ' + x(100) + ',' + y((0.5 * 180) / Math.PI)))
  const xml = graphFile({ context, tick: 100, data: panels[0] }, 'response')
  assert.equal(xml.match(/class="cursor"/g).length, 4)
  assert.match(xml, /Sensor times · 1.84 s \/ 2.00 s/)
  assert.doesNotMatch(xml, /NaN|undefined|Infinity|<script/)
  assert.throws(() => graphFile({ context, tick: 300, data: panels[0] }, 'response'), /outside/)
})

test('motor-first and motion-first are descriptive counts on the actual schedule', () => {
  const entries = Object.entries(reports)
  const delayed = entries.filter(([name]) => name.startsWith('delay'))
  const external = entries.filter(([name]) => !name.startsWith('delay'))
  assert.equal(delayed.length, 4)
  assert.equal(external.length, 10)
  assert.equal(reports.recovery.motion, 167)
  assert.equal(reports.recovery.target, 168)
  for (const [, r] of delayed)
    assert.match(responseSummary(r).order, /motor target changed 20 ms before motion/)
  for (const [, r] of external)
    assert.match(responseSummary(r).order, /Motion changed 20 ms before the motor target/)
})

test('comparison captions describe the chosen setting and distinguish one or two pushes', () => {
  assert.equal(contrast('delay', { lagTicks: 6 }).pair, '120 ms lag vs current readings')
  assert.equal(contrast('push', { forceN: 4 }).pair, '4 N push vs no push')
  assert.equal(contrast('push', { forceN: 4 }, true).pair, 'Two 4 N pushes vs no pushes')
  assert.throws(() => contrast('combined', {}), /one change/)
})

test('first response follows the queued request through to the measured driven hinge', () => {
  const pair = fixture()
  const r = responseEvidence(pair)
  const steps = responseSteps(pair, r)
  assert.deepEqual(steps, [
    [100, 'Gyro X · turn rate', ['14.3°/s', '0.0°/s']],
    [100, 'Controller request', ['28.4°', '-0.3°']],
    [101, 'Motor target', ['28.4°', '-0.3°']],
    [102, 'Joint angle', ['2.9°', '0.0°']]
  ])
  pair.original.rows[102].qpos[13] = NaN
  assert.throws(() => responseSteps(pair, r), /Missing response angle/)
})
