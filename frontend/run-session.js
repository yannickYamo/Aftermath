import { delayAt, forceVector, pushAt, runEnd, selected } from './faults.js'
import { AT, END, HOME, HZ, speedCommand } from './contract.js'
import { onsetRange } from './onset.js'
import { LAP, deckWeights, inputEvent, platform, runIdentity } from './run-physics.js'
import { traceHash } from './replay.js'

const expectedRuntime = runIdentity(
  '3.5.1',
  '2c0c6b1e0256ce3adf8efcfb92452b251e755adf21a658e536f9d9ab41a352e6'
)
const equal = (a, b) => JSON.stringify(a) === JSON.stringify(b)
function requireRun(ok, why) {
  if (!ok) throw Error(why)
}

// Run mode accepts arbitrary onset times and keeps a separate rolling horizon.
export function checkSurfaceAt(at) {
  requireRun(
    Number.isInteger(at) && at >= onsetRange.min && at <= onsetRange.max,
    'Invalid surface onset'
  )
}

export function checkSurfaceIdentity(id) {
  const { kind, at } = id.event
  checkSurfaceAt(at)
  requireRun(
    ['sticky', 'platform'].includes(kind) && id.surfaceTicks === (at === AT ? undefined : END),
    'Invalid surface'
  )
}

export function outcome(rows, at) {
  let n = 0,
    peak = 0,
    fallTick = null
  for (let i = at; i < rows.length; i++) {
    const tilt = rows[i].tilt
    peak = Math.max(peak, tilt)
    n = tilt >= 1.2 ? n + 1 : 0
    if (n === 5 && fallTick === null) fallTick = i - 4
  }
  return {
    end: rows.length - 1,
    fell: fallTick !== null,
    fallTick,
    peakDeg: (peak * 180) / Math.PI,
    lateralCm: 100 * Math.abs(rows.at(-1).xpos[4] - rows[0].xpos[4]),
    forwardCm: 100 * (rows.at(-1).xpos[3] - rows[0].xpos[3])
  }
}

function checkRows(rows, event, end, weights) {
  requireRun(rows.length === end + 1, 'Incomplete run')
  let effective = Infinity
  for (let tick = 0; tick <= end; tick++) {
    const row = rows[tick]
    const active = event && tick >= event.at && tick < end ? event : null
    requireRun(
      row?.tick === tick &&
        Number.isFinite(row.time) &&
        Number.isFinite(row.tilt) &&
        Math.abs(row.time - tick / HZ) < 1e-8,
      'Run clock mismatch'
    )
    for (const [key, size] of Object.entries({
      qpos: 35,
      qvel: 34,
      warm: 34,
      act: 0,
      xpos: 48,
      xquat: 64,
      sensed: 34,
      obs: 61,
      adhesion: 2,
      platform: 2,
      ...(tick < end && { action: 14, ctrl: 14 })
    })) {
      requireRun(row[key]?.length === size && row[key].every(Number.isFinite), 'Invalid run ' + key)
    }
    const deck = platform(event, 4 * tick)
    requireRun(
      equal(row.platform, deck) &&
        row.xpos[3] === row.qpos[0] &&
        row.xpos[4] === row.qpos[1] + deck[0] &&
        row.xpos[5] === row.qpos[2] + deck[1] &&
        Math.abs(row.tilt - Math.acos(Math.max(-1, Math.min(1, -row.sensed[5])))) < 1e-10,
      'Run pose disagrees with the deck or sensors'
    )
    const prev = rows[tick - 1]?.action
    const delay = active?.kind === 'delay' ? delayAt(active, tick) : null
    const lag = delay ? active.lagTicks : 0
    requireRun(
      row.sensor === delay?.sensor &&
        row.lag === (delay ? lag : undefined) &&
        row.sensed.every(
          (v, k) =>
            row.obs[k] ===
            Math.fround(delay && selected(delay.sensor, k) ? rows[tick - lag].sensed[k] : v)
        ) &&
        row.obs[48] === speedCommand(row.obs, 0.2, weights) &&
        row.obs.slice(49).every((v) => v === 0) &&
        HOME.every(
          (v, k) =>
            row.obs[34 + k] === (prev?.[k] ?? 0) &&
            (tick === end || row.ctrl[k] === Math.fround(v + (prev?.[k] ?? 0)))
        ),
      'Incorrect policy history or motor delay'
    )
    const pulse = active?.kind === 'push' ? pushAt(active, tick) : null
    const force = pulse ? active.forceN : 0
    const vector =
      pulse && (active.seed != null || active.fromDeg != null)
        ? forceVector(force, pulse.fromDeg)
        : undefined
    requireRun(
      equal(row.forceXY, vector) && row.force === force && row.slick === (active?.kind === 'slip'),
      'Unexpected disturbance'
    )
    const adhesion = [0, 0]
    for (const [sub, foot, friction, pull] of row.contacts) {
      requireRun(
        tick < end &&
          [0, 1, 2, 3].includes(sub) &&
          [0, 1].includes(foot) &&
          friction === (row.slick ? active.friction : 1) &&
          (pull === 0 || (active?.kind === 'sticky' && pull === active.adhesionN)),
        'Unexpected foot contact'
      )
      adhesion[foot] = Math.max(adhesion[foot], pull)
    }
    requireRun(equal(adhesion, row.adhesion), 'Adhesion without measured contact')
    if (tick === end) requireRun(!row.action && !row.ctrl, 'Unexpected final command')
    if (
      (delay && row.sensed.some((v, k) => Math.fround(v) !== row.obs[k])) ||
      force ||
      (row.slick && row.contacts.length) ||
      adhesion.some(Boolean) ||
      (active?.kind === 'platform' && platform(active, 4 * tick + 1).some(Boolean))
    )
      effective = Math.min(tick, effective)
  }
  return effective
}

// The playground can show a single disturbed walk before the visitor asks
// for a comparison. Check the same physical contract on both paths.
async function verifyTrial(original, weights) {
  const id = original.identity
  const { at, ...setting } = id.event
  const event = inputEvent(setting, at)
  const expected = { ...expectedRuntime, event }
  if (Object.hasOwn(id, 'surfaceTicks')) {
    checkSurfaceIdentity(id)
    expected.surfaceTicks = END
  }
  if (weights) expected.weights = weights
  requireRun(equal(id, expected), 'Run runtime mismatch')
  const end = expected.surfaceTicks ?? runEnd(event)
  requireRun(original.scenario === event.kind, 'Run identity changed')
  requireRun(
    original.end === end && original.traceHash === (await traceHash(original)),
    'Run digest mismatch'
  )
  const effective = checkRows(original.rows, event, end, weights)
  requireRun(Number.isFinite(effective), 'No effective intervention was measured')
  return effective
}

export async function verifyRunOriginal(original) {
  return verifyTrial(original)
}

export async function verifySurfacePolicy(record, weights) {
  checkSurfaceIdentity(record.identity)
  await verifyTrial(record, deckWeights(weights))
  return record
}

export async function verifyRunPair(original, control, alternative) {
  const effective = await verifyRunOriginal(original)
  const {
    end,
    identity: {
      event: { at }
    }
  } = original
  requireRun(
    control.scenario === original.scenario &&
      alternative.scenario === 'clean' &&
      equal(original.identity, control.identity) &&
      equal(original.identity, alternative.identity),
    'Run identity changed'
  )
  for (const record of [control, alternative])
    requireRun(
      record.end === end && record.traceHash === (await traceHash(record)),
      'Run digest mismatch'
    )
  requireRun(original.traceHash === control.traceHash, 'Unchanged replay failed')
  checkRows(alternative.rows, null, end)
  const delayed = original.scenario === 'delay'
  let applied = delayed ? Infinity : effective
  for (let i = 0; i <= end; i++) {
    const a = original.rows[i],
      b = alternative.rows[i]
    if (i < at) {
      requireRun(equal(a, b), 'Divergence before intervention')
      continue
    }
    if (!equal(a.qpos, b.qpos) || !equal(a.qvel, b.qvel)) {
      requireRun(i > applied, 'Motion changed before the intervention took effect')
      return i
    }
    for (const key of ['warm', 'sensed', 'xpos', 'xquat'])
      requireRun(equal(a[key], b[key]), 'Different state on the same step')
    // Selective lag first changes observations, then the queued motor
    // target. It cannot cause motion before a changed target was applied.
    if (delayed && i >= effective) {
      if (!equal(a.ctrl, b.ctrl)) applied = Math.min(applied, i)
    } else {
      for (const key of ['obs', 'action', 'ctrl'])
        requireRun(equal(a[key], b[key]), 'Different command before intervention')
    }
  }
  throw Error('No change in motion was measured')
}

// One MuJoCo data instance per worker. Keep only the active lap and the last
// disturbed lap. A review recomputes both futures in full from reset.
export function runSession(model) {
  let rows, event, end, latency, last
  function reset() {
    model.reset()
    rows = []
    latency = []
    event = null
    end = LAP
  }
  function step(weights) {
    const delay = event?.kind === 'delay' ? delayAt(event, rows.length) : null
    const past = delay ? rows[rows.length - event.lagTicks].sensed : undefined
    const row = model.sample(event, past, delay?.sensor, weights)
    if (delay) {
      row.sensor = delay.sensor
      row.lag = event.lagTicks
    }
    latency.push(model.advance(row, event))
    rows.push(row)
  }
  async function record(setting, weights) {
    rows.push(model.sample(event, undefined, undefined, weights))
    const identity = { ...model.identity, event: setting }
    // Bind an edited menu duration into the digest. Existing 2 s presets and
    // free-running laps already have the right end under the original contract.
    if (end !== runEnd(setting)) identity.surfaceTicks = END
    if (weights) identity.weights = weights
    const trial = { scenario: event?.kind ?? 'clean', identity, rows, end, latency }
    trial.traceHash = await traceHash(trial)
    return trial
  }
  async function repeat(setting, clean, { publish, weights, duration = runEnd(setting) } = {}) {
    reset()
    event = clean ? null : setting
    end = duration
    while (rows.length < end) {
      step(weights)
      if (publish && rows.length % 10 === 0) publish(rows.slice(-10))
    }
    return record(setting, weights)
  }

  return async ({ op, steps, input, weights, at = AT }, publish) => {
    requireRun(weights == null || op === 'surface', 'Only surface trials accept a speed rule')
    // Menu requests own a fresh reset. A comparison carries the specific
    // event again, even if an intervening Run mode lap used another input.
    if (op === 'surface' || op === 'surface-branch') {
      checkSurfaceAt(at)
      const setting = inputEvent(input, at)
      requireRun(['sticky', 'platform'].includes(setting.kind), 'Invalid surface')
      const rule = weights == null ? undefined : deckWeights(weights)
      const disturbed = await repeat(setting, false, { publish, weights: rule, duration: END })
      if (op === 'surface') return disturbed
      return { control: disturbed, alternative: await repeat(setting, true, { duration: END }) }
    }
    if (op === 'start' || op === 'next') {
      if (op === 'start') last = null
      reset()
      return { rows: [model.sample(null)] }
    }
    if (op === 'align') {
      reset()
      while (rows.length < AT) step()
      // The visible boundary pose has no command yet. The next request
      // samples that same state with the user's chosen intervention.
      return { rows: [...rows, model.sample(null)] }
    }
    if (op === 'review') {
      requireRun(last, 'No completed disturbance to review')
      const setting = last.identity.event
      const control = await repeat(setting, false)
      const alternative = await repeat(setting, true)
      const first = await verifyRunPair(last, control, alternative)
      return { original: last, control, alternative, first }
    }
    requireRun(
      op === 'step' &&
        rows &&
        rows.length < end &&
        Number.isInteger(steps) &&
        steps >= 1 &&
        steps <= 5,
      'Invalid run step'
    )
    const start = rows.length
    if (input) {
      requireRun(!event, 'Only one intervention per lap')
      // A click just after reset must not borrow readings from a previous lap.
      event = inputEvent(input, input.kind === 'delay' ? Math.max(start, input.lagTicks) : start)
      end = runEnd(event)
    }
    while (rows.length < Math.min(end, start + steps)) step()
    const done = rows.length === end
    let summary
    if (done && event) {
      last = await record(event)
      summary = { event, ...outcome(rows, event.at), traceHash: last.traceHash }
    }
    return { rows: rows.slice(start), done, event, summary }
  }
}
