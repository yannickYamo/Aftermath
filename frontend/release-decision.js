// This view and the offline CLI consume the same locked outcomes. Only the
// moderate protocol can advance a candidate to review. Follow-up is a separate
// stress test and cannot rescue a failed gate.
import { AT, END } from './contract.js'
import { pairTrials, lossReplay } from './study-data.js'
import { trial } from './studies.js'
import protocol from '../experiments/recovery/protocol.json' with { type: 'json' }
import plan from '../experiments/recovery/followup.json' with { type: 'json' }
import locked from '../reports/recovery.json' with { type: 'json' }
import later from '../reports/followup.json' with { type: 'json' }

const digest = (v) => typeof v === 'string' && /^[0-9a-f]{64}$/.test(v)
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)
const count = (rows, test) => rows.filter(test).length

function checkedFollowup(rows) {
  const references = new Map()
  const disturbed = new Set(rows.map((r) => r.original))
  const normalized = rows.map(({ role, original, control, fall, clean, at, scenario, first, ...row }) => {
    if (!digest(original) || control !== original) throw Error('Follow-up repeat mismatch')
    const key = role + '/' + at
    if (!references.has(key)) references.set(key, clean)
    if (!digest(clean) || disturbed.has(clean) || references.get(key) !== clean ||
        !Number.isInteger(first) || first < at + (scenario === 'delay' ? 2 : 1) || first > END)
      throw Error('Invalid follow-up control or split')
    return { ...row, at, scenario, policy: role, traceHash: original, fallAt: fall }
  })
  if (new Set(references.values()).size !== references.size)
    throw Error('Reused clean control across timings or policies')
  return normalized
}

// Check completeness for every comparator, including the rule and prior.
// Dropping the same pair on both sides would otherwise preserve a neat join.
function match(rows, scenarios, onsets, policies) {
  const hashes = new Set()
  for (const { scenario, at, policy, traceHash, fallAt } of rows) {
    if (!scenarios.includes(scenario) || !policies.includes(policy) ||
        !(scenario === 'clean' ? at === AT : onsets.includes(at)))
      throw Error('Off-schedule release trial')
    if (!digest(traceHash) || hashes.has(traceHash)) throw Error('Invalid or reused trial digest')
    hashes.add(traceHash)
    if (fallAt !== null && (!Number.isInteger(fallAt) || fallAt < 0 || fallAt > END - 4))
      throw Error('Invalid fall onset')
  }
  const n = scenarios.reduce((sum, s) => sum + (s === 'clean' ? 1 : onsets.length), 0)
  if (rows.length !== n * policies.length) throw Error('Incomplete release study')
  return Object.fromEntries(policies.map((role) => [role, pairTrials(rows, role)]))
}

function outcomes(pairs) {
  const stats = (role) => ({
    completed: count(pairs, (p) => p[role].success),
    falls: count(pairs, (p) => p[role].fallAt !== null)
  })
  return {
    n: pairs.length, base: stats('base'), candidate: stats('run'),
    wins: count(pairs, (p) => p.outcome === 'gain'),
    losses: count(pairs, (p) => p.outcome === 'loss')
  }
}

function summarize(study, pairs, controls, interval) {
  const slices = [...new Set(pairs.map((p) => p.run.scenario))].map((scenario) => ({
    scenario, ...outcomes(pairs.filter((p) => p.run.scenario === scenario))
  }))
  function worst(role) {
    const rate = (s) => s[role].completed / s.n
    const min = Math.min(...slices.map(rate))
    return slices.filter((s) => rate(s) === min).map((s) => s.scenario)
  }
  const replays = pairs.filter((p) => p.outcome === 'loss').map((pair) => {
    const { scenario, at } = pair.run
    const index = trial(lossReplay(study, pair)).cell.partner
    const cell = trial(index).cell
    if (cell.study !== study || cell.scenario !== scenario || cell.at !== at || cell.policy !== 'base')
      throw Error('Wrong regression replay')
    return { scenario, at, index }
  })
  const disturbed = pairs.filter((p) => p.run.scenario !== 'clean')
  const { n, wins, losses } = outcomes(disturbed)
  const [lowPp, highPp] = interval
  const deltaPp = (100 * (wins - losses)) / n
  if (![lowPp, highPp].every(Number.isFinite) || lowPp < -100 || highPp > 100 || lowPp > highPp)
    throw Error('Invalid paired interval')
  return {
    ...outcomes(pairs), worst: { base: worst('base'), candidate: worst('candidate') },
    slices, replays, interval: { n, deltaPp, lowPp, highPp }, controls
  }
}

export function releaseDecision(moderate = locked, followup = later) {
  if (!same(followup.plan, plan) || !same(moderate.weights, plan.weights.candidate))
    throw Error('Changed evaluation plan or controller')
  const controls = Object.keys(protocol.controls)
  const byPolicy = match(moderate.trials, Object.keys(protocol.conditions), protocol.locked,
    [...controls, 'candidate'])
  const next = match(checkedFollowup(followup.rows), plan.conditions, plan.onsets, Object.keys(plan.weights))

  // The CLI independently regenerates both published bootstrap intervals.
  // The UI reads their endpoints to avoid drawing 20,000 samples on interaction.
  const comparison = moderate.comparisons.find((c) => c.policy === 'base')
  const laterSummary = followup.summary.overall.find((s) => s.role === 'candidate')
  const studies = {
    moderate: summarize('moderate', byPolicy.candidate,
      { matched: null, total: moderate.trials.length }, [100 * comparison.low, 100 * comparison.high]),
    followup: summarize('followup', next.candidate,
      { matched: followup.rows.length, total: followup.rows.length }, laterSummary.paired95Pp)
  }
  const { candidate, losses, slices } = studies.moderate
  const gates = [], reasons = []
  function gate(id, label, passed, failure) {
    gates.push({ id, label, passed })
    if (!passed) reasons.push(failure)
  }
  const beatsAll = controls.every((role) =>
    candidate.completed > count(byPolicy[role], (p) => p.run.success))
  gate('beatsControls', 'Beat all three controls', beatsAll,
    'The candidate did not beat all three controls in total completions.')
  gate('coverage', 'Finish at least once in every condition', slices.every((s) => s.candidate.completed > 0),
    'At least one condition had no completions.')
  gate('preserved', 'Keep every baseline success', losses === 0,
    'The candidate lost ' + losses + ' walks the baseline completed.')
  const labels = {
    clean: 'normal walking', push: 'side push', delay: 'sensor lag',
    slip: 'low grip', combined: 'combined disturbances'
  }
  const affected = (test) => new Intl.ListFormat('en').format(
    slices.filter(test).map((s) => labels[s.scenario]))
  const fewer = affected((s) => s.candidate.completed < s.base.completed)
  const moreFalls = affected((s) => s.candidate.falls > s.base.falls)
  gate('completion', 'Match or improve completion in each condition', !fewer,
    'Completion dropped under ' + fewer + '.')
  gate('falls', 'Avoid extra falls in each condition', !moreFalls,
    'Falls increased under ' + moreFalls + '.')

  const decision = reasons.length ? 'Hold' : 'Review'
  if (decision !== moderate.recommendation ||
      comparison.wins !== studies.moderate.wins || comparison.losses !== losses ||
      laterSummary.wins !== studies.followup.wins || laterSummary.losses !== studies.followup.losses)
    throw Error('Decision differs from the locked evaluation')
  const recommendation = decision === 'Hold'
    ? 'Keep VelStand. Investigate lost walks before testing a new controller on fresh timings.'
    : 'Advance to independent review. Keep VelStand during review.'
  return { version: 1, decision, recommendation, reasons, gates, studies }
}
