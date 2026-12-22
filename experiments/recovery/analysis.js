import { AT, END } from '../../frontend/contract.js'
import { summarize } from '../evaluate.js'
import protocol from './protocol.json' with { type: 'json' }

const controls = Object.keys(protocol.controls)
const policies = [...controls, 'candidate']
const scenarios = Object.keys(protocol.conditions)
const disturbances = scenarios.filter((name) => name !== 'clean')
const timings = (scenario) => (scenario === 'clean' ? [AT] : protocol.locked)

function pairedGroups(trials) {
  const perPolicy = 1 + disturbances.length * protocol.locked.length
  if (!Array.isArray(trials) || trials.length !== perPolicy * policies.length)
    throw Error('Incomplete recovery study')

  const byPolicy = new Map(policies.map((policy) => [policy, new Map()]))
  const hashes = new Map(policies.map((policy) => [policy, new Set()]))
  for (const trial of trials) {
    const { scenario, policy, at, x, y, fallAt, success, traceHash } = trial ?? {}
    if (!byPolicy.has(policy) || !scenarios.includes(scenario) || !timings(scenario).includes(at))
      throw Error('Off-schedule trial')
    const key = scenario + '/' + at
    const tasks = byPolicy.get(policy)
    if (tasks.has(key)) throw Error('Duplicate paired task')
    if (typeof traceHash !== 'string' || !/^[a-f0-9]{64}$/.test(traceHash))
      throw Error('Invalid trace digest')
    if (hashes.get(policy).has(traceHash)) throw Error('Trace reused across tasks')
    if (
      !Number.isFinite(x) ||
      !Number.isFinite(y) ||
      (fallAt !== null && (!Number.isInteger(fallAt) || fallAt < 0 || fallAt > END - 4)) ||
      success !== (fallAt === null && x >= 0.45 && Math.abs(y) < 0.2)
    )
      throw Error('Inconsistent task outcome')
    tasks.set(key, trial)
    hashes.get(policy).add(traceHash)
  }

  // Exact cardinality plus unique, in-schedule keys guarantees full coverage.
  return (scenario, policy) =>
    timings(scenario).map((at) => byPolicy.get(policy).get(scenario + '/' + at))
}

// Each draw samples onset indices, carrying all four disturbances and both
// controllers together. Reuse the same draws for all three comparisons.
function bootstrap(blocks) {
  let seed = protocol.bootstrapSeed
  const draws = new Float64Array(10_000)
  const n = blocks.length * disturbances.length
  for (let i = 0; i < draws.length; i++) {
    let sum = 0
    for (let j = 0; j < blocks.length; j++) {
      seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
      sum += blocks[Math.floor((seed / 2 ** 32) * blocks.length)]
    }
    draws[i] = sum / n
  }
  draws.sort()
  const percentile = (p) => draws[Math.ceil(p * draws.length) - 1]
  return { low: percentile(0.025), high: percentile(0.975) }
}

function comparison(group, policy) {
  const blocks = protocol.locked.map(() => 0)
  let wins = 0,
    losses = 0
  for (const scenario of disturbances) {
    const reference = group(scenario, policy)
    group(scenario, 'candidate').forEach((trial, i) => {
      const difference = Number(trial.success) - Number(reference[i].success)
      if (difference > 0) wins++
      if (difference < 0) losses++
      blocks[i] += difference
    })
  }
  const delta = (wins - losses) / (blocks.length * disturbances.length)
  return { policy, wins, losses, delta, ...bootstrap(blocks) }
}

export function analyze(trials) {
  const group = pairedGroups(trials)
  const cells = scenarios.flatMap((scenario) => {
    const baseline = group(scenario, 'base')
    return policies.map((policy) => summarize(group(scenario, policy), baseline))
  })
  if (cells.some((c) => !Number.isFinite(c.meanX))) throw Error('Invalid mean distance')
  const totals = policies.map((policy) => {
    const slices = cells.filter((c) => c.policy === policy)
    return {
      policy,
      n: slices.reduce((n, c) => n + c.n, 0),
      success: slices.reduce((n, c) => n + c.success, 0),
      worst: Math.min(...slices.map((c) => c.success / c.n))
    }
  })
  const comparisons = controls.map((policy) => comparison(group, policy))

  const total = (policy) => totals.find((t) => t.policy === policy).success
  const beatsAll = controls.every((policy) => total('candidate') > total(policy))
  const protectedSlices = scenarios.every((scenario) => {
    const cell = (policy) => cells.find((c) => c.scenario === scenario && c.policy === policy)
    const base = cell('base')
    const candidate = cell('candidate')
    return (
      candidate.success > 0 &&
      candidate.losses === 0 &&
      candidate.success >= base.success &&
      candidate.falls <= base.falls
    )
  })
  const recommendation = beatsAll && protectedSlices ? 'Review' : 'Hold'
  return { cells, totals, comparisons, recommendation }
}
