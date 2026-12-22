// A bearing names the SOURCE in the initial walking frame. +X is forward,
// +Y left. The force points from that source toward the trunk, even if the
// robot has turned since reset. Angles are clockwise from forward.
export const sensors = Object.freeze({
  all: 'All sensors',
  gyro: 'Gyroscope',
  gravity: 'Gravity estimate',
  position: 'Joint positions',
  velocity: 'Joint velocities'
})
const groups = Object.keys(sensors).slice(1)
export function selected(sensor, index) {
  return (
    sensor === 'all' ||
    sensor === (index < 3 ? 'gyro' : index < 6 ? 'gravity' : index < 20 ? 'position' : 'velocity')
  )
}

export function canonicalFault(input) {
  const { kind, forceN, fromDeg, lagTicks, sensor, seed } = input ?? {}
  const push = kind === 'push'
  const manual = push ? { kind, forceN, fromDeg } : { kind, lagTicks, sensor }
  const programmed = Object.hasOwn(input ?? {}, 'seed')
  const result = programmed ? (push ? { kind, forceN, seed } : { kind, lagTicks, seed }) : manual
  const strength = push
    ? Number.isFinite(forceN) && Number.isInteger(forceN * 2) && forceN >= 0.5 && forceN <= 8
    : kind === 'delay' && Number.isInteger(lagTicks) && lagTicks >= 1 && lagTicks <= 8
  const valid = programmed
    ? Number.isInteger(seed) && seed >= 0 && seed <= 0xffffffff
    : push
      ? Number.isInteger(fromDeg) && fromDeg >= 0 && fromDeg < 360
      : typeof sensor === 'string' && Object.hasOwn(sensors, sensor)
  if (
    !strength ||
    !valid ||
    Array.isArray(input) ||
    Object.keys(input).length !== 3 ||
    !Object.keys(result).every((k) => Object.hasOwn(input, k))
  )
    throw Error('Invalid push or sensor program')
  return result
}

export function forceVector(forceN, fromDeg = 90) {
  // Exact cardinal axes avoid injecting tiny sideways forces on straight shots.
  if (fromDeg % 90 === 0)
    return [
      [-forceN, 0],
      [0, forceN],
      [forceN, 0],
      [0, -forceN]
    ][fromDeg / 90]
  const a = (fromDeg * Math.PI) / 180
  return [-forceN * Math.cos(a), forceN * Math.sin(a)]
}

export function randomFault(manual) {
  const seed = crypto.getRandomValues(new Uint32Array(1))[0]
  const { kind, forceN, lagTicks } = manual
  return canonicalFault(kind === 'push' ? { kind, forceN, seed } : { kind, lagTicks, seed })
}

// Only the program seed is random. Draw without replacement so that the
// second push changes direction and each lag pulse affects a different group.
// Program v1 is fixed to 50 Hz, independent of browser animation timing.
export function schedule(event) {
  const { kind, at = 0, fromDeg = 90, sensor = 'all', seed, secondAt } = event
  if (seed == null) {
    if (kind === 'delay') return [{ at, sensor }]
    return [{ at, fromDeg }, ...(secondAt == null ? [] : [{ at: secondAt, fromDeg }])]
  }
  let state = seed
  function draw(size) {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0
    return Math.floor((state / 4294967296) * size)
  }
  if (kind === 'push') {
    const first = draw(360)
    return [
      { at, fromDeg: first },
      { at: at + 300, fromDeg: (first + 1 + draw(359)) % 360 }
    ]
  }
  const pool = [...groups]
  return [0, 150, 300].map((offset) => ({
    at: at + offset,
    sensor: pool.splice(draw(pool.length), 1)[0]
  }))
}

export function pushAt(event, tick) {
  if (!event || tick < event.at) return null
  return schedule(event).find((p) => tick >= p.at && tick < p.at + 5) ?? null
}

export function delayAt(event, tick) {
  if (!event || tick < event.at) return null
  return (
    schedule(event).find((p) => tick >= p.at && (event.seed == null || tick < p.at + 30)) ?? null
  )
}

export function runEnd(event) {
  return event.at + (event.seed == null ? 200 : 500)
}

export function bearingLabel(deg = 90) {
  const side = [
    'front',
    'front right',
    'right',
    'rear right',
    'rear',
    'rear left',
    'left',
    'front left'
  ][Math.round(deg / 45) % 8]
  return side + ' · ' + deg + '°'
}

export function faultLabel(event) {
  if (event.kind === 'push')
    return event.seed != null
      ? '2 × ' + event.forceN + ' N · 100 ms each'
      : event.forceN + ' N from ' + bearingLabel(event.fromDeg) + ' · 100 ms'
  return (
    (event.seed != null ? '3 sensor delays' : sensors[event.sensor ?? 'all']) +
    ' · ' +
    event.lagTicks * 20 +
    ' ms lag'
  )
}

// Channel age belongs to a particular observation, never the entire step.
export function sampleTick(row, index) {
  return row.tick - (selected(row.sensor ?? 'all', index) ? (row.lag ?? 0) : 0)
}
