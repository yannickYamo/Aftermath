// Recompute the frozen analyses outside the UI. This reads local records only.
// Both modes fail before emitting a decision if the inputs disagree.
import assert from 'node:assert/strict'
import { readFileSync, statSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { releaseDecision } from '../frontend/release-decision.js'
import { analyze } from './recovery/analysis.js'
import { summarizeFollowup } from './recovery/followup-summary.js'
import { digest, verifyTraining, studyInputs } from './recovery/checkpoint.js'
import training from '../reports/recovery-training.json' with { type: 'json' }
import moderate from '../reports/recovery.json' with { type: 'json' }
import published from '../frontend/recovery.json' with { type: 'json' }
import followup from '../reports/followup.json' with { type: 'json' }

export function releaseReport() {
  verifyTraining(training)
  assert.deepEqual(moderate.hashes, studyInputs(), 'Changed moderate inputs')
  assert.deepEqual(moderate.weights, training.weights, 'Unexpected candidate')
  const expected = analyze(moderate.trials)
  for (const [key, value] of Object.entries(expected))
    assert.deepEqual(moderate[key], value, 'Moderate mismatch in ' + key)
  assert.deepEqual(published, { ...expected, weights: training.weights }, 'Stale UI evaluation')

  const pinned = [
    'experiments/recovery/followup.json', 'experiments/recovery/followup.js',
    'experiments/evaluate.js', 'experiments/local.js',
    'frontend/runtime.js', 'frontend/comparison.js', 'frontend/replay.js',
    'frontend/contract.js', 'frontend/velstand.js', 'frontend/motion-metrics.js',
    'backend/assets.lock.json', 'backend/runtime.lock.json'
  ]
  assert.deepEqual(followup.hashes, Object.fromEntries(pinned.map((path) => [path, digest(path)])),
    'Changed follow-up inputs')
  assert.deepEqual(followup.summary, summarizeFollowup(followup.rows), 'Follow-up mismatch')

  return JSON.stringify(releaseDecision(), null, 2) + '\n'
}

export function matchesReport(path, json) {
  const file = statSync(path)
  const expected = Buffer.from(json)
  return file.isFile() && file.size === expected.length && readFileSync(path).equals(expected)
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2)
  if (args.length && (args.length > 2 || args[0] !== '--check' || args[1]?.startsWith('--')))
    throw Error('Usage: node experiments/release-decision.js [--check [report.json]]')

  const json = releaseReport()
  if (args[0] === '--check') {
    const path = args[1] ?? 'reports/release-decision.json'
    if (!matchesReport(path, json)) {
      console.error('Report differs from the frozen studies in this checkout. Check the build version and download again.')
      process.exitCode = 1
    } else console.log('Release report verified · ' + JSON.parse(json).decision)
  } else {
    process.stdout.write(json)
  }
}
