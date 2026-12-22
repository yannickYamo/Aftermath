// Launched by verify_runtime.py only after checking engine and MJCF digests.
// Compare both a full rollout and independent intervals restored from tape.
import { strict as assert } from 'node:assert'
import { readFileSync } from 'node:fs'
import { verify } from '../frontend/comparison.js'
import { floorMonitor, agreement } from '../experiments/contact-check.js'
import { motionMetrics } from '../frontend/motion-metrics.js'
import load from '../.artifacts/mujoco.js'

const read = (path) => JSON.parse(readFileSync(path))
const lock = read('backend/assets.lock.json')
const reference = read('reports/playground.json')
const wasmBinary = readFileSync('.artifacts/mujoco.wasm')
const module = new WebAssembly.Module(wasmBinary)
const mj = await load({ wasmBinary })
const engine = mj.mj_versionString()
assert.equal(engine, '3.5.1')
assert.equal(mj.mj_version(), 3005001)
mj.FS.mkdir('/duck')
mj.FS.mkdir('/duck/assets')
for (const path of Object.keys(lock.sha256)) {
  if (path.startsWith('src/'))
    mj.FS.writeFile('/duck/' + path.split('/microduck/')[1], readFileSync('.artifacts/rl/' + path))
}
const model = mj.MjModel.mj_loadXML('/duck/scene_backlash.xml')
model.opt.timestep = 0.005
const timestepSeconds = model.opt.timestep
const physicsStepsPerInterval = 4
assert.deepEqual([model.nq, model.nv, model.nu, model.na], [35, 34, 14, 0])
const trunk = model.body('trunk_base').id
const geoms = ['floor', 'left_foot_collision', 'right_foot_collision'].map(
  (n) => 3 * model.geom(n).id
)
const normal = geoms.map((i) => model.geom_friction[i])
const data = new mj.MjData(model)
const trials = read('.artifacts/trials.json')

function run(rows, friction, restore, monitor = null) {
  assert.equal(rows.length, 301)
  for (let tick = 0; tick < rows.length - 1; tick++) {
    const row = rows[tick]
    if (restore || tick === 0) {
      mj.mj_resetData(model, data)
      data.time = row.time
      data.qpos.set(row.qpos)
      data.qvel.set(row.qvel)
      data.qacc_warmstart.set(row.warm)
    }
    data.xfrc_applied[6 * trunk + 1] = row.force
    geoms.forEach((index, i) => (model.geom_friction[index] = row.slick ? friction : normal[i]))
    assert.equal(row.ctrl.length, model.nu * physicsStepsPerInterval)
    for (let offset = 0; offset < row.ctrl.length; offset += model.nu) {
      data.ctrl.set(row.ctrl.slice(offset, offset + model.nu))
      mj.mj_step(model, data)
      if (monitor) {
        const pairs = []
        if (data.ncon) {
          const contacts = data.contact
          for (let i = 0; i < data.ncon; i++) {
            const contact = contacts.get(i)
            pairs.push([...contact.geom])
            contact.delete?.()
          }
          contacts.delete?.()
        }
        monitor.observe(pairs)
      }
    }
    mj.mj_forward(model, data)
    const next = rows[tick + 1]
    assert.equal(data.time, next.time)
    for (const [key, field] of [
      ['qpos', 'qpos'],
      ['qvel', 'qvel'],
      ['qacc_warmstart', 'warm']
    ]) {
      assert.ok(
        data[key].every((x, j) => x === next[field][j]),
        key + ' mismatch at tick ' + (tick + 1)
      )
    }
  }
  return rows.length - 1
}
const cases = {}
if (process.argv.includes('--contacts')) {
  const responses = read('reports/responses.json')
  const events = []
  for (const key of ['clean', ...Object.keys(responses)]) {
    const trial = trials[key].original
    await verify(trial)
    assert.equal(
      trial.traceHash,
      key === 'clean' ? reference.clean.traceHash : responses[key].originalHash
    )
    assert.equal(trial.identity.weights, null)
    const monitor = floorMonitor(...geoms.map((i) => i / 3))
    run(trial.rows, trial.identity.friction, false, monitor)
    events.push({
      key,
      traceHash: trial.traceHash,
      fallTick: motionMetrics(trial).fallTick,
      ...monitor.result()
    })
  }
  console.log(
    JSON.stringify(
      {
        engine,
        scope:
          'Episode-level agreement with 20 consecutive non-sole floor contact steps. No human or hardware labels.',
        stepMs: 5,
        tickMs: 20,
        summary: agreement(events),
        events
      },
      null,
      2
    )
  )
} else {
  for (const key of ['clean', 'push', 'slip', 'delay']) {
    const trial = trials[key].original
    await verify(trial)
    assert.equal(trial.scenario, key)
    const expected =
      key === 'clean'
        ? reference.clean.traceHash
        : reference.trials.find((t) => t.key === key).originalHash
    assert.equal(trial.traceHash, expected)
    cases[key] = {
      traceHash: trial.traceHash,
      sequentialMatches: run(trial.rows, trial.identity.friction, false),
      restoredMatches: run(trial.rows, trial.identity.friction, true)
    }
  }
  console.log(
    JSON.stringify({
      engine,
      version: mj.mj_version(),
      matchedFields: ['time', 'qpos', 'qvel', 'qacc_warmstart'],
      physicsStepsPerInterval,
      timestepSeconds,
      imports: WebAssembly.Module.imports(module).length,
      exports: WebAssembly.Module.exports(module).length,
      cases
    })
  )
}
data.delete()
model.delete()
