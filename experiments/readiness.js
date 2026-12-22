// Evidence inventory. A passed check is local to its stated scope.
// Keep release decisions separate from whether the laboratory works.
import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'
import { browserStats, browserBuild } from './browser-evidence.js'
import { evaluateLocalVisitors } from './visitors.js'
import { summarizeFollowup } from './recovery/followup-summary.js'
import { analyze } from './recovery/analysis.js'
import { report as driftReport } from './drift.js'
import { agreement } from './contact-check.js'
import { AT, END, HZ, SCENARIOS } from '../frontend/contract.js'

const read = (path) => JSON.parse(readFileSync(path, 'utf8'))
const loadReport = (name) => read('reports/' + name + '.json')
function gate(goal, target, evidence, passed, source, scope = 'software') {
  return {
    goal,
    target,
    evidence,
    status: passed === null ? 'OPEN' : passed ? 'PASS' : 'HOLD',
    source,
    scope
  }
}

function checkPerformance({ protocol, timingsMs, measuredEpisodes, realtimeFactor }) {
  assert.deepEqual(protocol.order, SCENARIOS)
  assert.equal(protocol.onsetTick, AT)
  assert.equal(protocol.hz, HZ)
  assert.equal(protocol.controlTicksPerEpisode, END)
  assert.equal(protocol.warmupRounds, 1)
  assert.equal(protocol.measuredRounds, 5)
  assert.equal(measuredEpisodes, protocol.measuredRounds * SCENARIOS.length)
  assert.ok(Number.isFinite(realtimeFactor) && realtimeFactor > 0)
  for (const name of ['inference', 'physics', 'control', 'episode']) {
    const timing = timingsMs[name]
    assert.equal(timing.n, measuredEpisodes * (name === 'episode' ? 1 : END))
    const values = [timing.p50, timing.p95, timing.p99, timing.max]
    assert.ok(
      values.every((v, i) => Number.isFinite(v) && v >= (i ? values[i - 1] : 0)),
      'Invalid ' + name + ' quantiles'
    )
  }
}

export function publishedChecks(report = loadReport) {
  const performance = report('performance'),
    runtime = report('runtime-check')
  checkPerformance(performance)
  const { model, timingsMs, realtimeFactor } = performance
  const { inference, control } = timingsMs
  const { cases } = runtime.wasm
  const locks = read('backend/runtime.lock.json')
  assert.equal(model.policySHA256, locks['velstand.onnx'][1])
  assert.equal(model.mujocoSHA256, locks['mujoco.wasm'][1])
  assert.equal(model.robotRevision, runtime.inputs.revision)
  assert.equal(model.engine, runtime.wasm.engine)
  for (const [file, [, digest]] of Object.entries(locks))
    assert.equal(runtime.inputs.runtime[file], digest)
  const scenarios = ['clean', 'push', 'slip', 'delay']
  for (const name of scenarios)
    assert.equal(cases[name].traceHash, performance.matchedTraceHashes[name])
  for (const name of SCENARIOS) assert.match(performance.matchedTraceHashes[name], /^[a-f0-9]{64}$/)
  const intervals = scenarios.reduce(
    (n, s) => n + cases[s].restoredMatches + cases[s].sequentialMatches,
    0
  )
  const expected = scenarios.length * 2 * END
  const study = report('followup'),
    claims = report('claims'),
    recovery = report('recovery')
  assert.deepEqual(study.summary, summarizeFollowup(study.rows))
  const moderate = analyze(recovery.trials)
  assert.deepEqual(recovery.comparisons, moderate.comparisons)
  assert.deepEqual(recovery.cells, moderate.cells)
  const candidate = study.summary.overall.find((r) => r.role === 'candidate')
  // The bootstrap comparison excludes the clean walk. It still counts
  // toward the zero-loss requirement.
  const losses = moderate.cells
    .filter((c) => c.policy === 'candidate')
    .reduce((n, cell) => n + cell.losses, 0)
  const responses = report('responses')
  assert.equal(claims.trials.length, 14)
  assert.equal(
    claims.supported,
    claims.trials.reduce((n, trial) => n + trial.claims.length, 0)
  )
  const challenges = Object.values(claims.challenges)
  assert.ok(challenges.length && challenges.every((n) => Number.isSafeInteger(n) && n > 0))
  assert.equal(
    claims.unsupported,
    challenges.reduce((a, b) => a + b, 0)
  )
  const links = claims.trials.filter(
    (t) =>
      /^[a-f0-9]{64}$/.test(t.originalHash) &&
      /^[a-f0-9]{64}$/.test(t.alternativeHash) &&
      t.originalHash !== t.alternativeHash &&
      responses[t.key]?.originalHash === t.originalHash &&
      responses[t.key]?.alternativeHash === t.alternativeHash
  )
  const paired = new Set(links.map((t) => t.key)).size
  const drift = report('drift')
  assert.deepEqual(drift, driftReport())
  const contacts = report('contacts')
  const counts = agreement(contacts.events)
  assert.deepEqual(counts, contacts.summary)
  const work = report('drift-benchmark')
  const expectedOutputs = work.rounds * work.episodesPerRound * END
  const outputs = work.normal.verifiedOutputs + work.redundant.verifiedOutputs
  return [
    gate(
      'Unchanged control and effective fork',
      'Every follow-up triple',
      study.rows.length + '/180',
      study.rows.length === 180,
      'followup'
    ),
    gate(
      'WASM open-loop physics',
      'Exact continuous and restored state',
      intervals + '/' + expected,
      scenarios.every(
        (s) => cases[s].sequentialMatches === END && cases[s].restoredMatches === END
      ),
      'runtime-check'
    ),
    gate(
      'Investigation trace links',
      'All 14 comparison identities',
      paired + '/14',
      paired === 14 && paired === Object.keys(responses).length,
      'responses'
    ),
    gate(
      'Supported facts',
      'All accepted',
      claims.accepted + '/' + claims.supported,
      claims.supported > 0 && claims.accepted === claims.supported,
      'claims'
    ),
    gate(
      'Unsupported structured claims',
      'Zero accepted',
      claims.unsupportedAccepted + '/' + claims.unsupported,
      claims.unsupported > 0 && claims.unsupportedAccepted === 0,
      'claims'
    ),
    gate(
      'Tilt precision vs contact proxy',
      'At least 90%',
      counts.tp + '/' + (counts.tp + counts.fp),
      counts.precision === null ? null : counts.precision >= 0.9,
      'contacts',
      'research'
    ),
    gate(
      'Tilt recall vs contact proxy',
      'At least 90%',
      counts.tp + '/' + (counts.tp + counts.fn),
      counts.recall === null ? null : counts.recall >= 0.9,
      'contacts',
      'research'
    ),
    gate(
      'Node inference p95',
      '<10 ms',
      inference.p95 + ' ms',
      inference.n > 0 && inference.p95 > 0 && inference.p95 < 10,
      'performance'
    ),
    gate(
      'Node control p95',
      '<20 ms',
      control.p95 + ' ms',
      control.n > 0 && control.p95 > 0 && control.p95 < 20,
      'performance'
    ),
    gate(
      'Node throughput',
      'At least real time',
      realtimeFactor + '×',
      realtimeFactor >= 1,
      'performance'
    ),
    gate(
      'Changing workload',
      'Same archived actions',
      outputs + ' outputs',
      Number.isInteger(work.rounds) &&
        work.rounds > 0 &&
        work.episodesPerRound === 5 &&
        work.normal.verifiedOutputs === expectedOutputs &&
        work.redundant.verifiedOutputs === 2 * expectedOutputs &&
        work.sha256 === model.policySHA256,
      'drift-benchmark'
    ),
    gate(
      'New controller · moderate',
      'No lost baseline walks',
      losses + ' lost',
      losses === 0,
      'recovery',
      'research'
    ),
    gate(
      'New controller · follow-up',
      'No lost baseline walks',
      candidate.losses + ' lost',
      candidate.losses === 0,
      'followup',
      'research'
    )
  ]
}

const readLocal = (file) => (existsSync(file) ? read(file) : null)

export function localChecks(load = readLocal, build = browserBuild) {
  const checks = []
  for (const mode of ['recorded', 'live']) {
    const file = '.artifacts/browser-' + mode + '.json'
    let result,
      reason = 'No receipt'
    try {
      const proof = load(file)
      if (proof !== null) result = browserStats(proof, mode, build(mode))
    } catch {
      reason = 'Stale or invalid receipt · rerun browser:both'
    }
    checks.push(
      gate(
        'Chromium · ' + mode,
        'WebGL, keyboard and touch across the suite',
        result ? '3 viewports + touch' : reason,
        result ? true : null
      )
    )
    checks.push(
      gate(
        'Scrub · ' + mode,
        '<100 ms p95 on both views',
        result ? result.worstP95Ms.toFixed(2) + ' ms worst' : 'Unmeasured',
        result ? result.worstP95Ms < 100 : null,
        undefined,
        'device'
      )
    )
  }
  const file = '.artifacts/visitors.json'
  let observations,
    reason = 'No scored cohort'
  try {
    const cohort = load(file)
    if (cohort !== null) observations = evaluateLocalVisitors(cohort).overall
  } catch {
    // An incomplete worksheet is normal during a study. Never print private fields.
    reason = 'Stale or incomplete cohort · check visitors'
  }
  for (const [goal, key] of [
    ['Unaided start', 'started'],
    ['Explain the experiment', 'explained']
  ])
    checks.push(
      gate(
        goal,
        'At least 9/10 in 60 s',
        observations ? observations[key] + '/10' : reason,
        observations ? observations[key] >= 9 : null,
        undefined,
        'visitor'
      )
    )
  return checks
}

// Software CI requires a complete, current Chromium run in both modes.
// Enforce the two-frame budget on representative hardware separately.
export function readinessExit(checks, option) {
  if (option === undefined) return 0
  assert.ok(['--strict', '--software'].includes(option), 'Unknown readiness option')
  const required = option === '--strict' ? checks : checks.filter((c) => c.scope === 'software')
  return required.length && required.every((c) => c.status === 'PASS') ? 0 : 1
}

export function snapshot() {
  return [
    '# Aftermath evidence',
    '',
    'Generated from the committed reports. Run `npm run readiness` for local Chromium and visitor checks. No overall percentage combines these measures.',
    '',
    '| Check | Target | Observed | Status |',
    '|---|---|---|---|',
    ...publishedChecks().map(
      (r) =>
        '| [' +
        r.goal +
        '](' +
        r.source +
        '.json) | ' +
        r.target +
        ' | ' +
        r.evidence +
        ' | ' +
        r.status +
        ' |'
    ),
    '',
    'The controller decision applies to the frozen candidate. Baseline remains the default. A successful null replay verifies the simulator comparison. It gives no assurance of hardware behavior.',
    '',
    'Node budgets exclude rendering. Diagnostic tests cover a closed vocabulary. Independent incident labels, browser reset memory, physical device checks, native parity, container health and redistribution review require separate evidence. See [evaluation details](../EVALS.md).',
    ''
  ].join('\n')
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const file = 'reports/readiness.md'
  assert.ok(process.argv.length <= 3, 'Use one readiness option')
  if (process.argv[2] === '--write') writeFileSync(file, snapshot())
  else {
    assert.equal(readFileSync(file, 'utf8'), snapshot(), 'Stale evidence table')
    const checks = [...publishedChecks(), ...localChecks()]
    console.table(checks.map(({ source, ...rest }) => rest))
    process.exitCode = readinessExit(checks, process.argv[2])
  }
}
