// Simultaneous disturbances and single custom programs share the Run mode model.
// The intervention removes one entire input tape, including every scheduled
// pulse. The matched repeat and any retained fault use the original seed.
import { AT, END, HOME, HZ, speedCommand } from './contract.js'
import { LAP, deckWeights, inputEvent, platform, runIdentity } from './run-physics.js'
import { onsetRange } from './onset.js'
import { canonicalFault, delayAt, forceVector, pushAt, selected } from './faults.js'
import { traceHash } from './replay.js'

const expectedRuntime = runIdentity(
  '3.5.1',
  '2c0c6b1e0256ce3adf8efcfb92452b251e755adf21a658e536f9d9ab41a352e6'
)
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)
function check(ok, why) {
  if (!ok) throw Error(why)
}

function exact(object, keys) {
  return (
    object &&
    typeof object === 'object' &&
    !Array.isArray(object) &&
    Object.keys(object).length === keys.length &&
    keys.every((k) => Object.hasOwn(object, k))
  )
}

function setting(input) {
  const { kind, forceN, friction, lagTicks, adhesionN, yMm, zMm } = input ?? {}
  if (
    (kind === 'push' && Object.hasOwn(input, 'fromDeg')) ||
    (kind === 'delay' && Object.hasOwn(input, 'sensor'))
  )
    return canonicalFault(input)
  if (kind === 'push' && exact(input, ['kind', 'forceN']) && [2, 4, 6, 8].includes(forceN))
    return { kind, forceN }
  if (
    kind === 'slip' &&
    exact(input, ['kind', 'friction']) &&
    [0.05, 0.2, 0.4, 0.8].includes(friction)
  )
    return { kind, friction }
  if (kind === 'delay' && exact(input, ['kind', 'lagTicks']) && [2, 4, 6, 8].includes(lagTicks))
    return { kind, lagTicks }
  if (kind === 'sticky' || kind === 'platform') {
    inputEvent(input, AT)
    return kind === 'sticky' ? { kind, adhesionN } : { kind, yMm, zMm }
  }
  throw Error('Choose a supported disturbance and strength')
}

// Keep default tape identities byte-for-byte stable, including archived
// incidents. A moved marker shifts the whole program in 20 ms increments.
export function compoundInput(input) {
  if (!input || !Object.hasOwn(input, 'at')) return program(input)
  const { at, ...rest } = input
  check(
    !Array.isArray(input) && Number.isInteger(at) && at >= onsetRange.min && at <= onsetRange.max,
    'Invalid disturbance onset'
  )
  const canonical = program(rest)
  return at === AT ? canonical : { ...canonical, at }
}

function program(input) {
  // Only a single custom fault may set the duration. Multi-input walks
  // always use the 12 s horizon with a second push six seconds later.
  if (exact(input, ['events', 'remove', 'horizon'])) {
    const { events, remove, horizon } = input
    check(
      Array.isArray(events) && events.length === 1 && [END, LAP].includes(horizon),
      'Choose one custom fault and a supported duration'
    )
    const fault = canonicalFault(events[0])
    check(
      fault.kind === remove &&
        (fault.fromDeg != null || fault.sensor != null || (fault.seed != null && horizon === LAP)),
      'Invalid single fault or schedule'
    )
    return { events: [fault], remove, horizon }
  }
  check(
    exact(input, ['events', 'remove']) &&
      Array.isArray(input.events) &&
      input.events.length >= 2 &&
      input.events.length <= 5,
    'Choose two to five disturbances'
  )
  // Preserve the requested order for incident digests and archived pairs.
  // Each field of the physical input tape must have exactly one owner.
  const events = Array.from(input.events, setting)
  const kinds = new Set(events.map((event) => event.kind))
  check(
    kinds.size === events.length && kinds.has(input.remove),
    'Choose distinct disturbances and remove one of them'
  )
  return { events, remove: input.remove }
}

// Bind both the requested comparison and its actual, active input tape.
// In particular an alternative never inherits the removed input's setting.
function plan(runtime, input, removed) {
  const at = input.at ?? AT
  const event = { kind: 'compound', at }
  const identity = {
    ...runtime,
    version: 'compound-1',
    frame: 'world positions, deck velocities',
    at,
    // The legacy six-second record contract omits this field. The input
    // itself always binds the chosen duration for a custom single walk.
    ...(input.horizon !== END && { horizon: LAP }),
    input,
    removed
  }
  for (const { kind, ...params } of input.events) {
    if (removed === kind) continue
    if (kind === 'push' && identity.horizon === LAP) params.secondAt = at + END
    event[kind] = { kind, at, ...params }
    Object.assign(identity, params)
  }
  return { event, identity }
}

async function repeat(model, input, removed, publish, weights) {
  const { event, identity } = plan(model.identity, input, removed)
  if (weights != null) identity.weights = deckWeights(weights)
  const end = input.horizon ?? LAP
  const rows = [],
    latency = []
  model.reset()
  for (let tick = 0; tick <= end; tick++) {
    const delay = event.delay && tick < end && delayAt(event.delay, tick)
    const lag = delay ? event.delay.lagTicks : 0
    const row = model.sample(
      event,
      lag ? rows[tick - lag].sensed : undefined,
      delay?.sensor,
      identity.weights
    )
    row.lag = lag
    if (delay && (event.delay.sensor != null || event.delay.seed != null)) row.sensor = delay.sensor
    row.deckQpos = row.qpos
    row.qpos = [...row.xpos.slice(3, 6), ...row.deckQpos.slice(3)]
    rows.push(row)
    if (tick === end) break
    latency.push(model.advance(row, event))
    // Run mode records one queued target, held over all four substeps.
    // Use the per-substep laboratory format for inspecting motor commands.
    row.ctrl = [...row.ctrl, ...row.ctrl, ...row.ctrl, ...row.ctrl]
    if (publish && rows.length % 10 === 0) publish(rows.slice(-10))
  }
  // Isolate each exported identity from the model and its sibling records.
  const record = {
    scenario: 'compound',
    identity: structuredClone(identity),
    rows,
    end,
    latency
  }
  record.traceHash = await traceHash(record)
  return record
}

export async function compoundTrial(model, input, publish, weights) {
  return repeat(model, compoundInput(input), null, publish, weights)
}

export async function compoundBranch(model, input, publish) {
  const canonical = compoundInput(input)
  const control = await repeat(model, canonical, null, publish)
  const alternative = await repeat(model, canonical, canonical.remove)
  return { control, alternative }
}

const sizes = {
  qpos: 35,
  deckQpos: 35,
  qvel: 34,
  warm: 34,
  act: 0,
  xpos: 48,
  xquat: 64,
  sensed: 34,
  obs: 61,
  adhesion: 2,
  platform: 2
}

function vector(value, length, key) {
  check(Array.isArray(value) && value.length === length, 'Invalid ' + key)
  for (let k = 0; k < length; k++) check(Number.isFinite(value[k]), 'Nonfinite ' + key)
}

function verifyState(rows, tick, event, weights) {
  const row = rows[tick]
  const terminal = tick === rows.length - 1
  check(
    row?.tick === tick && Number.isFinite(row.time) && Math.abs(row.time - tick / HZ) < 1e-8,
    'Compound tick discontinuity'
  )
  for (const key in sizes) vector(row[key], sizes[key], key)
  if (terminal) check(!('ctrl' in row) && !('action' in row), 'Unexpected final command')
  else {
    vector(row.action, 14, 'action')
    vector(row.ctrl, 56, 'ctrl')
  }
  const deck = platform(event, tick * 4)
  check(
    same(row.platform, deck) &&
      row.qpos.every((v, k) => v === row.deckQpos[k] + (deck[k - 1] ?? 0)) &&
      row.qpos.slice(0, 3).every((v, k) => v === row.xpos[3 + k]) &&
      row.qpos.slice(3, 7).every((v, k) => Math.abs(v - row.xquat[4 + k]) < 1e-10) &&
      Number.isFinite(row.tilt) &&
      Math.abs(row.tilt - Math.acos(Math.max(-1, Math.min(1, -row.sensed[5])))) < 1e-10,
    'Compound pose disagrees with deck or sensors'
  )
  for (let k = 0; k < row.xquat.length; k += 4) {
    const q = row.xquat
    check(
      Math.abs(Math.hypot(q[k], q[k + 1], q[k + 2], q[k + 3]) - 1) < 1e-9,
      'Invalid body rotation'
    )
  }

  // Reconstruct the undelayed IMU and encoder channels before checking
  // which sample reached the policy. Translation leaves angular rates intact.
  const [w, x, y, z] = row.qpos.slice(3, 7)
  const gravity = [2 * (w * y - x * z), -2 * (y * z + w * x), 2 * (x * x + y * y) - 1]
  check(
    gravity.every(
      (v, k) =>
        Math.abs(v - row.sensed[3 + k]) < 1e-10 && Math.abs(row.qvel[3 + k] - row.sensed[k]) < 1e-9
    ) &&
      HOME.every(
        (home, k) =>
          row.sensed[6 + k] === Math.fround(row.qpos[7 + 2 * k]) - home &&
          row.sensed[20 + k] === row.qvel[6 + 2 * k]
      ),
    'Compound sensors disagree with pose or velocity'
  )
  const delay = !terminal && event.delay && delayAt(event.delay, tick)
  const lag = delay ? event.delay.lagTicks : 0
  const sensor =
    delay && (event.delay.sensor != null || event.delay.seed != null) ? delay.sensor : undefined
  const previous = rows[tick - 1]?.action
  const sensed = rows[tick - lag].sensed
  check(
    row.lag === lag &&
      row.sensor === sensor &&
      sensed.every(
        (v, k) =>
          row.obs[k] === Math.fround(sensor == null || selected(sensor, k) ? v : row.sensed[k])
      ) &&
      row.obs[48] === speedCommand(row.obs, 0.2, weights) &&
      row.obs.slice(49).every((v) => v === 0) &&
      HOME.every((_, k) => row.obs[34 + k] === (previous?.[k] ?? 0)),
    'Compound observation mismatch'
  )
  if (!terminal)
    check(
      row.ctrl.every((v, k) => v === Math.fround(HOME[k % 14] + (previous?.[k % 14] ?? 0))),
      'Compound motor queue mismatch'
    )
}

function verifyInputs(row, event, effective, end) {
  const { tick } = row
  const active = tick >= event.at && tick < end
  const pulse = active && event.push && pushAt(event.push, tick)
  const directed = pulse && (event.push.fromDeg != null || event.push.seed != null)
  check(
    row.force === (pulse ? event.push.forceN : 0) &&
      (directed
        ? same(row.forceXY, forceVector(event.push.forceN, pulse.fromDeg))
        : !('forceXY' in row)) &&
      row.slick === (active && !!event.slip),
    'Changed compound input tape'
  )
  const adhesion = [0, 0]
  check(Array.isArray(row.contacts), 'Invalid compound contacts')
  for (const tuple of row.contacts) {
    vector(tuple, 4, 'contact')
    const [sub, foot, friction, pull] = tuple
    check(
      tick < end &&
        [0, 1, 2, 3].includes(sub) &&
        [0, 1].includes(foot) &&
        friction === (row.slick ? event.slip.friction : 1) &&
        (pull === 0 || (active && pull === event.sticky?.adhesionN)),
      'Unexpected foot contact'
    )
    adhesion[foot] = Math.max(adhesion[foot], pull)
  }
  check(same(adhesion, row.adhesion), 'Adhesion without measured contact')
  if (row.force) effective.push ??= tick
  if (row.slick && row.contacts.length) effective.slip ??= tick
  if (adhesion.some(Boolean)) effective.sticky ??= tick
  if (row.lag && row.sensed.some((v, k) => row.obs[k] !== Math.fround(v))) effective.delay ??= tick
  if (active && platform(event, tick * 4 + 1).some(Boolean)) effective.platform ??= tick
}

async function verify(record, input, removed, weights) {
  const { identity, event } = plan(expectedRuntime, input, removed)
  if (weights) identity.weights = weights
  const end = input.horizon ?? LAP
  check(
    record.scenario === 'compound' && same(record.identity, identity),
    'Compound identity mismatch'
  )
  check(
    record.end === end && Array.isArray(record.rows) && record.rows.length === end + 1,
    'Incomplete compound trial'
  )
  const effective = {}
  for (let tick = 0; tick <= end; tick++) {
    verifyState(record.rows, tick, event, weights)
    verifyInputs(record.rows[tick], event, effective, end)
  }
  for (const { kind } of input.events)
    check(
      kind === removed || Number.isFinite(effective[kind]),
      'No effective ' + kind + ' was measured'
    )
  check((await traceHash(record)) === record.traceHash, 'Compound digest mismatch')
  return effective
}

export async function verifyCompoundOriginal(original) {
  await verify(original, compoundInput(original.identity.input), null)
  return original
}

// A speed-rule trial keeps every disturbance, including the one selected
// for removal in the builder. Only the requested rule can change.
export async function verifyCompoundPolicy(record, weights) {
  await verify(record, compoundInput(record.identity.input), null, deckWeights(weights))
  return record
}

export async function verifyCompoundPair(original, control, alternative) {
  const input = compoundInput(original.identity.input)
  const effective = await verify(original, input, null)
  await verify(control, input, null)
  await verify(alternative, input, input.remove)
  check(original.traceHash === control.traceHash, 'Unchanged compound replay failed')
  let applied = effective[input.remove]
  // With delayed sensors, changed observations must reach the actuators
  // through the one-tick target queue before motion can legitimately differ.
  if (input.remove === 'delay') applied = Infinity
  for (let tick = 0; tick <= original.end; tick++) {
    const a = original.rows[tick],
      b = alternative.rows[tick]
    if (tick < original.identity.at) {
      check(same(a, b), 'Divergence before intervention')
      continue
    }
    if (!same(a.qpos, b.qpos) || !same(a.qvel, b.qvel)) {
      check(tick > applied, 'Motion changed before the intervention took effect')
      return tick
    }
    for (const key of ['warm', 'sensed', 'xpos', 'xquat', 'deckQpos'])
      check(same(a[key], b[key]), 'State changed before motion')
    if (input.remove === 'delay' && tick >= effective.delay) {
      if (!same(a.ctrl, b.ctrl)) applied = Math.min(applied, tick)
    } else
      check(
        same(a.obs, b.obs) && same(a.action, b.action) && same(a.ctrl, b.ctrl),
        'Different commands from unchanged sensors'
      )
  }
  throw Error('No change in motion was measured')
}
