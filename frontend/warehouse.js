import { canonicalHazards, hazardChanges } from './warehouse-hazards.js'
import { HZ } from './contract.js'
// Metres in the initial walking frame. The red areas are exclusion zones
// for the trunk centre. They do not add invisible obstacles to the solver.
export const START = [0, 0]
export const GOAL = [0.88, 0]
export const BOUNDS = [-0.12, -0.36, 1.08, 0.36]
export const ZONES = [
  [0.37, -0.11, 0.52, 0.05],
  [0.66, 0.235, 0.84, 0.36]
]
export const DEFAULT_ROUTE = [START, [0.29, 0.16], [0.59, 0.16], GOAL]
export const FAULTS = {
  none: 'Clear floor',
  push: 'Side push · 3 N',
  slip: 'Slick floor · 0.35 grip',
  sticky: 'Sticky floor · 2 N',
  delay: 'Sensor lag · 40 ms'
}
export const startingPolicy = { speed: 0.2, gain: 0.6 }
export const inside = ([x, y], [left, bottom, right, top]) =>
  x >= left && x <= right && y >= bottom && y <= top
// Project a pointer or keyboard position onto the nearest planned segment.
// Keep the full precision point through export and worker validation.
export const TRIGGER_RADIUS = 0.07
export const timedOnset = (seed) => 85 + (seed % 41)
export function nearestPoint(route, [x, y]) {
  let best,
    distance = Infinity
  for (let i = 1; i < route.length; i++) {
    const [a, b] = route[i - 1],
      [c, d] = route[i]
    const dx = c - a,
      dy = d - b
    const t = Math.max(0, Math.min(1, ((x - a) * dx + (y - b) * dy) / (dx * dx + dy * dy || 1)))
    const point = t === 1 ? [c, d] : [a + t * dx, b + t * dy]
    const gap = Math.hypot(point[0] - x, point[1] - y)
    if (gap < distance) {
      best = point
      distance = gap
    }
  }
  return best
}

function validPlacement(route, fault, position) {
  if (typeof fault !== 'string' || !Object.hasOwn(FAULTS, fault)) return false
  if (position === null) return true
  if (
    fault === 'none' ||
    !Array.isArray(position) ||
    position.length !== 2 ||
    !Array.from(position).every(Number.isFinite)
  )
    return false
  const [x, y] = nearestPoint(route, position)
  return Math.hypot(position[0] - x, position[1] - y) < 1e-8
}
function validEnvironment(route, { fault, position = null, hazards }) {
  if (hazards === undefined) return validPlacement(route, fault, position)
  const events = canonicalHazards(hazards)
  return (
    events.every((h) => validPlacement(route, h.kind, h.position)) &&
    (fault === undefined ||
      (fault === (events[0]?.kind ?? 'none') && sameSite(position, events[0]?.position)))
  )
}
export function validateMission(request) {
  const { route, policy, seed, reference, detailed } = request
  if (
    !Array.isArray(route) ||
    route.length < 2 ||
    route.length > 8 ||
    !Array.from(route).every(
      (p) => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite) && inside(p, BOUNDS)
    ) ||
    route[0][0] !== 0 ||
    route[0][1] !== 0 ||
    route.at(-1)[0] !== GOAL[0] ||
    route.at(-1)[1] !== GOAL[1] ||
    !validEnvironment(route, request) ||
    (reference != null && !validEnvironment(route, reference)) ||
    (detailed !== undefined && typeof detailed !== 'boolean') ||
    !Number.isInteger(seed) ||
    seed < 1 ||
    seed > 0xffffffff ||
    !Number.isFinite(policy?.speed) ||
    policy.speed < 0.14 ||
    policy.speed > 0.32 ||
    !Number.isFinite(policy.gain) ||
    policy.gain < 0.4 ||
    policy.gain > 5
  )
    throw Error('Invalid path, controller or trial')
}
export function sameSite(a, b) {
  if (a == null || b == null) return a == null && b == null
  return Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-8
}
export function twoChanges(a, b) {
  return (
    !!a &&
    a.fault !== 'none' &&
    b.fault !== 'none' &&
    a.fault !== b.fault &&
    !sameSite(a.position, b.position)
  )
}

export function randomStream(seed) {
  let state = seed
  return () => (state = (Math.imul(1664525, state) + 1013904223) >>> 0) / 4294967296
}

// Cross-entropy policy search. Evaluate all four candidates on the same
// noise tape each epoch, then fit a diagonal Gaussian to the best two.
// The elite survives into the next epoch but is scored again on a fresh seed.
export const searchSeed = 31729
export const trainingSeeds = [143, 271, 419]
// Preserve the published three-epoch recipe. Longer searches use new
// training tapes, never the three evaluation tapes.
export function epochSeeds(count) {
  if (![1, 3, 5].includes(count)) throw Error('Choose 1, 3 or 5 training epochs')
  return [...trainingSeeds, 587, 743].slice(0, count)
}
export const evaluationSeeds = [1601, 1823, 2017]
// Nested schedules keep the first three deliveries and spread timed triggers
// over the 41 available ticks. These are development checks on one route.
export const fleetSizes = [3, 10, 20]
export function routeSeeds(count) {
  if (!fleetSizes.includes(count)) throw Error('Choose 3, 10 or 20 paired tests')
  const offsets = [40, 0, 25, 13, 35, 30, 5, 17, 23, 33, 11, 28, 38, 15, 21, 31, 7]
  return [...evaluationSeeds, ...offsets.map((tick, i) => (80 + i) * 41 + tick)].slice(0, count)
}
const clip = (value, min, max) => Number(Math.min(max, Math.max(min, value)).toFixed(3))
function population(leader, center, spread, draw) {
  const normal = () => Math.sqrt(-2 * Math.log(1 - draw())) * Math.cos(2 * Math.PI * draw())
  return [
    leader,
    ...Array.from({ length: 3 }, () => ({
      speed: clip(center.speed + spread.speed * normal(), 0.14, 0.32),
      gain: clip(center.gain + spread.gain * normal(), 0.4, 5)
    }))
  ]
}
const vector = (v, n) => Array.isArray(v) && v.length === n && Array.from(v).every(Number.isFinite)

function matchesPlan(result, request) {
  const { hazards } = request
  if (!hazards) return true
  if (!Array.isArray(result.hazards) || hazards.length !== result.hazards.length) return false
  const commands = result.hazards.map(({ at, effective, hit, ...command }) => command)
  return (
    !hazardChanges(commands, hazards).length &&
    result.hazards.every(
      (h) =>
        typeof h.effective === 'boolean' &&
        (h.at === null
          ? h.hit === null && !h.effective
          : Number.isInteger(h.at) &&
            h.at >= 0 &&
            h.at <= result.tick &&
            vector(h.hit, 2) &&
            (h.position
              ? h.at >= (h.lagTicks ?? 0) &&
                Math.hypot(h.hit[0] - h.position[0], h.hit[1] - h.position[1]) <= TRIGGER_RADIUS
              : h.at === timedOnset(request.seed)) &&
            (!h.effective || h.at < result.tick))
    ) &&
    result.effective === (hazards.length > 0 && result.hazards.every((h) => h.effective))
  )
}

// A digest covers the full integration tape. Verify the worker's separate
// scoring summary too, before a trial can win an epoch or a paired test.
function validScore(result, route) {
  const { outcome, tick, reward, reached, inBay, frames } = result
  if (
    !Number.isInteger(reached) ||
    reached < 0 ||
    reached > route.length - 2 ||
    typeof inBay !== 'boolean' ||
    !Number.isFinite(reward)
  )
    return false
  const end = frames.at(-1)
  if (outcome === 'Docked')
    return (
      inBay &&
      reached === route.length - 2 &&
      tick >= HZ / 2 &&
      end.holdTicks === HZ / 2 &&
      end.speed === 0 &&
      Math.abs(reward - (100 - (2 * tick) / HZ)) < 1e-10
    )
  // The closest approach is measured at 50 Hz and cannot be reconstructed
  // from the replay. Its penalty can only reduce the score for a miss.
  const timeout = outcome === 'Timeout'
  const ceiling = (20 * reached) / (route.length - 1) - (timeout ? 0 : 15)
  return (!timeout || tick === 12 * HZ) && reward <= ceiling + 0.000005
}

function checkTrial(result, request) {
  const { policy, seed } = request
  if (
    !result ||
    !matchesPlan(result, request) ||
    result.seed !== seed ||
    result.policy.speed !== policy.speed ||
    result.policy.gain !== policy.gain ||
    !['Timeout', 'Fell', 'Keep out', 'Off map', 'Docked'].includes(result.outcome) ||
    !Number.isInteger(result.tick) ||
    result.tick < 1 ||
    result.tick > 12 * HZ ||
    ![result.forkInput, result.forkOutput, result.prefix, result.eventPrefix, result.hash].every(
      (value) => /^[a-f0-9]{64}$/.test(value)
    ) ||
    !Array.isArray(result.frames) ||
    !result.frames.length ||
    !validScore(result, request.route) ||
    result.frames[0].tick !== 0 ||
    result.frames.some((frame, i) => {
      const input = frame.sensors
      const prev = result.frames[i - 1]?.tick
      return (
        !input ||
        !Number.isInteger(frame.tick) ||
        (i > 0 && (frame.tick <= prev || frame.tick > prev - (prev % 5) + 5)) ||
        ![frame.x, frame.y, frame.heading, frame.speed, frame.yaw, frame.tilt].every(
          Number.isFinite
        ) ||
        frame.speed < 0 ||
        frame.speed > 0.32 ||
        Math.abs(frame.yaw) > 1.2 ||
        (input.error !== null && !Number.isFinite(input.error)) ||
        (request.detailed &&
          (!vector(frame.xpos, 48) ||
            !vector(frame.xquat, 64) ||
            !vector(frame.qpos, 35) ||
            !vector(input.obs, 61) ||
            !vector(input.action, 14) ||
            !vector(input.ctrl, 14))) ||
        !['gyro', 'heading', 'x', 'y', 'knee', 'request', 'applied', 'actual'].every((key) =>
          Number.isFinite(input[key])
        ) ||
        input.tick !== Math.min(frame.tick, result.tick - 1) ||
        input.trackerTick !== input.tick - (input.tick % 2) ||
        !Number.isInteger(input.lag) ||
        input.lag < 0 ||
        input.lag > 8
      )
    }) ||
    result.frames.at(-1).tick !== result.tick
  )
    throw Error('Incomplete path trial')
}

// All training uses the drawn route. Evaluation measures sensitivity to
// different noise and event timing on that route only. No locked fleet data.
export function trainFleet(options) {
  return evaluatePath(options)
}

// A wider test freezes both sides. Re-run even the first three pairs in
// this runtime so that recorded and live measurements are never pooled.
export async function testRouteFleet(report, { pairCount, run, signal, progress, onPair }) {
  if (!report?.hazards || pairCount <= report.after.length)
    throw Error('Select a larger fleet for this route')
  const result = await evaluatePath(
    {
      route: report.route,
      hazards: report.hazards,
      initial: report.initial,
      ...(report.trainedOn && { policy: report.policy, trainedHazards: report.trainedHazards }),
      detailed: true,
      pairCount,
      run,
      signal,
      onPair,
      progress
    },
    report.policy
  )
  return {
    ...result,
    epochs: report.epochs,
    ...(report.startingFault && { startingFault: report.startingFault }),
    trainingRuntime: report.trainingRuntime ?? report.runtime,
    fleet: { previousPairs: report.after.length, seeds: routeSeeds(pairCount) }
  }
}

async function evaluatePath(
  {
    route,
    fault,
    run,
    progress = () => {},
    onPair,
    signal,
    policy,
    trainedOn,
    position = null,
    trainedPosition = null,
    hazards,
    trainedHazards,
    detailed = false,
    epochCount = 3,
    pairCount = 3,
    initial = startingPolicy
  },
  frozen
) {
  const tests = routeSeeds(pairCount)
  route = route.map((p) => [...p])
  const epochs = [],
    before = [],
    after = []
  const challenge = !!policy
  const configured = hazards !== undefined
  let changes = []
  if (configured) {
    hazards = canonicalHazards(hazards)
    fault = hazards[0]?.kind ?? 'none'
    position = hazards[0]?.position ?? null
    if (challenge) {
      trainedHazards = canonicalHazards(trainedHazards)
      trainedOn = trainedHazards[0]?.kind ?? 'none'
      trainedPosition = trainedHazards[0]?.position ?? null
      changes = hazardChanges(trainedHazards, hazards)
      if (!changes.length) throw Error('Choose a different disturbance to test the saved policy.')
      initial = policy
    }
  } else if (challenge) {
    if (
      (trainedOn === fault && sameSite(trainedPosition, position)) ||
      !validPlacement(route, trainedOn, trainedPosition)
    )
      throw Error('Choose a different disturbance to test the saved policy.')
    initial = policy
  }
  const current = { fault, position, ...(configured && { hazards }) }
  const baseline = challenge
    ? {
        fault: trainedOn,
        position: trainedPosition,
        ...(configured && { hazards: trainedHazards })
      }
    : current
  if (!configured && twoChanges(baseline, current))
    throw Error('Change the hazard or its location separately.')
  const seeds = challenge || frozen ? [] : epochSeeds(epochCount)
  const total = seeds.length * 4 + 4 * tests.length
  let done = 0,
    runtime
  const trial = async (policy, seed, label, condition = current) => {
    signal?.throwIfAborted()
    const request = {
      op: 'warehouse',
      ...(detailed && { detailed }),
      route,
      ...condition,
      policy,
      seed,
      ...(challenge && { reference: condition === current ? baseline : current })
    }
    validateMission(request)
    const { runtime: identity, ...result } = await run(request)
    runtime ??= identity
    if (!identity?.integration || JSON.stringify(runtime) !== JSON.stringify(identity))
      throw Error('Factory route runtime changed')
    signal?.throwIfAborted()
    checkTrial(result, request)
    progress({
      label,
      done: ++done,
      total,
      epochs,
      attempt: !challenge && epochs.length < seeds.length ? result : null
    })
    return result
  }
  if (frozen) policy = frozen
  if (!policy) {
    const draw = randomStream(searchSeed)
    let center = { speed: 0.23, gain: 2.4 },
      spread = { speed: 0.06, gain: 1.4 }
    policy = initial
    for (const seed of seeds) {
      const epoch = epochs.length + 1
      const trials = []
      for (const candidate of population(policy, center, spread, draw))
        trials.push(await trial(candidate, seed, 'Epoch ' + epoch + ' of ' + seeds.length))
      const [first, second] = [...trials].sort((a, b) => b.reward - a.reward)
      policy = first.policy
      for (const field of ['speed', 'gain']) {
        const a = policy[field],
          b = second.policy[field]
        center[field] = (a + b) / 2
        spread[field] = Math.max(field === 'gain' ? 0.2 : 0.012, Math.abs(a - b) / 2)
      }
      epochs.push({ epoch, policy, trials, reward: first.reward })
      progress({ label: 'Epoch ' + epoch + ' complete', done, total, epochs })
    }
  }
  async function checkedPair(setting, seed, label, condition) {
    const result = await trial(setting, seed, label, condition)
    const repeat = await trial(setting, seed, 'Checking repeat · ' + label, condition)
    const repeatFields = [
      'hash',
      'prefix',
      'eventPrefix',
      'forkInput',
      'forkOutput',
      'outcome',
      'tick',
      'at',
      'effective',
      'reward',
      'reached',
      'inBay'
    ]
    if (
      repeatFields.some((key) => result[key] !== repeat[key]) ||
      JSON.stringify(result.hazards) !== JSON.stringify(repeat.hazards) ||
      JSON.stringify(result.frames) !== JSON.stringify(repeat.frames)
    )
      throw Error('The path repeat changed. Comparison withheld.')
    return { ...result, repeat: repeat.hash }
  }
  // Several edited settings can be stress-tested together. Only a single
  // effective change permits attribution. A subsequent retrain holds the
  // whole environment fixed and compares the controllers instead.
  const program = changes.length > 1
  let verified = !program
  for (const seed of tests) {
    const label = 'Delivery ' + (before.length + 1) + ' of ' + tests.length
    const a = await checkedPair(initial, seed, 'Before · ' + label, baseline)
    const b = await checkedPair(policy, seed, 'After · ' + label, current)
    const sameStart = challenge
      ? a.eventPrefix === b.eventPrefix
      : a.prefix === b.prefix && (configured || position !== null || a.at === b.at)
    if (!sameStart) throw Error('Starting traces differ. Comparison withheld.')
    if (
      (!configured && challenge && trainedOn === fault && a.at === b.at) ||
      changes.some(
        ({ field, before }) =>
          field === 'position' &&
          a.hazards.find((h) => h.kind === before.kind).at ===
            b.hazards.find((h) => h.kind === before.kind).at
      ) ||
      (baseline.fault !== 'none' && !a.effective) ||
      (fault !== 'none' && !b.effective) ||
      (!challenge && (a.forkInput === b.forkInput || a.forkOutput === b.forkOutput))
    )
      verified = false
    before.push(a)
    after.push(b)
    onPair?.(before.length, a, b)
  }
  return {
    version: configured || detailed ? 'path-training-3' : 'path-training-2',
    ...(configured && { hazards, program, ...(challenge && { trainedHazards }) }),
    position,
    ...(challenge && { trainedOn, trainedPosition }),
    runtime,
    searchSeed,
    route,
    fault,
    epochs,
    before,
    after,
    initial,
    policy,
    verified
  }
}

// Slab intersection also catches skipping across a thin corner in one step.
export function crosses([x, y], [u, v], [left, bottom, right, top]) {
  let low = 0,
    high = 1
  for (const [p, q, min, max] of [
    [x, u, left, right],
    [y, v, bottom, top]
  ]) {
    if (p === q) {
      if (p < min || p > max) return false
      continue
    }
    const a = (min - p) / (q - p),
      b = (max - p) / (q - p)
    low = Math.max(low, Math.min(a, b))
    high = Math.min(high, Math.max(a, b))
  }
  return low <= high
}
