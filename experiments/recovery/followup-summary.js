import assert from 'node:assert/strict'
import plan from './followup.json' with { type: 'json' }
import { END, HZ } from '../../frontend/contract.js'

const { onsets, conditions, draws, bootstrapSeed } = plan
const roles = Object.keys(plan.weights)
const key = (role, at, scenario) => [role, at, scenario].join('/')
function check(r) {
  const {
    at,
    scenario,
    role,
    original,
    control,
    clean,
    first,
    x,
    y,
    success,
    loss,
    stable,
    fall,
    afterFall
  } = r
  assert.ok(onsets.includes(at) && roles.includes(role) && conditions.includes(scenario))
  for (const hash of [original, clean]) assert.match(hash, /^[0-9a-f]{64}$/)
  assert.equal(original, control)
  assert.notEqual(original, clean)
  assert.ok(Number.isInteger(first) && first >= at + (scenario === 'delay' ? 2 : 1) && first <= END)
  assert.ok([x, y, r.velocityRmseMps].every(Number.isFinite) && r.velocityRmseMps >= 0)
  assert.equal(success, fall === null && x >= 0.45 && Math.abs(y) < 0.2)
  for (const tick of [loss, stable, fall, afterFall])
    assert.ok(tick === null || (Number.isInteger(tick) && tick >= 0 && tick <= END))
  if (fall !== null) assert.ok(loss !== null && fall >= loss && fall <= END - 4)
  if (stable !== null) assert.ok(loss !== null && stable >= loss + 5 + HZ / 2)
  if (afterFall !== null)
    assert.ok(
      fall !== null && stable !== null && afterFall >= stable && afterFall >= fall + 5 + HZ / 2
    )
  assert.equal(r.stabilizationS, stable === null ? null : (stable - loss) / HZ)
}

// A draw keeps all scenarios at an onset together, including the matched baseline.
function interval(deltas) {
  let seed = bootstrapSeed
  const samples = new Float64Array(draws)
  for (let i = 0; i < draws; i++) {
    let sum = 0
    for (let j = 0; j < deltas.length; j++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
      sum += deltas[Math.floor((seed * deltas.length) / 2 ** 32)]
    }
    samples[i] = (100 * sum) / deltas.length
  }
  samples.sort()
  return [0.025, 0.975].map((q) => samples[Math.ceil(draws * q) - 1])
}

export function summarizeFollowup(rows) {
  const map = new Map()
  const originals = new Set()
  const references = new Map()
  for (const r of rows) {
    check(r)
    const id = key(r.role, r.at, r.scenario)
    assert.ok(!map.has(id), 'Duplicate timing')
    map.set(id, r)
    assert.ok(!originals.has(r.original), 'Reused disturbed trace')
    originals.add(r.original)
    // The three disturbances at one timing share the same clean identity.
    const group = r.role + '/' + r.at
    if (references.has(group))
      assert.equal(r.clean, references.get(group), 'Inconsistent clean trace')
    references.set(group, r.clean)
  }
  assert.equal(map.size, roles.length * conditions.length * onsets.length)
  assert.equal(new Set(references.values()).size, references.size, 'Reused clean trace')
  for (const clean of references.values())
    assert.ok(!originals.has(clean), 'Clean trace also disturbed')
  function summarize(role, scenarios) {
    const trials = rows.filter((r) => r.role === role && scenarios.includes(r.scenario))
    const count = (fn) => trials.filter(fn).length
    const delta = (r) => Number(r.success) - Number(map.get(key('base', r.at, r.scenario)).success)
    const blocks = onsets.map(
      (at) =>
        scenarios.reduce((sum, s) => sum + delta(map.get(key(role, at, s))), 0) / scenarios.length
    )
    const times = trials
      .filter((r) => r.stable !== null)
      .map((r) => r.stabilizationS)
      .sort((a, b) => a - b)
    const mid = Math.floor(times.length / 2)
    const medianS = times.length
      ? (times[mid] + times[Math.floor((times.length - 1) / 2)]) / 2
      : null
    return {
      role,
      n: trials.length,
      completed: count((r) => r.success),
      leaned: count((r) => r.loss !== null),
      stable: times.length,
      medianS,
      stableAndCompleted: count((r) => r.stable !== null && r.success),
      falls: count((r) => r.fall !== null),
      afterFall: count((r) => r.afterFall !== null),
      wins: count((r) => delta(r) > 0),
      losses: count((r) => delta(r) < 0),
      paired95Pp: role === 'base' ? null : interval(blocks)
    }
  }
  return {
    overall: roles.map((r) => summarize(r, conditions)),
    byScenario: Object.fromEntries(conditions.map((s) => [s, roles.map((r) => summarize(r, [s]))]))
  }
}
