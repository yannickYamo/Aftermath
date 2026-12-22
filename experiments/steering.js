// Development probe only. Keep a separate command contract from the fixed
// forward-only release walks. No ground-truth pose reaches the policy.
import { steeringPlot } from './steering-plot.js'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { localModel } from './long-local.js'
import { runModel } from '../frontend/run-physics.js'
import { describe } from '../frontend/evidence.js'
import { HZ, END } from '../frontend/contract.js'

const { mj, files, infer } = await localModel()
const from = 2 * HZ
const until = 4 * HZ
let command, policyInput
const model = await runModel(mj, files, (sensors) => {
  // Upstream unified command begins at 48 with vx, vy, angular velocity.
  const obs = sensors.slice()
  obs[50] = command
  policyInput = Array.from(obs)
  return infer(obs)
})
const { command: defaultVelocity, ...runtime } = model.identity

function trial(rate) {
  model.reset()
  const rows = []
  for (let tick = 0; tick <= END; tick++) {
    const state = model.sample(null)
    // sample() describes the forward-only preprocessor. Save the actual
    // vector delivered to the frozen network separately from physical state.
    const { obs, ...row } = state
    assert.equal(obs[50], 0)
    if (tick < END) {
      command = tick >= from && tick < until ? rate : 0
      model.advance(row, null)
      row.policyInput = policyInput
      assert.equal(policyInput[50], Math.fround(command))
    }
    for (const field of ['qpos', 'qvel', 'sensed', 'ctrl', 'action', 'policyInput'])
      if (row[field]) assert.ok(row[field].every(Number.isFinite))
    rows.push(row)
  }
  return rows
}
const digest = (rows) => createHash('sha256').update(JSON.stringify(rows)).digest('hex')
function heading(row) {
  const [w, x, y, z] = row.qpos.slice(3, 7)
  return (Math.atan2(2 * (w * z + x * y), 1 - 2 * (y * y + z * z)) * 180) / Math.PI
}
const reference = trial(0)
const results = []
const traces = []
for (const yawRate of [0, 0.4, -0.4]) {
  const rows = yawRate === 0 ? reference : trial(yawRate)
  const hash = digest(rows)
  const repeat = digest(trial(yawRate))
  assert.equal(hash, repeat)
  assert.deepEqual(rows.slice(0, from), reference.slice(0, from))
  assert.deepEqual(rows[from].qpos, reference[from].qpos)
  assert.deepEqual(rows[from].ctrl, reference[from].ctrl)
  const firstMotion = rows.findIndex((row, i) =>
    row.qpos.some((x, j) => x !== reference[i].qpos[j])
  )
  if (yawRate) {
    assert.notDeepEqual(rows[from].action, reference[from].action)
    assert.ok(firstMotion >= from + 2)
  }
  const { fall, x, lateral } = describe(rows)
  traces.push(rows.map((row) => ({ x: row.qpos[0], y: row.qpos[1], heading: heading(row) })))
  results.push({
    yawRate,
    hash,
    repeat,
    firstMotion: firstMotion < 0 ? null : firstMotion,
    fallTick: fall,
    headingAt4sDeg: heading(rows[until]),
    headingAt6sDeg: heading(rows[END]),
    forwardM: x,
    leftM: lateral
  })
}
if (process.argv.includes('--plot')) console.log(steeringPlot(traces, results))
else
  console.log(
    JSON.stringify(
      {
        suite: 'aftermath-steering-probe-v1',
        runtime,
        hz: HZ,
        ticks: END,
        setup: {
          defaultVelocity,
          yawSlot: 50,
          fromInclusive: from,
          untilExclusive: until,
          startCount: 1,
          surface: 'dry'
        },
        results
      },
      null,
      2
    )
  )
