// Policy lab changes one controller input law, never the disturbance tape.
// A playground branch can already be visible. Always start with its ORIGINAL.
import { verify } from './lab-replay.js'
import { verifyCompoundOriginal, verifyCompoundPolicy } from './compound.js'
import { verifyRunOriginal, verifySurfacePolicy } from './run-session.js'
import { isSurface, surfaceView } from './surface-view.js'
import { identify } from './policy-lab-model.js'
import { observe, sampleEvery } from './policy-lab-benchmark.js'
import { HZ } from './contract.js'
import { conditionName, settingText } from './mixes.js'
import { bearingLabel, schedule, sensors } from './faults.js'

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)
function requireWalk(condition, message) {
  if (!condition) throw Error(message)
}

// Keep locked study missions and curated examples out of interactive tuning.
export function personalWalk(current) {
  return (
    !!current?.original &&
    !current.selected &&
    !current.pair &&
    !['balance', 'recovery'].includes(current.levelKey) &&
    current.original.identity.weights == null &&
    ['clean', 'push', 'slip', 'delay', 'sticky', 'platform', 'compound'].includes(
      current.original.scenario
    )
  )
}

export function walkSetup({ scenario, identity, rows }) {
  const { at, secondAt } = identity
  const events =
    identity.input?.events ??
    (scenario === 'clean' ? [] : [identity.event ?? { ...identity, kind: scenario }])
  return {
    title: events.map((e) => conditionName(e.kind)).join(' + ') || 'Clean walk',
    duration: (rows.length - 1) / HZ,
    settings: events.map((e) => {
      const time = (tick) => (tick / HZ).toFixed(2) + ' s'
      if (e.kind === 'push')
        return (
          e.forceN +
          ' N for 100 ms · ' +
          schedule({ ...e, at, secondAt })
            .map((p) => time(p.at) + ' from ' + bearingLabel(p.fromDeg))
            .join(', ')
        )
      if (e.kind === 'delay' && e.seed != null)
        return (
          e.lagTicks * 20 +
          ' ms lag · ' +
          schedule({ ...e, at })
            .map((p) => sensors[p.sensor] + ' at ' + time(p.at))
            .join(', ')
        )
      return settingText(e) + ' at ' + time(at)
    })
  }
}

function request(original, weights) {
  const { scenario, identity } = original
  if (scenario === 'compound') return ['run', { op: 'compound', input: identity.input, weights }]
  if (isSurface(scenario)) {
    const { at, ...input } = identity.event
    return ['run', { op: 'surface', input, at, weights }]
  }
  const { at, forceN, friction, lagTicks, secondAt, horizon } = identity
  return [
    scenario,
    {
      at,
      forceN,
      friction,
      lagTicks,
      weights,
      ...(secondAt != null && { secondAt }),
      ...(horizon != null && { horizon })
    }
  ]
}

async function checkRecord(record, source, weights) {
  const { scenario, identity } = source
  const expected = weights ? { ...identity, weights } : identity
  requireWalk(
    record.scenario === scenario && same(record.identity, expected),
    'Walk settings or controller changed'
  )
  if (scenario === 'compound') {
    if (weights) await verifyCompoundPolicy(record, weights)
    else await verifyCompoundOriginal(record)
  } else if (isSurface(scenario)) {
    if (weights) await verifySurfacePolicy(record, weights)
    else await verifyRunOriginal(record)
    // The verified source is in the translating frame. Score in world space,
    // exactly as in the original evidence view.
    return surfaceView({ original: record }).original
  } else {
    await verify(record)
    if (scenario === 'slip')
      requireWalk(
        record.rows.some((r) => r.slick && r.contacts.length),
        'No low-grip contact'
      )
  }
  return record
}

export function policySplit(base, candidate) {
  let firstRequest = null,
    firstMotor = null,
    firstMotion = null
  const end = base.rows.length - 1
  for (let i = 0; i <= end; i++) {
    const a = base.rows[i],
      b = candidate.rows[i]
    if (firstRequest === null && i < end && a.obs[48] !== b.obs[48]) firstRequest = i
    if (firstRequest === null && i < end)
      requireWalk(same(a, b), 'Different traces before a change in speed')
    if (!same(a.qpos, b.qpos) || !same(a.qvel, b.qvel)) {
      requireWalk(
        firstMotor !== null && firstMotor < i,
        'Motion changed before a different motor target'
      )
      firstMotion = i
      break
    }
    for (const field of ['act', 'warm', 'sensed', 'xpos', 'xquat', 'deckQpos'])
      requireWalk(same(a[field], b[field]), 'State changed before motion')
    if (i === end) break
    if (same(a.obs, b.obs))
      requireWalk(same(a.action, b.action), 'Different actions on identical observations')
    if (firstMotor === null && !same(a.ctrl, b.ctrl)) {
      requireWalk(
        firstRequest !== null && i > firstRequest,
        'Motor target changed before the request left the queue'
      )
      firstMotor = i
    }
  }
  return { firstRequest, firstMotor, firstMotion }
}

// Theater playback is session-local. Do not put the full state in JSON
// reports or retain the last trial once the caller drops the report.
const pairs = new WeakMap()
export const walkPair = (report) => pairs.get(report)

export async function testWalk(
  current,
  bytes,
  simulate,
  { active = () => true, progress = () => {} } = {}
) {
  requireWalk(personalWalk(current), 'Choose a single walk in the playground')
  const source = current.surface?.original ?? current.original
  const model = await identify(bytes)
  const original = await checkRecord(source, source, null)
  const checkActive = () => requireWalk(active(), 'Check cancelled')
  async function run(weights, step) {
    checkActive()
    progress(step)
    const record = await simulate(...structuredClone(request(source, weights)))
    checkActive()
    return checkRecord(record, source, weights)
  }
  const base = observe(original, await run(null, 1))
  const updated = await run(model.gains, 2)
  const split = policySplit(original, updated)
  const candidate = observe(updated, await run(model.gains, 3))
  const requested = split.firstRequest
  const end = original.rows.length - 1
  // Terminal samples have no command sent to the motors. The last plotted
  // speed is the last applied request, not a prediction beyond the walk.
  const speeds = updated.rows
    .filter((r) => r.tick % sampleEvery === 0)
    .map((r) => updated.rows[Math.min(r.tick, end - 1)].obs[48])
  const report = {
    suite: 'aftermath-current-walk-v1',
    model,
    scenario: source.scenario,
    identity: structuredClone(source.identity),
    hz: HZ,
    end,
    sampleEvery,
    onsetTick: source.scenario === 'clean' ? null : original.identity.at,
    base,
    candidate,
    ...split,
    firstSpeed: requested === null ? null : updated.rows[requested].obs[48],
    speeds
  }
  pairs.set(report, { base: original, candidate: updated })
  return report
}
