// Run after npm run build. This deliberately measures inference on fixed
// inputs, separate from the attribution study and its hypothetical mix.
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { cpus } from 'node:os'
import { digest, inspect } from '../backend/inspect.js'
import { assertStudyTrace, examples } from '../frontend/studies.js'
import { verify } from '../frontend/comparison.js'
import { END } from '../frontend/contract.js'
import { network } from '../frontend/velstand.js'
import { score } from './evaluate.js'

async function selectTraces() {
  const { map } = JSON.parse(readFileSync('.artifacts/trials.json', 'utf8'))
  const selected = []
  for (const [index, cell] of examples.entries()) {
    if (cell.study !== 'moderate' || cell.policy !== 'base' || cell.partner != null) continue
    const record = await verify(map[index])
    assertStudyTrace(index, record)
    const { traceHash, scenario, rows } = record
    const { success } = score(rows)
    selected.push({
      label: { scenario, at: cell.at, traceHash, success },
      inputs: rows.slice(0, END).map(({ obs, action }) => ({ obs: Float32Array.from(obs), action }))
    })
  }
  assert.equal(selected.length, 5)
  return selected
}

const infer = network(inspect().tensors)
const traces = await selectTraces()
const completedPerRound = traces.filter((r) => r.label.success).length
assert(completedPerRound > 0)

function measure(redundant) {
  const times = []
  for (const { inputs } of traces) {
    for (const { obs, action } of inputs) {
      const start = performance.now()
      const first = infer(obs)
      const second = redundant ? infer(obs) : null
      times.push(performance.now() - start)
      // Charge only inference. Check both outputs against the archived
      // targets after the timer so redundant work cannot be optimized away.
      assert.deepEqual([...first], action)
      if (second) assert.deepEqual([...second], action)
    }
  }
  return times
}

const rounds = 6
function summarize(samples, multiplicity) {
  const sum = (values) => values.reduce((a, b) => a + b, 0)
  const sorted = samples.flat().sort((a, b) => a - b)
  const quantile = (q) => sorted[Math.ceil(q * sorted.length) - 1]
  return {
    callsPerAttempt: END * multiplicity,
    decisions: sorted.length,
    verifiedOutputs: sorted.length * multiplicity,
    roundMs: samples.map(sum),
    p50Ms: quantile(0.5),
    p95Ms: quantile(0.95),
    p99Ms: quantile(0.99),
    msPerSuccess: sum(sorted) / (rounds * completedPerRound)
  }
}

measure(false)
measure(true)
const normal = [],
  redundant = []
for (let i = 0; i < rounds; i++) {
  if (i % 2 === 0) normal.push(measure(false))
  redundant.push(measure(true))
  if (i % 2 !== 0) normal.push(measure(false))
}
const result = {
  scope:
    'Local Node CPU timing for one versus two serial VelStand calls per recorded observation. Both match the archived action exactly. No physics, browser, or deployment measurement.',
  method:
    'One warmup round per mode. Alternate mode order between measured rounds. Nearest-rank milliseconds per decision. Total inference time includes unsuccessful walks and divides by repeated archived completions.',
  sample:
    'Five moderate baseline exemplars including clean. Fixed convenience sample, independent of the mix slider. Repetitions measure timing only.',
  runtime: {
    node: process.version,
    cpu: cpus()[0].model,
    platform: process.platform,
    arch: process.arch
  },
  sha256: digest,
  traces: traces.map((r) => r.label),
  rounds,
  episodesPerRound: traces.length,
  completedPerRound,
  normal: summarize(normal, 1),
  redundant: summarize(redundant, 2)
}
writeFileSync('reports/drift-benchmark.json', JSON.stringify(result, null, 2) + '\n')
console.log(result.normal, result.redundant)
