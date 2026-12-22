// One controlled step per setting. Use the same six-second live builder
// contract and frozen policy for every trial. Never pool these as a rate.
import assert from 'node:assert/strict'
import { localModel } from './long-local.js'
import { compoundTrial, compoundBranch, verifyCompoundPair } from '../frontend/compound.js'
import { runModel } from '../frontend/run-physics.js'
import { describe } from '../frontend/evidence.js'
import { responseEvidence } from '../frontend/response.js'
import { HZ, END } from '../frontend/contract.js'

const { mj, files, infer } = await localModel()
const model = await runModel(mj, files, infer)
const settings = [
  ...[0, 90, 180, 270].map((fromDeg) => ({ kind: 'push', forceN: 3.5, fromDeg })),
  ...['gyro', 'gravity', 'position', 'velocity'].map((sensor) => ({
    kind: 'delay',
    lagTicks: 3,
    sensor
  }))
]
const seconds = (tick) => (tick === null ? '' : (tick / HZ).toFixed(2))
function finish(record) {
  const { x, lateral, fall, peak, completed } = describe(record.rows)
  return [
    (100 * x).toFixed(1),
    (100 * Math.abs(lateral)).toFixed(1),
    seconds(fall),
    ((peak.tilt * 180) / Math.PI).toFixed(1),
    completed
  ]
}
let reference
const rows = [
  'kind,from_deg,force_N,sensor,lag_ms,onset_s,first_input_change_s,first_target_change_s,first_motion_change_s,forward_cm,off_center_cm,fall_start_s,peak_tilt_deg,completed,original_sha256,repeat_sha256,without_sha256'
]
for (const event of settings) {
  const input = { events: [event], remove: event.kind, horizon: END }
  const original = await compoundTrial(model, input)
  const { control, alternative } = await compoundBranch(model, input)
  const first = await verifyCompoundPair(original, control, alternative)
  const response = responseEvidence({ original, control, alternative, first })
  if (!reference) {
    reference = alternative.rows
    rows.push(
      [
        'clean',
        '',
        '',
        '',
        '',
        '',
        '',
        '',
        '',
        ...finish(alternative),
        '',
        '',
        alternative.traceHash
      ].join(',')
    )
  }
  // Identity hashes include the removed input. Compare physical rows directly.
  assert.deepEqual(alternative.rows, reference)
  rows.push(
    [
      event.kind,
      event.fromDeg,
      event.forceN,
      event.sensor,
      event.lagTicks && (1000 * event.lagTicks) / HZ,
      seconds(original.identity.at),
      seconds(response.input),
      seconds(response.target),
      seconds(first),
      ...finish(original),
      original.traceHash,
      control.traceHash,
      alternative.traceHash
    ].join(',')
  )
}
console.log(rows.join('\n'))
