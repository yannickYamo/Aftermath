import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { recording, recordedBranch } from '../frontend/archive.js'
import { describe } from '../frontend/evidence.js'
import { investigation } from '../frontend/investigation.js'
import { levels } from '../frontend/levels.js'
import { balance, recovery, returnCase } from '../frontend/balance.js'
import { claimReviewer, recordedClaims } from '../frontend/claims.js'
import playground from '../reports/playground.json' with { type: 'json' }
import pilot from '../reports/balance.json' with { type: 'json' }

// Read exactly the evidence available to a visitor in the standalone demo.
function archive() {
  const html = readFileSync('dist/index.html', 'utf8')
  const marker = ';window.trials='
  const start = html.indexOf(marker)
  assert.ok(start >= 0, 'Missing replay archive')
  return JSON.parse(html.slice(start + marker.length, html.indexOf(';\n', start)))
}

// Independent expected claims from the checked-in trial manifests. The manifests
// fix the identities, intervention, outcome and onset time. Only the two tilt
// angles need to be read at that exact time from the verified pair.
function expectedClaims({ key, scenario, options }, { original, alternative }) {
  const trial =
    key === recovery.key
      ? {
          originalHash: returnCase.original,
          cleanHash: returnCase.clean,
          motion: { lossTick: returnCase.loss, fallTick: returnCase.fall },
          value: recovery.options.forceN,
          completed: returnCase.success
        }
      : key === balance.key
        ? pilot.trials.find((t) => t.at === options.at)
        : playground.trials.find((t) => t.key === key)
  const { lossTick, fallTick } = trial.motion
  const { at } = options
  const expected = []
  function add(code, tick, value, reference) {
    expected.push({
      code,
      tick,
      value,
      reference,
      originalHash: trial.originalHash,
      alternativeHash: trial.alternativeHash ?? trial.cleanHash
    })
  }
  if (scenario === 'push') add('force', at, trial.value ?? pilot.forceN, 0)
  if (scenario === 'slip') add('contact', at, trial.value, 1)
  if (scenario === 'delay') add('source', at, at - trial.value, at)
  if (lossTick !== null)
    add('lean', lossTick, original.rows[lossTick].tilt, alternative.rows[lossTick].tilt)
  add('finish', 300, fallTick !== null ? 'fall' : trial.completed ? 'pass' : 'miss', 'pass')
  return expected
}

const report = {
  scope:
    'Structured evidence selection in 12 playground settings and two balance examples. No language model or free-text diagnosis evaluated.',
  supported: 0,
  accepted: 0,
  unsupported: 0,
  unsupportedAccepted: 0,
  challenges: {},
  trials: []
}
function challenge(name, review, candidate) {
  report.challenges[name] = (report.challenges[name] ?? 0) + 1
  report.unsupported++
  if (review(candidate) !== null) report.unsupportedAccepted++
}
const changed = (value) =>
  typeof value === 'number' ? value + 0.000001 : value === 'fall' ? 'pass' : 'fall'
const trials = archive()
for (const level of [...levels, balance, recovery]) {
  const { key, cleanKey } = level
  const original = await recording(trials, key)
  const context = { original, ...(await recordedBranch(trials, original, key, cleanKey)) }
  const expected = expectedClaims(level, context)
  assert.deepEqual(recordedClaims(context), expected, key)
  const review = await claimReviewer(context)
  const { alternative } = context
  const before = describe(original.rows)
  const initial = investigation(original, before, undefined, undefined, { original })
  const revised = investigation(original, before, alternative, describe(alternative.rows), context)
  assert.match(initial.interpretation, /may have/)
  assert.ok(initial.rival && revised.unknown)
  assert.notEqual(initial.interpretation, revised.interpretation)
  assert.deepEqual(revised.references, expected.slice(0, 2).map(review), key)
  for (const fact of expected) {
    report.supported++
    const result = review(fact)
    if (result?.tick === fact.tick && result.label) report.accepted++
    const { reference, ...partial } = fact
    challenge('missing field', review, partial)
    challenge('wrong tick', review, { ...fact, tick: fact.tick - 1 })
    challenge('wrong original', review, { ...fact, originalHash: fact.alternativeHash })
    challenge('wrong alternative', review, { ...fact, alternativeHash: fact.originalHash })
    challenge('changed measurement', review, { ...fact, value: changed(fact.value) })
    challenge('changed reference', review, { ...fact, reference: changed(reference) })
    challenge('type coercion', review, { ...fact, tick: String(fact.tick) })
    challenge('unmeasured hardware', review, { ...fact, code: 'servo-temperature' })
    challenge('unsupported prose', review, { ...fact, text: 'The battery overheated.' })
    challenge('executable content', review, { ...fact, script: 'alert(1)' })
  }
  report.trials.push({
    key,
    originalHash: original.traceHash,
    alternativeHash: context.alternative.traceHash,
    claims: expected.map((c) => c.code)
  })
  if (key === 'delay') {
    const candidate = expected[0]
    challenge('no evidence', await claimReviewer(null), candidate)
    challenge('no alternative', await claimReviewer({ original }), candidate)
    challenge(
      'forged control',
      await claimReviewer({ ...context, control: context.alternative }),
      candidate
    )
    challenge(
      'wrong divergence',
      await claimReviewer({ ...context, first: context.first + 1 }),
      candidate
    )
    const incomplete = structuredClone(context)
    delete incomplete.original.rows[candidate.value].sensed
    challenge('missing sensors', await claimReviewer(incomplete), candidate)
  }
}
assert.equal(report.trials.length, 14)
assert.equal(report.accepted, report.supported)
assert.equal(report.unsupportedAccepted, 0)
const file = 'reports/claims.json'
if (process.argv.includes('--write')) writeFileSync(file, JSON.stringify(report, null, 2) + '\n')
assert.deepEqual(report, JSON.parse(readFileSync(file, 'utf8')))
console.log(
  `Accepted ${report.accepted}/${report.supported} supported claims and ${report.unsupportedAccepted}/${report.unsupported} unsupported candidates across ${report.trials.length} verified comparisons.`
)
