import { setup } from '../local.js'
import { benchmark } from '../../frontend/policy-lab-benchmark.js'
import { identify, inspectSupervisor } from '../../frontend/policy-lab-model.js'
export { exportSupervisor, identify, inspectSupervisor } from '../../frontend/policy-lab-model.js'

export async function evaluate(bytes, selection = 'all') {
  inspectSupervisor(bytes)
  const { run } = await setup()
  return benchmark(bytes, run, { selection })
}

// A single-case replay verifies the selected pair and shared protocol only.
// A full replay also verifies all other cases and the saved decision.
function scoped(evidence, scenario) {
  if (!scenario || scenario === 'all') return evidence
  const { outcome, selection, results, ...contract } = evidence
  const rows = results.filter((r) => r.scenario === scenario)
  if (rows.length !== 1 || (selection !== 'all' && selection !== scenario))
    throw Error('Expected exactly one result for the requested condition')
  return { ...contract, results: rows }
}

export async function replay(bytes, report, scenario) {
  const evidence = report?.evidence
  if (!evidence || typeof evidence.selection !== 'string' || !Array.isArray(evidence.results))
    throw Error('Expected an Aftermath smoke report')
  if ((await identify(bytes)).sha256 !== evidence.model?.sha256)
    throw Error('The supplied supervisor differs from the recorded model')
  const expected = scoped(evidence, scenario)
  const result = await evaluate(bytes, scenario ?? evidence.selection)
  if (JSON.stringify(scoped(result.evidence, scenario)) !== JSON.stringify(expected))
    throw Error('Replay disagrees with the requested physical evidence')
  return result
}
