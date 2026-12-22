import { canonicalHazards, defaults, hazardChanges } from './warehouse-hazards.js'
import joints from './joints.json' with { type: 'json' }
import { HOME, HZ } from './contract.js'
import { sha256 } from './replay.js'
import {
  TRIGGER_RADIUS,
  timedOnset,
  BOUNDS,
  ZONES,
  GOAL,
  crosses,
  inside,
  randomStream,
  validateMission
} from './warehouse.js'

const digest = (data) => sha256(new TextEncoder().encode(JSON.stringify(data)))
const distance = ([x, y], [u, v]) => Math.hypot(x - u, y - v)
const angle = (a) => Math.atan2(Math.sin(a), Math.cos(a))
const rounded = (x) => Math.round(x * 1e5) / 1e5
const fork = HZ
const knee = joints.indexOf('left_knee')
function hazardsFor({ hazards, fault, position = null }) {
  if (hazards !== undefined) return canonicalHazards(hazards)
  return fault === 'none' ? [] : [{ ...defaults(fault), position }]
}

function disturbance({ kind, position, ...settings }, at) {
  return { kind, at, ...settings }
}

// The deck's compound event takes effect immediately. Construct it only
// from hazards already triggered so later conditions cannot leak forward.
function activeEvent(active) {
  const events = Object.values(active)
  if (events.length < 2) return events[0] ?? null
  return { kind: 'compound', at: Math.min(...events.map((e) => e.at)), ...active }
}

// Ideal overhead tracker, 25 Hz. Project two tags 80 mm apart onto
// a 2 mm grid with independent ±1 pixel noise. Only these readings
// enter the navigator. IMU and joint channels still go to VelStand.
function tags([x, y, , w, i, j, k], draw) {
  const dx = 0.04 * (1 - 2 * (j * j + k * k)),
    dy = 0.08 * (w * k + i * j)
  const pixel = (v) => Math.round(500 * v + 2 * draw() - 1)
  return [pixel(x - dx), pixel(y - dy), pixel(x + dx), pixel(y + dy)]
}
function tracking([a, b, c, d]) {
  return { x: (a + c) / 1000, y: (b + d) / 1000, heading: Math.atan2(d - b, c - a) }
}
export function navigator(route, policy, observe = () => {}) {
  let next = 1,
    heading = 0
  return (tags) => {
    const { x, y, heading: measured } = tracking(tags)
    heading += 0.28 * angle(measured - heading)
    while (next < route.length - 1 && distance([x, y], route[next]) <= 0.1) next++
    const [u, v] = route[next]
    const error = angle(Math.atan2(v - y, u - x) - heading)
    observe({ x, y, heading, error, target: next === route.length - 1 ? null : next })
    const stop = next === route.length - 1 && distance([x, y], GOAL) < 0.08
    return {
      speed: stop ? 0 : policy.speed * Math.max(0.25, Math.cos(error)),
      yaw: stop ? 0 : Math.min(1.2, Math.max(-1.2, policy.gain * error))
    }
  }
}

function affected(row, event) {
  if (!event || row.tick < event.at) return false
  switch (event.kind) {
    case 'push':
      return row.force === event.forceN
    case 'delay':
      return row.sensed.some((v, i) => row.obs[i] !== Math.fround(v))
    case 'slip':
      return row.contacts.some((c) => Math.abs(c[2] - event.friction) < 1e-6)
    case 'sticky':
      return row.adhesion.some((n) => n > 0)
  }
}

// Position is a condition of the environment. The policy never sees
// the trigger, an upcoming event, contact ground truth or a true pose.
function reachedTrigger({ position, lagTicks = 0 }, row, seed) {
  if (position == null) return row.tick === timedOnset(seed)
  return row.tick >= lagTicks && distance(row.qpos, position) <= TRIGGER_RADIUS
}

// Capture the actual policy inputs, including delayed observations. At
// termination there is a final pose but no new inference or motor target.
function sensorSample(row, tracker, lag) {
  return {
    tick: row.tick,
    trackerTick: row.tick - (row.tick % 2),
    x: rounded(tracker.x),
    y: rounded(tracker.y),
    heading: rounded(tracker.heading),
    target: tracker.target,
    error: tracker.error == null ? null : rounded(tracker.error),
    gyro: rounded(row.obs[2]),
    lag,
    knee: rounded(HOME[knee] + row.obs[6 + knee]),
    request: rounded(Math.fround(HOME[knee] + row.action[knee])),
    applied: rounded(row.ctrl[knee]),
    actual: rounded(row.qpos[7 + 2 * knee])
  }
}

export async function warehouseTrial(model, request) {
  validateMission(request)
  const { route, policy, seed, reference, detailed } = request
  const specs = hazardsFor(request)
  const fault = specs[0]?.kind ?? 'none',
    position = specs[0]?.position ?? null
  const active = {}
  const hazards = specs.map((h) => ({ ...h, at: null, hit: null, effective: false }))
  let tracker,
    lastTracker,
    event = null
  const draw = randomStream(seed)
  const steer = navigator(route, policy, (reading) => {
    tracker = reading
  })
  const rows = [],
    frames = []
  let next = 1,
    tilted = 0,
    still = [],
    outcome,
    command,
    closest = Infinity
  model.reset()
  for (let tick = 0; tick <= 12 * HZ; tick++) {
    // Trigger each event independently on the current sample. Sampling is
    // read-only, so selective sensor delay can also start on this tick.
    // Once lag is active we already know which history row to read.
    // Only the onset needs an undelayed sample to locate the trigger.
    const lag = active.delay
    let row = lag
      ? model.sample(event, rows[tick - lag.lagTicks].sensed, lag.sensor)
      : model.sample(event)
    let triggered = false
    for (const h of hazards) {
      if (h.at !== null || !reachedTrigger(h, row, seed)) continue
      h.at = tick
      h.hit = row.qpos.slice(0, 2)
      active[h.kind] = disturbance(
        specs.find((t) => t.kind === h.kind),
        tick
      )
      triggered = true
    }
    if (triggered) event = activeEvent(active)
    const delay = active.delay
    if (delay && !lag) row = model.sample(event, rows[tick - delay.lagTicks].sensed, delay.sensor)
    if (
      row.tick !== tick ||
      !Number.isFinite(row.tilt) ||
      ![row.qpos, row.qvel, row.warm, row.sensed].every((v) => v.every(Number.isFinite))
    )
      throw Error('Invalid path simulation state')
    const pos = row.qpos.slice(0, 2)
    const [x, y, , w, i, j, k] = row.qpos
    const heading = Math.atan2(2 * (w * k + i * j), 1 - 2 * (j * j + k * k))
    if (tick % 2 === 0) {
      row.tags = tags(row.qpos, draw)
      if (tick < fork) tracker = { ...tracking(row.tags), error: null, target: null }
      command = tick < fork ? { speed: 0.2, yaw: 0 } : steer(row.tags)
    }
    tilted = row.tilt >= 1.2 ? tilted + 1 : 0
    // Score from physics independently of the noisy waypoint detector.
    while (next < route.length - 1 && distance(pos, route[next]) <= 0.1) {
      next++
      closest = Infinity
    }
    closest = Math.min(closest, distance(pos, route[next]))
    if (next === route.length - 1 && distance(pos, GOAL) <= 0.1 && command.speed === 0)
      still.push(pos)
    else still = []
    if (still.length > 26) still.shift()
    if (tilted >= 5) outcome = 'Fell'
    else if (!inside(pos, BOUNDS)) outcome = 'Off map'
    else if (ZONES.some((z) => crosses(rows.at(-1)?.qpos ?? pos, pos, z))) outcome = 'Keep out'
    else if (still.length === 26 && still.every((p) => distance(p, still[0]) <= 0.02))
      outcome = 'Docked'
    else if (tick === 12 * HZ) outcome = 'Timeout'
    if (!outcome) {
      model.advance(row, event, command)
      for (const h of hazards) h.effective ||= affected(row, active[h.kind])
    }
    rows.push(row)
    // Preserve short re-accelerations even between 10 Hz map samples.
    // A single nonzero request restarts the docking dwell.
    if (
      tick % 5 === 0 ||
      triggered ||
      outcome ||
      (command.speed === 0) !== (frames.at(-1).speed === 0)
    ) {
      const control = outcome ? rows.at(-2) : row
      const input = control.obs
      frames.push({
        tick,
        ...(detailed && { qpos: row.qpos, xpos: row.xpos, xquat: row.xquat }),
        x: rounded(x),
        y: rounded(y),
        heading: rounded(heading),
        speed: rounded(input[48]),
        yaw: rounded(input[50]),
        tilt: rounded(row.tilt),
        sensors: {
          ...sensorSample(
            control,
            outcome ? lastTracker : tracker,
            delay && control.tick >= delay.at ? delay.lagTicks : 0
          ),
          ...(detailed && {
            sensor: delay && control.tick >= delay.at ? delay.sensor : 'all',
            obs: control.obs,
            action: control.action,
            ctrl: control.ctrl
          })
        },
        ...(still.length && { holdTicks: still.length - 1 })
      })
    }
    if (outcome) break
    lastTracker = tracker
  }
  const tick = rows.length - 1
  const reward = rounded(
    outcome === 'Docked'
      ? 100 - (2 * tick) / HZ
      : (20 * (next - 1)) / (route.length - 1) - 10 * closest - (outcome === 'Timeout' ? 0 : 15)
  )
  const runtime = { ...model.identity }
  delete runtime.command
  // Spatial hazards can activate before or after steering begins.
  // Bind everything through the last shared command and the physical state
  // before the first changed sensor sample or external force.
  // On a move test the first changed condition is whichever trigger
  // fires first on the shared path. Test both predicates on both tapes.
  // When a shared hazard fired earlier, require identical traces through
  // its response too. A transfer forks only on a *changed* predicate.
  const changed = reference
    ? hazardChanges(specs, hazardsFor(reference))
        .flatMap((c) => [c.before, c.after])
        .filter(Boolean)
    : []
  const first = hazards.filter((h) => h.at !== null).sort((a, b) => a.at - b.at)[0]
  const at = reference
    ? rows.findIndex((row) => changed.some((h) => reachedTrigger(h, row, seed)))
    : (first?.at ?? timedOnset(seed))
  // Preserve the original digest for single disturbances, including a
  // scheduled onset beyond an early termination. Disambiguate programs.
  const single = specs.length === 1 && !position ? disturbance(specs[0], timedOnset(seed)) : event
  const declared = specs.length > 1 ? specs : position ? { fault, position } : single
  const realized = specs.length > 1 ? hazards : position ? { fault, position, event } : single
  const common = (until) => [
    rows.slice(0, until),
    rows[until]?.qpos,
    rows[until]?.qvel,
    rows[until]?.warm,
    rows[until]?.ctrl
  ]
  const eventPrefix = await digest([
    runtime,
    seed,
    route,
    policy,
    ...common(at < 0 ? rows.length : at)
  ])
  const prefix = await digest([runtime, seed, route, declared, ...common(fork)])
  const hash = await digest([runtime, seed, route, realized, policy, rows, outcome])
  return {
    runtime,
    fault,
    position,
    hit: first?.hit ?? null,
    ...((request.hazards || detailed) && { hazards }),
    policy,
    seed,
    at: first?.at ?? (request.hazards ? null : (single?.at ?? null)),
    effective: hazards.length > 0 && hazards.every((h) => h.effective),
    reached: next - 1,
    inBay: distance(rows.at(-1).qpos, GOAL) <= 0.1,
    outcome,
    tick,
    reward,
    frames,
    prefix,
    hash,
    eventPrefix,
    forkInput: await digest(rows[fork]?.obs.slice(48, 51) ?? null),
    forkOutput: await digest(rows[fork]?.action ?? null)
  }
}
