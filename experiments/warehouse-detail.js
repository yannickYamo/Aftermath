// Replay all 18 recorded example walks, then retain only presentation fields.
// The script checks each full-physics hash and each original sample before
// writing Float32 vectors. Never derive motor poses from the overhead map.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { localModel } from './long-local.js'
import { runModel } from '../frontend/run-physics.js'
import { warehouseTrial } from '../frontend/warehouse-physics.js'
import { poseFields, sensorFields, stride, withDetail } from '../frontend/warehouse-detail.js'
import report from '../reports/warehouse.json' with { type: 'json' }

const { mj, files, infer } = await localModel()
const model = await runModel(mj, files, infer)
const detail = []
const trials = [...report.epochs.flatMap((e) => e.trials), ...report.before, ...report.after]
for (const trial of trials) {
  const { seed, policy, hash } = trial
  const replay = await warehouseTrial(model, {
    route: report.route,
    hazards: [],
    policy,
    seed,
    detailed: true
  })
  assert.equal(replay.hash, hash)
  assert.equal(replay.frames.length, trial.frames.length)
  const bytes = Buffer.alloc(stride * trial.frames.length)
  let offset = 0
  for (const [i, frame] of replay.frames.entries()) {
    const {
      qpos,
      xpos,
      xquat,
      sensors: { obs, action, ctrl, sensor, ...sensors },
      ...rest
    } = frame
    assert.deepEqual(JSON.parse(JSON.stringify({ ...rest, sensors })), trial.frames[i])
    assert.equal(sensor, 'all')
    for (const v of [frame.tick, ...qpos, ...xpos, ...xquat, ...obs, ...action, ...ctrl]) {
      bytes.writeFloatLE(v, offset)
      offset += 4
    }
  }
  assert.equal(offset, bytes.length)
  detail.push({ hash, data: bytes.toString('base64') })
  const restored = withDetail(
    { ...report, epochs: [], before: [], after: [trial] },
    detail.slice(-1)
  ).after[0]
  for (const [i, frame] of restored.frames.entries()) {
    for (const k of Object.keys(poseFields))
      assert.deepEqual(frame[k], replay.frames[i][k].map(Math.fround))
    for (const k of Object.keys(sensorFields))
      assert.deepEqual(frame.sensors[k], replay.frames[i].sensors[k].map(Math.fround))
  }
}
const output = JSON.stringify(detail) + '\n'
if (process.argv.includes('--check')) {
  assert.ok(
    readFileSync('reports/warehouse-detail.json', 'utf8') === output,
    'Route overlay needs review'
  )
  console.log('Verified all 18 example route poses and sensor overlays')
} else process.stdout.write(output)
