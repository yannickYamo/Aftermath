import followup from '../reports/followup.json' with { type: 'json' }
import locked from '../reports/recovery.json' with { type: 'json' }
import severeHashes from '../reports/severe-examples.json' with { type: 'json' }
import severe from './results.json' with { type: 'json' }
import moderate from './recovery.json' with { type: 'json' }
import protocol from '../experiments/recovery/protocol.json' with { type: 'json' }

export const studies = {
  severe: {
    label: 'Severe',
    result: severe,
    conditions: {},
    weights: { base: null, rule: severe.rule, learned: severe.weights }
  },
  moderate: {
    label: 'Moderate',
    result: moderate,
    conditions: protocol.conditions,
    weights: { ...protocol.controls, candidate: moderate.weights }
  },
  followup: {
    label: 'Follow-up',
    weights: followup.plan.weights,
    conditions: Object.fromEntries(followup.plan.conditions.map((s) => [s, followup.plan.settings]))
  }
}

// Normalize only the fields needed by replay. Keep the original locked studies independent.
export const followupTrials = followup.rows.map(({ role, original, control, fall, ...row }) => {
  if (!original || original !== control) throw Error('Unmatched follow-up control')
  return { ...row, control, policy: role, traceHash: original, fallAt: fall }
})
const trials = { moderate: locked.trials, followup: followupTrials }

export const examples = Object.entries(studies).flatMap(([study, { result }]) =>
  (result?.cells ?? []).map((cell) => ({ ...cell, study }))
)

export function trial(index) {
  const cell = examples[index]
  if (!cell) throw Error('Unknown study cell')
  const { conditions, weights } = studies[cell.study]
  if (!Object.hasOwn(weights, cell.policy)) throw Error('Unknown controller')
  return {
    cell,
    options: { at: cell.at, weights: weights[cell.policy], ...conditions[cell.scenario] }
  }
}

// Call after validating the record's own digest. The severe study only saved
// endpoints. Pin its 15 representative traces separately from two matching
// builds of 15ce6b1, each checked against the original study outcomes.
export function assertStudyTrace(index, record) {
  const { study, scenario, policy, at } = trial(index).cell
  const expected =
    study === 'severe'
      ? severeHashes[[scenario, policy, at].join('/')]
      : trials[study].find((t) => t.scenario === scenario && t.policy === policy && t.at === at)
          ?.traceHash
  if (
    !expected ||
    record.traceHash !== expected ||
    record.scenario !== scenario ||
    record.identity.at !== at
  ) {
    throw Error('The replay differs from the study. This example is unavailable.')
  }
}

// A lost task links to both full episodes. These controllers are enabled from
// reset, so this is a paired outcome and cannot enter the disturbance fork.
function appendLosses(study) {
  const pairs = []
  const rows = trials[study]
  for (const candidate of rows.filter((r) => r.policy === 'candidate' && !r.success)) {
    const { scenario, at } = candidate
    const base = rows.find((r) => r.policy === 'base' && r.scenario === scenario && r.at === at)
    if (!base?.success) continue
    const index = examples.length
    for (const [i, episode] of [base, candidate].entries()) {
      examples.push({ study, scenario, at, policy: episode.policy, partner: index + 1 - i })
    }
    pairs.push({ scenario, at, index, base, candidate })
  }
  return pairs
}

export const regressions = appendLosses('moderate')
export const followupLosses = appendLosses('followup')
export const lossGroups = { moderate: regressions, followup: followupLosses }

// Each column in the comparison is the same onset tick, even where two
// neighboring trials in the shuffled schedule ran far apart in time.
export function pairedOutcomes() {
  const rows = trials.moderate
  const cells = moderate.cells.filter((c) => c.policy === 'candidate' && c.scenario !== 'clean')
  const ticks = rows
    .filter((r) => r.policy === 'base' && r.scenario === cells[0].scenario)
    .map((r) => r.at)
    .sort((a, b) => a - b)
  if (new Set(ticks).size !== ticks.length) throw Error('Duplicate timing in paired study')
  return cells.map(({ scenario, n, wins, losses }) => {
    const outcomes = ticks.map((at) => {
      const pair = rows.filter((r) => r.scenario === scenario && r.at === at)
      function completed(policy) {
        const runs = pair.filter((r) => r.policy === policy)
        if (runs.length !== 1 || typeof runs[0].success !== 'boolean')
          throw Error('Missing or ambiguous paired walk')
        return runs[0].success
      }
      return { at, change: Number(completed('candidate')) - Number(completed('base')) }
    })
    if (
      outcomes.length !== n ||
      outcomes.filter((r) => r.change === 1).length !== wins ||
      outcomes.filter((r) => r.change === -1).length !== losses
    )
      throw Error('Paired outcomes differ from the study')
    return { scenario, wins, losses, outcomes }
  })
}
