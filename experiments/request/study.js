import assert from 'node:assert/strict'
import { END } from '../../frontend/contract.js'
import { verify } from '../../frontend/comparison.js'
import { score } from '../evaluate.js'
import { random } from '../recovery/method.js'
import prior from '../../reports/followup.json' with { type: 'json' }
import plan from './plan.json' with { type: 'json' }

export const schedule = [
  ...plan.discovery.map(({ at }) => ({ cohort: 'discovery', at })),
  ...plan.prospective.map((at) => ({ cohort: 'prospective', at }))
]
export const options = (at) => ({ ...plan.settings, at, weights: prior.plan.weights.candidate })
const request = Math.fround(plan.speedMps)

// The latch receives only the current proposal. The fixed retrospective
// interventions are scheduled externally and never used as online features.
export function latch(cohort, at) {
  const fixed = plan.discovery.find((c) => c.at === at)
  assert.ok(
    cohort === 'discovery' ? fixed : cohort === 'prospective' && plan.prospective.includes(at)
  )
  let tick = 0,
    fork = null
  const issued = []
  return {
    issued,
    get fork() {
      return fork
    },
    next(proposal) {
      if (
        fork === null &&
        (fixed ? tick === fixed.fork : tick <= plan.lastEligibleTick && proposal === 0)
      )
        fork = tick
      tick++
      const value = fork === null ? proposal : request
      issued.push(value)
      return value
    }
  }
}

function expectedFork({ cohort, at, original }) {
  const proposals = original.issued
  if (cohort === 'prospective') {
    assert.ok(plan.prospective.includes(at))
    const zero = proposals.findIndex((v, t) => t <= plan.lastEligibleTick && v === 0)
    return zero < 0 ? null : zero
  }
  assert.equal(cohort, 'discovery')
  const reference = prior.rows.find(
    (r) => r.role === 'candidate' && r.at === at && r.scenario === plan.scenario
  )
  assert.equal(original.record.traceHash, reference.original, 'Historical run changed')
  assert.equal(reference.original, reference.control)
  const { fork } = plan.discovery.find((c) => c.at === at)
  assert.equal(proposals.findLastIndex((v) => v !== 0) + 1, fork)
  assert.ok(reference.fall !== null && fork < reference.fall)
  return fork
}

export async function checkArm({ record, issued }, at, fork, infer) {
  await verify(record)
  assert.equal(record.scenario, plan.scenario)
  const id = record.identity
  for (const [key, value] of Object.entries({
    ...options(at),
    lagSteps: 4,
    command: [plan.speedMps, 0, 0]
  }))
    assert.deepEqual(id[key], value, 'Wrong trial ' + key)
  assert.equal(issued.length, END)
  for (let t = 0; t < END; t++) {
    const { obs, action } = record.rows[t]
    assert.equal(
      issued[t],
      fork !== null && t >= fork ? request : obs[48],
      'Wrong issued speed at ' + t
    )
    const input = Float32Array.from(obs)
    input[48] = issued[t]
    assert.deepEqual([...infer(input)], action, 'Action disagrees with effective input at ' + t)
  }
  return { traceHash: record.traceHash, ...score(record.rows) }
}

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)
export function changes(a, b, fork) {
  if (fork === null) {
    assert.equal(a.record.traceHash, b.record.traceHash, 'Unexpected change without trigger')
    assert.deepEqual(a.issued, b.issued)
    return { first: null, action: null, target: null }
  }
  const left = a.record.rows,
    right = b.record.rows
  for (let t = 0; t < fork; t++) assert.ok(same(left[t], right[t]), 'Early divergence at ' + t)
  const state = ({ action, ctrl, contacts, ...before }) => before
  assert.deepEqual(state(left[fork]), state(right[fork]), 'Fork state mismatch')
  assert.notEqual(a.issued[fork], b.issued[fork], 'Ineffective request')
  const diff = (...keys) => left.findIndex((row, i) => keys.some((k) => !same(row[k], right[i][k])))
  const action = diff('action'),
    target = diff('ctrl'),
    first = diff('qpos', 'qvel')
  assert.equal(action, fork, 'No immediate decision change')
  assert.equal(target, fork + 1, 'Unexpected actuator timing')
  assert.ok(first > target, 'Missing or premature physical divergence')
  for (let t = fork; t < first; t++) {
    for (const key of ['time', 'qpos', 'qvel', 'act', 'warm', 'sensed', 'xpos', 'xquat', 'tilt'])
      assert.deepEqual(left[t][key], right[t][key], 'Early state change in ' + key)
    if (t < target) assert.deepEqual(left[t].contacts, right[t].contacts)
  }
  return { first, action, target }
}

export async function audit(triplet, infer) {
  const { cohort, at, fork, original, control, alternative } = triplet
  const a = await checkArm(original, at, null, infer)
  const c = await checkArm(control, at, null, infer)
  assert.equal(a.traceHash, c.traceHash, 'Unchanged control mismatch')
  assert.deepEqual(original.issued, control.issued)
  assert.equal(fork, expectedFork(triplet), 'Unexpected trigger')
  const b = await checkArm(alternative, at, fork, infer)
  assert.deepEqual(original.record.identity, alternative.record.identity)
  const delta = changes(original, alternative, fork)
  return {
    cohort,
    at,
    fork,
    ...delta,
    tiltAtForkRad: fork === null ? null : original.record.rows[fork].tilt,
    fallShiftTicks: a.fallAt === null || b.fallAt === null ? null : b.fallAt - a.fallAt,
    original: a,
    control: c,
    alternative: b
  }
}

function counts(rows) {
  const n = rows.length
  const sum = (f) => rows.filter(f).length
  const falls = (r) => r.fallAt !== null
  const transition = (f) => {
    const original = sum((r) => f(r.original)),
      alternative = sum((r) => f(r.alternative))
    return {
      original,
      alternative,
      added: sum((r) => !f(r.original) && f(r.alternative)),
      removed: sum((r) => f(r.original) && !f(r.alternative)),
      deltaPp: (100 * (alternative - original)) / n
    }
  }
  return {
    n,
    triggered: sum((r) => r.fork !== null),
    falls: transition(falls),
    completion: transition((r) => r.success)
  }
}

export function summarize(rows) {
  assert.deepEqual(
    rows.map(({ cohort, at }) => ({ cohort, at })),
    schedule,
    'Incomplete or reordered request study'
  )
  const discovery = counts(rows.filter((r) => r.cohort === 'discovery'))
  const pairs = rows.filter((r) => r.cohort === 'prospective')
  const prospective = counts(pairs)
  const draw = random(plan.bootstrapSeed)
  const samples = Array.from({ length: plan.draws }, () =>
    counts(pairs.map(() => pairs[Math.floor(draw() * pairs.length)]))
  )
  for (const key of ['falls', 'completion']) {
    const values = samples.map((v) => v[key].deltaPp).sort((a, b) => a - b)
    prospective[key].timingIntervalPp = [0.025, 0.975].map(
      (p) => values[Math.ceil(p * plan.draws) - 1]
    )
  }
  return { discovery, prospective }
}
