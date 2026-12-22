// The optional example overlay is Float32 for rendering and inspection.
// Physics, scoring and equality checks always use the original full trace.
export const poseFields = { qpos: 35, xpos: 48, xquat: 64 }
export const sensorFields = { obs: 61, action: 14, ctrl: 14 }
export const stride =
  4 * (1 + Object.values({ ...poseFields, ...sensorFields }).reduce((a, b) => a + b, 0))

function decode(trial, detail) {
  if (detail?.hash !== trial.hash || trial.fault !== 'none') throw Error('Route overlay mismatch')
  const bytes = Uint8Array.from(atob(detail.data), (c) => c.charCodeAt(0))
  if (bytes.length !== trial.frames.length * stride) throw Error('Incomplete route overlay')
  const data = new DataView(bytes.buffer)
  let offset = 0
  function read() {
    const value = data.getFloat32(offset, true)
    offset += 4
    if (!Number.isFinite(value)) throw Error('Invalid route value')
    return value
  }
  function values(fields) {
    return Object.fromEntries(
      Object.entries(fields).map(([key, length]) => [key, Array.from({ length }, read)])
    )
  }
  const frames = trial.frames.map((frame) => {
    if (read() !== frame.tick) throw Error('Route overlay tick mismatch')
    return {
      ...frame,
      ...values(poseFields),
      sensors: { ...frame.sensors, sensor: 'all', ...values(sensorFields) }
    }
  })
  return { ...trial, hazards: [], frames }
}

// Attach to a copy so recorded vectors never contaminate the baseline.
export function withDetail(report, detail) {
  let offset = 0
  const attach = (trial) => decode(trial, detail[offset++])
  const epochs = report.epochs.map((e) => ({ ...e, trials: e.trials.map(attach) }))
  const before = report.before.map(attach),
    after = report.after.map(attach)
  if (offset !== detail.length) throw Error('Unexpected route overlay')
  return {
    ...report,
    version: 'path-training-3',
    hazards: [],
    program: false,
    epochs,
    before,
    after
  }
}
