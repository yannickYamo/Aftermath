import { test } from 'node:test'
import assert from 'node:assert/strict'
import { localModel } from '../experiments/long-local.js'
import { runModel } from '../frontend/run-physics.js'
import { DEFAULT_ROUTE, trainFleet, validateMission } from '../frontend/warehouse.js'
import { warehouseTrial } from '../frontend/warehouse-physics.js'
import {
  defaults,
  sameHazards,
  canonicalHazards,
  hazardChanges
} from '../frontend/warehouse-hazards.js'
import { withDetail } from '../frontend/warehouse-detail.js'
import clean from '../reports/warehouse.json' with { type: 'json' }
import detail from '../reports/warehouse-detail.json' with { type: 'json' }

const base = { route: DEFAULT_ROUTE, policy: clean.policy, seed: 1601, detailed: true }
const slip = { ...defaults('slip'), friction: 0.55 }
const push = { ...defaults('push'), forceN: 1.5, fromDeg: 270 }
const sticky = { ...defaults('sticky'), adhesionN: 0.5 }
const delay = { ...defaults('delay'), sensor: 'gyro', lagTicks: 4 }

test('path drafts detach locations, validate controls and distinguish a parameter edit from a program', () => {
  const point = [0.29, 0.16]
  const draft = [{ ...sticky, position: point }, push, slip, delay]
  validateMission({ ...base, hazards: draft })
  const copied = canonicalHazards(draft)
  point[0] = 0.7
  assert.deepEqual(copied[0].position, [0.29, 0.16])
  assert.ok(sameHazards([...copied].reverse(), copied))
  assert.equal(hazardChanges([push, sticky], [sticky, defaults('push')]).length, 2)
  assert.equal(hazardChanges([delay], [{ ...delay, sensor: 'position' }])[0].field, 'sensor')
  for (const hazards of [
    draft,
    [push, push],
    [{ ...push, fromDeg: 360 }],
    [{ ...push, at: 140 }],
    [{ ...delay, sensor: 'tracker' }],
    [{ ...delay, lagTicks: 9 }],
    [{ ...slip, friction: 0.54 }],
    [{ ...sticky, adhesionN: 2.1 }],
    [{ ...push, forceN: NaN }],
    [{ ...sticky, position: [0, 0.3] }]
  ]) {
    assert.throws(() => validateMission({ ...base, hazards }))
  }
})

test('offline route samples bind to the original trial and simulation tick', () => {
  const report = withDetail(clean, detail)
  const frame = report.after[0].frames[30]
  assert.equal(frame.xpos.length, 48)
  assert.equal(frame.xquat.length, 64)
  assert.equal(frame.qpos.length, 35)
  assert.equal(frame.sensors.obs.length, 61)
  assert.ok(Math.abs(frame.sensors.obs[2] - frame.sensors.gyro) < 1e-5)
  assert.ok(Math.abs(frame.qpos[0] - frame.x) < 1e-5)
  assert.equal(clean.after[0].frames[30].xpos, undefined)
  assert.throws(() => withDetail(clean, [...detail].reverse()), /mismatch/)
  const changed = structuredClone(clean)
  changed.epochs[0].trials[0].frames[1].tick++
  assert.throws(() => withDetail(changed, detail), /tick mismatch/)
})

// Independent geometric check of every command entering the real network.
// Project the waypoint vector onto the estimated body axes. Physical pose
// enters only the final docking check, never the expected steering policy.
function checkRoute(history, result) {
  const { policy, frames, tick } = result
  let heading = 0,
    target = 1,
    speed = 0.2,
    yaw = 0
  const final = DEFAULT_ROUTE.length - 1
  for (const row of history) {
    assert.equal(!!row.tags, row.tick % 2 === 0)
    if (row.tags && row.tick >= 50) {
      const [a, b, c, d] = row.tags
      const x = (a + c) * 0.001,
        y = (b + d) * 0.001
      const bearing = (u, v) =>
        Math.atan2(
          v * Math.cos(heading) - u * Math.sin(heading),
          u * Math.cos(heading) + v * Math.sin(heading)
        )
      heading += 0.28 * bearing(c - a, d - b)
      const range = () => Math.hypot(DEFAULT_ROUTE[target][0] - x, DEFAULT_ROUTE[target][1] - y)
      while (target < final && range() <= 0.1) target++
      const dx = DEFAULT_ROUTE[target][0] - x,
        dy = DEFAULT_ROUTE[target][1] - y
      const along = dx * Math.cos(heading) + dy * Math.sin(heading)
      const stop = target === final && range() < 0.08
      speed = stop ? 0 : policy.speed * Math.max(0.25, along / range())
      yaw = stop ? 0 : Math.max(-1.2, Math.min(1.2, policy.gain * bearing(dx, dy)))
    }
    assert.ok(Math.abs(speed - row.obs[48]) < 1e-7)
    assert.ok(Math.abs(yaw - row.obs[50]) < 1e-7)
  }
  assert.equal(result.outcome, 'Docked')
  assert.equal(result.reward, 100 - tick / 25)
  const dwell = history.slice(-25)
  assert.ok(dwell.every((row) => row.obs[48] === 0))
  const [x0, y0] = dwell[0].qpos
  for (const {
    qpos: [x, y]
  } of [...dwell, frames.at(-1)]) {
    assert.ok(Math.hypot(x - 0.88, y) <= 0.1)
    assert.ok(Math.hypot(x - x0, y - y0) <= 0.02)
  }
}

test('four hazards reach the real deck, including selective delay and a spatial trigger', async () => {
  const { mj, files, infer } = await localModel()
  const model = await runModel(mj, files, infer)
  const history = []
  const observed = {
    ...model,
    advance(row, event, command) {
      history.push(row)
      return model.advance(row, event, command)
    }
  }
  const hazards = [push, sticky, slip, { ...delay, position: DEFAULT_ROUTE[1] }]
  const result = await warehouseTrial(observed, { ...base, hazards })
  const [pulse, , , lag] = result.hazards
  assert.ok(result.effective)
  assert.notEqual(lag.at, pulse.at)
  assert.ok(Math.hypot(lag.hit[0] - 0.29, lag.hit[1] - 0.16) <= 0.07)
  assert.deepEqual(history[pulse.at].forceXY, [0, -1.5])
  assert.equal(history.filter((row) => row.force > 0).length, 5)
  assert.ok(history.some((r) => r.contacts.some((c) => c[2] === slip.friction && c[3] > 0)))
  const start = history[lag.at]
  assert.deepEqual(start.obs.slice(0, 3), history[lag.at - 4].sensed.slice(0, 3).map(Math.fround))
  assert.deepEqual(start.obs.slice(3, 34), start.sensed.slice(3).map(Math.fround))
  const frame = result.frames.find((f) => f.tick === lag.at)
  assert.equal(frame.sensors.sensor, 'gyro')
  assert.equal(frame.sensors.lag, 4)
  assert.deepEqual(frame.sensors.obs, start.obs)
  assert.deepEqual(frame.xquat, start.xquat)
  const repeat = await warehouseTrial(model, { ...base, hazards })
  assert.deepEqual(repeat, result)
  history.length = 0
  const reset = await warehouseTrial(observed, { ...base, hazards: [] })
  assert.equal(reset.hash, clean.after[0].hash)
  checkRoute(history, reset)
})

test('paired route stress tests withhold multi-change attribution but permit a single change on a shared tape', async () => {
  const { mj, files, infer } = await localModel()
  const model = await runModel(mj, files, infer)
  const run = (request) => warehouseTrial(model, request)
  const hazards = [sticky, push]
  const combined = await trainFleet({ ...base, run, hazards, trainedHazards: [] })
  assert.equal(combined.program, true)
  assert.equal(combined.verified, false)
  assert.ok(combined.after.every((t) => t.repeat === t.hash && t.effective))
  const boost = { ...push, forceN: 2 }
  const one = await trainFleet({ ...base, run, hazards: [sticky, boost], trainedHazards: hazards })
  assert.equal(one.program, false)
  assert.equal(one.verified, true)
  for (const [i, t] of one.before.entries()) {
    assert.equal(t.hash, combined.after[i].hash)
    assert.equal(t.eventPrefix, one.after[i].eventPrefix)
    assert.notEqual(t.hash, one.after[i].hash)
  }
})
