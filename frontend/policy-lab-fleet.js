import { onsetInterval } from './drift-analysis.js'
import { missionSummary } from './policy-lab-missions.js'
import { identify } from './policy-lab-model.js'
import { contract, measureFleet, schedule, scenarios, starts } from './policy-lab-schedule.js'
import protocol from '../experiments/recovery/protocol.json' with { type: 'json' }
import presets from '../reports/rule-fleet.json' with { type: 'json' }
import slick from '../reports/slick-fleet.json' with { type: 'json' }

const archive = [...presets, slick]

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)
function check(ok) {
  if (!ok) throw Error('Rule fleet evidence does not match this model and schedule.')
}
export function savedFleet(model) {
  return archive.find((row) => same(row.model, model))
}
export function regression({ base, candidate }) {
  return (base.completed && !candidate.completed) || (base.fall === null && candidate.fall !== null)
}
const tick = (n) => n === null || (Number.isInteger(n) && n >= 0 && n <= contract.end)
function validateSide(side) {
  check(/^[a-f0-9]{64}$/.test(side.hash) && side.hash === side.repeat)
  check(Number.isFinite(side.x) && Number.isFinite(side.lateral) && tick(side.fall))
  check(side.completed === (side.fall === null && side.x >= 0.45 && Math.abs(side.lateral) < 0.2))
  check(
    side.samples.length === contract.end / contract.sampleEvery + 1 &&
      side.samples.every((p) => p.length === 2 && p.every(Number.isSafeInteger)) &&
      same(side.samples.at(-1), [Math.round(side.x * 1000), Math.round(side.lateral * 1000)])
  )
}

// Inspect complete cohorts only. Do not pool the original or the five
// examples with the fleet. Regressions in any group block advancement.
export function decideFleet(evidence, model, walk = null, examples = null) {
  check(
    same(evidence.model, model) &&
      Object.entries(contract).every(([key, value]) => evidence[key] === value)
  )
  const { results } = evidence
  const n = results.length
  check([4, 20, 80].includes(n))
  const gains = [],
    losses = [],
    falls = []
  let current = 0,
    rule = 0
  for (const [i, row] of results.entries()) {
    const { at, scenario, base, candidate, firstMotion, firstRequest } = row
    check(
      at === schedule[i].at &&
        scenario === schedule[i].scenario &&
        same(row.condition, protocol.conditions[scenario])
    )
    validateSide(base)
    validateSide(candidate)
    check(same(base.samples[0], candidate.samples[0]) && tick(firstMotion) && tick(firstRequest))
    check(firstMotion === null || (firstRequest !== null && firstMotion > firstRequest))
    check(
      row.change ===
        (base.completed === candidate.completed ? 'same' : candidate.completed ? 'gain' : 'loss')
    )
    current += Number(base.completed)
    rule += Number(candidate.completed)
    if (row.change === 'gain') gains.push(i + 1)
    if (row.change === 'loss') losses.push(i + 1)
    if (base.fall === null && candidate.fall !== null) falls.push(i + 1)
  }
  if (walk) {
    check(same(walk.model, model))
    check(walk.base.hash === walk.base.repeat && walk.candidate.hash === walk.candidate.repeat)
  }
  const personalLoss = !!walk && regression(walk)
  const exampleScore = examples && missionSummary(examples, model)
  const exampleLoss =
    !!exampleScore && !!(exampleScore.lost.length || exampleScore.addedFalls.length)
  const blocked = personalLoss || exampleLoss || losses.length || falls.length
  const action = blocked
    ? 'hold'
    : n < schedule.length
      ? 'continue'
      : gains.length
        ? 'independent-test'
        : 'no-gain'
  // Resample the four conditions together at each onset, and only once
  // all 20 starts have been integrated. Interim groups are descriptive.
  const interval =
    n === schedule.length
      ? onsetInterval(
          starts.map(
            (at) =>
              results
                .filter((row) => row.at === at)
                .reduce(
                  (sum, row) => sum + Number(row.candidate.completed) - Number(row.base.completed),
                  0
                ) / scenarios.length
          )
        )
      : null
  const byCondition = scenarios.map((scenario) => {
    const slice = results.filter((row) => row.scenario === scenario)
    return {
      scenario,
      n: slice.length,
      current: slice.filter((r) => r.base.completed).length,
      rule: slice.filter((r) => r.candidate.completed).length,
      regressions: slice.filter(regression).length
    }
  })
  return {
    n,
    current,
    rule,
    gains,
    losses,
    falls,
    personalLoss,
    exampleLoss,
    interval,
    action,
    byCondition
  }
}

// A cancelled batch has no result. Expanding a verified cohort only simulates
// its new missions. Saved presets use the very same report layout as uploads.
export async function testFleet(
  proposal,
  end,
  simulate,
  { active = () => true, progress = () => {} } = {}
) {
  const { bytes, model, walk, previous } = proposal
  const actual = await identify(bytes)
  check(same(actual, model))
  const examples = proposal.examples.evidence
  missionSummary(examples, actual)
  const saved = savedFleet(actual)
  const offset = previous?.results.length ?? 0
  check([4, 20, 80].includes(end) && end > offset)
  if (previous) decideFleet(previous, actual, walk)
  if (!active()) throw Error('Check cancelled')
  let evidence
  if (saved) {
    evidence = { ...saved, results: saved.results.slice(0, end) }
  } else {
    const batch = await measureFleet(bytes, simulate, { offset, end, active, progress })
    check(same(batch.model, actual))
    evidence = { ...batch, results: [...(previous?.results ?? []), ...batch.results] }
  }
  if (!active()) throw Error('Check cancelled')
  return {
    evidence,
    source: saved ? 'recorded' : 'live',
    decision: decideFleet(evidence, actual, walk, examples),
    examples,
    original: walk ?? null
  }
}
