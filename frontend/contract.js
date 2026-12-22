// One controller step contains four MuJoCo integrations.
export const HOME = Float32Array.from([
  0, -.0873, -.4579, -.0049, .453, .3491, .3491, 0, 0, 0, .0873, .4579, .0049, -.453
])
export const AT = 100
export const END = 300
export const HZ = 50
export const SCENARIOS = ['clean', 'push', 'delay', 'slip', 'combined']

export function speedCommand(obs, vx, weights) {
  if (!weights) return Math.fround(vx)
  const [bias, tiltGain, rateGain] = weights
  const tilt = Math.acos(Math.min(1, Math.max(-1, -obs[5])))
  const speed = Math.hypot(obs[0], obs[1], obs[2])
  return Math.fround(vx * Math.min(1, Math.max(0, bias - tiltGain * tilt - rateGain * speed)))
}

export function disturbance(scenario, tick, {at, forceN, lagTicks}) {
  const active = tick >= at && tick < END
  const applies = name => active && (scenario === name || scenario === 'combined')
  return {
    force: applies('push') && tick < at + 5 ? forceN : 0,
    lag: applies('delay') ? lagTicks : 0,
    slick: applies('slip')
  }
}
