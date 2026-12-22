// The original replay module is pinned by the training and evaluation manifests.
// Use this gate for every new comparison, including exports and build checks.
import { compare as verifyRecordings, verify as verifyRecording } from './replay.js'
import { HOME } from './contract.js'

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)

// The pinned model's IMU is aligned with the free trunk. Reconstruct the raw
// sample from generalized state, independently of MuJoCo's sensor and xmat
// buffers. replay.js already checks which raw sample reaches the policy.
function checkSensors({ rows }) {
  for (const { tick, qpos, qvel, sensed } of rows) {
    const w = qpos[3],
      x = qpos[4],
      y = qpos[5],
      z = qpos[6]
    if (Math.abs(w * w + x * x + y * y + z * z - 1) > 1e-10)
      throw Error('Invalid trunk quaternion at tick ' + tick)
    // Inverse-rotate world gravity (0, 0, -1). Compare components rather
    // than angles, since acos is poorly conditioned when exactly upright.
    if (
      Math.abs(sensed[3] - 2 * (w * y - x * z)) > 1e-10 ||
      Math.abs(sensed[4] + 2 * (y * z + w * x)) > 1e-10 ||
      Math.abs(sensed[5] - (2 * (x * x + y * y) - 1)) > 1e-10
    )
      throw Error('Gravity disagrees with trunk pose at tick ' + tick)
    for (let i = 0; i < 3; i++) {
      if (Math.abs(sensed[i] - qvel[3 + i]) > 1e-9)
        throw Error('Gyro disagrees with trunk velocity at tick ' + tick)
    }
    // Backlash adds one passive joint after each driven joint. Encoder
    // offsets use float32 operands before subtraction in the recorder.
    for (let i = 0; i < HOME.length; i++) {
      if (
        sensed[6 + i] !== Math.fround(qpos[7 + 2 * i]) - HOME[i] ||
        sensed[20 + i] !== qvel[6 + 2 * i]
      )
        throw Error('Joint sensor disagrees with driven joint ' + i + ' at tick ' + tick)
    }
  }
}

export async function verify(record) {
  await verifyRecording(record)
  checkSensors(record)
  return record
}

function preStepState(row) {
  // runtime.js samples the body, solver and raw sensors before applying the
  // input tape. Controller outputs and integrated contact readings come later.
  const { force, lag, slick, obs, action, ctrl, contacts, ...state } = row
  return state
}

export async function compare(original, control, alternative) {
  const first = await verifyRecordings(original, control, alternative)
  for (let tick = original.identity.at; tick < first; tick++) {
    const a = original.rows[tick]
    const b = alternative.rows[tick]
    if (!same(preStepState(a), preStepState(b)))
      throw Error('Different pre-step state at tick ' + tick)
    // Only observation delay can alter feedback before physical divergence.
    // The replay validator reconstructs both observation and actuator queues.
    if (same(a.obs, b.obs)) {
      if (!same(a.action, b.action))
        throw Error('Different action on identical input at tick ' + tick)
    } else if (original.scenario !== 'delay') {
      throw Error('Different observation at tick ' + tick)
    }
  }
  for (const record of [original, control, alternative]) checkSensors(record)
  return first
}
