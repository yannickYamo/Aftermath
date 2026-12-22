import protocol from '../experiments/recovery/protocol.json' with { type: 'json' }
import runtime from '../backend/runtime.lock.json' with { type: 'json' }
import assets from '../backend/assets.lock.json' with { type: 'json' }
import { END, HZ, SCENARIOS } from './contract.js'
import { describe } from './evidence.js'
import { verify } from './comparison.js'
import { identify } from './policy-lab-model.js'

export const developmentAt = 78
export const suite = 'microduck-smoke-v1'
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)
const requireCheck = (ok, message) => {
  if (!ok) throw Error(message)
}
export const sampleEvery = 5

export function observe(run, repeat) {
  return summarizeRun(run, repeat.traceHash)
}

// A replay can compare against the hash of the original null run even
// after its high-frequency state has been discarded.
export function summarizeRun(run, repeatHash) {
  requireCheck(run.traceHash === repeatHash, 'Unchanged repeat failed')
  const { fall, completed, x, lateral } = describe(run.rows)
  // Plot samples retain signed millimeters. Classify from full precision only.
  // Normalize rounded −0 to 0, as in the serialized JSON evidence.
  const mm = (value) => Math.round(1000 * value) + 0
  const samples = run.rows
    .filter((r) => r.tick % sampleEvery === 0)
    .map((r) => [mm(r.qpos[0]), mm(r.qpos[1])])
  return { hash: run.traceHash, repeat: repeatHash, completed, fall, x, lateral, samples }
}

function timing(values) {
  requireCheck(
    values.length && values.every((n) => Number.isFinite(n) && n >= 0),
    'Invalid inference timing'
  )
  const sorted = values.toSorted((a, b) => a - b)
  const rank = (p) => sorted[Math.ceil(sorted.length * p) - 1]
  return { n: values.length, p50: rank(0.5), p95: rank(0.95), p99: rank(0.99) }
}

export async function benchmark(
  bytes,
  simulate,
  { selection = 'all', progress = () => {}, active = () => true } = {}
) {
  const model = await identify(bytes)
  const cases = selection === 'all' ? SCENARIOS : [selection]
  requireCheck(
    cases.every((s) => SCENARIOS.includes(s)),
    'Unknown policy test'
  )
  requireCheck(
    protocol.train.includes(developmentAt) &&
      !protocol.locked.includes(developmentAt) &&
      !protocol.validation.includes(developmentAt),
    'Expected a development timing'
  )
  const results = []
  const latency = { base: [], candidate: [] }
  let current = 0
  for (const scenario of cases) {
    const step = (info) => progress({ ...info, current: ++current, total: cases.length * 4 })
    results.push(
      await measurePair(model, simulate, scenario, developmentAt, {
        active,
        progress: step,
        latency
      })
    )
  }
  const count = (role) => results.filter((r) => r[role].completed).length
  const lost = results.filter((r) => r.change === 'loss').map((r) => r.scenario)
  const addedFalls = results
    .filter((r) => r.base.fall === null && r.candidate.fall !== null)
    .map((r) => r.scenario)
  const outcome = {
    base: count('base'),
    candidate: count('candidate'),
    lost,
    addedFalls,
    status:
      lost.length || addedFalls.length
        ? 'Regression'
        : results.every((r) => r.firstMotion === null)
          ? 'No motion change'
          : 'No regression observed'
  }
  const evidence = {
    suite,
    model,
    selection,
    onsetTick: developmentAt,
    hz: HZ,
    end: END,
    sampleEvery,
    robotRevision: assets.revision,
    velstand: runtime['velstand.onnx'][1],
    mujoco: runtime['mujoco.wasm'][1],
    outcome,
    results
  }
  return {
    evidence,
    velstandInferenceMs: { base: timing(latency.base), candidate: timing(latency.candidate) }
  }
}

// Both the five example checks and the separate development fleet use the
// same simulator, command, repeat checks and full-precision finish rule.
export async function measurePair(model, simulate, scenario, at, { active, progress, latency }) {
  async function once(role, repeat) {
    requireCheck(active(), 'Check cancelled')
    progress({ scenario, role, repeat })
    const options = pairOptions(model, role, scenario, at)
    const run = await simulate(scenario, structuredClone(options))
    requireCheck(active(), 'Check cancelled')
    await validateRun(run, scenario, options)
    requireCheck(
      Array.isArray(run.latency) && run.latency.length === END,
      'Missing inference timing'
    )
    latency?.[role].push(...run.latency)
    return run
  }
  const a = await once('base', false)
  const base = observe(a, await once('base', true))
  const b = await once('candidate', false)
  const candidate = observe(b, await once('candidate', true))
  return summarizePair(scenario, a, b, base, candidate)
}

export function pairOptions(model, role, scenario, at) {
  return {
    at,
    forceN: 8,
    friction: 0.05,
    lagTicks: 8,
    ...protocol.conditions[scenario],
    weights: role === 'base' ? null : model.gains
  }
}

export async function validateRun(run, scenario, options) {
  await verify(run)
  requireCheck(
    run.scenario === scenario &&
      same(run.identity.command, [0.2, 0, 0]) &&
      run.identity.lagSteps === 4 &&
      Object.keys(options).every((k) => same(run.identity[k], options[k])),
    'Unexpected policy or condition'
  )
  if (run.rows.some((r) => r.slick))
    requireCheck(
      run.rows.some((r) => r.slick && r.contacts.length),
      'No low grip contact'
    )
  requireCheck(
    run.rows.every((r) =>
      r.contacts.every((f) => Math.abs(f - (r.slick ? options.friction : 1)) < 1e-9)
    ),
    'Unexpected mixed friction'
  )
}

export function summarizePair(scenario, a, b, base, candidate) {
  requireCheck(
    same({ ...a.identity, weights: b.identity.weights }, b.identity) &&
      ['qpos', 'qvel', 'act', 'warm', 'sensed'].every((k) => same(a.rows[0][k], b.rows[0][k])),
    'Different model or reset state'
  )
  const firstRequest = a.rows.slice(0, END).findIndex((r, i) => r.obs[48] !== b.rows[i].obs[48])
  const firstMotion = a.rows.findIndex(
    (r, i) => !same(r.qpos, b.rows[i].qpos) || !same(r.qvel, b.rows[i].qvel)
  )
  if (firstMotion >= 0)
    requireCheck(
      firstRequest >= 0 && firstMotion > firstRequest,
      'Motion changed before a different command'
    )
  const change =
    base.completed === candidate.completed ? 'same' : candidate.completed ? 'gain' : 'loss'
  return {
    scenario,
    condition: protocol.conditions[scenario],
    base,
    candidate,
    change,
    firstRequest: firstRequest < 0 ? null : firstRequest,
    firstMotion: firstMotion < 0 ? null : firstMotion
  }
}
