import { motorFrame, motorMap, motorFigure } from '../frontend/motor-map.js'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import assets from '../backend/assets.lock.json' with { type: 'json' }
import { localModel } from '../experiments/long-local.js'
import { compilerFiles } from '../frontend/worker-model.js'
import { servoWindow } from '../frontend/feedback-servo.js'
import { servoDrive, stops, limit, gain, supportedServo } from '../frontend/servo.js'
import { HOME } from '../frontend/contract.js'
import { feedbackChart, feedbackSample, feedbackWindow, servoPoint } from '../frontend/feedback.js'

// Deterministic unit fixture for the 14-channel addressing and command queue.
// The application walkthrough exercises the same view against MuJoCo traces.
function fixture(end) {
  const rows = Array.from({ length: end + 1 }, (_, tick) => {
    const qpos = Array(35).fill(999)
    const sensed = Array(34).fill(0)
    const action = Array(14).fill(0)
    const obs = Array(61).fill(0)
    const ctrl = Array(56).fill(0)
    return { tick, qpos, sensed, obs, action, ctrl, lag: 0 }
  })
  for (const row of rows) {
    const { tick, action, ctrl, qpos, sensed, obs } = row
    row.lag = tick >= 100 && tick !== end ? 8 : 0
    for (let k = 0; k < 14; k++) {
      qpos[7 + 2 * k] = HOME[k] + tick / 1000 + 0.01 * k
      sensed[6 + k] = Math.fround(qpos[7 + 2 * k]) - HOME[k]
      obs[6 + k] = Math.fround(rows[tick - row.lag].sensed[6 + k])
      action[k] = Math.fround(tick / 1000 + 0.02 * k)
      const applied = tick ? Math.fround(HOME[k] + rows[tick - 1].action[k]) : HOME[k]
      for (let sub = 0; sub < 4; sub++) ctrl[14 * sub + k] = applied
    }
  }
  delete rows[end].action
  delete rows[end].ctrl
  return { rows, scenario: 'delay', identity: { at: 100, lagSteps: 4, decimation: 4 } }
}

test('feedback keeps delayed input, new request, queued target and driven angle distinct', () => {
  const record = fixture(300)
  for (const [joint, k] of [
    ['left_knee', 3],
    ['right_hip_roll', 10],
    ['right_ankle', 13]
  ]) {
    const sample = (tick) => feedbackSample(record, tick, joint)
    assert.equal(sample(0).applied, HOME[k])
    assert.equal(sample(100).source, 92)
    assert.equal(sample(100).observed, sample(92).observed)
    assert.ok(Math.abs(sample(100).actual - sample(100).observed - 0.008) < 1e-6)
    assert.equal(sample(100).requested, sample(101).applied)
    assert.equal(sample(100).applied, sample(99).requested)
    assert.notEqual(sample(100).requested, sample(100).applied)
  }
})

test('the target holds until the last pose without fabricating a final decision', () => {
  for (const last of [300, 600]) {
    const record = fixture(last)
    const { samples, path, markup } = feedbackChart(record, 'left_ankle', 390)
    assert.equal(samples.length, last + 1)
    assert.deepEqual(samples[last], {
      source: null,
      observed: null,
      requested: null,
      applied: null,
      actual: record.rows[last].qpos[15]
    })
    assert.equal(path.match(/H/g).length, last)
    assert.ok(path.endsWith('H376'))
    assert.doesNotMatch(markup + path, /NaN|undefined|Infinity/)
  }
})

test('rejects unsupported joints and contradictory queue samples', () => {
  const record = fixture(300)
  const sample = () => feedbackSample(record, 100, 'left_knee')
  assert.throws(() => feedbackSample(record, 10, 'unmeasured'))
  assert.throws(() => feedbackSample(record, 301, 'left_knee'))
  record.rows[100].obs[9] += 1
  assert.throws(sample, /queue/)
  record.rows[100].obs[9] = Math.fround(record.rows[92].sensed[9])
  record.rows[100].ctrl[3 + 2 * 14] += 1
  assert.throws(sample, /queue/)
})

function sweepFixture() {
  const pairs = new Map()
  const rows = [40, 80, 120, 160].map((ms, index) => {
    const key = 'delay-' + index
    const original = fixture(300)
    const alternative = fixture(300)
    const hash = 'a'.repeat(63) + index
    const baseHash = 'b'.repeat(63) + index
    original.traceHash = hash
    alternative.traceHash = baseHash
    // Change a request, propagate to all four substeps and move the
    // driven hinge the following step. Leave the passive hinge untouched.
    const joint = 13
    original.rows[100].action[joint] += 0.1 * (index + 1)
    const applied = Math.fround(HOME[joint] + original.rows[100].action[joint])
    for (let i = 0; i < 4; i++) original.rows[101].ctrl[joint + i * 14] = applied
    original.rows[102].qpos[7 + 2 * joint] += 0.01
    pairs.set(key, { original, control: { traceHash: hash }, alternative })
    return {
      key,
      hash,
      controlHash: hash,
      baseHash,
      text: ms + ' ms',
      source: 'recorded',
      scenario: 'delay',
      onsetS: 2,
      durationS: 6
    }
  })
  return { rows, pairs }
}

test('motor differences preserve sign, step order and scale across the four paired walks', () => {
  const map = motorMap(sweepFixture())
  assert.equal(map.initial, 1)
  const request = motorFrame(map, 0, 'requested')
  const target = motorFrame(map, 1, 'applied')
  assert.equal(request.cells.length, 56)
  assert.equal(target.largest.joint, 'right_ankle')
  assert.equal(target.largest.setting, '160 ms')
  assert.equal(target.largest.text, '+22.9')
  assert.equal(target.largest.size, request.largest.size)
  assert.equal(motorFrame(map, 1, 'actual').largest.value, 0)
  assert.equal(motorFrame(map, 2, 'actual').largest.text, '+0.6')
  for (const frame of map.frames)
    for (const cell of frame.cells)
      for (const v of Object.values(cell.changes)) assert.ok(Math.abs(v) <= map.limit)
  const chart = motorFigure(map, 1, 'applied')
  assert.ok(chart.includes('2.02 s') && chart.includes('+22.9'))
  assert.doesNotMatch(chart, /NaN|Infinity|undefined|<script/)
  for (const { hash, baseHash } of map.rows)
    assert.ok(chart.includes(hash) && chart.includes(baseHash))
  assert.throws(() => motorFrame(map, 6, 'actual'))
  assert.throws(() => motorFrame(map, 0, 'torque'))
})
test('a mismatched walk, null, actuator queue or onset blocks the motor comparison', () => {
  for (const corrupt of [
    (pair) => (pair.alternative.traceHash = 'different'),
    (pair) => (pair.control.traceHash = 'different'),
    (pair) => pair.original.rows[101].ctrl[42]++,
    (pair) => pair.original.identity.at++
  ]) {
    const sweep = sweepFixture()
    corrupt(sweep.pairs.get('delay-2'))
    assert.throws(() => motorMap(sweep))
  }
})

test('focus ends at the first sustained fall, ignoring transient tilt and later impacts', () => {
  const record = fixture(300)
  for (const row of record.rows) row.tilt = row.tick >= 120 && row.tick < 124 ? 1.5 : 0
  assert.deepEqual(feedbackWindow(record, 100), { from: 90, to: 150, at: 100, throughFall: false })
  record.identity.secondAt = 200
  for (const row of record.rows.slice(264)) row.tilt = 1.6
  const focus = feedbackWindow(record, 264)
  assert.deepEqual(focus, { from: 190, to: 264, at: 200, throughFall: true })
  record.scenario = 'push'
  assert.match(feedbackChart(record, 'left_ankle', 390, focus.from, focus.to).markup, /Push 2/)
  record.scenario = 'clean'
  assert.equal(feedbackWindow(record, 200), null)
})

test('servo reconstruction follows the physical hinge with delayed observations and stops at the final pose', () => {
  const record = fixture(300)
  assert.equal(servoPoint(record, 100, 3), null)
  Object.assign(record.identity, { assets: assets.sha256, dt: 0.005 })
  const current = record.rows[100]
  const point = servoPoint(record, 100, 3)
  assert.ok(Math.abs(point.movement - 0.001) < 1e-12)
  assert.equal(point.error, current.ctrl[3] - current.qpos[13])
  assert.equal(point.torque, 0.55 * point.error)
  assert.notEqual(point.error, current.ctrl[3] - feedbackSample(record, 100, 'left_knee').observed)
  assert.equal(servoPoint(record, 300, 3), null)
})

test('a large queued request is checked before the command limit is applied', () => {
  const record = fixture(6)
  Object.assign(record.identity, { assets: assets.sha256, dt: 0.005 })
  record.rows[0].action[0] = 12
  for (let sub = 0; sub < 4; sub++) record.rows[1].ctrl[14 * sub] = 12
  assert.equal(feedbackSample(record, 0, 'left_hip_yaw').requested, 12)
  assert.equal(feedbackSample(record, 1, 'left_hip_yaw').applied, 10)
  record.rows[1].ctrl[0] = 10
  assert.throws(() => feedbackSample(record, 1, 'left_hip_yaw'), /queue/)
})

test('the servo chart counts sampled caps and picks the first peak demand in its visible window', () => {
  const record = fixture(6)
  assert.equal(servoWindow(record, 0, 1, 6), null)
  assert.equal(supportedServo({ assets: assets.sha256, dt: 0.01 }), false)
  Object.assign(record.identity, { assets: assets.sha256, dt: 0.005 })
  for (const [i, command] of [10, 2, 4, -4, 1, 7].entries()) {
    record.rows[i].ctrl[0] = command
    record.rows[i].qpos[7] = 0
  }
  const view = servoWindow(record, 0, 1, 4)
  assert.equal(view.peak, 2)
  assert.equal(view.capped, 3)
  assert.equal(view.points.length, 4)
  assert.ok(view.extent > (4 * 180) / Math.PI)
  const last = servoWindow(record, 0, 1, 6)
  assert.equal(last.points.length, 5)
  assert.equal(last.peak, 5)
  assert.equal(servoWindow(record, 0, 6, 6), null)
  assert.equal(servoDrive(-20, 1).target, -10)
  assert.throws(() => servoDrive(Infinity, 0), /motor state/)
})

// A soft stop constrains motion in the solver. It must never be mistaken
// for a control clamp when reading the model or marking the servo curve.
// Compare to the engine itself, including both signs of saturation. This
// fails if a model update changes the gain, velocity term or transmission.
test('all 14 first-substep servo torques match MuJoCo actuator forces', async () => {
  const { mj, files } = await localModel()
  const physical = await compilerFiles(files)
  mj.FS.mkdir('/servo')
  mj.FS.mkdir('/servo/assets')
  for (const [name, data] of physical) mj.FS.writeFile('/servo/' + name, data)
  const model = mj.MjModel.mj_loadXML('/servo/scene_backlash.xml')
  const data = new mj.MjData(model)
  try {
    model.opt.timestep = 0.005
    const identity = { assets: assets.sha256, dt: model.opt.timestep }
    for (let k = 0; k < 14; k++) {
      const driven = model.actuator_trnid[2 * k]
      assert.equal(model.jnt_limited[driven], 1)
      assert.deepEqual(
        [0, 1].map((side) => Math.round((180 * model.jnt_range[2 * driven + side]) / Math.PI)),
        stops[k]
      )
      assert.equal(model.actuator_gainprm[10 * k], gain)
      for (const [side, sign] of [-1, 1].entries()) {
        assert.equal(model.actuator_forcerange[2 * k + side], sign * limit)
        assert.equal(model.actuator_ctrlrange[2 * k + side], sign * 10)
      }
    }
    for (const delta of [-12, -0.45, 0, 0.22, 12]) {
      mj.mj_resetData(model, data)
      for (let k = 0; k < 14; k++) {
        data.qpos[7 + 2 * k] = HOME[k]
        data.qvel[6 + 2 * k] = k * 0.25
        data.ctrl[k] = HOME[k] + delta
      }
      mj.mj_forward(model, data)
      const rows = [{ qpos: [...data.qpos], ctrl: [...data.ctrl] }]
      const force = [...data.actuator_force]
      mj.mj_step(model, data)
      rows.push({ qpos: [...data.qpos] })
      for (let k = 0; k < 14; k++) {
        const point = servoPoint({ identity, rows }, 0, k)
        assert.ok(Math.abs(force[k] - point.torque) < 1e-12)
        assert.equal(point.limited, Math.abs(delta) > 1)
        assert.ok(Math.abs(point.target) <= 10)
      }
    }
  } finally {
    data.delete()
    model.delete()
  }
})
