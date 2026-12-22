import { writeArtifact } from './write-artifact.js'
import './check-study.js'
import { mkdirSync } from 'node:fs'
import { setup } from './local.js'
import { assertStudyTrace, examples, trial, followupTrials } from '../frontend/studies.js'
import severe from '../reports/robustness.json' with { type: 'json' }
import moderate from '../reports/recovery.json' with { type: 'json' }
import { score } from './evaluate.js'
import { describe } from '../frontend/evidence.js'
import { responseEvidence } from '../frontend/response.js'
import { responseTimes } from '../frontend/investigation.js'
import { balance, checkBalance, recovery, checkRecovery } from '../frontend/balance.js'
import { levels } from '../frontend/levels.js'
import { motionMetrics } from '../frontend/motion-metrics.js'
import { compare } from '../frontend/lab-replay.js'
const { run, tensors } = await setup()
const cases = {},
  metrics = {}
const clean = await run()
for (const s of ['clean', 'push', 'slip', 'delay']) {
  const original = s === 'clean' ? clean : await run(s)
  const control = await run(s)
  if (original.traceHash !== control.traceHash) throw Error('Null replay failed')
  const first = s === 'clean' ? null : await compare(original, control, clean)
  cases[s] = { original, control, first }
  const { rows } = original
  const peak = rows.reduce((a, b) => (a.tilt > b.tilt ? a : b))
  metrics[s] = {
    nullMatched: true,
    first,
    peakTick: peak.tick,
    peakDegrees: (peak.tilt * 180) / Math.PI,
    xMeters: rows.at(-1).qpos[0] - rows[0].qpos[0],
    minHeight: Math.min(...rows.map((v) => v.qpos[2])),
    minFootFriction: Math.min(...rows.flatMap((v) => v.contacts))
  }
}
// The default cases above share a clean run. Custom settings need their own
// full identity, including inactive parameters in the clean alternative.
for (const { scenario, key, options } of levels) {
  if (scenario === key) {
    if (!Object.entries(options).every(([k, v]) => cases[key].original.identity[k] === v))
      throw Error('Default level differs from simulator defaults')
    continue
  }
  const original = await run(scenario, options)
  const control = await run(scenario, options)
  const alternative = await run('clean', options)
  const first = await compare(original, control, alternative)
  cases[key] = { original, control, alternative, first }
}
for (const [level, check] of [
  [balance, checkBalance],
  [recovery, checkRecovery]
]) {
  const original = await run(level.scenario, level.options)
  const control = await run(level.scenario, level.options)
  const alternative = await run('clean', level.options)
  const first = await compare(original, control, alternative)
  cases[level.key] = { original, control, alternative, first }
  check(cases[level.key])
}
const studies = { severe, moderate, followup: { trials: followupTrials } }
cases.map = []
for (const [index, cell] of examples.entries()) {
  const { scenario, at, policy } = cell
  const r = await run(scenario, trial(index).options)
  assertStudyTrace(index, r)
  const expected = studies[cell.study].trials.find(
    (t) => t.scenario === scenario && t.at === at && t.policy === policy
  )
  const observed = score(r.rows)
  if (
    !expected ||
    observed.x !== expected.x ||
    observed.y !== expected.y ||
    observed.fallAt !== expected.fallAt ||
    observed.success !== expected.success
  )
    throw Error('Stale evaluation: ' + JSON.stringify(cell))
  cases.map.push(r)
}
mkdirSync('reports', { recursive: true })
writeArtifact(
  'reports/microduck.json',
  JSON.stringify({ runtime: process.version, identity: clean.identity, metrics }, null, 2) + '\n'
)
const playground = levels.map(({ key, group }) => {
  const { original, control, alternative = clean, first } = cases[key]
  const { fall, completed, x, lateral } = describe(original.rows)
  return {
    key,
    field: group.field,
    value: group.value,
    originalHash: original.traceHash,
    controlHash: control.traceHash,
    alternativeHash: alternative.traceHash,
    firstPhysical: first,
    ...responseTimes(original, alternative),
    fall,
    completed,
    motion: motionMetrics(original),
    x,
    lateral
  }
})
writeArtifact(
  'reports/playground.json',
  JSON.stringify(
    {
      runtime: process.version,
      model: 'See reports/microduck.json for the shared identity. Each trial overrides one field.',
      onsetTick: clean.identity.at,
      ticksPerSecond: 1 / (clean.identity.dt * clean.identity.decimation),
      clean: { traceHash: clean.traceHash, motion: motionMetrics(clean) },
      trials: playground
    },
    null,
    2
  ) + '\n'
)
const responses = {}
for (const { key } of [...levels, balance, recovery]) {
  const trial = cases[key]
  const response = responseEvidence({ ...trial, alternative: trial.alternative ?? clean })
  if (!response) throw Error('Incomplete response for ' + key)
  responses[key] = response
}
writeArtifact('reports/responses.json', JSON.stringify(responses, null, 2) + '\n')
writeArtifact('.artifacts/trials.json', JSON.stringify(cases))
writeArtifact(
  '.artifacts/tensors.json',
  JSON.stringify(tensors, (_, v) => (v instanceof Float32Array ? Array.from(v) : v))
)
console.table(metrics)
