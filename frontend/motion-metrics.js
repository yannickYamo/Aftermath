import { END, HZ } from './contract.js'

// Exploratory, offline diagnostics. The locked completion score remains unchanged.
// Count one fall per loss of balance until the robot demonstrates stable progress.
const lossRad = (20 * Math.PI) / 180
const fallRad = 1.2 // Keep the five-sample onset definition in experiments/evaluate.js.
const stableRad = (10 * Math.PI) / 180
const dwell = 5
const stableIntervals = HZ / 2
const progressM = 0.02

// Consume a verified episode. Positions and velocities are world-frame trunk
// coordinates. Never feed these privileged measurements into a controller.
export function motionMetrics({ identity, rows }) {
  const request = identity.command[0]
  if (!Number.isFinite(request) || request < 0 || rows.length !== END + 1)
    throw Error('Expected a complete forward walking trial')

  let squaredError = 0
  let pathM = 0
  let lossSamples = 0
  let fallSamples = 0
  let uprightSamples = 0
  let unstable = false
  let down = false
  let falls = 0
  let lossTick = null
  let fallTick = null
  let stableTick = null
  let fallRecoveryTick = null

  for (const [i, row] of rows.entries()) {
    const { tick, tilt, qpos, qvel } = row
    const [x, y] = qpos
    if (tick !== i || ![x, y, tilt, qvel[0]].every(Number.isFinite) || tilt < 0 || tilt > Math.PI)
      throw Error('Invalid motion sample at tick ' + i)

    // The terminal pose adds distance, but there is no control interval after it.
    // Compare against the original request even when a supervisor commanded zero.
    if (i < END) squaredError += (qvel[0] - request) ** 2
    if (i) {
      const [lastX, lastY] = rows[i - 1].qpos
      pathM += Math.hypot(x - lastX, y - lastY)
    }

    lossSamples = tilt >= lossRad ? lossSamples + 1 : 0
    fallSamples = tilt >= fallRad ? fallSamples + 1 : 0
    if (lossSamples === dwell) {
      unstable = true
      lossTick ??= tick - dwell + 1
    }
    if (!down && fallSamples === dwell) {
      down = true
      falls++
      fallTick ??= tick - dwell + 1
    }
    if (!unstable) continue

    // Hysteresis and a sliding progress window suppress chatter and standing
    // still. Half a second spans 25 intervals, or 26 samples including both ends.
    uprightSamples = tilt <= stableRad ? uprightSamples + 1 : 0
    if (uprightSamples <= stableIntervals) continue
    if (x - rows[i - stableIntervals].qpos[0] < progressM) continue

    // Use confirmation time, never backdate recovery to a transient upright pose.
    stableTick ??= tick
    if (down) fallRecoveryTick ??= tick
    unstable = down = false
    uprightSamples = 0
  }

  const requestedM = (request * END) / HZ
  const forwardM = rows[END].qpos[0] - rows[0].qpos[0]
  const metrics = {
    requestedM,
    forwardM,
    progressRatio: requestedM > 0 ? forwardM / requestedM : null,
    pathM,
    velocityRmseMps: Math.sqrt(squaredError / END),
    falls,
    fallsPerM: pathM > 0 ? falls / pathM : null,
    lossTick,
    fallTick,
    stableTick,
    stabilizationS: stableTick == null ? null : (stableTick - lossTick) / HZ,
    fallRecoveryTick,
    fallRecoveryS: fallRecoveryTick == null ? null : (fallRecoveryTick - fallTick) / HZ
  }
  if (!Object.values(metrics).every((v) => v === null || Number.isFinite(v)))
    throw Error('Motion metrics overflow')
  return metrics
}
