import { test, before } from 'node:test'
import assert from 'node:assert/strict'
import { setup } from '../experiments/local.js'
import { traceHash, validate } from '../frontend/replay.js'
import { compare, verify } from '../frontend/lab-replay.js'
import { HOME } from '../frontend/contract.js'
import { inspect } from '../backend/inspect.js'
let a, c, b, run
before(async () => {
  ;({ run } = await setup())
  a = await run('slip')
  c = await run('slip')
  b = await run()
})
async function reject(change, re, reseal = false) {
  const original = structuredClone(a),
    control = structuredClone(c),
    other = structuredClone(b)
  change(original, control, other)
  if (reseal) {
    for (const record of [original, control, other]) record.traceHash = await traceHash(record)
  }
  await assert.rejects(compare(original, control, other), re)
}
test('VelStand graph and default posture contract', () => {
  const { meta, tensors, ops } = inspect()
  assert.equal(meta.action_scale, '1.0')
  assert.equal(
    meta.observation_names,
    'base_ang_vel,projected_gravity,joint_pos,joint_vel,actions,command,head_command,body_command'
  )
  assert.deepEqual(
    ops.map((o) => o[0]),
    ['Sub', 'Div', 'Gemm', 'Elu', 'Gemm', 'Elu', 'Gemm', 'Elu', 'Gemm']
  )
  assert.equal(tensors['obs_normalizer._mean'].length, 61)
  assert.equal(tensors['mlp.6.bias'].length, 14)
})
test('clean trial makes progress and uses backlash joints', () => {
  assert.ok(b.rows.at(-1).qpos[0] > 0.45)
  assert.equal(b.rows[0].qpos.length, 35)
  assert.equal(b.identity.engine, '3.5.1')
  assert.ok(b.rows.every((r) => r.tilt < 0.2))
})
test('effective foot friction before physical divergence', async () => {
  assert.equal(await compare(a, c, b), 101)
  assert.ok(a.rows[100].contacts.includes(0.05))
  assert.ok(b.rows[100].contacts.includes(1))
})
test('unmeasured friction cannot support a comparison', () =>
  reject(
    (a, c) => {
      a.rows[100].contacts = []
      c.rows[100].contacts = []
    },
    /Ineffective/,
    true
  ))
test('changed null action', () => reject((_, c) => c.rows[120].action[0]++, /queue|action/i))
test('prefix divergence', () => reject((_, c, b) => b.rows[44].qpos[8]++, /Early/, true))
for (const field of ['warm', 'xpos', 'xquat', 'sensed']) {
  test('resealed alternative with changed ' + field + ' at the fork', () =>
    reject(
      (_, c, b) => {
        const row = b.rows[b.identity.at]
        row[field][0] += 1
        if (field === 'sensed') row.obs[0] = Math.fround(row.sensed[0])
        validate(b)
      },
      /pre-step state at tick 100/,
      true
    )
  )
}
test('resealed motor output at the fork even with consistent queues', () =>
  reject(
    (_, c, b) => {
      const at = b.identity.at
      const next = b.rows[at + 1]
      const changed = Math.fround(b.rows[at].action[0] + 1)
      b.rows[at].action[0] = changed
      next.obs[34] = changed
      for (let sub = 0; sub < 4; sub++) next.ctrl[sub * 14] = Math.fround(HOME[0] + changed)
      validate(b)
    },
    /Different action on identical input at tick 100/,
    true
  ))
test('different termination', () => reject((_, c) => (c.end = 'fall'), /Incomplete/))
test('nonfinite recording', () => reject((a) => (a.rows[0].qpos[0] = Infinity), /Nonfinite/))
test('discontinuous ticks', () => reject((a) => a.rows[5].tick++, /discontinuity/))
test('policy mismatch', () => reject((_, c) => (c.identity.policySHA256 = 'changed'), /mismatch/))
test('empty recording', () => reject((a) => (a.rows = []), /Incomplete/))
test('premature timeout', () => reject((a) => a.rows.pop(), /Incomplete/))
test('two interventions rejected', () =>
  reject((_, c, b) => (b.rows[150].force = 1), /Alternative/))
test('force and sensor delay have distinct fork ticks', async () => {
  for (const [s, i] of [
    ['push', 101],
    ['delay', 102]
  ]) {
    const original = await run(s)
    const control = await run(s)
    assert.equal(await compare(original, control, b), i)
    const other = structuredClone(b)
    other.rows[i - 1].warm[0] += 1
    other.traceHash = await traceHash(other)
    await assert.rejects(compare(original, control, other), /pre-step state/)
  }
})
test('edited command on a clean alternative', () =>
  reject((_, c, b) => (b.rows[140].obs[48] = 1), /Command/))
test('missing tilt after the fork', () => reject((_, c, b) => delete b.rows[140].tilt, /tilt/))
test('resealing the last five sensor samples cannot turn an upright pose into a fall', () =>
  reject(
    (_, c, b) => {
      for (const row of b.rows.slice(-5)) {
        row.sensed[5] = row.obs[5] = 0
        row.tilt = Math.PI / 2
      }
      validate(b)
    },
    /Gravity disagrees with trunk pose at tick 296/,
    true
  ))
test('the terminal quaternion must be a rotation even when the displayed pose agrees', async () => {
  const other = structuredClone(b)
  const end = other.rows.at(-1)
  end.qpos[3] = end.xquat[4] = 0
  other.traceHash = await traceHash(other)
  await assert.rejects(verify(other), /Invalid trunk quaternion at tick 300/)
})
test('a consistent digest and observation queue cannot hide a sensor/state mismatch', async () => {
  for (const [channel, message] of [
    [0, /Gyro/],
    [4, /Gravity/],
    [19, /joint 13/],
    [20, /joint 0/]
  ]) {
    const other = structuredClone(b)
    const row = other.rows.at(-1)
    row.sensed[channel] += 0.1
    row.obs[channel] = Math.fround(row.sensed[channel])
    other.traceHash = await traceHash(other)
    validate(other)
    await assert.rejects(verify(other), message)
  }
})
test('lag delays observation, never the underlying physical sensor sample', async () => {
  const record = await run('delay')
  await verify(record)
  const row = record.rows.at(-2)
  row.sensed[1] += 0.1
  record.traceHash = await traceHash(record)
  validate(record)
  await assert.rejects(verify(record), /Gyro disagrees with trunk velocity at tick 299/)
})
test('altered action on an alternative', () =>
  reject((_, c, b) => (b.rows[140].action[4] = 9), /queue|action/i))
test('edited visual pose after divergence', () =>
  reject((_, c, b) => (b.rows[140].xpos[2] = 19), /digest/))
test('a change to hidden state invalidates even a resealed control', () =>
  reject((_, c) => c.rows[125].warm[0]++, /Unchanged/, true))
test('a delayed command cannot be replaced by the current one', () =>
  reject((_, c, b) => b.rows[200].ctrl[22]++, /Actuator/, true))
test('custom onset and weaker push compare only with a matched clean run', async () => {
  const options = { at: 125, forceN: 2 }
  const original = await run('push', options)
  const control = await run('push', options)
  await assert.rejects(compare(original, control, b), /mismatch/)
  assert.equal(await compare(original, control, await run('clean', options)), 126)
})

import { auditTrace } from '../experiments/audit-trace.js'
test('independent replay catches a changed trace even with a regenerated checksum', async () => {
  const original = structuredClone(b)
  original.rows[111].xpos[10] += 1
  original.traceHash = await traceHash(original)
  await assert.rejects(auditTrace({ original }, run), /mismatch in clean at tick 111/)
})
test('rejects incomplete exports and incorrect first divergence', async () => {
  await assert.rejects(auditTrace({ original: a, control: c }, run), /Incomplete/)
  await assert.rejects(
    auditTrace({ original: a, control: c, alternative: b, first: 100 }, run),
    /Wrong divergence/
  )
})
import { exportTrial } from '../frontend/run-details.js'
import { investigationLog } from '../frontend/run-log.js'
test('independent reruns reject edited movement summaries even with intact records', async () => {
  const trace = exportTrial({ log: investigationLog(), original: a, source: 'worker' })
  assert.equal((await auditTrace(trace, run))[0].sha256, a.traceHash)
  trace.diagnostics.runs.original.motion.falls = 0
  await assert.rejects(auditTrace(trace, run), /Motion report mismatch for original/)
})

test('a verified physical recording cannot support a falsified response diagnosis', async () => {
  const trace = exportTrial({
    log: investigationLog(),
    original: a,
    control: c,
    alternative: b,
    first: 101,
    source: 'worker'
  })
  const records = { slip: a, clean: b }
  const replay = async (scenario) => records[scenario]
  assert.equal((await auditTrace(trace, replay)).length, 3)
  assert.equal(trace.diagnostics.response.joint, 'right_hip_roll')
  trace.diagnostics.response.joint = 'left_knee'
  await assert.rejects(auditTrace(trace, replay), /Controller response mismatch/)
  trace.diagnostics.version = 1
  await assert.rejects(auditTrace(trace, replay), /Invalid motion report/)
  delete trace.diagnostics.response
  assert.equal((await auditTrace(trace, replay)).length, 3)
})

test('a changed delayed command still in the actuator queue cannot explain earlier motion', async () => {
  const delayed = await run('delay')
  const other = structuredClone(b)
  other.rows[101].qpos[8] += 1
  other.traceHash = await traceHash(other)
  assert.deepEqual(delayed.rows[100].ctrl, other.rows[100].ctrl)
  await assert.rejects(
    compare(delayed, structuredClone(delayed), other),
    /before a different motor target/
  )
})

test('rejects impossible limb rotations and inconsistent or terminal contact evidence', async () => {
  for (const edit of [
    (rows) => rows[200].xquat.fill(0, 8, 12),
    (rows) => rows[152].contacts.push(0.05),
    (rows) => rows.at(-1).contacts.push(1)
  ]) {
    const other = structuredClone(b)
    edit(other.rows)
    other.traceHash = await traceHash(other)
    await assert.rejects(verify(other), /Invalid body rotation|Inconsistent foot contact/)
  }
})

import { claimReviewer, recordedClaims } from '../frontend/claims.js'
test('a valid sample cannot conceal an impossible foot contact in a resealed recording', async () => {
  const original = structuredClone(a)
  original.rows[100].contacts.unshift(-1)
  original.traceHash = await traceHash(original)
  const context = { original, control: structuredClone(original), alternative: b, first: 101 }
  const broken = recordedClaims(context).find((claim) => claim.code === 'contact')
  assert.equal(broken.value, -1)
  assert.equal((await claimReviewer(context))(broken), null)
  await assert.rejects(compare(original, context.control, b), /Inconsistent foot contact/)
})

test('trace labels and reported inference timings must agree with their underlying run', async () => {
  const trace = exportTrial({
    log: investigationLog(),
    original: a,
    source: 'worker',
    levelKey: 'slip'
  })
  const rerun = async () => a
  await auditTrace(trace, rerun)
  await assert.rejects(auditTrace({ ...trace, levelKey: 'push' }, rerun), /Disturbance label/)
  await assert.rejects(auditTrace({ ...trace, selected: {} }, rerun), /Invalid study selection/)
  await assert.rejects(auditTrace({ ...trace, source: 'recorded' }, rerun), /Invalid trace source/)
  trace.diagnostics.runs.original.inferenceMs.p95 = -100
  await assert.rejects(auditTrace(trace, rerun), /Inference timing/)
  const original = { ...a }
  delete original.latency
  const recorded = exportTrial({
    log: investigationLog(),
    original,
    source: 'recorded',
    levelKey: 'slip'
  })
  await auditTrace(recorded, rerun)
  await assert.rejects(auditTrace({ ...recorded, original: a }, rerun), /Inference timing/)
})
