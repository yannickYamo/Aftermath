import slick from '../reports/policy-lab-slick.json' with { type: 'json' }
import { END, HZ, SCENARIOS } from './contract.js'
import { benchmark, developmentAt, suite } from './policy-lab-benchmark.js'
import { identify } from './policy-lab-model.js'
import protocol from '../experiments/recovery/protocol.json' with { type: 'json' }
import runtime from '../backend/runtime.lock.json' with { type: 'json' }
import assets from '../backend/assets.lock.json' with { type: 'json' }
import gentle from '../reports/policy-lab-rule.json' with { type: 'json' }
import early from '../reports/policy-lab-cautious.json' with { type: 'json' }

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)
const presets = [gentle, early, slick]
const matches = (a, b) => a.sha256 === b.sha256 && a.profile === b.profile && same(a.gains, b.gains)

export function savedMissions(model) {
  return presets.find((p) => matches(model, p.evidence.model))
}

// This summary belongs to the development suite, never the locked fleet.
// Validate both repeat digests and derive changes from each pair rather
// than subtracting two totals, which could hide a lost finish.
export function missionSummary(evidence, model) {
  const { results, outcome } = evidence
  if (
    !matches(evidence.model, model) ||
    evidence.suite !== suite ||
    evidence.selection !== 'all' ||
    evidence.onsetTick !== developmentAt ||
    !protocol.train.includes(developmentAt) ||
    protocol.validation.includes(developmentAt) ||
    protocol.locked.includes(developmentAt) ||
    evidence.hz !== HZ ||
    evidence.end !== END ||
    evidence.robotRevision !== assets.revision ||
    evidence.velstand !== runtime['velstand.onnx'][1] ||
    evidence.mujoco !== runtime['mujoco.wasm'][1] ||
    !same(
      results.map((r) => r.scenario),
      SCENARIOS
    )
  )
    throw Error('Development walks do not match this speed rule or protocol.')
  const gained = [],
    lost = [],
    addedFalls = []
  let current = 0,
    rule = 0
  for (const { scenario, condition, base, candidate, change } of results) {
    if (!same(condition, protocol.conditions[scenario]))
      throw Error('Different development conditions.')
    for (const row of [base, candidate]) {
      if (
        !/^[a-f0-9]{64}$/.test(row.hash) ||
        row.hash !== row.repeat ||
        !Number.isFinite(row.x) ||
        !Number.isFinite(row.lateral) ||
        (row.fall !== null &&
          !(Number.isInteger(row.fall) && row.fall >= 0 && row.fall <= END - 4)) ||
        row.completed !== (row.fall === null && row.x >= 0.45 && Math.abs(row.lateral) < 0.2)
      )
        throw Error('Invalid development repeat or finish.')
    }
    current += Number(base.completed)
    rule += Number(candidate.completed)
    if (base.fall === null && candidate.fall !== null) addedFalls.push(scenario)
    const difference =
      base.completed === candidate.completed ? 'same' : candidate.completed ? 'gain' : 'loss'
    if (difference !== change) throw Error('Incorrect paired outcome.')
    if (change === 'gain') gained.push(scenario)
    if (change === 'loss') lost.push(scenario)
  }
  if (
    current !== outcome.base ||
    rule !== outcome.candidate ||
    !same(lost, outcome.lost) ||
    !same(addedFalls, outcome.addedFalls)
  )
    throw Error('Development totals disagree with the walks.')
  return { current, rule, gained, lost, addedFalls }
}

export async function ruleMissions(bytes, model, simulate, { active, progress }) {
  // A valid file can still be the wrong rule for the walk on screen.
  const actual = await identify(bytes)
  if (!matches(actual, model)) throw Error('Speed rule changed since the walk.')
  if (!active()) throw Error('Check cancelled')
  const saved = savedMissions(actual)
  const report = saved ?? (await benchmark(bytes, simulate, { active, progress }))
  if (!active()) throw Error('Check cancelled')
  return { report, recorded: !!saved, summary: missionSummary(report.evidence, actual) }
}
