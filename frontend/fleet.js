// A deterministic rollout rehearsal. Episodes are paired by condition and onset.
// Keep the scope of exposure separate from the evidence available in shadow.
import { releaseDecision } from './release-decision.js'
import { studyData, lossReplay } from './study-data.js'
import { studies } from './studies.js'
import { describe } from './evidence.js'
import { HZ } from './contract.js'

export const stages = [0, 5, 25, 100]
const count = (items, check) => items.filter(check).length
const extraFall = ({ base, run }) => base.fallAt == null && run.fallAt != null
const loss = (p) => p.outcome === 'loss'

// Order only the exposure, never the stored mission IDs or the study itself.
// Stride samples every fourth timing before filling the other three offsets.
// No order consults an outcome, and a complete timing block always travels together.
export const orders = {
  early: 'Earliest first',
  late: 'Latest first',
  spread: 'Spread across timings'
}

export function fleetStudy(study, order = 'early') {
  if (!Object.hasOwn(orders, order)) throw Error('Unknown timing order')
  if (!['moderate', 'followup'].includes(study)) throw Error('Unknown fleet schedule')
  const report = releaseDecision()
  const rows = studyData(study)
    .find((p) => p.policy === 'candidate')
    .pairs.filter(({ run }) => run.scenario !== 'clean')
    .sort((a, b) => a.run.at - b.run.at)
  const conditions = [...new Set(rows.map((p) => p.run.scenario))]
  const starts = [...new Set(rows.map((p) => p.run.at))]
  if (starts.length !== 20 || rows.length !== starts.length * conditions.length)
    throw Error('Expected 20 complete blocks')
  const missions = rows.map((p, index) => ({
    ...p,
    number: index + 1,
    replay: lossReplay(study, p),
    extraFall: extraFall(p),
    alert: loss(p) || extraFall(p)
  }))
  const schedule = [...starts]
  if (order === 'late') schedule.reverse()
  if (order === 'spread') schedule.sort((a, b) => (starts.indexOf(a) % 4) - (starts.indexOf(b) % 4))
  const ordered = schedule.flatMap((at) => missions.filter((m) => m.run.at === at))
  return { study, missions, conditions, starts, order, ordered, release: report.decision }
}

export function cohort(fleet, percent) {
  if (!stages.includes(percent)) throw Error('Unknown rollout stage')
  const { missions, conditions } = fleet
  const size = (missions.length * percent) / 100
  const sample = fleet.ordered.slice(0, percent === 0 ? missions.length : size)
  const alerts = sample.filter((p) => p.alert)
  const rollback = percent > 0 && alerts.length > 0
  const groups = conditions.map((scenario) => {
    const group = sample.filter((p) => p.run.scenario === scenario)
    return {
      scenario,
      n: group.length,
      base: count(group, (p) => p.base.success),
      candidate: count(group, (p) => p.run.success),
      losses: count(group, loss),
      newFalls: count(group, extraFall),
      alerts: group.filter((p) => p.alert).map((p) => p.number)
    }
  })
  return {
    percent,
    n: sample.length,
    missionNumbers: sample.map((p) => p.number),
    base: count(sample, (p) => p.base.success),
    candidate: count(sample, (p) => p.run.success),
    gains: count(sample, (p) => p.outcome === 'gain'),
    losses: count(sample, loss),
    newFalls: count(sample, extraFall),
    alerts: alerts.map((p) => p.number),
    groups,
    rollback,
    active: rollback ? 0 : size
  }
}

export function startFleet(study = 'moderate', order = 'early') {
  const fleet = fleetStudy(study, order)
  return { fleet, history: [{ action: 'shadow', source: 'study', ...cohort(fleet, 0) }] }
}

export function rehearse(state, action) {
  const { history, fleet } = state
  const last = history.at(-1)
  if (action === 'reset') return startFleet(fleet.study, fleet.order)
  if (last.rollback || last.action === 'withdraw')
    throw Error('Start a fresh rehearsal after rollback')
  let percent
  if (action === 'advance') percent = stages[stages.indexOf(last.percent) + 1]
  else if (action === 'withdraw' && last.active > 0) percent = 0
  else throw Error('Unavailable rehearsal step')
  const event = { action, source: 'study', ...cohort(fleet, percent) }
  return { fleet, history: [...history, event] }
}

// Commit a whole timing block only after both roles reproduce every added
// mission. Retained missions have already passed this check. The worker is
// serial, so cancellation costs at most the one walk already integrating.
export async function advanceVerified(state, load, active, progress) {
  const previous = state.history.at(-1)
  if (previous.active && previous.source !== 'verified')
    throw Error('Start a fresh live test before adding missions')
  const next = rehearse(state, 'advance')
  const stage = next.history.at(-1)
  const added = next.fleet.ordered.slice(previous.active, stage.n)
  const total = added.length * 2
  let checked = 0
  for (const mission of added) {
    for (const expected of [mission.base, mission.run]) {
      if (!active()) return
      const { scenario, at, policy } = expected
      const { conditions, weights } = studies[next.fleet.study]
      progress({ checked, total, number: mission.number, scenario, policy })
      const walk = await load(scenario, { at, weights: weights[policy], ...conditions[scenario] })
      if (!active()) return
      const result = describe(walk.rows)
      if (
        walk.traceHash !== expected.traceHash ||
        walk.scenario !== scenario ||
        walk.identity.at !== at ||
        result.x !== expected.x ||
        result.lateral !== expected.y ||
        result.fall !== expected.fallAt ||
        result.completed !== expected.success
      )
        throw Error('Fleet rerun differs from the saved study')
      checked++
    }
  }
  stage.source = 'verified'
  stage.verifiedAdded = added.map((m) => m.number)
  return next
}

// Spotlight a useful example without mistaking selection for the whole group.
// Show the most affected lane in shadow, the reason for a stop after a rollback,
// or an improvement in the newly added missions while the guard stays clear.
export function focusMission({ fleet, history }) {
  const stage = history.at(-1)
  const sample = fleet.ordered.slice(0, stage.n)
  if (!stage.percent) {
    const worst = stage.groups.reduce((a, b) => (a.alerts.length >= b.alerts.length ? a : b))
    return sample.find((p) => p.run.scenario === worst.scenario && p.alert) ?? sample[0]
  }
  const added = sample.slice(history.at(-2)?.active ?? 0)
  return (
    added.find((p) => p.replay != null) ??
    added.find((p) => p.alert) ??
    added.find((p) => p.outcome === 'gain') ??
    added[0]
  )
}

// Reuse the same guard for the timing sensitivity comparison. A row shows
// the first stopped cohort, never a stage that the rollout could not reach.
export function orderReview(study) {
  return Object.keys(orders).map((order) => {
    let state = startFleet(study, order)
    while (!state.history.at(-1).rollback && state.history.at(-1).percent < 100)
      state = rehearse(state, 'advance')
    const { percent, n, base, candidate, alerts } = state.history.at(-1)
    return { order, percent, n, base, candidate, alerts }
  })
}

export function fleetReport({ fleet, history }) {
  return {
    schema: 'aftermath.fleet.v1',
    study: fleet.study,
    release: fleet.release,
    hz: HZ,
    mode: 'simulation rehearsal only',
    order: fleet.order,
    timingReview: orderReview(fleet.study),
    selection:
      orders[fleet.order] +
      '. Every timing includes all conditions. Shadow scores all missions with no exposure.',
    guard: 'Withdraw the candidate on any lost completion or new fall. Cohorts are cumulative.',
    settings: studies[fleet.study].conditions,
    supervisors: { base: null, candidate: studies[fleet.study].weights.candidate },
    history,
    missions: fleet.missions.map(({ number, base, run, outcome, extraFall, replay }) => ({
      number,
      scenario: run.scenario,
      at: run.at,
      base,
      candidate: run,
      outcome,
      extraFall,
      replay
    }))
  }
}

// Only permit identities in the two measured schedules. The caller still
// verifies the full replay trace against the selected policy's pinned digest.
export function verifiedMissionOptions({ study, scenario, at, policy }) {
  const fleet = fleetStudy(study)
  const mission = fleet.missions.find((p) => p.run.scenario === scenario && p.run.at === at)
  if (!mission || !['base', 'candidate'].includes(policy)) throw Error('Unknown fleet mission')
  const expected = policy === 'base' ? mission.base : mission.run
  const { conditions, weights } = studies[study]
  return {
    options: { at, weights: weights[policy], ...conditions[scenario] },
    expectedHash: expected.traceHash
  }
}
