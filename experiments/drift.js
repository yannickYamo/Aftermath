// Reuse the locked moderate study as-is. No search, simulator changes or
// new trials. Regenerate with node experiments/drift.js or verify with --check.
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { END } from '../frontend/contract.js'
import { effects, pairedInterval, project } from '../frontend/drift-analysis.js'
import study from '../reports/recovery.json' with { type: 'json' }
import protocol from './recovery/protocol.json' with { type: 'json' }
import { analyze } from './recovery/analysis.js'
import { digest } from './recovery/checkpoint.js'

export function summarizeSlices(trials) {
  // Existing validation checks task labels, membership, coverage and uniqueness.
  const { cells } = analyze(trials)
  const completed = new Map(
    trials.map((t) => [t.policy + '/' + t.scenario + '/' + t.at, t.success])
  )
  return Object.keys(protocol.conditions)
    .filter((s) => s !== 'clean')
    .map((scenario) => {
      const cell = (policy) => cells.find((c) => c.scenario === scenario && c.policy === policy)
      const { n, success: candidate, wins, losses } = cell('candidate')
      const ticks = (win) =>
        protocol.locked.filter((at) => {
          const task = scenario + '/' + at
          return (
            completed.get('base/' + task) === !win && completed.get('candidate/' + task) === win
          )
        })
      const winTicks = ticks(true),
        lossTicks = ticks(false)
      assert.equal(winTicks.length, wins)
      assert.equal(lossTicks.length, losses)
      return {
        scenario,
        n,
        base: cell('base').success,
        candidate,
        wins,
        losses,
        winTicks,
        lossTicks
      }
    })
}

export function report() {
  const slices = summarizeSlices(study.trials)
  const sum = (name) => slices.reduce((total, row) => total + row[name], 0)
  const reference = project(slices, 25)
  const shifted = project(slices, 70)
  const source = 'reports/recovery.json'
  return {
    source,
    sha256: digest(source),
    scope:
      'Illustrative reweighting of matched moderate simulations, excluding the single clean task. No observed fleet shift or independent evaluation.',
    assumptions:
      'Delay-only share moves from 25% to 70%. Other conditions divide the remainder equally. First change mix on baseline, then switch to the candidate under that mix.',
    uncertainty:
      'Paired policy difference in percentage points under the shifted mix. 95% percentile interval from 10000 draws of 20 shared onset blocks. Excludes training, deployment and mixture uncertainty.',
    n: sum('n'),
    wins: sum('wins'),
    losses: sum('losses'),
    slices,
    reference,
    shifted,
    effects: effects(reference, shifted),
    policyInterval: pairedInterval(slices, 70),
    compute: {
      callsPerAttempt: END,
      extraCallsPerAttempt: END,
      scope:
        'One optional duplicate inference per control tick. Discard its output. Costs count VelStand forward passes including unsuccessful runs; no change to simulation time.'
    }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const file = 'reports/drift.json'
  const output = JSON.stringify(report(), null, 2) + '\n'
  if (process.argv[2] === '--check') assert.equal(readFileSync(file, 'utf8'), output)
  else if (process.argv.length === 2) writeFileSync(file, output)
  else throw Error('Usage: node experiments/drift.js [--check]')
}
