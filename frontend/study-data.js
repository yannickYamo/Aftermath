// Read-only evaluation results. Pair within one schedule using the actual
// disturbance and onset. Row order differs between studies and controllers.
import severe from '../reports/robustness.json' with { type: 'json' }
import moderate from '../reports/recovery.json' with { type: 'json' }
import { followupTrials, lossGroups, studies } from './studies.js'
import { HZ, SCENARIOS } from './contract.js'

const sources = { moderate: moderate.trials, severe: severe.trials, followup: followupTrials }
export const controllerLabels = {
  base: 'Current',
  rule: 'Rule',
  learned: 'Prior',
  prior: 'Prior',
  candidate: 'Update'
}
const key = ({ scenario, at }) => scenario + '/' + at

export function pairTrials(rows, policy) {
  const index = (role) => {
    const selected = rows.filter((r) => r.policy === role)
    const map = new Map(selected.map((r) => [key(r), r]))
    if (!map.size || map.size !== selected.length) throw Error('Missing or duplicate trial')
    return map
  }
  const baseRuns = index('base')
  const runs = index(policy)
  if (runs.size !== baseRuns.size) throw Error('Unpaired trial count')
  return Array.from(baseRuns, ([id, base]) => {
    const run = runs.get(id)
    if (!run) throw Error('Unmatched condition or onset')
    for (const row of [base, run]) {
      if (
        !SCENARIOS.includes(row.scenario) ||
        !Number.isInteger(row.at) ||
        !Number.isFinite(row.x) ||
        !Number.isFinite(row.y) ||
        !(row.fallAt === null || Number.isInteger(row.fallAt)) ||
        row.success !== (row.fallAt === null && row.x >= 0.45 && Math.abs(row.y) < 0.2)
      )
        throw Error('Inconsistent study outcome')
    }
    const outcome = run.success === base.success ? 'same' : run.success ? 'gain' : 'loss'
    return { base, run, outcome }
  }).sort(
    (a, b) =>
      SCENARIOS.indexOf(a.run.scenario) - SCENARIOS.indexOf(b.run.scenario) || a.run.at - b.run.at
  )
}

function summary(policy, pairs) {
  return {
    policy,
    pairs,
    n: pairs.length,
    completed: pairs.filter((p) => p.run.success).length,
    gained: pairs.filter((p) => p.outcome === 'gain').length,
    lost: pairs.filter((p) => p.outcome === 'loss').length
  }
}

export function studyData(study) {
  if (!Object.hasOwn(sources, study)) throw Error('Unknown study')
  const rows = sources[study]
  return Object.keys(studies[study].weights).map((policy) => summary(policy, pairTrials(rows, policy)))
}

// The historical reports include a clean check for every controller. Keep
// those rows replayable and exportable without counting them as missions.
// Filter by condition rather than subtracting one success from every score.
export function missionData(study, source = studyData(study)) {
  if (!Object.hasOwn(sources, study)) throw Error('Unknown study')
  const cleanChecks = study === 'followup' ? 0 : 1
  return source.map(({ policy, pairs }) => {
    const clean = pairs.filter((p) => p.run.scenario === 'clean')
    const missions = pairs.filter((p) => p.run.scenario !== 'clean')
    if (clean.length !== cleanChecks || clean.some((p) => !p.base.success || !p.run.success))
      throw Error('Unexpected clean comparison')
    return { ...summary(policy, missions), clean: clean[0] }
  })
}

export function filterPairs(pairs, condition, outcome) {
  return pairs.filter(
    (p) =>
      (condition === 'all' || p.run.scenario === condition) &&
      (outcome === 'all' || (outcome === 'fall' ? p.run.fallAt !== null : p.outcome === outcome))
  )
}

// A replay button must open this exact comparison, never a nearby example.
export function lossReplay(study, pair) {
  if (pair.outcome !== 'loss' || pair.run.policy !== 'candidate') return
  const item = lossGroups[study]?.find(
    (r) => r.candidate.traceHash === pair.run.traceHash && r.base.traceHash === pair.base.traceHash
  )
  if (!item) throw Error('Missing matched replay')
  return item.index + 1
}

export function trialCSV(study, pairs) {
  const fields = ['completed', 'forward_m', 'lateral_m', 'fall_onset_s', 'trace_sha256']
  const measurements = (r) => [
    r.success,
    r.x,
    r.y,
    r.fallAt === null ? '' : r.fallAt / HZ,
    r.traceHash ?? ''
  ]
  const header = [
    'study',
    'controller',
    'condition',
    'onset_s',
    'push_N',
    'friction',
    'lag_ms',
    'change_vs_base',
    ...fields.map((f) => 'base_' + f),
    ...fields
  ]
  const rows = pairs.map(({ run, base, outcome }) => {
    const { policy, scenario, at } = run
    const settings = studies[study].conditions[scenario] ?? {}
    const active = (s) => scenario === s || scenario === 'combined'
    return [
      study,
      policy,
      scenario,
      scenario === 'clean' ? '' : at / HZ,
      active('push') ? (settings.forceN ?? 8) : 0,
      active('slip') ? (settings.friction ?? 0.05) : 1,
      active('delay') ? ((settings.lagTicks ?? 8) * 1000) / HZ : 0,
      outcome,
      ...measurements(base),
      ...measurements(run)
    ]
  })
  return [header, ...rows].map((row) => row.join(',')).join('\r\n') + '\r\n'
}
